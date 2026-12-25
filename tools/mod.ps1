$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$mod = Join-Path $root 'mod'
. (Join-Path $PSScriptRoot 'browser.ps1')
$browser=Get-PadBrowser $root
$info = Get-Content -LiteralPath (Join-Path $mod 'info.json') -Raw | ConvertFrom-Json
$name = "$($info.name)_$($info.version)"
$dist = Join-Path $root 'dist'
if (-not (Test-Path -LiteralPath $dist)) { New-Item -ItemType Directory -Path $dist | Out-Null }
$path = Join-Path $dist "$name.zip"
$buffer = [System.IO.MemoryStream]::new()
$zip = [System.IO.Compression.ZipArchive]::new($buffer, 'Create', $true)
try {
    foreach ($file in (Get-ChildItem -LiteralPath $mod -Recurse -File | Sort-Object FullName)) {
        if ($file.Extension -notin @('.cfg', '.lua', '.json', '.txt', '.png')) { continue }
        if ($file.Name -eq 'browser.lua') { continue }
        $entry = $zip.CreateEntry("$name/" + [IO.Path]::GetRelativePath($mod,$file.FullName).Replace('\','/'))
        $entry.LastWriteTime = [DateTimeOffset]::new(2026,12,21,0,0,0,[TimeSpan]::Zero)
        $stream = $entry.Open()
        try { $stream.Write([System.IO.File]::ReadAllBytes($file.FullName)) } finally { $stream.Dispose() }
    }
    foreach ($key in 'browser.lua','browser.txt') {
        $entry=$zip.CreateEntry("$name/$key")
        $entry.LastWriteTime = [DateTimeOffset]::new(2026,12,21,0,0,0,[TimeSpan]::Zero)
        $stream=$entry.Open()
        try { $stream.Write($browser[$key]) } finally { $stream.Dispose() }
    }
    $entry = $zip.CreateEntry("$name/LICENSE")
    $entry.LastWriteTime = [DateTimeOffset]::new(2026,12,21,0,0,0,[TimeSpan]::Zero)
    $stream = $entry.Open()
    try { $stream.Write([System.IO.File]::ReadAllBytes((Join-Path $root 'LICENSE'))) } finally { $stream.Dispose() }
} finally { $zip.Dispose() }
[System.IO.File]::WriteAllBytes($path,$buffer.ToArray())
$buffer.Dispose()
Write-Output $path
