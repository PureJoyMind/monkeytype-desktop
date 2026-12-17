/**
 * Routes that exist for the online service. The frontend may still call some
 * of them; those get empty data, everything else answers 503 "Not available offline".
 */
import type { contract } from "@monkeytype/contracts";
import { notAvailableOffline } from "../errors";
import { LOCAL_CONFIGURATION } from "../configuration";
import { loadUser, ok, type HandlerTree } from "./types";

export const adminHandlers: HandlerTree<typeof contract.admin> = {
  test: notAvailableOffline,
  toggleBan: notAvailableOffline,
  clearStreakHourOffset: notAvailableOffline,
  deleteUser: notAvailableOffline,
  acceptReports: notAvailableOffline,
  rejectReports: notAvailableOffline,
  sendForgotPasswordEmail: notAvailableOffline,
  getSavedEventLog: notAvailableOffline,
};

export const apeKeysHandlers: HandlerTree<typeof contract.apeKeys> = {
  async get() {
    return ok("ApeKeys retrieved", {});
  },
  add: notAvailableOffline,
  save: notAvailableOffline,
  delete: notAvailableOffline,
};

export const psasHandlers: HandlerTree<typeof contract.psas> = {
  async get() {
    return ok("PSAs retrieved", []);
  },
};

export const publicHandlers: HandlerTree<typeof contract.public> = {
  async getSpeedHistogram() {
    return ok("Speed histogram retrieved", {});
  },
  async getTypingStats(_req, ctx) {
    const user = await loadUser(ctx);
    return ok("Public typing stats retrieved", {
      testsCompleted: user.completedTests ?? 0,
      testsStarted: user.startedTests ?? 0,
      timeTyping: user.timeTyping ?? 0,
    });
  },
};

export const leaderboardsHandlers: HandlerTree<typeof contract.leaderboards> = {
  get: notAvailableOffline,
  getRank: notAvailableOffline,
  getDaily: notAvailableOffline,
  getDailyRank: notAvailableOffline,
  getWeeklyXp: notAvailableOffline,
  getWeeklyXpRank: notAvailableOffline,
};

export const configurationHandlers: HandlerTree<typeof contract.configuration> =
  {
    async get(_req, { configuration }) {
      return ok("Configuration retrieved", configuration);
    },
    update: notAvailableOffline,
    async getSchema() {
      return ok("Configuration schema retrieved", {});
    },
  };

export const devHandlers: HandlerTree<typeof contract.dev> = {
  generateData: notAvailableOffline,
  addDebugInboxItem: notAvailableOffline,
};

export const quotesHandlers: HandlerTree<typeof contract.quotes> = {
  async get() {
    return ok("Quote submissions retrieved", []);
  },
  async isSubmissionEnabled() {
    return ok("Submission status retrieved", {
      isEnabled: LOCAL_CONFIGURATION.quotes.submissionsEnabled,
    });
  },
  add: notAvailableOffline,
  approveSubmission: notAvailableOffline,
  rejectSubmission: notAvailableOffline,
  async getRating() {
    return ok("Rating retrieved", null);
  },
  addRating: notAvailableOffline,
  report: notAvailableOffline,
};

export const webhooksHandlers: HandlerTree<typeof contract.webhooks> = {
  postGithubRelease: notAvailableOffline,
};

export const connectionsHandlers: HandlerTree<typeof contract.connections> = {
  async get() {
    return ok("Connections retrieved", []);
  },
  create: notAvailableOffline,
  delete: notAvailableOffline,
  update: notAvailableOffline,
};
