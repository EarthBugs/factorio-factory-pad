#Requires -Version 7.2
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$mod=Join-Path $root 'mod'
$dist=Join-Path $root 'dist'
$info=Get-Content -LiteralPath (Join-Path $mod 'info.json') -Raw | ConvertFrom-Json
if($info.name -cne 'factory-pad' -or $info.version -notmatch '^\d+\.\d+\.\d+$'){throw 'Incorrect mod identity'}
$prefix="$($info.name)_$($info.version)"
$exe=Get-Item -LiteralPath (Join-Path $dist 'FactoryPad.exe')
if ($exe.VersionInfo.FileVersion -ne "$($info.version).0") {throw 'Companion and mod versions differ'}
$zipFile=Get-Item -LiteralPath (Join-Path $dist "$prefix.zip")
$sums=Get-Content -LiteralPath (Join-Path $dist 'SHA256SUMS.txt')
if ($sums.Count -ne 2) {throw 'Expected two release artifacts'}
foreach ($file in @($exe,$zipFile)){
    $hash=(Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    if($sums -cnotcontains "$hash  $($file.Name)"){throw "Checksum mismatch for $($file.Name)"}
}
Write-Host "PASS version $($info.version) and checksums"

$files=@('info.json','control.lua','catalog.lua','camera.lua','changelog.txt','thumbnail.png',
    'locale/en/factory-pad.cfg','locale/zh-CN/factory-pad.cfg','LICENSE')
$archive=[IO.Compression.ZipFile]::OpenRead($zipFile.FullName)
try {
    if($archive.Entries.Count -ne $files.Count){throw 'Unexpected files in mod package'}
    foreach ($name in $files){
        $entry=$archive.GetEntry("$prefix/$name")
        if(!$entry){throw "Missing $name"}
        $path=if ($name -ceq 'LICENSE'){Join-Path $root $name}else{Join-Path $mod $name}
        $hash=(Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash
        $s=$entry.Open()
        try { $actual=(Get-FileHash -InputStream $s -Algorithm SHA256).Hash } finally { $s.Dispose() }
        if($actual -cne $hash){throw "Mod ZIP differs from source in $name"}
    }
} finally { $archive.Dispose() }
Write-Host "PASS $($files.Count) mod files all match source"
foreach ($file in @('app.css','app.js','gestures.js','panel.js','index.html','locale.js','logo.svg')) {
    if (!(Test-Path -LiteralPath (Join-Path $root "web\$file"))){throw "Missing $file"}
}
$web=Get-ChildItem -LiteralPath (Join-Path $root 'web') -File -Force
if ($web.Count -ne 7){throw 'Review changes to files embedded into the web server'}
Write-Host 'PASS web resource list'
