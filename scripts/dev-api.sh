#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

export PYTHONPATH="${ROOT}/apps/api${PYTHONPATH:+:$PYTHONPATH}"
export CACHE_DB_PATH="${CACHE_DB_PATH:-${ROOT}/data/cache/castle.db}"
export CORS_ORIGINS="${CORS_ORIGINS:-http://localhost:3000}"

if [[ -f "${ROOT}/.env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "${ROOT}/.env"
  set +a
fi

if [[ ! -d "${ROOT}/.venv" ]]; then
  python3 -m venv "${ROOT}/.venv"
  # shellcheck disable=SC1091
  source "${ROOT}/.venv/bin/activate"
  pip install -r "${ROOT}/apps/api/requirements.txt"
else
  # shellcheck disable=SC1091
  source "${ROOT}/.venv/bin/activate"
fi

exec uvicorn app.main:app --app-dir "${ROOT}/apps/api" --host 0.0.0.0 --port "${API_PORT:-8000}" --reload
