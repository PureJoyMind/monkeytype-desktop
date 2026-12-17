/** Minimal async SQL driver. Implemented with tauri-plugin-sql (desktop) or node:sqlite (tests). */
export type SqlDriver = {
  execute(sql: string, params?: unknown[]): Promise<void>;
  select<T = Record<string, unknown>>(
    sql: string,
    params?: unknown[],
  ): Promise<T[]>;
};

/** A saved result. Stored as whole JSON, only `_id` and `timestamp` are indexed. */
export type StoredResult = { _id: string; timestamp: number } & Record<
  string,
  unknown
>;

export type ListResultsOptions = {
  /** only results with `timestamp >= onOrAfterTimestamp` */
  onOrAfterTimestamp?: number;
  offset?: number;
  limit?: number;
};

export type LocalStore = {
  /** JSON documents by key (user, config, presets...). */
  getDoc<T = unknown>(key: string): Promise<T | undefined>;
  setDoc(key: string, value: unknown): Promise<void>;
  deleteDoc(key: string): Promise<void>;

  /** Throws if a result with the same id exists. */
  insertResult(result: StoredResult): Promise<void>;
  /** Replaces an existing result. Throws if it does not exist. */
  updateResult(result: StoredResult): Promise<void>;
  getResult(id: string): Promise<StoredResult | undefined>;
  /** Newest result by timestamp. */
  lastResult(): Promise<StoredResult | undefined>;
  /** Newest first. */
  listResults(options?: ListResultsOptions): Promise<StoredResult[]>;
  deleteAllResults(): Promise<void>;
};
