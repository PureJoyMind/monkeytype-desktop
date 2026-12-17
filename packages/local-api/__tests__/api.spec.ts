/* oxlint-disable typescript/explicit-function-return-type -- test helpers */
import { beforeEach, describe, expect, it } from "vitest";
import { initClient } from "@ts-rest/core";
import type { ApiFetcherArgs, AppRoute } from "@ts-rest/core";
import {
  COMPATIBILITY_CHECK,
  COMPATIBILITY_CHECK_HEADER,
  contract,
} from "@monkeytype/contracts";
import { devContract } from "@monkeytype/contracts/dev";
import type { CompletedEvent } from "@monkeytype/schemas/results";
import { ConfigurationSchema } from "@monkeytype/schemas/configuration";
import {
  createLocalApi,
  createMemoryStore,
  createSqliteStore,
  LOCAL_USER_UID,
  type LocalStore,
} from "../src";
import { createNodeSqliteDriver } from "./helpers";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 5, 15, 12, 0, 0);

type Env = ReturnType<typeof setup>;

function setup(store: LocalStore) {
  const clock = { now: NOW };
  const localApi = createLocalApi({ store, now: () => clock.now });
  const calls: ApiFetcherArgs[] = [];
  const api = async (args: ApiFetcherArgs) => {
    calls.push(args);
    return localApi.fetch(args);
  };
  const options = { baseUrl: "http://local/api", jsonQuery: true, api };
  return {
    store,
    clock,
    localApi,
    calls,
    client: initClient(contract, options),
    devClient: initClient(devContract, options),
  };
}

/** validates the response body against the contract's schema for its status */
function expectContract(
  route: AppRoute,
  response: { status: number; body: unknown },
): void {
  const schema = route.responses[response.status];
  expect(schema, `no schema for status ${response.status}`).toBeDefined();
  const parsed = (
    schema as { safeParse(v: unknown): { success: boolean; error?: unknown } }
  ).safeParse(response.body);
  expect(parsed.success, JSON.stringify(parsed.error ?? "")).toBe(true);
}

function completedEvent(
  overrides: Partial<CompletedEvent> = {},
): CompletedEvent {
  return {
    wpm: 100,
    rawWpm: 105,
    charStats: [250, 0, 0, 0],
    acc: 100,
    mode: "time",
    mode2: "15",
    timestamp: NOW,
    testDuration: 15,
    consistency: 80,
    keyConsistency: 70,
    chartData: { wpm: [100], burst: [100], err: [0] },
    uid: "whatever",
    restartCount: 0,
    incompleteTestSeconds: 0,
    afkDuration: 0,
    tags: [],
    bailedOut: false,
    blindMode: false,
    lazyMode: false,
    funbox: [],
    language: "english",
    difficulty: "normal",
    numbers: false,
    punctuation: false,
    charTotal: 250,
    hash: "abc",
    keyDuration: [100, 110, 90],
    keySpacing: [200, 210, 190],
    keyOverlap: 0,
    lastKeyToEnd: 0,
    startToFirstKey: 0,
    wpmConsistency: 80,
    stopOnLetter: false,
    incompleteTests: [],
    ...overrides,
  };
}

const factories: [string, () => Promise<LocalStore>][] = [
  ["memory", async () => createMemoryStore()],
  ["sqlite", async () => createSqliteStore(createNodeSqliteDriver())],
];

