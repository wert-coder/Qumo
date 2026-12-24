@echo off
setlocal
pushd "%~dp0"

where powershell.exe >nul 2>nul
if errorlevel 1 (
  echo.
  echo Qumo setup needs Windows PowerShell, which comes with Windows 10 and 11.
  echo Open the releases page and install manually instead:
  echo https://github.com/wert-coder/Qumo/releases/latest
  echo.
  if "%~1"=="" pause
  popd
  exit /b 1
)

if not exist "%~dp0scripts\install-windows.ps1" (
  echo.
  echo Qumo setup could not find scripts\install-windows.ps1.
  echo Download the full release zip and run install-windows.cmd from the extracted folder,
  echo or install manually from the releases page:
  echo https://github.com/wert-coder/Qumo/releases/latest
  echo.
  if "%~1"=="" pause
  popd
  exit /b 1
)

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\install-windows.ps1" %*
set "QUMO_RC=%ERRORLEVEL%"
if not "%QUMO_RC%"=="0" (
  echo.
  echo Qumo setup did not finish. Read the messages above for the reason.
)

if "%~1"=="" pause
popd
exit /b %QUMO_RC%
