#!/usr/bin/env bash
# Smoke test for the deployed demo Worker. Maintainer-run after a deploy, before the
# Custom Domain is added. Never run by agents against a Cloudflare address; locally it
# is exercised against the dev server (bun deploy/cloudflare/src/dev-server.ts).
#
# Usage:
#   bash deploy/cloudflare/smoke.sh https://<worker>.workers.dev
#   CLOUDFLARE_DUMMY=1 bash deploy/cloudflare/smoke.sh https://<worker>.workers.dev
#     (also does a full start with Cloudflare's dummy Turnstile test keys, Open
#      Question 9, and a made-up MCP address check)
set -uo pipefail

base="${1:-}"
if [ -z "$base" ]; then
  echo "usage: smoke.sh <base-url>" >&2
  exit 2
fi
base="${base%/}"
fail=0
check() { # name expected actual
  if [ "$2" = "$3" ]; then
    echo "ok   $1"
  else
    echo "FAIL $1 (expected $2, got $3)"
    fail=1
  fi
}

# 1. start page
page="$(curl -fsS "$base/")"
check "start page has the start button" "yes" "$(echo "$page" | grep -q 'btn-start-demo' && echo yes || echo no)"
check "start page footer links the source" "yes" "$(echo "$page" | grep -q 'github.com/mess-systems/linked-workspace/tree/' && echo yes || echo no)"

# 2. a start without a check token is refused (no session, no container)
code="$(curl -s -o /tmp/lw-smoke-start.html -w '%{http_code}' -X POST "$base/start")"
check "start without token is not a redirect" "yes" "$([ "$code" != "303" ] && echo yes || echo no)"
check "refused start shows the check-failed page" "yes" "$(grep -q 'start-check-failed' /tmp/lw-smoke-start.html && echo yes || echo no)"

# 3. a made-up MCP address is refused before any container
code="$(curl -s -o /dev/null -w '%{http_code}' -X POST "$base/mcp/aaaaaaaaaaaaaaaa.deadbeef" -H 'content-type: application/json' -d '{}')"
check "made-up MCP address is 404" "404" "$code"

if [ "${CLOUDFLARE_DUMMY:-0}" = "1" ]; then
  # 4. full start with Cloudflare's dummy Turnstile test keys (Open Question 9)
  token="XXXX.DUMMY.TOKEN.XXXX"
  hdrs="$(mktemp)"
  code="$(curl -s -D "$hdrs" -o /dev/null -w '%{http_code}' -X POST "$base/start" -H 'content-type: application/json' -d "{\"cf-turnstile-response\":\"$token\"}")"
  check "full start with the dummy test token redirects" "303" "$code"
  cookie="$(grep -i '^set-cookie' "$hdrs" | sed 's/^[Ss]et-[Cc]ookie: //' | cut -d';' -f1)"
  if [ -n "$cookie" ]; then
    code="$(curl -s -o /tmp/lw-smoke-editor.html -w '%{http_code}' -H "Cookie: $cookie" "$base/")"
    check "editor opens with the session cookie" "200" "$code"
    check "editor page has the canvas" "yes" "$(grep -q 'id="canvas"' /tmp/lw-smoke-editor.html && echo yes || echo no)"
    code="$(curl -s -o /dev/null -w '%{http_code}' -H "Cookie: $cookie" "$base/api/settings/agent")"
    check "agent settings route is not found in demo mode" "404" "$code"
    code="$(curl -s -o /dev/null -w '%{http_code}' -X POST -H "Cookie: $cookie" -H 'content-type: application/json' -d '{"prompt":"hi"}' "$base/api/agent/diagram")"
    check "agent diagram route is not found in demo mode" "404" "$code"
    mcp="$(curl -s -H "Cookie: $cookie" "$base/api/workspace" | grep -o '"demoMcpUrl":"[^"]*"' | cut -d'"' -f4)"
    if [ -n "$mcp" ]; then
      path="${mcp#*://*/mcp/}"
      code="$(curl -s -o /dev/null -w '%{http_code}' -X POST "$base/mcp/$path" -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":0,"method":"initialize","params":{"protocolVersion":"2026-07-28","capabilities":{},"clientInfo":{"name":"smoke","version":"0"}}}')"
      check "session MCP address answers initialize" "200" "$code"
    else
      echo "FAIL session MCP address present"
      fail=1
    fi
  fi
  rm -f "$hdrs"
else
  echo "skip full start (set CLOUDFLARE_DUMMY=1 to use Cloudflare's dummy Turnstile test keys; Open Question 9)"
fi

if [ "$fail" -ne 0 ]; then
  echo "smoke: FAILED"
  exit 1
fi
echo "smoke: ok"
