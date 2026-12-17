import { existsSync } from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";

const desktopRoot = path.resolve(import.meta.dirname, "..");
const upstreamTs = path.resolve(desktopRoot, "../../frontend/src/ts");
const overlayDir = path.resolve(desktopRoot, "overlay");

/** upstream module (relative to frontend/src/ts) -> replacement (relative to overlay/) */
export const overlayMap: Record<string, string> = {
  "ape/adapters/ts-rest-adapter.ts": "ape/adapters/ts-rest-adapter.ts",
  "auth/providers/firebase.ts": "auth/providers/firebase.ts",
  "integrations/firebase-app.ts": "integrations/firebase-app.ts",
  "integrations/analytics.ts": "integrations/analytics.ts",
  "integrations/sentry.ts": "integrations/sentry.ts",
  "integrations/ads/index.ts": "integrations/ads/index.ts",
  "elements/psa.tsx": "elements/psa.tsx",
  "utils/version.ts": "utils/version.ts",
  "test/wikipedia.ts": "test/wikipedia.ts",
  "test/poetry.ts": "test/poetry.ts",
  "cookies.ts": "cookies.ts",
};

const byUpstream = new Map(
  Object.entries(overlayMap).map(([up, rep]) => [
    path.join(upstreamTs, up),
    path.join(overlayDir, rep),
  ]),
);

function stripQuery(id: string): string {
  return id.replace(/[?#].*$/, "");
}

export function desktopOverlay(): Plugin {
  return {
    name: "desktop-overlay",
    enforce: "pre",
    buildStart() {
      for (const [upstream, replacement] of byUpstream) {
        if (!existsSync(upstream)) {
          throw new Error(
            `desktop overlay: upstream module no longer exists: ${upstream}`,
          );
        }
        if (!existsSync(replacement)) {
          throw new Error(
            `desktop overlay: replacement missing: ${replacement}`,
          );
        }
      }
    },
    async resolveId(source, importer, options) {
      const resolved = await this.resolve(source, importer, {
        ...options,
        skipSelf: true,
      });
      if (resolved === null) return null;
      const target = byUpstream.get(path.normalize(stripQuery(resolved.id)));
      if (target === undefined) return resolved;
      // a replacement may import the module it replaces
      if (importer !== undefined && stripQuery(importer) === target) {
        return resolved;
      }
      return target;
    },
  };
}
