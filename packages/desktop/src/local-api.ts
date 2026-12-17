import {
  createLocalApi,
  createMemoryStore,
  createSqliteStore,
  type LocalApi,
} from "@monkeytype/local-api";

let api: Promise<LocalApi> | undefined;

/**
 * Lazily created singleton. Inside Tauri the data lives in SQLite; in a plain
 * browser (dev server) it is kept in memory only.
 */
export async function getLocalApi(): Promise<LocalApi> {
  api ??= (async () => {
    if ("__TAURI_INTERNALS__" in window) {
      const { createTauriSqlDriver } = await import("./tauri-sql-driver");
      const store = await createSqliteStore(await createTauriSqlDriver());
      return createLocalApi({ store });
    }
    return createLocalApi({ store: createMemoryStore() });
  })();
  return api;
}
