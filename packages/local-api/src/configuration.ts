import type { Configuration } from "@monkeytype/schemas/configuration";

/**
 * Configuration returned by `GET /configuration`: every feature that needs a
 * server (accounts, leaderboards, premium, inbox, connections, ape keys,
 * quote submissions/reports, profiles, discord) is disabled, local result saving,
 * xp, streaks, filter presets and tags are enabled.
 */
export const LOCAL_CONFIGURATION: Configuration = {
  maintenance: false,
  dev: { responseSlowdownMs: 0 },
  quotes: {
    reporting: { enabled: false, maxReports: 0, contentReportLimit: 0 },
    submissionsEnabled: false,
    maxFavorites: 500,
  },
  results: {
    savingEnabled: true,
    objectHashCheckEnabled: false,
    filterPresets: { enabled: true, maxPresetsPerUser: 8 },
    limits: { regularUser: 1_000_000, premiumUser: 1_000_000 },
    maxBatchSize: 1000,
    savedEventLog: { enabled: false, required: false, minWpm: 130, keys: [] },
  },
  users: {
    signUp: false,
    lastHashesCheck: { enabled: false, maxHashes: 0 },
    autoBan: { enabled: false, maxCount: 5, maxHours: 1 },
    profiles: { enabled: false },
    discordIntegration: { enabled: false },
    xp: {
      enabled: true,
      funboxBonus: 0.1,
      gainMultiplier: 1,
      maxDailyBonus: 1000,
      minDailyBonus: 100,
      streak: { enabled: true, maxStreakDays: 100, maxStreakMultiplier: 2 },
    },
    inbox: { enabled: false, maxMail: 0 },
    premium: { enabled: false },
  },
  admin: { endpointsEnabled: false },
  apeKeys: {
    endpointsEnabled: false,
    acceptKeys: false,
    maxKeysPerUser: 0,
    apeKeyBytes: 24,
    apeKeySaltRounds: 5,
  },
  rateLimiting: {
    badAuthentication: { enabled: false, penalty: 0, flaggedStatusCodes: [] },
  },
  dailyLeaderboards: {
    enabled: false,
    leaderboardExpirationTimeInDays: 0,
    maxResults: 0,
    validModeRules: [],
    scheduleRewardsModeRules: [],
    topResultsToAnnounce: 1,
    xpRewardBrackets: [],
  },
  leaderboards: {
    minTimeTyping: 0,
    weeklyXp: { enabled: false, expirationTimeInDays: 0, xpRewardBrackets: [] },
  },
  connections: { enabled: false, maxPerUser: 0 },
};
