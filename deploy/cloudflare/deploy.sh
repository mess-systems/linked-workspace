#!/usr/bin/env bash
# Deploy the demo Worker to the maintainer's Cloudflare account (workers.dev first).
# The deploy always runs from a published commit: SOURCE_REF is git rev-parse HEAD,
# and the script stops before any build when the tree is dirty or the commit is not
# on origin/main, so the source link in the demo always resolves to what runs.
#
# Usage: bash deploy/cloudflare/deploy.sh [--dry-run] [extra wrangler args]
# Secrets (TURNSTILE_SECRET, SESSION_KEY) are set once with `wrangler secret put`,
# never in this script or the repository.
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$root"

if [ -n "$(git status --porcelain)" ]; then
  echo "deploy: refusing to build: the working tree has uncommitted changes" >&2
  exit 1
fi
if ! git show-ref --verify --quiet refs/remotes/origin/main; then
  echo "deploy: refusing to build: no origin/main locally; run 'git fetch origin' first" >&2
  exit 1
fi
head_ref="$(git rev-parse HEAD)"
if ! git merge-base --is-ancestor "$head_ref" refs/remotes/origin/main; then
  echo "deploy: refusing to build: $head_ref is not on origin/main (merge the pull request first)" >&2
  exit 1
fi

cd deploy/cloudflare
echo "deploy: SOURCE_REF=$head_ref"
exec ${WRANGLER_CMD:-bun x wrangler} deploy --var "SOURCE_REF:$head_ref" "$@"
