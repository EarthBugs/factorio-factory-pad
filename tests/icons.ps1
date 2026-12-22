#Requires -Version 5.1
# Offline verification. Pass the absolute path to a local bin\x64\factorio.exe.
[CmdletBinding()]
param([Parameter(Mandatory)][string]$Executable)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$parts=foreach ($path in 'host\IconLibrary.cs','tests\host\IconChecks.cs') {
    [IO.File]::ReadAllText((Join-Path $root $path)).Replace([string][char]13,'').TrimEnd()
}
$imports=@($parts -split [char]10 | Where-Object {$_ -cmatch '^using '} | Sort-Object -Unique)
$body=foreach ($unit in $parts) { $unit -replace '(?m)^using .+\n','' -replace '(?m)^#nullable disable\n','' }
$code=(@('#define SCRIPT_ICONS')+$imports+$body) -join [char]10
Add-Type -ReferencedAssemblies System.dll,System.Core.dll,System.Web.Extensions.dll,System.Drawing.dll -TypeDefinition $code
[FactoryPad.IconChecks]::Run($Executable)
