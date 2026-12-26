param(
  [string]$ApiUrl = $(if ($env:PERYTON_API_URL) { $env:PERYTON_API_URL } else { "https://peryton-api.onrender.com" })
)

$ErrorActionPreference = "Stop"

if ($ApiUrl -notmatch "^https://|^http://(localhost|127\.0\.0\.1)(:\d+)?$") {
  throw "ApiUrl must use HTTPS except on localhost: $ApiUrl"
}

$iscc = (Get-Command iscc -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -First 1)
if (-not $iscc) {
  foreach ($candidate in @(
    "C:\Program Files (x86)\Inno Setup 6\ISCC.exe",
    "C:\Program Files\Inno Setup 6\ISCC.exe"
  )) {
    if (Test-Path $candidate) {
      $iscc = $candidate
      break
    }
  }
}
if (-not $iscc) {
  throw "Inno Setup 6 (ISCC.exe) not found. Install Inno Setup 6 or add ISCC.exe to PATH."
}

$repoRoot = Split-Path -Parent $PSScriptRoot
$env:PERYTON_API_URL = $ApiUrl.TrimEnd("/")

Write-Host "Building Peryton desktop for $env:PERYTON_API_URL ..."
Push-Location (Join-Path $repoRoot "apps\desktop\src-tauri")
try {
  pnpm exec tauri build --no-bundle
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} finally {
  Pop-Location
}

Write-Host "Packaging Windows installer with Inno Setup ..."
& $iscc (Join-Path $repoRoot "apps\desktop\peryton.iss")
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "Installer ready: $(Join-Path $repoRoot 'apps\desktop\dist\Peryton-Setup-0.1.0-x64.exe')"
