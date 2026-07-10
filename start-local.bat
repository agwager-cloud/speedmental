@echo off
cd /d "%~dp0"
if not exist node_modules (
  echo Installing packages for the first time from the public npm registry...
  call npm install --registry=https://registry.npmjs.org/ --fetch-retries=5 --fetch-retry-mintimeout=20000 --fetch-retry-maxtimeout=120000
  if errorlevel 1 (
    echo.
    echo Install failed. Run repair-install.bat and then try again.
    pause
    exit /b 1
  )
)
call npm run dev
pause
