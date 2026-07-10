@echo off
cd /d "%~dp0"
call npm install --registry=https://registry.npmjs.org/ --fetch-retries=5 --fetch-retry-mintimeout=20000 --fetch-retry-maxtimeout=120000
if errorlevel 1 (
  echo.
  echo Install failed. Run repair-install.bat to remove any partial locked install and try again.
)
pause
