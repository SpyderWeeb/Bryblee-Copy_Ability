@echo off
title Make the Bryblee installer
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0make_installer.ps1" -NoPause
echo.
pause
