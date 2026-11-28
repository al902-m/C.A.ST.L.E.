#!/usr/bin/env bash
# Cross-build / package Windows desktop artifacts for C.A.S.T.L.E.
# On Windows hosts, prefer: npm run dist:win --workspace=@castle/desktop
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

npm install --workspace=@castle/desktop
export CSC_IDENTITY_AUTO_DISCOVERY=false

set +e
npm run dist:win --workspace=@castle/desktop
status=$?
set -e

DIST="${ROOT}/apps/desktop/dist"
if [[ -d "${DIST}/win-unpacked" ]]; then
  ver="$(node -p "require('./apps/desktop/package.json').version")"
  zip_path="${DIST}/CASTLE-win-unpacked-${ver}-x64.zip"
  rm -f "${zip_path}"
  (cd "${DIST}" && zip -r -q "$(basename "${zip_path}")" win-unpacked)
  echo "Wrote ${zip_path}"
  echo "Run on Windows: unzip, then open win-unpacked/C.A.S.T.L.E.exe"
  echo "Sidecars still need Node + Python + repo-root .env (never commit secrets)."
fi

if [[ "${status}" -ne 0 ]]; then
  echo "electron-builder exited ${status} (often Wine/NSIS finalize on Linux)."
  echo "Unpacked zip above is still usable; run dist:win natively on Windows for NSIS."
  exit "${status}"
fi
