# 掌上工厂 · FactoryPad

手机打开浏览器，就能看家里电脑上的工厂、拖动地图、铺传送带虚影和框选蓝图。放大后点开机器，可以改配方、接红绿线、设信号条件和安排机器人送取物品。换一台电脑，也可以用键盘和鼠标操作同一个游戏窗口。

**适用范围**是 Windows x64 主机、《异星工厂》2.1、单人存档和可信的家庭局域网。《太空时代》可选。主机要保持登录，游戏要放在前台。网页传画面和操作，声音仍在主机播放。

[下载 Windows 免安装程序](https://github.com/EarthBugs/factorio-factory-pad/releases/latest/download/FactoryPad.exe) · [查看发布文件](https://github.com/EarthBugs/factorio-factory-pad/releases/latest) · [English](#english)

## 第一次连接

1. 在运行游戏的电脑上打开「模组 → 安装」，搜索 `FactoryPad` 或「掌上工厂」，安装并启用。也可以从发布页下载 `factory-pad_0.1.0.zip`，原样放到 `%APPDATA%\Factorio\mods`，两种方式任选一种。
2. 退出游戏，双击 **FactoryPad.exe**。只有主机要下载这个文件，手机和另一台电脑都用浏览器。程序不需要管理员权限，不会代改游戏设置或防火墙。
3. 点「启动异星工厂」。Steam 若询问启动参数，核对是 `--enable-lua-udp 34871`。在游戏里载入单人存档，保持游戏窗口在前台。习惯从 Steam 直接启动的玩家，也可以自己在游戏启动选项里填上这个参数。
4. 主机和手机连到同一个家庭网络。用系统相机扫描程序里的二维码，或在浏览器里输入程序显示的网址，再填 8 位配对码。电脑默认使用键鼠，手机默认使用触屏。一次只能有一台设备控制。

模组负责读取游戏中的可建物品和移动地图视角。配套程序负责提供网页、传游戏窗口画面和发送键鼠操作。两者通过[游戏提供的本机通信接口](https://lua-api.factorio.com/latest/classes/LuaHelpers.html#send_udp)联系。单独安装模组不会启动网页。Windows 程序自带运行环境，下载后即可打开，当前版本没有数字签名。

## 手机上的操作

连好后点「打开地图」。缩小时是原版的色块地图，放大到有实时视野的区域就能看到机器。地图、建筑和机器面板都由主机上的游戏直接绘制。网页在画面外加了一排适合手指点的立体方按钮。第一次可以找块空地试放一个钢箱虚影，再点撤销、重做。右上角可以切换铺满和完整画面、全屏、画质、放大镜、长按时间和控制方式。

| 想做什么 | 怎样操作 |
| --- | --- |
| 看别处 | 直接单指拖动。拿着建筑、蓝图或拆除工具也可以平移 |
| 放大和缩小 | 两指捏合，或点左侧的加减号 |
| 放一个虚影 | 点「建造」，搜索名称或物品 ID，选好后轻点地图 |
| 连续放置 | 手指停住约 0.35 秒后再拖。需要转向时点「旋转」 |
| 用原版物品框 | 点「建造 → 原版 E」，再点游戏中的图标 |
| 复制或剪切 | 点工具，长按后拖出选区，松开，再轻点目标位置。剪切会处理原位置的建筑 |
| 再次粘贴 | 点「粘贴」，轻点地图。使用游戏自己的剪贴板 |
| 拆除 | 先点下方「拆除」，出现红框后轻点，或长按拖动框选。虚影会消失，实体按游戏规则标记拆除。点「取消」退出 |
| 取消、撤销、重做 | 「取消」放下手中工具。「撤销」「重做」调用原版操作记录 |

手机当前专注地图、建造和机器管理，尚无角色和载具摇杆。原版的视野、放置、建造机器人和物品供应要求仍然适用。贴着地图边缘或要点原版界面时，建议切换到完整画面。

### 改机器和信号网络

1. 点「取消」放下工具，再点机器或箱子。打开的是游戏自己的面板。直接点配方、物品槽或复选框即可操作。横屏一般能同时看到机器和信号设置。竖屏时可以左右拖动面板，捏合缩放只会改变面板在手机上的大小。找不到弹窗时点右上角的完整画面按钮。
2. 要接线，先回到地图，点右侧的「红线」或「绿线」，依次点两个接线端，最后点「取消」。点开机器，在「信号连接」中选择输入、输出和条件。信号种类和可用选项由这台机器决定。
3. 例如设置「铁板 < 42」，勾选「启用条件」，选铁板信号和小于号。点右侧常量框，在原版弹窗中选中数字输入框，点工具栏「数值」，键入 42 后点「写入」，再点原版确认按钮。数字键盘会替换当前框里的值。
4. 点左边的物品，再点目标槽，即可申请物品。点「放下」清空手中工具。「右键」「中键」「上滚」「下滚」作用于下一次点到的位置。「Ctrl」和「Shift」可以和鼠标按钮组合，使用一次后自动松开。点「返回」关掉最上层面板。

[原版远程视图](https://www.factorio.com/blog/post/fff-380)会把送取物品交给当地的建设机器人。没有可用机器人、材料或覆盖范围时，待办标记会保留。要取走箱子里的物品，空手点那格物品，看到红叉就表示取出指令已发出。要取消一个待送请求，先点「右键」，再点有请求的格子。

## 电脑上的操作

在浏览器里使用游戏原来的左右键、中键、滚轮、键盘和组合键。M 打开地图，E 打开物品栏，Ctrl+C/X/V、Ctrl+Z/Y 和 Alt+D 沿用原版默认键位。手机工具栏也按这组默认键位操作。修改过游戏快捷键的玩家请先核对设置。

浏览器或系统占用的组合键可能无法传给游戏。全屏时按 Esc 可能会先退出浏览器全屏，可以从右上角菜单点「发送 Esc」。网页不转发主机系统快捷键，也不读写系统剪贴板。

## 连接不上时

- **打不开网页**。先确认主机选的是手机所在网络的网卡，网址包含端口 `34870`。避开访客网络和设备隔离。若 Windows 询问是否允许网络访问，先核对程序和网络，只考虑自己信任的专用网络。
- **一直等待游戏**。检查是否启用了模组、用了启动参数并载入单人存档。在聊天框输入 `/factory-pad` 可以查看提示。已在运行的普通游戏需要保存、退出，再从配套程序启动。
- **画面暂停或变黑**。主机锁屏、远程桌面断开、最小化或切到其他程序都会影响画面和输入。恢复本机桌面，把游戏放回前台，优先试窗口模式。若打开了暂停菜单，可点「返回游戏」。
- **操作有延迟**。先切到「流畅」，再试试把主机游戏窗口缩到 1440 × 900。串流使用连续 JPEG 图片，复杂画面需要较多局域网带宽。
- **想让其他设备接手**。网页右上角点「断开连接」，或在主机点「更换配对码」。后者会立即撤销旧配对。关闭配套程序会停止共享，游戏继续运行。

## 网络和隐私

仅用于可信局域网。网页使用 HTTP 和 WebSocket 明文传输。配对码能限制谁可以连接，不能给网络流量加密。不要在公用 Wi-Fi 上使用，也不要把端口转发到公网。二维码里有本次连接的密钥，不要公开截图。获得控制权的设备可以在游戏里执行操作，包括改变存档内容。

网页只监听选中的私网 IPv4 地址和本机回环地址，默认 TCP 34870。游戏 UDP 34871 只用于本机。程序只采集通过进程和端口检查的游戏客户区，切走时停止发送新画面。操作需要游戏取得焦点，点击和拖动会移动主机的鼠标指针。断线会松开远程按键，已完成的游戏操作不会自动回滚。

## English

FactoryPad connects a phone or another computer to your running single-player Factorio 2.1 game on a Windows x64 PC. Space Age is optional. Use a trusted home LAN. The web interface supports English and Chinese. The item picker follows the game's language.

1. Install and enable **FactoryPad** in the in-game mod browser, or put the release ZIP in the game's mods folder. Exit Factorio.
2. On the gaming PC, download and run [FactoryPad.exe](https://github.com/EarthBugs/factorio-factory-pad/releases/latest/download/FactoryPad.exe). Click the amber launch button or start the game with `--enable-lua-udp 34871`. Load a single-player save. Keep the PC unlocked and the game in the foreground.
3. Scan the QR code or open the displayed address and enter the eight-digit code. No phone app is required. The host streams video only. One device can control the game at a time.
4. On touch, tap to enter map view. Drag to pan, pinch to zoom, tap for left click, or hold for 350 ms before dragging to build or select. The toolbar has map, build, rotate, copy, cut, paste, deconstruct, undo, redo and clear. Deconstruction requires the red tool. Desktop uses the game's keyboard and mouse controls, subject to browser shortcuts.

Zoom from the original map into live radar coverage. Clear the cursor and tap a machine to open its own panel. Drag or pinch to move and magnify the panel locally. Use the full image button to find off-centre popups. Pick a recipe, configure circuit conditions or use the ghost picker to request items. Construction robots handle delivery and removal under the [normal remote view rules](https://www.factorio.com/blog/post/fff-380).

Choose a red or green wire on the map, tap both endpoints, then clear the tool. In the machine panel, tap a number field before using the keypad. Write the value and confirm in the game. Right click, middle click, wheel and modifier buttons apply to the next target only. The Back button closes a panel. Touch does not currently drive a vehicle or move the character.

HTTP and WebSocket traffic is unencrypted. Do not expose the service to the internet or share pairing codes. The Windows app is self-contained and unsigned. Remote input moves the host pointer. Close the companion to stop sharing. This is an independent project, unaffiliated with Wube Software.

## 开发

代码分为 `mod/`（游戏模组）、`host/`（Windows 配套程序）和 `web/`（浏览器界面）。构建、测试和后续开发见 [TESTING.md](TESTING.md)。本项目使用 [MIT 许可](LICENSE)，第三方许可可在主机程序「关于」中查看。
