#!/usr/bin/env bash
# Fail the build if the tree contains private or non-public-safe patterns.
#
# Usage:
#   scripts/check-forbidden.sh [--history] [ROOT]
#     --history  scan the whole git history (git log -p --all) instead of the tree
#     ROOT       directory to scan (default: repository root). Used by the test.
#
# Allowed example domains: mess.systems, example.com (and example.org/net in RFCs).
# URL allowlist: only the public hosts below may appear in any text file
# (HTML, SVG, JSON, lockfiles included). Dot-less hostnames are treated as
# internal compose/service DNS and allowed. Loopback is allowed.
set -euo pipefail

history_mode=0
root_arg=""
for arg in "$@"; do
  case "$arg" in
    --history) history_mode=1 ;;
    *) root_arg="$arg" ;;
  esac
done

if [ -n "$root_arg" ]; then
  root="$(cd "$root_arg" && pwd)"
else
  root="$(cd "$(dirname "$0")/.." && pwd)"
fi

# Public hosts permitted in source. Subdomains of these are allowed too.
allowed_domains=(
  aws.amazon.com
  registry.npmjs.org
  github.com
  w3.org
  mess.systems
  example.com
  example.org
  example.net
  bun.sh
  vitest.dev
  cloudflare.com
  gnu.org
  fsf.org
  rfc-editor.org
  developercertificate.org
  json-schema.org
  lightpanda.io
  figma.com
  scripts.sil.org
  openpolicyagent.org
  docs.renovatebot.com
  eslint.org
  man7.org
  nodejs.org
)

is_allowed_host() {
  local host="$1"
  case "$host" in
    127.0.0.1|localhost) return 0 ;;
  esac
  # Dot-less names are internal service DNS (e.g. compose service names).
  case "$host" in
    *.*) ;;
    *) return 0 ;;
  esac
  local d
  for d in "${allowed_domains[@]}"; do
    if [ "$host" = "$d" ]; then return 0; fi
    case "$host" in
      *".$d") return 0 ;;
    esac
  done
  return 1
}

# Directories that are never published as source
excludes=(
  --exclude-dir=.git
  --exclude=.git
  --exclude-dir=.idea
  --exclude-dir=node_modules
  --exclude-dir=dist
  --exclude-dir=coverage
  --exclude-dir=out
  --exclude-dir=.yjs-data
  --exclude-dir=__fixtures__
  --exclude=bun.lock
  --exclude=LICENSE
  --exclude=LICENSE-docs
  --exclude=*.png
  --exclude=*.log
  --exclude=check-forbidden.sh
)

fail=0
note() { printf '%s\n' "$1"; }

# Extra excludes for the private-address check only: the cloud template is an
# example address plan (VPC and subnet CIDRs), and its validator and tests parse
# such CIDRs. These are documentation values, not lab hosts.
rfc1918_example_excludes=(
  --exclude-dir=cloud-web-service
  --exclude=cloud-rules.ts
  --exclude=cloud-rules.test.ts
)

# grep -R is used so this script runs in CI images without ripgrep.
# Usage: check LABEL [--extra-excludes NAME_OF_ARRAY] GREP_ARGS...
check() {
  local label="$1"
  shift
  local -a extra=()
  if [ "${1:-}" = "--extra-excludes" ]; then
    local -n extra_ref="$2"
    extra=("${extra_ref[@]}")
    shift 2
  fi
  local hits
  hits="$(grep -RIn --binary-files=without-match "${excludes[@]}" "${extra[@]}" "$@" . || true)"
  if [ -n "$hits" ]; then
    note "FORBIDDEN ($label):"
    note "$hits"
    fail=1
  fi
}

check_urls() {
  local hosts bad="" host
  hosts="$(grep -RIhoE --binary-files=without-match "${excludes[@]}" 'https?://[A-Za-z0-9._-]+' . 2>/dev/null \
    | sed -E 's#https?://##' | sort -u || true)"
  while IFS= read -r host; do
    [ -z "$host" ] && continue
    if ! is_allowed_host "$host"; then
      bad="${bad}${host}"$'\n'
    fi
  done <<< "$hosts"
  if [ -n "$bad" ]; then
    note "FORBIDDEN (url-host-not-allowlisted):"
    printf '%s' "$bad"
    # Show where the offending hosts appear.
    while IFS= read -r host; do
      [ -z "$host" ] && continue
      grep -RIn --binary-files=without-match "${excludes[@]}" -F "://$host" . || true
    done <<< "$bad"
    fail=1
  fi
}

scan_dir() {
  cd "$1"
  check "private-lab-domain" -E '\.lab\b'
  check "rfc1918-or-cgnat" --extra-excludes rfc1918_example_excludes -E '192\.168\.[0-9]+\.[0-9]+|10\.[0-9]+\.[0-9]+\.[0-9]+|172\.(1[6-9]|2[0-9]|3[0-1])\.[0-9]+\.[0-9]+|100\.(6[4-9]|[7-9][0-9]|1[0-2][0-7])\.[0-9]+\.[0-9]+'
  check "home-paths" -E '/home/[A-Za-z0-9._-]+|/Users/[A-Za-z0-9._-]+'
  check "secret-paths" -E 'secret/projects|BAO_TOKEN|OpenBao'
  check "private-context" -E 'logic-arch|edu-arch|\bveles\b|\bVeles\b|archlab|Archlab|enterprise-homelab'
  check "homelab-word" -Ei '\bhomelab\b'
  check "netbird-product" -Ei 'netbird'
  check "saved-from-url" -E 'saved from url='
  check "section-sign" -e '§'
  check "personal-mail" -E '@gmail\.com|@yandex|@ya\.ru'
  check "timezone" -E 'Europe/Moscow|\bUTC[+-][0-9]|\bMSK\b'
  check "other-forbidden" -E '152-ФЗ|152-FZ|Qwen Token Plan|харнес важнее модели'
  check_urls

  # bun.lock must only reference the public npm registry (or omit host URLs entirely)
  if [ -f bun.lock ]; then
    local lock_hosts bad_hosts="" host
    lock_hosts="$(grep -oE 'https?://[a-zA-Z0-9.-]+' bun.lock 2>/dev/null | sort -u || true)"
    while IFS= read -r host; do
      [ -z "$host" ] && continue
      case "$host" in
        https://registry.npmjs.org|http://registry.npmjs.org) ;;
        *) bad_hosts="${bad_hosts}${host}"$'\n' ;;
      esac
    done <<< "$lock_hosts"
    if [ -n "$bad_hosts" ]; then
      note "FORBIDDEN (bun.lock-non-public-registry):"
      printf '%s' "$bad_hosts"
      fail=1
    fi
  fi
}

if [ "$history_mode" -eq 1 ]; then
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT
  git -C "$root" log -p --all > "$tmp/history.diff" 2>/dev/null || {
    note "check-forbidden.sh: --history requires a git repository"
    exit 2
  }
  scan_dir "$tmp"
  if [ "$fail" -ne 0 ]; then
    note "check-forbidden.sh: forbidden patterns found in git history."
    exit 1
  fi
  note "check-forbidden.sh: no forbidden patterns in history."
  exit 0
fi

scan_dir "$root"
if [ "$fail" -ne 0 ]; then
  note "check-forbidden.sh failed."
  exit 1
fi
note "check-forbidden.sh: no forbidden patterns."
