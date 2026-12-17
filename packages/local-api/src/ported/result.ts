/**
 * Ported from upstream (mongo removed, ObjectId replaced by generated hex ids):
 * - backend/src/utils/result.ts: buildDbResult
 * - backend/src/api/controllers/result.ts: calculateXp, getKeyStats, roundKeyStats,
 *   updateTypingStats (duration part), assertValidXp (as NaN/negative guard)
 *
 * Differences: calculateXp takes `now` instead of reading the clock.
 */
import type {
  ChartData,
  CompletedEvent,
  KeyStats,
  OldChartData,
  Result,
  XpBreakdown,
} from "@monkeytype/schemas/results";
import type { Mode } from "@monkeytype/schemas/shared";
import type { Configuration } from "@monkeytype/schemas/configuration";
import { getFunbox } from "@monkeytype/funbox";
import {
  isSafeNumber,
  mapRange,
  roundTo2,
  stdDev,
} from "@monkeytype/util/numbers";
import { getStartOfDayTimestamp } from "@monkeytype/util/date-and-time";
import { generateId } from "../ids";

export type DBResult = Result<Mode> & {
  //legacy values
  correctChars?: number;
  incorrectChars?: number;
  chartData: ChartData | OldChartData | "toolong";
};

//ported from backend/src/utils/result.ts: buildDbResult
export function buildDbResult(
  completedEvent: CompletedEvent,
  userName: string,
  isPb: boolean,
): DBResult {
  const ce = completedEvent;
  const res: DBResult = {
    _id: generateId(),
    uid: ce.uid,
    wpm: ce.wpm,
    rawWpm: ce.rawWpm,
    charStats: ce.charStats,
    acc: ce.acc,
    mode: ce.mode,
    mode2: ce.mode2,
    quoteLength: ce.quoteLength,
    timestamp: ce.timestamp,
    restartCount: ce.restartCount,
    incompleteTestSeconds: ce.incompleteTestSeconds,
    testDuration: ce.testDuration,
    afkDuration: ce.afkDuration,
    tags: ce.tags,
    consistency: ce.consistency,
    keyConsistency: ce.keyConsistency,
    chartData: ce.chartData,
    language: ce.language,
    lazyMode: ce.lazyMode,
    difficulty: ce.difficulty,
    funbox: ce.funbox,
    numbers: ce.numbers,
    punctuation: ce.punctuation,
    isPb: isPb,
    bailedOut: ce.bailedOut,
    blindMode: ce.blindMode,
    name: userName,
  };

  //compress object by omitting default values. Frontend will add them back after reading
  if (!ce.bailedOut) delete res.bailedOut;
  if (!ce.blindMode) delete res.blindMode;
  if (!ce.lazyMode) delete res.lazyMode;
  if (ce.difficulty === "normal") delete res.difficulty;
  if (ce.funbox.length === 0) delete res.funbox;
  if (ce.language === "english") delete res.language;
  if (!ce.numbers) delete res.numbers;
  if (!ce.punctuation) delete res.punctuation;
  if (ce.mode !== "quote") delete res.quoteLength;
  if (ce.restartCount === 0) delete res.restartCount;
  if (ce.incompleteTestSeconds === 0) delete res.incompleteTestSeconds;
  if (ce.afkDuration === 0) delete res.afkDuration;
  if (ce.tags.length === 0) delete res.tags;
  if (res.isPb === false) delete res.isPb;

  return res;
}

//ported from backend/src/api/controllers/result.ts: getKeyStats
export function getKeyStats(
  timings: CompletedEvent["keySpacing"],
): KeyStats | undefined {
  if (timings === "toolong" || timings.length === 0) return undefined;
  return {
    average:
      timings.reduce((previous, current) => (current += previous)) /
      timings.length,
    sd: stdDev(timings),
  };
}

//ported from backend/src/api/controllers/result.ts: roundKeyStats
export function roundKeyStats(stats: KeyStats): KeyStats {
  return { average: roundTo2(stats.average), sd: roundTo2(stats.sd) };
}

export type XpResult = {
  xp: number;
  dailyBonus?: boolean;
  breakdown?: XpBreakdown;
};

