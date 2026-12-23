@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Qumo needs Node.js 20 or newer to build the bundled offline version.
  echo Install Node.js LTS from https://nodejs.org/ and then run install-windows.cmd again.
  echo.
  echo No Node.js? Download the ready-to-load zip from the GitHub Releases page instead:
  echo https://github.com/wert-coder/Qumo/releases/latest
  echo.
  pause
  exit /b 1
)

node scripts\install.mjs %*
set "QUMO_RC=%ERRORLEVEL%"
if not "%QUMO_RC%"=="0" (
  echo.
  echo Qumo setup did not finish. Read the messages above for the reason.
)

if "%~1"=="" pause
exit /b %QUMO_RC%
