#Requires -Version 7.2
[CmdletBinding()]
param([Parameter(Mandatory)][string]$Factorio,[switch]$Base)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$game=(Resolve-Path -LiteralPath $Factorio).Path
if([IO.Path]::GetFileName($game) -ine 'factorio.exe'){throw 'Expected a local Factorio executable.'}
$profile=if($Base){'base'}else{'space-age'}
$dir=Join-Path $root "agent\temp\audit-$profile"
$mods=Join-Path $dir 'mods'
$scenario=Join-Path $dir 'scenarios\pad-audit'
foreach($path in @($mods,$scenario)){
  if(!(Test-Path -LiteralPath $path)){New-Item -Path $path -ItemType Directory | Out-Null}
}
Copy-Item -LiteralPath (& (Join-Path $root 'tools\mod.ps1')) -Destination $mods -Force
Copy-Item -LiteralPath (Join-Path $root 'tests\fixture\audit.lua') -Destination (Join-Path $scenario 'control.lua') -Force
$ini=Join-Path $dir 'config.ini'
$lines=@('[path]','read-data=__PATH__system-read-data__',('write-data='+$dir.Replace('\','/')),'[general]','locale=zh-CN','[other]','autosave-interval=0','enable-steam-networking=false')
[IO.File]::WriteAllLines($ini,$lines,[Text.UTF8Encoding]::new($false))
$modList=foreach($name in @('base','elevated-rails','quality','recycler','space-age','factory-pad')){
  @{name=$name;enabled=(!$Base -or $name -in 'base','factory-pad')}
}
[IO.File]::WriteAllText((Join-Path $mods 'mod-list.json'),(@{mods=$modList}|ConvertTo-Json -Depth 5),[Text.UTF8Encoding]::new($false))
$params=@('--config',('"'+$ini+'"'),'--mod-directory',('"'+$mods+'"'),'--disable-audio','--test-scenario','pad-audit','--test-ticks','180')
$proc=Start-Process -FilePath $game -ArgumentList $params -WindowStyle Hidden -PassThru
if(!$proc.WaitForExit(55000)){throw 'Audit is still running. Check factorio-current.log.'}
$log=Get-Content -LiteralPath (Join-Path $dir 'factorio-current.log')
$log | Where-Object {$_ -match 'PAD AUDIT|Error |control.lua:'}
if($proc.ExitCode -ne 0 -or !($log -match 'PAD AUDIT [0-9]+ panels, 0 errors')){throw "Device audit failed ($profile)"}
Write-Host "Full report in $dir\script-output\audit.json"
