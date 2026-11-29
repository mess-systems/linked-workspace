#!/usr/bin/env bash
# Fail the build if the tree contains private or non-public-safe patterns.
# Allowed example domains: mess.systems, example.com (and example.org/net in RFCs).
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

# Directories that are never published as source
excludes=(
  --exclude-dir=.git
  --exclude-dir=node_modules
  --exclude-dir=dist
  --exclude-dir=coverage
  --exclude-dir=tools/out
  --exclude-dir=out
  --exclude-dir=apps/workspace/.yjs-data
  --exclude-dir=.yjs-data
  --exclude=bun.lock
  --exclude=LICENSE
  --exclude=LICENSE-docs
  --exclude=*.png
  --exclude=*.log
  --exclude=check-forbidden.sh
)

fail=0
note() { printf '%s\n' "$1"; }

# grep -R is used so this script runs in CI images without ripgrep.
check() {
  local label="$1"
  shift
  local hits
  hits="$(grep -RIn --binary-files=without-match "${excludes[@]}" "$@" . || true)"
  if [ -n "$hits" ]; then
    note "FORBIDDEN ($label):"
    note "$hits"
    fail=1
  fi
}

check "private-lab-domain" -E '\.lab\b'
check "rfc1918-or-cgnat" -E '192\.168\.[0-9]+\.[0-9]+|10\.[0-9]+\.[0-9]+\.[0-9]+|172\.(1[6-9]|2[0-9]|3[0-1])\.[0-9]+\.[0-9]+|100\.(6[4-9]|[7-9][0-9]|1[0-2][0-7])\.[0-9]+\.[0-9]+'
check "home-paths" -E '/home/[A-Za-z0-9._-]+|/Users/[A-Za-z0-9._-]+'
# Personal machine names and account handles are reviewed in a private
# pre-publish checklist and are not listed in this public script.
check "secret-paths" -E 'secret/projects|BAO_TOKEN|OpenBao'
check "private-context" -E 'logic-arch|edu-arch|\bveles\b|\bVeles\b|archlab|Archlab|enterprise-homelab'
# "homelab" as a product/fixture name is also forbidden
check "homelab-word" -Ei '\bhomelab\b'
check "section-sign" -e '§'
check "personal-mail" -E '@gmail\.com|@yandex|@ya\.ru'
check "timezone" -E 'Europe/Moscow|\bUTC[+-][0-9]|\bMSK\b'
check "other-forbidden" -E '152-ФЗ|152-FZ|Qwen Token Plan|харнес важнее модели'

# bun.lock must only reference the public npm registry (or omit host URLs entirely).
if [ -f bun.lock ]; then
  lock_hosts="$(grep -oE 'https?://[a-zA-Z0-9.-]+' bun.lock 2>/dev/null | sort -u || true)"
  bad_hosts=""
  while IFS= read -r host; do
    [ -z "$host" ] && continue
    case "$host" in
      https://registry.npmjs.org|http://registry.npmjs.org) ;;
      *)
        bad_hosts="${bad_hosts}${host}"$'\n'
        ;;
    esac
  done <<< "$lock_hosts"
  if [ -n "$bad_hosts" ]; then
    note "FORBIDDEN (bun.lock-non-public-registry):"
    note "$bad_hosts"
    fail=1
  fi
fi

# Domains other than mess.systems / example.com in our sources (not in lockfiles or licences)
# This is a hint list; review hits. Allow github.com, bun.sh and other public docs in markdown.
# Hostnames under .lab already covered.

if [ "$fail" -ne 0 ]; then
  note "check-forbidden.sh failed."
  exit 1
fi
note "check-forbidden.sh: no forbidden patterns."
