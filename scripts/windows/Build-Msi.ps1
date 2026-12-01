# Build a Windows installer via `tauri build` (requires VS Build Tools + WebView2).
#   pwsh -File scripts\windows\Build-Msi.ps1
[CmdletBinding()]
param()
$ErrorActionPreference = "Stop"
if ($PSVersionTable.PSVersion.Major -lt 7) { throw "PowerShell 7+ required" }

# Vite 8 / rolldown need Node 22.12+ (or 20.19+). Trellis docs pin 22+.
$script:MinNode = [version]"22.12.0"
$script:PinnedNode = "v22.23.5"

function Assert-Cmd($name, $hint) {
  if (-not (Get-Command $name -ErrorAction SilentlyContinue)) { throw "$name missing. $hint" }
}

function Get-NodeVersion([string]$NodeExe = "node") {
  try {
    $raw = & $NodeExe -p "process.versions.node" 2>$null
    if ($raw) { return [version]$raw.Trim() }
  } catch {}
  return $null
}

function Use-NodeHome([string]$Dir) {
  $exe = Join-Path $Dir "node.exe"
  $npm = Join-Path $Dir "npm.cmd"
  if (-not ((Test-Path -LiteralPath $exe) -and (Test-Path -LiteralPath $npm))) { return $false }
  $ver = Get-NodeVersion $exe
  if (-not $ver -or $ver -lt $script:MinNode) { return $false }
  $env:Path = "$Dir;$env:Path"
  Write-Host "Using Node $ver from $Dir"
  return $true
}

function Ensure-Node22([string]$Root) {
  $cmd = Get-Command node -ErrorAction SilentlyContinue
  if ($cmd -and $cmd.Source) {
    if (Use-NodeHome (Split-Path $cmd.Source)) { return }
    $ver = Get-NodeVersion
    if ($ver) { Write-Host "PATH Node $ver is too old for Vite 8 (need $($script:MinNode)+)." }
  }

  foreach ($candidate in @("${env:ProgramFiles}\nodejs", "${env:ProgramFiles(x86)}\nodejs")) {
    if ($candidate -and (Use-NodeHome $candidate)) { return }
  }

  $arch = if ($env:PROCESSOR_ARCHITECTURE -eq "ARM64") { "arm64" } else { "x64" }
  $stamp = "node-$($script:PinnedNode)-win-$arch"
  $toolRoot = Join-Path $Root "target\tools"
  $nodeHome = Join-Path $toolRoot $stamp
  if (-not (Test-Path -LiteralPath (Join-Path $nodeHome "node.exe"))) {
    New-Item -ItemType Directory -Force -Path $toolRoot | Out-Null
    $zip = Join-Path $toolRoot "$stamp.zip"
    $url = "https://nodejs.org/dist/$($script:PinnedNode)/$stamp.zip"
    Write-Host "Downloading portable Node $($script:PinnedNode) ($arch) for this build..."
    $ProgressPreference = "SilentlyContinue"
    Invoke-WebRequest -Uri $url -OutFile $zip
    Expand-Archive -LiteralPath $zip -DestinationPath $toolRoot -Force
  }
  if (-not (Use-NodeHome $nodeHome)) {
    throw "Node.js $($script:MinNode)+ required. Install from https://nodejs.org/ or: winget install OpenJS.NodeJS.LTS"
  }
}

$Root = Resolve-Path (Join-Path $PSScriptRoot "..\..")
Set-Location $Root
Assert-Cmd cargo "Install Rust from https://rustup.rs/"
Ensure-Node22 $Root
Assert-Cmd npm "Install Node.js 22+ from https://nodejs.org/"
npm install
if ($LASTEXITCODE -ne 0) { throw "npm install failed ($LASTEXITCODE)" }

$tauriArgs = @("run", "tauri", "--", "build")
if (-not $env:TAURI_SIGNING_PRIVATE_KEY) {
  Write-Host "No TAURI_SIGNING_PRIVATE_KEY; skipping updater signatures (local installer)."
  $localCfg = Join-Path $Root "target\tools\tauri-local.json"
  New-Item -ItemType Directory -Force -Path (Split-Path $localCfg) | Out-Null
  [System.IO.File]::WriteAllText($localCfg, '{"bundle":{"createUpdaterArtifacts":false}}')
  $tauriArgs += @("--config", $localCfg)
}
& npm @tauriArgs
if ($LASTEXITCODE -ne 0) { throw "tauri build failed ($LASTEXITCODE)" }
Write-Host "Artifacts under src-tauri\target\release\bundle\" -ForegroundColor Green
