import type { ListResultsOptions, LocalStore, StoredResult } from "./types";

function clone<T>(value: T): T {
  //JSON on purpose: drops undefined and non-JSON values like the sqlite store does
  // oxlint-disable-next-line unicorn/prefer-structured-clone
  return JSON.parse(JSON.stringify(value)) as T;
}

/** In-memory store. Values are JSON round-tripped to behave like the sqlite store. */
export function createMemoryStore(): LocalStore {
  const docs = new Map<string, string>();
  //insertion order is the tie breaker for equal timestamps
  let results: { seq: number; result: StoredResult }[] = [];
  let seq = 0;

  const sorted = (): StoredResult[] =>
    [...results]
      .sort((a, b) => b.result.timestamp - a.result.timestamp || b.seq - a.seq)
      .map((it) => it.result);

  return {
    async getDoc<T>(key: string): Promise<T | undefined> {
      const raw = docs.get(key);
      return raw === undefined ? undefined : (JSON.parse(raw) as T);
    },
    async setDoc(key, value) {
      docs.set(key, JSON.stringify(value));
    },
    async deleteDoc(key) {
      docs.delete(key);
    },
    async insertResult(result) {
      if (results.some((it) => it.result._id === result._id)) {
        throw new Error(`result ${result._id} already exists`);
      }
      results.push({ seq: seq++, result: clone(result) });
    },
    async updateResult(result) {
      const entry = results.find((it) => it.result._id === result._id);
      if (entry === undefined) {
        throw new Error(`result ${result._id} not found`);
      }
      entry.result = clone(result);
    },
    async getResult(id) {
      const found = results.find((it) => it.result._id === id);
      return found === undefined ? undefined : clone(found.result);
    },
    async lastResult() {
      const first = sorted()[0];
      return first === undefined ? undefined : clone(first);
    },
    async listResults(options: ListResultsOptions = {}) {
      const { onOrAfterTimestamp, offset = 0, limit } = options;
      let list = sorted();
      if (onOrAfterTimestamp !== undefined) {
        list = list.filter((it) => it.timestamp >= onOrAfterTimestamp);
      }
      list = list.slice(
        offset,
        limit === undefined ? undefined : offset + limit,
      );
      return clone(list);
    },
    async deleteAllResults() {
      results = [];
    },
  };
}
