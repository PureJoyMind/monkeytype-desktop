/**
 * Ported from backend/src/api/controllers/user.ts (+ dal/user.ts via ../ported/user.ts).
 * Server-only routes (signup, email/password, discord, inbox, reports, friends)
 * answer with an offline response.
 */
import type { contract } from "@monkeytype/contracts";
import type { PersonalBest, PersonalBests } from "@monkeytype/schemas/shared";
import type {
  UserProfile,
  UserProfileDetails,
} from "@monkeytype/schemas/users";
import { LocalApiError, notAvailableOffline } from "../errors";
import * as UserOps from "../ported/user";
import {
  CONFIG_KEY,
  loadUser,
  notFound,
  ok,
  PRESETS_KEY,
  saveUser,
  USER_KEY,
  type HandlerTree,
} from "./types";

function sanitizeString(value: string | undefined): string | undefined {
  return value?.replace(/[<>]/g, "").trim();
}

export const usersHandlers: HandlerTree<typeof contract.users> = {
  async get(_req, ctx) {
    const user = await loadUser(ctx);
    //lbPersonalBests and testActivity are internal / returned in another shape
    const { lbPersonalBests: _lb, testActivity, ...relevant } = user;
    return ok("User data retrieved", {
      ...relevant,
      isPremium: false,
      allTimeLbs: { time: {} },
      testActivity: UserOps.generateCurrentTestActivity(
        testActivity,
        ctx.now(),
      ),
      inboxUnreadSize: 0,
    });
  },

  create: notAvailableOffline,

  async getNameAvailability() {
    return ok("Name availability checked", { available: true });
  },

  async delete(_req, { store }) {
    //the next request creates a fresh local user
    await store.deleteDoc(USER_KEY);
    await store.deleteDoc(CONFIG_KEY);
    await store.deleteDoc(PRESETS_KEY);
    await store.deleteAllResults();
    return ok("User deleted", null);
  },

  async reset(_req, ctx) {
    const user = await loadUser(ctx);
    UserOps.resetUser(user);
    await saveUser(ctx, user);
    await ctx.store.deleteDoc(CONFIG_KEY);
    await ctx.store.deleteDoc(PRESETS_KEY);
    await ctx.store.deleteAllResults();
    return ok("User reset", null);
  },

  async updateName({ body }, ctx) {
    const user = await loadUser(ctx);
    user.name = body.name;
    delete user.needsToChangeName;
    await saveUser(ctx, user);
    return ok("User's name updated", null);
  },

  async updateLeaderboardMemory({ body }, ctx) {
    const user = await loadUser(ctx);
    UserOps.updateLbMemory(
      user,
      body.mode,
      body.mode2,
      body.language,
      body.rank,
    );
    await saveUser(ctx, user);
    return ok("Leaderboard memory updated", null);
  },

  updateEmail: notAvailableOffline,
  updatePassword: notAvailableOffline,

  async getPersonalBests({ query }, ctx) {
    const user = await loadUser(ctx);
    const byMode = user.personalBests?.[query.mode] as
      | Record<string, PersonalBest[]>
      | undefined;
    const data =
      query.mode2 !== undefined ? byMode?.[query.mode2] : (byMode as unknown);
    //same loose typing as upstream (the contract says single PersonalBest)
    return ok(
      "Personal bests retrieved",
      (data ?? null) as PersonalBest | null,
    );
  },

  async deletePersonalBests(_req, ctx) {
    const user = await loadUser(ctx);
    UserOps.clearPb(user);
    await saveUser(ctx, user);
    return ok("Personal bests cleared", null);
  },

  async optOutOfLeaderboards(_req, ctx) {
    const user = await loadUser(ctx);
    user.lbOptOut = true;
    await saveUser(ctx, user);
    return ok("Opted out of leaderboards", null);
  },

  async addResultFilterPreset({ body }, ctx) {
    const user = await loadUser(ctx);
    const id = UserOps.addResultFilterPreset(
      user,
      body,
      ctx.configuration.results.filterPresets.maxPresetsPerUser,
    );
    await saveUser(ctx, user);
    return ok("Result filter preset created", id);
  },

  async removeResultFilterPreset({ params }, ctx) {
    const user = await loadUser(ctx);
    UserOps.removeResultFilterPreset(user, params.presetId);
    await saveUser(ctx, user);
    return ok("Result filter preset deleted", null);
  },

  async getTags(_req, ctx) {
    const user = await loadUser(ctx);
    return ok("Tags retrieved", user.tags ?? []);
  },

  async createTag({ body }, ctx) {
    const user = await loadUser(ctx);
    const tag = UserOps.addTag(user, body.tagName);
    await saveUser(ctx, user);
    return ok("Tag updated", tag);
  },

  async editTag({ body }, ctx) {
    const user = await loadUser(ctx);
    UserOps.editTag(user, body.tagId, body.newName);
    await saveUser(ctx, user);
    return ok("Tag updated", null);
  },

  async deleteTag({ params }, ctx) {
    const user = await loadUser(ctx);
    UserOps.removeTag(user, params.tagId);
    await saveUser(ctx, user);
    return ok("Tag deleted", null);
  },

  async deleteTagPersonalBest({ params }, ctx) {
    const user = await loadUser(ctx);
    UserOps.removeTagPb(user, params.tagId);
    await saveUser(ctx, user);
    return ok("Tag PB cleared", null);
  },

  async getCustomThemes(_req, ctx) {
    const user = await loadUser(ctx);
    return ok("Custom themes retrieved", user.customThemes ?? []);
  },

  async addCustomTheme({ body }, ctx) {
    const user = await loadUser(ctx);
    const theme = UserOps.addTheme(user, body);
    await saveUser(ctx, user);
    return ok("Custom theme added", theme);
  },

  async deleteCustomTheme({ body }, ctx) {
    const user = await loadUser(ctx);
    UserOps.removeTheme(user, body.themeId);
    await saveUser(ctx, user);
    return ok("Custom theme removed", null);
  },

  async editCustomTheme({ body }, ctx) {
    const user = await loadUser(ctx);
    UserOps.editTheme(user, body.themeId, body.theme);
    await saveUser(ctx, user);
    return ok("Custom theme updated", null);
  },

  getDiscordOAuth: notAvailableOffline,
  linkDiscord: notAvailableOffline,
  unlinkDiscord: notAvailableOffline,

  async getStats(_req, ctx) {
    const { startedTests, completedTests, timeTyping } = await loadUser(ctx);
    return ok("Personal stats retrieved", {
      startedTests,
      completedTests,
      timeTyping,
    });
  },

  async setStreakHourOffset({ body }, ctx) {
    const user = await loadUser(ctx);
    if (
      user.streak?.hourOffset !== undefined &&
      user.streak.hourOffset !== null
    ) {
      throw new LocalApiError(403, "Streak hour offset already set");
    }
    UserOps.setStreakHourOffset(user, body.hourOffset, ctx.now());
    await saveUser(ctx, user);
    return ok("Streak hour offset set", null);
  },

  async getFavoriteQuotes(_req, ctx) {
    const user = await loadUser(ctx);
    return ok("Favorite quotes retrieved", user.favoriteQuotes ?? {});
  },

  async addQuoteToFavorites({ body }, ctx) {
    const user = await loadUser(ctx);
    UserOps.addFavoriteQuote(
      user,
      body.language,
      body.quoteId,
      ctx.configuration.quotes.maxFavorites,
    );
    await saveUser(ctx, user);
    return ok("Quote added to favorites", null);
  },

  async removeQuoteFromFavorites({ body }, ctx) {
    const user = await loadUser(ctx);
    UserOps.removeFavoriteQuote(user, body.language, body.quoteId);
    await saveUser(ctx, user);
    return ok("Quote removed from favorites", null);
  },

  /** Only the local user's own profile exists. */
  async getProfile({ params }, ctx) {
    const user = await loadUser(ctx);
    if (params.uidOrName !== user.uid && params.uidOrName !== user.name) {
      return notFound("User not found");
    }

    const pick = (
      src: Record<string, PersonalBest[]> | undefined,
      keys: string[],
    ): Record<string, PersonalBest[]> =>
      Object.fromEntries(
        keys.flatMap((key) => {
          const value = src?.[key];
          return value === undefined ? [] : [[key, value]];
        }),
      );

    const personalBests: PersonalBests = user.personalBests;
    const profile: UserProfile = {
      uid: user.uid,
      name: user.name,
      addedAt: user.addedAt,
      typingStats: {
        completedTests: user.completedTests,
        startedTests: user.startedTests,
        timeTyping: user.timeTyping,
      },
      personalBests: {
        time: pick(personalBests.time, ["15", "30", "60", "120"]),
        words: pick(personalBests.words, ["10", "25", "50", "100"]),
      },
      xp: user.xp,
      streak: user.streak?.length ?? 0,
      maxStreak: user.streak?.maxLength ?? 0,
      lbOptOut: user.lbOptOut,
      isPremium: false,
      inventory: user.inventory,
      allTimeLbs: { time: {} },
      details: user.profileDetails,
      testActivity: user.profileDetails?.showActivityOnPublicProfile
        ? UserOps.generateCurrentTestActivity(user.testActivity, ctx.now())
        : undefined,
    };
    return ok("Profile retrieved", profile);
  },

  async updateProfile({ body }, ctx) {
    const user = await loadUser(ctx);
    const {
      bio,
      keyboard,
      socialProfiles,
      selectedBadgeId,
      showActivityOnPublicProfile,
    } = body;

    user.inventory?.badges.forEach((badge) => {
      if (badge.id === selectedBadgeId) {
        badge.selected = true;
      } else {
        delete badge.selected;
      }
    });

    const updates: Partial<UserProfileDetails> = {
      bio: sanitizeString(bio),
      keyboard: sanitizeString(keyboard),
      socialProfiles: Object.fromEntries(
        Object.entries(socialProfiles ?? {}).map(([key, value]) => [
          key,
          sanitizeString(value),
        ]),
      ),
      showActivityOnPublicProfile,
    };

    //like upstream only defined values are merged into the stored details
    const details: UserProfileDetails = { ...user.profileDetails };
    if (updates.bio !== undefined) details.bio = updates.bio;
    if (updates.keyboard !== undefined) details.keyboard = updates.keyboard;
    if (updates.showActivityOnPublicProfile !== undefined) {
      details.showActivityOnPublicProfile = updates.showActivityOnPublicProfile;
    }
    const socials = Object.fromEntries(
      Object.entries(updates.socialProfiles ?? {}).filter(
        ([, value]) => value !== undefined,
      ),
    );
    if (Object.keys(socials).length > 0) {
      details.socialProfiles = { ...details.socialProfiles, ...socials };
    }
    user.profileDetails = details;
    await saveUser(ctx, user);
    return ok("Profile updated", updates as UserProfileDetails);
  },

  async getInbox() {
    return ok("Inbox retrieved", { inbox: [], maxMail: 0 });
  },

  async updateInbox() {
    return ok("Inbox updated", null);
  },

  report: notAvailableOffline,
  verificationEmail: notAvailableOffline,
  forgotPasswordEmail: notAvailableOffline,

  async revokeAllTokens() {
    return ok("All tokens revoked", null);
  },

  async getTestActivity(_req, ctx) {
    //premium only upstream, free locally
    const user = await loadUser(ctx);
    return ok("Test activity data retrieved", user.testActivity ?? null);
  },

  async getCurrentTestActivity(_req, ctx) {
    const user = await loadUser(ctx);
    return ok(
      "Current test activity data retrieved",
      UserOps.generateCurrentTestActivity(user.testActivity, ctx.now()) ?? null,
    );
  },

  async getStreak(_req, ctx) {
    const user = await loadUser(ctx);
    return ok("Streak data retrieved", user.streak ?? null);
  },

  async getFriends() {
    return ok("Friends retrieved", []);
  },
};
