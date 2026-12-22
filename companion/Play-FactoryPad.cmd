@echo off
powershell.exe -NoProfile -File "%~dp0Start-FactoryPad.ps1" -Launch
if errorlevel 1 pause
