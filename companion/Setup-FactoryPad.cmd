@echo off
setlocal
title FactoryPad
if not exist "%~dp0Start-FactoryPad.ps1" (
  echo Extract the entire FactoryPad-Windows ZIP before running Setup.
  pause
  exit /b 1
)
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -File "%~dp0Start-FactoryPad.ps1" -Install
if errorlevel 1 pause
