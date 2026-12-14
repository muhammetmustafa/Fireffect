# Signs Fireffect as an unlisted (personal) AMO add-on.
# 1) Create API credentials: https://addons.mozilla.org/developers/addon/api/key/
# 2) Copy .env.example to .env and fill in WEB_EXT_API_KEY / WEB_EXT_API_SECRET
# 3) Run: .\sign.ps1

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

if (-not (Test-Path ".\node_modules\web-ext")) {
  Write-Host "Installing web-ext..."
  npm install
}

$envFile = Join-Path $PSScriptRoot ".env"
if (Test-Path $envFile) {
  Get-Content $envFile | ForEach-Object {
    if ($_ -match '^\s*#' -or $_ -match '^\s*$') { return }
    $name, $value = $_.Split("=", 2)
    if ($name -and $value) {
      Set-Item -Path "Env:$($name.Trim())" -Value $value.Trim().Trim('"').Trim("'")
    }
  }
}

if (-not $env:WEB_EXT_API_KEY -or -not $env:WEB_EXT_API_SECRET) {
  Write-Host ""
  Write-Host "Missing AMO API credentials."
  Write-Host "1. Open https://addons.mozilla.org/developers/addon/api/key/"
  Write-Host "2. Generate a key + secret"
  Write-Host "3. Copy .env.example to .env and paste them"
  Write-Host "4. Run .\sign.ps1 again"
  exit 1
}

Write-Host "Building and signing (unlisted / personal)..."
npx web-ext sign --channel=unlisted --amo-metadata .\amo-metadata.json

Write-Host ""
Write-Host "Signed XPI (if successful) is under .\release\"
Get-ChildItem .\release\*.xpi | Sort-Object LastWriteTime -Descending | Select-Object -First 5 FullName, Length, LastWriteTime
