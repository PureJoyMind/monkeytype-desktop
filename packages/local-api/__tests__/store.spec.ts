/* oxlint-disable typescript/explicit-function-return-type -- test helpers */
import { describe, expect, it } from "vitest";
import { createMemoryStore, createSqliteStore } from "../src";
import type { LocalStore, StoredResult } from "../src";
import { createNodeSqliteDriver } from "./helpers";

const factories: [string, () => Promise<LocalStore>][] = [
  ["memory", async () => createMemoryStore()],
  ["sqlite", async () => createSqliteStore(createNodeSqliteDriver())],
];

const result = (id: string, timestamp: number, extra = {}): StoredResult => ({
  _id: id,
  timestamp,
  wpm: 100,
  ...extra,
});

describe.each(factories)("store contract: %s", (_name, create) => {
  it("docs: get/set/delete", async () => {
    const store = await create();
    expect(await store.getDoc("a")).toBeUndefined();
    await store.setDoc("a", { x: 1, nested: { y: [1, 2] } });
    expect(await store.getDoc("a")).toEqual({ x: 1, nested: { y: [1, 2] } });
    await store.setDoc("a", "replaced");
    expect(await store.getDoc("a")).toBe("replaced");
    await store.deleteDoc("a");
    expect(await store.getDoc("a")).toBeUndefined();
  });

  it("docs are copies", async () => {
    const store = await create();
    const value = { list: [1] };
    await store.setDoc("a", value);
    value.list.push(2);
    expect(await store.getDoc("a")).toEqual({ list: [1] });
  });

  it("results: insert/get/update", async () => {
    const store = await create();
    expect(await store.getResult("r1")).toBeUndefined();
    await store.insertResult(result("r1", 1000));
    expect(await store.getResult("r1")).toEqual(result("r1", 1000));
    await store.updateResult(result("r1", 1000, { tags: ["t"] }));
    expect((await store.getResult("r1"))?.["tags"]).toEqual(["t"]);
  });

  it("results: duplicate insert and missing update reject", async () => {
    const store = await create();
    await store.insertResult(result("r1", 1));
    await expect(store.insertResult(result("r1", 2))).rejects.toThrow();
    await expect(store.updateResult(result("nope", 2))).rejects.toThrow();
  });

  it("results: newest first, last, ties by insertion order", async () => {
    const store = await create();
    expect(await store.lastResult()).toBeUndefined();
    await store.insertResult(result("a", 100));
    await store.insertResult(result("c", 300));
    await store.insertResult(result("b", 200));
    await store.insertResult(result("c2", 300));
    const ids = (await store.listResults()).map((r) => r._id);
    expect(ids).toEqual(["c2", "c", "b", "a"]);
    expect((await store.lastResult())?._id).toBe("c2");
  });

  it("results: onOrAfterTimestamp, offset, limit", async () => {
    const store = await create();
    for (let i = 1; i <= 10; i++) {
      await store.insertResult(result(`r${i}`, i * 100));
    }
    const ids = async (o: Parameters<LocalStore["listResults"]>[0]) =>
      (await store.listResults(o)).map((r) => r._id);

    expect(await ids({ limit: 3 })).toEqual(["r10", "r9", "r8"]);
    expect(await ids({ offset: 8 })).toEqual(["r2", "r1"]);
    expect(await ids({ offset: 2, limit: 2 })).toEqual(["r8", "r7"]);
    expect(await ids({ onOrAfterTimestamp: 800 })).toEqual(["r10", "r9", "r8"]);
    expect(await ids({ onOrAfterTimestamp: 800, offset: 1, limit: 1 })).toEqual(
      ["r9"],
    );
    expect(await ids({ limit: 0 })).toEqual([]);
    expect(await ids({ offset: 50 })).toEqual([]);
  });

  it("results: deleteAll", async () => {
    const store = await create();
    await store.insertResult(result("a", 1));
    await store.deleteAllResults();
    expect(await store.listResults()).toEqual([]);
    await store.insertResult(result("a", 1));
    expect(await store.getResult("a")).toBeDefined();
  });
});

describe("sqlite migrations", () => {
  it("is idempotent and records the schema version", async () => {
    const driver = createNodeSqliteDriver();
    const first = await createSqliteStore(driver);
    await first.setDoc("k", 1);
    const second = await createSqliteStore(driver);
    expect(await second.getDoc("k")).toBe(1);
    const rows = await driver.select<{ value: string }>(
      "SELECT value FROM meta WHERE key = 'schema_version'",
    );
    expect(rows[0]?.value).toBe("1");
  });
});
