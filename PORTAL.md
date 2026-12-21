# FactoryPad · 掌上工厂

[下载 Windows 主机程序 / Download the Windows companion](https://github.com/EarthBugs/factorio-factory-pad/releases/latest/download/FactoryPad.exe) · [使用说明和源码 / Setup and source](https://github.com/EarthBugs/factorio-factory-pad)

手机打开浏览器，就能在局域网里看正在运行的工厂，拖动地图、放置虚影、框选复制和拆除。缩小看原版色块地图，放大看有视野的工厂实景。点开机器能改配方、设信号和安排物品送取。也可以在另一台电脑上使用键盘和鼠标，操作同一个游戏窗口。

**本模组需要 Windows x64 主机程序，当前只支持单人存档。** 兼容《异星工厂》2.1，《太空时代》可选。手机不用安装 App。

1. 在游戏里安装并启用 FactoryPad，退出游戏。
2. 在运行游戏的电脑上下载并打开上面的 FactoryPad.exe，点「启动异星工厂」。也可以手动给游戏添加启动参数 `--enable-lua-udp 34871`。
3. 载入单人存档。用手机扫描主机程序里的二维码，或在同一局域网的浏览器输入网址和配对码。保持游戏在前台。
4. 点「打开地图」。单指拖动平移，两指缩放。点「建造」选物品，轻点放虚影，长按再拖动可以连续放置或框选。拆除前请先点红色的「拆除」。工具栏还提供旋转、复制、剪切、粘贴、撤销和重做。
5. 空手点机器或箱子打开原版面板。拖动和捏合可以看清小格子，右键和组合键只对下次点击生效。地图右边的红线、绿线用来接电路。点两个端点后放下工具，再点机器修改信号条件。远程送取物品遵循原版的机器人规则。

使用原版默认快捷键。当前触屏模式不提供角色和载具移动。程序通过 HTTP 和 WebSocket 传输游戏窗口画面与输入，不传声音。请只在可信的家庭网络使用，勿向公网开放或分享配对码。关闭主机程序即可停止共享。游戏内输入 `/factory-pad` 可查看连接提示。

## English

Use your phone or a second PC to control the running game in a browser. Zoom from the original map into live view. Place ghosts, drag to build, copy, cut, paste, deconstruct, undo and redo. Desktop browsers forward keyboard and mouse input. Touch controls cover remote view, building and machine management.

**Single-player Factorio 2.1 on a Windows x64 host. The companion app is required.** Space Age is optional. Install the mod, exit the game, then run [FactoryPad.exe](https://github.com/EarthBugs/factorio-factory-pad/releases/latest/download/FactoryPad.exe) on your gaming PC. Launch Factorio from the app or add `--enable-lua-udp 34871`. Load a save and leave the game in the foreground. Scan the QR code or enter the address and pairing code on another device. No mobile app is needed.

Drag to pan, pinch to zoom, tap for left click, or hold for 350 ms before dragging to paint or select. Arm the red tool before deconstruction. Use default game bindings. Browser shortcuts may take precedence. Audio stays on the host.

Tap a machine with an empty cursor. Pan and pinch to see the native panel. Change recipes, wire red and green connections and set signal conditions with the keypad. Construction robots deliver and remove inventory items. Right click and modifiers apply to the next tap. Touch does not yet control walking or driving.

Use a trusted LAN only. HTTP and WebSocket traffic is unencrypted. Never forward the port to the internet or share your pairing code. Closing the companion ends sharing. Independent project, unaffiliated with Wube Software.
