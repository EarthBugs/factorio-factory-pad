#Requires -Version 7.2
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$mod=Join-Path $root 'mod'
$dist=Join-Path $root 'dist'
$info=Get-Content -LiteralPath (Join-Path $mod 'info.json') -Raw | ConvertFrom-Json
if($info.name -cne 'factory-pad' -or $info.version -notmatch '^\d+\.\d+\.\d+$'){throw 'Incorrect mod identity'}
$prefix="$($info.name)_$($info.version)"
$npm=Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw | ConvertFrom-Json
$lock=Get-Content -LiteralPath (Join-Path $root 'package-lock.json') -Raw | ConvertFrom-Json -AsHashtable
$latest=Get-Content -LiteralPath (Join-Path $mod 'changelog.txt') -TotalCount 2
if ($npm.version -cne $info.version -or $lock.version -cne $info.version -or $lock.packages[''].version -cne $info.version -or
    $latest[1] -cne "Version: $($info.version)") {throw 'Align package.json, package-lock.json and the top changelog entry with mod/info.json'}
$exe=Get-Item -LiteralPath (Join-Path $dist 'FactoryPad.exe')
if ($exe.VersionInfo.FileVersion -ne "$($info.version).0") {throw 'Companion and mod versions differ'}
$zipFile=Get-Item -LiteralPath (Join-Path $dist "$prefix.zip")
$sums=Get-Content -LiteralPath (Join-Path $dist 'SHA256SUMS.txt')
$scriptFile=Get-Item -LiteralPath (Join-Path $dist 'Start-FactoryPad.ps1')
$bundle=Get-Item -LiteralPath (Join-Path $dist "FactoryPad-Windows_$($info.version).zip")
if ($sums.Count -ne 4) {throw 'Expected four release artifacts'}
foreach ($file in @($exe,$zipFile,$scriptFile,$bundle)){
    $hash=(Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    if($sums -cnotcontains "$hash  $($file.Name)"){throw "Checksum mismatch for $($file.Name)"}
}
Write-Host "PASS version $($info.version) and checksums"

$files=@('info.json','settings.lua','control.lua','catalog.lua','camera.lua','station.lua','slot_state.lua','requests.lua','devices.lua','logic.lua','overview.lua','atlas.lua','operations.lua','draft.lua','plans.lua','selection.lua','networks.lua','map_entities.lua','belt_items.lua','world.lua','arms.lua','collection.lua','electricity.lua','changelog.txt','thumbnail.png',
    'placement.lua','guides.lua','trains.lua','data.lua','data-final-fixes.lua','frames.lua','sharing.lua','address_qr.lua','locale/en/factory-pad.cfg','locale/zh-CN/factory-pad.cfg','LICENSE')
. (Join-Path $PSScriptRoot 'browser.ps1')
$browser=Get-PadBrowser $root
$manifest=[Text.Encoding]::UTF8.GetString($browser['browser.lua'])
if ($manifest -cnotmatch 'minimum="(\d+\.\d+\.\d+)"' -or [version]$Matches[1] -gt [version]$info.version) {
    throw 'The release must support its own minimum helper version.'
}
$files+=@('browser.lua','browser.txt')
$archive=[IO.Compression.ZipFile]::OpenRead($zipFile.FullName)
try {
    if($archive.Entries.Count -ne $files.Count){throw 'Unexpected files in mod package'}
    foreach ($name in $files){
        $entry=$archive.GetEntry("$prefix/$name")
        if(!$entry){throw "Missing $name"}
        $path=if ($name -ceq 'LICENSE'){Join-Path $root $name}else{Join-Path $mod $name}
        $hash=if ($browser.ContainsKey($name)) {[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($browser[$name]))}
              else {(Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash}
        $s=$entry.Open()
        try { $actual=(Get-FileHash -InputStream $s -Algorithm SHA256).Hash } finally { $s.Dispose() }
        if($actual -cne $hash){throw "Mod ZIP differs from source in $name"}
    }
} finally { $archive.Dispose() }
Write-Host "PASS $($files.Count) mod files all match source"
$resources=@('app.css','app.js','gestures.js','panel.js','index.html','locale.js','logo.svg','atlas.js','station.js','networks.js','review.js','guides.js','trains.js','plans.js','drawers.js','icons-logistics.js','icons-factory.js','icons-materials.js','icons-tools.js','overview.js','stream.js','transport.js','world.js','buildings.js','widgets.js','machines.js','game-icons.js','lod.js','belt-items.js')
foreach ($file in $resources) {
    if (!(Test-Path -LiteralPath (Join-Path $root "web\$file"))){throw "Missing $file"}
}
$web=Get-ChildItem -LiteralPath (Join-Path $root 'web') -File -Force
if ($web.Count -ne $resources.Count){throw 'Review changes to files embedded into the web server'}
Write-Host 'PASS web resource list'
$archive=[IO.Compression.ZipFile]::OpenRead($bundle.FullName)
try {
    $expected=@($zipFile,$scriptFile,(Get-Item -LiteralPath (Join-Path $dist 'FactoryPad-webp.dll')),(Get-Item -LiteralPath (Join-Path $root 'README.en.md')),(Get-Item -LiteralPath (Join-Path $root 'LICENSE')),(Get-Item -LiteralPath (Join-Path $root 'README.md')))
    $expected+=Get-Item -LiteralPath (Join-Path $root 'companion\Setup-FactoryPad.cmd')
    $signIn=Get-Item -LiteralPath (Join-Path $dist 'FactoryPad-SignIn.exe')
    $expected+=$signIn
    foreach ($name in 'quickbar','selection','blueprint','machine','circuit','logistic','supply','plans','upgrade','slot','deck','modes','tools','buildings','transport','belts','inserter','reach','requester','decider','power','alerts','surfaces','schedule','guide-train-stop','guide-rail-signal','guide-locomotive','guide-roboport','wire-plan','pole-too-far','wire-ghosts') {
        $expected+=Get-Item -LiteralPath (Join-Path $root "preview\$name.png")
    }
    if ($archive.Entries.Count -ne $expected.Count){throw 'Unexpected files in portable ZIP'}
    foreach ($file in $expected){
        $folder=if ($file.Extension -eq '.png') {'preview/'} else {''}
        $entry=$archive.GetEntry($folder+$file.Name)
        if(!$entry){throw "Missing $($file.Name)"}
        $s=$entry.Open()
        try { $actual=(Get-FileHash -InputStream $s -Algorithm SHA256).Hash } finally { $s.Dispose() }
        if($actual -cne (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash){throw "Stale file $($file.Name)"}
    }
} finally { $archive.Dispose() }
$content=Get-Content -LiteralPath $scriptFile.FullName -Raw
$pe=[IO.File]::ReadAllBytes($signIn.FullName)
if ([BitConverter]::ToUInt16($pe,([BitConverter]::ToInt32($pe,60)+92)) -ne 2 -or
    !$content.Contains((Get-FileHash -LiteralPath $signIn.FullName).Hash)) {throw 'Expected verified GUI sign-in launcher'}
if (!$content.Contains((Get-FileHash -LiteralPath $zipFile.FullName).Hash) -or
    !$content.Contains('LicenseRef-MITNC-1.1') -or !$content.Contains('function Invoke-PadSetup') -or
    $content -match '@LANPROBE@|@MODHASH@') {throw 'Incomplete setup wizard or license'}
if (!$content.Contains("FactoryPad $($info.version) |") -or $content.Contains('@VERSION@') -or
    $content.Contains('# @SETUP@') -or !$content.Contains('function Uninstall-PadHelper') -or
    !$content.Contains("Standby]::new(`$GamePort,'$($info.version)')")) {throw 'Incorrect script or helper version'}
if ($content -match '\bSendInput\s*\(|CopyFromScreen|GetDesktopWindow|Invoke-Expression|ExecutionPolicy|# @BROWSER@|# @SOURCES@' -or !$content.Contains('<html data-script lang=')){throw 'Review the standalone host script'}
foreach ($guard in 'if (stream) desktop=new DesktopStream();','return CanStream && PrintWindow(Handle, hdc, 3) && CanStream;', 'if (GetForegroundWindow() != Handle) return Active;', 'if (!Hidden && condition=="ready" && !Stale) desktop.Frame(link);','-protocol_whitelist pipe -f rawvideo','UseShellExecute = false, CreateNoWindow = true','exe.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)'){
    if (!$content.Contains($guard)){throw "Review streaming guard $guard"}
}
$tokens=$null
$errors=$null
$null=[System.Management.Automation.Language.Parser]::ParseFile($scriptFile.FullName,[ref]$tokens,[ref]$errors)
if ($errors.Count){throw 'Invalid bundled PowerShell'}
Write-Host 'PASS standalone script, opt-in window streaming and Windows bundle'
