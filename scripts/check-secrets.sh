#!/usr/bin/env bash
# Report SET/MISSING for C.A.S.T.L.E. provider env vars. Never print values.
set -euo pipefail

REQUIRED=(
  ALPACA_API_KEY
  ALPACA_API_SECRET
  FMP_API_KEY
  FINNHUB_API_KEY
  FRED_API_KEY
  SEC_USER_AGENT
)
OPTIONAL=(
  TWELVEDATA_API_KEY
  OPENFIGI_API_KEY
  AISSTREAM_API_KEY
  NASA_FIRMS_MAP_KEY
  CLOUDFLARE_API_TOKEN
  ACLED_EMAIL
  ACLED_PASSWORD
  UCDP_ACCESS_TOKEN
)

status_of() {
  local name="$1"
  if [[ -n "${!name:-}" ]]; then
    echo "${name}=SET"
  else
    echo "${name}=MISSING"
  fi
}

echo "# required"
for v in "${REQUIRED[@]}"; do status_of "$v"; done
echo "# optional"
for v in "${OPTIONAL[@]}"; do status_of "$v"; done
