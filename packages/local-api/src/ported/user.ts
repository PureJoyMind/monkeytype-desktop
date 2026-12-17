/**
 * Ported from upstream, mongo removed. Every function mutates the given
 * `LocalUser` in memory; the caller persists it (requests are serialized).
 *
 * - backend/src/dal/user.ts: resetUser, clearPb, addResultFilterPreset,
 *   removeResultFilterPreset, addTag, editTag, removeTag, removeTagPb,
 *   updateLbMemory, checkIfPb, checkIfTagPb, updateTypingStats, incrementXp,
 *   incrementTestActivity, addTheme, removeTheme, editTheme, addFavoriteQuote,
 *   removeFavoriteQuote, updateStreak, setStreakHourOffset
 * - backend/src/api/controllers/user.ts: generateCurrentTestActivity
 *   (date-fns replaced by plain UTC math)
 *
 * Reused directly from upstream (not copied): backend/src/utils/pb.ts
 */
import type {
  CountByYearAndDay,
  CustomTheme,
  ResultFilters,
  TestActivity,
  UserStreak,
  UserTag,
} from "@monkeytype/schemas/users";
import type { Mode, Mode2 } from "@monkeytype/schemas/shared";
import type { Result as ResultType } from "@monkeytype/schemas/results";
import {
  MILLISECONDS_IN_DAY,
  MILISECONDS_IN_HOUR,
  getStartOfDayTimestamp,
} from "@monkeytype/util/date-and-time";
import { LocalApiError } from "../errors";
import { generateId } from "../ids";
import {
  canFunboxGetPb,
  checkAndUpdatePb,
} from "../../../../backend/src/utils/pb";
import { emptyPersonalBests, type LocalUser } from "../user";

type Result = Omit<ResultType<Mode>, "_id" | "name">;

//dal/user.ts: resetUser
export function resetUser(user: LocalUser): void {
  user.personalBests = emptyPersonalBests();
  user.lbPersonalBests = { time: {} };
  user.completedTests = 0;
  user.startedTests = 0;
  user.timeTyping = 0;
  user.lbMemory = {};
  user.profileDetails = { bio: "", keyboard: "", socialProfiles: {} };
  user.favoriteQuotes = {};
  user.customThemes = [];
  user.tags = [];
  user.xp = 0;
  user.streak = { length: 0, lastResultTimestamp: 0, maxLength: 0 };
  user.testActivity = {};
  //filter presets reference tags, deviation: upstream keeps them
  user.resultFilterPresets = [];
  delete user.discordAvatar;
  delete user.discordId;
}

//dal/user.ts: clearPb
export function clearPb(user: LocalUser): void {
  user.personalBests = emptyPersonalBests();
  user.lbPersonalBests = { time: {} };
}

//dal/user.ts: addResultFilterPreset
export function addResultFilterPreset(
  user: LocalUser,
  resultFilter: ResultFilters,
  maxFiltersPerUser: number,
): string {
  const presets = (user.resultFilterPresets ??= []);
  if (maxFiltersPerUser === 0 || presets.length >= maxFiltersPerUser) {
    throw new LocalApiError(409, "Maximum number of custom filters reached");
  }
  const _id = generateId();
  presets.push({ ...resultFilter, _id });
  return _id;
}

//dal/user.ts: removeResultFilterPreset
export function removeResultFilterPreset(user: LocalUser, id: string): void {
  const presets = user.resultFilterPresets ?? [];
  if (!presets.some((it) => it._id === id)) {
    throw new LocalApiError(404, "Custom filter not found");
  }
  user.resultFilterPresets = presets.filter((it) => it._id !== id);
}

//dal/user.ts: addTag
export function addTag(user: LocalUser, name: string): UserTag {
  const tags = (user.tags ??= []);
  if (tags.length >= 15) {
    throw new LocalApiError(400, "Maximum number of tags reached");
  }
  const tag: UserTag = {
    _id: generateId(),
    name,
    personalBests: emptyPersonalBests(),
  };
  tags.push(tag);
  return tag;
}

function findTag(user: LocalUser, id: string): UserTag {
  const tag = user.tags?.find((it) => it._id === id);
  if (tag === undefined) throw new LocalApiError(404, "Tag not found");
  return tag;
}

//dal/user.ts: editTag
export function editTag(user: LocalUser, id: string, name: string): void {
  findTag(user, id).name = name;
}

