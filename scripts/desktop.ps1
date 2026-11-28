# Launch C.A.S.T.L.E. as a desktop workstation on Windows (Electron + local API/web).
# Usage (PowerShell):  .\scripts\desktop.ps1
# Optional production web build:  $env:CASTLE_DESKTOP_BUILD='1'; .\scripts\desktop.ps1

$ErrorActionPreference = "Stop"
$Root = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $Root

if (-not (Test-Path (Join-Path $Root ".env"))) {
  Write-Host "No .env found. Copy .env.example -> .env and fill keys (never commit .env)."
  Write-Host "  copy .env.example .env"
  $hasKeys = @(
    $env:ALPACA_API_KEY, $env:FMP_API_KEY, $env:FINNHUB_API_KEY, $env:FRED_API_KEY
  ) | Where-Object { $_ }
  if ($hasKeys.Count -gt 0 -and (Test-Path (Join-Path $Root "scripts\sync-env-from-process.sh"))) {
    Write-Host "Host env has keys; prefer writing a local .env yourself or via Git Bash sync script."
  }
}

$electronPkg = Join-Path $Root "node_modules\electron"
if (-not (Test-Path (Join-Path $Root "node_modules")) -or -not (Test-Path $electronPkg)) {
  Write-Host "Installing npm workspaces (includes Electron)..."
  npm install
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

if ($env:CASTLE_DESKTOP_BUILD -eq "1") {
  Write-Host "Building Next.js for desktop..."
  npm run build --workspace=@castle/web
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

if (Test-Path (Join-Path $Root "scripts\check-secrets.sh")) {
  try {
    bash (Join-Path $Root "scripts\check-secrets.sh")
  } catch {
    Write-Host "(check-secrets skipped — install Git Bash or run scripts\check-secrets.sh manually)"
  }
}

Write-Host "Starting C.A.S.T.L.E. desktop..."
npm run start --workspace=@castle/desktop
exit $LASTEXITCODE
