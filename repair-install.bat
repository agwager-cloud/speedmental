@echo off
cd /d "%~dp0"
echo Running the Speed Mental clean-install repair...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0repair-install.ps1"
if errorlevel 1 (
  echo.
  echo Repair did not complete. Close VS Code and any terminals using this folder,
  echo then right-click repair-install.bat and choose Run as administrator.
  pause
  exit /b 1
)
pause
