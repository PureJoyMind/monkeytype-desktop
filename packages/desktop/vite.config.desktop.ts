import path from "node:path";
import type { Alias, ConfigEnv, Plugin, PluginOption, UserConfig } from "vite";
import { defineConfig } from "vite";
import upstreamConfig from "../../frontend/vite.config";
import { desktopOverlay } from "./vite-plugins/overlay";

const frontendDir = path.resolve(import.meta.dirname, "../../frontend");
const outDir = path.resolve(import.meta.dirname, "dist");

// upstream requires this for production builds; the desktop app has no captcha
process.env["RECAPTCHA_SITE_KEY"] ??= "";
process.env["VITE_MONKEYTYPE_DESKTOP"] = "true";

async function flatten(options: PluginOption): Promise<Plugin[]> {
  const resolved = await options;
  if (Array.isArray(resolved)) {
    return (await Promise.all(resolved.map(flatten))).flat();
  }
  if (resolved === null || resolved === undefined || resolved === false) {
    return [];
  }
  return [resolved as Plugin];
}

function isDropped(plugin: Plugin): boolean {
  const name = plugin.name.toLowerCase();
  return name.startsWith("vite-plugin-pwa") || name.includes("sentry");
}

const EXTERNAL_SCRIPT =
  /<script\b[^>]*\bsrc\s*=\s*["']https?:\/\/[^"']*["'][^>]*>\s*<\/script>/gi;
const EXTERNAL_LINK =
  /<link\b[^>]*\bhref\s*=\s*["']https?:\/\/[^"']*["'][^>]*>/gi;

/** Removes external scripts, stylesheets and preconnects from every page. */
function desktopHtml(): Plugin {
  return {
    name: "desktop-html",
    transformIndexHtml: {
      order: "post",
      handler(html) {
        return html.replace(EXTERNAL_SCRIPT, "").replace(EXTERNAL_LINK, "");
      },
    },
  };
}

/**
 * Upstream boot registers /sw.js outside dev. The PWA plugin is dropped, so
 * emit a worker that does nothing and unregisters itself: registration
 * succeeds quietly and no cache ever gets in the way.
 */
function desktopServiceWorker(): Plugin {
  return {
    name: "desktop-noop-sw",
    apply: "build",
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source:
          "self.addEventListener('install',()=>self.skipWaiting());\n" +
          "self.addEventListener('activate',()=>{self.registration.unregister();});\n",
      });
    },
  };
}

export default defineConfig(async (env: ConfigEnv): Promise<UserConfig> => {
  const base = await (
    upstreamConfig as unknown as (
      env: ConfigEnv,
    ) => Promise<UserConfig> | UserConfig
  )(env);

  const plugins = (await flatten(base.plugins)).filter((p) => !isDropped(p));

  const input = (base.build?.rolldownOptions?.input ?? {}) as Record<
    string,
    string
  >;
  const keep = new Set(["monkeytype", "privacy", "security", "terms", "404"]);
  const filteredInput = Object.fromEntries(
    Object.entries(input).filter(([k]) => keep.has(k)),
  );

  // upstream declares its aliases as an array; anything else is unexpected
  const upstreamAliases: Alias[] = Array.isArray(base.resolve?.alias)
    ? (base.resolve.alias as Alias[])
    : [];
  const aliasEntries = upstreamAliases.filter(
    (a) => !String(a.find).includes("firebase-config"),
  );

  return {
    ...base,
    plugins: [
      desktopOverlay(),
      ...plugins,
      desktopHtml(),
      desktopServiceWorker(),
    ],
    root: path.join(frontendDir, "src"),
    publicDir: path.join(frontendDir, "static"),
    resolve: {
      ...base.resolve,
      alias: [
        ...aliasEntries,
        // overlay files live outside frontend/, so point shared deps at it
        {
          find: /^@ts-rest\/core$/,
          replacement: path.join(frontendDir, "node_modules/@ts-rest/core"),
        },
      ],
    },
    server: { ...base.server, open: false, port: 3000, host: false },
    build: {
      ...base.build,
      outDir,
      emptyOutDir: true,
      rolldownOptions: {
        ...base.build?.rolldownOptions,
        input: filteredInput,
      },
    },
  };
});
