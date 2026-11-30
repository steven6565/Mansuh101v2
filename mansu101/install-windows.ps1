$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Error "Node.js 22.5+ is required. Install it from https://nodejs.org/ and reopen PowerShell."
  exit 1
}

$nodeMajor = [int](node -p "process.versions.node.split('.')[0]")
$nodeMinor = [int](node -p "process.versions.node.split('.')[1]")
if ($nodeMajor -lt 22 -or ($nodeMajor -eq 22 -and $nodeMinor -lt 5)) {
  Write-Error "Node.js 22.5 or newer is required. Found $(node -v)."
  exit 1
}

if (-not (Get-Command pnpm -ErrorAction SilentlyContinue)) {
  Write-Host "pnpm not found - installing it once with npm..."
  npm install -g pnpm
  if ($LASTEXITCODE -ne 0) { Write-Error "pnpm installation failed."; exit 1 }
}

Write-Host "Installing dependencies..."
pnpm install --allow-build=esbuild
if ($LASTEXITCODE -ne 0) { Write-Error "Dependency installation failed."; exit 1 }

Write-Host "Building the dashboard..."
pnpm build
if ($LASTEXITCODE -ne 0) { Write-Error "Dashboard build failed."; exit 1 }

if (-not (Test-Path ".env")) {
  Copy-Item ".env.example" ".env"
  $password = node -e "process.stdout.write(require('crypto').randomBytes(24).toString('base64url').slice(0,28))"
  $content = Get-Content ".env"
  $content = $content -replace '^APP_PASSWORD=.*$', "APP_PASSWORD=$password"
  $content = $content -replace '^DEPLOYMENT_MODE=.*$', 'DEPLOYMENT_MODE=local'
  Set-Content -Path ".env" -Value $content -Encoding ASCII
  Write-Host ""
  Write-Host "Created .env with a generated dashboard password:" -ForegroundColor Green
  Write-Host "  $password" -ForegroundColor White
  Write-Host "Stored in $PSScriptRoot\.env - change it there any time."
} else {
  Write-Host "Existing .env preserved."
}

Write-Host ""
Write-Host "Windows setup complete." -ForegroundColor Green
Write-Host "Start with: powershell -ExecutionPolicy Bypass -File .\start-windows.ps1"
Write-Host "Dashboard:  http://127.0.0.1:4000"
