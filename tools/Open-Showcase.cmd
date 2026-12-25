@echo off
setlocal
title FactoryPad - Showcase
set "GAME=%ProgramFiles(x86)%\Steam\steamapps\common\Factorio\bin\x64\factorio.exe"
if /I "%~1"=="--check" goto check
if not "%~1"=="" set "GAME=%~f1"
if not exist "%GAME%" (
  echo Drag factorio.exe onto Open-Showcase.cmd to use another game location.
  pause
  exit /b 1
)
"%ProgramFiles%\PowerShell\7\pwsh.exe" -NoProfile -File "%~dp0test-engine.ps1" -Factorio "%GAME%" -Interactive -Showcase
if errorlevel 1 pause
exit /b %errorlevel%
:check
"%ProgramFiles%\PowerShell\7\pwsh.exe" -NoProfile -File "%~dp0test-engine.ps1" -Factorio "%GAME%" -Interactive -Showcase -CheckShowcase
exit /b %errorlevel%
