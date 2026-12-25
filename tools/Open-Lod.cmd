@echo off
setlocal
title FactoryPad - Map LOD
set "GAME=%ProgramFiles(x86)%\Steam\steamapps\common\Factorio\bin\x64\factorio.exe"
if not "%~1"=="" set "GAME=%~f1"
if not exist "%GAME%" (
  echo Drag factorio.exe onto Open-Lod.cmd to use another game location.
  pause
  exit /b 1
)
"%ProgramFiles%\PowerShell\7\pwsh.exe" -NoProfile -File "%~dp0test-engine.ps1" -Factorio "%GAME%" -Interactive -Lod -Profile space-age -GamePort 34885
if errorlevel 1 pause
exit /b %errorlevel%