//dal/user.ts: removeTag
export function removeTag(user: LocalUser, id: string): void {
  findTag(user, id);
  user.tags = (user.tags ?? []).filter((it) => it._id !== id);
}

//dal/user.ts: removeTagPb
export function removeTagPb(user: LocalUser, id: string): void {
  findTag(user, id).personalBests = emptyPersonalBests();
}

//dal/user.ts: updateLbMemory
export function updateLbMemory(
  user: LocalUser,
  mode: Mode,
  mode2: Mode2<Mode>,
  language: string,
  rank: number,
): void {
  const lbMemory = (user.lbMemory ??= {}) as Record<
    string,
    Record<string, Record<string, number>>
  >;
  const byMode = (lbMemory[mode] ??= {});
  const byMode2 = (byMode[mode2] ??= {});
  byMode2[language] = rank;
}

function stopOnLetterWithBadAcc(result: Result): boolean {
  return (
    "stopOnLetter" in result && result.stopOnLetter === true && result.acc < 100
  );
}

//dal/user.ts: checkIfPb (persisting done by the caller)
export function checkIfPb(user: LocalUser, result: Result): boolean {
  if (!canFunboxGetPb(result)) return false;
  if (stopOnLetterWithBadAcc(result)) return false;
  if (result.mode === "quote") return false;

  user.personalBests ??= emptyPersonalBests();
  user.lbPersonalBests ??= { time: {} };

  const pb = checkAndUpdatePb(user.personalBests, user.lbPersonalBests, result);
  if (!pb.isPb) return false;

  user.personalBests = pb.personalBests;
  if (pb.lbPersonalBests) user.lbPersonalBests = pb.lbPersonalBests;
  return true;
}

//dal/user.ts: checkIfTagPb (persisting done by the caller)
export function checkIfTagPb(user: LocalUser, result: Result): string[] {
  if (user.tags === undefined || user.tags.length === 0) return [];
  if (!canFunboxGetPb(result)) return [];
  if (stopOnLetterWithBadAcc(result)) return [];
  if (result.mode === "quote") return [];

  const resultTags = result.tags ?? [];
  const ret: string[] = [];
  for (const tag of user.tags) {
    if (!resultTags.includes(tag._id)) continue;
    tag.personalBests ??= emptyPersonalBests();
    const tagPb = checkAndUpdatePb(tag.personalBests, undefined, result);
    if (tagPb.isPb) {
      tag.personalBests = tagPb.personalBests;
      ret.push(tag._id);
    }
  }
  return ret;
}

//dal/user.ts: updateTypingStats
export function updateTypingStats(
  user: LocalUser,
  restartCount: number,
  timeTyping: number,
): void {
  user.startedTests = (user.startedTests ?? 0) + restartCount + 1;
  user.completedTests = (user.completedTests ?? 0) + 1;
  user.timeTyping = (user.timeTyping ?? 0) + timeTyping;
}

//dal/user.ts: incrementXp
export function incrementXp(user: LocalUser, xp: number): void {
  if (isNaN(xp)) xp = 0;
  user.xp = (user.xp ?? 0) + xp;
}

//dal/user.ts: incrementTestActivity
export function incrementTestActivity(
  user: LocalUser,
  timestamp: number,
): void {
  const activity = (user.testActivity ??= {});
  const date = new Date(timestamp);
  const year = date.getUTCFullYear();
  const dayOfYear =
    Math.floor(
      (Date.UTC(year, date.getUTCMonth(), date.getUTCDate()) -
        Date.UTC(year, 0, 1)) /
        MILLISECONDS_IN_DAY,
    ) + 1;

  const days = (activity[year] ??= []);
  while (days.length < dayOfYear) days.push(null);
  days[dayOfYear - 1] = (days[dayOfYear - 1] ?? 0) + 1;
}

//dal/user.ts: addTheme
export function addTheme(
  user: LocalUser,
  { name, colors }: Omit<CustomTheme, "_id">,
): { _id: string; name: string } {
  const themes = (user.customThemes ??= []);
  if (themes.length >= 20) {
    throw new LocalApiError(409, "Maximum number of custom themes reached");
  }
  const _id = generateId();
  themes.push({ _id, name, colors });
  return { _id, name };
}

function findTheme(user: LocalUser, id: string): CustomTheme {
  const theme = user.customThemes?.find((it) => it._id === id);
  if (theme === undefined) {
    throw new LocalApiError(404, "Custom theme not found");
  }
  return theme;
}

