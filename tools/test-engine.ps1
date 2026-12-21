#Requires -Version 7.2
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Factorio,
    [ValidateSet('base','space-age')][string]$Profile='base',
    [switch]$Interactive,
    [switch]$Bridge
)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$game=(Resolve-Path -LiteralPath $Factorio).Path
if([IO.Path]::GetFileName($game) -ine 'factorio.exe'){throw 'Expected a local Factorio executable.'}
Get-Command node -ErrorAction Stop | Out-Null
if ($Bridge -and $Interactive) {throw 'Choose one test mode at a time.'}
if ($Bridge) {
    . (Join-Path $PSScriptRoot 'environment.ps1')
    Get-Command dotnet -ErrorAction Stop | Out-Null
    if (!(Test-Path -LiteralPath (Join-Path $root 'tests\host\bin\Release\net10.0-windows\FactoryPad.Checks.dll'))) {
        throw 'Build and run tools\test-host.ps1 before -Bridge'
    }
}
if($Interactive -and (Get-Process -Name factorio -ErrorAction SilentlyContinue)){
    throw 'Save and close Factorio before starting the interactive test.'
}
$archive=& (Join-Path $PSScriptRoot 'mod.ps1')
$runType=if($Interactive){'visible'}elseif($Bridge){'bridge'}else{'test'}
$data=Join-Path $root "agent\temp\$runType-$Profile"
$scenario=Join-Path $data 'scenarios\pad-test'
$mods=Join-Path $data 'mods'
foreach($dir in @($scenario,$mods)){
    if(-not(Test-Path -LiteralPath $dir)){New-Item -Path $dir -ItemType Directory | Out-Null}
}
Copy-Item -LiteralPath $archive -Destination $mods -Force
Copy-Item -LiteralPath (Join-Path $root 'tests\fixture\control.lua') -Destination $scenario -Force
$config=Join-Path $data 'config.ini'
$ini=@('[path]','read-data=__PATH__system-read-data__',('write-data='+$data.Replace('\','/')),
       '[general]','locale=zh-CN','[other]','autosave-interval=0','enable-steam-networking=false',
       '[graphics]','full-screen=false','show-game-simulations-in-background=false')
[IO.File]::WriteAllLines($config,$ini,[Text.UTF8Encoding]::new($false))
$enabled=$Profile -eq 'space-age'
$modList=foreach($name in @('base','elevated-rails','quality','recycler','space-age','factory-pad')){
    @{name=$name;enabled=($enabled -or $name -in 'base','factory-pad')}
}
[IO.File]::WriteAllText((Join-Path $mods 'mod-list.json'),(@{mods=$modList}|ConvertTo-Json -Depth 5),[Text.UTF8Encoding]::new($false))
$env:FP_ENGINE=$data
$env:FP_GAME=$game
if($Interactive){
    $arguments=@('--config',('"'+$config+'"'),'--mod-directory',('"'+$mods+'"'),
        '--enable-lua-udp','34871','--disable-audio','--window-size','1440x900','--load-scenario','pad-test')
    Start-Process -FilePath $game -WorkingDirectory (Split-Path -Parent $game) -ArgumentList $arguments -WindowStyle Normal
    Write-Host 'Allow Steam to launch this test scenario. Wait until the row of five steel chests is visible.'
    Write-Host "FP_FIXTURE = $data\script-output\fixture.json"
} elseif ($Bridge) {
    Push-Location $root
    try {
        $env:FP_FIXTURE=Join-Path $data 'script-output\fixture.json'
        node (Join-Path $root 'tests\bridge.mjs')
        if($LASTEXITCODE -ne 0){throw "Bridge test failed ($Profile)"}
    } finally {Pop-Location}
} else {
    node (Join-Path $root 'tests\engine.mjs')
    if($LASTEXITCODE -ne 0){throw "Engine test failed ($Profile)"}
}
