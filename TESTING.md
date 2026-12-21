# FactoryPad 开发与测试

这个目录是一个独立的 Git 仓库。只打包这里的源码。玩家安装和操作见 [README.md](README.md)，中英文模组站介绍见 [PORTAL.md](PORTAL.md)。

## 代码从哪里读

| 位置 | 作用 |
| --- | --- |
| `mod/control.lua` | 在单人游戏接收带 `FP1:` 前缀的本机消息。只接受查询、进入地图、移动视角、取建造列表、挑选虚影和清空光标等约定操作。多人游戏或连接人数不等于 1 时不收指令。 |
| `mod/camera.lua` 和 `mod/catalog.lua` | 手指下的地图点保持不动，缩放自然切换原生地图和实景。只移动远程视图的相机。按游戏语言翻译物品并分页，每页 32 个。 |
| `host/Server.cs` 和 `host/Connection.cs` | 提供程序内嵌的网页，检查网卡、来源和配对码。只给当前控制设备发送游戏画面。设备断开、隐藏、超时或游戏失焦会松开按键。 |
| `host/GameLink.cs` 和 `host/GameWindow.cs` | 核对本机回环端口的进程和游戏窗口，采集客户区画面。窗口必须在前台。端口与窗口的对应关系发生变化时要重新取游戏状态。 |
| `host/Controller.cs` 和 `host/Input.cs` | 电脑键鼠按窗口消息发送。触屏操作先检查视图、工具和当前打开的面板。地图上的拆除必须同时满足工具栏已选拆除、游戏拿着红图、此次触摸是拆除手势。 |
| `web/gestures.js`、`web/panel.js` 和 `web/app.js` | 分辨轻点、平移、长按拖动和捏合。原版机器窗口和 E 物品框打开后，平移和缩放在浏览器内完成。关闭时清空一次性右键和组合键。 |
| `tests/fixture/control.lua` | 只在隔离场景里造测试设备和读取断言结果。不会打入发布包。位置和数字只为复测这张固定地图设计，正式控制不依赖机器面板坐标。 |

后续增加角色或载具移动时，在触屏模式里单独加显式开关，借用现有断线松键机制。继续把角色移动与地图手势分开。多人版必须由运行游戏的电脑先加入服务器，再控制这位玩家。需要重新设计玩家身份、服务端同意、指令同步和离线处理，不能直接去掉 `game.is_multiplayer()` 检查。

## 从源码构建

在 Windows x64、PowerShell 7.2 或更高版本下，从本目录运行。发布使用 .NET 10 SDK，框架和依赖版本见 `host/FactoryPad.csproj` 和锁文件。构建会把网页、二维码库和许可嵌入一个自带运行环境的 EXE。游戏包只含 Lua、模组信息、缩略图、语言文件、更新记录和许可。

```powershell
Get-Command dotnet, node, npm
.\tools\build.ps1
.\tools\test-host.ps1
.\tools\check-release.ps1
```

只需要模组时运行 `.\tools\mod.ps1`。它只更新 ZIP。发布前重新执行完整构建，确保 `dist\SHA256SUMS.txt` 与 EXE、ZIP 一致。改版本时同步 `mod/info.json`、`mod/changelog.txt`、主机项目和界面、安装文档及 npm 版本。

浏览器测试使用 Node.js 22.12 以上版本，首次从锁文件准备依赖。下例把测试浏览器放进项目临时目录。如果已有同版本 Playwright 浏览器，直接使用已有缓存。

```powershell
npm ci --ignore-scripts
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path (Get-Location) 'agent\temp\playwright'
.\node_modules\.bin\playwright-core.cmd install chromium --only-shell
.\tools\test-web.ps1
```

`test-web.ps1` 默认使用本机回环地址。要测网卡绑定，可传 `-Address` 加本机真实私网 IPv4 地址。`tests/access.mjs` 使用发布 EXE 检查错误配对、设备互斥、换码、来源和访问限制。`tests/layout.mjs` 用校准网格测试触摸和键鼠消息，不能据此判断游戏是否实际执行了命令。

## 用游戏验证

测试需要本机合法安装的 Factorio 2.1。脚本通过独立的配置、模组目录和 `write-data` 隔离测试数据，输出放在 `agent\temp` 对应子目录。示例中的路径按实际安装位置调整。各条游戏测试依次运行。`-Profile space-age` 需要《太空时代》。

```powershell
$game = 'C:\Program Files (x86)\Steam\steamapps\common\Factorio\bin\x64\factorio.exe'
.\tools\test-engine.ps1 -Factorio $game -Profile base
.\tools\test-engine.ps1 -Factorio $game -Profile space-age
.\tools\test-engine.ps1 -Factorio $game -Profile base -Bridge
```

第一组测试运行两次原版引擎，检查没有 UDP 参数时的行为、进入远程视图、失包时的相机位置、物品列表和虚影选择。`-Bridge` 把真实引擎与浏览器、主机代码连起来，最后一层窗口使用校准网格和消息记录器。实际游戏窗口的测试另做。

### 前台游戏与实际输入

先保存并关闭正在玩的游戏和已有配套程序。在本地桌面运行下面命令。Steam 如提示启动参数，先核对隔离目录和场景名 `pad-test`。进入测试地图，看到五个钢箱和两台组装机后，再运行下一步。测试过程中保持游戏前台，主机指针会跟随测试移动。

```powershell
.\tools\test-engine.ps1 -Factorio $game -Profile base -Interactive
```

```powershell
$fixture = '.\agent\temp\visible-base\script-output\fixture.json'
.\tools\test-web.ps1 -LiveFixture $fixture
.\tools\test-web.ps1 -LiveFixture $fixture -Machines
```

脚本先检查新鲜的场景数据，再等待临时场景回应本轮重置信号。不要把测试指向日常存档。`-Machines` 使用原版 2.1.25、中文、1440 × 900、默认界面比例和默认快捷键。其他分辨率和模组的面板布局可能不同。完成后退出测试地图即可，无需存档。测试不会把临时地图、截图、存档或配对数据提交到仓库。

- `LIVE PASS` 覆盖缩放、平移、单点建造、复制、剪切、粘贴、撤销重做、虚影拆除、五个真实钢箱的拆除标记及撤销、连续九格传送带、原版建造栏、电脑键鼠、断线松键，以及电脑切换至手机时的拆除保护。
- `MACHINE PASS` 覆盖色块地图和放大实景、选择传送带配方、红线绿线各一条、启用条件「铁板 < 42」、申请再取消 100 个铁板、关闭重开后的状态、对钢箱内 25 个铜板发出取出请求。场景没有建设机器人。测试验证请求和库存状态，不包含机器人飞行和实际送达。
- 设备兼容性还需真机补测。浏览器自动化用 Chromium 模拟触摸，覆盖 8 种宽高。还应在不同手机上检查横竖屏切换、双指缩放、输入法、全屏和家庭 Wi-Fi 延迟。

测试接口只存在于临时场景和测试程序。发布时运行 `tools/check-release.ps1`，核对包内文件、版本号和 SHA-256。GitHub Releases 提供 EXE、ZIP 和校验文件。Factorio Mod Portal 只上传同一个 ZIP，选 MIT，简介注明 Windows 主机程序是必需的。不要发布测试场景截图中的设备信息、玩家数据、配对码和其他玩家的模组。
