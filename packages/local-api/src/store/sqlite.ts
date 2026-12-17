import type {
  ListResultsOptions,
  LocalStore,
  SqlDriver,
  StoredResult,
} from "./types";

type Migration = { version: number; statements: string[] };

/** Append only. Every statement must be idempotent (drivers may not support transactions). */
export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    statements: [
      "CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)",
      "CREATE TABLE IF NOT EXISTS results (id TEXT PRIMARY KEY, timestamp INTEGER NOT NULL, data TEXT NOT NULL)",
      "CREATE INDEX IF NOT EXISTS idx_results_timestamp ON results (timestamp)",
    ],
  },
];

async function migrate(driver: SqlDriver): Promise<void> {
  await driver.execute(
    "CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)",
  );
  const rows = await driver.select<{ value: string | null }>(
    "SELECT value FROM meta WHERE key = $1",
    ["schema_version"],
  );
  let current = Number(rows[0]?.value ?? 0);
  if (!Number.isFinite(current)) current = 0;

  for (const migration of MIGRATIONS) {
    if (migration.version <= current) continue;
    for (const statement of migration.statements) {
      await driver.execute(statement);
    }
    await driver.execute(
      "INSERT INTO meta (key, value) VALUES ($1, $2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      ["schema_version", String(migration.version)],
    );
    current = migration.version;
  }
}

type DataRow = { data: string };

/** SQLite backed store. Runs migrations on creation. Uses `$n` placeholders. */
export async function createSqliteStore(
  driver: SqlDriver,
): Promise<LocalStore> {
  await migrate(driver);

  const parse = (row: DataRow): StoredResult =>
    JSON.parse(row.data) as StoredResult;

  return {
    async getDoc<T>(key: string): Promise<T | undefined> {
      const rows = await driver.select<{ value: string }>(
        "SELECT value FROM kv WHERE key = $1",
        [key],
      );
      const row = rows[0];
      return row === undefined ? undefined : (JSON.parse(row.value) as T);
    },
    async setDoc(key, value) {
      await driver.execute(
        "INSERT INTO kv (key, value) VALUES ($1, $2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        [key, JSON.stringify(value)],
      );
    },
    async deleteDoc(key) {
      await driver.execute("DELETE FROM kv WHERE key = $1", [key]);
    },
    async insertResult(result) {
      await driver.execute(
        "INSERT INTO results (id, timestamp, data) VALUES ($1, $2, $3)",
        [result._id, result.timestamp, JSON.stringify(result)],
      );
    },
    async updateResult(result) {
      const existing = await driver.select(
        "SELECT id FROM results WHERE id = $1",
        [result._id],
      );
      if (existing.length === 0) {
        throw new Error(`result ${result._id} not found`);
      }
      await driver.execute(
        "UPDATE results SET timestamp = $1, data = $2 WHERE id = $3",
        [result.timestamp, JSON.stringify(result), result._id],
      );
    },
    async getResult(id) {
      const rows = await driver.select<DataRow>(
        "SELECT data FROM results WHERE id = $1",
        [id],
      );
      const row = rows[0];
      return row === undefined ? undefined : parse(row);
    },
    async lastResult() {
      const rows = await driver.select<DataRow>(
        "SELECT data FROM results ORDER BY timestamp DESC, rowid DESC LIMIT 1",
      );
      const row = rows[0];
      return row === undefined ? undefined : parse(row);
    },
    async listResults(options: ListResultsOptions = {}) {
      const { onOrAfterTimestamp, offset = 0, limit } = options;
      const params: unknown[] = [];
      let sql = "SELECT data FROM results";
      if (onOrAfterTimestamp !== undefined) {
        params.push(onOrAfterTimestamp);
        sql += ` WHERE timestamp >= $${params.length}`;
      }
      sql += " ORDER BY timestamp DESC, rowid DESC";
      //sqlite needs a LIMIT to accept an OFFSET, -1 means unlimited
      params.push(limit ?? -1);
      sql += ` LIMIT $${params.length}`;
      params.push(offset);
      sql += ` OFFSET $${params.length}`;
      const rows = await driver.select<DataRow>(sql, params);
      return rows.map(parse);
    },
    async deleteAllResults() {
      await driver.execute("DELETE FROM results");
    },
  };
}
