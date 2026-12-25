# FactoryPad · 掌上工厂

用手机或电脑在局域网浏览器里操作单人工厂，可选简洁或串流模式。需在游戏电脑上从 GitHub 另行下载 Windows 启动脚本。

Control a single-player factory from a LAN browser in Simple or Stream mode. Download the required Windows helper script separately from GitHub.

[下载 Windows 启动器 / Windows downloads](https://github.com/EarthBugs/factorio-factory-pad/releases) · [简体中文](https://github.com/EarthBugs/factorio-factory-pad) · [English](https://github.com/EarthBugs/factorio-factory-pad/blob/main/README.en.md)

支持 Windows 上的 Factorio 2.1 单人游戏，可选《太空时代》。手机只需浏览器。

### 从游戏的模组浏览器安装

你已经有了模组。进入单人存档，点左上角「掌上工厂」查看需要的 Windows 启动器版本。到上方下载页找到该版本或更新版本，展开 Assets（附件），下载 `FactoryPad-Windows_版本号.zip`。

### 从 GitHub 下载

下载 `FactoryPad-Windows_版本号.zip`。这个 ZIP 包里面有模组本体的 ZIP 包和独立于游戏运行的 Windows 启动器。

## 第一次连接

1. 在浏览器按 Ctrl+J，点文件夹图标打开下载文件夹。右键 Windows 压缩包 → 全部解压 → 解压。打开解压后的文件夹，双击 `Setup-FactoryPad.cmd`。选项只要按键，无需回车。
2. 按 A 安装。已安装模组按 A，需要复制模组按 B，按提示输入游戏路径并核对目标位置。
3. 临时使用按 A，登录后自动待命按 B。按数字选择与手机同一路由器的网络。「推荐」根据外网连通性推测。
4. **临时使用** 按提示保存并退出游戏，向导会带参数启动游戏并开启共享。进入单人存档，在局域网设备上打开窗口里的网址。游玩期间保留窗口，退出游戏或按 Q 停止。
5. **登录后自动待命** 核对安装位置后按 Y，按 N 返回。安装成功后立即待命。Steam 用户按 A，在「库 → 右键《异星工厂》→ 属性 → 通用 → 启动选项」空一格追加 `--enable-lua-udp 34871`。直接运行游戏的玩家按 B，再按 Y 创建带参数的游戏快捷方式。保存退出，按选好的方式重启游戏。进入存档，点左上角「掌上工厂」开启网页共享。扫码或打开网址，按提示输入配对码。

## 更新或卸载

网页随游戏模组更新。平时在游戏里更新模组，重启游戏并进入存档，点「掌上工厂」重新共享，刷新浏览器即可。只有面板提示启动器版本过低时，才需要下载它列出的 Windows ZIP 或更新版本。解压并双击新版 `Setup-FactoryPad.cmd`。按 A 更新或修复，按提示确认模组和使用方式。登录启动器可沿用原网络。按 Y 确认后，启动器会重启。重新开启共享，刷新网页。临时使用时直接运行新版向导。

卸载登录启动器时，再次双击 `Setup-FactoryPad.cmd`，按 B，核对文件后按 Y。要完全停用，在游戏里禁用模组并移除对应的启动参数或游戏快捷方式。

## 地图和操作

- 所有设备都能在连接时或网页设置中选择简洁模式或串流模式。简洁模式默认选中。单指平移，双指缩放，视角独立于电脑。平时只读游戏数据，远处显示原版色块，近处按视野绘制地形、设备、虚影和电线，也能看见两侧料道上的物品移动和停下。
- 建筑贴图取自电脑上的游戏、扩展包和已安装的模组。放大时逐步提升清晰度和动画帧率。在「画面与操作」里调节地图细节切换时机，设置只保存在当前浏览器。
- 点顶栏切换已解锁的星球或己方太空平台，按警报定位，打开 ALT 查看内容。可选显示飞行中的机器人。物品图标优先从游戏电脑本地读取。
- 建造、复制粘贴和摆蓝图时，橙色实线是图内保存的铜线，浅黄色虚线是预计可接的外线，红叉提示超距或孤立。开启 ALT 后，机器、虚影和预览都能看到黄色出料箭头和青色流体方向。选列车可查看时刻表，设临时站并发车。
- 点电线杆看保障、发电和蓄电，选铜线调整接线。点红、绿线旁的 ⓘ 可以分开看两张网的信号。机械臂支持 Bob 的抓放设置。手里或传送带上的物品可标记给建造机器人取走。
- 上拉底部抽屉，直接使用游戏快捷栏。翻页、选物品和清空普通格与游戏同步。
- 长按沿途选格，轻点加选，长按减选。复制、剪切、升级和拆除也支持八点框选。点详情看数量和升级目标。复制选区可保存到背包或多层蓝图簿。取用时可以预览、移动、旋转，确认后才粘贴。
- 空手点设备或虚影打开抽屉，可以选配方、安排机器人送取物品、接红绿线，分别设置信号连接和物流连接。请求物品按游戏分类，可输入精确数量或范围。支持请求箱、机器人指令平台、运算器和扬声器等设备。点料槽可看物流库存和供应。点另一台机器原地切换，移动地图会保留抽屉，横屏滑回第一栏后右拖可收起。
- 横屏时工具栏在右侧，展开可查看统计、管理科研队列。网络面板可查看信号、物流库存、供应和缺口。

电脑简洁模式用 `WASD` 或左键拖动平移，滚轮缩放，右键开始选格，随后左键加选、右键减选。`Esc` 逐层返回。串流模式使用原版键鼠。

电脑需保持唤醒和登录，游戏不能暂停。锁屏或断开远程桌面后，简洁模式默认仍可操作和重连，配对码与网段限制照旧。在临时共享窗口按 `B`或在桌面版里可关闭这项功能。串流在锁屏时暂停。只在自己信任的局域网内使用。连接使用明文 HTTP，配对码和二维码请保密。一次只允许一台设备控制。手机暂不提供走路或开车。

## English

FactoryPad supports single-player Factorio 2.1 on Windows, with optional Space Age. Choose Simple or Stream on any device, before connecting or in Settings.

### Installed through Factorio

Load a save and click FactoryPad in the top left. Download `FactoryPad-Windows_<version>.zip` for the suggested helper version or a newer one from [GitHub Releases](https://github.com/EarthBugs/factorio-factory-pad/releases) → Assets.

### Starting on GitHub

The Windows ZIP contains the game mod ZIP and a separate Windows helper. Extract all files and double-click `Setup-FactoryPad.cmd`. Press A to install, then A if the mod is already installed, or B to install the bundled mod. Menu keys act immediately.

- For one session, press A. Select your LAN by number. Save and quit Factorio when prompted. Setup starts the game with the launch option and opens sharing. Load your save, open the displayed URL and keep the window open. Exit the game or press Q to stop.
- To share from the game, press B. Select your LAN, review the install location and press Y. The helper starts now and at sign-in. Press A for Steam and append `--enable-lua-udp 34871` in Library → Factorio → Properties → General → Launch Options. For direct launch, press B and then Y to create a game shortcut. Restart Factorio as configured, load a save and click FactoryPad. When sharing is active, scan the QR or open the URL and pair if prompted.
- Update the mod in Factorio, restart, load the save, share again and refresh your browser. The page ships with the mod. Only if FactoryPad asks for a newer helper, download the suggested Windows ZIP or newer, run Setup and press A. You can reuse the saved network. To uninstall, run Setup again, press B, review the file list and press Y.

### Controls

- Simple is selected by default. Pan and pinch independently of the PC camera. Up close, the browser draws visible terrain, machines, wires, ghosts and moving items on both belt lanes using game data. Zoom out to see Factorio's chart.
- The map uses local game, expansion and mod graphics. Zoom in for more detail and smoother motion. Adjust the map detail threshold in Display and controls for this browser.
- Switch between unlocked planets and friendly platforms, locate alerts, toggle ALT overlays or show flying robots. Item icons come from the host's local game files when available.
- Preview saved copper wires, potential outside connections and isolated poles. ALT shows item and fluid directions on machines, ghosts and placement previews. Open a train to edit its schedule or send it to a temporary stop.
- Select a power pole for satisfaction, production and storage. Connect copper wires and inspect red and green networks by port. Set pickup and drop positions with Bob's Adjustable Inserters, or mark hand and belt items for robot collection.
- Pull up the tool drawer to use and edit the top row of the in-game quickbar. Page changes and item filters are shared with Factorio.
- Select individual tiles or adjust a box with eight handles. Review counts and upgrade targets, then copy, cut, upgrade or remove. Save to the backpack or nested blueprint books. Preview, move and rotate before pasting.
- Open machine and ghost drawers to edit recipes, request items, connect wires and set independent circuit and logistic conditions. Select items by in-game group and enter exact counts or ranges. Configure roboports, combinators and speakers. Tap a slot for stock and supply. Tap another machine to switch the open drawer in place. Swipe right from the first column in landscape to close it.
- Inspect signals, logistics stock, supply and request gaps. Check production statistics or edit the research queue from the tool drawer on the right in landscape.

In Simple mode, use WASD or left-drag to pan, wheel to zoom and Esc to go back. Right-click to start a selection, then left-click to add or right-click to subtract. Keep Windows signed in and the PC awake. Simple mode stays available while locked by default. Streaming pauses while locked. Use a trusted LAN. HTTP traffic is unencrypted. Keep the pairing code private. One device controls the game at a time.

[MITNC-1.0](https://github.com/EarthBugs/factorio-factory-pad/blob/main/LICENSE)
