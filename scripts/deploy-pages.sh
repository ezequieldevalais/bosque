#!/usr/bin/env bash
# Publishes dist/ (built for /bosque/) as ONE orphan commit on the gh-pages branch, force-pushed. No GitHub Actions needed.
# Usage: scripts/deploy-pages.sh [--dry-run]   (--dry-run builds and shows what would be uploaded, pushes nothing)
set -euo pipefail
cd "$(dirname "$0")/.."
DRY=0; [ "${1:-}" = "--dry-run" ] && DRY=1

npm run build:pages

REMOTE="$(git remote get-url origin)"
NAME="$(git config user.name)"; MAIL="$(git config user.email)"
TMP="$(mktemp -d "${TMPDIR:-/tmp}/bosque-pages.XXXXXX")"
trap 'rm -rf "$TMP"' EXIT

# a scratch repository: the working repo (branch, index, files) is never touched
cp -R dist/. "$TMP/"
touch "$TMP/.nojekyll"
git -C "$TMP" init -q -b gh-pages
git -C "$TMP" add -A
git -C "$TMP" -c user.name="$NAME" -c user.email="$MAIL" commit -q -m "deploy: $(date -u +%Y-%m-%dT%H:%MZ) ($(git rev-parse --short HEAD))"

echo "--- gh-pages would contain $(git -C "$TMP" ls-files | wc -l | tr -d ' ') files, $(du -sh "$TMP" --exclude=.git 2>/dev/null | cut -f1 || true)"
git -C "$TMP" ls-files | head -40
if [ "$DRY" = 1 ]; then echo "--- dry run: nothing pushed (remote: $REMOTE, branch gh-pages)"; exit 0; fi
git -C "$TMP" push --force "$REMOTE" gh-pages:gh-pages
echo "--- done: https://ezequieldevalais.github.io/bosque/ (Settings -> Pages -> Deploy from a branch -> gh-pages / root)"
