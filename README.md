# 掌上工厂 · FactoryPad

在家里用手机浏览器看工厂、摆蓝图、改配方，也可以换一台电脑用键鼠玩。游戏仍在 Windows 电脑上运行。目前支持 **Factorio 2.1 单人模式**，可选《太空时代》。

**0.2.0**　[Windows 合集（模组和脚本）](https://github.com/EarthBugs/factorio-factory-pad/releases/download/v0.2.0/FactoryPad-Windows_0.2.0.zip) · [独立脚本](https://github.com/EarthBugs/factorio-factory-pad/releases/download/v0.2.0/Start-FactoryPad.ps1) · [桌面版和全部下载](https://github.com/EarthBugs/factorio-factory-pad/releases/tag/v0.2.0) · [English](#english)

在游戏的模组浏览器里搜索 `FactoryPad`，或从 Windows 合集取出 `factory-pad_0.2.0.zip`，原样放入 `%APPDATA%\Factorio\mods`。两种方式都需要在游戏电脑上运行同版本的脚本或桌面版，手机只需浏览器。

手机自动进入「简洁模式」，电脑也可选择「串流模式」。简洁模式直接读地图、物品和机器数据，在网页上画出界面，不加载视频。**锁屏或断开远程桌面后，简洁模式默认仍能操作和重连。** 串流需要桌面解锁。手机和游戏共用同一名玩家、手里的工具及操作记录，手机地图可以独立移动和缩放。

[电脑模式](preview/modes.png) · [游戏快捷栏](preview/quickbar.png) · [横屏工具栏](preview/deck.png) · [蓝图工具](preview/tools.png) · [框选](preview/selection.png) · [背包蓝图](preview/plans.png) · [升级详情](preview/upgrade.png) · [蓝图预览](preview/blueprint.png)

[建筑](preview/buildings.png) · [铁路和运输设施](preview/transport.png) · [传送带上的物品](preview/belts.png) · [机械臂](preview/inserter.png) · [抓取和放置](preview/reach.png) · [物流箱](preview/requester.png) · [判断运算器](preview/decider.png) · [电网统计](preview/power.png) · [警报](preview/alerts.png) · [切换地图](preview/surfaces.png)

[机器抽屉](preview/machine.png) · [料槽库存](preview/slot.png) · [信号连接](preview/circuit.png) · [物流连接](preview/logistic.png) · [物流供应](preview/supply.png)

## 第一次连接

**想从 Steam 进游戏再开启共享**　先安装模组。在 Steam 库里右键《异星工厂》→「属性」→「通用」→「启动选项」，保留已有内容，空一格加上 `--enable-lua-udp 34871`，重启游戏后生效。在游戏「设置 → 模组设置 → 每位玩家」里，鼠标移到「显示掌上工厂按钮」也能看到步骤。

1. 双击 `Setup-FactoryPad.cmd`，或单独运行 `Start-FactoryPad.ps1` 输入 `I`。选手机能访问的网卡，核对显示的地址和路径。只有输入 `YES` 才会安装。只想临时使用可以跳过安装。
2. 安装器把脚本复制到 `%LOCALAPPDATA%\FactoryPad`，在当前用户的「启动」文件夹创建 `FactoryPad.lnk`，并立即启动。它随用户登录运行，不注册系统服务。待机时不开放网页端口。地址改变时重新运行安装向导，下次登录使用新设置。
3. 关闭其他正在共享的脚本或桌面版。在单人存档左上角点「掌上工厂」，也可输入 `/factory-pad`。等面板显示网址，用手机扫码。二维码只包含网址，开启配对时还要输入面板上的八位码。连接后面板会显示设备地址。
4. 点「停止共享」会断开手机并关闭网页。点 × 只收起面板。退出游戏后自动停止，重新载入存档不会自动开启共享。要停用登录启动，可在 Windows 启动应用中禁用 FactoryPad，然后注销并重新登录。

**一键启动**　解压 Windows 合集，安装模组后双击 `Play-FactoryPad.cmd`。它会调用同目录的 `Start-FactoryPad.ps1 -Launch`。如果本机 34870 已在提供掌上工厂网页，直接带上 `--enable-lua-udp 34871` 启动游戏。否则先选择网卡，保持新开的窗口运行。无需修改 Steam 启动选项。自定义端口时可用 `powershell.exe -NoProfile -File .\Start-FactoryPad.ps1 -LaunchOnly -GamePort 34871` 只启动游戏。

手机只需要浏览器。游戏电脑需要模组和一个负责在局域网提供网页的小工具。两者请用同一版本。

| 你手上已有的东西 | 游戏电脑上要做的事 |
| --- | --- |
| 都没有，主要用手机 | 下载上面的 Windows 合集。解压外层 ZIP，留下脚本，把里面的 `factory-pad_0.2.0.zip` 原样放进 `%APPDATA%\Factorio\mods`。便携版使用自己的 `mods` 目录。 |
| 已从游戏模组浏览器安装 FactoryPad | 只下载 `Start-FactoryPad.ps1`。不用再装一份模组。 |
| 还想在手机上临时查看游戏窗口，或需要扫码 | 安装 `factory-pad_0.2.0.zip` 后，在游戏电脑运行 `FactoryPad.exe`。电脑端两种模式在脚本和桌面版里都可用，两个工具只开一个。 |

1. 在游戏的模组列表里确认已启用「掌上工厂 / FactoryPad」。如果游戏正在运行，先保存并退出。普通启动的游戏不能中途补开本机通信端口。
2. 在脚本所在文件夹打开终端，运行下面这行命令。使用 Windows 自带的 Windows PowerShell 5.1。脚本用系统自带组件在本机编译内嵌的连接代码，网页也包含在内。无需安装开发工具。若电脑的策略不允许运行下载的脚本，可使用桌面版。

   ```powershell
   powershell.exe -NoProfile -File .\Start-FactoryPad.ps1
   ```

3. 选和手机连到同一家用网络的网卡，按 `L` 回车启动游戏，载入单人存档。启动器找不到游戏时可按提示粘贴 `factorio.exe` 的完整路径。桌面版可点启动游戏按钮。也可以自己加启动参数 `--enable-lua-udp 34871`，再打开脚本或桌面版。
4. 保持连接工具运行。手机打开它显示的完整网址，按提示输入 8 位配对码，点「连接游戏」就会自动进入地图。免码时手机首次打开会自动连接。用键鼠的设备可以先选模式，再点「连接游戏」。如果电脑上还开着物品栏等面板，先在电脑上关掉它。桌面版还支持扫码。手动共享由当前工具窗口管理，游戏内开关只控制已安装的后台启动器。
5. 用完后在手机设置里点「断开连接」。脚本窗口按 `R` 回车可以断开设备并启用新配对码，按 `Q` 回车停止共享。桌面版可点「更换配对码」或关掉窗口。游戏会继续运行。

### 配对码开关

新安装默认要配对码。**关掉后，允许访问网页的局域网设备都可以直接控制游戏。** 只在可信的网络里使用。一次仍只允许一台设备连接。

- **在脚本里** 按 `P` 回车切换并记住。也可以启动时加 `-PairingCode Off` 或 `-PairingCode On`。
- **在游戏里** 连接工具运行并载入单人存档后，打开「设置 → 模组设置 → 每位玩家 → 掌上工厂」，切换「连接时需要配对码」。应用并继续游戏后生效。
- **在桌面版里** 勾选或取消勾选「连接时需要配对码」。免码时二维码只包含网页地址。

切换时会断开当前设备。重新启用会生成新码。脚本和桌面版共用 `%APPDATA%\Factorio\mods\factory-pad.preferences.json`，保存配对码开关、网段豁免和后台简洁模式开关。载入存档时以电脑上保存的偏好为准。

### 锁屏或断开远程桌面后继续用手机

让电脑保持唤醒，保留 Windows 登录，保持连接工具和单人存档运行。关闭远程桌面连接前先退出暂停菜单。游戏继续模拟时，简洁模式可以操作，也可以从手机重新连接。配对码和网段规则照旧。关闭配对码时，获准访问网页的设备在锁屏期间也能控制游戏。

新安装和旧配置都默认开启。要暂停这项功能，在脚本里按 `B` 回车，或取消桌面版的「锁屏或断开桌面后允许简洁模式连接」。也可在启动脚本时加 `-Background Off` 或 `-Background On`。电脑会记住选择。这个选项只影响简洁模式，锁屏时串流和游戏窗口键鼠输入始终暂停。

### 局域网网段豁免

如果手机与选定网卡不在同一网段，但能路由到游戏电脑，可以额外允许手机所在的私有 IPv4 网段。

- **在脚本里** 按 `N` 回车，填入完整列表。也可启动时传入 `-SubnetExemptions '172.20.0.0/16, 192.168.50.0/24'`。
- **在游戏里** 保持连接工具运行，在单人存档内打开「设置 → 模组设置 → 每位玩家 → 掌上工厂 → 局域网网段豁免」。填写后应用设置并继续游戏。

多个网段用逗号隔开，留空清除全部。新安装默认为空，选定网卡本身的网段一直允许访问。只填信任的网段。豁免设备仍按配对码开关连接，选择「仅本机」时网页只供本机访问。移除网段后，来自该网段且没有其他访问权限的设备会断开。

## 简洁模式的触屏操作

| 想做什么 | 手势和按钮 |
| --- | --- |
| 看地图 | 简洁模式自动进入地图，隐藏角色视图切换。单指平移，双指缩放。远处显示色块地图，近处显示有视野的地形、设备、虚影和接线。点击时黄色四角框对齐格线，近景点多格建筑会框住整个占地。定位键把地图移到角色附近。 |
| 看传送带 | 放大到能看见建筑时，两侧料道上的物品会跟着传送带移动，堵住就停。无需打开 ALT。地下部分和没有实时视野的区域不显示物品。缩到色块地图会停止读取，放大后自动恢复。网络慢时优先处理点击和设备设置。 |
| 切换地图 | 点顶栏的星球，选已经生成并解锁的星球地表或己方太空平台。切换前先放下工具、结束选区。每张地图各自记住这次连接中的位置和缩放。切换会改变游戏内的远程视图，角色留在原地。 |
| 看机器内容 | 点顶栏的 `ALT` 或轻按键盘的 `Alt`，在近景看配方、箱内物品等标记。要看飞行中的机器人，请在「设置」里打开「显示机器人」。这两个开关由各自的浏览器记住。 |
| 看警报 | 点顶栏的三角形打开当前玩家的游戏警报。可以按类型筛选，点带坐标的警报即可定位，支持跨地表。 |
| 铁路和电线 | 有实时视野的铁路信号在远景色块和近景中都显示灯色。近景按轨道端点和列车实际朝向绘制。铜线连到电线杆上，红绿线用于信号。 |
| 展开工具栏 | 竖屏上拉底部横条，横屏从右侧往左拉。轻点把手也可展开，收到底仍会保留把手并避开系统手势区。横屏时顶栏在左侧，右侧的常驻按钮和展开的快捷栏竖排。 |
| 用游戏快捷栏 | 显示游戏最上面一排的当前页，格数跟随游戏。轻点建筑取用虚影，轻点空格或长按普通格选物品。也可点「编辑」更换或清空。翻页和编辑直接同步到游戏。 |
| 放虚影 | 点「建造」，在抽屉里按游戏分类选择，或按名称和物品 ID 搜索。选好后轻点地图放一个，按旋转按钮换方向，点「取消」放下。材料等普通物品可以设为快捷栏筛选，只有可建造的物品能放虚影。 |
| 自由选格 | 在地图上长按再拖，沿途的格子会变成灰白色。之后轻点加一格，长按减一格，长按再拖可连续减选。选区工具条可以切换复制、剪切、升级和拆除。「详情」里能看到数量和升级前后的设备。 |
| 框选 | 「蓝图」里选复制、剪切或升级，也可从常驻栏选拆除。单指拖动仍然平移地图，长按拖动才框选。拖八个点改范围，越靠近屏幕边缘滚动越快。松手后也能逐格增减。多格建筑只要占地还碰到选区就可能被选中，请先核对详情。 |
| 升级 | 按游戏中该建筑默认的下一等级升级，保留品质。确认后实体交给建设机器人，虚影直接换型。没有可升级目标的设备会跳过。 |
| 存为蓝图 | 选择「复制」后点「存为蓝图」。可以取名，直接「保存到这里」，也可以先进入或新建蓝图簿，蓝图簿可继续嵌套。保存不会拆除原物体。 |
| 背包蓝图 | 点「蓝图 → 背包蓝图」。点蓝图簿打开它，点「用当前页」取出当前页的副本，点单张蓝图可直接预览。取消或确认粘贴都保留背包原件。 |
| 粘贴蓝图 | 确认复制或剪切后，或点「蓝图 → 粘贴」后，待放置的物体覆盖在已有建筑上。长按拖动或点旋转，放大镜也能看到预览。框和预览吸附网格，随地图移动。点「确认粘贴」才下单。 |
| 粘贴失败 | 预览留在原处。气泡说明原因，能定位的冲突用橙色标出。可以点「调整位置」收起气泡，再长按拖动，或点「取消」放下蓝图。 |
| 跳过重叠 | 失败后点气泡中的橙色 Shift 按钮，或按住 Shift 点「重试」。游戏会标记清除挡路的树、岩石和可爆破的悬崖，保留已有建筑，仅放置能放的部分。爆破需要相应科技和物资。完成后会显示新增虚影、已有和跳过的数量。 |
| 统计、科研 | 展开工具栏。统计可按时段查看当前地表的物品、流体、建筑和击杀。科研可搜索科技，查看前置条件、消耗、进度和队列，可将可用科技入队，也可确认移出队尾一项。 |
| 拆除 | 自由选格后点「拆除」，也可先点常驻栏的「拆除」再框选。只有点「确认拆除」才会删除虚影或安排机器人拆除建筑。 |
| 撤销、重做 | 直接使用当前玩家的游戏操作记录。取消还没确认的预览不会撤销已确认的剪切，可另点「撤销」。 |

快捷栏展开时大约每秒核对一次游戏内容。若电脑先改了同一格，手机会提示重新点选。绑定的蓝图和蓝图簿可以取副本预览，编辑绑定本身请在游戏内进行。遥控器等特殊绑定也受保护。手机目前没有角色或载具移动摇杆。

### 机器、接线与物流

空手点机器、箱子或虚影。竖屏抽屉在下方。横屏抽屉在右侧，图标、标题和关闭按钮放在左边的拖动条上，拉到最大时停在地图左边缘，留出左侧工具栏。拖动把手可在中间停住、铺开或收起。竖屏把内容滚到顶后下拉，横屏滑回第一栏后再向右拉，也能收起。再点另一台机器可直接切换，抽屉高度不变。点空地、拖动或双指缩放地图，保留当前抽屉和编辑内容。横屏手机左右切栏，栏内上下滚动。有键鼠的电脑把整栏从上往下排，内容放不下时再竖向滚动。标题下方的按钮可跳到相应位置。建造、物品、信号、统计和科研也使用抽屉。

- **生产与物品** 可以选择机器允许的配方，查看输入、输出和库存。点料槽，在同一深色方框的所选行下方查看该物品的物流库存、供货来源、在途和缺口。空槽选好物品后会显示对应库存。下方的按钮可以安排机器人送来、取走或取消任务。每个插件槽只能装 1 个插件。已有送取任务的格子要先取消原任务。生产中或仍有物品时，部分配方更改会被拒绝。
- **物品图标** 连接后从游戏电脑按需读取原版和《太空时代》的物品图标，同一连接里复用。桶装液体跟随游戏提供的颜色。未适配的模组物品或本机找不到的图标用简图表示。
- **请求数量** 物品分类跟随游戏，包括其他模组新增的分类。抽屉底部固定显示数量栏。请求箱可选「精确」或「范围」，上限留空表示不限。单次送货按该格实际容量输入数量。常量信号可以输入负数。只指定信号名称的选项不需要填写数量。
- **虚影和物流** 蓝箱先显示库存格，点红色 × 调整可用格数。物流请求、编组和回收区在下一栏。轻点空格添加请求，点已有请求可改数量或清除。编组铅笔可以关联已有编组或设置名称，留空解除关联。共享内容请在游戏中编辑。信号连接单列。蓝箱虚影可以预设请求与缓冲箱选项，建好后沿用。组装机虚影可选配方。机器人指令平台可查看网络范围、充电、等待和空闲情况，安排机器人请求，设置电路输出。
- **机械臂** 先看手中物品、筛选器、抓取数量和优先级，再看信号连接和抓放位置。“左侧料道”和“右侧料道”按传送带的前进方向区分。原版机械臂的两端一起旋转。安装 Bob 的可调机械臂后，按已研究的科技分别点选抓取、放置格和格内偏移，格子上方为北。
- **标记取走** 机械臂手里或传送带上的物品在确认时离开设备，放到附近地面并标记给建设机器人取走。没有机器人时会留在地面。箱子和机器库存使用游戏的取货任务。流体不支持建设机器人搬运。
- **设备设置** 根据设备显示可用选项，包括箱子容量、机械臂筛选、分流器优先级、车站、灯、运算器和扬声器。算术运算器支持常数、信号来源和输出。判断运算器将条件和输入信号放在一栏，输出、否则输出和本机实际发出的信号放在另一栏。选择运算器可切换选择、计数、随机等模式。
- **信号连接** 在常驻工具栏里选择红线、绿线或铜线，依次点两个端点，再点「取消」放下线。点设备连接栏的 ⓘ 可查看该输入或输出端相应颜色的整条网络，包括其他设备发出的信号。打开设备后可分别勾选输入、输出用的红线和绿线。勾选「启用条件」，点左右两格选信号，中间选比较符。右侧也可以直接输入常数，例如铁板小于 42。
- **电网统计** 点电线杆或变电站，查看它所在电网的保障、发电和蓄电。顶部仪表显示当前供需和储能。时段选择影响用电与发电明细。用量按设备类型排序，最多列出 24 项，曲线展示前 5 项合计的抽样值。
- **物流连接** 在支持的设备上勾选「连接」，查看当前网络，按物流库存设置独立的启用条件，例如铜板不少于 121。信号和物流可以同时使用。要让机器人送货，请用「物流请求」或「机器人请求」。
- **网络和接线** 默认读取地图中心。在工具栏点「网络 → 地图选点」，再点已接线的设备或物流覆盖区域。支持分色查看信号、搜物品、看物流库存和空闲机器人。
- **供应** 分列主动供货、被动供货、仓储、缓冲。缺口按每个请求箱和缓冲箱的目标量扣除箱内现货和在途数量。最多统计 4096 个请求点中能按具体品质匹配的请求。「仅缺货」可筛出仍有缺口的物品。

[原版远程视图](https://www.factorio.com/blog/post/fff-380)的视野、碰撞、放置和机器人规则仍然适用。预览展示蓝图布局，最终可落地的部分由游戏判定。没有覆盖、机器人或材料时，任务可能一直等待。单次框选上限是 256 × 256 格，蓝图最多 32768 个对象，自由选择或单独增减最多 768 格。

### 需要原版画面时

手机近景用游戏数据和自绘图形呈现。同类或模组设备可能共用图形，部分机器没有完整的触屏设置。使用桌面版时，可从机器抽屉或设置手动开启原版画面，关闭后回到简洁模式。手机使用脚本版时只提供简洁模式。串流只传游戏画面，不传声音。浏览器支持 H.264 且电脑上已有受支持的 FFmpeg 时，优先使用 NVIDIA 硬件编码，其次使用 x264。其他情况自动使用 JPEG，无需安装额外组件。设置里可看实际编码方式、分辨率和帧率。网络持续拥堵时会降低清晰度，可重新选画质或重连恢复。

## 电脑上的操作

在同一个网址打开网页，电脑可以选两种模式。默认选中「简洁模式」，连接后也能从设置切换。网页结合浏览器的设备标识、触点、鼠标指针和悬停能力判断。带触屏的电脑也可使用键鼠。手机接上鼠标后移动一下指针即可显示模式选择。

- **简洁模式** 用 `WASD` 或左键拖动平移地图，滚轮以指针为中心缩放。`Esc` 逐层返回、取消选区或放下工具。在地图上点右键开始选格，左键加选，右键减选。拿着框选工具或蓝图时按住右键拖动。在输入框打字不会移动地图。键盘只移动网页视角。
- **串流模式** 使用原版左右键、中键、滚轮和键盘。`M` 打开地图，`E` 打开物品栏。组合键沿用游戏绑定，浏览器和系统保留的按键可能无法传递。全屏时 `Esc` 可能先退出浏览器全屏，网页菜单可单独发送 `Esc`。

## 连接不上时

- **打不开网页** 先核对网卡、地址和端口。访客网络或设备隔离会阻止手机访问电脑。Windows 询问网络权限时，请核对来源和网络类型，限自己信任的专用网络。
- **一直等游戏** 检查模组和工具的版本、启动参数和单人存档。多人游戏即使只有一名玩家也会拒绝控制。电脑睡眠、注销或游戏暂停后无法继续控制。
- **游戏没有响应** 确认没有在菜单里暂停。先关闭游戏内已打开的面板。简洁模式可以在后台操作。串流模式需要可见的游戏窗口，若最小化或画面变黑，恢复窗口，或切回简洁模式。
- **另一部手机想接手** 在原设备断开，或在游戏电脑换码。换码后旧码立即失效。断线不会自动回滚已经执行的游戏操作。

## 网络和隐私

只在可信的局域网内使用。网页使用 HTTP 和 WebSocket 明文通信。不要对外转发端口，也不要公开配对码或二维码。一次允许一台设备操作，它能改变你的工厂和游戏快捷栏。连接工具默认使用 TCP 34870，在选择的私网 IPv4 地址和本机提供网页。游戏通信使用[仅限本机的 UDP 接口](https://lua-api.factorio.com/latest/classes/LuaHelpers.html#send_udp)，端口为 34871。脚本不修改防火墙、执行策略或 Steam 启动选项。

## English

For in-game sharing, append `--enable-lua-udp 34871` under Steam Library → Factorio → Properties → General → Launch Options and restart the game. Run `Setup-FactoryPad.cmd` or choose `I` in the script, select the adapter and type `YES` to install the optional current-user sign-in helper. This copies the script to `%LOCALAPPDATA%\FactoryPad` and creates a Startup shortcut. Close other hosts. Click FactoryPad in a single-player game to open sharing, scan the URL, then enter the pairing code if prompted. Closing the panel leaves sharing on. Stop sharing closes the web port. Manual mode requires no installation.

**FactoryPad 0.2.0** lets a browser on your trusted LAN operate a single-player Factorio 2.1 game on Windows. Space Age is optional. Keep Windows signed in, the PC awake and the simulation running. Mobile and desktop share one player and one undo history.

Simple mode stays available by default when the PC locks or Remote Desktop disconnects. The same pairing and network rules apply to new and returning devices. If pairing is off, any allowed device can also control the game while locked. Press `B` in the script, use `-Background Off` or change the desktop checkbox to disable this locally. Both hosts remember the choice. Video capture and native input require an unlocked desktop.

1. For touch controls, download the Windows bundle `FactoryPad-Windows_0.2.0.zip`. Extract the outer archive. Put the unopened `factory-pad_0.2.0.zip` in `%APPDATA%\Factorio\mods`. If you already have the matching mod from the in-game browser, only the host script `Start-FactoryPad.ps1` is needed.
2. Enable the mod and exit Factorio. In the script folder run `powershell.exe -NoProfile -File .\Start-FactoryPad.ps1` using Windows PowerShell 5.1. Choose your home network and press `L` then Enter to start the game, or launch it with `--enable-lua-udp 34871`. Load a single-player save.
3. Open the address on your phone. Enter the eight-digit code if prompted and connect. The map opens automatically once any open game panel on the PC is closed. Leave the script running. Press `P` then Enter to toggle pairing, or change **Require a pairing code** in the running single-player game's per-player mod settings. `R` disconnects and requires a new code. `Q` stops sharing.
4. Pan with one finger and pinch to zoom. Pull up the tool drawer to use or edit Factorio’s top quickbar row. Hold and drag to select tiles, then tap to add or hold to subtract. Choose Copy, Cut, Upgrade or Remove. With a tool selected, hold and drag a box and adjust its eight handles. Review counts and upgrade targets. Use Copy to save into the backpack or nested books. Choose Backpack to use an existing plan. Hold a blueprint preview to move it. You must confirm to commit. If blocked, move the preview or use the orange Shift button to mark trees, rocks and removable cliffs for clearance and skip occupied positions. The result lists new ghosts, existing matches and skipped objects.
5. Use the planet button to switch to an available planet or platform, ALT to show entity contents and the triangle to locate active alerts. Toggle flying robots in Settings. Select an electric pole for grid satisfaction, production and storage. The installed game provides supported inventory icons on demand. Close up, items move along both visible belt lanes even with ALT off. Zoom out to the chart to stop loading belt contents.
6. Tap a machine or ghost to edit recipes and robot orders. Tap another machine to switch in place. Tap a slot for stock and supply. Each module slot takes one module. Pick items by in-game group and enter exact quantities or request ranges in the fixed footer. Circuit and logistic connections have independent conditions. Use the ⓘ buttons for signals at each wire connector. Inserter lanes are relative to belt travel. Standard arms rotate as a pair. Bob’s Adjustable Inserters supports researched pickup and drop positions and offsets. Confirming a pickup from a hand or belt puts those items on the ground and marks them for construction robots. Expand the tool drawer for statistics and research.
7. Pan and zoom beside an open drawer without losing edits. In landscape, a fully expanded drawer leaves the left toolbar visible. Pull down at the top of the list in portrait, or swipe right from the first column in landscape to dismiss it. Touch-only devices automatically use Simple mode. With pairing disabled, opening the page on a phone connects immediately.
8. With a mouse and keyboard, choose Simple or Stream on either Windows host. In Simple mode, use WASD or left-drag to pan, wheel to zoom, and Esc to go back. Right-click to start a selection, then left-click to add or right-click to subtract. Right-drag to draw a box with a tool or move a blueprint. Device sections stack vertically on desktop. Stream uses the original controls and shows only the game window. Supported PCs and browsers can use existing FFmpeg and H.264 with NVENC or x264. JPEG remains available automatically. The optional `FactoryPad.exe` also supports a phone video toggle and QR pairing. Run only one host.

HTTP and WebSocket traffic is unencrypted. Use a trusted LAN, never forward the ports and keep the code and QR private. Pairing is on by default. With it off, any allowed LAN device can control the game. Both hosts save settings in `%APPDATA%\Factorio\mods\factory-pad.preferences.json`. Change the pairing switch to disconnect the client. Use `N` in the script or **LAN subnet exemptions** in per-player mod settings to allow more private IPv4 subnets. Enter CIDRs separated by commas or leave blank to clear. Pairing still follows its own setting. One client at a time. Touch controls do not include walking or driving yet.

## 开发

[构建、测试和发布检查](TESTING.md) · [模组站中英文说明](PORTAL.md) · [MIT 许可](LICENSE)
