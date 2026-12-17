import Database from "@tauri-apps/plugin-sql";
import type { SqlDriver } from "@monkeytype/local-api";

/** SqlDriver backed by tauri-plugin-sql (SQLite in the app data dir). */
export async function createTauriSqlDriver(
  path = "sqlite:monkeytype.db",
): Promise<SqlDriver> {
  const db = await Database.load(path);
  return {
    async execute(sql, params) {
      await db.execute(sql, params);
    },
    async select<T = Record<string, unknown>>(
      sql: string,
      params?: unknown[],
    ): Promise<T[]> {
      return db.select<T[]>(sql, params);
    },
  };
}
