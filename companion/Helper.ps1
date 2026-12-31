# Embedded in Start-FactoryPad.ps1 at build time. Paths are local to the
# signed-in user. Never follow a shortcut to decide what to remove or launch.
function Get-PadHelperFiles {
    $dir=Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'FactoryPad'
    $link=Join-Path ([Environment]::GetFolderPath('Startup')) 'FactoryPad.lnk'
    return [pscustomobject]@{Dir=$dir;Script=(Join-Path $dir 'Start-FactoryPad.ps1');Link=$link;Codec=(Join-Path $dir 'FactoryPad-webp.dll');SignIn=(Join-Path $dir 'FactoryPad-SignIn.exe')}
}
function Get-PadHelperState {
    $files=Get-PadHelperFiles
    $version=$null
    $options=$null
    $previous=$null
    $paths=@()
    foreach ($path in $files.Dir,$files.Script,$files.Link,$files.Codec,$files.SignIn) {
        if (!(Test-Path -LiteralPath $path)) {continue}
        $item=Get-Item -LiteralPath $path -Force
        if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $item.PSIsContainer -ne ($path -eq $files.Dir)) {
            throw (Get-PadText "路径异常，未更改 $path" "Unexpected path. Left unchanged: $path")
        }
        if ($path -eq $files.Dir) {continue}
        $paths+=$path
        if ($path -eq $files.SignIn) {
            if ((Get-FileHash -LiteralPath $path).Hash -ne '@SIGNINHASH@') {throw "Unknown sign-in launcher. Kept $path"}
            continue
        }
        if ($path -eq $files.Codec) {
            if ((Get-FileHash -LiteralPath $path).Hash -ne '188ACFF0CE3DF371CC665ACEB5DB12A76AB26C5BAD717977A96E38C9BFEAC141') {throw "Unknown codec. Kept $path"}
            continue
        }
        if ($path -eq $files.Script) {
            $header=Get-Content -LiteralPath $path -TotalCount 4 -Encoding UTF8
            if ($header[2] -notmatch '^FactoryPad (\d+\.\d+\.\d+) \|' -or
                $header[3] -ne 'https://github.com/EarthBugs/factorio-factory-pad') {
                throw (Get-PadText "无法确认是掌上工厂脚本，已保留 $path" "Unrecognized script. Kept $path")
            }
            $version=$Matches[1]
        } else {
            $link=(New-Object -ComObject WScript.Shell).CreateShortcut($path)
            $pattern='^-NoProfile -WindowStyle Hidden -File "'+[regex]::Escape($files.Script)+'" -Standby -Address ([0-9.]+) -Port (\d+) -GamePort (\d+)$'
            if ($link.TargetPath -ieq $files.SignIn) {
                $pattern='^([0-9.]+) (\d+) (\d+)$'
            } elseif ($link.TargetPath -ine (Join-Path $PSHOME 'powershell.exe')) {
                throw (Get-PadText "同名快捷方式不属于本启动器，已保留 $path" "Unrecognized shortcut. Kept $path")
            }
            if ($link.Arguments -notmatch $pattern) {
                throw (Get-PadText "同名快捷方式不属于本启动器，已保留 $path" "Unrecognized shortcut. Kept $path")
            }
            $options=$link.Arguments
            $previous=[pscustomobject]@{Address=$Matches[1];Port=[int]$Matches[2];GamePort=[int]$Matches[3]}
        }
    }
    return [pscustomobject]@{Files=$files;Paths=$paths;Version=$version;Previous=$previous;Options=$options}
}
function Stop-PadHelper($State) {
    # Match the full executable, session and installed -Standby command. In
    # particular, never terminate a manual host, the installer or the game.
    $exe=Join-Path $PSHOME 'powershell.exe'
    $session=[Diagnostics.Process]::GetCurrentProcess().SessionId
    $pattern='^(?:"'+[regex]::Escape($exe)+'"|'+[regex]::Escape($exe)+')\s+-NoProfile -WindowStyle Hidden -File "'+
        [regex]::Escape($State.Files.Script)+'" -Standby -Address [0-9.]+ -Port \d+ -GamePort \d+$'
    foreach ($row in Get-CimInstance Win32_Process -Filter "Name='powershell.exe' AND SessionId=$session") {
        if ($row.ProcessId -eq $PID -or $row.ExecutablePath -ine $exe -or !$row.CommandLine -or $row.CommandLine.Trim() -notmatch $pattern) {continue}
        $proc=Get-Process -Id $row.ProcessId -ErrorAction SilentlyContinue
        if (!$proc -or $proc.Path -ine $exe -or [math]::Abs(($proc.StartTime-$row.CreationDate).TotalMilliseconds) -gt 2) {continue}
        if (!$proc.HasExited) {
            $proc.Kill()
            if (!$proc.WaitForExit(6000)) {throw (Get-PadText '旧启动器未退出，未替换文件。' 'The previous helper is still running. Files unchanged.')}
        }
    }
}
function Uninstall-PadHelper {
    if ($Console -or $Standby) {throw 'Interactive setup only.'}
    $old=Get-PadHelperState
    if (!$old.Paths.Count) {Write-Host (Get-PadText '没有安装登录启动器。' 'No sign-in helper installed.');return}
    Write-Host (Get-PadText '卸载将停止后台启动器，断开正在共享的设备，并仅删除下列文件。模组、存档、下载文件、配对与网段偏好和 Steam 参数均保留。' 'Uninstall stops the helper, disconnects sharing and removes only these files. Your mod, saves, downloads, preferences and Steam options stay in place.')
    foreach ($path in $old.Paths) {Write-Host $path}
    if (!(Test-PadConfirmation)) {return}
    $verified=Get-PadHelperState
    if (($old.Paths -join '|') -ne ($verified.Paths -join '|') -or $old.Options -ne $verified.Options -or $old.Version -ne $verified.Version) {throw 'Setup changed. Please retry.'}
    Stop-PadHelper $verified
    foreach ($path in $verified.Files.Link,$verified.Files.Script,$verified.Files.Codec,$verified.Files.SignIn) {
        if ($verified.Paths -contains $path) {Remove-Item -LiteralPath $path -ErrorAction Stop}
    }
    Show-PadPage (Get-PadText '已卸载登录启动器' 'Sign-in helper removed')
    Write-Host (Get-PadText '如需完全停用，请在游戏里禁用掌上工厂。Steam 用户可移除掌上工厂的启动参数，直接运行游戏的玩家可移除自己创建的游戏快捷方式。' 'To stop using FactoryPad, disable the mod and remove its Steam launch option or the optional game shortcut.')
    return $true
}
function Start-PadInstalled($Files,$Options,$UdpPort) {
    $proc=Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -ArgumentList $Options -WorkingDirectory $Files.Dir -WindowStyle Hidden -PassThru
    for ($i=0;$i -lt 80;$i++) {
        if ($proc.WaitForExit(150)) {break}
        $guard=$null
        if ([Threading.Mutex]::TryOpenExisting("Local\FactoryPad-Standby-$UdpPort",[ref]$guard)) {
            $guard.Dispose()
            if (!$proc.WaitForExit(350)) {return}
            break
        }
    }
    throw (Get-PadText '启动器未能正常启动。请检查游戏端口是否已被其他启动器使用，再运行 Setup-FactoryPad.cmd 修复。' 'Helper did not start. Check for other helpers on the game port and run Setup-FactoryPad.cmd to repair.')
}
function Install-PadHelper {
    if ($Console -or $Standby) {throw 'Interactive setup only.'}
    $old=Get-PadHelperState
    $files=$old.Files
    $dir=$files.Dir
    $dest=$files.Script
    $link=$files.Link
    $launcher=Join-Path $PSScriptRoot 'FactoryPad-SignIn.exe'
    if (!(Test-Path -LiteralPath $launcher -PathType Leaf) -or (Get-FileHash -LiteralPath $launcher).Hash -ne '@SIGNINHASH@') {
        throw (Get-PadText '请完整解压 Windows 安装包，保留 FactoryPad-SignIn.exe。' 'Extract the complete Windows ZIP including FactoryPad-SignIn.exe.')
    }
    $ip=[ipaddress]::Parse($Address)
    if ($ip.AddressFamily -ne 'InterNetwork' -or $ip.ToString() -ne $Address) {throw 'Invalid address'}
    if ($old.Version -and [version]$old.Version -gt [version]'@VERSION@') {
        throw (Get-PadText '已安装了更新的启动器，无需降级。要修复它，请从 GitHub 下载最新版 Windows 压缩包。' 'A newer helper is already installed. For repairs, download the latest Windows ZIP from GitHub.')
    }
    if ($old.Paths.Count) {
        Write-Host (Get-PadText '更新或修复会断开共享并重启本启动器，保留配对和网段设置。重新开启共享后刷新网页。以后通常只需在游戏中更新模组。' 'Update or repair restarts the helper and disconnects sharing. Pairing and networks are kept. Share again and refresh your browser. Normally you only need to update the mod in Factorio.')
    }
    Write-Host (Get-PadText '安装后本脚本将在当前 Windows 用户登录时自动启动。只有在游戏内开启共享才开放网页。不会修改 Steam、防火墙或系统服务。' 'After installation this script starts when the current Windows user signs in. Sharing opens the web page on request. Steam, firewall and system services stay unchanged.')
    Write-Host (Get-PadText '以后双击同一个 Setup-FactoryPad.cmd，按 B 即可卸载。安装完成后立即待命，无需重新登录。' 'The helper starts immediately. To uninstall later, open Setup-FactoryPad.cmd again and press B.')
    Write-Host "$dest`n$link`n$Address  TCP $Port  UDP $GamePort"
    if (!(Test-PadConfirmation)) {return}
    $verified=Get-PadHelperState
    if (($old.Paths -join '|') -ne ($verified.Paths -join '|') -or $old.Options -ne $verified.Options -or $old.Version -ne $verified.Version) {throw 'Setup changed. Please retry.'}
    if ($old.Paths.Count) {Stop-PadHelper $old}
    if (!(Test-Path -LiteralPath $dir)) {$null=New-Item -ItemType Directory -Path $dir}
    if ($launcher -ine $files.SignIn) {Copy-Item -LiteralPath $launcher -Destination $files.SignIn -Force}
    if ($PSCommandPath -ine $dest) {Copy-Item -LiteralPath $PSCommandPath -Destination $dest -Force}
    $source=Join-Path $PSScriptRoot 'FactoryPad-webp.dll'
    if ($source -ine $files.Codec -and (Test-Path -LiteralPath $source) -and
        (Get-FileHash -LiteralPath $source).Hash -eq '188ACFF0CE3DF371CC665ACEB5DB12A76AB26C5BAD717977A96E38C9BFEAC141') {
        Copy-Item -LiteralPath $source -Destination $files.Codec -Force
    }
    $argsText='-NoProfile -WindowStyle Hidden -File "'+$dest+'" -Standby -Address '+$Address+' -Port '+$Port+' -GamePort '+$GamePort
    $loginArgs="$Address $Port $GamePort"
    if ($verified.Options -ne $loginArgs) {
        $shortcut=(New-Object -ComObject WScript.Shell).CreateShortcut($link)
        $shortcut.TargetPath=$files.SignIn
        $shortcut.Arguments=$loginArgs
        $shortcut.WorkingDirectory=$dir
        $shortcut.Description='FactoryPad · In-game sharing helper'
        $shortcut.Save()
    }
    Start-PadInstalled $files $argsText $GamePort
    return $true
}
