import type { contract } from "@monkeytype/contracts";
import { configsHandlers, presetsHandlers } from "./configs";
import {
  adminHandlers,
  apeKeysHandlers,
  configurationHandlers,
  connectionsHandlers,
  devHandlers,
  leaderboardsHandlers,
  psasHandlers,
  publicHandlers,
  quotesHandlers,
  webhooksHandlers,
} from "./offline";
import { resultsHandlers } from "./results";
import type { HandlerTree } from "./types";
import { usersHandlers } from "./users";

/** One handler per contract route. A missing handler is a compile error. */
export const handlers: HandlerTree<typeof contract> = {
  admin: adminHandlers,
  apeKeys: apeKeysHandlers,
  configs: configsHandlers,
  presets: presetsHandlers,
  psas: psasHandlers,
  public: publicHandlers,
  leaderboards: leaderboardsHandlers,
  results: resultsHandlers,
  configuration: configurationHandlers,
  dev: devHandlers,
  users: usersHandlers,
  quotes: quotesHandlers,
  webhooks: webhooksHandlers,
  connections: connectionsHandlers,
};
