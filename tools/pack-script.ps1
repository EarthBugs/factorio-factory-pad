#Requires -Version 7.2
[CmdletBinding()]
param([string]$ModZip)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$dist=Join-Path $root 'dist'
if (-not $ModZip) { $ModZip=& (Join-Path $PSScriptRoot 'mod.ps1') }
$version=(Get-Content -LiteralPath (Join-Path $root 'mod\info.json') -Raw | ConvertFrom-Json).version
$scriptPath=Join-Path $dist 'Start-FactoryPad.ps1'
$bundle=Join-Path $dist "FactoryPad-Windows_$version.zip"
function Read-PadSource([string]$name) {
    return [IO.File]::ReadAllText((Join-Path $root $name)).Replace([string][char]13,'').TrimEnd()
}
function Quote-PadSource([string]$source) {
    # PowerShell also treats curly quotes as delimiters. Literal here strings
    # keep the code readable, including quotes and template expressions.
    if ($source -match "(?m)^'@") {throw 'Unsafe here-string delimiter in source'}
    return ("@'"+[char]10+$source+[char]10+"'@")
}
$script=Read-PadSource 'companion\Start-FactoryPad.ps1'
$code=foreach ($file in 'Target.cs','Game.cs','Stream.cs','SubnetExemptions.cs','Pairing.cs','Server.cs','Standby.cs') { Read-PadSource "companion\$file" }
$code+=foreach ($file in 'NativeInput.cs','GameWindow.cs','VideoEncoder.cs','VideoPipe.cs','IconLibrary.cs','WebAsset.cs') { Read-PadSource "host\$file" }
$imports=@($code -split [char]10 | Where-Object {$_ -cmatch '^using '} | Sort-Object -Unique)
# Windows PowerShell's C# 5 preprocessor predates nullable directives.
$bodies=foreach ($unit in $code) { $unit -replace '(?m)^using .+\n','' -replace '(?m)^#nullable disable\n','' }
$cs=($imports+$bodies) -join [char]10
$compiler='Add-Type -ReferencedAssemblies System.dll,System.Core.dll,System.Web.Extensions.dll,System.Runtime.Serialization.dll,System.Xml.dll,System.Drawing.dll -TypeDefinition '+(Quote-PadSource $cs)
$web=foreach ($name in 'index.html','app.js','app.css','panel.js','gestures.js','locale.js','atlas.js','station.js','networks.js','review.js','plans.js','drawers.js','logo.svg','icons-logistics.js','icons-factory.js','icons-materials.js','icons-tools.js','overview.js','stream.js','transport.js','world.js','buildings.js','widgets.js','machines.js','game-icons.js','belt-items.js') {
    $content=Read-PadSource "web\$name"
    $route="/$name"
    if ($name -ceq 'index.html') {
        $content=$content.Replace('<html lang=','<html data-script lang=')
        $route='/'
    }
    "    "+'$resource = '+(Quote-PadSource $content)+[char]10+'    $service.Asset('''+$route+''',$resource)'
}
$license='<#'+[char]10+(Read-PadSource 'LICENSE')+[char]10+'#>'
$script=$script.Replace('@VERSION@',$version).Replace('# @SOURCES@',$compiler).Replace('    # @BROWSER@',($web -join [char]10)).Replace('# @LICENSE@',$license)
[IO.File]::WriteAllText($scriptPath,($script+[char]10).Replace([string][char]10,[string][char]13+[char]10),[Text.UTF8Encoding]::new($true))
$play=Join-Path $dist 'Play-FactoryPad.cmd'
$setup=Join-Path $dist 'Setup-FactoryPad.cmd'
Copy-Item -LiteralPath (Join-Path $root 'companion\Setup-FactoryPad.cmd') -Destination $setup -Force
Copy-Item -LiteralPath (Join-Path $root 'companion\Play-FactoryPad.cmd') -Destination $play -Force
$buffer=[IO.MemoryStream]::new()
$zip=[IO.Compression.ZipArchive]::new($buffer,'Create',$true)
try {
    $files=@($ModZip,$scriptPath,$play,$setup,(Join-Path $root 'README.md'),(Join-Path $root 'LICENSE'))
    foreach ($name in 'quickbar','selection','blueprint','machine','circuit','logistic','supply','plans','upgrade','slot','deck','modes','tools','buildings','transport','belts','inserter','reach','requester','decider','power','alerts','surfaces') {
        $files+=Join-Path $root "preview\$name.png"
    }
    foreach ($path in $files) {
        $prefix=if ([IO.Path]::GetExtension($path) -eq '.png') {'preview/'} else {''}
        $entry=$zip.CreateEntry($prefix+[IO.Path]::GetFileName($path))
        $entry.LastWriteTime=[DateTimeOffset]::new(2026,12,21,0,0,0,[TimeSpan]::Zero)
        $stream=$entry.Open()
        try { $stream.Write([IO.File]::ReadAllBytes($path)) } finally { $stream.Dispose() }
    }
} finally { $zip.Dispose() }
[IO.File]::WriteAllBytes($bundle,$buffer.ToArray())
$buffer.Dispose()
Write-Output $scriptPath
Write-Output $bundle
