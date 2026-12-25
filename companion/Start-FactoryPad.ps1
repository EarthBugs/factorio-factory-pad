#Requires -Version 5.1
<#
FactoryPad @VERSION@ | 掌上工厂 | MITNC-1.1
https://github.com/EarthBugs/factorio-factory-pad
Open Setup-FactoryPad.cmd on Windows. This file contains the host and browser.
The wizard can copy the bundled mod after confirmation. Streaming is opt-in.
#>
[CmdletBinding()]
param(
    [string]$Address,
    [ValidateRange(1024,65535)][int]$Port=34870,
    [ValidateRange(1024,65535)][int]$GamePort=34871,
    [string]$GamePath,
    [string]$PreferencesDirectory,
    [ValidateSet('On','Off')][string]$PairingCode,
    [ValidateSet('On','Off')][string]$Background,
    [AllowEmptyString()][string]$SubnetExemptions,
    [switch]$Launch,
    [switch]$LaunchOnly,
    [switch]$Install,
    [switch]$Uninstall,
    [switch]$Standby,
    [switch]$LodReview,
    [switch]$Console
)
$ErrorActionPreference='Stop'
# Windows PowerShell 5.1 can report en-US for its host UI on a Chinese desktop.
$zh='zh' -in @([Globalization.CultureInfo]::CurrentUICulture.TwoLetterISOLanguageName,[Globalization.CultureInfo]::CurrentCulture.TwoLetterISOLanguageName)
function Get-PadText([string]$Chinese,[string]$English) {
    if ($zh) { return $Chinese }
    return $English
}
if ($PSVersionTable.PSEdition -ne 'Desktop') {
    throw (Get-PadText '请使用 Windows 自带的 Windows PowerShell 5.1 打开此脚本。' 'Open this file in Windows PowerShell 5.1 (powershell.exe).')
}
function Get-PadNetwork {
    $adapters=[Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()
    foreach ($nic in $adapters) {
        if ($nic.OperationalStatus -ne 'Up' -or $nic.NetworkInterfaceType -in @('Loopback','Tunnel')) {continue}
        $props=$nic.GetIPProperties()
        foreach ($ip in $props.UnicastAddresses) {
            if ($ip.Address.AddressFamily -ne 'InterNetwork') {continue}
            $addr=$ip.Address.IPAddressToString
            if ($addr -notmatch '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)') {continue}
            [pscustomobject]@{Address=$addr; Name=$nic.Name; Main=[int]($props.GatewayAddresses.Count -gt 0)}
        }
    }
}
function Test-PadSavedNetwork([string]$SavedAddress) {
    if ($SavedAddress -eq '127.0.0.1') {return $true}
    # Arrays have their own Address(int) member in Windows PowerShell.
    # Read each network's Address explicitly when reusing an installation.
    foreach ($network in Get-PadNetwork) {
        if ($network.Address -eq $SavedAddress) {return $true}
    }
    return $false
}
function Find-PadGame {
    $paths=@(
        (Join-Path ([Environment]::GetFolderPath('ProgramFilesX86')) 'Steam\steamapps\common\Factorio\bin\x64\factorio.exe'),
        (Join-Path ([Environment]::GetFolderPath('ProgramFiles')) 'Factorio\bin\x64\factorio.exe')
    )
    return $paths | Where-Object {Test-Path -LiteralPath $_ -PathType Leaf} | Select-Object -First 1
}
function Start-PadGame {
    if (Get-PadRunningGame) {
        Write-Host (Get-PadText '游戏正在运行。如未启用 UDP，请自行保存并退出后再按 L。' 'Game already running. If UDP is off, save and exit before pressing L.')
        return
    }
    $path=$GamePath
    if (-not $path) {
        $path=Find-PadGame
    }
    if (!$path -and !$Console) {
        $path=Read-PadGameFile
        if (!$path) {return}
    }
    if (-not $path -or [IO.Path]::GetFileName($path) -ine 'factorio.exe' -or -not (Test-Path -LiteralPath $path -PathType Leaf)) {
        throw (Get-PadText '没有找到游戏，请使用 -GamePath 指定 factorio.exe。' 'Cannot find Factorio. Specify factorio.exe with -GamePath.')
    }
    $gameArgs=@('--enable-lua-udp',([string]$GamePort))
    if ((!$GamePath -or $temporary) -and $path -like '*\Steam\steamapps\common\Factorio\bin\x64\factorio.exe') {
        $steam=Join-Path ([Environment]::GetFolderPath('ProgramFilesX86')) 'Steam\steam.exe'
        if (Test-Path -LiteralPath $steam -PathType Leaf) {
            $path=$steam
            $gameArgs=@('-applaunch','427520')+$gameArgs
        }
    }
    Start-Process -FilePath $path -WorkingDirectory (Split-Path -Parent $path) -ArgumentList $gameArgs -WindowStyle Normal
}
function Test-PadRunning {
    $helper=$null
    if ([Threading.Mutex]::TryOpenExisting("Local\FactoryPad-Standby-$GamePort",[ref]$helper)) {
        $helper.Dispose()
        return $true
    }
    $req=[Net.HttpWebRequest]::Create("http://127.0.0.1:$Port/review.js")
    $req.Proxy=$null
    $req.AllowAutoRedirect=$false
    $req.Timeout=1500
    $req.ReadWriteTimeout=1500
    $response=$null
    try {
        $response=$req.GetResponse()
        if ([int]$response.StatusCode -ne 200 -or $response.ContentLength -gt 524288) {return $false}
        $reader=[IO.StreamReader]::new($response.GetResponseStream())
        try {
            $buf=New-Object char[] 524288
            $n=$reader.ReadBlock($buf,0,$buf.Length)
            $body=[string]::new($buf,0,$n)
            return $body.Contains('draftApply') -and $body.Contains('draftBar')
        } finally {$reader.Dispose()}
    } catch {return $false}
    finally {if ($response) {$response.Close()}}
}
# @SETUP@
if ($Uninstall) {$null=Uninstall-PadHelper;return}
if (!$Standby -and !$Install -and ($LaunchOnly -or ($Launch -and !$Console -and !$Address -and !$PairingCode -and !$Background -and
    !$PSBoundParameters.ContainsKey('SubnetExemptions') -and (Test-PadRunning)))) {
    Start-PadGame
    return
}
if ($Standby -and !$Address) {throw 'Standby requires a local address.'}
$temporary=[bool]$LodReview
if ($LodReview -and (!$PreferencesDirectory -or !$GamePath -or $GamePort -eq 34871 -or $Port -eq 34870 -or $Launch -or $Install -or $Standby)) {throw 'Review needs isolated ports, preferences and an existing scenario.'}
if (!$LodReview -and !$Console -and !$Standby -and ($Install -or (!$Launch -and !$Address))) {
    if ((Invoke-PadSetup) -ne 'temporary') {return}
    $Launch=$true
    $temporary=$true
}
if (!$Address) {
    if ($Console) {$Address='127.0.0.1'}
    else {
        $Address=Select-PadNetwork
        if (!$Address) {return}
    }
}
if ($temporary) {
    Show-PadPage (Get-PadText '正在准备本次共享…' 'Preparing temporary sharing…')
    if (!$GamePath -and !(Find-PadGame)) {
        $GamePath=Read-PadGameFile
        if (!$GamePath) {return}
    }
}
if (-not ('FactoryPad.Pocket.Server' -as [type])) {
    # @SOURCES@
    [FactoryPad.Webp]::DirectoryPath=$PSScriptRoot
}
function New-PadServer {
    $service=[FactoryPad.Pocket.Server]::new($GamePort,$PreferencesDirectory,'@VERSION@')
    # @BROWSER@
    return $service
}
if ($Standby) {
    $created=$false
    $guard=[Threading.Mutex]::new($true,"Local\FactoryPad-Standby-$GamePort",[ref]$created)
    if (!$created) {$guard.Dispose();return}
    $service=$null
    try {
        $watch=[FactoryPad.Pocket.Standby]::new($GamePort,'@VERSION@')
        $failed=$false
        while ($true) {
            $manual=$null
            if ([Threading.Mutex]::TryOpenExisting("Local\FactoryPad-Manual-$GamePort",[ref]$manual)) {
                $manual.Dispose()
                $wanted=$false
            } else {
                $wanted=$watch.Step($service,$failed)
            }
            $failed=$false
            if ($wanted -and !$service) {
                $service=New-PadServer
                try {$service.Start($Address,$Port);$failed=$false}
                catch {$service.Dispose();$service=$null;$failed=$true}
            } elseif (!$wanted -and $service) {
                $service.Dispose();$service=$null
            }
            Start-Sleep -Milliseconds 500
        }
    } finally {
        if ($service) {$service.Dispose()}
        $guard.ReleaseMutex();$guard.Dispose()
    }
    return
}
$service=New-PadServer
$manual=$null
try {
    if ($temporary) {
        $created=$false
        $manual=[Threading.Mutex]::new($false,"Local\FactoryPad-Manual-$GamePort",[ref]$created)
        if (!$created) {throw (Get-PadText '已有临时共享，请先在原窗口按 Q。' 'Press Q in the existing temporary session first.')}
        # Give an installed standby helper time to relinquish its listener.
        Start-Sleep -Milliseconds 1100
    }
    if ($PairingCode) {$service.SetRequired($PairingCode -eq 'On')}
    if ($Background) {$service.SetBackground($Background -eq 'On')}
    if ($PSBoundParameters.ContainsKey('SubnetExemptions')) {$service.SetSubnets($SubnetExemptions)}
    $service.Start($Address,$Port)
    $service.Announce=!$Console
    if ($Launch) {Start-PadGame}
    $sessionState=@{Seen=$false;Timer=[Diagnostics.Stopwatch]::StartNew();MissingSince=$null}
    if ($temporary) {
        $sessionState.Reporter=[FactoryPad.Pocket.Standby]::new($GamePort,'@VERSION@')
        $sessionState.HostServer=$service
        $sessionState.NextReport=0
    }
    $problem=$null
    do {
        if ($Console) {
            $digits=if ($service.RequireCode) {$service.Code} else {''}
            [Console]::WriteLine((@{url=$service.Url;code=$digits;required=$service.RequireCode;subnetExemptions=$service.Subnets;allowBackground=$service.AllowBackground} | ConvertTo-Json -Compress))
            $cmd=[Console]::ReadLine()
        } else {
            Show-PadPage (Get-PadText '网页共享已开启' 'Web sharing is active')
            Write-Host (Get-PadText '进入单人存档后，用同一局域网的设备打开以下地址。游玩期间请保持此窗口开启。' 'Load a single-player save, then open this URL on your LAN. Keep this window open while playing.')
            if ($problem) {Write-Host $problem -ForegroundColor Yellow;$problem=$null}
            if ($service.RequireCode) {
                Write-Host ('  '+$service.Url+'   '+(Get-PadText '配对码已开启  ' 'Pairing code on  ')+$service.Code) -ForegroundColor Green
            } else {
                Write-Host ('  '+$service.Url+'   '+(Get-PadText '免配对码，允许访问网页的设备都能连接' 'No code. Any device allowed to reach this page can connect.')) -ForegroundColor Yellow
            }
            if ($service.Peer) {Write-Host ('  '+$service.Peer)}
            if ($LodReview) {Write-Host ("LOD  "+$service.Url+"?lod=1") -ForegroundColor Cyan}
            if ($service.Subnets) {Write-Host ((Get-PadText '  网段豁免  ' '  Subnet exemptions  ')+$service.Subnets)}
            if ($service.AllowBackground) {
                Write-Host (Get-PadText '  锁屏或远程桌面断开后，简洁模式仍可连接和操作。串流暂停。' '  Simple mode stays available while locked or disconnected. Streaming pauses.') -ForegroundColor Yellow
            } else {
                Write-Host (Get-PadText '  锁屏或远程桌面断开后，暂停操作。' '  Control pauses while locked or disconnected.')
            }
            Write-Host (Get-PadText 'P 配对码开关 · N 网段豁免 · B 后台简洁模式 · R 换码 · Q 停止共享' 'P Pairing / N Subnets / B Background simple mode / R New code / Q Stop sharing')
            if (!$temporary) {
                Write-Host (Get-PadText 'L 启动游戏' 'L Start Factorio')
                $cmd=Read-PadKey 'PNBRQL'
                if ($cmd -eq 'L') {Start-PadGame}
            } else {
                Write-Host (Get-PadText '退出游戏也会结束本次共享。' 'Sharing also stops when you exit Factorio.')
                if ($sessionState.Notice) {Write-Host $sessionState.Notice -ForegroundColor Cyan;$sessionState.Notice=$null}
                Write-Host (Get-PadText '正在检测网段外访问请求。' 'Watching for access requests from other subnets.')
                $cmd=Read-PadTemporaryCommand $sessionState
            }
        }
        try {
            if ($cmd -eq 'N' -and !$Console) {
                Show-PadPage (Get-PadText '设置网段豁免' 'Subnet exemptions')
                $ranges=Read-Host (Get-PadText '输入完整豁免列表，多个网段用逗号隔开，留空清除全部，例如 172.16.0.0/16' 'Enter the full list of private IPv4 CIDRs, separated by commas. Leave empty to clear. Example 172.16.0.0/16')
                $service.SetSubnets($ranges)
            }
            if ($cmd -like 'N *') {$service.SetSubnets($cmd.Substring(2))}
            if ($cmd -eq 'P') {$service.SetRequired(!$service.RequireCode)}
            if ($cmd -eq 'B') {$service.SetBackground(!$service.AllowBackground)}
            if ($cmd -in @('R','reset')) {
                if (!$service.RequireCode) {$service.SetRequired($true)} else {$service.Revoke()}
            }
        } catch {
            $reason=if ($_.Exception.InnerException -is [ArgumentException]) {
                Get-PadText '请输入有效的私有 IPv4 网段，例如 172.16.0.0/16。' 'Enter valid private IPv4 subnets, for example 172.16.0.0/16.'
            } else {$_.Exception.Message}
            $problem=((Get-PadText '未能保存本机偏好。 ' 'Could not save local preferences. ')+$reason)
            if ($Console) {Write-Warning $problem}
        }
    } while ($null -ne $cmd -and $cmd -notin @('Q','stop'))
} finally {
    $service.Dispose()
    if ($manual) {$manual.Dispose()}
}
# @LICENSE@
