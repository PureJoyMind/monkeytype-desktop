import { AppRouter, initClient, type ApiFetcherArgs } from "@ts-rest/core";
import { envConfig } from "virtual:env-config";
import { COMPATIBILITY_CHECK_HEADER } from "@monkeytype/contracts";
import { getLocalApi } from "../../../src/local-api";

export let lastSeenServerCompatibility: number | undefined;

function buildApi(): (args: ApiFetcherArgs) => Promise<{
  status: number;
  body: unknown;
  headers: Headers;
}> {
  return async (request: ApiFetcherArgs) => {
    try {
      const api = await getLocalApi();
      const response = await api.fetch(request);
      if (response.status >= 400) {
        console.error(`${request.method} ${request.path} failed`, {
          status: response.status,
          body: response.body,
        });
      }
      const header = response.headers.get(COMPATIBILITY_CHECK_HEADER);
      if (header !== null) lastSeenServerCompatibility = parseInt(header);
      return response;
    } catch (e: unknown) {
      return {
        status: 500,
        body: { message: e instanceof Error ? e.message : "Unknown error" },
        headers: new Headers(),
      };
    }
  };
}

// oxlint-disable-next-line explicit-function-return-type
export function buildClient<T extends AppRouter>(
  contract: T,
  baseUrl: string,
  // oxlint-disable-next-line no-unused-vars
  _timeout: number = 10_000,
) {
  return initClient(contract, {
    baseUrl: baseUrl,
    jsonQuery: true,
    api: buildApi(),
    baseHeaders: {
      Accept: "application/json",
      "X-Client-Version": envConfig.clientVersion,
    },
  });
}
