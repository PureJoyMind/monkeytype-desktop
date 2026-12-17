# Monkeytype Desktop — plan & design

An unofficial, fully offline desktop build of Monkeytype, maintained as a
**fork of `monkeytypegame/monkeytype`** that can take upstream updates with a
normal `git merge`.

## Goals

1. Ship the upstream frontend as a native app (Tauri 2) for Windows
   (NSIS + MSI), Linux (deb, rpm, AppImage) and macOS (universal dmg/app: Apple Silicon + Intel).
2. **No network at all.** No Firebase, accounts, analytics, Sentry, ads,
   reCAPTCHA, PSAs, GitHub version checks or CDN assets. A single local
   profile that is always signed in. Enforced twice: code paths are replaced
   at build time, and a strict CSP blocks any remaining external request.
3. Full "account" features locally: results history, personal bests, XP,
   streaks, test activity, tags, presets, custom themes, favourite quotes,
   settings — stored in **SQLite**.
4. **Zero edits to upstream files.** Everything we add lives in new
   directories, so upstream merges don't conflict (except `pnpm-lock.yaml`,
   which is regenerated automatically).

Non-goals (v1): multiple local profiles, importing data from other forks,
auto-update (it would need the network), code signing.

## Architecture

```
upstream (untouched)                     ours (new dirs only)
────────────────────                     ────────────────────────────────────
frontend/  ── built with ──────────────▶ packages/desktop/vite.config.desktop.ts
   │         module overlay                  ├─ overlay/   (replacement modules)
   │                                         └─ dist/      (desktop frontend build)
   │ Ape (ts-rest client)                      
   │   └─ ape/adapters/ts-rest-adapter.ts ─▶ overlay: calls local API in-process
   │                                       packages/local-api/
   │                                         ├─ router keyed by @monkeytype/contracts
   │                                         ├─ handlers (+ upstream backend/src/utils/pb.ts reused)
   │                                         └─ store: SQLite (driver-agnostic) | memory
backend/   (unused, reused pure helpers)   packages/desktop/src-tauri/  (Rust shell)
                                             └─ tauri-plugin-sql (sqlite), opener, CSP
```

### 1. Build-time module overlay (no upstream edits)

`packages/desktop/vite.config.desktop.ts` imports upstream's
`frontend/vite.config.ts`, resolves it for the current mode, then:

- removes the PWA (service worker) and Sentry plugins;
- builds only `index.html` plus the static policy pages; drops `email-handler.html` (Firebase);
- sets `outDir` to `packages/desktop/dist`;
- supplies the env upstream requires (`RECAPTCHA_SITE_KEY=""`) and
  `VITE_MONKEYTYPE_DESKTOP=true`;
- adds an HTML transform that strips external `<script>`/`<link>`/preconnects
  (reCAPTCHA, Google preconnects, CDN font-awesome);
- adds the **overlay plugin**: a `resolveId` hook that swaps specific upstream
  modules for replacements in `packages/desktop/overlay/`.

Overlay map (upstream module → replacement):

| upstream (`frontend/src/ts/…`) | replacement | why |
|---|---|---|
| `ape/adapters/ts-rest-adapter.ts` | in-process client → `@monkeytype/local-api` | no server, no port |
| `auth/providers/firebase.ts` | local provider exported as `firebaseAuthProvider` | no Firebase |
| `integrations/firebase-app.ts` | stub | no Firebase |
| `integrations/analytics.ts`, `integrations/sentry.ts` | no-ops | telemetry |
| `integrations/ads/index.ts` | no-ops | ads |
| `elements/psa.tsx` | no-ops | Instatus fetch |
| `utils/version.ts` | local version, no GitHub fetch | network |
| `test/wikipedia.ts`, `test/poetry.ts` | throw "not available offline" | network funboxes |

