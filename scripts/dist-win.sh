#!/usr/bin/env bash
# Windows desktop packaging for C.A.S.T.L.E. (NSIS / portable + bundled sidecars).
# Supported path: GitHub Actions windows-latest (pack-win-resources.ps1 + dist:win).
# Linux Wine/NSIS finalize is best-effort only — prefer GHA artifacts.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

npm install --workspace=@castle/desktop
export CSC_IDENTITY_AUTO_DISCOVERY=false
export ELECTRON_BUILDER_DISABLE_CODE_SIGNING="${ELECTRON_BUILDER_DISABLE_CODE_SIGNING:-true}"

if [[ ! -d apps/desktop/resources-build/web || ! -d apps/desktop/resources-build/python ]]; then
  echo "Missing apps/desktop/resources-build — on Windows run:"
  echo "  powershell -File scripts/pack-win-resources.ps1"
  echo "Continuing; electron-builder may omit sidecars if folders are empty."
fi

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
  echo "Preferred end-user artifact: CASTLE-Setup-*.exe from GHA windows-latest."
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
