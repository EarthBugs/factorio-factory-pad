#Requires -Version 5.1
# Loopback only. Compile the actual script host against an in-memory image and
# an isolated game responder. Never connect to an installed game or live page.
[CmdletBinding()]
param([switch]$NoEncoder,[switch]$Software)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$root=Split-Path -Parent $PSScriptRoot
function Read-StreamSource([string]$path) {
    return [IO.File]::ReadAllText((Join-Path $root $path)).Replace([string][char]13,'').TrimEnd()
}
$parts=foreach ($name in 'Game','Stream','SubnetExemptions','Pairing','Server') {
    Read-StreamSource "companion\$name.cs"
}
$parts+=foreach ($name in 'NativeInput','GameWindow','VideoEncoder','VideoPipe','IconLibrary','EntityFrames','Webp','WebAsset','ModWeb') {
    Read-StreamSource "host\$name.cs"
}
$parts+=Read-StreamSource 'tests\host\StreamFixture.cs'
$imports=@($parts -split [char]10 | Where-Object {$_ -cmatch '^using '} | Sort-Object -Unique)
$body=foreach ($unit in $parts) { $unit -replace '(?m)^using .+\n','' -replace '(?m)^#nullable disable\n','' }
$code=(@('#define STREAM_SCRIPT')+$imports+$body) -join [char]10
if($NoEncoder){ $code=$code.Replace('tool = VideoEncoder.FindTool();','tool = null;') }
if($Software){ $code=$code.Replace('h264_nvenc -tune', 'missing_hardware_encoder -tune') }
if($code.Contains('GetExtendedUdpTable') -or !$code.Contains('class StreamFixture')){throw 'Unexpected target'}
Add-Type -ReferencedAssemblies System.dll,System.Core.dll,System.Web.Extensions.dll,System.Runtime.Serialization.dll,System.Xml.dll,System.Drawing.dll,System.IO.Compression.dll -TypeDefinition $code
$settings=Join-Path $root 'agent\temp\stream\settings'
$server=[FactoryPad.Pocket.Server]::new(34961,$settings,'0.0.0')
try {
    $server.SetBackground($true)
    foreach ($path in Get-ChildItem -LiteralPath (Join-Path $root 'web') -File) {
        $route='/'+$path.Name
        $asset=Read-StreamSource "web\$($path.Name)"
        if ($route -ceq '/index.html'){
            $route='/'
            $asset=$asset.Replace('<html lang=','<html data-script lang=')
        }
        $server.Asset($route,$asset)
    }
    $null=[FactoryPad.StreamProbe]::Command('active')
    $server.Start('127.0.0.1',34960)
    [Console]::WriteLine((@{url=$server.Url;code=$server.Code} | ConvertTo-Json -Compress))
    while($null -ne ($cmd=[Console]::ReadLine()) -and $cmd -ne 'stop'){
        if($cmd -eq 'background') { $server.SetBackground($true) }
        if($cmd -eq 'foreground') { $server.SetBackground($false) }
        [Console]::WriteLine(([FactoryPad.StreamProbe]::Command($cmd) | ConvertTo-Json -Compress))
    }
} finally { $server.Dispose() }
