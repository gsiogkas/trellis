# Turn-key Windows workflow benchmark for Trellis vs git (+ optional GUI trials).
# Requires: PowerShell 7+, Git for Windows, Rust toolchain (rustup).
#
#   pwsh -File scripts\windows\Bench-All.ps1
#   pwsh -File scripts\windows\Bench-All.ps1 -PullAnchors -GuiCompetitors
#
[CmdletBinding()]
param(
    # Clone curated public repos (hello / express / TypeScript) into target\bench-repos\real-*
    [switch]$PullAnchors,
    # After automated Trellis/git, run interactive stopwatch for trial GUIs
    [switch]$GuiCompetitors,
    [string[]]$GuiPlayers = @("fork", "gitkraken", "github-desktop", "sublime-merge"),
    # Skip cargo build/run (fixtures + GUI only)
    [switch]$SkipAutomated,
    [string]$Players = "trellis,git",
    [switch]$SkipPrepare
)

$ErrorActionPreference = "Stop"
if ($PSVersionTable.PSVersion.Major -lt 7) {
    throw "PowerShell 7+ required. Install: winget install Microsoft.PowerShell"
}

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..")
Set-Location $RepoRoot
$BenchRoot = Join-Path $RepoRoot "target\bench-repos"
$ResultsDir = Join-Path $RepoRoot "target\bench-results"
New-Item -ItemType Directory -Force -Path $ResultsDir | Out-Null
$ManualJson = Join-Path $ResultsDir "manual-windows.json"
$LogFile = Join-Path $ResultsDir ("bench-{0:yyyyMMdd-HHmmss}.log" -f (Get-Date))

function Write-Step($n, $msg) {
    Write-Host ""
    Write-Host ("[{0}] {1}" -f $n, $msg) -ForegroundColor Cyan
}

function Assert-Cmd($name, $hint) {
    if (-not (Get-Command $name -ErrorAction SilentlyContinue)) {
        throw "$name not found. $hint"
    }
}

Write-Host "Trellis Windows bench (turn-key)" -ForegroundColor Green
Write-Host "Repo: $RepoRoot"
Write-Host "Log:  $LogFile"

Write-Step 1 "Check prerequisites"
Assert-Cmd git "Install Git for Windows: https://git-scm.com/download/win"
if (-not $SkipAutomated) {
    Assert-Cmd cargo "Install Rust: https://rustup.rs/  (then reopen the terminal)"
}
git --version | Tee-Object -FilePath $LogFile -Append
if (-not $SkipAutomated) {
    cargo --version | Tee-Object -FilePath $LogFile -Append
}

Write-Step 2 "Synthetic small / medium / large fixtures"
$env:TRELLIS_BENCH_ROOT = $BenchRoot
if ($SkipPrepare -and (Test-Path (Join-Path $BenchRoot "large\.git"))) {
    Write-Host "  using cached fixtures in $BenchRoot"
} elseif ($SkipAutomated) {
    Write-Host "  generating via cargo is skipped; run without -SkipAutomated once, or:"
    Write-Host "  cargo run -p trellis-core --release --example bench_suite -- --prepare"
    if (-not (Test-Path (Join-Path $BenchRoot "small\.git"))) {
        throw "No fixtures yet. Re-run without -SkipAutomated."
    }
} else {
    cargo run -p trellis-core --release --example bench_suite -- --prepare 2>&1 |
        Tee-Object -FilePath $LogFile -Append
    if ($LASTEXITCODE -ne 0) { throw "fixture prepare failed" }
}

Write-Host ""
Write-Host "Fixture paths (open these in Fork / GitKraken / …):" -ForegroundColor Yellow
foreach ($name in @("small", "medium", "large")) {
    $p = Join-Path $BenchRoot $name
    if (Test-Path $p) { Write-Host ("  {0,-8} {1}" -f $name, $p) }
}

if ($PullAnchors) {
    Write-Step 3 "Pull public real-world anchors"
    & (Join-Path $PSScriptRoot "Get-PublicAnchors.ps1") -Root $BenchRoot
    Get-ChildItem $BenchRoot -Directory -Filter "real-*" | ForEach-Object {
        Write-Host ("  {0}" -f $_.FullName)
    }
} else {
    Write-Step 3 "Public anchors skipped (pass -PullAnchors to clone hello/express/TypeScript)"
}

$playerList = $Players
if (-not $SkipAutomated) {
    Write-Step 4 "Automated Trellis + git workflows"
    $args = @("run", "-p", "trellis-core", "--release", "--example", "bench_suite", "--", "--run", "--markdown", "--players=$playerList")
    cargo @args 2>&1 | Tee-Object -FilePath $LogFile -Append
    if ($LASTEXITCODE -ne 0) { throw "bench_suite failed" }
} else {
    Write-Step 4 "Automated Trellis/git skipped"
}

if ($GuiCompetitors) {
    Write-Step 5 "GUI trial stopwatch (Fork / GitKraken / Desktop / Sublime Merge)"
    Write-Host "Install trial builds first if needed, then time the prompted actions."
    & (Join-Path $PSScriptRoot "Measure-GuiCompetitors.ps1") `
        -OutFile $ManualJson `
        -Players $GuiPlayers `
        -BenchRoot $BenchRoot `
        -Fixtures @("small", "medium", "large")

    if (Test-Path $ManualJson) {
        Write-Step 6 "Re-run compare with GUI numbers"
        $env:TRELLIS_BENCH_MANUAL = $ManualJson
        # Discover player keys from JSON
        $manual = Get-Content -Raw $ManualJson | ConvertFrom-Json
        $extra = @($manual.PSObject.Properties.Name)
        $allPlayers = (@("trellis", "git") + $extra) -join ","
        cargo run -p trellis-core --release --example bench_suite -- --run --markdown --players=$allPlayers 2>&1 |
            Tee-Object -FilePath $LogFile -Append
    }
} else {
    Write-Step 5 "GUI competitors skipped (pass -GuiCompetitors after installing trials)"
}

Write-Host ""
Write-Host "Done." -ForegroundColor Green
Write-Host "  fixtures: $BenchRoot"
Write-Host "  log:      $LogFile"
if (Test-Path $ManualJson) { Write-Host "  manual:   $ManualJson" }
Write-Host ""
Write-Host "Docs: docs\benchmarks-windows.md"
