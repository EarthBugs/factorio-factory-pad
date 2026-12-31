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
$probe='Add-Type -TypeDefinition '+(Quote-PadSource (Read-PadSource 'companion\LanProbe.cs'))
$wizard=(Read-PadSource 'companion\Wizard.ps1').Replace('# @LANPROBE@',$probe)
$wizard=$wizard.Replace('@MODHASH@',(Get-FileHash -LiteralPath $ModZip).Hash)
# Use the SDK compiler with Windows' built-in .NET Framework runtime.
$signIn=Join-Path $dist 'FactoryPad-SignIn.exe'
$framework=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$sdk=(dotnet --list-sdks | Select-Object -Last 1)
if ($sdk -notmatch '^(\S+) \[(.+)\]$') {throw 'Missing .NET SDK'}
$csc=Join-Path $Matches[2] "$($Matches[1])\Roslyn\bincore\csc.dll"
dotnet $csc /nologo /noconfig /nostdlib /deterministic /optimize /target:winexe "/out:$signIn" "/reference:$framework\mscorlib.dll" "/reference:$framework\System.dll" (Join-Path $root 'companion\SignIn.cs') | Out-Host
if ($LASTEXITCODE) {throw 'Sign-in launcher build failed'}
$setupCode=(Read-PadSource 'companion\Helper.ps1').Replace('@SIGNINHASH@',(Get-FileHash -LiteralPath $signIn).Hash)+[char]10+$wizard
$script=(Read-PadSource 'companion\Start-FactoryPad.ps1').Replace('# @SETUP@',$setupCode)
$code=foreach ($file in 'Target.cs','Game.cs','Stream.cs','SubnetExemptions.cs','Pairing.cs','Server.cs','Standby.cs') { Read-PadSource "companion\$file" }
$code+=foreach ($file in 'NativeInput.cs','GameWindow.cs','VideoEncoder.cs','VideoPipe.cs','IconLibrary.cs','EntityFrames.cs','Webp.cs','WebAsset.cs','ModWeb.cs') { Read-PadSource "host\$file" }
$imports=@($code -split [char]10 | Where-Object {$_ -cmatch '^using '} | Sort-Object -Unique)
# Windows PowerShell's C# 5 preprocessor predates nullable directives.
$bodies=foreach ($unit in $code) { $unit -replace '(?m)^using .+\n','' -replace '(?m)^#nullable disable\n','' }
$cs=($imports+$bodies) -join [char]10
$codec=& (Join-Path $PSScriptRoot 'webp.ps1')
$webp=Join-Path $dist 'FactoryPad-webp.dll'
if (!(Test-Path -LiteralPath $webp) -or (Get-FileHash -LiteralPath $webp).Hash -ne (Get-FileHash -LiteralPath $codec).Hash) {
    Copy-Item -LiteralPath $codec -Destination $webp -Force
}
$compiler='Add-Type -ReferencedAssemblies System.dll,System.Core.dll,System.Web.Extensions.dll,System.Runtime.Serialization.dll,System.Xml.dll,System.Drawing.dll,System.IO.Compression.dll -TypeDefinition '+(Quote-PadSource $cs)
$web=foreach ($name in 'index.html','app.js','app.css','panel.js','gestures.js','locale.js','atlas.js','station.js','networks.js','review.js','guides.js','trains.js','plans.js','drawers.js','logo.svg','icons-logistics.js','icons-factory.js','icons-materials.js','icons-tools.js','overview.js','stream.js','transport.js','world.js','buildings.js','widgets.js','machines.js','game-icons.js','lod.js','belt-items.js') {
    $content=Read-PadSource "web\$name"
    $route="/$name"
    if ($name -ceq 'index.html') {
        $content=$content.Replace('<html lang=','<html data-script lang=')
        $route='/'
    }
    "    "+'$resource = '+(Quote-PadSource $content)+[char]10+'    $service.Asset('''+$route+''',$resource)'
}
$license='<#'+[char]10+(Read-PadSource 'LICENSE')+[char]10+(Read-PadSource 'host\libwebp-LICENSE.txt')+[char]10+'#>'
$script=$script.Replace('@VERSION@',$version).Replace('# @SOURCES@',$compiler).Replace('    # @BROWSER@',($web -join [char]10)).Replace('# @LICENSE@',$license)
[IO.File]::WriteAllText($scriptPath,($script+[char]10).Replace([string][char]10,[string][char]13+[char]10),[Text.UTF8Encoding]::new($true))
$setup=Join-Path $dist 'Setup-FactoryPad.cmd'
Copy-Item -LiteralPath (Join-Path $root 'companion\Setup-FactoryPad.cmd') -Destination $setup -Force
$buffer=[IO.MemoryStream]::new()
$zip=[IO.Compression.ZipArchive]::new($buffer,'Create',$true)
try {
    $files=@($ModZip,$scriptPath,$webp,$signIn,$setup,(Join-Path $root 'README.md'),(Join-Path $root 'README.en.md'),(Join-Path $root 'LICENSE'))
    foreach ($name in 'quickbar','selection','blueprint','machine','circuit','logistic','supply','plans','upgrade','slot','deck','modes','tools','buildings','transport','belts','inserter','reach','requester','decider','power','alerts','surfaces','schedule','guide-train-stop','guide-rail-signal','guide-locomotive','guide-roboport','wire-plan','pole-too-far','wire-ghosts') {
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
