#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

cleanup() {
  jobs -p | xargs -r kill 2>/dev/null || true
}
trap cleanup EXIT INT TERM

bash "${ROOT}/scripts/dev-api.sh" &
API_PID=$!

if [[ ! -d "${ROOT}/apps/web/node_modules" ]]; then
  npm install --workspace=@castle/web
fi

npm run dev --workspace=@castle/web &
WEB_PID=$!

echo "C.A.S.T.L.E. dev: api=http://localhost:8000 web=http://localhost:3000 (pids $API_PID $WEB_PID)"
wait
