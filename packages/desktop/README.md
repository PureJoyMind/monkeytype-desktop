# Monkeytype Desktop

An **unofficial**, fully offline desktop build of [Monkeytype](https://monkeytype.com),
packaged with [Tauri 2](https://tauri.app). It is a fork of
[monkeytypegame/monkeytype](https://github.com/monkeytypegame/monkeytype) and is
**not affiliated with or endorsed by the Monkeytype team**. All credit for the
typing test, themes, languages and quotes goes to the Monkeytype contributors.
Licensed under **GPL-3.0**, like upstream.

There is no server, no account, no analytics and no network access. One local
profile is always signed in; results, personal bests, XP, streaks, tags, presets
and settings are stored in a local SQLite database.

## Install

Download the latest build from the repository's Releases page:

| OS | Artifact |
|---|---|
| Windows | `.exe` (NSIS) or `.msi` |
| Linux | `.deb`, `.rpm` or `.AppImage` |
| macOS | not published yet (builds paused; see Release) |

Builds are **not code signed**, so the OS will warn on first launch:

- **Windows SmartScreen**: click "More info", then "Run anyway".
- **macOS Gatekeeper**: right-click the app, choose "Open", confirm. Or run
  `xattr -dr com.apple.quarantine "/Applications/Monkeytype Desktop.app"`.
- **AppImage**: `chmod +x Monkeytype*.AppImage` and run it.

## Updates

A few seconds after every launch the app checks this repository's latest
published GitHub release (`latest.json`) in the background. Failures and "no
update" are silent. If a newer version exists, a dialog offers **Update now** or
**Later**; updating downloads the signed installer (progress in the window
title) and asks whether to restart. Every format updates in place: Windows,
macOS and AppImage directly; `.deb`/`.rpm` installs ask for your password (via
pkexec) to install the new package. This check is the app's only network access.

## Your data

All data is a single SQLite file, `monkeytype.db`, in the app config directory
(`tauri-plugin-sql` resolves relative `sqlite:` paths with Tauri's
`app_config_dir`) for the identifier `io.github.purejoymind.monkeytype-desktop`:

| OS | Location |
|---|---|
| Linux | `~/.config/io.github.purejoymind.monkeytype-desktop/monkeytype.db` |
| macOS | `~/Library/Application Support/io.github.purejoymind.monkeytype-desktop/monkeytype.db` |
| Windows | `%APPDATA%\io.github.purejoymind.monkeytype-desktop\monkeytype.db` |

Back up or move that file to move your history. (The webview's own storage,
e.g. `localStorage`, lives in the app data directory next to it.)

## Development

Prerequisites: Node (see `/.nvmrc`), pnpm (see root `packageManager`), Rust
stable. From the repo root run `pnpm install` once.

Linux system libraries (Debian/Ubuntu):

```bash
sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file \
  libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev patchelf rpm
```

Fedora: `webkit2gtk4.1-devel openssl-devel libxdo-devel libappindicator-gtk3-devel librsvg2-devel patchelf rpm-build`.
Windows needs the MSVC build tools and WebView2 (preinstalled on Windows 11);
macOS needs Xcode command line tools.

```bash
cd packages/desktop
npm run tauri:dev     # starts the Vite dev server (:3000) and the Tauri window
```

Rust-only checks: `cd src-tauri && cargo check && cargo clippy`.

## Build

```bash
cd packages/desktop
npm run tauri:build                  # bundles for the host OS
npm run tauri:build -- --bundles deb # a single bundle type
```

Output is under `src-tauri/target/release/bundle/`.

## Release

Push a tag named `desktop-v<version>` (for example `desktop-v26.50.0`) or run the
"Desktop release" workflow manually. `.github/workflows/desktop-release.yml`
builds Windows (NSIS, MSI) and Linux (deb, rpm, AppImage) and attaches them to a **draft** GitHub release. macOS (a universal dmg) is
paused because hosted macOS runners were unavailable; uncomment its matrix
entry in the workflow to bring it back. The app version comes from
`packages/desktop/package.json` (upstream's release version; desktop-only fixes
bump the patch).

Releases need the `TAURI_SIGNING_PRIVATE_KEY` and
`TAURI_SIGNING_PRIVATE_KEY_PASSWORD` repository secrets. CI passes
`--config src-tauri/tauri.release.conf.json` to enable updater artifacts
(signatures + `latest.json`); local builds don't need the key. The release is a
draft: publish it for the updater to see it.

## Following upstream

`master` mirrors upstream; `desktop` is our default branch. Upstream's release
tags are merged into `desktop`:

```bash
packages/desktop/scripts/upstream-sync.sh            # latest upstream v* tag
packages/desktop/scripts/upstream-sync.sh v26.51.0   # a specific tag
```

The script creates `sync/<tag>`, merges the tag, regenerates `pnpm-lock.yaml`,
runs the local-api tests, the desktop type-check (which verifies every overlay
module still matches the upstream module it replaces) and the frontend build,
then prints a drift report for the upstream files our code ports logic from
(`packages/local-api/UPSTREAM_SOURCES.json`) and for overlaid modules
(`overlayMap` in `vite-plugins/overlay.ts`, or `overlay-targets.txt` fallback).
Exit codes: 0 ok, 1 conflicts, 2 checks failed.

`.github/workflows/desktop-upstream-sync.yml` runs it daily and opens a PR
(draft when conflicts or failures exist).

One-time GitHub setup for the fork:

- Actions → enable workflows, then disable upstream's own workflows (only the
  `desktop-*` ones are meant to run here).
- Settings → Actions → General → allow GitHub Actions to create pull requests.
- Add a `SYNC_TOKEN` secret (fine-grained PAT for this repo with Contents,
  Pull requests and Workflows write access). Upstream merges usually change
  `.github/workflows/*`, which the default `GITHUB_TOKEN` cannot push.

## Repository layout

```
frontend/ backend/ packages/{contracts,schemas,...}   upstream, never edited
packages/local-api/     in-process contract-level backend + SQLite store
packages/desktop/
  overlay/              replacement modules swapped in at build time
  vite-plugins/         overlay plugin
  vite.config.desktop.ts
  src-tauri/            Rust shell (window, nav guard, plugins, CSP, bundling)
  scripts/              upstream-sync.sh
  docs/PLAN.md          design
.github/workflows/desktop-*.yml
```

**Rule: never edit upstream files.** Everything we add lives in new files and
directories so `git merge` of upstream stays conflict-free (the only expected
conflict, `pnpm-lock.yaml`, is regenerated automatically). To change upstream
behaviour, add an overlay module instead.

## Security model

The CSP in `src-tauri/tauri.conf.json` allows no external origins, and the
navigation guard in `src-tauri/src/lib.rs` sends external `http(s)` links
(and `window.open`/`target=_blank`) to the system browser instead of loading
them in the app.
