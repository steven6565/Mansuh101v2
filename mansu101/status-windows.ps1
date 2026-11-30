$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
node scripts/visitorctl.mjs status
