@echo off
REM Windows launcher for C.A.S.T.L.E. desktop (Electron + local API/web).
REM Double-click or:  scripts\desktop.cmd
setlocal
cd /d "%~dp0\.."

where node >nul 2>&1
if errorlevel 1 (
  echo Node.js is required. Install from https://nodejs.org/ then re-run.
  exit /b 1
)

where python >nul 2>&1
if errorlevel 1 (
  where py >nul 2>&1
  if errorlevel 1 (
    echo Python 3 is required for the API sidecar. Install from https://www.python.org/ then re-run.
    exit /b 1
  )
)

if not exist ".env" (
  echo No .env found. Copy .env.example to .env and fill keys — never commit .env.
  if exist ".env.example" (
    echo   copy .env.example .env
  )
)

REM Prefer PowerShell script when available
where powershell >nul 2>&1
if not errorlevel 1 (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0desktop.ps1"
  exit /b %ERRORLEVEL%
)

if not exist "node_modules\electron" (
  echo Installing npm workspaces...
  call npm install
  if errorlevel 1 exit /b %ERRORLEVEL%
)

echo Starting C.A.S.T.L.E. desktop...
call npm run start --workspace=@castle/desktop
exit /b %ERRORLEVEL%
