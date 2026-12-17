#!/usr/bin/env bash
# Merge an upstream Monkeytype release tag into a `sync/<tag>` branch.
#
# Usage: packages/desktop/scripts/upstream-sync.sh [<upstream-ref>]
#   <upstream-ref>  upstream tag/ref to merge (default: latest upstream `v*` tag)
#
# Run from a clean checkout of the `desktop` branch (full history, with tags).
#
# Exit codes:
#   0  merged cleanly and all checks passed
#   1  merge had conflicts (committed WITH conflict markers, except pnpm-lock.yaml
#      which takes upstream's version and is regenerated); checks are skipped
#   2  merge fine but a check failed
#   3+ script error (dirty tree, branch exists, ...)
#
# After the merge the script prints an "upstream drift report": what changed
# upstream between the previously merged tag and the new one for
#   - files our local-api ports logic from  (packages/local-api/UPSTREAM_SOURCES.json)
#   - modules replaced by the desktop overlay
#     (overlayMap in packages/desktop/vite-plugins/overlay.ts, or, if that is
#      missing, one path per line in packages/desktop/overlay-targets.txt,
#      relative to frontend/src/ts; `#` starts a comment)
set -euo pipefail

UPSTREAM_URL="https://github.com/monkeytypegame/monkeytype.git"
ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"

log() { printf '\n==> %s\n' "$*"; }
die() { printf 'error: %s\n' "$*" >&2; exit 3; }

# --- preflight ---------------------------------------------------------------
[ -z "$(git status --porcelain)" ] || die "working tree is not clean"
BASE_BRANCH="$(git rev-parse --abbrev-ref HEAD)"
[ "$BASE_BRANCH" != "HEAD" ] || die "detached HEAD; check out the desktop branch first"

if ! git remote get-url upstream >/dev/null 2>&1; then
  log "adding remote 'upstream' -> $UPSTREAM_URL"
  git remote add upstream "$UPSTREAM_URL"
fi

log "fetching upstream"
git fetch upstream --tags --force --no-recurse-submodules

TARGET="${1:-}"
if [ -z "$TARGET" ]; then
  TARGET="$(git tag --list 'v*' --sort=-v:refname | head -n1)"
  [ -n "$TARGET" ] || die "no upstream v* tags found"
fi
git rev-parse --verify --quiet "$TARGET^{commit}" >/dev/null || die "unknown ref: $TARGET"

if git merge-base --is-ancestor "$TARGET" HEAD; then
  echo "$TARGET is already merged into $BASE_BRANCH; nothing to do."
  exit 0
fi

# Latest upstream release tag already contained in HEAD (before merging).
OLD_BASE="$(git tag --merged HEAD --list 'v*' --sort=-v:refname | head -n1)"
[ -n "$OLD_BASE" ] || die "cannot determine previously merged upstream tag"

BRANCH="sync/$TARGET"
git rev-parse --verify --quiet "refs/heads/$BRANCH" >/dev/null && die "branch $BRANCH already exists"

log "merging $TARGET (previous base $OLD_BASE) into new branch $BRANCH from $BASE_BRANCH"
git switch -c "$BRANCH"

# --- merge ------------------------------------------------------------------
CONFLICTS=()
if git merge --no-ff --no-edit -m "chore: merge upstream $TARGET" "$TARGET"; then
  echo "merge completed without conflicts"
else
  mapfile -t UNMERGED < <(git diff --name-only --diff-filter=U)
  for f in "${UNMERGED[@]}"; do
    if [ "$f" = "pnpm-lock.yaml" ]; then
      echo "pnpm-lock.yaml conflicted: taking upstream's version (regenerated below)"
      git checkout --theirs -- pnpm-lock.yaml
      git add pnpm-lock.yaml
    else
      CONFLICTS+=("$f")
    fi
  done
fi