//dal/user.ts: removeTheme
export function removeTheme(user: LocalUser, id: string): void {
  findTheme(user, id);
  user.customThemes = (user.customThemes ?? []).filter((it) => it._id !== id);
}

//dal/user.ts: editTheme
export function editTheme(
  user: LocalUser,
  id: string,
  { name, colors }: Omit<CustomTheme, "_id">,
): void {
  const theme = findTheme(user, id);
  theme.name = name;
  theme.colors = colors;
}

//dal/user.ts: addFavoriteQuote
export function addFavoriteQuote(
  user: LocalUser,
  language: string,
  quoteId: string,
  maxQuotes: number,
): void {
  const favorites = (user.favoriteQuotes ??= {}) as Record<string, string[]>;
  const total = Object.values(favorites).reduce(
    (sum, it) => sum + it.length,
    0,
  );
  if (total >= maxQuotes) {
    throw new LocalApiError(409, "Maximum number of favorite quotes reached");
  }
  const list = (favorites[language] ??= []);
  if (!list.includes(quoteId)) list.push(quoteId);
}

//dal/user.ts: removeFavoriteQuote
export function removeFavoriteQuote(
  user: LocalUser,
  language: string,
  quoteId: string,
): void {
  const favorites = (user.favoriteQuotes ??= {}) as Record<string, string[]>;
  const list = favorites[language];
  if (list !== undefined) {
    favorites[language] = list.filter((it) => it !== quoteId);
  }
}

//dal/user.ts: updateStreak. Returns the new streak length. `now` replaces Date.now().
export function updateStreak(
  user: LocalUser,
  timestamp: number,
  now: number,
): number {
  const streak: UserStreak = {
    lastResultTimestamp: user.streak?.lastResultTimestamp ?? 0,
    length: user.streak?.length ?? 0,
    maxLength: user.streak?.maxLength ?? 0,
    hourOffset: user.streak?.hourOffset,
  };

  const offset = (streak.hourOffset ?? 0) * MILISECONDS_IN_HOUR;
  const lastDay = getStartOfDayTimestamp(streak.lastResultTimestamp, offset);
  const yesterday = getStartOfDayTimestamp(now - MILLISECONDS_IN_DAY, offset);
  const today = getStartOfDayTimestamp(now, offset);

  if (lastDay === yesterday) {
    streak.length += 1;
  } else if (lastDay !== today) {
    streak.length = 1;
  }

  if (streak.length > streak.maxLength) streak.maxLength = streak.length;
  streak.lastResultTimestamp = timestamp;

  if (user.streak?.hourOffset === 0) {
    delete streak.hourOffset;
  }
  if (streak.hourOffset === undefined) delete streak.hourOffset;

  user.streak = streak;
  return streak.length;
}

//dal/user.ts: setStreakHourOffset
export function setStreakHourOffset(
  user: LocalUser,
  hourOffset: number,
  now: number,
): void {
  user.streak = {
    lastResultTimestamp: 0,
    length: 0,
    maxLength: 0,
    ...user.streak,
    hourOffset,
  };
  user.streak.lastResultTimestamp = now;
}

function daysInYear(year: number): number {
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  return leap ? 366 : 365;
}

//controllers/user.ts: generateCurrentTestActivity
export function generateCurrentTestActivity(
  testActivity: CountByYearAndDay | undefined,
  now: number,
): TestActivity | undefined {
  const year = new Date(now).getUTCFullYear();
  const thisYearStart = Date.UTC(year, 0, 1);

  let thisYearData = testActivity?.[year.toString()];
  let lastYearData = testActivity?.[(year - 1).toString()];

  if (lastYearData === undefined && thisYearData === undefined) {
    return undefined;
  }

  lastYearData = [...(lastYearData ?? [])];
  thisYearData = [...(thisYearData ?? [])];

  //make sure lastYearData covers the full year
  const lastYearDays = daysInYear(year - 1);
  while (lastYearData.length < lastYearDays) {
    lastYearData.push(null);
  }
  //use enough days of the last year to have 372 days in total to always fill the first week of the graph
  lastYearData = lastYearData.slice(-372 + thisYearData.length);

  return {
    testsByDays: [...lastYearData, ...thisYearData],
    lastDay: thisYearStart + (thisYearData.length - 1) * MILLISECONDS_IN_DAY,
  };
}
