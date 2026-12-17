/**
 * Ported from backend/src/api/controllers/result.ts: getResults, getResultById,
 * getLastResult, updateTags, addResult (+ validateCompletedEvent, updateTypingStats).
 * Skipped: anticheat, bot/spacing/duplicate checks, hash check, event log saving,
 * leaderboards, bananas/discord/challenge awards, inbox badges, logging.
 * Reused directly: backend/src/utils/validation.ts (isTestTooShort).
 */
import type { contract } from "@monkeytype/contracts";
import type { PostResultResponse } from "@monkeytype/schemas/results";
import { checkCompatibility } from "@monkeytype/funbox";
import { isTestTooShort } from "../../../../backend/src/utils/validation";
import { LocalApiError } from "../errors";
import {
  buildDbResult,
  calculateXp,
  getKeyStats,
  roundKeyStats,
  type DBResult,
} from "../ported/result";
import * as UserOps from "../ported/user";
import type { StoredResult } from "../store/types";
import { loadUser, notFound, ok, saveUser, type HandlerTree } from "./types";

const MINIFY_OMIT = new Set([
  "chartData",
  "keySpacingStats",
  "keyDurationStats",
  "name",
]);

function minify(result: StoredResult): StoredResult {
  return Object.fromEntries(
    Object.entries(result).filter(([key]) => !MINIFY_OMIT.has(key)),
  ) as StoredResult;
}

export const resultsHandlers: HandlerTree<typeof contract.results> = {
  async get({ query }, { store, configuration }) {
    const { onOrAfterTimestamp, offset = 0 } = query;
    const { regularUser: maxLimit } = configuration.results.limits;

    let limit =
      query.limit ?? Math.min(configuration.results.maxBatchSize, maxLimit);

    if (limit + offset > maxLimit) {
      if (offset < maxLimit) {
        limit = maxLimit - offset;
      } else {
        throw new LocalApiError(
          422,
          `Max results limit of ${maxLimit} exceeded.`,
        );
      }
    }

    const results = await store.listResults({
      onOrAfterTimestamp,
      offset,
      limit,
    });
    return ok(
      "Results retrieved",
      results.map(minify) as unknown as DBResult[],
    );
  },

  async getById({ params }, { store }) {
    const result = await store.getResult(params.resultId);
    if (result === undefined) return notFound("Result not found");
    return ok("Result retrieved", result as unknown as DBResult);
  },

  async getLast(_req, { store }) {
    const result = await store.lastResult();
    if (result === undefined) return notFound("No last result found");
    return ok("Result retrieved", result as unknown as DBResult);
  },

  async updateTags({ body }, ctx) {
    const { tagIds, resultId } = body;
    const result = (await ctx.store.getResult(resultId)) as
      | DBResult
      | undefined;
    if (result === undefined) return notFound("Result not found");

    const user = await loadUser(ctx);
    const userTagIds = new Set((user.tags ?? []).map((tag) => tag._id));
    if (!tagIds.every((id) => userTagIds.has(id))) {
      throw new LocalApiError(422, "One of the tag id's is not valid");
    }

    result.tags = tagIds;
    await ctx.store.updateResult(result);

    result.difficulty ??= "normal";
    result.language ??= "english";
    result.funbox ??= [];
    result.lazyMode ??= false;
    result.punctuation ??= false;
    result.numbers ??= false;

    const tagPbs = UserOps.checkIfTagPb(user, result);
    await saveUser(ctx, user);
    return ok("Result tags updated", { tagPbs });
  },

  async add({ body }, ctx) {
    const { store, configuration, now } = ctx;
    const user = await loadUser(ctx);

    const completedEvent = body.result;
    completedEvent.uid = user.uid;

    //validateCompletedEvent
    if (user.needsToChangeName) {
      throw new LocalApiError(
        403,
        "Please change your name before submitting a result",
      );
    }
    if (isTestTooShort(completedEvent)) {
      throw new LocalApiError(460, "Test too short");
    }
    if (user.lbOptOut !== true && completedEvent.acc < 75) {
      throw new LocalApiError(400, "Accuracy too low");
    }
    if (completedEvent.funbox.length !== new Set(completedEvent.funbox).size) {
      throw new LocalApiError(400, "Duplicate funboxes");
    }
    if (!checkCompatibility(completedEvent.funbox)) {
      throw new LocalApiError(400, "Impossible funbox combination");
    }

    const keySpacingStats = getKeyStats(completedEvent.keySpacing);
    const keyDurationStats = getKeyStats(completedEvent.keyDuration);

    const lastResultTimestamp = (await store.lastResult())?.timestamp ?? null;

    let isPb = false;
    let tagPbs: string[] = [];
    if (!completedEvent.bailedOut) {
      isPb = UserOps.checkIfPb(user, completedEvent);
      tagPbs = UserOps.checkIfTagPb(user, completedEvent);
    }

    //updateTypingStats
    const afk = completedEvent.afkDuration;
    const totalDurationTypedSeconds =
      completedEvent.testDuration + completedEvent.incompleteTestSeconds - afk;
    UserOps.updateTypingStats(
      user,
      completedEvent.restartCount,
      totalDurationTypedSeconds,
    );

    const streak = UserOps.updateStreak(user, completedEvent.timestamp, now());

    const xpGained = calculateXp(
      completedEvent,
      configuration.users.xp,
      lastResultTimestamp,
      user.xp ?? 0,
      streak,
      now(),
    );
    if (isNaN(xpGained.xp) || xpGained.xp < 0) {
      throw new LocalApiError(500, "Calculated XP is invalid");
    }

    const dbResult = buildDbResult(completedEvent, user.name, isPb);
    if (keySpacingStats !== undefined) {
      dbResult.keySpacingStats = roundKeyStats(keySpacingStats);
    }
    if (keyDurationStats !== undefined) {
      dbResult.keyDurationStats = roundKeyStats(keyDurationStats);
    }

    await store.insertResult(dbResult);

    UserOps.incrementXp(user, xpGained.xp);
    UserOps.incrementTestActivity(user, completedEvent.timestamp);
    await saveUser(ctx, user);

    const data: PostResultResponse = {
      isPb,
      tagPbs,
      insertedId: dbResult._id,
      xp: xpGained.xp,
      dailyXpBonus: xpGained.dailyBonus ?? false,
      xpBreakdown: xpGained.breakdown ?? {},
      streak,
    };
    return ok("Result saved", data);
  },
};
