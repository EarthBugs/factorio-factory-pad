#Requires -Version 7.2
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Factorio,
    [ValidateSet('base','space-age')][string]$Profile='base',
    [switch]$Interactive,
    [switch]$Bridge,
    [switch]$Pocket,
    [switch]$PairingTest,
    [ValidateRange(1024,65535)][int]$GamePort=34871
)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$game=(Resolve-Path -LiteralPath $Factorio).Path
if([IO.Path]::GetFileName($game) -ine 'factorio.exe'){throw 'Expected a local Factorio executable.'}
if ($PairingTest -and !$Pocket) {throw '-PairingTest is limited to -Pocket scenarios'}
Get-Command node -ErrorAction Stop | Out-Null
if ([int]$Bridge.IsPresent+[int]$Interactive.IsPresent+[int]$Pocket.IsPresent -gt 1) {throw 'Choose one test mode at a time.'}
if ($Pocket) {
    Get-Command Get-NetUDPEndpoint -ErrorAction Stop | Out-Null
    if(Get-NetUDPEndpoint -LocalPort $GamePort -ErrorAction SilentlyContinue) {
        throw "UDP $GamePort is in use. The data-only test must have a private test port."
    }
}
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
$runType=if($Interactive){'visible'}elseif($Bridge){'bridge'}elseif($Pocket){'pocket'}else{'test'}
$data=Join-Path $root "agent\temp\$runType-$Profile"
if ($Pocket -and $GamePort -ne 34871) { $data+="-$GamePort" }
$scenario=Join-Path $data 'scenarios\pad-test'
$mods=Join-Path $data 'mods'
foreach($dir in @($scenario,$mods)){
    if(-not(Test-Path -LiteralPath $dir)){New-Item -Path $dir -ItemType Directory | Out-Null}
}
Copy-Item -LiteralPath $archive -Destination $mods -Force
if ($PairingTest) {
    # A scenario cannot change another mod's settings. Add this test driver
    # only to the copy inside the disposable scenario, never to dist.
    $copy=Join-Path $mods (Split-Path -Leaf $archive)
    $zip=[IO.Compression.ZipFile]::Open($copy,'Update')
    try {
        $entry=$zip.GetEntry(([IO.Path]::GetFileNameWithoutExtension($copy)+'/control.lua'))
        $stream=$entry.Open()
        try {
            $stream.Position=$stream.Length
            $driver=[IO.File]::ReadAllText((Join-Path $root 'tests\fixture\pairing.lua'))
            $bytes=[Text.Encoding]::UTF8.GetBytes([char]10+$driver)
            $stream.Write($bytes,0,$bytes.Length)
        } finally { $stream.Dispose() }
    } finally { $zip.Dispose() }
}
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
if ($Pocket) {
    $testMod='pad-test-groups_0.1.0'
    $folder=Join-Path $mods $testMod
    if(!(Test-Path -LiteralPath $folder)) { New-Item -ItemType Directory -Path $folder | Out-Null }
    foreach($file in 'info.json','data.lua') {
        Copy-Item -LiteralPath (Join-Path $root "tests\fixture\$testMod\$file") -Destination $folder -Force
    }
    $modList+=@{name='pad-test-groups';enabled=$true}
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
} elseif ($Pocket) {
    Push-Location $root
    try {
        $env:FP_GAME_PORT=[string]$GamePort
        $env:FP_FIXTURE=Join-Path $data 'script-output\fixture.json'
        node (Join-Path $root 'tests\pocket.mjs')
        if($LASTEXITCODE -ne 0){throw "Pocket test failed ($Profile)"}
    } finally {Pop-Location}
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
