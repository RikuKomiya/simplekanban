#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
api_port="${E2E_API_PORT:-8790}"
web_port="${E2E_WEB_PORT:-5190}"
db_dir="$root/.e2e/db"

mkdir -p "$db_dir"
rm -f "$db_dir"/e2e.db*

pids=()
stop() {
  for pid in "${pids[@]}"; do kill "$pid" 2>/dev/null || true; done
}
trap stop EXIT INT TERM

(
  cd "$root/apps/server"
  PORT="$api_port" \
    BETTER_AUTH_URL="http://localhost:$api_port" \
    WEB_ORIGIN="http://localhost:$web_port" \
    LOCAL_DB_PATH=".e2e/db/e2e.db" \
    exec bun run src/dev.ts
) &
pids+=($!)

(
  cd "$root/apps/web"
  WEB_PORT="$web_port" API_PROXY_TARGET="http://localhost:$api_port" exec node_modules/.bin/vite
) &
pids+=($!)

wait
