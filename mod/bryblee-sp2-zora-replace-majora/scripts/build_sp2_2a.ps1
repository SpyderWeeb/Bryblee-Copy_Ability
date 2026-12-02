# Bryblee SP2.2A isolated developer build.
# Builds the CURRENT working tree (uncommitted changes included) into a NEW folder.
# Never writes to stable, SP0-CleanBaseline, the SP1 folders, or the old TestBuild folder.
# Does NOT stage, commit, or push anything.
#
# First run with -DryRun to see every check pass and the exact command, with no build:
#   powershell -ExecutionPolicy Bypass -File .\build_sp2_2a.ps1 -DryRun
# Then run it for real (about 6-15 minutes; the store caches most of the work):
#   powershell -ExecutionPolicy Bypass -File .\build_sp2_2a.ps1
#
# Keep this script OUTSIDE the Longshot repo, for example in D:\LongShot3.0\New_Ivan_Build\scripts

param(
    [string]$NB = 'D:\LongShot3.0\New_Ivan_Build',
    [string]$Nup = 'D:\LongShot3.0\The Legend of Zelda Ocarina of Time [0400486024DEC000][v131072].nup',
    [string]$Name = 'SP2.2A-Bryblee-Mask-Proof-Build',
    [string]$Branch = 'bryblee-sp2-placeholder-presentation',
    [string]$ExpectedHeaderHash = '76958D1558802EA1D8B56DA86E87243480F6723EDD85971B286890AAB3FDC225',
    [int]$MinFreeGB = 25,
    [string]$BuilderPath = '',
    [string]$ToolsRoot = '',
    [switch]$Reuse,
    [switch]$DryRun
)

$ErrorActionPreference = 'Stop'

function Stop-Safe([string]$Message) {
    Write-Host ''
    Write-Host ('SAFETY STOP: ' + $Message) -ForegroundColor Red
    throw $Message
}

