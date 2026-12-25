#Requires -Version 7.2
[CmdletBinding()]
param([string]$Playwright,[string]$Address='127.0.0.1',[string]$LiveFixture,[switch]$Machines,[switch]$DataOnly,[switch]$Phone,
      [switch]$Pocket,[ValidateRange(1024,65535)][int]$WebPort=34870,
      [ValidateRange(1024,65535)][int]$GamePort=34871)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
Get-Command node -ErrorAction Stop | Out-Null
$env:FP_BIND=$Address
$env:FP_WEB_PORT=[string]$WebPort
$env:FP_GAME_PORT=[string]$GamePort
if($Pocket){
    if($Machines -or $Phone){throw 'Choose the full -Pocket suite or a single case.'}
    $DataOnly=$true
    $profileDir=if($GamePort -eq 34871){'pocket-base'}else{"pocket-base-$GamePort"}
    if(!$LiveFixture){$LiveFixture=Join-Path $root "agent\temp\$profileDir\script-output\fixture.json"}
}
$env:FP_EXE=if(!$DataOnly){(Resolve-Path -LiteralPath (Join-Path $root 'dist\FactoryPad.exe')).Path}else{$null}
$env:FP_PS1=if($DataOnly){(Resolve-Path -LiteralPath (Join-Path $root 'dist\Start-FactoryPad.ps1')).Path}else{$null}
if($Playwright){$env:FP_PLAYWRIGHT=(Resolve-Path -LiteralPath $Playwright).Path}
if($LiveFixture){$env:FP_FIXTURE=(Resolve-Path -LiteralPath $LiveFixture).Path}
if(($Phone -or $Machines) -and !$LiveFixture){throw 'Pass -LiveFixture for the disposable base scenario.'}
if ($Machines -and ($DataOnly -or $Phone)) {throw 'The native panel test needs the Windows app.'}
$cases=if($Pocket){@('pairing','simple-pc','plans','paste','quickbar','networks','picker','mobile','drawers','panels','logic','feedback','live','workshop-ui')}elseif($Machines){@('machine')}elseif($Phone){@('mobile')}elseif($LiveFixture){@('live')}elseif($DataOnly){@('gestures.test','access','pairing')}else{@('gestures.test','access','pairing','layout')}
if (!$LiveFixture) { $cases += 'paste-layout' }
if ($Pocket) { $cases += 'rail-ui','plan-guides','connection-guides','background' }
Push-Location $root
try{
    foreach($case in $cases){
        node ".\tests\$case.mjs"
        if($LASTEXITCODE -ne 0){throw "Browser test failed ($case)"}
    }
}finally{Pop-Location}
