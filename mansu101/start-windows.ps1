$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
$env:DEPLOYMENT_MODE = "local"
if (-not $env:HOST) { $env:HOST = "127.0.0.1" }
if (-not $env:PORT) { $env:PORT = "4000" }
if (-not (Test-Path "web\dist\index.html")) {
  Write-Host "Building the dashboard first..."
  pnpm build
  if ($LASTEXITCODE -ne 0) { Write-Error "Dashboard build failed."; exit 1 }
}
node scripts/visitorctl.mjs start --mode=local
