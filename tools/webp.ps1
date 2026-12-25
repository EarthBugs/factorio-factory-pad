# Fixed upstream binary, restricted to the local build cache. No global install.
$cache=Join-Path $PSScriptRoot '..\host\obj\webp'
$lib=Join-Path $cache 'webp.dll'
$expected='188ACFF0CE3DF371CC665ACEB5DB12A76AB26C5BAD717977A96E38C9BFEAC141'
if ((Test-Path -LiteralPath $lib) -and (Get-FileHash -LiteralPath $lib).Hash -eq $expected) {return $lib}
$null=New-Item -ItemType Directory -Path $cache -Force
$pkg=Join-Path $cache 'photosauce.nativecodecs.libwebp.1.6.0-preview1.nupkg'
$url='https://api.nuget.org/v3-flatcontainer/photosauce.nativecodecs.libwebp/1.6.0-preview1/photosauce.nativecodecs.libwebp.1.6.0-preview1.nupkg'
if (!(Test-Path -LiteralPath $pkg)) {Invoke-WebRequest -Uri $url -OutFile $pkg -TimeoutSec 45}
if ((Get-FileHash -LiteralPath $pkg).Hash -ne '4FB8FF5F5ABA32DE9D6C72E615E90841D44605C02D63BEC36A03810E70C56AC1') {throw 'Unexpected libwebp package'}
$zip=[IO.Compression.ZipFile]::OpenRead($pkg)
try {
    [IO.Compression.ZipFileExtensions]::ExtractToFile($zip.GetEntry('runtimes/win-x64/native/webp.dll'),$lib,$true)
} finally { $zip.Dispose() }
if ((Get-FileHash -LiteralPath $lib).Hash -ne $expected) {throw 'Unexpected WebP codec'}
return $lib
