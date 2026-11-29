#!/usr/bin/env bash
# End-to-end demo: validate the fictional mess.systems model, render a view,
# start the workspace briefly, then run the tests. No network and no API keys.
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v bun >/dev/null 2>&1; then
  echo "demo.sh: bun is required (https://bun.sh)" >&2
  exit 1
fi

if [ ! -d node_modules ]; then
  bun install
fi

echo "==> 1. Validate the demo model"
bun run validate:archjson -- --target demo mess-systems.archjson

echo "==> 2. Render a view to PNG"
mkdir -p tools/out/demo
bun run render:fixture -- --input tools/fixtures/workspace/archjson/mess-systems.archjson --view default --out tools/out/demo/mess-systems-default.png
test -s tools/out/demo/mess-systems-default.png
echo "    wrote tools/out/demo/mess-systems-default.png"

echo "==> 3. Start the workspace and check it serves the demo"
port="${DEMO_PORT:-8765}"
PORT="$port" bun apps/workspace/src/main.ts --target demo >tools/out/demo/server.log 2>&1 &
server_pid=$!
cleanup() {
  if [ -n "${server_pid:-}" ]; then
    kill "$server_pid" 2>/dev/null || true
  fi
  pkill -f "apps/workspace/src/main.ts --target demo" 2>/dev/null || true
  wait "$server_pid" 2>/dev/null || true
}
trap cleanup EXIT

ok=0
for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do
  if curl -fsS "http://127.0.0.1:${port}/api/health" -o /tmp/arch-demo-health.json 2>/dev/null; then
    ok=1
    break
  fi
  sleep 0.25
done
if [ "$ok" -ne 1 ]; then
  echo "demo.sh: workspace did not become ready" >&2
  cat tools/out/demo/server.log >&2 || true
  exit 1
fi

grep -q '"status":"ok"' /tmp/arch-demo-health.json
grep -q '"workspace":"demo"' /tmp/arch-demo-health.json
echo "    health: $(cat /tmp/arch-demo-health.json)"

curl -fsS "http://127.0.0.1:${port}/" -o /tmp/arch-demo-home.html
grep -q "linked-workspace" /tmp/arch-demo-home.html

curl -fsS "http://127.0.0.1:${port}/api/models" -o /tmp/arch-demo-models.json
grep -q '"id":"mess-systems"' /tmp/arch-demo-models.json
echo "    models: $(cat /tmp/arch-demo-models.json)"

curl -fsS "http://127.0.0.1:${port}/api/pages" -o /tmp/arch-demo-pages.json
grep -q '"slug":"index"' /tmp/arch-demo-pages.json
echo "    pages: $(cat /tmp/arch-demo-pages.json)"

cleanup
trap - EXIT

echo "==> 4. Tests"
bun test

echo "demo.sh: all steps passed."