Each replacement is **type-checked against the module it replaces**
(`satisfies typeof import("<upstream module>")` / matching export types). When
upstream changes a replaced module's exports, `pnpm --filter
@monkeytype/desktop ts-check` fails instead of the app breaking silently. The
plugin throws at build time if an overlay target no longer exists.

Cookie consent: the overlay pre-answers consent (`analytics: false,
sentry: false`) so the cookie modal never shows. MerchBanner and similar
links-only UI are left alone (links open in the system browser).

### 2. `@monkeytype/local-api` (contract-level local backend)

- `createLocalApi({ store, now? })` returns `{ fetch(args: ApiFetcherArgs) }`,
  a drop-in for ts-rest's `tsRestFetchApi`.
- Dispatch is by **route identity**: ts-rest passes the contract `route`
  object, so we build a `Map<AppRoute, handler>` by walking `contract` and the
  handler tree in parallel. Path params come from matching `route.path`
  against `args.path`; query from `args.rawQuery`; body from `args.rawBody`.
  No URL string matching.
- Handlers are typed with `ServerInferRequest` / `ServerInferResponses` from
  `@ts-rest/core`, against `@monkeytype/contracts`. The handler tree must
  cover **every** route in the contract (type error otherwise); online-only
  routes return the same "disabled" responses the real server gives.
- Requests run through a single async queue (no read-modify-write races).
- Responses carry the `X-Compatibility-Check` header with upstream's
  `COMPATIBILITY_CHECK`.
- `GET /configuration` returns upstream's configuration shape with every
  online feature disabled and local results/XP/streaks enabled.
- Logic reuse: import upstream's pure `backend/src/utils/pb.ts` (PB checks)
  and `backend/src/utils/validation.ts` (`isTestTooShort`) directly. Logic
  that lives inside Mongo-coupled controllers (XP calculation, streaks, test
  activity, `buildDbResult`) is ported into `src/ported/` with a header
  naming the upstream file + function; `UPSTREAM_SOURCES.json` lists them so
  the sync workflow can show what changed upstream.

**Store** (`LocalStore` interface, async):

```ts
getDoc<T>(key) / setDoc(key, value) / deleteDoc(key)      // user, config, presets…
insertResult(r) / updateResult(r) / getResult(id) / lastResult()
listResults({ onOrAfterTimestamp?, offset?, limit? })      // newest first
deleteAllResults()
```

- `createSqliteStore(driver: SqlDriver)` — `SqlDriver = { execute(sql, params), select(sql, params) }`.
  Tables: `kv(key TEXT PRIMARY KEY, value TEXT)` and
  `results(id TEXT PRIMARY KEY, timestamp INTEGER NOT NULL, data TEXT NOT NULL)`
  with an index on `timestamp`; a `meta` table holds the schema version for
  migrations. Result JSON stays whole, so upstream adding fields needs no migration.
- `createMemoryStore()` — tests and browser dev mode.
- Desktop uses a driver backed by `@tauri-apps/plugin-sql` (`sqlite:monkeytype.db`
  in the app data dir). Tests use `node:sqlite`.

### 3. Tauri shell (`packages/desktop/src-tauri`)

- Tauri 2, plugins: `sql` (sqlite), `opener`.
- Window: 1280×800, min 800×600, background `#323437`.
- Navigation guard: in-app navigation stays in the webview; `http(s)` links
  go to the system browser through the opener plugin; everything else is denied.
- CSP: `default-src 'self'`; `connect-src 'self' ipc: http://ipc.localhost`;
  `img-src 'self' data: blob:`; no external origins.
- Assets: `frontendDist = ../dist`. SPA routes (`/settings`, `/account`) must
  resolve to `index.html`; verify, else serve through a custom scheme.
- App identifier `io.github.purejoymind.monkeytype-desktop`; product name
  "Monkeytype Desktop" (unofficial build — say so in the README/about).

### 4. Upstream tracking

- Branches: `master` mirrors upstream (GitHub "Sync fork"); `desktop` is the
  fork's default branch = upstream release tag + our directories.
- `.github/workflows/desktop-upstream-sync.yml` (daily): if upstream has a
  newer `v*` tag, merge it into `sync/<tag>`, resolve `pnpm-lock.yaml` by
  taking upstream's and re-running `pnpm install`, run local-api tests,
  overlay type-check and the desktop frontend build, and open a PR (draft +
  conflict list when conflicts remain). PR body lists changes to the files in
  `UPSTREAM_SOURCES.json` and to overlaid modules.
- Upstream's own workflows stay disabled in the fork (Actions settings).

### 5. Release

`.github/workflows/desktop-release.yml` on `desktop-v*` tags (and manual):
matrix with `tauri-apps/tauri-action` —
`ubuntu-22.04` (deb, rpm, appimage), `windows-latest` (nsis, msi),
`macos-latest` (`universal-apple-darwin`). Draft GitHub
release with all artifacts. Unsigned; README explains the macOS Gatekeeper /
Windows SmartScreen prompts.

App version = upstream release version (e.g. `26.50.0`); desktop-only fixes
bump the patch.

### 6. Auto-update (added 2026-12-18, modelled on AvaDM)

