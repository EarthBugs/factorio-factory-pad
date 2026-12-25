# Included in the standalone script. Only Setup-FactoryPad.cmd is needed to
# reach these pages. Console automation and sign-in mode skip them entirely.
function Show-PadPage([string]$Title) {
    if (![Console]::IsOutputRedirected) {Clear-Host}
    Write-Host (Get-PadText '掌上工厂 @VERSION@' 'FactoryPad @VERSION@') -ForegroundColor Yellow
    Write-Host (Get-PadText '本脚本可以帮助你安装掌上工厂的 Windows 启动器' 'Set up the FactoryPad Windows helper on this PC.')
    Write-Host '==========================================='
    Write-Host $Title -ForegroundColor Cyan
}
function Read-PadKey([string]$Allowed) {
    while ($true) {
        if ([Console]::IsInputRedirected) {
            $inputChar=[Console]::Read()
            if ($inputChar -lt 0) {throw 'Input closed.'}
            $key=[char]$inputChar
        } else {
            $key=[Console]::ReadKey($true).KeyChar
        }
        $letter=([string]$key).ToUpperInvariant()
        if ($Allowed.Contains($letter)) {return $letter}
    }
}
function Wait-PadPage {
    Write-Host (Get-PadText '按空格继续' 'Press Space to continue.')
    $null=Read-PadKey ' '
}
function Test-PadConfirmation {
    Write-Host (Get-PadText 'Y. 确认    N. 返回' 'Y. Confirm    N. Back') -ForegroundColor Yellow
    return (Read-PadKey 'YN') -eq 'Y'
}
function Get-PadNetworkRank([string]$Ip) {
    if ($Ip.StartsWith('192.168.')) {return 1}
    if ($Ip.StartsWith('10.')) {return 2}
    return 3
}
function Get-PadRecommendation($Networks) {
    if (!$Networks.Count) {return}
    try {
        if (!('FactoryPad.Setup.LanProbe' -as [type])) {
            # @LANPROBE@
        }
        $addresses=[string[]]@($Networks | ForEach-Object {$_.Address})
        $reachable=[FactoryPad.Setup.LanProbe]::Check($addresses)
        $best=4
        $winner=$null
        for ($i=0; $i -lt $addresses.Count; $i++) {
            $rank=Get-PadNetworkRank $addresses[$i]
            if ($reachable[$i] -and $rank -lt $best) {
                $best=$rank
                $winner=$addresses[$i]
            }
        }
        return $winner
    } catch {
        # A restricted or offline PC can still serve the local network.
        return $null
    }
}
function Select-PadNetwork([string]$SavedAddress) {
    $title=Get-PadText '3. 请选择你的局域网' '3. Choose your local network'
    Show-PadPage $title
    $nets=@(Get-PadNetwork | Sort-Object Main -Descending)
    Write-Host (Get-PadText '正在从各网卡 ping 223.5.5.5 和 baidu.com，检查网络连通性…' 'Checking each adapter by pinging 223.5.5.5 and baidu.com…')
    $recommended=Get-PadRecommendation $nets
    $nets+=[pscustomobject]@{Address='127.0.0.1';Name=(Get-PadText '仅本机，手机无法访问' 'This PC only, no phone access')}
    $page=0
    do {
        Show-PadPage $title
        Write-Host (Get-PadText '按数字键选择与手机同一路由器的 Wi-Fi 或以太网。有线连接也可以。' 'Press the number for the Wi-Fi or Ethernet network shared with your phone.')
        Write-Host (Get-PadText '只在可信的局域网使用。网页采用明文传输。' 'Use a trusted LAN. HTTP is unencrypted.')
        if (!$recommended) {Write-Host (Get-PadText '未测到外网响应，仍可手动选择局域网。' 'No ping replies. You can still select your LAN.')}
        if ($SavedAddress) {Write-Host (Get-PadText "上次使用 $SavedAddress" "Previously used $SavedAddress")}
        $end=[Math]::Min($page+9,$nets.Count)
        $valid='Q'
        for ($i=$page; $i -lt $end; $i++) {
            $number=$i-$page+1
            $valid+=[string]$number
            $mark=if ($nets[$i].Address -eq $recommended) {Get-PadText '（推荐）' ' (recommended)'} else {''}
            Write-Host ('{0}. {1,-16} {2}{3}' -f $number,$nets[$i].Address,$nets[$i].Name,$mark)
        }
        if ($page -gt 0) {Write-Host (Get-PadText 'P. 上一页' 'P. Previous');$valid+='P'}
        if ($end -lt $nets.Count) {Write-Host (Get-PadText 'N. 下一页' 'N. Next');$valid+='N'}
        Write-Host (Get-PadText 'Q. 返回' 'Q. Back')
        $choice=Read-PadKey $valid
        if ($choice -eq 'Q') {return}
        if ($choice -eq 'P') {$page-=9}
        elseif ($choice -eq 'N') {$page+=9}
        else {return $nets[$page+[int]$choice-1].Address}
    } while ($true)
}
function Get-PadGameFile([string]$InputPath) {
    $path=[Environment]::ExpandEnvironmentVariables($InputPath.Trim().Trim('"'))
    if ($path -notmatch '^(?:[a-z]:[\\/]|\\\\[^\\]+\\[^\\]+\\)') {return}
    $item=Get-Item -LiteralPath $path -ErrorAction SilentlyContinue
    if ($item -is [IO.DirectoryInfo]) {
        foreach ($relative in 'factorio.exe','bin\x64\factorio.exe') {
            $candidate=Join-Path $item.FullName $relative
            if (Test-Path -LiteralPath $candidate -PathType Leaf) {
                $item=Get-Item -LiteralPath $candidate
                break
            }
        }
    }
    if ($item -is [IO.FileInfo] -and $item.Name -ieq 'factorio.exe' -and
        $item.VersionInfo.ProductName -eq 'Factorio') {return $item.FullName}
}
function Read-PadGameFile {
    while ($true) {
        Write-Host (Get-PadText '粘贴 factorio.exe 的完整路径或所在文件夹，然后按回车。输入 Q 回车返回。' 'Paste the full path to factorio.exe or its folder, then press Enter. Type Q and Enter to go back.')
        $answer=Read-Host (Get-PadText '游戏路径' 'Game path')
        if ($answer -eq 'Q') {return}
        try {
            $file=Get-PadGameFile $answer
            if ($file) {return $file}
        } catch {Write-Host $_.Exception.Message}
        Write-Host (Get-PadText '找不到有效的 factorio.exe。请检查路径，例如 D:\Factorio\bin\x64\factorio.exe。' 'Cannot find a valid factorio.exe. Check the path, e.g. D:\Factorio\bin\x64\factorio.exe.') -ForegroundColor Yellow
    }
}
function Get-PadModsFolder([string]$Exe) {
    $folder=[IO.Path]::GetDirectoryName($Exe)
    $bin=[IO.Path]::GetDirectoryName($folder)
    $root=if ([IO.Path]::GetFileName($bin) -eq 'bin') {[IO.Path]::GetDirectoryName($bin)} else {$folder}
    $locations=@($root,$folder,(Join-Path $env:APPDATA 'Factorio'))
    $logs=foreach ($dir in $locations | Select-Object -Unique) {
        $path=Join-Path $dir 'factorio-current.log'
        if (Test-Path -LiteralPath $path -PathType Leaf) {Get-Item -LiteralPath $path}
    }
    foreach ($log in $logs | Sort-Object LastWriteTimeUtc -Descending) {
        try {
            $lines=(Get-Content -LiteralPath $log.FullName -Encoding UTF8 -TotalCount 80) -join [Environment]::NewLine
        } catch {continue}
        $lines=$lines.Replace('/','\')
        # Multiple installations can share a PC. Reject another copy's log.
        if ($lines -match '(?im)Program arguments:\s*"([^"]+)"') {
            if ($Matches[1] -ne $Exe) {continue}
        } elseif ($lines -match '(?im)Binaries path:\s*([^\r\n]+)') {
            if ($Matches[1].Trim() -notin @($folder,$bin)) {continue}
        } elseif ($log.DirectoryName -notin @($root,$folder)) {continue}
        if ($lines -match '(?im)Program arguments:.*--mod-directory\b') {
            throw (Get-PadText '检测到自定义 --mod-directory。请手动把模组 ZIP 复制到指定目录，返回选 A。' 'Custom --mod-directory detected. Copy the mod ZIP there manually and choose A.')
        }
        if ($lines -notmatch '(?im)Write data path:\s*([^\r\n]+)') {continue}
        $dir=($Matches[1] -replace '\s+\[[^\]]*MB\]\s*$','').Trim().Trim('"')
        if ($dir -notmatch '^(?:[a-z]:\\|\\\\[^\\]+\\[^\\]+\\)' -or !(Test-Path -LiteralPath $dir -PathType Container)) {continue}
        $data=Get-Item -LiteralPath $dir
        if ($data.FullName -eq $data.Root.FullName) {continue}
        return Join-Path $data.FullName 'mods'
    }
    throw (Get-PadText '找不到与这个游戏匹配的 factorio-current.log 或有效的 Write data path。请先用这个程序运行游戏到主菜单，退出后再输入路径。' 'No matching factorio-current.log with a valid Write data path. Run this copy to the main menu, quit and retry.')
}
function Install-PadMod {
    $name='factory-pad_@VERSION@.zip'
    $source=Join-Path $PSScriptRoot $name
    if (!(Test-Path -LiteralPath $source -PathType Leaf) -or (Get-FileHash -LiteralPath $source).Hash -ne '@MODHASH@') {
        throw (Get-PadText "请完整解压同一版本的 Windows 压缩包。缺少或损坏的文件为 $name" "Extract the entire matching Windows ZIP. Missing or invalid file: $name")
    }
    while ($true) {
        Show-PadPage (Get-PadText '1. 安装游戏模组' '1. Install the game mod')
        $file=Read-PadGameFile
        if (!$file) {return $false}
        try {
            $mods=Get-PadModsFolder $file
            $target=Join-Path $mods $name
            if (Test-Path -LiteralPath $mods) {
                $item=Get-Item -LiteralPath $mods -Force
                if (!$item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {throw "Invalid folder: $mods"}
            }
            Write-Host (Get-PadText '根据游戏日志找到模组目录。将创建缺少的目录并复制模组到' 'The game log points to this location. Create any missing mods folder and copy the mod to')
            Write-Host $target -ForegroundColor Yellow
            if (Test-Path -LiteralPath $target) {
                $old=Get-Item -LiteralPath $target -Force
                if ($old.PSIsContainer -or ($old.Attributes -band [IO.FileAttributes]::ReparsePoint)) {throw "Invalid file: $target"}
                if ((Get-FileHash -LiteralPath $target).Hash -eq '@MODHASH@') {
                    $script:GamePath=$file
                    return $true
                }
                throw (Get-PadText '同名文件内容不同，已保留。请核对模组目录及版本。' 'A different file has the same name. Check your mod directory and version.')
            }
            if (!(Test-PadConfirmation)) {continue}
            $null=[IO.Directory]::CreateDirectory($mods)
            $staged=Join-Path $mods ('.factory-pad-'+[guid]::NewGuid().ToString('N')+'.tmp')
            try {
                [IO.File]::Copy($source,$staged,$false)
                if ((Get-FileHash -LiteralPath $staged).Hash -ne '@MODHASH@') {throw 'Copy verification failed.'}
                [IO.File]::Move($staged,$target)
            } finally {
                if ([IO.File]::Exists($staged)) {[IO.File]::Delete($staged)}
            }
            $script:GamePath=$file
            Show-PadPage (Get-PadText '模组复制成功' 'Game mod copied')
            Write-Host $target
            Write-Host (Get-PadText '下次启动后，在「模组 → 管理」确认掌上工厂已启用。' 'On next launch, check that FactoryPad is enabled in Mods → Manage.')
            Wait-PadPage
            return $true
        } catch {
            Write-Host $_.Exception.Message -ForegroundColor Yellow
            Wait-PadPage
        }
    }
}

function New-PadGameShortcut([string]$File) {
    $dir=[IO.Path]::GetDirectoryName($File)
    $path=Join-Path $dir '异星工厂（掌上工厂）.lnk'
    $exists=Test-Path -LiteralPath $path
    if ($exists -and ((Get-Item -LiteralPath $path -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {throw "Invalid shortcut: $path"}
    $shortcut=(New-Object -ComObject WScript.Shell).CreateShortcut($path)
    $option="--enable-lua-udp $GamePort"
    if ($exists -and ($shortcut.TargetPath -ine $File -or $shortcut.Arguments -ne $option)) {
        throw (Get-PadText '已有同名快捷方式，请先检查该文件。' 'A different shortcut already uses this name.')
    }
    if (!$exists) {
        $shortcut.TargetPath=$File
        $shortcut.Arguments=$option
        $shortcut.WorkingDirectory=$dir
        $shortcut.Save()
    }
    return $path
}
function Show-PadLaunchGuide {
    Show-PadPage (Get-PadText '启动器已安装，正在后台待命。你平时如何打开游戏？' 'Helper installed and waiting. How do you normally start Factorio?')
    Write-Host (Get-PadText 'A. 从 Steam 启动' 'A. Through Steam')
    Write-Host (Get-PadText 'B. 直接运行 factorio.exe' 'B. Run factorio.exe directly')
    $steam=(Read-PadKey 'AB') -eq 'A'
    $shortcut=$null
    if (!$steam) {
        Show-PadPage (Get-PadText '在 factorio.exe 旁创建「异星工厂（掌上工厂）」快捷方式？' 'Create a FactoryPad game shortcut next to factorio.exe?')
        Write-Host "--enable-lua-udp $GamePort"
        Write-Host (Get-PadText 'Y. 创建    N. 自行添加启动参数' 'Y. Create    N. I will add the option myself')
        if ((Read-PadKey 'YN') -eq 'Y') {
            $file=$GamePath
            while (!$shortcut) {
                if (!$file) {$file=Read-PadGameFile}
                if (!$file) {break}
                try {$shortcut=New-PadGameShortcut $file}
                catch {
                    Write-Host $_.Exception.Message -ForegroundColor Yellow
                    Write-Host (Get-PadText '请确认目录允许写入。也可输入 Q 返回，手动添加参数。' 'Check write access or type Q to set the option manually.')
                    $file=$null
                }
            }
        }
    }
    Show-PadPage (Get-PadText '安装成功 · 后台工具已启动' 'Installed · The helper is running')
    Write-Host (Get-PadText '当前Windows用户登录后会自动待命，本次无须重新登录。网页共享需要在游戏里点左上角掌上工厂开启。' 'Ready now and whenever this Windows user signs in. Click FactoryPad at the top left in the game to start web sharing.')
    if ($shortcut) {
        Write-Host (Get-PadText '以后用这个快捷方式启动游戏' 'Start Factorio with this shortcut')
        Write-Host $shortcut -ForegroundColor Yellow
    } else {
        if ($steam) {
            Write-Host
            Write-Host (Get-PadText '########还剩一项设置就可以开玩了！########' '######## One last setting before you play! ########') -ForegroundColor Yellow
            Write-Host
            Write-Host (Get-PadText 'Steam 库 → 右键《异星工厂》→ 属性 → 通用 → 启动选项' 'Steam Library → right-click Factorio → Properties → General → Launch Options')
            Write-Host (Get-PadText '如果启动选项是空的，那就直接把下一行复制粘贴进去，如果已有同样内容就跳过这一步；如果已有其他内容，就空一格再追加' 'If Launch Options is empty, paste the next line. If it is already there, skip this step. Otherwise add a space after your existing options and paste the line.')
        } else {
            Write-Host (Get-PadText '右键游戏快捷方式 → 属性 → 快捷方式 → 目标，在程序路径的引号外添加参数。' 'Open your game shortcut → Properties → Shortcut → Target. Add the option outside the quotes.')
            Write-Host (Get-PadText '复制下一行。保留原有内容，空一格再追加，已有相同参数就跳过。' 'Copy the next line. Append it after a space, keeping existing options. Add it only once.')
        }
        Write-Host "--enable-lua-udp $GamePort" -ForegroundColor Yellow
    }
    Write-Host (Get-PadText '如果现在还开着游戏，先保存并完全退出再启动游戏，进入单人存档，点击左上角「掌上工厂」。' 'If the game is open, save and quit first. Start Factorio, load a single-player save and click FactoryPad at the top left.')
    Write-Host (Get-PadText '看到「正在共享」后，用手机扫码或在局域网设备上打开以下地址即可远程游玩。需要按提示输入配对码。' 'When sharing is active, scan the QR code or open this URL on your LAN. Enter the pairing code if prompted.')
    Write-Host "http://${Address}:$Port/" -ForegroundColor Green
    Write-Host (Get-PadText '可以关闭此窗口了，以后如要更新或修复或卸载，再次运行本脚本即可。' 'You can close this window now. Run Setup again to update, repair or uninstall.')
    Wait-PadPage
}
function Get-PadRunningGame {
    Get-Process -Name factorio -ErrorAction SilentlyContinue | Where-Object {$_.SessionId -eq [Diagnostics.Process]::GetCurrentProcess().SessionId}
}
function Wait-PadGameExit {
    if (!(Get-PadRunningGame)) {return $true}
    Show-PadPage (Get-PadText '游戏正在运行，请先保存并退出游戏。' 'Factorio is running. Please save and quit the game.')
    Write-Host (Get-PadText '退出后会自动带参数重新启动游戏并开启本次共享。按 Q 返回。' 'After you quit, Setup will launch Factorio with the required option and share this session. Q to go back.')
    while (Get-PadRunningGame) {
        if ([Console]::KeyAvailable -and ([string][Console]::ReadKey($true).KeyChar) -eq 'Q') {return $false}
        Start-Sleep -Milliseconds 300
    }
    return $true
}
# Keep checking the game even while the user edits subnet exemptions.
function Read-PadTemporaryCommand($Session) {
    $ranges=$null
    $displayed=$null
    while ($true) {
        if (Get-PadRunningGame) {
            $Session.Seen=$true
            $Session.MissingSince=$null
            if ($Session.Reporter -and $Session.Timer.ElapsedMilliseconds -ge $Session.NextReport) {
                $Session.Reporter.ReportTemporary($Session.HostServer)
                if ($Session.Reporter.StopRequested) {return 'Q'}
                $Session.NextReport=$Session.Timer.ElapsedMilliseconds+500
            }
        } elseif ($Session.Seen) {
            if (!$Session.MissingSince) {$Session.MissingSince=[Diagnostics.Stopwatch]::StartNew()}
            if ($Session.MissingSince.Elapsed.TotalSeconds -gt 2) {return 'Q'}
        } elseif ($Session.Timer.Elapsed.TotalSeconds -gt 120) {
            throw (Get-PadText '等待游戏启动超时。请检查 Steam 是否在等待确认。' 'Game startup timed out. Check for a Steam prompt.')
        }
        if ($null -eq $ranges -and $Session.HostServer) {
            $request=$Session.HostServer.Pending
            if ($displayed -and (!$request -or $request.Id -ne $displayed.Id)) {return 'refresh'}
            if (!$displayed -and $request) {
                $displayed=$request
                Write-Host ((Get-PadText '网段外访问请求  ' 'Access request from outside your subnet  ')+$request.Address) -ForegroundColor Yellow
                Write-Host (Get-PadText 'A 仅本次允许此 IP（请对方刷新网页） · D 拒绝。只接受你认识的设备。' 'A Allow this IP for this session (ask them to refresh) · D Deny. Only allow trusted devices.')
            }
        }
        while ([Console]::KeyAvailable) {
            $key=[Console]::ReadKey($true)
            $letter=([string]$key.KeyChar).ToUpperInvariant()
            if ($letter -eq 'Q') {return 'Q'}
            if ($null -eq $ranges) {
                if ($displayed -and $letter -in @('A','D')) {
                    if (!$Session.HostServer.Decide($displayed.Id,($letter -eq 'A'),$false)) {
                        $Session.Notice=Get-PadText '请求已失效或临时名额已满。' 'Request expired or session list full.'
                    } elseif ($letter -eq 'A') {
                        $Session.Notice=$displayed.Address+(Get-PadText ' 已允许本次访问，请刷新网页。' ' allowed for this session. Refresh the page.')
                    } else {
                        $Session.Notice=$displayed.Address+(Get-PadText ' 已拒绝。' ' denied.')
                    }
                    return 'refresh'
                }
                if ('PBR'.Contains($letter)) {return $letter}
                if ($letter -ne 'N') {continue}
                Show-PadPage (Get-PadText '设置网段豁免' 'Subnet exemptions')
                Write-Host (Get-PadText '输入私有网段，如 172.16.0.0/16。多个用逗号隔开，留空清除。回车保存，Esc 返回，Q 停止共享。' 'Enter private subnets, e.g. 172.16.0.0/16. Commas separate entries. Empty clears. Enter saves, Esc cancels, Q stops sharing.')
                $ranges=''
            } elseif ($key.Key -eq 'Escape') {
                return 'cancel'
            } elseif ($key.Key -eq 'Enter') {
                return 'N '+$ranges
            } elseif ($key.Key -eq 'Backspace' -and $ranges.Length) {
                $ranges=$ranges.Substring(0,$ranges.Length-1)
                [Console]::Write("`b `b")
            } elseif (![char]::IsControl($key.KeyChar) -and $ranges.Length -lt 512) {
                $ranges+=$letter
                [Console]::Write($letter)
            }
        }
        Start-Sleep -Milliseconds 100
    }
}
function Invoke-PadSetup {
    while ($true) {
        $state=Get-PadHelperState
        $previous=$state.Previous
        Show-PadPage (Get-PadText '0. 你是要安装本工具还是卸载？（直接在键盘上按 A 或 B）' '0. Install or uninstall? Press A or B. No Enter needed.')
        if ($state.Paths.Count) {
            Write-Host (Get-PadText "A. 更新或修复（当前版本 $($state.Version)）" "A. Update or repair (installed version $($state.Version))")
        } else {Write-Host (Get-PadText 'A. 安装' 'A. Install')}
        Write-Host (Get-PadText 'B. 卸载' 'B. Uninstall')
        Write-Host (Get-PadText 'Q. 退出' 'Q. Quit')
        $choice=Read-PadKey 'ABQ'
        if ($choice -eq 'Q') {return}
        if ($choice -eq 'B') {
            Show-PadPage (Get-PadText '卸载 Windows 启动器' 'Uninstall the Windows helper')
            if (Uninstall-PadHelper) {Wait-PadPage;return}
            if (!$state.Paths.Count) {Wait-PadPage}
            continue
        }
        Show-PadPage (Get-PadText '1. 你有没有在游戏内模组浏览器中安装本模组？' '1. Have you installed FactoryPad in the game?')
        Write-Host (Get-PadText '如果你是正版，建议在游戏主页点「模组 → 安装」，搜索 FactoryPad 或「掌上工厂」。' 'For a licensed copy, open Mods → Install on the main menu and search for FactoryPad.')
        Write-Host (Get-PadText 'A. 安装了' 'A. Already installed')
        Write-Host (Get-PadText 'B. 没有，我是盗版（需要手动安装模组的玩家也选此项）' 'B. No, install the bundled mod for me')
        Write-Host (Get-PadText 'Q. 返回' 'Q. Back')
        $choice=Read-PadKey 'ABQ'
        if ($choice -eq 'Q') {continue}
        if ($choice -eq 'B' -and !(Install-PadMod)) {continue}
        Show-PadPage (Get-PadText '2. 你想临时使用，还是安装开机启动脚本？' '2. Share once or install the sign-in helper?')
        Write-Host (Get-PadText 'A. 临时使用。每次都要运行这个向导，退出游戏后自动结束共享。' 'A. Share once. Run Setup each time. Sharing ends when Factorio exits.')
        Write-Host (Get-PadText 'B. 安装开机启动脚本。当前 Windows 用户登录后自动待命，游戏里点按钮才开启共享。' 'B. Install for this Windows user. Starts at sign-in and waits for the in-game button.')
        Write-Host (Get-PadText '   需要在你的 %LOCALAPPDATA%\FactoryPad 路径下保存一个开机启动的脚本，但它很小，几乎不占用资源，也不会拖慢系统速度，后续你可以再运行本脚本来卸载它。' '   Setup saves a small sign-in script in %LOCALAPPDATA%\FactoryPad. It uses very few resources while waiting. Run Setup again to uninstall it.')
        Write-Host (Get-PadText 'Q. 返回主菜单' 'Q. Main menu')
        $mode=Read-PadKey 'ABQ'
        if ($mode -eq 'Q') {continue}
        $saved=$null
        if ($previous -and $mode -eq 'B') {
            $saved=$previous.Address
            $script:Port=$previous.Port
            $script:GamePort=$previous.GamePort
        }
        if ($saved -and (Test-PadSavedNetwork $saved)) {
            Show-PadPage (Get-PadText '3. 请选择你的局域网' '3. Choose your local network')
            Write-Host (Get-PadText "A. 沿用上次的网络 $saved    B. 重新选择" "A. Keep $saved    B. Select another network")
            if ((Read-PadKey 'AB') -eq 'A') {$script:Address=$saved}
            else {$script:Address=$null}
        }
        if (!$Address) {$script:Address=Select-PadNetwork $saved}
        if (!$Address) {continue}
        if ($mode -eq 'A') {
            if (!$GamePath) {
                $running=Get-PadRunningGame | Select-Object -First 1
                if ($running -and $running.Path) {$script:GamePath=Get-PadGameFile $running.Path}
            }
            if (Wait-PadGameExit) {return 'temporary'}
            $script:Address=$null
            continue
        }
        while ($Address) {
            Show-PadPage (Get-PadText '4. 确认安装或更新' '4. Confirm installation or update')
            if (Install-PadHelper) {Show-PadLaunchGuide;return}
            $script:Address=Select-PadNetwork $saved
        }
    }
}
