# Simulate process creation only. No game or Steam session is started.
$ErrorActionPreference='Stop'
$file=Join-Path $PSScriptRoot '..\dist\Start-FactoryPad.ps1'
function Start-Process {
    param($FilePath,$WorkingDirectory,$ArgumentList,$WindowStyle)
    [pscustomobject]@{Path=$FilePath;Arguments=$ArgumentList -join ' '}
}
function Get-Process {param($Name,$ErrorAction) return $null}
function Read-Host {throw 'unexpected prompt'}
$custom=& $file -LaunchOnly -GamePort 34971
if ($custom.Arguments -notmatch '(^| )--enable-lua-udp 34971$') {throw 'Bad custom port'}
$custom
if ($env:FP_TEST_RUNNING) {
    $auto=& $file -Launch
    if ($auto.Arguments -notmatch '(^| )--enable-lua-udp 34871$') {throw 'Bad default port'}
    $auto
}

# Exercise installer functions in a private folder. The first dot-source only
# takes the mocked LaunchOnly branch. All paths below are test fixtures.
$script:captured=@()
. $file -LaunchOnly -GamePort 34971
function Get-PadNetwork {
    [pscustomobject]@{Address='192.168.1.11'}
    [pscustomobject]@{Address='10.0.0.12'}
}
if (!(Test-PadSavedNetwork '10.0.0.12') -or !(Test-PadSavedNetwork '192.168.1.11') -or
    !(Test-PadSavedNetwork '127.0.0.1') -or (Test-PadSavedNetwork '10.0.0.13')) {throw 'Wrong network reuse decision'}
