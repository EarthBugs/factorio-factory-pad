#Requires -Version 7.2
[CmdletBinding()]
param([switch]$NoRestore)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$checks=Join-Path $root 'tests\host\FactoryPad.Checks.csproj'
$release=Join-Path $root 'host\bin\Release\net10.0-windows\win-x64\FactoryPad.dll'
. (Join-Path $PSScriptRoot 'environment.ps1')
Get-Command dotnet -ErrorAction Stop | Out-Null
if (!(Test-Path -LiteralPath $release)){throw 'Build the release first with tools\build.ps1'}
Push-Location $root
try {
    if (!$NoRestore) {
        dotnet restore $checks --configfile (Join-Path $PSScriptRoot 'NuGet.config') --locked-mode
        if($LASTEXITCODE -ne 0){throw 'NuGet restore failed'}
    }
    dotnet build $checks -c Release --no-restore -p:UseSharedCompilation=false
    if($LASTEXITCODE -ne 0){throw 'Checks failed to build'}
    dotnet '.\tests\host\bin\Release\net10.0-windows\FactoryPad.Checks.dll'
    if($LASTEXITCODE -ne 0){throw 'Host test failed'}
} finally {Pop-Location}
