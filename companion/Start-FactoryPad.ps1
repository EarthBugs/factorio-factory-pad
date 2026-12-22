#Requires -Version 5.1
<#
FactoryPad @VERSION@ | 掌上工厂 | MIT
https://github.com/EarthBugs/factorio-factory-pad
Run the built Start-FactoryPad.ps1 with Windows PowerShell. This file contains
the complete host and browser UI. Simple mode never captures video. Desktop
streaming is opt-in and uses only the game window. It installs nothing and does not
change firewall rules, script execution policy, game files or Steam options.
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
    [switch]$Standby,
    [switch]$Console
)
$ErrorActionPreference='Stop'
$zh=[Globalization.CultureInfo]::CurrentUICulture.TwoLetterISOLanguageName -eq 'zh'
function Get-PadText([string]$Chinese,[string]$English) {
    if ($zh) { return $Chinese }
    return $English
}
if (!$Console -and !$Standby) {
    Write-Host '可选服务 · 输入 I 或运行 Setup-FactoryPad.cmd 安装登录启动器，以后在游戏内点「掌上工厂」开启或停止共享。不安装也能直接使用。' -ForegroundColor Yellow
    Write-Host "Steam 库 → 右键异星工厂 → 属性 → 通用 → 启动选项。保留原参数，空一格加上 --enable-lua-udp $GamePort 再重启游戏。"
    if (!$zh) {
        Write-Host 'Optional helper · Choose I or run Setup-FactoryPad.cmd to install a sign-in helper for the in-game FactoryPad button. Manual sharing needs no installation.'
        Write-Host "Steam Library → right-click Factorio → Properties → General → Launch Options. Append --enable-lua-udp $GamePort after a space and restart Factorio."
    }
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
function Start-PadGame {
    if (Get-Process -Name factorio -ErrorAction SilentlyContinue) {
        Write-Host (Get-PadText '游戏正在运行。如未启用 UDP，请自行保存并退出后再按 L。' 'Game already running. If UDP is off, save and exit before pressing L.')
        return
    }
    $path=$GamePath
    if (-not $path) {
        $candidates=@(
            (Join-Path ([Environment]::GetFolderPath('ProgramFilesX86')) 'Steam\steamapps\common\Factorio\bin\x64\factorio.exe'),
            (Join-Path ([Environment]::GetFolderPath('ProgramFiles')) 'Factorio\bin\x64\factorio.exe')
        )
        $path=$candidates | Where-Object {Test-Path -LiteralPath $_ -PathType Leaf} | Select-Object -First 1
    }
    if (-not $path -and -not $Console) {
        $path=(Read-Host (Get-PadText '请粘贴 factorio.exe 的完整路径' 'Paste the full path of factorio.exe')).Trim('"')
    }
    if (-not $path -or [IO.Path]::GetFileName($path) -ine 'factorio.exe' -or -not (Test-Path -LiteralPath $path -PathType Leaf)) {
        throw (Get-PadText '没有找到游戏，请使用 -GamePath 指定 factorio.exe。' 'Cannot find Factorio. Specify factorio.exe with -GamePath.')
    }
    $gameArgs=@('--enable-lua-udp',([string]$GamePort))
    if (!$GamePath -and $path -eq $candidates[0]) {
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
if (!$Standby -and !$Install -and ($LaunchOnly -or ($Launch -and !$Console -and !$Address -and !$PairingCode -and !$Background -and
    !$PSBoundParameters.ContainsKey('SubnetExemptions') -and (Test-PadRunning)))) {
    Start-PadGame
    return
}
if ($Standby -and !$Address) {throw 'Standby requires a local address.'}
if (!$Console -and !$Standby -and !$Launch -and !$Install -and !$Address) {
    $Install=(Read-Host '回车临时使用，输入 I 进入安装向导 / Enter for manual sharing, I for helper setup') -eq 'I'
}
if (-not $Address) {
    $nets=@(Get-PadNetwork | Sort-Object Main -Descending)
    $nets+=[pscustomobject]@{Address='127.0.0.1';Name=(Get-PadText '仅本机' 'Local only')}
    if ($Console) {$Address='127.0.0.1'}
    else {
        Write-Host 'FactoryPad @VERSION@  /  掌上工厂' -ForegroundColor Yellow
        Write-Host (Get-PadText '只在可信局域网使用。网页连接为明文，请勿转发端口。' 'Trusted LAN only. HTTP is unencrypted. Never forward this port.')
        for ($i=0;$i -lt $nets.Count;$i++) {
            Write-Host ('[{0}]  {1,-16} {2}' -f ($i+1),$nets[$i].Address,$nets[$i].Name)
        }
        $answer=Read-Host (Get-PadText '选择与手机同一网络的编号，回车选 1' 'Choose the network shared with the phone. Enter selects 1')
        if (-not $answer) {$answer='1'}
        if ($answer -notmatch '^\d+$' -or [int]$answer -lt 1 -or [int]$answer -gt $nets.Count) {throw 'Invalid network'}
        $Address=$nets[([int]$answer-1)].Address
    }
}
function Install-PadHelper {
    if ($Console -or $Standby) {throw 'Interactive setup only.'}
    $dir=Join-Path $env:LOCALAPPDATA 'FactoryPad'
    $dest=Join-Path $dir 'Start-FactoryPad.ps1'
    $link=Join-Path ([Environment]::GetFolderPath('Startup')) 'FactoryPad.lnk'
    $ip=[ipaddress]::Parse($Address)
    if ($ip.AddressFamily -ne 'InterNetwork' -or $ip.ToString() -ne $Address) {throw 'Invalid address'}
    Write-Host (Get-PadText '将复制脚本并创建当前用户的登录快捷方式。仅在游戏中开启共享后提供网页。不会修改 Steam、防火墙或系统服务。' 'Copy the script and create a sign-in shortcut for this user. Only the in-game switch opens the web port. Steam, firewall and system services stay unchanged.')
    Write-Host "$dest`n$link`n$Address  TCP $Port  UDP $GamePort"
    if ((Read-Host '确认安装或更新请输入 YES，其余输入取消 / Type YES to install or update. Anything else cancels') -ne 'YES') {return}
    if (!(Test-Path -LiteralPath $dir)) {$null=New-Item -ItemType Directory -Path $dir}
    if ($PSCommandPath -ine $dest) {Copy-Item -LiteralPath $PSCommandPath -Destination $dest -Force}
    $shortcut=(New-Object -ComObject WScript.Shell).CreateShortcut($link)
    $shortcut.TargetPath=Join-Path $PSHOME 'powershell.exe'
    $argsText='-NoProfile -WindowStyle Hidden -File "'+$dest+'" -Standby -Address '+$Address+' -Port '+$Port+' -GamePort '+$GamePort
    $shortcut.Arguments=$argsText
    $shortcut.WorkingDirectory=$dir
    $shortcut.Description='FactoryPad · In-game sharing helper'
    $shortcut.Save()
    Start-Process -FilePath $shortcut.TargetPath -ArgumentList $argsText -WorkingDirectory $dir -WindowStyle Hidden
    Write-Host (Get-PadText '已安装。请关闭其他共享窗口，在单人存档中点「掌上工厂」。更新后下次登录生效。' 'Installed. Close other sharing windows and click FactoryPad in a single-player save. Updates take effect at next sign-in.')
    return $true
}
if ($Install) {Install-PadHelper; return}
if (-not ('FactoryPad.Pocket.Server' -as [type])) {
    # @SOURCES@
}
function New-PadServer {
    $service=[FactoryPad.Pocket.Server]::new($GamePort,$PreferencesDirectory)
    # @BROWSER@
    return $service
}
if ($Standby) {
    $created=$false
    $guard=[Threading.Mutex]::new($true,"Local\FactoryPad-Standby-$GamePort",[ref]$created)
    if (!$created) {$guard.Dispose();return}
    $service=$null
    try {
        $watch=[FactoryPad.Pocket.Standby]::new($GamePort)
        $failed=$false
        while ($true) {
            $wanted=$watch.Step($service,$failed)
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
try {
    if ($PairingCode) {$service.SetRequired($PairingCode -eq 'On')}
    if ($Background) {$service.SetBackground($Background -eq 'On')}
    if ($PSBoundParameters.ContainsKey('SubnetExemptions')) {$service.SetSubnets($SubnetExemptions)}
    $service.Start($Address,$Port)
    $service.Announce=!$Console
    if ($Launch) {Start-PadGame}
    if (-not $Console) {
        Write-Host (Get-PadText '电脑启用掌上工厂模组，按 L 启动游戏，进入单人存档。' 'Enable FactoryPad, press L to launch Factorio, then load a single-player save.')
        Write-Host (Get-PadText '手机浏览器打开以下网址。保持此窗口开启。' 'Open this address on your phone and leave this window open.')
    }
    do {
        if ($Console) {
            $digits=if ($service.RequireCode) {$service.Code} else {''}
            [Console]::WriteLine((@{url=$service.Url;code=$digits;required=$service.RequireCode;subnetExemptions=$service.Subnets;allowBackground=$service.AllowBackground} | ConvertTo-Json -Compress))
            $cmd=[Console]::ReadLine()
        } else {
            if ($service.RequireCode) {
                Write-Host ('  '+$service.Url+'   '+(Get-PadText '配对码已开启  ' 'Pairing code on  ')+$service.Code) -ForegroundColor Green
            } else {
                Write-Host ('  '+$service.Url+'   '+(Get-PadText '免配对码，允许访问网页的设备都能连接' 'No code. Any device allowed to reach this page can connect.')) -ForegroundColor Yellow
            }
            if ($service.Peer) {Write-Host ('  '+$service.Peer)}
            if ($service.Subnets) {Write-Host ((Get-PadText '  网段豁免  ' '  Subnet exemptions  ')+$service.Subnets)}
            if ($service.AllowBackground) {
                Write-Host (Get-PadText '  锁屏或远程桌面断开后，简洁模式仍可连接和操作。串流暂停。' '  Simple mode stays available while locked or disconnected. Streaming pauses.') -ForegroundColor Yellow
            } else {
                Write-Host (Get-PadText '  锁屏或远程桌面断开后，暂停操作。' '  Control pauses while locked or disconnected.')
            }
            $cmd=Read-Host (Get-PadText 'L 启动游戏 · P 配对码 · N 网段豁免 · B 后台简洁模式 · R 换码 · Q 停止' 'L Launch / P Pairing / N Subnets / B Background simple mode / R New code / Q Quit')
            if ($cmd -eq 'L') {Start-PadGame}
            if ($cmd -eq 'I' -and (Install-PadHelper)) {break}
        }
        try {
            if ($cmd -eq 'N' -and !$Console) {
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
            Write-Warning ((Get-PadText '未能保存本机偏好。 ' 'Could not save local preferences. ')+$reason)
        }
    } while ($null -ne $cmd -and $cmd -notin @('Q','stop'))
} finally {
    $service.Dispose()
}
# @LICENSE@
