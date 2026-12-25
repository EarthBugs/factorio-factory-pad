#Requires -Version 7.2
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Factorio,
    [ValidateSet('base','space-age')][string]$Profile='base',
    [switch]$Interactive,
    [switch]$Bridge,
    [switch]$Pocket,
    [switch]$PairingTest,
    [switch]$NextWebTest,
    [switch]$Showcase,
    [switch]$Lod,
    [switch]$InstalledProfile,
    [string]$BaselineMod,
    [switch]$CheckShowcase,
    [string]$BobModDirectory,
    [ValidateRange(1024,65535)][int]$GamePort=34871
)
$ErrorActionPreference='Stop'
if ($Lod) {$Showcase=$true}
if ($InstalledProfile -and !($Pocket -and $Lod -and $Profile -eq 'space-age')) {throw 'Use -InstalledProfile with -Pocket -Lod -Profile space-age.'}
if ($Lod -and $GamePort -eq 34871) {$GamePort=34885}
if ($Lod -and $CheckShowcase) {throw '-CheckShowcase belongs to the separate showcase scenario.'}
if ($BaselineMod -and !($Pocket -and ($Lod -or ($PairingTest -and !$NextWebTest)))) {throw 'Use a baseline only in a disposable LOD or pairing test.'}
$root=Split-Path -Parent $PSScriptRoot
$game=(Resolve-Path -LiteralPath $Factorio).Path
if([IO.Path]::GetFileName($game) -ine 'factorio.exe'){throw 'Expected a local Factorio executable.'}
if ($PairingTest -and !$Pocket) {throw '-PairingTest is limited to -Pocket scenarios'}
if ($NextWebTest -and (!$PairingTest -or $Lod -or $GamePort -ne 34875)) {throw 'Use -NextWebTest with -PairingTest -Pocket -GamePort 34875'}
if ($CheckShowcase -and !($Interactive -and $Showcase)) {throw '-CheckShowcase needs -Interactive -Showcase.'}
if (!$Interactive) {Get-Command node -ErrorAction Stop | Out-Null}
if ([int]$Bridge.IsPresent+[int]$Interactive.IsPresent+[int]$Pocket.IsPresent -gt 1) {throw 'Choose one test mode at a time.'}
if ($Pocket -or ($Interactive -and $Lod)) {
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
    if ($Showcase) {throw '请先保存并退出正在运行的异星工厂，再打开验收场景。'}
    throw 'Save and close Factorio before starting the interactive test.'
}
if ($BaselineMod) {
    $archive=(Get-Item -LiteralPath $BaselineMod).FullName
} elseif ($Interactive -and $Showcase -and !$Lod) {
    # Review the locally installed build without touching dist or the user's mod list.
    $info=Get-Content -Raw -LiteralPath (Join-Path $root 'mod\info.json') | ConvertFrom-Json
    $archive=Join-Path $env:APPDATA "Factorio\mods\$($info.name)_$($info.version).zip"
    if (!(Test-Path -LiteralPath $archive -PathType Leaf)) {throw "请先安装掌上工厂 $($info.version) 模组。"}
} else {
    $archive=& (Join-Path $PSScriptRoot 'mod.ps1')
}
$runType=if($Interactive){'visible'}elseif($Bridge){'bridge'}elseif($Pocket){'pocket'}else{'test'}
$data=Join-Path $root "agent\temp\$runType-$Profile"
if ($BobModDirectory) { $data+='-bob' }
if ($Pocket -and $GamePort -ne 34871) { $data+="-$GamePort" }
if ($NextWebTest) {$data+='-next-web'}
if ($PairingTest -and $BaselineMod) {$data+='-legacy-web'}
if ($Showcase) {
    if (!$Pocket -and !$Interactive) {throw 'Choose -Pocket or -Interactive for the showcase.'}
    $data+='-showcase'
    if ($Lod) { $data+='-lod' }
    if ($InstalledProfile) { $data+='-installed' }
}
$scenario=Join-Path $data 'scenarios\pad-test'
$mods=Join-Path $data 'mods'
foreach($dir in @($scenario,$mods)){
    if(-not(Test-Path -LiteralPath $dir)){New-Item -Path $dir -ItemType Directory | Out-Null}
}
if ($NextWebTest) {$archive=& (Join-Path $root 'tests\next-web.ps1') $archive $mods}
else {Copy-Item -LiteralPath $archive -Destination $mods -Force}
if ($PairingTest -or $Lod) {
    # A scenario cannot change another mod's settings. Add this test driver
    # only to the copy inside the disposable scenario, never to dist.
    $copy=Join-Path $mods (Split-Path -Leaf $archive)
    $zip=[IO.Compression.ZipFile]::Open($copy,'Update')
    try {
        $stage=if ($Lod) {'data-final-fixes.lua'} else {'control.lua'}
        $entry=$zip.GetEntry(([IO.Path]::GetFileNameWithoutExtension($copy)+'/'+$stage))
        $stream=$entry.Open()
        try {
            $stream.Position=$stream.Length
            $driver=if ($Lod) {'data.raw.inserter.inserter.allow_custom_vectors=true'} else {
                [IO.File]::ReadAllText((Join-Path $root 'tests\fixture\pairing.lua'))
            }
            $bytes=[Text.Encoding]::UTF8.GetBytes([char]10+$driver)
            $stream.Write($bytes,0,$bytes.Length)
        } finally { $stream.Dispose() }
    } finally { $zip.Dispose() }
}
$fixture=if ($Lod) {'tests\lod\control.lua'} elseif ($Showcase) {'tests\showcase\control.lua'} else {'tests\fixture\control.lua'}
Copy-Item -LiteralPath (Join-Path $root $fixture) -Destination $scenario -Force
$config=Join-Path $data 'config.ini'
$ini=@('[path]','read-data=__PATH__system-read-data__',('write-data='+$data.Replace('\','/')),
       '[general]','locale=zh-CN','[other]','autosave-interval=0','enable-steam-networking=false',
       '[graphics]','full-screen=false','show-game-simulations-in-background=false')
[IO.File]::WriteAllLines($config,$ini,[Text.UTF8Encoding]::new($false))
$enabled=$Profile -eq 'space-age'
$modList=foreach($name in @('base','elevated-rails','quality','recycler','space-age','factory-pad')){
    @{name=$name;enabled=($enabled -or $name -in 'base','factory-pad')}
}
if ($Showcase) {
    $include=@('superheat-gas-boiler','drone-charging-port','Wind-Turbines-relaunched')
    if ($InstalledProfile) {
        $localMods=Join-Path $env:APPDATA 'Factorio\mods'
        $enabledMods=(Get-Content -LiteralPath (Join-Path $localMods 'mod-list.json') -Raw | ConvertFrom-Json).mods
        $include=$enabledMods | Where-Object { $_.enabled -and $_.name -notin $modList.name } | ForEach-Object { $_.name }
        $settings=Join-Path $localMods 'mod-settings.dat'
        if (Test-Path -LiteralPath $settings) {Copy-Item -LiteralPath $settings -Destination $mods -Force}
    }
    foreach($id in $include) {
        if ($id -notmatch '^[\w .-]+$') {throw 'Unsupported mod name'}
        $zip=Get-ChildItem -LiteralPath (Join-Path $env:APPDATA 'Factorio\mods') -File -Filter "${id}_*.zip" |
            Where-Object BaseName -Match "^${id}_\d+\.\d+\.\d+$" |
            Sort-Object { [version]($_.BaseName.Split('_')[-1]) } -Descending | Select-Object -First 1
        if (!$zip) {throw "Showcase needs $id in your local mods folder."}
        Copy-Item -LiteralPath $zip.FullName -Destination $mods -Force
        $modList+=@{name=$id;enabled=$true}
    }
}
if ($BobModDirectory) {
    foreach ($name in 'boblibrary','bobinserters') {
        $source=Get-ChildItem -LiteralPath $BobModDirectory -File -Filter "${name}_*.zip" |
            Where-Object BaseName -Match "^${name}_\d+\.\d+\.\d+$" |
            Sort-Object { [version]($_.BaseName.Split('_')[-1]) } -Descending |
            Select-Object -First 1
        if (!$source) { throw "Missing $name ZIP in the requested Bob mod directory" }
        Copy-Item -LiteralPath $source.FullName -Destination $mods -Force
        $modList+=@{name=$name;enabled=$true;version=$source.BaseName.Split('_')[-1]}
    }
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
if ($InstalledProfile) {
    $dump=Start-Process -FilePath $game -WorkingDirectory (Split-Path -Parent $game) -ArgumentList @('--config',('"'+$config+'"'),'--mod-directory',('"'+$mods+'"'),'--dump-data','--disable-audio') -WindowStyle Hidden -PassThru
    if (!$dump.WaitForExit(85000) -or $dump.ExitCode) {throw "Check $data\factorio-current.log"}
    Write-Host "Prototype dump available in $data\script-output"
}
if($Interactive){
    if ($CheckShowcase) {
        $verify=@('--config',('"'+$config+'"'),'--mod-directory',('"'+$mods+'"'),
            '--disable-audio','--test-scenario','pad-test','--test-arg','fp-review','--test-ticks','480')
        $proc=Start-Process -FilePath $game -WorkingDirectory (Split-Path -Parent $game) -ArgumentList $verify -WindowStyle Hidden -PassThru
        if (!$proc.WaitForExit(55000)) {throw 'Showcase validation timed out.'}
        $log=Get-Content -LiteralPath (Join-Path $data 'factorio-current.log')
        if ($proc.ExitCode -ne 0 -or !($log -match 'FACTORYPAD REVIEW PASS')) {throw "Check $data\factorio-current.log"}
        Write-Host 'PASS local installation and independent showcase'
        return
    }
    $arguments=@('--config',('"'+$config+'"'),'--mod-directory',('"'+$mods+'"'),
        '--enable-lua-udp',[string]$GamePort,'--disable-audio','--window-size','1440x900','--load-scenario','pad-test')
    if ($Lod) {
        $scriptPath=Join-Path $root 'dist\Start-FactoryPad.ps1'
        Get-Command powershell.exe -ErrorAction Stop | Out-Null
        if (!(Test-Path -LiteralPath $scriptPath)) {throw 'Run tools\pack-script.ps1 first.'}
        if (Get-NetTCPConnection -LocalPort 34946 -State Listen -ErrorAction SilentlyContinue) {throw 'TCP 34946 is already in use.'}
    }
    if ($Lod) {
        # The review can start after a remote display has disconnected. Keep
        # its renderer and UDP port independent of the user's Steam options.
        $start=[Diagnostics.ProcessStartInfo]::new($game)
        $start.WorkingDirectory=Split-Path -Parent $game
        $start.UseShellExecute=$false
        $start.Arguments=($arguments -join ' ')+' --force-opengl'
        if ($game -like '*\steamapps\common\Factorio\*') { $start.Environment['SteamAppId']='427520' }
        [Diagnostics.Process]::Start($start).Dispose()
    } else {
        Start-Process -FilePath $game -WorkingDirectory (Split-Path -Parent $game) -ArgumentList $arguments -WindowStyle Normal
    }
    if ($Lod) {
        $previousMods=$env:FACTORYPAD_MOD_DIRECTORY
        try {
            $env:FACTORYPAD_MOD_DIRECTORY=$mods
            powershell.exe -NoProfile -File $scriptPath -LodReview -GamePort $GamePort -Port 34946 -GamePath $game -PreferencesDirectory (Join-Path $data 'review')
        } finally {$env:FACTORYPAD_MOD_DIRECTORY=$previousMods}
        if ($LASTEXITCODE) {throw 'Review host stopped with an error.'}
    } elseif ($Showcase) {
        Write-Host '进入独立场景后，点左上角「掌上工厂」，扫码打开简洁模式。'
    } else {
        Write-Host 'Allow Steam to launch this test scenario. Wait until the row of five steel chests is visible.'
        Write-Host "FP_FIXTURE = $data\script-output\fixture.json"
    }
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
