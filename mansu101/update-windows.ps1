$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
node scripts/visitorctl.mjs stop
if (Get-Command git -ErrorAction SilentlyContinue) {
  git pull --ff-only
  if ($LASTEXITCODE -ne 0) { Write-Error "git pull failed. Resolve local changes first."; exit 1 }
}
powershell -ExecutionPolicy Bypass -File .\install-windows.ps1
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
powershell -ExecutionPolicy Bypass -File .\start-windows.ps1
