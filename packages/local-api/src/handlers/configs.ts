/** Ported from backend/src/api/controllers/{config,preset}.ts and dal/{config,preset}.ts. */
import type { contract } from "@monkeytype/contracts";
import type { PartialConfig } from "@monkeytype/schemas/configs";
import type { Preset } from "@monkeytype/schemas/presets";
import { LocalApiError } from "../errors";
import { generateId } from "../ids";
import { CONFIG_KEY, ok, PRESETS_KEY, type HandlerTree } from "./types";

//dal/config.ts: configLegacyProperties
const LEGACY_CONFIG_KEYS = new Set([
  "swapEscAndTab",
  "quickTab",
  "chartStyle",
  "chartAverage10",
  "chartAverage100",
  "alwaysShowCPM",
  "resultFilters",
  "chartAccuracy",
  "liveSpeed",
  "extraTestColor",
  "savedLayout",
  "showTimerBar",
  "showDiscordDot",
  "maxConfidence",
  "capsLockBackspace",
  "showAvg",
  "enableAds",
]);

//dal/preset.ts: MAX_PRESETS
const MAX_PRESETS = 10;

export const configsHandlers: HandlerTree<typeof contract.configs> = {
  async get(_req, { store }) {
    const config = await store.getDoc<PartialConfig>(CONFIG_KEY);
    return ok("Configuration retrieved", config ?? null);
  },
  async save({ body }, { store }) {
    const existing =
      (await store.getDoc<Record<string, unknown>>(CONFIG_KEY)) ?? {};
    const merged: Record<string, unknown> = Object.fromEntries(
      Object.entries(existing).filter(([key]) => !LEGACY_CONFIG_KEYS.has(key)),
    );
    for (const [key, value] of Object.entries(body)) merged[key] = value;
    await store.setDoc(CONFIG_KEY, merged);
    return ok("Config updated", null);
  },
  async delete(_req, { store }) {
    await store.deleteDoc(CONFIG_KEY);
    return ok("Config deleted", null);
  },
};

export const presetsHandlers: HandlerTree<typeof contract.presets> = {
  async get(_req, { store }) {
    const presets = (await store.getDoc<Preset[]>(PRESETS_KEY)) ?? [];
    return ok("Presets retrieved", presets);
  },
  async add({ body }, { store }) {
    const presets = (await store.getDoc<Preset[]>(PRESETS_KEY)) ?? [];
    if (presets.length >= MAX_PRESETS) {
      throw new LocalApiError(409, "Too many presets");
    }
    const presetId = generateId();
    presets.push({ ...body, _id: presetId });
    await store.setDoc(PRESETS_KEY, presets);
    return ok("Preset created", { presetId });
  },
  async save({ body }, { store }) {
    const presets = (await store.getDoc<Preset[]>(PRESETS_KEY)) ?? [];
    const preset = presets.find((it) => it._id === body._id);
    if (preset !== undefined) {
      const { _id: _ignored, ...update } = body;
      //an empty config is not an update
      if (
        update.config === undefined ||
        Object.keys(update.config).length === 0
      ) {
        delete update.config;
      }
      Object.assign(preset, update);
      await store.setDoc(PRESETS_KEY, presets);
    }
    return ok("Preset updated", null);
  },
  async delete({ params }, { store }) {
    const presets = (await store.getDoc<Preset[]>(PRESETS_KEY)) ?? [];
    const remaining = presets.filter((it) => it._id !== params.presetId);
    if (remaining.length === presets.length) {
      throw new LocalApiError(404, "Preset not found");
    }
    await store.setDoc(PRESETS_KEY, remaining);
    return ok("Preset deleted", null);
  },
};
