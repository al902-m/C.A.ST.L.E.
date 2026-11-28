# Build relocatable Windows sidecars into apps/desktop/resources-build
# for electron-builder extraResources. Run on windows-latest (or local Win).
# Usage:  powershell -File scripts\pack-win-resources.ps1
# ASCII-only strings (avoid em-dash / ellipsis; they break Windows PowerShell parsing).

$ErrorActionPreference = "Stop"
$Root = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $Root

$Out = Join-Path $Root "apps\desktop\resources-build"
$WebOut = Join-Path $Out "web"
$ApiOut = Join-Path $Out "api"
$PyOut = Join-Path $Out "python"

Write-Host "Cleaning $Out"
if (Test-Path $Out) { Remove-Item -Recurse -Force $Out }
New-Item -ItemType Directory -Force -Path $WebOut, $ApiOut, $PyOut | Out-Null

# --- Web: Next.js static export ---
Write-Host "Building Next.js static export..."
$env:CASTLE_DESKTOP_STATIC = "1"
$env:NEXT_PUBLIC_API_URL = "http://127.0.0.1:8000"
npm run build --workspace=@castle/web
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$NextOut = Join-Path $Root "apps\web\out"
if (-not (Test-Path $NextOut)) {
  throw "Expected apps/web/out from next export - missing"
}
Copy-Item -Recurse -Force (Join-Path $NextOut "*") $WebOut

# Anti-RE: drop any source maps from the static export
Get-ChildItem -Path $WebOut -Recurse -Filter *.map -ErrorAction SilentlyContinue | Remove-Item -Force
Get-ChildItem -Path $WebOut -Recurse -Include *.js,*.css,*.html -ErrorAction SilentlyContinue | ForEach-Object {
  $text = Get-Content -Raw -Path $_.FullName
  $next = [regex]::Replace($text, '//# sourceMappingURL=.*', '')
  $next = [regex]::Replace($next, '/\*# sourceMappingURL=.*?\*/', '')
  if ($next -ne $text) { Set-Content -Path $_.FullName -Value $next -NoNewline }
}

# --- API sources ---
Write-Host "Copying FastAPI app..."
Copy-Item -Recurse -Force (Join-Path $Root "apps\api\app") (Join-Path $ApiOut "app")
Copy-Item -Force (Join-Path $Root "apps\api\requirements.txt") (Join-Path $ApiOut "requirements.txt")

# --- Relocatable CPython (embeddable) ---
$PyVer = if ($env:CASTLE_PYTHON_EMBED_VERSION) { $env:CASTLE_PYTHON_EMBED_VERSION } else { "3.12.8" }
$PyZip = Join-Path $env:TEMP "python-$PyVer-embed-amd64.zip"
$PyUrl = "https://www.python.org/ftp/python/$PyVer/python-$PyVer-embed-amd64.zip"
Write-Host "Downloading embeddable Python $PyVer..."
Invoke-WebRequest -Uri $PyUrl -OutFile $PyZip
Expand-Archive -Path $PyZip -DestinationPath $PyOut -Force

# Enable site-packages import
$Pth = Get-ChildItem -Path $PyOut -Filter "python*._pth" | Select-Object -First 1
if (-not $Pth) { throw "python*._pth not found in embeddable layout" }
$PthText = Get-Content $Pth.FullName -Raw
$PthText = $PthText -replace "#import site", "import site"
if ($PthText -notmatch "import site") { $PthText += "`r`nimport site`r`n" }
if ($PthText -notmatch "(?m)^Lib\\site-packages") {
  $PthText += "Lib\site-packages`r`n"
}
Set-Content -Path $Pth.FullName -Value $PthText -NoNewline

$PyExe = Join-Path $PyOut "python.exe"
$GetPip = Join-Path $env:TEMP "get-pip.py"
Invoke-WebRequest -Uri "https://bootstrap.pypa.io/get-pip.py" -OutFile $GetPip
& $PyExe $GetPip --no-warn-script-location
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$Req = Join-Path $ApiOut "requirements.txt"
& $PyExe -m pip install --no-warn-script-location -r $Req
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

# Marker for sidecar
@(
  "CASTLE_PACK_WEB=static"
  "CASTLE_PACK_API=uvicorn"
  "CASTLE_PYTHON_EMBED=$PyVer"
) | Set-Content (Join-Path $Out "pack-meta.txt")

Write-Host "Pack resources ready under apps/desktop/resources-build"
Get-ChildItem $Out | Format-Table Name, Mode
