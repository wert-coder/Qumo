@echo off
setlocal
cd /d "%~dp0"

where powershell.exe >nul 2>nul
if errorlevel 1 (
  echo.
  echo Qumo setup needs Windows PowerShell, which comes with Windows 10 and 11.
  echo Open the releases page and install manually instead:
  echo https://github.com/wert-coder/Qumo/releases/latest
  echo.
  pause
  exit /b 1
)

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\install-windows.ps1" %*
set "QUMO_RC=%ERRORLEVEL%"
if not "%QUMO_RC%"=="0" (
  echo.
  echo Qumo setup did not finish. Read the messages above for the reason.
)

if "%~1"=="" pause
exit /b %QUMO_RC%
