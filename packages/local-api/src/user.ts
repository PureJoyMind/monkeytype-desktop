import type {
  CountByYearAndDay,
  ResultFilters,
  User,
} from "@monkeytype/schemas/users";
import type { LbPersonalBests } from "../../../backend/src/utils/pb";

/** Uid of the one and only local user. Also used as `uid` of saved results. */
export const LOCAL_USER_UID = "local_user";
export const LOCAL_USER_NAME = "local";
export const LOCAL_USER_EMAIL = "local@monkeytype.local";

/** The user document as stored. Superset of the contract's `User`, minus the computed fields. */
export type LocalUser = Omit<
  User,
  "allTimeLbs" | "testActivity" | "isPremium" | "resultFilterPresets"
> & {
  resultFilterPresets?: ResultFilters[];
  lbPersonalBests?: LbPersonalBests;
  testActivity?: CountByYearAndDay;
};

export function emptyPersonalBests(): User["personalBests"] {
  return { time: {}, words: {}, quote: {}, zen: {}, custom: {} };
}

export function createDefaultUser(now: number): LocalUser {
  return {
    name: LOCAL_USER_NAME,
    email: LOCAL_USER_EMAIL,
    uid: LOCAL_USER_UID,
    addedAt: now,
    verified: true,
    //no leaderboards offline
    lbOptOut: true,
    personalBests: emptyPersonalBests(),
    lbPersonalBests: { time: {} },
    completedTests: 0,
    startedTests: 0,
    timeTyping: 0,
    xp: 0,
    streak: { length: 0, maxLength: 0, lastResultTimestamp: 0 },
    tags: [],
    customThemes: [],
    resultFilterPresets: [],
    favoriteQuotes: {},
    lbMemory: {},
    quoteRatings: {},
    profileDetails: { bio: "", keyboard: "", socialProfiles: {} },
    testActivity: {},
  };
}
