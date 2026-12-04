#!/usr/bin/env bash
# End-to-end demo: validate the fictional mess.systems model, render a view,
# start the workspace briefly, then run the tests. No network and no API keys.
# All scratch output and Yjs persistence live in temp dirs; fixtures are never modified.
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v bun >/dev/null 2>&1; then
  echo "demo.sh: bun is required (https://bun.sh)" >&2
  exit 1
fi

if [ ! -d node_modules ]; then
  bun install
fi

work="$(mktemp -d)"
persist="$(mktemp -d)"
server_pid=""
cleanup() {
  if [ -n "$server_pid" ]; then
    kill "$server_pid" 2>/dev/null || true
    wait "$server_pid" 2>/dev/null || true
  fi
  rm -rf "$work" "$persist"
}
trap cleanup EXIT

echo "==> 1. Validate the demo model"
bun run validate:archjson -- --target demo mess-systems.archjson

echo "==> 2. Render a view to PNG"
bun run render:fixture -- --input tools/fixtures/workspace/archjson/mess-systems.archjson --view default --out "$work/mess-systems-default.png"
test -s "$work/mess-systems-default.png"
echo "    wrote $work/mess-systems-default.png"

echo "==> 3. Start the workspace and check it serves the demo"
port="${DEMO_PORT:-8765}"
PORT="$port" PERSISTENCE_DIR="$persist" bun apps/workspace/src/main.ts --target demo >"$work/server.log" 2>&1 &
server_pid=$!

ok=0
for i in $(seq 1 20); do
  if curl -fsS "http://127.0.0.1:${port}/api/health" -o "$work/health.json" 2>/dev/null; then
    ok=1
    break
  fi
  sleep 0.25
done
if [ "$ok" -ne 1 ]; then
  echo "demo.sh: workspace did not become ready" >&2
  cat "$work/server.log" >&2 || true
  exit 1
fi

grep -q '"status":"ok"' "$work/health.json"
grep -q '"workspace":"demo"' "$work/health.json"
echo "    health: $(cat "$work/health.json")"

curl -fsS "http://127.0.0.1:${port}/" -o "$work/home.html"
grep -q "linked-workspace" "$work/home.html"

curl -fsS "http://127.0.0.1:${port}/api/models" -o "$work/models.json"
grep -q '"id":"mess-systems"' "$work/models.json"
echo "    models: $(cat "$work/models.json")"

curl -fsS "http://127.0.0.1:${port}/api/pages" -o "$work/pages.json"
grep -q '"slug":"index"' "$work/pages.json"
echo "    pages: $(cat "$work/pages.json")"

kill "$server_pid" 2>/dev/null || true
wait "$server_pid" 2>/dev/null || true
server_pid=""

echo "==> 4. Tests"
bun run test

echo "demo.sh: all steps passed."
