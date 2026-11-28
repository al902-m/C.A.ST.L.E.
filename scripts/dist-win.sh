#!/usr/bin/env bash
# Windows desktop packaging for C.A.S.T.L.E. (NSIS / portable).
# Supported finalize path: GitHub Actions windows-latest
#   (.github/workflows/windows-installer.yml) or a native Windows host.
# Linux Wine/NSIS finalize is best-effort only — prefer GHA artifacts.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

npm install --workspace=@castle/desktop
export CSC_IDENTITY_AUTO_DISCOVERY=false
export ELECTRON_BUILDER_DISABLE_CODE_SIGNING="${ELECTRON_BUILDER_DISABLE_CODE_SIGNING:-true}"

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
  echo "Fallback on Windows: unzip, then open win-unpacked/C.A.S.T.L.E.exe"
  echo "Preferred: CASTLE-Setup-*.exe from GHA windows-latest Release assets."
  echo "Sidecars need Node + Python + .env in %APPDATA%\\C.A.S.T.L.E.\\ or repo root (never commit secrets)."
fi

shopt -s nullglob
exes=("${DIST}"/CASTLE-Setup-*.exe "${DIST}"/CASTLE-Portable-*.exe)
if [[ ${#exes[@]} -gt 0 ]]; then
  echo "Windows installer artifacts:"
  for f in "${exes[@]}"; do echo "  ${f}"; done
fi

if [[ "${status}" -ne 0 ]]; then
  echo "electron-builder exited ${status} (often Wine/NSIS finalize on Linux)."
  echo "Use GitHub Actions workflow 'Windows installer' on windows-latest for NSIS."
  exit "${status}"
fi