//ported from backend/src/api/controllers/result.ts: calculateXp
export function calculateXp(
  result: CompletedEvent,
  xpConfiguration: Configuration["users"]["xp"],
  lastResultTimestamp: number | null,
  currentTotalXp: number,
  streak: number,
  now: number,
): XpResult {
  const {
    mode,
    acc,
    testDuration,
    incompleteTestSeconds,
    incompleteTests,
    afkDuration,
    charStats,
    punctuation,
    numbers,
    funbox: resultFunboxes,
  } = result;

  const {
    enabled,
    gainMultiplier,
    maxDailyBonus,
    minDailyBonus,
    funboxBonus: funboxBonusConfiguration,
  } = xpConfiguration;

  if (mode === "zen" || !enabled) {
    return { xp: 0 };
  }

  const breakdown: XpBreakdown = {};

  const baseXp = Math.round((testDuration - afkDuration) * 2);
  breakdown.base = baseXp;

  let modifier = 1;

  const correctedEverything = charStats
    .slice(1)
    .every((charStat: number) => charStat === 0);

  if (acc === 100) {
    modifier += 0.5;
    breakdown.fullAccuracy = Math.round(baseXp * 0.5);
  } else if (correctedEverything) {
    modifier += 0.25;
    breakdown.corrected = Math.round(baseXp * 0.25);
  }

  if (mode === "quote") {
    modifier += 0.5;
    breakdown.quote = Math.round(baseXp * 0.5);
  } else {
    if (punctuation) {
      modifier += 0.4;
      breakdown.punctuation = Math.round(baseXp * 0.4);
    }
    if (numbers) {
      modifier += 0.1;
      breakdown.numbers = Math.round(baseXp * 0.1);
    }
  }

  if (funboxBonusConfiguration > 0 && resultFunboxes.length !== 0) {
    const funboxModifier = resultFunboxes.reduce((sum, funboxName) => {
      const funbox = getFunbox(funboxName);
      const difficultyLevel = funbox?.difficultyLevel ?? 0;
      return sum + Math.max(difficultyLevel * funboxBonusConfiguration, 0);
    }, 0);

    if (funboxModifier > 0) {
      modifier += funboxModifier;
      breakdown.funbox = Math.round(baseXp * funboxModifier);
    }
  }

  if (xpConfiguration.streak.enabled) {
    const streakModifier = parseFloat(
      mapRange(
        streak,
        0,
        xpConfiguration.streak.maxStreakDays,
        0,
        xpConfiguration.streak.maxStreakMultiplier,
        true,
      ).toFixed(1),
    );

    if (streakModifier > 0) {
      modifier += streakModifier;
      breakdown.streak = Math.round(baseXp * streakModifier);
    }
  }

  let incompleteXp = 0;
  if (incompleteTests !== undefined && incompleteTests.length > 0) {
    incompleteTests.forEach((it: { acc: number; seconds: number }) => {
      let mod = (it.acc - 50) / 50;
      if (mod < 0) mod = 0;
      incompleteXp += Math.round(it.seconds * mod);
    });
    breakdown.incomplete = incompleteXp;
  } else if (incompleteTestSeconds && incompleteTestSeconds > 0) {
    incompleteXp = Math.round(incompleteTestSeconds);
    breakdown.incomplete = incompleteXp;
  }

  const accuracyModifier = (acc - 50) / 50;

  let dailyBonus = 0;
  if (isSafeNumber(lastResultTimestamp)) {
    const lastResultDay = getStartOfDayTimestamp(lastResultTimestamp);
    const today = getStartOfDayTimestamp(now);
    if (lastResultDay !== today) {
      const proportionalXp = Math.round(currentTotalXp * 0.05);
      dailyBonus = Math.max(
        Math.min(maxDailyBonus, proportionalXp),
        minDailyBonus,
      );
      breakdown.daily = dailyBonus;
    }
  }

  const xpWithModifiers = Math.round(baseXp * modifier);

  const xpAfterAccuracy = Math.round(xpWithModifiers * accuracyModifier);
  breakdown.accPenalty = xpWithModifiers - xpAfterAccuracy;

  const totalXp =
    Math.round((xpAfterAccuracy + incompleteXp) * gainMultiplier) + dailyBonus;

  if (gainMultiplier !== 1) {
    breakdown.configMultiplier = gainMultiplier;
  }

  return {
    xp: totalXp,
    dailyBonus: dailyBonus > 0,
    breakdown,
  };
}
