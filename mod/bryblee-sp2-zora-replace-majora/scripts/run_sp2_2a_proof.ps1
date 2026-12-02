# Bryblee SP2.2A proof launcher.
# Starts the NEW build's longshot.exe with --romfs pointing at the old test folder's complete romfs tree
# (stock files + the 19 proof files). Read-only for both: nothing is copied, changed, or deleted.
#
# Why --romfs: the game opens the .nup index only when no romfs folder is in use. A romfs folder with only
# the 20 overlay files would hide every other game file, so a complete tree is needed.
#
# Check only (no launch):  powershell -ExecutionPolicy Bypass -File .\run_sp2_2a_proof.ps1 -CheckOnly
# Launch:                  powershell -ExecutionPolicy Bypass -File .\run_sp2_2a_proof.ps1

param(
    [string]$NB = 'D:\LongShot3.0\New_Ivan_Build',
    [string]$Name = 'SP2.2A-Bryblee-Mask-Proof-Build',
    [switch]$CheckOnly
)

$ErrorActionPreference = 'Stop'

function Stop-Safe([string]$Message) {
    Write-Host ''
    Write-Host ('SAFETY STOP: ' + $Message) -ForegroundColor Red
    throw $Message
}

$Build   = Join-Path $NB ('build\' + $Name)
$Exe     = Join-Path $Build 'longshot.exe'
$Romfs   = Join-Path $NB 'work\SP2.2A-Bryblee-Mask-Proof-TestBuild\romfs'
$Overlay = Join-Path $NB 'work\SP2.2A-Bryblee-Mask-Proof\romfs'

Write-Host ''
Write-Host 'SP2.2A proof launcher: checks' -ForegroundColor Cyan

# 1. The new exe
if (-not (Test-Path -LiteralPath $Exe)) { Stop-Safe ('Missing: ' + $Exe) }
$exeItem = Get-Item -LiteralPath $Exe
if ($exeItem.Length -lt 500MB) { Stop-Safe 'longshot.exe is smaller than 500 MB; this is not the new build.' }
Write-Host ('  exe:     {0} ({1} MB, {2})' -f $Exe, [math]::Round($exeItem.Length / 1MB, 1), $exeItem.LastWriteTime)

# 2. The complete romfs tree
if (-not (Test-Path -LiteralPath $Romfs)) { Stop-Safe ('Missing romfs tree: ' + $Romfs) }
$count = 0
foreach ($f in [System.IO.Directory]::EnumerateFiles($Romfs, '*', [System.IO.SearchOption]::AllDirectories)) { $count++ }
Write-Host ('  romfs:   {0} ({1} files)' -f $Romfs, $count)
if ($count -lt 100000) { Stop-Safe ('The romfs tree has only ' + $count + ' files; it should be a complete tree (about 188,000).') }

# 3. The 19 overlay files match the source overlay
if (-not (Test-Path -LiteralPath $Overlay)) { Stop-Safe ('Missing overlay source: ' + $Overlay) }
$src = @(Get-ChildItem -LiteralPath $Overlay -Recurse -File)
if ($src.Count -lt 24) { Stop-Safe ('Overlay source has only ' + $src.Count + ' files, expected at least 24.') }
$bad = @()
foreach ($s in $src) {
    $rel = $s.FullName.Substring($Overlay.Length).TrimStart('\')
    $dst = Join-Path $Romfs $rel
    if (-not (Test-Path -LiteralPath $dst)) { $bad += ('missing in romfs: ' + $rel); continue }
    $h1 = (Get-FileHash -LiteralPath $s.FullName -Algorithm SHA256).Hash
    $h2 = (Get-FileHash -LiteralPath $dst -Algorithm SHA256).Hash
    if ($h1 -ne $h2) { $bad += ('different from source: ' + $rel) }
}
if ($bad.Count -gt 0) {
    $bad | ForEach-Object { Write-Host ('  ' + $_) -ForegroundColor Red }
    Stop-Safe 'The romfs tree does not hold the exact overlay files.'
}
Write-Host ('  overlay: all ' + $src.Count + ' proof files present and identical to the source') -ForegroundColor Green

Write-Host ''
Write-Host 'Checks: PASS' -ForegroundColor Green
if ($CheckOnly) { Write-Host 'Check only: nothing launched.' -ForegroundColor Yellow; return }

Write-Host ''
Write-Host 'Launching. The first start prepares shaders (no preparation was done at build time), so it can take a long time.' -ForegroundColor Cyan
Start-Process -FilePath $Exe -WorkingDirectory $Build -ArgumentList ('--romfs "{0}"' -f $Romfs)
Write-Host 'Started.'
