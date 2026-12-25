# Build only a throwaway future mod. Keep dist, source and helper unchanged.
param([string]$Archive,[string]$Directory)
$ErrorActionPreference='Stop'
$base=[IO.Path]::GetFileNameWithoutExtension($Archive)
$version=[version]$base.Substring('factory-pad_'.Length)
$next='{0}.{1}.{2}' -f $version.Major,$version.Minor,($version.Build+1)
$name='factory-pad_'+$next
$path=Join-Path $Directory ($name+'.zip')
$reader=[IO.Compression.ZipFile]::OpenRead($Archive)
$buffer=[IO.MemoryStream]::new()
$zip=[IO.Compression.ZipArchive]::new($buffer,'Create',$true)
$utf8=[Text.UTF8Encoding]::new($false)
try {
    $in=$reader.GetEntry("$base/browser.txt").Open()
    $text=[IO.StreamReader]::new($in)
    try {$body=$text.ReadToEnd()} finally {$text.Dispose()}
    $extra="export default '$next';"
    $body+="upgrade-probe.js $($extra.Length)"+[char]10+$extra
    $bytes=$utf8.GetBytes($body)
    $hash=[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes))
    foreach ($item in $reader.Entries) {
        $tail=$item.FullName.Substring($base.Length+1)
        $out=$zip.CreateEntry("$name/$tail").Open()
        $in=$item.Open()
        try {
            if ($tail -eq 'browser.txt') {$out.Write($bytes)}
            elseif ($tail -eq 'browser.lua' -or $tail -eq 'info.json') {
                $text=[IO.StreamReader]::new($in)
                $s=$text.ReadToEnd()
                $text.Dispose()
                if ($tail -eq 'browser.lua') {$s=$s -creplace '[0-9A-F]{64}',$hash}
                else {$s=$s.Replace('"'+$version+'"','"'+$next+'"')}
                $out.Write($utf8.GetBytes($s))
            } else {$in.CopyTo($out)}
        } finally {$out.Dispose();$in.Dispose()}
    }
} finally {$zip.Dispose();$reader.Dispose()}
[IO.File]::WriteAllBytes($path,$buffer.ToArray())
$buffer.Dispose()
Write-Output $path
