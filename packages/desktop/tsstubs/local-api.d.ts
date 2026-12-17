// Type-check only stand-in for @monkeytype/local-api. The real package pulls
// in upstream backend files that need looser compiler options than the
// frontend files the overlay type-check imports; it has its own ts-check.
// Keep in sync with packages/local-api/src/index.ts (the surface we use).
import type { ApiFetcherArgs } from "@ts-rest/core";

export type SqlDriver = {
  execute(sql: string, params?: unknown[]): Promise<void>;
  select<T = Record<string, unknown>>(
    sql: string,
    params?: unknown[],
  ): Promise<T[]>;
};
export type LocalStore = unknown;
export type LocalApi = {
  fetch(
    args: ApiFetcherArgs,
  ): Promise<{ status: number; body: unknown; headers: Headers }>;
};
export function createSqliteStore(driver: SqlDriver): Promise<LocalStore>;
export function createMemoryStore(): LocalStore;
export function createLocalApi(options: {
  store: LocalStore;
  now?: () => number;
}): LocalApi;
