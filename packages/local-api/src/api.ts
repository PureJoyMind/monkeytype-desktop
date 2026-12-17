import { isAppRoute, isZodType } from "@ts-rest/core";
import type { ApiFetcherArgs, AppRoute, AppRouter } from "@ts-rest/core";
import {
  COMPATIBILITY_CHECK,
  COMPATIBILITY_CHECK_HEADER,
  contract,
} from "@monkeytype/contracts";
import { devContract } from "@monkeytype/contracts/dev";
import { LOCAL_CONFIGURATION } from "./configuration";
import { LocalApiError } from "./errors";
import { handlers } from "./handlers";
import type { Ctx } from "./handlers/types";
import type { LocalStore } from "./store/types";

export type LocalApiResponse = {
  status: number;
  body: unknown;
  headers: Headers;
};

/** Drop-in for ts-rest's `tsRestFetchApi`: `initClient(contract, { api: localApi.fetch, ... })`. */
export type LocalApi = {
  fetch(args: ApiFetcherArgs): Promise<LocalApiResponse>;
};

export type LocalApiOptions = {
  store: LocalStore;
  /** clock in ms, defaults to `Date.now` */
  now?: () => number;
};

type AnyHandler = (
  req: { params?: unknown; query?: unknown; body?: unknown },
  ctx: Ctx,
) => Promise<{ status: number; body: unknown }>;

/** Pairs every route object of a contract with its handler, by identity. */
function collectRoutes(
  router: AppRouter,
  tree: unknown,
  into: Map<AppRoute, AnyHandler>,
): void {
  const handlerTree = tree as Record<string, unknown>;
  for (const [key, node] of Object.entries(router)) {
    const handler = handlerTree[key];
    if (isAppRoute(node)) {
      if (typeof handler !== "function") {
        throw new Error(`no handler for route ${key} (${node.path})`);
      }
      into.set(node, handler as AnyHandler);
    } else {
      collectRoutes(node, handler, into);
    }
  }
}

function buildRouteMap(): Map<AppRoute, AnyHandler> {
  const map = new Map<AppRoute, AnyHandler>();
  collectRoutes(contract, handlers, map);
  //the dev client uses its own contract object
  collectRoutes(devContract, handlers.dev, map);
  return map;
}

function segmentsOf(path: string): string[] {
  return path.split("/").filter((it) => it !== "");
}

/** Matches the route path against the trailing segments of the request path (a baseUrl prefix is ignored). */
function extractParams(
  route: AppRoute,
  requestPath: string,
): Record<string, string> {
  const routeSegments = segmentsOf(route.path);
  const requestSegments = segmentsOf(
    new URL(requestPath, "http://local").pathname,
  );
  const tail = requestSegments.slice(
    requestSegments.length - routeSegments.length,
  );

  const params: Record<string, string> = {};
  routeSegments.forEach((segment, index) => {
    if (segment.startsWith(":")) {
      const value = tail[index];
      if (value !== undefined) {
        params[segment.slice(1)] = decodeURIComponent(value);
      }
    }
  });
  return params;
}

function extractQuery(args: ApiFetcherArgs): unknown {
  if (args.rawQuery !== undefined && args.rawQuery !== null) {
    return args.rawQuery;
  }
  const search = new URL(args.path, "http://local").searchParams;
  //like an http server: no query string still parses as an empty object
  if (search.size === 0) return {};
  const query: Record<string, unknown> = {};
  for (const [key, value] of search) {
    try {
      query[key] = JSON.parse(value) as unknown;
    } catch {
      query[key] = value;
    }
  }
  return query;
}

function parseWith(schema: unknown, value: unknown, where: string): unknown {
  if (!isZodType(schema)) return value;
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data as unknown;
  const validationErrors = parsed.error.issues.map(
    (issue) => `${where}${issue.path.join(".")}: ${issue.message}`,
  );
  throw new ValidationError(validationErrors);
}

class ValidationError extends Error {
  readonly validationErrors: string[];

  constructor(validationErrors: string[]) {
    super("Invalid request data");
    this.validationErrors = validationErrors;
  }
}

function respond(status: number, body: unknown): LocalApiResponse {
  return {
    status,
    body,
    headers: new Headers({
      [COMPATIBILITY_CHECK_HEADER]: String(COMPATIBILITY_CHECK),
    }),
  };
}

export function createLocalApi(options: LocalApiOptions): LocalApi {
  const { store, now = Date.now } = options;
  const routes = buildRouteMap();
  const ctx: Ctx = { store, now, configuration: LOCAL_CONFIGURATION };

  async function handle(args: ApiFetcherArgs): Promise<LocalApiResponse> {
    const handler = routes.get(args.route);
    if (handler === undefined) {
      return respond(404, {
        message: `Unknown route ${args.method} ${args.path}`,
      });
    }
    try {
      const route = args.route;
      const req = {
        params: parseWith(
          (route as { pathParams?: unknown }).pathParams,
          extractParams(route, args.path),
          "params.",
        ),
        query: parseWith(
          (route as { query?: unknown }).query,
          extractQuery(args),
          "query.",
        ),
        body: parseWith(
          (route as { body?: unknown }).body,
          args.rawBody,
          "body.",
        ),
      };
      const response = await handler(req, ctx);
      return respond(response.status, response.body);
    } catch (e) {
      if (e instanceof ValidationError) {
        return respond(422, {
          message: e.message,
          validationErrors: e.validationErrors,
        });
      }
      if (e instanceof LocalApiError) {
        return respond(
          e.status,
          e.status >= 500
            ? { message: e.message, errorId: "local" }
            : { message: e.message },
        );
      }
      return respond(500, {
        message: e instanceof Error ? e.message : "Unknown error",
        errorId: "local",
      });
    }
  }

  //all requests run one after another, handlers read-modify-write the stored documents
  let tail: Promise<unknown> = Promise.resolve();
  return {
    async fetch(args) {
      const run = tail.then(async () => handle(args));
      tail = run.catch(() => undefined);
      return run;
    },
  };
}
