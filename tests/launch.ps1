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

# Mock every installation side effect. Never write a shortcut or a local
# application directory, and never start a helper from this test.
$script:reply='no'
$script:events=[Collections.Generic.List[string]]::new()
function Read-Host {param($Prompt) if($Prompt -notmatch 'YES'){throw 'unexpected prompt'};return $reply}
function New-Item {param($ItemType,$Path) $events.Add('mkdir')}
function Copy-Item {
    param($LiteralPath,$Destination,[switch]$Force)
    if ((Resolve-Path $LiteralPath).Path -ne (Resolve-Path $file).Path) {throw 'invalid copy source'}
    $events.Add('copy')
}
function New-Object {
    param($ComObject)
    if($ComObject -ne 'WScript.Shell'){throw 'unexpected COM object'}
    $fake=[pscustomobject]@{}
    $fake | Add-Member -MemberType ScriptMethod -Name CreateShortcut -Value {
        param($link)
        if($link -ne (Join-Path ([Environment]::GetFolderPath('Startup')) 'FactoryPad.lnk')){throw 'incorrect shortcut path'}
        $stub=[pscustomobject]@{TargetPath='';Arguments='';WorkingDirectory='';Description=''}
        $stub | Add-Member -MemberType ScriptMethod -Name Save -Value {
            if ($this.Arguments -notmatch '-Standby -Address 127.0.0.1 -Port 34946 -GamePort 34875$'){throw 'wrong shortcut arguments'}
            $events.Add('save')
        }
        return $stub
    }
    return $fake
}
function Start-Process {
    param($FilePath,$WorkingDirectory,$ArgumentList,$WindowStyle)
    if (($ArgumentList -notmatch '-Standby') -or $WindowStyle -ne 'Hidden') {throw 'incorrect helper launch'}
    $events.Add('start')
}
$options=@{Install=$true;Address='127.0.0.1';Port=34946;GamePort=34875}
& $file @options
if ($events.Count -ne 0) {throw 'installation after cancel'}
$script:reply='YES'
$null=& $file @options
if (($events -join ',') -notmatch '^(mkdir,)?copy,save,start$'){throw "missing installation step: $events"}
Write-Output 'PASS cancellation and confirmed setup using mocks only'
