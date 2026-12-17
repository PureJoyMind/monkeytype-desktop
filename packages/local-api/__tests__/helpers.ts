import { DatabaseSync } from "node:sqlite";
import type { SqlDriver } from "../src/store/types";

type SqlParam = string | number | null;

//the store uses `$1` style placeholders (tauri-plugin-sql), node:sqlite wants `?1`
const toNodePlaceholders = (sql: string): string =>
  sql.replace(/\$(\d+)/g, "?$1");

/** node:sqlite backed SqlDriver (in-memory by default). */
export function createNodeSqliteDriver(path = ":memory:"): SqlDriver {
  const db = new DatabaseSync(path);
  return {
    async execute(sql, params = []) {
      db.prepare(toNodePlaceholders(sql)).run(...(params as SqlParam[]));
    },
    async select<T>(sql: string, params: unknown[] = []) {
      return db
        .prepare(toNodePlaceholders(sql))
        .all(...(params as SqlParam[])) as T[];
    },
  };
}
