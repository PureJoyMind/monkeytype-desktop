import type {
  AppRoute,
  AppRouter,
  ServerInferRequest,
  ServerInferResponses,
} from "@ts-rest/core";
import type { Configuration } from "@monkeytype/schemas/configuration";
import type { LocalStore } from "../store/types";
import { LocalApiError } from "../errors";
import { createDefaultUser, type LocalUser } from "../user";

export type Ctx = {
  store: LocalStore;
  now: () => number;
  configuration: Configuration;
};

export type Handler<R extends AppRoute> = (
  req: ServerInferRequest<R>,
  ctx: Ctx,
) => Promise<ServerInferResponses<R>>;

/** Mirrors the shape of a router, one handler per route. Missing handler = compile error. */
export type HandlerTree<T> = T extends AppRoute
  ? Handler<T>
  : T extends AppRouter
    ? { [K in keyof T]: HandlerTree<T[K]> }
    : never;

export function ok<T>(
  message: string,
  data: T,
): { status: 200; body: { message: string; data: T } } {
  return { status: 200, body: { message, data } };
}

export const USER_KEY = "user";
export const CONFIG_KEY = "config";
export const PRESETS_KEY = "presets";

/** Loads the local user, creating it on first use. */
export async function loadUser(ctx: Ctx): Promise<LocalUser> {
  const user = await ctx.store.getDoc<LocalUser>(USER_KEY);
  if (user !== undefined) return user;
  const created = createDefaultUser(ctx.now());
  await ctx.store.setDoc(USER_KEY, created);
  return created;
}

export async function saveUser(ctx: Ctx, user: LocalUser): Promise<void> {
  await ctx.store.setDoc(USER_KEY, user);
}

export function notFound(message: string): never {
  throw new LocalApiError(404, message);
}