$Repo    = Join-Path $NB 'Longshot'
$Builder = Join-Path $Repo 'build-windows\longshot-builder.exe'
if ($BuilderPath) { $Builder = $BuilderPath }
$Header  = Join-Path $Repo 'game\oot_cheat_items.h'
$Out     = Join-Path $NB ('build\' + $Name)
$Work    = Join-Path $NB ('work\' + $Name)
$Reports = Join-Path $NB 'reports'
$Stamp   = Get-Date -Format 'yyyyMMdd-HHmmss'
$StdOut  = Join-Path $Reports ('sp2-2a-build-' + $Stamp + '-stdout.log')
$StdErr  = Join-Path $Reports ('sp2-2a-build-' + $Stamp + '-stderr.log')
$BLog    = Join-Path $Reports ('sp2-2a-build-' + $Stamp + '-builder.log')
$Result  = Join-Path $Reports ('sp2-2a-build-' + $Stamp + '-result.txt')

Write-Host ''
Write-Host 'SP2.2A build: pre-flight checks' -ForegroundColor Cyan

# 1. Files that must exist
foreach ($p in @($Repo, $Builder, $Header, $Nup, $Reports)) {
    if (-not (Test-Path -LiteralPath $p)) { Stop-Safe ('Missing: ' + $p) }
}

# 2. Output and work folders must be new (never overwrite anything)
if ((Test-Path -LiteralPath $Out) -and -not $Reuse) { Stop-Safe ('Output folder already exists, refusing to reuse: ' + $Out) }
if ((Test-Path -LiteralPath $Work) -and -not $Reuse) { Stop-Safe ('Work folder already exists, refusing to reuse: ' + $Work) }

# 3. Names must not collide with protected locations
foreach ($bad in @('SP0-CleanBaseline', 'stable', 'SP1-Bryblee-State-Shell-Test', 'SP2.2A-Bryblee-Mask-Proof-TestBuild')) {
    if ($Name -eq $bad) { Stop-Safe ('Name collides with a protected folder: ' + $bad) }
}

# 4. Repository state
Set-Location -LiteralPath $Repo
$curBranch = (git branch --show-current).Trim()
if ($curBranch -ne $Branch) { Stop-Safe ('Wrong branch: ' + $curBranch) }

$expectedStatus = @(
    ' M game/oot_cheat_items.h',
    ' M game/oot_tools.c',
    '?? game/bryblee_presentation.c',
    '?? game/bryblee_presentation.h',
    '?? tests/test_bryblee_presentation.py'
)
$statusBefore = @(git status --short)
$diff = @(Compare-Object -ReferenceObject $expectedStatus -DifferenceObject $statusBefore)
if ($diff.Count -ne 0) {
    Write-Host 'Repository status is not the expected SP2.2A change set:' -ForegroundColor Red
    $statusBefore
    Stop-Safe 'Repository status mismatch.'
}
$staged = @(git diff --cached --name-only)
if ($staged.Count -ne 0) { Stop-Safe 'Something is staged. Nothing should be staged yet.' }

$hash = (Get-FileHash -LiteralPath $Header -Algorithm SHA256).Hash
if ($hash -ne $ExpectedHeaderHash) { Stop-Safe ('oot_cheat_items.h hash differs from the validated one: ' + $hash) }
$headerTime = (Get-Item -LiteralPath $Header).LastWriteTime

# 5. Disk space
$drive = (Split-Path -Qualifier $NB)
$di = New-Object System.IO.DriveInfo($drive)
$freeGB = [math]::Round($di.AvailableFreeSpace / 1GB, 1)
if ($freeGB -lt $MinFreeGB) { Stop-Safe ('Only ' + $freeGB + ' GB free on ' + $drive + '; need ' + $MinFreeGB) }

# 6. Pinned toolchain (the system Rust fails at link time)
if (-not (Get-Command mise -ErrorAction SilentlyContinue)) { Stop-Safe 'mise is not on PATH.' }
(& mise activate pwsh) | Out-String | Invoke-Expression
$rv = (& rustc --version) | Out-String
$cv = (& cargo --version) | Out-String
Write-Host ('  ' + $rv.Trim())
Write-Host ('  ' + $cv.Trim())
if ($rv -notmatch 'rustc 1\.99\.1') { Stop-Safe 'rustc is not the pinned 1.99.1.' }
if ($cv -notmatch 'cargo 1\.99\.1') { Stop-Safe 'cargo is not the pinned 1.99.1.' }

# 7. Protected baseline fingerprint (count + bytes) before the build
$baseDir = Join-Path $NB 'build\SP0-CleanBaseline'
function Get-Fingerprint([string]$dir) {
    if (-not (Test-Path -LiteralPath $dir)) { return 'absent' }
    $m = Get-ChildItem -LiteralPath $dir -Recurse -File -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum
    return ('{0} files, {1} bytes' -f $m.Count, $m.Sum)
}
$baseBefore = Get-Fingerprint $baseDir

$argString = 'dev build --game "{0}" --out "{1}" --work "{2}" --no-prepare-shaders --log "{3}"' -f $Nup, $Out, $Work, $BLog
if ($ToolsRoot) {
    if (-not (Test-Path -LiteralPath $ToolsRoot)) { Stop-Safe ('ToolsRoot not found: ' + $ToolsRoot) }
    $argString += (' --root "{0}"' -f $ToolsRoot)
}

Write-Host ''
Write-Host 'Pre-flight: PASS' -ForegroundColor Green
Write-Host ('  branch:        ' + $curBranch)
Write-Host ('  header hash:   ' + $hash)
Write-Host ('  header edited: ' + $headerTime)
Write-Host ('  free space:    ' + $freeGB + ' GB on ' + $drive)
Write-Host ('  output (new):  ' + $Out)
Write-Host ('  work (new):    ' + $Work)
Write-Host ('  command:       ' + $Builder + ' ' + $argString)

if ($DryRun) {
    Write-Host ''
    Write-Host 'Dry run only: nothing was built.' -ForegroundColor Yellow
    return
}

Write-Host ''
Write-Host 'Building. This can take several minutes with no output here.' -ForegroundColor Cyan
Write-Host ('To watch progress in another terminal:  Get-Content "' + $StdOut + '" -Wait -Tail 5')
$sw = [System.Diagnostics.Stopwatch]::StartNew()
# Called directly from the repo folder (not Start-Process), so the builder sees a plain working directory.
$argList = @('dev', 'build', '--game', $Nup, '--out', $Out, '--work', $Work, '--no-prepare-shaders', '--log', $BLog)
if ($ToolsRoot) { $argList += @('--root', $ToolsRoot) }
Set-Location -LiteralPath $Repo
$ErrorActionPreference = 'Continue'
& $Builder @argList 2>&1 | Out-File -FilePath $StdOut -Encoding utf8
$exit = $LASTEXITCODE
$ErrorActionPreference = 'Stop'
$sw.Stop()

$lines = New-Object System.Collections.ArrayList
[void]$lines.Add('Bryblee SP2.2A developer build result')
[void]$lines.Add('Finished: ' + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'))
[void]$lines.Add('Exit code: ' + $exit)
[void]$lines.Add('Elapsed: ' + $sw.Elapsed.ToString())
[void]$lines.Add('Output: ' + $Out)
[void]$lines.Add('Work: ' + $Work)
[void]$lines.Add('Header edited: ' + $headerTime)

if ($exit -ne 0) {
    Write-Host ('Build FAILED, exit code ' + $exit) -ForegroundColor Red
    Write-Host '--- output tail ---'
    Get-Content -LiteralPath $StdOut -Tail 40
    [void]$lines.Add('RESULT: FAILED')
    [System.IO.File]::WriteAllLines($Result, [string[]]$lines)
    Stop-Safe ('Builder exited with ' + $exit + '. Send the two tails above.')
}

# 8. Verify the outputs
$exe = Join-Path $Out 'longshot.exe'
$dll = Join-Path $Out 'longshot_vk.dll'
$problems = @()
foreach ($f in @($exe, $dll)) {
    if (-not (Test-Path -LiteralPath $f)) { $problems += ('missing: ' + $f); continue }
    $item = Get-Item -LiteralPath $f
    $mb = [math]::Round($item.Length / 1MB, 1)
    [void]$lines.Add(('{0}: {1} MB, {2}' -f $item.Name, $mb, $item.LastWriteTime))
    [void]$lines.Add('  SHA-256: ' + (Get-FileHash -LiteralPath $f -Algorithm SHA256).Hash)
    # (only the exe must be newer than the edit: the renderer DLL is relinked byte-identical when only game code changed, and then keeps its date)
    if ($f -eq $exe -and $item.LastWriteTime -le $headerTime) { $problems += ($item.Name + ' is older than the edit') }
}
if ((Test-Path -LiteralPath $exe) -and ((Get-Item -LiteralPath $exe).Length -lt 500MB)) { $problems += 'longshot.exe is smaller than 500 MB' }

# 9. Informational: is the new inventory text inside the exe?
$py = Get-Command python -ErrorAction SilentlyContinue
if ($py -and (Test-Path -LiteralPath $exe)) {
    $pyFile = Join-Path $Reports 'sp2-2a-string-check.py'
    $code = @'
import mmap, sys
needles = [b'Bryblee Mask (proof)', b'Armor_Child_Mask_Amiibo2']
with open(sys.argv[1], 'rb') as f:
    m = mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ)
    for n in needles:
        print(n.decode() + ': ' + ('found' if m.find(n) >= 0 else 'not found'))
'@
    [System.IO.File]::WriteAllText($pyFile, $code)
    $found = & python -I -B $pyFile $exe
    foreach ($l in $found) { [void]$lines.Add('string check ' + $l) }
}

# 10. Protected things unchanged
$baseAfter = Get-Fingerprint $baseDir
[void]$lines.Add('SP0 baseline before: ' + $baseBefore)
[void]$lines.Add('SP0 baseline after:  ' + $baseAfter)
if ($baseBefore -ne $baseAfter) { $problems += 'SP0 baseline fingerprint changed' }

$statusAfter = @(git status --short)
$diff2 = @(Compare-Object -ReferenceObject $expectedStatus -DifferenceObject $statusAfter)
if ($diff2.Count -ne 0) { $problems += 'git status changed during the build' }
[void]$lines.Add('git status after build:')
foreach ($s in $statusAfter) { [void]$lines.Add('  ' + $s) }

if ($problems.Count -gt 0) {
    [void]$lines.Add('RESULT: PROBLEMS')
    foreach ($p in $problems) { [void]$lines.Add('  - ' + $p) }
} else {
    [void]$lines.Add('RESULT: PASS')
}
[System.IO.File]::WriteAllLines($Result, [string[]]$lines)

Write-Host ''
$lines | ForEach-Object { Write-Host $_ }
Write-Host ''
Write-Host ('Result file: ' + $Result)
if ($problems.Count -gt 0) { Write-Host 'Build finished with problems; see above.' -ForegroundColor Red }
else { Write-Host 'Build verified. Nothing staged, committed, or pushed.' -ForegroundColor Green }
