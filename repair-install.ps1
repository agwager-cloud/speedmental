$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "Speed Mental clean install repair" -ForegroundColor Cyan
Write-Host "Stopping local Node processes that may be locking node_modules..."
Get-Process node -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 500

$folders = @(
    (Join-Path $PSScriptRoot "node_modules"),
    (Join-Path $PSScriptRoot "client\node_modules"),
    (Join-Path $PSScriptRoot "server\node_modules")
)

foreach ($folder in $folders) {
    if (Test-Path -LiteralPath $folder) {
        Write-Host "Removing $folder"
        Remove-Item -LiteralPath $folder -Recurse -Force
    }
}

Write-Host "Verifying npm cache..."
npm cache verify
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "Installing from the public npm registry..."
npm install --registry=https://registry.npmjs.org/ --fetch-retries=5 --fetch-retry-mintimeout=20000 --fetch-retry-maxtimeout=120000
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host ""
Write-Host "Install completed successfully." -ForegroundColor Green
Write-Host "Start the game with: npm run dev"
