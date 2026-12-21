#Requires -Version 7.2
[CmdletBinding()]
param([string]$Playwright,[string]$Address='127.0.0.1',[string]$LiveFixture,[switch]$Machines)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
Get-Command node -ErrorAction Stop | Out-Null
$env:FP_BIND=$Address
$env:FP_EXE=(Resolve-Path -LiteralPath (Join-Path $root 'dist\FactoryPad.exe')).Path
if($Playwright){$env:FP_PLAYWRIGHT=(Resolve-Path -LiteralPath $Playwright).Path}
if($LiveFixture){$env:FP_FIXTURE=(Resolve-Path -LiteralPath $LiveFixture).Path}
if($Machines -and !$LiveFixture){throw 'Pass -LiveFixture for the disposable base scenario.'}
$cases=if($Machines){@('machine')}elseif($LiveFixture){@('live')}else{@('gestures.test','access','layout')}
Push-Location $root
try{
    foreach($case in $cases){
        node ".\tests\$case.mjs"
        if($LASTEXITCODE -ne 0){throw "Browser test failed ($case)"}
    }
}finally{Pop-Location}
