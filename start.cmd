@echo off
cd /d "%~dp0"
if not exist .env (
  powershell.exe -NoProfile -Command "try { $response = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:3080/' -TimeoutSec 2; if ($response.Content.Contains('/assets/index-')) { exit 0 } } catch {}; exit 1"
  if not errorlevel 1 (
    start "" "http://127.0.0.1:3080/"
    exit /b 0
  )
)
if not exist node_modules (
  call npm ci
  if errorlevel 1 goto failed
)
call npm run build
if errorlevel 1 goto failed
call npm start
:failed
pause
