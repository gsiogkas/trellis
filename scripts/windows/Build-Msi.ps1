# Build a Windows installer via `tauri build` (requires VS Build Tools + WebView2).
#   pwsh -File scripts\windows\Build-Msi.ps1
[CmdletBinding()]
param()
$ErrorActionPreference = "Stop"
if ($PSVersionTable.PSVersion.Major -lt 7) { throw "PowerShell 7+ required" }
function Assert-Cmd($name, $hint) {
  if (-not (Get-Command $name -ErrorAction SilentlyContinue)) { throw "$name missing. $hint" }
}
$Root = Resolve-Path (Join-Path $PSScriptRoot "..\..")
Set-Location $Root
Assert-Cmd cargo "Install Rust from https://rustup.rs/"
Assert-Cmd npm "Install Node.js LTS"
npm install
npm run tauri -- build
Write-Host "Artifacts under src-tauri\target\release\bundle\" -ForegroundColor Green
