# FactoryPad · 掌上工厂

[Windows 合集 / Windows bundle](https://github.com/EarthBugs/factorio-factory-pad/releases/download/v0.2.0/FactoryPad-Windows_0.2.0.zip) · [只下载脚本 / Host script](https://github.com/EarthBugs/factorio-factory-pad/releases/download/v0.2.0/Start-FactoryPad.ps1) · [桌面版 / Desktop app](https://github.com/EarthBugs/factorio-factory-pad/releases/download/v0.2.0/FactoryPad.exe) · [说明和源码 / Setup and source](https://github.com/EarthBugs/factorio-factory-pad)

在同一局域网用手机或电脑浏览器操作正在运行的工厂。支持 Factorio 2.1 单人模式，《太空时代》可选。手机无需安装应用。**游戏电脑还要运行 Windows 脚本或桌面版。**

- 手机自动进入简洁模式，电脑可选简洁模式或串流模式。单指平移，双指缩放，视角独立于电脑。平时只读游戏数据，远处显示原版色块，近处按视野绘制地形、设备、虚影和电线，也能看见两侧料道上的物品移动和停下。
- 点顶栏切换已解锁的星球或己方太空平台，按警报定位，打开 ALT 查看内容。可选显示飞行中的机器人。物品图标优先从游戏电脑本地读取。
- 点电线杆看保障、发电和蓄电，选铜线调整接线。点红、绿线旁的 ⓘ 可以分开看两张网的信号。机械臂支持 Bob 的抓放设置。手里或传送带上的物品可标记给建造机器人取走。
- 上拉底部抽屉，直接使用游戏快捷栏。翻页、选物品和清空普通格与游戏同步。
- 长按沿途选格，轻点加选，长按减选。复制、剪切、升级和拆除也支持八点框选。点详情看数量和升级目标。复制选区可保存到背包或多层蓝图簿。取用时可以预览、移动、旋转，确认后才粘贴。
- 空手点设备或虚影打开抽屉，可以选配方、安排机器人送取物品、接红绿线，分别设置信号连接和物流连接。请求物品按游戏分类，可输入精确数量或范围。支持请求箱、机器人指令平台、运算器和扬声器等设备。点料槽可看物流库存和供应。点另一台机器原地切换，移动地图会保留抽屉，横屏滑回第一栏后右拖可收起。
- 横屏时工具栏在右侧，展开可查看统计、管理科研队列。网络面板可查看信号、物流库存、供应和缺口。

## 连接方法

可选的游戏内启动方式需先在 Steam 库右键异星工厂 → 属性 → 通用 → 启动选项，保留已有内容，空一格追加 `--enable-lua-udp 34871` 并重启游戏。运行脚本，输入 `I`，选择网卡，输入 `YES` 才会安装当前用户的登录启动器。关闭其他共享工具。进入单人存档点「掌上工厂」，扫码并按提示配对。点「停止共享」关闭网页。手动共享不需要安装启动器。

1. 启用模组并退出游戏。在游戏电脑上下载 `Start-FactoryPad.ps1`，用 Windows PowerShell 5.1 运行。在脚本所在目录执行 `powershell.exe -NoProfile -File .\Start-FactoryPad.ps1`。选家庭网络，按 `L` 回车，载入单人存档。也可以自己加启动参数 `--enable-lua-udp 34871`。
2. 保持脚本开启，在手机打开显示的网址，按提示连接。默认需要配对码。按 `P` 回车或在存档内的每位玩家模组设置中切换，电脑会记住。按 `N` 或修改游戏中的「局域网网段豁免」可以添加额外的私有 IPv4 网段。设备仍按配对码设置连接。按 `R` 回车断开并启用新码，按 `Q` 回车结束共享。
3. 电脑简洁模式用 `WASD` 或左键拖动平移，滚轮缩放，右键开始选格，随后左键加选、右键减选。`Esc` 逐层返回。串流模式使用原版键鼠。脚本和桌面版都提供这两种模式，桌面版 `FactoryPad.exe` 还可在手机上手动开启原版画面。两个工具只开一个。

电脑需保持唤醒和登录，游戏不能暂停。锁屏或断开远程桌面后，简洁模式默认仍可操作和重连，配对码与网段限制照旧。按 `B` 回车或在桌面版里可关闭这项功能。串流在锁屏时暂停。只在自己信任的局域网内使用。连接使用明文 HTTP，配对码和二维码请保密。一次只允许一台设备控制。手机暂不提供走路或开车。

## English

Use a phone or another computer on the same LAN to operate a running factory. **Single-player Factorio 2.1 with a Windows host script or desktop app.** Space Age is optional. No phone app required.

- Touch-only devices enter Simple mode automatically. Pan and pinch independently of the PC camera. Up close, the browser draws visible terrain, machines, wires, ghosts and moving items on both belt lanes using game data. Zoom out to see Factorio's chart.
- Switch between unlocked planets and friendly platforms, locate alerts, toggle ALT overlays or show flying robots. Item icons come from the host's local game files when available.
- Select a power pole for satisfaction, production and storage. Connect copper wires and inspect red and green networks by port. Set pickup and drop positions with Bob's Adjustable Inserters, or mark hand and belt items for robot collection.
- Pull up the tool drawer to use and edit the top row of the in-game quickbar. Page changes and item filters are shared with Factorio.
- Select individual tiles or adjust a box with eight handles. Review counts and upgrade targets, then copy, cut, upgrade or remove. Save to the backpack or nested blueprint books. Preview, move and rotate before pasting.
- Open machine and ghost drawers to edit recipes, request items, connect wires and set independent circuit and logistic conditions. Select items by in-game group and enter exact counts or ranges. Configure roboports, combinators and speakers. Tap a slot for stock and supply. Tap another machine to switch the open drawer in place. Swipe right from the first column in landscape to close it.
- Inspect signals, logistics stock, supply and request gaps. Check production statistics or edit the research queue from the tool drawer on the right in landscape.

Enable the mod and exit Factorio. On the gaming PC, run the [host script](https://github.com/EarthBugs/factorio-factory-pad/releases/download/v0.2.0/Start-FactoryPad.ps1) with Windows PowerShell 5.1. Choose your LAN and press `L` then Enter, or start the game with `--enable-lua-udp 34871`. Load a single-player save. Open the displayed URL on your phone and enter the code if prompted. Leave the host running. Press `P` or use per-player mod settings in game to toggle pairing. Press `N` or use **LAN subnet exemptions** in those settings to allow additional private IPv4 subnets. The pairing rule also applies to those devices. Press `R` to require a new code or `Q` to stop.

PC users can choose Simple or Stream on both hosts. In Simple, use WASD or left-drag to pan, the wheel to zoom, Esc to go back and right-click to start a selection. Then left-click to add or right-click to subtract. For optional video on phones, run the [Windows x64 desktop app](https://github.com/EarthBugs/factorio-factory-pad/releases/download/v0.2.0/FactoryPad.exe) in place of the script. Keep the PC awake and signed in with the simulation running. Simple mode allows control and reconnection while locked by default, under the same pairing and subnet rules. Press `B` in the script or use the desktop checkbox to disable it. Streaming pauses while locked. Use a trusted LAN only. HTTP traffic is unencrypted. Keep pairing details private. One connected controller at a time. Touch controls do not include walking or driving yet.