describe.each(factories)("local api (%s store)", (_name, createStore) => {
  let env: Env;
  beforeEach(async () => {
    env = setup(await createStore());
  });

  async function addResult(overrides: Partial<CompletedEvent> = {}) {
    const res = await env.client.results.add({
      body: { result: completedEvent(overrides) },
    });
    expect(res.status).toBe(200);
    return res;
  }

  describe("transport", () => {
    it("sets the compatibility header on every response", async () => {
      const ok = await env.client.psas.get();
      expect(ok.headers.get(COMPATIBILITY_CHECK_HEADER)).toBe(
        String(COMPATIBILITY_CHECK),
      );
      const err = await env.client.users.create({
        body: { name: "abc", captcha: "x" },
      });
      expect(err.headers.get(COMPATIBILITY_CHECK_HEADER)).toBe(
        String(COMPATIBILITY_CHECK),
      );
    });

    it("answers unknown routes with 404", async () => {
      const route = {
        method: "GET",
        path: "/nope",
        responses: { 200: {} },
      } as unknown as AppRoute;
      const res = await env.localApi.fetch({
        route,
        path: "http://local/api/nope",
        method: "GET",
        headers: {},
        body: undefined,
        rawBody: undefined,
        rawQuery: undefined,
        contentType: undefined,
      });
      expect(res.status).toBe(404);
      expect(res.body).toMatchObject({ message: expect.any(String) });
      expect(res.headers.get(COMPATIBILITY_CHECK_HEADER)).not.toBeNull();
    });

    it("serves the dev contract as well", async () => {
      const res = await env.devClient.generateData({
        body: { username: "x" },
      });
      expect(res.status).toBe(503);
      expect(res.body).toMatchObject({ message: "Not available offline" });
    });

    it("rejects invalid requests with 422", async () => {
      const res = await env.client.users.createTag({
        body: { tagName: "not valid!" },
      });
      expect(res.status).toBe(422);
      expect(res.body).toMatchObject({ validationErrors: expect.any(Array) });
    });

    it("serializes concurrent requests", async () => {
      const results = await Promise.all(
        Array.from({ length: 10 }, async (_, i) =>
          env.client.users.createTag({ body: { tagName: `tag${i}` } }),
        ),
      );
      expect(results.every((r) => r.status === 200)).toBe(true);
      const tags = await env.client.users.getTags();
      expect(tags.body).toMatchObject({ data: expect.any(Array) });
      expect((tags.body as { data: unknown[] }).data).toHaveLength(10);
    });

    it("extracts path params independent of the base url", async () => {
      const created = await env.client.users.createTag({
        body: { tagName: "abc" },
      });
      const id = (created.body as { data: { _id: string } }).data._id;
      const res = await env.client.users.deleteTag({ params: { tagId: id } });
      expect(res.status).toBe(200);
      expect(env.calls.at(-1)?.path).toContain(`/users/tags/${id}`);
    });
  });

  describe("configuration", () => {
    it("parses with the upstream schema and disables online features", async () => {
      const res = await env.client.configuration.get();
      expect(res.status).toBe(200);
      expectContract(contract.configuration.get, res);
      const data = (res.body as { data: unknown }).data;
      const config = ConfigurationSchema.parse(data);
      expect(config.results.savingEnabled).toBe(true);
      expect(config.users.xp.enabled).toBe(true);
      expect(config.users.xp.streak.enabled).toBe(true);
      expect(config.results.filterPresets.enabled).toBe(true);
      expect(config.users.signUp).toBe(false);
      expect(config.users.premium.enabled).toBe(false);
      expect(config.users.inbox.enabled).toBe(false);
      expect(config.users.profiles.enabled).toBe(false);
      expect(config.users.discordIntegration.enabled).toBe(false);
      expect(config.leaderboards.weeklyXp.enabled).toBe(false);
      expect(config.dailyLeaderboards.enabled).toBe(false);
      expect(config.connections.enabled).toBe(false);
      expect(config.apeKeys.endpointsEnabled).toBe(false);
      expect(config.quotes.reporting.enabled).toBe(false);
      expect(config.quotes.submissionsEnabled).toBe(false);
    });
  });

  describe("user", () => {
    it("returns the local user", async () => {
      const res = await env.client.users.get();
      expect(res.status).toBe(200);
      expectContract(contract.users.get, res);
      const user = (res.body as { data: Record<string, unknown> }).data;
      expect(user["uid"]).toBe(LOCAL_USER_UID);
      expect(user["name"]).toBe("local");
      expect(user["xp"]).toBe(0);
      expect(user["inboxUnreadSize"]).toBe(0);
      expect(user).not.toHaveProperty("lbPersonalBests");
    });

    it("uses the injected clock for addedAt", async () => {
      const res = await env.client.users.get();
      expect((res.body as { data: { addedAt: number } }).data.addedAt).toBe(
        NOW,
      );
    });

    it("updates the name", async () => {
      const res = await env.client.users.updateName({ body: { name: "bob" } });
      expect(res.status).toBe(200);
      const user = await env.client.users.get();
      expect((user.body as { data: { name: string } }).data.name).toBe("bob");
    });

    it("returns only its own profile", async () => {
      const own = await env.client.users.getProfile({
        params: { uidOrName: "local" },
        query: {},
      });
      expect(own.status).toBe(200);
      expectContract(contract.users.getProfile, own);
      const other = await env.client.users.getProfile({
        params: { uidOrName: "someoneelse" },
        query: {},
      });
      expect(other.status).toBe(404);
    });

    it("updates the profile details", async () => {
      const res = await env.client.users.updateProfile({
        body: { bio: "hello", keyboard: "keychron" },
      });
      expect(res.status).toBe(200);
      expectContract(contract.users.updateProfile, res);
      const user = await env.client.users.get();
      expect(
        (user.body as { data: { profileDetails: { bio: string } } }).data
          .profileDetails.bio,
      ).toBe("hello");
    });
  });

  describe("results", () => {
    it("lists results when the client sends no query at all", async () => {
      //the frontend calls `Ape.results.get()` without arguments
      const list = await env.client.results.get();
      expect(list.status).toBe(200);
      expectContract(contract.results.get, list);
    });

    it("adds a result: listed, pb, xp, streak, stats, activity", async () => {
      const added = await addResult();
      expectContract(contract.results.add, added);
      const data = (added.body as { data: Record<string, unknown> }).data;
      expect(data["isPb"]).toBe(true);
      expect(data["streak"]).toBe(1);
      expect(data["xp"]).toBeGreaterThan(0);
      expect(data["insertedId"]).toMatch(/^[0-9a-f]{24}$/);

      const list = await env.client.results.get({ query: {} });
      expectContract(contract.results.get, list);
      const results = (list.body as { data: { _id: string; isPb?: boolean }[] })
        .data;
      expect(results).toHaveLength(1);
      expect(results[0]?._id).toBe(data["insertedId"]);
      expect(results[0]?.isPb).toBe(true);
      expect(results[0]).not.toHaveProperty("chartData");

      const user = (await env.client.users.get()).body as {
        data: {
          xp: number;
          streak: { length: number; maxLength: number };
          completedTests: number;
          startedTests: number;
          timeTyping: number;
          personalBests: { time: Record<string, { wpm: number }[]> };
          testActivity: { testsByDays: (number | null)[] };
        };
      };
      expect(user.data.xp).toBe(data["xp"]);
      expect(user.data.streak.length).toBe(1);
      expect(user.data.completedTests).toBe(1);
      expect(user.data.startedTests).toBe(1);
      expect(user.data.timeTyping).toBe(15);
      expect(user.data.personalBests.time["15"]?.[0]?.wpm).toBe(100);
      expect(user.data.testActivity.testsByDays.at(-1)).toBe(1);

      const stats = await env.client.users.getStats();
      expectContract(contract.users.getStats, stats);
    });

    it("a slower second result is not a pb, a faster one is", async () => {
      await addResult({ timestamp: NOW });
      const slower = await addResult({ wpm: 90, timestamp: NOW + 1000 });
      expect((slower.body as { data: { isPb: boolean } }).data.isPb).toBe(
        false,
      );
      const faster = await addResult({ wpm: 120, timestamp: NOW + 2000 });
      expect((faster.body as { data: { isPb: boolean } }).data.isPb).toBe(true);

      const pbs = await env.client.users.getPersonalBests({
        query: { mode: "time", mode2: "15" },
      });
      expect(pbs.status).toBe(200);
      const list = (pbs.body as unknown as { data: { wpm: number }[] }).data;
      expect(list[0]?.wpm).toBe(120);
    });

    it("bailed out results are never pbs", async () => {
      const res = await addResult({ bailedOut: true, testDuration: 20 });
      expect((res.body as { data: { isPb: boolean } }).data.isPb).toBe(false);
    });

    it("rejects too short tests", async () => {
      const res = await env.client.results.add({
        body: { result: completedEvent({ mode2: "10" }) },
      });
      expect(res.status).toBe(460);
      expectContract(contract.results.add, res);
      expect((await env.client.results.get({ query: {} })).body).toMatchObject({
        data: [],
      });
    });

    it("tracks the streak across days and resets it after a gap", async () => {
      await addResult();
      env.clock.now = NOW + DAY;
      const second = await addResult({ timestamp: NOW + DAY });
      expect((second.body as { data: { streak: number } }).data.streak).toBe(2);
      env.clock.now = NOW + 4 * DAY;
      const third = await addResult({ timestamp: NOW + 4 * DAY });
      expect((third.body as { data: { streak: number } }).data.streak).toBe(1);

      const streak = await env.client.users.getStreak();
      expectContract(contract.users.getStreak, streak);
      expect(
        (streak.body as { data: { maxLength: number } }).data.maxLength,
      ).toBe(2);
    });

    it("awards the daily xp bonus on a new day", async () => {
      await addResult();
      env.clock.now = NOW + DAY;
      const next = await addResult({ timestamp: NOW + DAY });
      const data = (next.body as { data: { dailyXpBonus: boolean } }).data;
      expect(data.dailyXpBonus).toBe(true);
    });

    it("test activity counts tests per day", async () => {
      await addResult();
      await addResult({ timestamp: NOW + 1000 });
      const current = await env.client.users.getCurrentTestActivity();
      expectContract(contract.users.getCurrentTestActivity, current);
      const data = (
        current.body as { data: { testsByDays: (number | null)[] } }
      ).data;
      expect(data.testsByDays.at(-1)).toBe(2);

      const all = await env.client.users.getTestActivity();
      expectContract(contract.users.getTestActivity, all);
    });

    it("paginates newest first", async () => {
      for (let i = 0; i < 5; i++) {
        await addResult({ timestamp: NOW + i * 1000, wpm: 50 + i });
      }
      const timestamps = async (query: object) => {
        const res = await env.client.results.get({ query });
        expect(res.status).toBe(200);
        return (res.body as { data: { timestamp: number }[] }).data.map(
          (it) => it.timestamp - NOW,
        );
      };
      expect(await timestamps({})).toEqual([4000, 3000, 2000, 1000, 0]);
      expect(await timestamps({ limit: 2 })).toEqual([4000, 3000]);
      expect(await timestamps({ limit: 2, offset: 2 })).toEqual([2000, 1000]);
      expect(await timestamps({ offset: 4 })).toEqual([0]);
      expect(await timestamps({ onOrAfterTimestamp: NOW + 3000 })).toEqual([
        4000, 3000,
      ]);
    });

    it("gets a result by id and the last result", async () => {
      await addResult({ timestamp: NOW });
      const second = await addResult({ timestamp: NOW + 1000 });
      const id = (second.body as { data: { insertedId: string } }).data
        .insertedId;

      const byId = await env.client.results.getById({
        params: { resultId: id },
      });
      expect(byId.status).toBe(200);
      expectContract(contract.results.getById, byId);
      expect(byId.body).toMatchObject({
        data: { name: "local", uid: LOCAL_USER_UID },
      });

      const last = await env.client.results.getLast();
      expectContract(contract.results.getLast, last);
      expect((last.body as { data: { _id: string } }).data._id).toBe(id);

      const missing = await env.client.results.getById({
        params: { resultId: "0".repeat(24) },
      });
      expect(missing.status).toBe(404);
    });

    it("getLast is 404 without results", async () => {
      const res = await env.client.results.getLast();
      expect(res.status).toBe(404);
    });
  });

  describe("tags", () => {
    it("create, list, edit, delete", async () => {
      const created = await env.client.users.createTag({
        body: { tagName: "first" },
      });
      expect(created.status).toBe(200);
      expectContract(contract.users.createTag, created);
      const tag = (created.body as { data: { _id: string } }).data;

      const list = await env.client.users.getTags();
      expectContract(contract.users.getTags, list);
      expect(list.body).toMatchObject({
        data: [{ _id: tag._id, name: "first" }],
      });

      expect(
        (
          await env.client.users.editTag({
            body: { tagId: tag._id, newName: "second" },
          })
        ).status,
      ).toBe(200);
      expect((await env.client.users.getTags()).body).toMatchObject({
        data: [{ name: "second" }],
      });

      expect(
        (
          await env.client.users.editTag({
            body: { tagId: "0".repeat(24), newName: "x" },
          })
        ).status,
      ).toBe(404);

      expect(
        (await env.client.users.deleteTag({ params: { tagId: tag._id } }))
          .status,
      ).toBe(200);
      expect((await env.client.users.getTags()).body).toMatchObject({
        data: [],
      });
    });

    it("limits the number of tags", async () => {
      for (let i = 0; i < 15; i++) {
        expect(
          (await env.client.users.createTag({ body: { tagName: `t${i}` } }))
            .status,
        ).toBe(200);
      }
      expect(
        (await env.client.users.createTag({ body: { tagName: "extra" } }))
          .status,
      ).toBe(400);
    });

    it("tag pbs through add result, updateTags and reset", async () => {
      const tag = (
        (await env.client.users.createTag({ body: { tagName: "tagged" } }))
          .body as {
          data: { _id: string };
        }
      ).data;

      const first = await addResult({ tags: [tag._id], wpm: 100 });
      expect(
        (first.body as { data: { tagPbs: string[] } }).data.tagPbs,
      ).toEqual([tag._id]);
      const slower = await addResult({
        tags: [tag._id],
        wpm: 80,
        timestamp: NOW + 1000,
      });
      expect(
        (slower.body as { data: { tagPbs: string[] } }).data.tagPbs,
      ).toEqual([]);

      //an untagged, faster result, then tagging it makes it the tag pb
      const untagged = await addResult({ wpm: 130, timestamp: NOW + 2000 });
      const id = (untagged.body as { data: { insertedId: string } }).data
        .insertedId;
      const tagged = await env.client.results.updateTags({
        body: { resultId: id, tagIds: [tag._id] },
      });
      expect(tagged.status).toBe(200);
      expectContract(contract.results.updateTags, tagged);
      expect(
        (tagged.body as { data: { tagPbs: string[] } }).data.tagPbs,
      ).toEqual([tag._id]);

      const stored = await env.client.results.getById({
        params: { resultId: id },
      });
      expect(stored.body).toMatchObject({ data: { tags: [tag._id] } });

      const bad = await env.client.results.updateTags({
        body: { resultId: id, tagIds: ["0".repeat(24)] },
      });
      expect(bad.status).toBe(422);

      const user = (await env.client.users.getTags()).body as {
        data: { personalBests: { time: Record<string, { wpm: number }[]> } }[];
      };
      expect(user.data[0]?.personalBests.time["15"]?.[0]?.wpm).toBe(130);

      expect(
        (
          await env.client.users.deleteTagPersonalBest({
            params: { tagId: tag._id },
          })
        ).status,
      ).toBe(200);
      const cleared = (await env.client.users.getTags()).body as {
        data: { personalBests: { time: object } }[];
      };
      expect(cleared.data[0]?.personalBests.time).toEqual({});
    });
  });

  describe("config", () => {
    it("get is null, save merges, delete resets", async () => {
      const empty = await env.client.configs.get();
      expectContract(contract.configs.get, empty);
      expect(empty.body).toMatchObject({ data: null });

      expect(
        (await env.client.configs.save({ body: { theme: "serika" } })).status,
      ).toBe(200);
      expect(
        (await env.client.configs.save({ body: { fontSize: 2 } })).status,
      ).toBe(200);
      const got = await env.client.configs.get();
      expectContract(contract.configs.get, got);
      expect(got.body).toMatchObject({
        data: { theme: "serika", fontSize: 2 },
      });

      expect((await env.client.configs.delete()).status).toBe(200);
      expect((await env.client.configs.get()).body).toMatchObject({
        data: null,
      });
    });
  });

  describe("presets", () => {
    const preset = {
      name: "mypreset",
      settingGroups: null,
      config: { theme: "serika" as const },
    };

    it("add, list, edit, delete", async () => {
      const added = await env.client.presets.add({ body: preset });
      expect(added.status).toBe(200);
      expectContract(contract.presets.add, added);
      const id = (added.body as { data: { presetId: string } }).data.presetId;

      const list = await env.client.presets.get();
      expectContract(contract.presets.get, list);
      expect(list.body).toMatchObject({
        data: [{ _id: id, name: "mypreset" }],
      });

      const edited = await env.client.presets.save({
        body: { _id: id, name: "renamed", config: { theme: "dark" } },
      });
      expect(edited.status).toBe(200);
      expect((await env.client.presets.get()).body).toMatchObject({
        data: [{ _id: id, name: "renamed", config: { theme: "dark" } }],
      });

      expect(
        (await env.client.presets.delete({ params: { presetId: id } })).status,
      ).toBe(200);
      expect((await env.client.presets.get()).body).toMatchObject({ data: [] });
      expect(
        (await env.client.presets.delete({ params: { presetId: id } })).status,
      ).toBe(404);
    });

    it("limits the number of presets", async () => {
      for (let i = 0; i < 10; i++) {
        expect((await env.client.presets.add({ body: preset })).status).toBe(
          200,
        );
      }
      expect((await env.client.presets.add({ body: preset })).status).toBe(409);
    });
  });

  describe("result filter presets", () => {
    const filter = (name: string) => ({
      _id: "0".repeat(24),
      name,
      pb: { no: true, yes: true },
      difficulty: { normal: true, expert: true, master: true },
      mode: { time: true },
      words: {},
      time: {},
      quoteLength: {},
      punctuation: { on: true, off: true },
      numbers: { on: true, off: true },
      date: {
        last_day: false,
        last_week: false,
        last_month: false,
        last_3months: false,
        all: true,
      },
      tags: { none: true },
      language: { english: true },
      funbox: { none: true },
    });

    it("add, appear on the user, remove, limit", async () => {
      const added = await env.client.users.addResultFilterPreset({
        body: filter("one"),
      });
      expect(added.status).toBe(200);
      expectContract(contract.users.addResultFilterPreset, added);
      const id = (added.body as { data: string }).data;
      expect(id).not.toBe("0".repeat(24));

      const user = await env.client.users.get();
      expectContract(contract.users.get, user);
      expect(user.body).toMatchObject({
        data: { resultFilterPresets: [{ _id: id, name: "one" }] },
      });

      expect(
        (
          await env.client.users.removeResultFilterPreset({
            params: { presetId: id },
          })
        ).status,
      ).toBe(200);
      expect(
        (
          await env.client.users.removeResultFilterPreset({
            params: { presetId: id },
          })
        ).status,
      ).toBe(404);

      for (let i = 0; i < 8; i++) {
        expect(
          (
            await env.client.users.addResultFilterPreset({
              body: filter(`f${i}`),
            })
          ).status,
        ).toBe(200);
      }
      expect(
        (await env.client.users.addResultFilterPreset({ body: filter("over") }))
          .status,
      ).toBe(409);
    });
  });

  describe("favourite quotes", () => {
    it("add, list, dedupe, remove", async () => {
      const body = { language: "english" as const, quoteId: "42" };
      expect(
        (await env.client.users.addQuoteToFavorites({ body })).status,
      ).toBe(200);
      expect(
        (await env.client.users.addQuoteToFavorites({ body })).status,
      ).toBe(200);
      const list = await env.client.users.getFavoriteQuotes();
      expectContract(contract.users.getFavoriteQuotes, list);
      expect(list.body).toMatchObject({ data: { english: ["42"] } });
      expect(
        (await env.client.users.removeQuoteFromFavorites({ body })).status,
      ).toBe(200);
      expect((await env.client.users.getFavoriteQuotes()).body).toMatchObject({
        data: { english: [] },
      });
    });
  });

  describe("custom themes", () => {
    const colors: [
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
    ] = [
      "#111111",
      "#222222",
      "#333333",
      "#444444",
      "#555555",
      "#666666",
      "#777777",
      "#888888",
      "#999999",
      "#aaaaaa",
    ];

    it("add, edit, remove", async () => {
      const added = await env.client.users.addCustomTheme({
        body: { name: "mine", colors },
      });
      expect(added.status).toBe(200);
      expectContract(contract.users.addCustomTheme, added);
      const id = (added.body as { data: { _id: string } }).data._id;
      expect(
        (
          await env.client.users.editCustomTheme({
            body: { themeId: id, theme: { name: "renamed", colors } },
          })
        ).status,
      ).toBe(200);
      const list = await env.client.users.getCustomThemes();
      expectContract(contract.users.getCustomThemes, list);
      expect(list.body).toMatchObject({ data: [{ _id: id, name: "renamed" }] });
      expect(
        (await env.client.users.deleteCustomTheme({ body: { themeId: id } }))
          .status,
      ).toBe(200);
      expect(
        (await env.client.users.deleteCustomTheme({ body: { themeId: id } }))
          .status,
      ).toBe(404);
    });
  });

  describe("streak hour offset", () => {
    it("can only be set once", async () => {
      expect(
        (
          await env.client.users.setStreakHourOffset({
            body: { hourOffset: 2 },
          })
        ).status,
      ).toBe(200);
      expect(
        (
          await env.client.users.setStreakHourOffset({
            body: { hourOffset: 3 },
          })
        ).status,
      ).toBe(403);
    });
  });

  describe("reset and delete", () => {
    async function seed() {
      await addResult();
      await env.client.users.createTag({ body: { tagName: "tag" } });
      await env.client.configs.save({ body: { theme: "serika" } });
      await env.client.presets.add({
        body: { name: "p", settingGroups: null, config: { theme: "serika" } },
      });
      await env.client.users.addQuoteToFavorites({
        body: { language: "english", quoteId: "1" },
      });
    }

    async function expectPristine() {
      expect((await env.client.results.get({ query: {} })).body).toMatchObject({
        data: [],
      });
      expect((await env.client.configs.get()).body).toMatchObject({
        data: null,
      });
      expect((await env.client.presets.get()).body).toMatchObject({ data: [] });
      const user = (await env.client.users.get()).body as {
        data: Record<string, unknown>;
      };
      expect(user.data).toMatchObject({
        xp: 0,
        completedTests: 0,
        tags: [],
        favoriteQuotes: {},
        personalBests: { time: {}, words: {}, quote: {}, zen: {}, custom: {} },
        streak: { length: 0, maxLength: 0 },
      });
    }

    it("reset wipes data but keeps the user", async () => {
      await seed();
      const res = await env.client.users.reset();
      expect(res.status).toBe(200);
      await expectPristine();
    });

    it("delete wipes everything", async () => {
      await seed();
      const res = await env.client.users.delete();
      expect(res.status).toBe(200);
      await expectPristine();
    });

    it("deletePersonalBests clears only the pbs", async () => {
      await addResult();
      expect((await env.client.users.deletePersonalBests()).status).toBe(200);
      const user = (await env.client.users.get()).body as {
        data: { personalBests: object; completedTests: number };
      };
      expect(user.data.personalBests).toEqual({
        time: {},
        words: {},
        quote: {},
        zen: {},
        custom: {},
      });
      expect(user.data.completedTests).toBe(1);
    });
  });

  describe("online only routes", () => {
    it("answer 503 or empty data", async () => {
      const lb = await env.client.leaderboards.get({
        query: {
          language: "english",
          mode: "time",
          mode2: "60",
          page: 0,
          pageSize: 50,
        },
      });
      expect(lb.status).toBe(503);
      expect(lb.body).toMatchObject({ message: "Not available offline" });
      expectContract(contract.leaderboards.get, lb);

      const apeKey = await env.client.apeKeys.add({
        body: { name: "key", enabled: true },
      });
      expect(apeKey.status).toBe(503);

      const discord = await env.client.users.getDiscordOAuth();
      expect(discord.status).toBe(503);

      const psas = await env.client.psas.get();
      expect(psas.status).toBe(200);
      expectContract(contract.psas.get, psas);
      expect(psas.body).toMatchObject({ data: [] });

      const inbox = await env.client.users.getInbox();
      expectContract(contract.users.getInbox, inbox);
      expect(inbox.body).toMatchObject({ data: { inbox: [] } });

      const friends = await env.client.users.getFriends();
      expectContract(contract.users.getFriends, friends);

      const connections = await env.client.connections.get({ query: {} });
      expect(connections.body).toMatchObject({ data: [] });

      const keys = await env.client.apeKeys.get();
      expectContract(contract.apeKeys.get, keys);

      const submission = await env.client.quotes.isSubmissionEnabled();
      expectContract(contract.quotes.isSubmissionEnabled, submission);
      expect(submission.body).toMatchObject({ data: { isEnabled: false } });

      const stats = await env.client.public.getTypingStats();
      expectContract(contract.public.getTypingStats, stats);
    });
  });
});
