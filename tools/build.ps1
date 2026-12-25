#Requires -Version 7.2
[CmdletBinding()]
param([switch]$NoRestore)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$project=Join-Path $root 'host\FactoryPad.csproj'
$dist=Join-Path $root 'dist'
. (Join-Path $PSScriptRoot 'environment.ps1')
Get-Command dotnet -ErrorAction Stop | Out-Null
$null=& (Join-Path $PSScriptRoot 'webp.ps1')
$zip=& (Join-Path $PSScriptRoot 'mod.ps1')
if (-not $NoRestore) {
    dotnet restore $project --configfile (Join-Path $PSScriptRoot 'NuGet.config') -p:SelfContained=true -p:PublishSingleFile=true --locked-mode
    if($LASTEXITCODE -ne 0){throw 'NuGet restore failed'}
}
dotnet publish $project --no-restore -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -p:EnableCompressionInSingleFile=true -p:UseSharedCompilation=false -o $dist
if($LASTEXITCODE -ne 0){throw 'Publish failed'}
$portable=& (Join-Path $PSScriptRoot 'pack-script.ps1') -ModZip $zip
$files=@((Join-Path $dist 'FactoryPad.exe'), $zip)+$portable
$checksums=foreach($file in $files){
    $hash=(Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
    "$hash  $([IO.Path]::GetFileName($file))"
}
[IO.File]::WriteAllLines((Join-Path $dist 'SHA256SUMS.txt'),[string[]]$checksums,[Text.UTF8Encoding]::new($false))
$checksums
