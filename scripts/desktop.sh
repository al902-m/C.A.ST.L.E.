#!/usr/bin/env bash
# Launch C.A.S.T.L.E. as a desktop workstation (Electron + local API/web).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [[ ! -f "${ROOT}/.env" ]]; then
  echo "No .env found. Copy .env.example → .env and fill keys (never commit .env)."
  echo "  cp .env.example .env"
  if [[ -n "${ALPACA_API_KEY:-}${FMP_API_KEY:-}${FINNHUB_API_KEY:-}${FRED_API_KEY:-}" ]]; then
    bash "${ROOT}/scripts/sync-env-from-process.sh" || true
  fi
fi

if [[ ! -d "${ROOT}/node_modules" ]] || [[ ! -d "${ROOT}/apps/desktop/node_modules" && ! -e "${ROOT}/node_modules/electron" ]]; then
  echo "Installing npm workspaces (includes Electron)…"
  npm install
fi

# Optional: production Next build for faster desktop loads
if [[ "${CASTLE_DESKTOP_BUILD:-}" == "1" ]]; then
  echo "Building Next.js for desktop…"
  npm run build --workspace=@castle/web
fi

bash "${ROOT}/scripts/check-secrets.sh" || true
echo "Starting C.A.S.T.L.E. desktop…"
exec npm run start --workspace=@castle/desktop
