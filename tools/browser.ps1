# One portable text file. The browser assets stay readable inside the game ZIP.
# Each record starts with the name, a space, the UTF-8 byte count and LF.
function Get-PadBrowser([string]$root) {
    $utf8=[Text.UTF8Encoding]::new($false,$true)
    $body=[Text.StringBuilder]::new()
    $files=Get-ChildItem -LiteralPath (Join-Path $root 'web') -File | Sort-Object Name -Culture en-US
    if ($files.Count -gt 128) {throw 'Too many browser resources'}
    foreach ($file in $files) {
        if ($file.Name -cnotmatch '^(index\.html|[a-z0-9-]{1,64}\.(js|css|svg))$') {throw "Unsupported browser resource $file"}
        $source=[IO.File]::ReadAllText($file.FullName,$utf8).Replace([string][char]13,'')
        $null=$body.Append($file.Name).Append(' ').Append($utf8.GetByteCount($source)).Append([char]10).Append($source)
    }
    $bytes=$utf8.GetBytes($body.ToString())
    if ($bytes.Length -gt 4194304) {throw 'Browser resources exceed the launcher limit'}
    $hash=[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes))
    $lua=[IO.File]::ReadAllText((Join-Path $root 'mod\browser.lua')).Replace('@WEB_HASH@',$hash)
    if (!$lua.Contains($hash)) {throw 'Missing browser fingerprint'}
    return @{'browser.txt'=$bytes; 'browser.lua'=$utf8.GetBytes($lua)}
}