The one deliberate network feature: a Rust-side check of this fork's GitHub
releases. The webview CSP is unchanged and no upstream file is touched.

- `tauri-plugin-updater`, endpoint
  `https://github.com/PureJoyMind/monkeytype-desktop/releases/latest/download/latest.json`
  (published releases only: drafts and pre-releases are never offered).
- Signed updates: public key in `tauri.conf.json`; private key + password
  are the `TAURI_SIGNING_PRIVATE_KEY[_PASSWORD]` repo secrets (backup in the
  maintainer's `~/.tauri/`). Updater artifacts are enabled only in CI
  (`--config` override), so local builds don't need the key.
- Flow (like AvaDM, minus settings UI): on every launch, a few seconds after
  start, check in the background; failures are silent. If an update exists,
  a native dialog offers **Update now** / **Later**. Update now downloads
  (progress in the window title), installs, then asks to restart.
- No tray icon or menu, and no toggle: it's a typing app that is opened when
  needed, so the launch check is the whole UI (decided 2026-12-18).
- Platforms: all formats self-update. Windows (NSIS), macOS (.app) and the
  AppImage directly; deb/rpm through the plugin's `dpkg -i` / `rpm -U` via
  pkexec (admin prompt). `latest.json` carries `linux-x86_64-deb`/`-rpm`
  entries, so packages never get the AppImage.

## Work packages

| # | Scope | Owner | Depends on |
|---|---|---|---|
| WP1 | `packages/local-api`: store (sqlite + memory), dispatcher, all handlers, ported logic, tests | sub-agent | — |
| WP2 | `packages/desktop`: vite desktop config, overlay plugin + modules, local auth, Tauri sql driver, ts-check config | sub-agent | WP1 API surface (above) |
| WP3 | `packages/desktop/src-tauri`, icons, CSP, nav guard; release + sync workflows; docs | sub-agent | WP2 build output |
| WP4 | Integration: build, run, browser check, fixes, review | lead | WP1–3 |

## Acceptance

- `pnpm --filter @monkeytype/local-api test` green, incl. every handler's
  response validated against the contract's response schema.
- `pnpm --filter @monkeytype/desktop ts-check` green.
- Desktop frontend build contains no `firebase`, `sentry`, `googletagmanager`,
  `recaptcha`, `api.monkeytype.com` references.
- Tauri app builds on Linux (deb/rpm/AppImage); a typing test saves a result,
  PB/XP/streak update, data survives a restart.
- `git diff v26.50.0 -- frontend backend packages/{contracts,schemas,funbox,util}` is empty.

## Status (2026-12-18)

WP1–WP3 implemented by sub-agents and reviewed; WP4 integration done on Linux.

- `@monkeytype/local-api`: 89 tests (memory + SQLite stores), every route
  handled (compile-time enforced), core responses validated against contract
  schemas. Imports upstream `pb.ts` / `validation.ts` directly, so its
  tsconfig uses `noImplicitAny: false` like `backend/`.
- Overlay: 11 modules replaced (table above + `cookies.ts`); the build emits
  a self-unregistering `sw.js` so upstream's service worker registration is
  harmless. `packages/desktop` type-checks against `tsstubs/local-api.d.ts`;
  `packages/local-api/__tests__/desktop-stub.typecheck.ts` fails `tsc` if the
  stub drifts from the real package.
- Verified: desktop build has no Firebase/Sentry/ads chunks; headless Chrome
  run of the build makes zero external requests, completes a test, saves it
  (PB, XP, stats shown on /account); the Tauri release binary boots under the
  CSP and creates/migrates `monkeytype.db` via tauri-plugin-sql.
- Linux bundles built locally: deb 35 MB, rpm 35 MB, AppImage 132 MB.
  Clean release build ~6.5 min, incremental ~2 min.
- CI (2026-12-18): Linux and Windows release builds pass and publish signed
  updater artifacts. macOS is **paused**: GitHub-hosted macOS runners were
  never acquired (capacity); the universal entry is commented out in
  `desktop-release.yml`.
- Not yet verified: macOS builds, the sync workflow on GitHub,
  a typing session inside the native window.

Known gaps: the version-history modal still calls the GitHub API on demand
(blocked by the CSP → error toast); the merch banner link remains.

## Open questions / follow-ups

- Local profile switcher (multiple people on one machine).
- Import from `monkeytype-offline-data.json` (Morteza-NW fork users).
- Code signing for macOS/Windows.
- Tauri asset compile time with ~156 MB of static assets; move languages /
  quotes to bundle resources if it hurts.