Write-Host 'PASS retained LAN and loopback addresses, rejected missing address'
$LaunchOnly=$false
$GamePort=34971
$Port=34972
$Address='127.0.0.1'
$dir=Join-Path (Resolve-Path (Join-Path $PSScriptRoot '..\agent\temp')).Path ('helper test\'+[guid]::NewGuid().ToString())
$script:targets=[pscustomobject]@{Dir=$dir;Script=(Join-Path $dir 'Start-FactoryPad.ps1');Link=(Join-Path $dir 'FactoryPad.lnk');Codec=(Join-Path $dir 'FactoryPad-webp.dll');SignIn=(Join-Path $dir 'FactoryPad-SignIn.exe')}
function Get-PadHelperFiles {return $targets}
function Read-PadKey($Allowed) {
    if ($Allowed -ne 'YN') {throw 'unexpected question'}
    return $reply
}
function Remove-Item {
    param($LiteralPath,$ErrorAction)
    if ($LiteralPath -notin @($targets.Link,$targets.Script,$targets.Codec,$targets.SignIn)) {throw 'unexpected removal'}
    $script:captured+=$LiteralPath
}
function Start-Process {
    param($FilePath,$WorkingDirectory,$ArgumentList,$WindowStyle,[switch]$PassThru)
    if ($WorkingDirectory -ne $targets.Dir -or $WindowStyle -ne 'Hidden' -or
        !$ArgumentList.Contains('"'+$targets.Script+'" -Standby -Address 127.0.0.1 -Port 34972 -GamePort 34971')) {throw 'wrong helper path or arguments'}
    $script:last=Microsoft.PowerShell.Management\Start-Process -FilePath $FilePath -WorkingDirectory $WorkingDirectory -ArgumentList $ArgumentList -WindowStyle Hidden -PassThru
    return $script:last
}
function Get-Process {param($Id,$ErrorAction) Microsoft.PowerShell.Management\Get-Process -Id $Id -ErrorAction $ErrorAction}
if (Get-NetUDPEndpoint -LocalPort $GamePort -ErrorAction SilentlyContinue) {throw 'Test UDP port occupied'}
if ((Get-PadHelperState).Files.Dir -ne $targets.Dir) {throw 'Setup must use the isolated test folder'}
if (Get-PadHelperState | Where-Object {$_.Paths.Count}) {throw 'Test folder not empty'}
$script:reply='N'
$null=Install-PadHelper
if (Test-Path -LiteralPath $targets.Dir) {throw 'Installation after cancel'}
$script:reply='Y'
try {
    if (!(Install-PadHelper)) {throw 'Failed to install'}
    $first=$last
    $loaded=Get-PadHelperState
    if ($loaded.Paths.Count -ne 4 -or $loaded.Previous.Port -ne 34972 -or $loaded.Previous.GamePort -ne 34971 -or $loaded.Previous.Address -ne $Address) {throw 'Lost settings'}
    if ((Get-FileHash $file).Hash -ne (Get-FileHash $targets.Script).Hash) {throw 'Wrong installed content'}
    Write-Host 'PASS cancelled setup, private install and hidden standby'
    $script:reply='N'
    $null=Uninstall-PadHelper
    if ($captured.Count -or $first.HasExited) {throw 'Uninstalled after cancel'}
    # Simulate a pre-0.3.7 shortcut with unchanged network settings.
    $shell=New-Object -ComObject WScript.Shell
    $legacy=$shell.CreateShortcut($targets.Link)
    $legacy.TargetPath=Join-Path $PSHOME 'powershell.exe'
    $legacy.Arguments='-NoProfile -WindowStyle Hidden -File "'+$targets.Script+'" -Standby -Address 127.0.0.1 -Port 34972 -GamePort 34971'
    $legacy.Save()
    if ((Get-PadHelperState).Previous.GamePort -ne 34971) {throw 'Legacy shortcut not recognized'}
    $script:reply='Y'
    if (!(Install-PadHelper) -or !$first.HasExited -or $last.HasExited) {throw 'Old helper still running or new one missing'}
    Write-Host 'PASS cancelled uninstall and immediate standby replacement'
    $login=$shell.CreateShortcut($targets.Link)
    if ($login.TargetPath -ine $targets.SignIn -or $login.Arguments -ne '127.0.0.1 34972 34971') {throw 'Legacy shortcut not migrated'}
    Stop-PadHelper (Get-PadHelperState)
    if (!$last.HasExited) {throw 'Failed to stop immediate helper'}
    $shell.Run('"'+$targets.Link+'"',0,$false) | Out-Null
    $guard=$null
    for ($i=0;$i -lt 80;$i++) {
        Start-Sleep -Milliseconds 150
        if ([Threading.Mutex]::TryOpenExisting('Local\FactoryPad-Standby-34971',[ref]$guard)) {break}
    }
    if (!$guard) {throw 'Sign-in helper did not reach standby'}
    $guard.Dispose()
    $row=@(Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object {$_.CommandLine -and $_.CommandLine.EndsWith($legacy.Arguments)})
    if ($row.Count -ne 1) {throw 'Expected exactly one sign-in child'}
    $last=Get-Process -Id $row[0].ProcessId -ErrorAction Stop
    if ($last.MainWindowHandle -ne 0 -or $last.HasExited) {throw 'Expected headless standby'}
    Write-Host 'PASS legacy shortcut migration and actual sign-in shortcut launch'
    $script:reply='Y'
    $null=Uninstall-PadHelper
    if (!$last.HasExited -or $captured.Count -ne 4 -or $captured[0] -ne $targets.Link -or $captured[1] -ne $targets.Script -or $captured[2] -ne $targets.Codec -or $captured[3] -ne $targets.SignIn) {throw 'Incorrect uninstall targets'}
    Write-Host 'PASS stopped only the test helper, captured removal of shortcut, codec, sign-in executable and script'
} finally {
    Stop-PadHelper ([pscustomobject]@{Files=$targets})
    foreach ($app in $first,$last) {if ($app -and !$app.HasExited) {$app.Kill();$app.WaitForExit()}}
}
# Run the wizard without using the real log, game path or Startup folder.
function Test-PadWizard {
    $sandbox=Join-Path $targets.Dir 'portable game'
    $fakeGame=Join-Path $sandbox 'bin\x64\factorio.exe'
    $data=Join-Path $sandbox 'write data'
    $null=[IO.Directory]::CreateDirectory($data)
    $null=[IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($fakeGame))
    $logFile=Join-Path $sandbox 'factorio-current.log'
    $lines=@('Program arguments: "'+$fakeGame+'"')
    $lines+=('Write data path: '+$data.Replace('\','/')+' [1234/5678MB]')
    [IO.File]::WriteAllLines($logFile,$lines,[Text.Encoding]::UTF8)
    if ((Get-PadModsFolder $fakeGame) -ne (Join-Path $data 'mods')) {throw 'Portable game log was ignored'}
    $mismatch=$false
    try {$null=Get-PadModsFolder (Join-Path $sandbox 'other.exe')}
    catch {$mismatch=$true}
    if (!$mismatch) {throw 'Used another game log'}
    function Get-PadGameFile([string]$InputPath) {
        if ($InputPath -eq 'valid') {return $fakeGame}
    }
    $answers=[Collections.Queue]::new()
    foreach ($a in 'wrong','valid','valid') {$answers.Enqueue($a)}
    function Read-Host {return $answers.Dequeue()}
    $keys=[Collections.Queue]::new()
    function Read-PadKey([string]$Allowed) {
        $k=$keys.Dequeue()
        if (!$Allowed.Contains($k)) {throw "Unexpected prompt $Allowed ($k)"}
        return $k
    }
    $keys.Enqueue('Y')
    $keys.Enqueue(' ')
    if (!(Install-PadMod) -or !(Install-PadMod) -or $answers.Count -or $keys.Count) {throw 'Path retry or repeat failed'}
    $copied=Get-ChildItem (Join-Path $data 'mods') -File
    $source=Join-Path (Split-Path -Parent $file) $copied.Name
    if ((Get-FileHash $copied.FullName).Hash -ne (Get-FileHash $source).Hash) {throw 'Wrong mod ZIP'}
    $linkPath=New-PadGameShortcut $fakeGame
    $gameLink=(New-Object -ComObject WScript.Shell).CreateShortcut($linkPath)
    if ($gameLink.TargetPath -ne $fakeGame -or $gameLink.Arguments -ne "--enable-lua-udp $GamePort") {throw 'Wrong game shortcut'}
    Write-Host 'PASS log matching, invalid path retry, copy, idempotent reinstall and direct shortcut'
    if ((Get-PadNetworkRank '10.0.0.1') -le (Get-PadNetworkRank '192.168.2.1') -or
        (Get-PadNetworkRank '172.17.0.1') -le (Get-PadNetworkRank '10.0.0.1')) {throw 'Network priority'}
    function Get-PadRecommendation {return '10.0.0.12'}
    function Wait-PadGameExit {return $true}
    $script:Address=$null
    foreach ($key in 'A','A','A','3') {$keys.Enqueue($key)}
    if ((Invoke-PadSetup) -ne 'temporary' -or $script:Address -ne '127.0.0.1') {throw 'Wrong temporary selection'}
    $script:Address=$null
    foreach ($key in 'A','A','B','A','N','Q','Q') {$keys.Enqueue($key)}
    $null=Invoke-PadSetup
    if ($keys.Count) {throw 'Cancelled update failed'}
    Write-Host 'PASS network priority, temporary session and back from update confirmation'
}
Test-PadWizard