# --- lockfile ----------------------------------------------------------------
# Regenerate so our workspace packages (local-api, desktop) are in the lockfile.
log "pnpm install"
if ! pnpm install --frozen-lockfile; then
  pnpm install --no-frozen-lockfile
fi
git add pnpm-lock.yaml

# --- finish the merge commit -------------------------------------------------
if [ -f "$(git rev-parse --git-dir)/MERGE_HEAD" ]; then
  if [ "${#CONFLICTS[@]}" -gt 0 ]; then
    # Commit the unresolved files as-is (conflict markers included) so the branch
    # can be pushed and fixed up in a draft PR. Do NOT merge it before fixing them.
    git add -A -- "${CONFLICTS[@]}"
    git commit --no-verify -m "chore: merge upstream $TARGET (UNRESOLVED CONFLICTS)" \
      -m "Conflicting files (markers committed, resolve before merging):" \
      -m "$(printf -- '- %s\n' "${CONFLICTS[@]}")"
  else
    git commit --no-verify --no-edit
  fi
elif ! git diff --quiet --cached; then
  git commit --no-verify -m "chore: refresh pnpm-lock.yaml after merging $TARGET"
fi

# --- upstream drift report ---------------------------------------------------
drift_report() {
  local paths=() p
  echo "Upstream drift $OLD_BASE..$TARGET"

  local sources="packages/local-api/UPSTREAM_SOURCES.json"
  if [ -f "$sources" ]; then
    while IFS= read -r p; do [ -n "$p" ] && paths+=("$p"); done < <(
      node -e 'for (const e of JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"))) if (e.upstream) console.log(e.upstream)' "$sources"
    )
  else
    echo "(no $sources yet)"
  fi

  local overlay_ts="packages/desktop/vite-plugins/overlay.ts"
  local overlay_txt="packages/desktop/overlay-targets.txt"
  if [ -f "$overlay_ts" ]; then
    # Keys of overlayMap: lines like   "ape/adapters/ts-rest-adapter.ts": "..."
    while IFS= read -r p; do paths+=("frontend/src/ts/$p"); done < <(
      sed -n '/overlayMap/,/^};/p' "$overlay_ts" | grep -oE '^\s+"[^"]+"\s*:' | sed -E 's/^\s*"([^"]+)".*/\1/'
    )
  elif [ -f "$overlay_txt" ]; then
    while IFS= read -r p; do
      p="${p%%#*}"; p="${p//[[:space:]]/}"
      [ -n "$p" ] && paths+=("frontend/src/ts/$p")
    done < "$overlay_txt"
  else
    echo "(no overlay map found)"
  fi

  if [ "${#paths[@]}" -eq 0 ]; then
    echo "(nothing to compare)"; return 0
  fi
  local changed=0 out
  for p in "${paths[@]}"; do
    out="$(git diff --stat "$OLD_BASE..$TARGET" -- "$p")"
    if [ -n "$out" ]; then
      changed=1
      echo "$out"
    fi
  done
  [ "$changed" -eq 1 ] || echo "No changes to ported/overlaid upstream files."
}

log "upstream drift report"
drift_report

# --- checks ------------------------------------------------------------------
if [ "${#CONFLICTS[@]}" -gt 0 ]; then
  log "UNRESOLVED CONFLICTS (committed with markers; checks skipped)"
  printf '  %s\n' "${CONFLICTS[@]}"
  echo "branch: $BRANCH"
  exit 1
fi

FAILED=()
run_check() {
  log "check: $*"
  if ! "$@"; then FAILED+=("$*"); fi
}
run_check pnpm --filter @monkeytype/local-api test
run_check pnpm --filter @monkeytype/desktop ts-check
run_check pnpm --filter @monkeytype/desktop build:frontend

if [ "${#FAILED[@]}" -gt 0 ]; then
  log "FAILED CHECKS"
  printf '  %s\n' "${FAILED[@]}"
  echo "branch: $BRANCH"
  exit 2
fi

log "sync of $TARGET ready on branch $BRANCH"
