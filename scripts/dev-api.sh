#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

export PYTHONPATH="${ROOT}/apps/api${PYTHONPATH:+:$PYTHONPATH}"
export CACHE_DB_PATH="${CACHE_DB_PATH:-${ROOT}/data/cache/castle.db}"
export CORS_ORIGINS="${CORS_ORIGINS:-http://localhost:3000}"

# If process env already has keys (Cloud Agent Secrets) but no .env yet, materialize one.
if [[ ! -f "${ROOT}/.env" ]]; then
  if [[ -n "${ALPACA_API_KEY:-}${FMP_API_KEY:-}${FINNHUB_API_KEY:-}${FRED_API_KEY:-}" ]]; then
    bash "${ROOT}/scripts/sync-env-from-process.sh" || true
  fi
fi

if [[ -f "${ROOT}/.env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "${ROOT}/.env"
  set +a
fi

bash "${ROOT}/scripts/check-secrets.sh" || true

export PATH="${HOME}/.local/bin:${PATH}"

if [[ ! -d "${ROOT}/.venv" ]] || [[ ! -x "${ROOT}/.venv/bin/python" ]]; then
  if python3 -m venv "${ROOT}/.venv" 2>/dev/null && [[ -x "${ROOT}/.venv/bin/python" ]]; then
    # shellcheck disable=SC1091
    source "${ROOT}/.venv/bin/activate"
    pip install -r "${ROOT}/apps/api/requirements.txt"
  else
    echo "dev-api: venv unavailable — using user/site packages" >&2
    python3 -m pip install --user -r "${ROOT}/apps/api/requirements.txt" >/dev/null
  fi
else
  # shellcheck disable=SC1091
  source "${ROOT}/.venv/bin/activate"
fi

exec uvicorn app.main:app --app-dir "${ROOT}/apps/api" --host 0.0.0.0 --port "${API_PORT:-8000}" --reload
