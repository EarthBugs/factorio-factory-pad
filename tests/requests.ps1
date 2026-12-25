# Test the packaged Windows PowerShell server without opening a LAN listener.
$ErrorActionPreference='Stop'
$file=(Get-Item (Join-Path $PSScriptRoot '..\dist\Start-FactoryPad.ps1')).FullName
$ast=[Management.Automation.Language.Parser]::ParseFile($file,[ref]$null,[ref]$null)
$compiler=$ast.Find({param($n) $n -is [Management.Automation.Language.CommandAst] -and $n.Extent.Text.StartsWith('Add-Type -ReferencedAssemblies')},$true)
& ([scriptblock]::Create($compiler.Extent.Text))
$dir=Join-Path (Split-Path $PSScriptRoot) ('agent\temp\requests\'+[guid]::NewGuid())
$flags=[Reflection.BindingFlags]'Instance,NonPublic'
function New-TestListener {
    $s=[FactoryPad.Pocket.Server]::new(34995,$dir,'0.0.0')
    $s.GetType().GetField('bind',$flags).SetValue($s,[ipaddress]'10.0.0.1')
    $s.GetType().GetField('mask',$flags).SetValue($s,([ipaddress]'255.255.255.0').GetAddressBytes())
    return $s
}
function Test-Allowed($ip) {
    $server.GetType().GetMethod('Allows',$flags).Invoke($server,@([ipaddress]$ip))
}
function Send-TestRequest($ip) {
    if (!(Test-Allowed $ip)) {$server.GetType().GetMethod('RequestAccess',$flags).Invoke($server,@([ipaddress]$ip))}
}
$server=New-TestListener
try {
    foreach ($ip in '10.0.0.2','203.0.113.7','127.0.0.1') {Send-TestRequest $ip}
    if ($server.Pending) {throw 'unexpected request'}
    Send-TestRequest '172.20.10.4'
    $first=$server.Pending
    Send-TestRequest '172.20.10.4'
    Send-TestRequest '172.20.10.5'
    if (!$server.Decide($first.Id,$false,$false)) {throw 'deny'}
    Send-TestRequest '172.20.10.4'
    if ($server.Pending.Address -ne '172.20.10.5' -or $server.Decide($first.Id,$true,$true)) {throw 'stale decision'}
    if (!$server.Decide($server.Pending.Id,$true,$false) -or !(Test-Allowed '172.20.10.5') -or (Test-Path $dir)) {throw 'temporary decision persisted'}
    Send-TestRequest '172.20.10.6'
    if (!$server.Decide($server.Pending.Id,$true,$true) -or $server.Pending) {throw 'save'}
    if (!$server.RequireCode -or $server.Subnets -ne '172.20.10.6/32') {throw 'wrong scope'}
} finally {$server.Dispose()}
$server=New-TestListener
try {
    if (!(Test-Allowed '172.20.10.6') -or (Test-Allowed '172.20.10.5') -or (Test-Allowed '172.20.10.4')) {throw 'restart'}
    $server.SetSubnets('')
    if (Test-Allowed '172.20.10.6') {throw 'revoke'}
    'PASS queue, deny, stale ID, temporary allow, persistent /32, restart and revoke'
} finally {$server.Dispose()}
