# Makes "Install Bryblee.exe" from the package folder, on Windows. Double-click "Make Installer.bat" to run it.
# Needs Python 3.10 or later and the internet (once, for four Python packages, kept in a folder of their own beside this
# script). Everything it says is also written to make_installer.log.
param([switch]$NoPause)
$ErrorActionPreference = "Continue"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$pkg  = Join-Path $here "package"
$venv = Join-Path $here "exe-tools"
$py   = Join-Path $venv "Scripts\python.exe"
$exe  = Join-Path $here "release\Install Bryblee.exe"
$log  = Join-Path $here "make_installer.log"
$ok   = $false

function Say([string]$text) {
    Write-Host $text
    Add-Content -LiteralPath $log -Value $text -Encoding UTF8
}
function Run([string]$what, [string]$program, [string[]]$list) {
    Say "-- $what"
    $global:LASTEXITCODE = 1
    & $program @list 2>&1 | ForEach-Object { Say "$_" }
    if ($LASTEXITCODE -ne 0) { throw "$what did not work (exit code $LASTEXITCODE)." }
}

try {
    Set-Content -LiteralPath $log -Value "Started $(Get-Date), PowerShell $($PSVersionTable.PSVersion), $($Host.Name)" -Encoding UTF8
    if (-not (Test-Path -LiteralPath $py)) { Run "Setting up Python" "python" @("-m", "venv", $venv) }
    Run "Checking Python" $py @("-c", "import sys, tkinter; print(sys.version)")
    Run "Getting the packages" $py @("-m", "pip", "install", "--quiet", "--disable-pip-version-check", "zstandard==0.25.0", "pyinstaller", "numpy", "pillow")
    if (Test-Path -LiteralPath $exe) {
        try { Remove-Item -LiteralPath $exe -Force -ErrorAction Stop }
        catch { throw "The old Install Bryblee.exe is still open. Close it and run this again." }
    }
    Run "Making the .exe (about a minute)" $py @(
        "-m", "PyInstaller", "--noconfirm", "--clean", "--onefile", "--windowed",
        "--name", "Install Bryblee", "--icon", "$pkg\art\bryblee.ico",
        "--paths", "$pkg\builder", "--paths", "$pkg",
        "--hidden-import", "zstandard", "--hidden-import", "window", "--hidden-import", "install", "--hidden-import", "longshot", "--hidden-import", "icons",
        "--add-data", "$pkg\builder;builder", "--add-data", "$pkg\recipe;recipe",
        "--add-data", "$pkg\mod;mod", "--add-data", "$pkg\longshot-source;longshot-source", "--add-data", "$pkg\art;art",
        "--distpath", "$here\release", "--workpath", "$here\exe-work", "--specpath", "$here\exe-work",
        "$pkg\install.py")
    Copy-Item -LiteralPath "$pkg\README.txt" -Destination "$here\release\README.txt" -Force
    Say "-- Testing the .exe (its window shows for a moment)"
    $t = Start-Process -FilePath $exe -ArgumentList "--selftest" -Wait -PassThru
    if ($t.ExitCode -ne 0) {
        $why = Join-Path $env:TEMP "bryblee-install.log"
        if (Test-Path -LiteralPath $why) { Get-Content -LiteralPath $why -Tail 30 | ForEach-Object { Say "$_" } }
        throw "The .exe was made but did not pass its own test (exit code $($t.ExitCode))."
    }
    Say "-- Making the zip to upload"
    $ver = [regex]::Match([IO.File]::ReadAllText("$pkg\mod\mod.toml"), '(?m)^version = "([0-9.]+)"').Groups[1].Value
    if (-not $ver) { throw "The mod's version was not found in package\mod\mod.toml." }
    $zip = Join-Path $here "release\Bryblee-v$ver.zip"
    for ($try = 1; ; $try++) {   # (Windows may hold the new .exe a moment after its test: its virus check)
        try { Compress-Archive -LiteralPath $exe, "$here\release\README.txt" -DestinationPath $zip -Force -ErrorAction Stop; break }
        catch { if ($try -ge 12) { throw }; Start-Sleep -Seconds 5 }
    }
    $sum = (Get-FileHash -LiteralPath $zip -Algorithm SHA256 -ErrorAction Stop).Hash
    $ok = $true
    Say ""
    Say "Done, and its test passed. Bryblee v$ver, the installer:"
    Say "  $exe"
    Say "The zip to upload (the installer and its README):"
    Say "  $zip"
    Say "  SHA-256 $sum"
}
catch {
    Say ""
    Say "NOT DONE: $($_.Exception.Message)"
    Say "All of the above is also in $log"
}
if (-not $NoPause) { Read-Host "Press Enter to close" | Out-Null }
if ($ok) { exit 0 } else { exit 1 }
