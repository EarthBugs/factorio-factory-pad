# FactoryPad 开发与测试

这个目录是独立 Git 仓库。玩家说明见 [README.md](README.md)，中英文发布说明见 [PORTAL.md](PORTAL.md)。打包脚本只读取本目录下的发布源码。

本机交付偏好：每次修改掌上工厂后，测试通过就将本地构建的模组安装到 `%APPDATA%\Factorio\mods`，核对安装包校验值和启用状态。只改网页和模组时沿用兼容启动器。修复涉及启动器时同步更新 `%LOCALAPPDATA%\FactoryPad` 下的脚本并重启掌上工厂待机进程。保留配对和网段偏好。安装本地版不代表公开发布，也不自动退出正在运行的游戏。

`README.md`、`README.en.md`、`PORTAL.md`、游戏提示和安装向导面向玩家。每一版只讲当下的操作，从游戏内安装和在 GitHub 下载分开写。先说要点哪个按钮、选哪个文件、操作后会怎样。使用方法有变化时，只在「更新」里写玩家需要多做的步骤。版本差异写入 `mod/changelog.txt`。构建命令、实现细节、历史排查和发布检查留在本文件。

## 从哪里开始看

物流接驳站的 `graphics_set.picture` 是按绘制顺序排列的多组图层。带 `render_layer` 的组要全部叠加，普通外观变体仍只取一张。运行下文的 `lod-coverage.mjs` 会检查物流接驳站各档贴图中心区域的覆盖率，防止只剩边框也通过检查。

游戏内共享使用 `mod/sharing.lua` 与 `companion/Standby.cs`。登录启动器用 `-Standby`，每半秒核对一次本机 UDP 端口所属的 Factorio 进程，发出带随机编号的 `FPUI:` 状态消息。只接受回显编号和约定的开关、审批指令，游戏无法指定监听地址或执行命令。进程退出、换实例、主动停止或连续 12 秒无回应时关闭网页。启动请求仅在当前游戏会话有效。二维码由 `mod/address_qr.lua` 按版本 2-L 编码，只放 IPv4 网页地址。手动启动仍走普通脚本。启动器用 `helperVersion` 上报真实版本。`version` 保留旧协议的固定值，兼容已发布且只接受等号匹配的模组。新模组优先取真实版本，缺失时取旧字段，按三段数字比较。未报版本、格式不对或低于 `mod/browser.lua` 的 `minimum` 才拦截并在游戏内显示升级步骤。

网页主副本在模组内。构建时 `tools/browser.ps1` 把 web 目录下的 UTF-8 源文按文件名和字节长度拼入 `browser.txt`，把 SHA-256 填进 ZIP 内的 `browser.lua`。脚本与桌面版都用 `host/ModWeb.cs`。打开首页时通过本机 UDP 的 `FPWEB` 向正在运行的游戏询问已加载版本、最低启动器版本和网页校验值。路径只能来自本机，在标准或便携版的 mods 目录读取对应 ZIP。用 `--mod-directory` 的独立场景需在启动器进程设置 `FACTORYPAD_MOD_DIRECTORY` 指向同一目录。只在内存解析浏览器文本，整包校验后一次切换，不接受 UDP 传入的路径或脚本。常规网页不应每个资源都查游戏。首页响应头 `X-FactoryPad-Web` 为 `mod/版本/校验值`，未载入游戏或老模组使用 `embedded/启动器版本`。若已收到清单但 ZIP 缺失、校验失败或启动器太旧，返回 503 并说明原因，禁止混用两份资源。

玩家从 `Setup-FactoryPad.cmd` 进入。打包时把 `companion/Wizard.ps1` 和 `Helper.ps1` 放进同一个脚本，前者负责单键选择和清屏，后者只管理当前用户的启动器。0 按 A 安装或更新、B 卸载。1 按 A 已装模组、B 读取游戏日志并核对 Write data path，复制前核对打包时嵌入的模组 SHA-256。2 按 A 临时共享、B 登录待机。安装与卸载都用 Y 确认、N 返回。更新先核对原网卡、快捷方式和进程，保留原网络时也要把旧版直连 PowerShell 的快捷方式换成 `FactoryPad-SignIn.exe`。这个无窗口程序只接收 IPv4 地址和两个端口，用 `CreateNoWindow` 启动同目录的待机脚本。打包时用 SDK 的 C# 编译器和系统 .NET Framework 编译，校验值写入安装脚本。将来更换该程序时需兼容已发布的旧校验值，避免误拒升级。临时共享用同游戏端口的互斥量通知待机脚本让出监听，游戏退出或按 Q 后释放。

`companion/LanProbe.cs` 使用 Windows IcmpSendEcho2Ex 为每个候选地址指定来源，并发探测 223.5.5.5 和 baidu.com。任一有响应即参与选择，按 192.168、10、172 私网顺序推荐一条。断网也能手动选择。PowerShell 5.1 取数组元素的 Address 属性时要逐项读取，同名的方法会影响判断。

| 位置 | 作用 |
| --- | --- |
| `mod/guides.lua`、`web/guides.js` | 游戏按原型和品质给出范围，网页把提示画到世界坐标上。单件车站、信号和车辆只在选定位置后读取轨道，松手或确认前不会下单。车站沿实际连接向后量 3 格，之后按 7 格间距画最多 8 节。弯道用两端的切线估计。直轨虚影不提供轨道端点，只按直线格算候选，再交游戏检查。车厢需要实轨。确认时重新核对光标、方向、品质、落点和当前视野。 |
| `mod/map_entities.lua`、`web/guides.js` 的 `wirePlan` | 电杆读取品质对应的最大接线距离、自动连线数和已用连接数。相邻电杆按双方较短距离、剩余位置和已有共同邻点估计，重合位置沿用地图上的电杆。图内只画已保存的铜线。近景可读到既有铜线，色块地图拿着电杆或蓝图时按需取电杆与虚影标记。只有已读取、有实时视野的电杆参与外接估算。最终结果要看游戏，接上电杆不代表电网正在发电。 |
| `mod/guides.lua`、`web/atlas.js`、`web/transport.js` | `io` 的每一行依次为朝北时的格子偏移 x、y、方向和类型，0 是物品输出，1 是流体输入，2 是流体输出，3 是双向。需要时在后面加斜向接口的位置和方向。近景机器、虚影、建造光标和粘贴预览共用 `drawPorts`，跟随旋转和镜像。流体接口按配方、流向与矿种决定，采矿机预览移动时重新核对范围内的矿物。 |
| `mod/draft.lua`、`web/review.js` | 预览的 types 第 5 项带范围，parts 第 5 项可覆盖机械臂抓放坐标、镜像和配方状态。`parts[i][5].copper` 保存另一端在整份蓝图中的序号，由实体编号换算并去重，跨页时也按整张图的序号还原。带线路的蓝图保留自身网格，绝对对齐优先。无线路的蓝图可根据车站、车辆或信号整体靠近近景直轨。每次绘制最多为三个可见的车站或信号请求周围候选点，范围、抓放和停靠提示仍逐个画。 |
| `mod/trains.lua`、`web/trains.js` | 按列车 ID、当前地表和阵营查车。每次编辑以游戏返回的时刻表、组别、驾驶模式和中断快照核对。切回手动时允许游戏刚自动删除临时站。路径预览只有一次性编号，发车前会重查目标和可达性。编辑中断读取原记录并只改指定字段。改组内时刻表或共用中断需要确认。 |
| `mod/control.lua`、`mod/sharing.lua` | 游戏只处理本机连接、单人游戏且只有一名在线玩家的情况。常规操作走 `FP1:`，换会话时清空临时选择和视角。`FPSET:` 同步配对开关，`FPNET:` 同步网段豁免。两条设置消息都不占用玩家的操作会话。旧版模组仍能同步配对开关。 |
| `companion/Pairing.cs`、`companion/SubnetExemptions.cs` | 脚本和桌面版共用 `%APPDATA%\Factorio\mods\factory-pad.preferences.json`。配对码默认开启、网段豁免默认为空，载入存档先应用主机配置，之后可以从二维码页修改这两项。后台简洁模式默认开启，老配置缺少 `allowBackground` 时同样开启，关闭时存入 `false`，只接受主机开关。只允许私有 IPv4 CIDR，先校验整张列表再保存，并在拒绝游戏输入时恢复上次值。移除豁免只断开因此失去访问权限的设备。`GET /pairing` 只返回是否需要配对码。 |
| `mod/atlas.lua`、`mod/map_entities.lua`、`web/atlas.js`、`web/transport.js`、`web/buildings.js` | 远景读取色块地图。近景只读取有视野区块的地形、实体、状态和接线。两类区块分开缓存。每块 32 × 32 格，低于每格 10 像素切到色块。网页用 `delta` 报告仍持有的区块编号，游戏只对内容未变的区块返回 `keep`。缺块时重新取完整数据。铁路按两端实际位置和方向绘制。信号灯只在有实时视野时显示。相邻的直带可共用图形，转弯、虚影和拆除标记要分开。黄框和选择仍用独立格子与建筑占地。 |
| `mod/data-final-fixes.lua`、`mod/frames.lua`、`host/EntityFrames.cs`、`host/Webp.cs` | 模组启动时记录图层、朝向、行列、帧数、速度、序列、偏移、缩放和颜色，跳过独立阴影、灯光和发光层。首屏按视野直接取轨道、传送带、分流器和悬崖的低档方向图。铁路按游戏图集的原始朝向取图，左右保持各自的光照。传送带的八种转弯只读取四套图，另四种在画布中水平翻转。箭头和运动方向不变，金属护边的明暗会跟着翻转。其他建筑优先取默认朝向。列车按车体的连续朝向修正帧间角度，对称车厢的半圈图集按半圈采样。主机通过回环 UDP 的 `FPART:` 向已核对的游戏进程取清单。浏览器只能给原型名、朝向、档位和帧号，不能指定文件。PNG 只读本机游戏 data、游戏目录或用户 mods 下的目录和 ZIP。整张源图留在主机，启动器的解码图片缓存上限 160 MiB（不含解码时的临时内存）。标准铁路图集用 `~` 行传裁剪位置，每张 4096 × 8192 的大图解码一次就取出 24 个方向区域，旧启动器会忽略这些行。偶数方向存道床、枕木和底板，相邻奇数存钢轨，按地面和高架分别先画完道床再叠钢轨。模组和启动包不带游戏贴图。 |
| `web/lod.js`、`web/atlas.js` | `still` 表示有原图清单。主体、虚影和蓝图共用世界坐标锚点，点击和 ALT 仍按实际占地、方向及端口计算。占地长宽不同的建筑首屏直接请求当前方向，等待期间用对应方向的简图。列车仍用连续角度旋转。地下带、关联带出口的罩子按输送方向反向取图，带面和物品保持输送方向。默认静态图每批最多 6 个原型，主机最多同时处理 2 个，网页每次绘制最多处理 3 张已到达的小图。 |
| `mod/atlas.lua`、`web/atlas.js` 的 `units` | 独立读取视窗内有实时视野的虫子、机械臂爪尖和飞行机器人。序号从 19 亿起。超过 32 只虫子时压缩，整包预算约 44 KB。实景最多取 240 个机械臂、180 个机器人，机器人按显示开关请求。近景活动时约每次回包 75 毫秒后再读，单位密集、拉远或掉帧时降低频率。用两次读数之间的夹角和伸长量画机械臂，铁板等物品跟着爪尖。关闭地图或切换地表时清空读数。 |
| `mod/belt_items.lua`、`web/belt-items.js` | 收到近景的 `beltVersion=1` 后才请求 `atlas` 的 `belts` 模式。按可见范围分片，一次只等一片，独立编号从 20 亿开始，不打断地形翻页。只读己方有实时视野的传送带，按物品的唯一编号追踪前后位置，坐标精度为 1/64 格。只在前后样本匹配时补中间帧，转角按进出方向走弧线。缩到色块、失去视野、切换地表和隐藏页面均要清掉对应货物。 |
| `mod/world.lua`、`web/world.js` | 用 `get_alerts{}` 读当前玩家警报，默认约 2.7 秒核对一次。按地表 ID 和名称同时验证切换请求，只切换远程控制器。在当前浏览器连接内按地表记住相机。图标的 ALT 和显示机器人设置存在浏览器里。 |
| `mod/camera.lua`、`mod/operations.lua` | 简洁模式在连接成功、页面可见、游戏就绪且没有打开面板时自动请求 `enterMap`。主机和模组都检查当前视图，重复请求只会进入地图。串流模式仍用 M。简洁模式按地表名称和绝对地图坐标提交操作。可选原版画面按游戏窗口坐标工作。切地表后不能沿用旧请求。 |
| `mod/catalog.lua`、`web/drawers.js` | 建造目录和物品翻译。支持解压的网页请求 `packed`，解压失败时重读普通页面。拖动时移动抽屉图层，停止时核对地图被挡住的范围。横屏展开上限取地图区域与浏览器可见区域重叠的宽度，旋转屏幕后重算。每一列都要保留 `touch-action: none`，否则浏览器会在滑动时发出 `pointercancel`。上下滑动滚动本列，左右滑动切换列，到第一列后多出的右拖距离才用于收起。工具抽屉展开后约每秒核对游戏最上排当前页和格数。改格前核对页、旧内容和快照编号。绑定蓝图的格子只取副本。 |
| `mod/draft.lua`、`mod/selection.lua`、`web/review.js` | 选区、八个点和预览都用地图坐标。矩形内的逐格改动表示扣除，矩形外的改动表示增加，单独选格时只发送被选中的格子。请求中的 mode 保留起始工具，code 指定当前动作。select 只能查看，改动作后要重新读取，再用新的编号确认。升级目标读取 next_upgrade，确认时再次核对实体、位置、品质和目标。 |
| `mod/plans.lua`、`web/plans.js` | 从角色背包逐层打开蓝图簿，按物品编号确认每一层，允许自动整理改变槽号。取用时给剪贴板一份副本。保存时同时核对复制选区和目标目录，游戏里没有背包、目录已换或空间不足时不写入。 |
| `mod/placement.lua`、`web/review.js` | 蓝图确认先调用游戏的放置检查。被拒后保留预览，收集实时视野内的冲突示例，最多标出 256 个位置。只有同一预览、方向、地表和吸附落点的一次性重试编号才允许 `defines.build_mode.forced`。清障和跳过均交给游戏。用放置期间的建造和设置粘贴事件分别统计新增与匹配，避免撤销历史已满时误判。 |
| `mod/station.lua`、`web/station.js` | 先点地图上的设备或虚影，再用选择编号修改配方、物品请求和条件。信号连接的条件编号为 0，物流连接为 1，其他编号对应限定的设备条件。红绿线分别读写输入和输出。单次送取走物品请求代理，保留已有库存。查询候选和下单都按目标格检查容量，插件槽上限为 1，箱中存放的插件仍可堆叠。数量栏独立于滚动区。空地不清掉机器编号，切换设备时保留抽屉大小，快速点击只保留最后一次待处理的选择。 |
| `mod/slot_state.lua`、`web/machines.js` | 料槽状态只用于显示。按当前配方、格中数量和设备状态判断缺料与产物满。空料槽的提示独立放在 `hints` 中，不能进入库存或下单逻辑。按当前分组倍率、品质、库存、在途数量和可用供应估计物流状态，检查配送或建设机器人。虚影的物流请求、关闭的组和常量信号不作缺货判断。 |
| `web/machines.js`、`web/widgets.js` | 设备区块由各设备功能决定。机械臂、物流箱、判断运算器和电网有单独布局。横屏触摸分栏，键鼠改成纵向流动。信号连接按输入、输出分组，ⓘ 按当前设备编号和端口读线网。判断运算器输出格读取 `signals_last_tick`，避免把同一条线的其他设备算进来。 |
| `mod/arms.lua`、`mod/collection.lua` | 原版抓放配对旋转。Bob 模式检查长臂、斜向、任意角和近端研究，通知 Bob 的调整事件。手中和带上物品使用游戏原生地面取货标记。先核对种类、品质、数量以及落地后标记，再清空对应堆叠。 |
| `mod/electricity.lua` | 从所选杆的 `electric_network.parent_network` 读连通网络。功率按每刻能量乘 60，蓄电为焦耳。流量统计用 input 查耗电，output 查供电，count=false。时间图从所选区间每隔 5 个采样点取一次，累计用量最大的 5 类设备。 |
| `mod/requests.lua`、`mod/devices.lua`、`mod/logic.lua` | 分别处理物流分区和常量信号、设备参数、算术和判断等运算器及扬声器。按实体类型提供允许修改的字段。允许变更单个物流分区的编组，禁止借此编辑共享过滤器。物流和运算参数下单前重新读取，发现过期编辑就退回最新值。 |
| `mod/overview.lua`、`web/overview.js` | 统计取当前地表和阵营的真实计数。科研读取当前科技与队列，加入或移出前再次检查。试玩样本计数只来自独立场景。 |
| `host/IconLibrary.cs`、`web/game-icons.js`、`web/icons-*.js` | 在已授权的简洁连接内，用 icons 消息传递游戏中已有的图标，常规每批最多 12 个 ID，网页在内存中复用。传送带优先复用已加载的物品图标，否则分段传送游戏图标条上的 32 像素小图。没有小图时在内存里缩小。连续点设备时先用已有小图，松手 420 毫秒后继续加载物品栏的 64 像素图。两种尺寸分开缓存。路径来自固定清单，按实际游戏进程定位，拒绝链接和外部路径。桶装液体在物品清单第一页接收颜色，复用空桶、桶身和桶盖三个图层。没有对应图标时使用浏览器自绘的简图。新增网页资源时同步更新两个主机、打包脚本和资源检查。 |
| `mod/networks.lua`、`web/networks.js` | 红绿线分开，运算器区分输入和输出。供应来自游戏的物流网络接口，缺口另按请求量、箱内数量和在途数量计算。料槽查询使用当前设备的位置，按物品和品质过滤，独立于网络面板的分页。 |
| `web/app.js`、`web/gestures.js`、`web/panel.js` | 配对、模式切换和输入分派。所有设备都能在连接页和设置里选两种模式。UA、指针和键鼠事件用于选择操作提示与抽屉布局。协议保留 touch 和 desktop，页面显示简洁和串流。简洁模式下的 WASD、Esc、左右键和滚轮只操作网页地图及面板，业务操作经游戏协议确认。双指捏合时以手指下的世界坐标为锚点。进入原版机器窗口后，平移缩放只影响网页中的画面。 |
| `companion/` | Windows PowerShell 5.1 主机，内嵌可读 C# 和网页。两个主机都按 UDP 端口、进程启动时间和 Windows 会话核对本机游戏。简洁模式默认只依赖已核对的进程和 Lua 回包，断开桌面后仍可连接。时间在走时约每 0.4 秒报一次状态，工具、地表、窗口或游戏状态变动时照常通知。串流始终要求可用桌面和游戏窗口。桌面版找不到窗口时用零句柄表示已核对的进程，不能用于截图和输入。 |
| `host/` | .NET 10 桌面程序，共用网页和数据协议。脚本共用 GameWindow、NativeInput、IconLibrary、EntityFrames、Webp、WebAsset、VideoEncoder、VideoPipe，这些文件保持 C# 5 兼容。WebAsset 只压缩打包好的静态网页，浏览器支持 gzip 才发送压缩版。`tests/access.mjs` 逐个比对解压结果，配对状态和实时消息不参与这项压缩。只有串流模式和明确打开的原版视频才采集游戏窗口。输入只发到已核对的游戏窗口。离线、断开或桌面不可用时松键。 |
| `host/VideoEncoder.cs`、`host/VideoPipe.cs`、`web/stream.js` | 选择串流后按浏览器能力启用 MediaSource。只从受支持的 Program Files 路径启动已有 FFmpeg。按 NVENC、x264、JPEG 的次序回退。丢弃过时的帧，输入与编码分开处理。断开、切换和标签隐藏时释放输入和视频资源。 |
| `tests/fixture/control.lua` | 独立场景，专用于生成测试设备、模拟游戏一侧换页、读取游戏结果和结束测试。不会进模组包。 |

以后增加走路或驾驶时，给触屏输入单独增加状态和断线松键处理，保持地图手势独立。多人版应先让运行游戏的电脑加入服务器，再控制这名玩家。需要设计玩家身份、服务端授权和指令同步。目前保留 `game.is_multiplayer()` 拦截。

## 从源码构建

需要排查启动器时，用 Windows PowerShell 5.1 调用打包后的 `dist\Start-FactoryPad.ps1`。登录脚本在 `%LOCALAPPDATA%\FactoryPad`，快捷方式在当前用户的「启动」文件夹，名称为 `FactoryPad.lnk`。直接运行脚本进入向导，传 `-Address` 可手动共享，`-Launch` 会先检查正在待机的启动器或运行中的网页，`-LaunchOnly -GamePort 34871` 只启动游戏。显式传 `-Install` 或 `-Uninstall` 仍需交互确认。手动共享支持 `-PairingCode On|Off`、`-Background On|Off`、`-SubnetExemptions`（多个网段用逗号隔开），会写入连接偏好，测试时指定独立的 `-PreferencesDirectory`。

在 Windows x64 和 PowerShell 7.2 以上环境，从本目录运行。完整构建需要 .NET 10 SDK。游戏模组和连接脚本可以独立打包，启动脚本用系统自带的 `powershell.exe`。

`tools/webp.ps1` 首次打包时将 [libwebp 的 Windows x64 构建](https://www.nuget.org/packages/PhotoSauce.NativeCodecs.Libwebp/1.6.0-preview1) 下载到 `host/obj/webp`，按固定 SHA-256 核对包和 DLL。Windows ZIP 和桌面程序旁放 `FactoryPad-webp.dll`，脚本更新和卸载都要核对来源。编码器不可用或浏览器不能解码时改传同尺寸 PNG。升级编码器要同步构建校验值、`Webp.cs`、`Helper.ps1` 和许可。

```powershell
Get-Command dotnet, node, npm, powershell.exe
.\tools\build.ps1
.\tools\test-host.ps1
.\tools\check-release.ps1
```

只打包游戏使用 `.\tools\mod.ps1`。只做脚本版可用 `.\tools\pack-script.ps1`，它会重建模组、脚本和 Windows 安装包。发布前需再完整构建以刷新校验值。版本位置和更新顺序见[发布核对](#发布核对)。

如果近景能看到建筑和传送带，所有料道却一直是空的，先核对正在用的网页和游戏模组。网页的 `/belt-items.js` 应能正常返回，游戏实际使用的模组 ZIP 里要有 `belt_items.lua`，近景地图回复应包含 `beltVersion=1`。同一版本的不同构建可能都叫 `factory-pad_X.Y.Z.zip`，用 `Get-FileHash` 比较游戏 mods 目录和 dist 下的文件。单独更新脚本不会更新游戏模组。替换 ZIP 后需要重启游戏并重新进入存档，刷新手机页面即可，无需打开 ALT。

浏览器测试使用 Node.js 22.12 以上版本和锁文件中的 Playwright。已有对应浏览器缓存可以直接用。首次部署可将测试浏览器放在项目临时目录。

```powershell
npm ci --ignore-scripts
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path (Get-Location) 'agent\temp\playwright'
.\node_modules\.bin\playwright-core.cmd install chromium --only-shell
npm test
.\tools\test-web.ps1
.\tools\test-web.ps1 -DataOnly
```

`tests/access.mjs` 检查静态文件、来源、配对、设备互斥、换码和尝试次数限制。`tests/pairing.mjs` 验证首次默认、免码、拒绝网页改写、断开、重启和恢复。测试进程只在 `agent/temp/browser` 下读写测试偏好。`tests/layout.mjs` 用校准画面核对 8 种宽高和桌面键鼠消息。默认只监听回环地址。需要指定网卡时使用 `-Address`，网页端口可用 `-WebPort` 指定。

## 用游戏验证

### 简洁模式贴图和动画

双击 [Open-Lod.cmd](tools/Open-Lod.cmd) 可单独体验本分支。先按上文打包好启动器，退出平时玩的游戏。用的模组是本仓库的源码，另需本机已安装太空时代和下面验收场景用的三个第三方模组。游戏不在默认 Steam 目录时，把 `factorio.exe` 拖到这个 CMD 上。选手机能访问的网络，在手机浏览器输入窗口中标有 LOD 的地址，含末尾的 `?lod=1`，再输入配对码。使用单独的 UDP 34885、网页 34946 和测试目录，不用安装登录启动器。验收进程单独使用 OpenGL，断开远程桌面后也能在这台测试机上启动。退出游戏或按 Q 停止共享。

中排五组机械臂从上方钢箱取铁板，放到下方钢箱。由左到右，抓取和放下距离分别为 1 → 2、2 → 1、1 → 3、3 → 1、2 → 3 格。只在测试目录的模组副本中允许自定义机械臂距离。上方红箱和蓝箱之间有 5 台物流机器人运铜板，下方有 4 只沿固定路线移动的虫子。`?lod=1` 会在本次打开页面时显示机器人，不改平时的偏好。

左上角读数中，LOD 0、1、2 是当前画面用到的最高贴图档位。fps 是同屏最快的原图动画采样率。MiB 按浏览器已解码建筑图宽 × 高 × 4 估算，不含地面、压缩缓存和显卡副本。↓ 表示正在加载。第二行的 FPS 是实际绘制时测到的刷新能力，和第一行的动画采样率不同。其余数字统计最近最多 120 次有效绘制，P95 表示 95% 的绘制都在这个时间内，右边是超过 34 毫秒的次数与样本总数。实测请记下手机型号、连接方式、缩放距离和读数，尤其是拖动时及停止两秒后的变化。

| 控制项 | 当前取值与原因 |
| --- | --- |
| 清晰度 | 16、32、64 像素每格，长边最多 80、160、320 像素。WebP 颜色质量 78，透明度无损，同档 PNG 的尺寸和锚点一致。每格 CSS 像素乘实际画布像素比（最高 2，单边最多 2350 像素）。默认贴图像素边长在画布上超过 0.8 像素时可升档。大建筑按封顶后的实际图片尺寸判断。 |
| 动画 | 实景最远档给运作中的机器保留两张小图，最多每秒 2 帧，持续掉帧时最多每秒 0.8 帧。两次取样相差半个周期加若干完整周期，避免总是取到同一帧。滑条为 100% 时，每格 16、24、32、48 画布像素逐级开放约 4、8、16、30 帧每秒。原周期内等分采样，最多 64 张。拉远到阈值的 86% 才降档。每格不足 10 像素时切换为色块地图，停止机器动画。 |
| 性能 | 按绘制到下一次刷新的时长和绘制耗时中较大者统计，不计等候下次动画的时间。最近 600 毫秒至少 9 次，跨 250 毫秒，至少九成样本短于 25 毫秒且这些样本平均达到 60 FPS（时间戳舍入容差 0.02 毫秒），无超过 34 毫秒的慢帧才允许提升。已通过的静态档和动画首对帧会继续加载，实际帧率显示和降档都统计全部样本。升档至少间隔 300 毫秒。390 毫秒内至少 5 次且慢帧占三成，或均值超过 28 毫秒，或连续 3 次达到 100 毫秒时暂停补图 1.15 秒，先降动画再降清晰度。手势结束 110 毫秒后才继续请求细节。 |
| 用户设置 | 简洁模式「画面与操作」的滑条按 50%～200% 缩放两套触发点，默认 80%，已有的设置继续生效。记在当前来源的 localStorage 中，键名为 `factorypad-lod-threshold`。首屏就绪后持续绘制低于 30 FPS 才提醒，每页至多一次，重连不重置。 |
| 内存 | 浏览器解码图上限 48 MiB，报告内存不超过 4 GiB 的设备为 24 MiB。另留 16 MiB 压缩数据。拉远后当次绘制就用小图，闲置大图和动画帧 1.5 秒后可回收，每 0.8 秒检查一次。 |

从仓库根目录运行以下命令。第一窗口出现 READY 后在第二窗口执行下半段，每次测试约 20 秒。只在第一窗口输入 `stop` 结束场景。比旧版时先保留改动前互相匹配的模组 ZIP 和启动脚本，用 `-BaselineMod` 指向旧模组，`FP_PS1` 指向旧脚本，给测试命令加 `--baseline`。不要在日常存档上运行。

```powershell
.\tools\test-engine.ps1 -Factorio 'C:\Program Files (x86)\Steam\steamapps\common\Factorio\bin\x64\factorio.exe' -Profile space-age -Pocket -Lod -GamePort 34885

$env:FP_GAME_PORT='34885'
$env:FP_WEB_PORT='34946'
$env:FP_PS1=(Get-Item .\dist\Start-FactoryPad.ps1).FullName
$env:FP_FIXTURE=(Get-Item .\agent\temp\pocket-space-age-34885-showcase-lod\script-output\fixture.json).FullName
node tests/lod-perf.mjs
node tests/lod-perf.mjs --during
node tests/lod-perf.mjs --slow
node tests/lod-perf.mjs --drop
node tests/lod-perf.mjs --png
node tests/lod-motion.mjs
node tests/lod-settings.mjs
node tests/lod-warnings.mjs
node tests/lod-art.mjs
node tests/lod-orientation.mjs
node tests/lod-crossing.mjs
node tests/lod-belt-compare.mjs
node --test tests/lod-threshold.test.mjs
```

`lod-crossing.mjs` 把视野移到 (-31, 55)，每格 114 像素，保持静止，记录各方向的道床和钢轨全部到齐的时间。用 `-BaselineMod` 指定旧模组并配套旧启动器时，测试加 `--before`。本机 Chromium 测得修改前低档 3.58 秒，约 40 秒后仍只有一半到高清。修改后低、中、高档分别为 1.04、2.04、2.54 秒。截图保存在 `agent/temp/browser/crossing-after.png`。这些是独立场景的本机测量。

`lod-art.mjs` 检查生产线南侧的八种转弯、分流器上下两层、分享塔、树木、悬崖和左右弯轨。列车从直线驶过弯道，检查机车、货车、罐车各自的连续朝向以及色块地图用的小图。近景列车由 `units` 消息在同一游戏刻更新，按车厢编号做短距离插值。超过 128 节或单包预算不足时，整批改用地图分区记录。测试场景只移动自己的列车。 `lod-belt-compare.mjs` 用太空时代的四个带型，固定最高贴图档的第 0 帧。在浏览器里并排画实际方向和另一侧翻转的方向，检查接头、金属边和阴影。两张截图在 `agent/temp/browser` 下，以 `belt-compare-` 开头，随时可以重跑。

在 Factorio 2.1.28 同一布局的 245 台组装机、五组机械臂、物流机器人、四只虫子及样机上，用本机无头 Chromium 模拟触摸，1140 × 760、像素比 1.5，下行 5 MB/s、上行 1 MB/s、往返 10 毫秒。首屏从地图首次绘制算到可见原型都完成首批静态图加载。流量是连接至就绪时 WebSocket 消息收发总字节，不含网页文件和网络协议开销。两组都开启机器人显示。旧版有 7 种原图，其余建筑绘制简图。下表是单次对照，不代表真机或 VPN 测速。

| 实测 | 旧版 | 新版在动画加载时开始操作 |
| --- | ---: | ---: |
| 首屏 / 原图种类 | 840 ms / 7 | 859 ms / 26 |
| 首屏收发总量 | 287429 B | 78492 B |
| 平移 P95 / 慢帧 | 18.8 ms / 0 个 | 17.8 ms / 0 个 |
| 缩放 P95 / 慢帧 | 20.5 ms / 0 个 | 18.1 ms / 0 个 |
| 近景 → 缩远 2.75 秒的贴图和简图缓存 | 4.66 → 4.28 MiB | 16.85 → 2.25 MiB |

默认每格 11 CSS 像素在本次测试的画布上占 16.5 像素，普通组装机仍可用中档。再调到 200%，缩至每格 10 CSS 像素，组装机当帧回到小图。2.75 秒后贴图和简图缓存合计 0.98 MiB，组装机在第 0 帧与第 32 帧之间切换，测试会读取两帧像素，防止只换了编号。缩到每格 8 像素进入色块地图，拦下地图更新消息并保留渲染器和定时器，1.2 秒内重绘 0 次。

每段操作各测 90 个间隔，超过 34 毫秒算慢帧。68 像素每格时动画最高 30 帧，11 像素时约 3.8 帧，省性能设置下 10 像素约 1.9 帧。`--slow` 从首帧起给每次绘制增加 43 毫秒，机器仍有 0.6～0.7 帧每秒，高清图数量为零。`--drop` 在高清动画就绪后增加同样负载，先降动画刷新率，再逐级降清晰度。`--png` 强制 WebP 解码失败，并比较同一张图两种格式的透明度。

`tests/lod-motion.mjs` 验证五组机械臂都有实际送货、网页爪尖半径在相邻两次游戏读数之间、伸缩幅度覆盖实际行程，并检查机器人、虫子的位置持续变化，以及关闭机器人显示后虫子仍然可见。无头测试会加速游戏，观察实际运动速度请用 `Open-Lod.cmd`。

`tests/lod-settings.mjs` 核对竖屏、横屏、刷新和独立浏览器的设置，并在独立场景内给指令平台加一台机器人，确认空闲时只有天线旋转，数量变化后舱门开启并在约 780 毫秒内关闭。每次最多读取可见的 64 座己方平台。用停靠数量变化估计进出，两个采样之间净变化为零时可能漏掉动作，手动增减机器人也会触发。`tests/lod-threshold.test.mjs` 用固定的帧间隔验证 30、45、59 和 60 FPS 边界、重连后的提示次数，以及不同图片尺寸与屏幕像素比的影响。

`tests/lod-warnings.mjs` 在测试场景北侧放一排[对照设备](preview/machine-warnings.png)，包括未接电网、已接电网但停电、缺燃料、缺弹、矿物耗尽和停用的设备。确认原版图标来自当前游戏，ALT 打开时警告与配方错开，补弹后警告自动消失，两台组装机的抽屉分别显示未连接电网和缺电，色块地图不叠加近景警告。模组在 `mod/atlas.lua` 的实体标记中保留低五位，从第六位起编码警告种类。调整 `warning_codes` 时同步 `web/atlas.js` 的 `warnings`、`host/IconLibrary.cs` 的图标清单和 `web/widgets.js` 的状态文字。只有可见的己方实体有警告，虚影和已标拆除的设备除外。

用 `-InstalledProfile` 追加检查本机启用的模组。给上面的场景命令加这个参数，换独立游戏端口如 34887，测试脚本的 `FP_GAME_PORT` 也一起改，测试目录后缀改成 `34887-showcase-lod-installed`。这个可选检查需要本机使用 ZIP 模组，复制各启用项的最高版本及设置，掌上工厂使用工作区版本。用 `node tests/lod-coverage.mjs (Join-Path (Split-Path $env:FP_FIXTURE) 'data-raw-dump.json')` 对照同一次导出的游戏清单，验证默认图能解码、有可见像素、没有用物品图标代替，并抽查机械臂部件、跨图集动画、转向和弯轨。这里的 41 项启用配置实测共 174 种物品的放置结果，全部通过。测试不覆盖每个图层、每种模组设置或所有朝向。

### 地图、接口与料槽

在独立场景中运行 `tests/connection-guides.mjs`，检查设置中的保存请求和黄色虚线。单体和蓝图按两端的 `logistic_parameters.logistics_connection_distance` 判断连接。预览时地图第一页附带同阵营、雷达可见、未标拆的实体及虚影中心，视野外再取 96 格，每类最多 512 个。测试模式只验证游戏接受保存请求。验证文件时用普通单人场景，在「载入游戏」里核对 `_autosave-FactoryPad`。简洁模式复用 surfaces 请求的 save-game 操作，玩家不能传文件路径。

需要本机安装 Factorio 2.1。按实际路径修改下面的游戏位置。所有场景都有独立的配置、模组和 `write-data` 目录，生成物在 `agent\temp` 下。不要把测试指向日常存档。游戏测试分组按顺序运行。

手动验收地图与料槽时，先退出游戏，再双击 [Open-Showcase.cmd](tools/Open-Showcase.cmd)。非默认安装位置可把 `factorio.exe` 拖到这个文件上。入口用 PowerShell 7 从当前用户的 mods 复制本机已安装的掌上工厂、superheat-gas-boiler、drone-charging-port 和 Wind-Turbines-relaunched。每次从 [场景源码](tests/showcase/control.lua) 生成独立地图，不改日常模组列表或存档。启动器待机后，在游戏里点「掌上工厂」，连上网页打开 ALT。上排对比风机、两个不同朝向的锅炉、充电平台和两种虫巢。右下四只虫子循环移动。中间查看两台组装机的缺料和满产物，蓝箱中铁板循环配送、钢材缺货、石头已满足。场景脚本会补电、补库存并移走送到的铁板。

```powershell
$game = 'C:\Program Files (x86)\Steam\steamapps\common\Factorio\bin\x64\factorio.exe'
.\tools\test-engine.ps1 -Factorio $game -Profile base
.\tools\test-engine.ps1 -Factorio $game -Profile space-age
.\tools\test-engine.ps1 -Factorio $game -Profile base -Bridge
.\tools\test-devices.ps1 -Factorio $game -Base
.\tools\test-devices.ps1 -Factorio $game
```

普通引擎测试使用 UDP 34879。`tests/workshop.mjs` 还验证地图细节、双电网、编组、机械臂位置、建设机器人取货、运算器信号、铜线操作、原生警报、异星与太空平台往返，以及旧地表请求被拒。先验证不开 UDP 时的行为，再读取真实区块、设备、线路、库存、订单和游戏快捷栏。用 10 组蓝图分别旋转四次，比对预览和实际落点，覆盖奇偶尺寸、铁轨、地砖和绝对网格。`-Bridge` 使用网页 34877 和 UDP 34878，连接真实引擎、桌面主机和浏览器，用记录输入的校准窗口替代桌面。它验证手机数据模式不发原生鼠标键盘消息，只有显式切换才发视频，以及桌面断线松键。

`test-devices.ps1` 在单独场景中逐个尝试可蓝图化物品对应的实体和虚影，检查设备面板、接线和特殊配置读写。对照实际设备是否能分别选择输入线、输出线、连接物流网络。判断运算器要检查同页多行、跨页和否则输出，按分组和行号定位。逐项报告位于 `agent/temp/audit-*/script-output/audit.json`，同目录的 `items.json` 列出当前版本未隐藏的物品名。检查时区分打开面板和实测改值，单独记录不能放置、非本阵营或不能操作的实体。2.1.28 中两种机器人的虚影不能直接放置，太空时代另有三种植物及其虚影因阵营或放置限制跳过。

### 脚本、简洁模式和键鼠切换

在默认 Steam 安装位置，运行 `tools\Open-Showcase.cmd --check` 可以不打开游戏窗口，验证本机安装的模组、共享按钮与两台组装机的实际状态。正常双击会进入可操作的验收场景。

自动复测同一场景时用 `-Pocket -Showcase -GamePort 34875`。把 `FP_GAME_PORT` 设为 34875，`FP_WEB_PORT` 设为 34946，`FP_FIXTURE` 指向 `agent\temp\pocket-base-34875-showcase\script-output\fixture.json`，`FP_PS1` 指向构建出的脚本。运行 `node tests/showcase.mjs` 核对第三方贴图、两种虫巢、四种单位的位置与图标、两种朝向的 ALT 画面像素和料槽底色。自动测试在初始视野外另放 36 只虫子，缩小后检查 40 只虫子的压缩数据及实际绘制。太空时代下还会放入稀有钢材，验证普通品质的钢材请求仍显示缺货。结束时在场景终端输入 `stop`。

运行 `powershell.exe -NoProfile -File .\tests\requests.ps1` 验证发行脚本的访问控制。测试模拟进入监听器的源 IP，不开放局域网端口。未授权私有 IP 最多排队 16 个，120 秒过期，拒绝后 60 秒内不再提示。FPUI 只接受当前请求编号对应的决定，保存地址时从队列取真实来源并追加 /32。临时脚本的 A 仅写当前 Server 的内存，D 拒绝。

验证后台开关时先构建并执行 `tools\test-host.ps1`。用 `-Profile base -Pocket -PairingTest -GamePort 34875` 启动独立场景，在第二个终端将 `FP_PS1` 指向发行脚本，`FP_GAME_PORT` 设为 34875，`FP_WEB_PORT` 设为 34946，`FP_FIXTURE` 指向 `agent\temp\pocket-base-34875\script-output\fixture.json`。运行 `node tests\standby.mjs` 检查首次安装引导的 7 个控件（5 段说明和 2 个复制框）、未装启动器时的下载地址、最低兼容版文件名、可复制参数、旧启动器和未上报版本的启动器被拒绝、待机、按钮开关、重开端口、配对和手机状态。ZXing 从真实 GUI 元素的宽度和图片名还原矩阵并解码。该测试不安装快捷方式，不替代实际屏幕扫码验收。 追加 `-NextWebTest` 时测试目录加 `-next-web`，模拟只升级模组，检查只存在于下一版的 JS、原有 LOD、游戏内最低版本提示和真实触屏连接。换成 `-BaselineMod .\dist\factory-pad_0.3.0.zip` 时目录加 `-legacy-web`，检查已发布模组仍可开启内置网页并使用 LOD。两个测试都使用 34875，分开运行。

`powershell.exe -NoProfile -File .\tests\launch.ps1` 模拟游戏启动，在 `agent/temp/helper test` 下的独立目录中安装并替换测试启动器。测试专用端口为 UDP 34971、TCP 34972，仅用本机地址。它会验证网卡优先级、单键返回、日志匹配、错误路径重试、重复复制、带参数的游戏快捷方式、旧快捷方式迁移、实际从快捷方式进入无窗口待机以及卸载清单。测试中拦截删除命令，只记录快捷方式、启动脚本、登录程序和编码文件，绝不写入真实登录目录。

确认 UDP 34871 空闲。第一个终端运行下列命令。它只启动测试场景，等待显示 `READY isolated Factorio`。

```powershell
.\tools\test-engine.ps1 -Factorio $game -Profile base -Pocket
```

另开一个终端，从项目目录运行以下命令。整组约三到四分钟。它用发布脚本启动网页，在 Chromium 中输入触摸事件，并从游戏直接读回结果。如果默认游戏端口正用于试玩，两个终端都传同一个空闲的 `-GamePort 34875`，测试会使用独立的 `pocket-base-34875` 目录和本机端口。不要重置正在试玩的场景。

```powershell
.\tools\test-web.ps1 -Pocket -WebPort 34874
```

- 需要测游戏内配对和网段设置时，在第一个终端的 `-Pocket` 后加 `-PairingTest`。测试会把 `tests/fixture/pairing.lua` 加入临时副本，让模组触发二维码页的设置更新。`pairing.mjs` 检查双向同步、网段校验与清空、重启后的设置和重新配对后留在地图。桌面主机测试也覆盖网段边界和仅本机模式。正式打包不含测试入口。
- `simple-pc.mjs` 检查模式选择、WASD、Esc、输入框、慢速左键平移、滚轮锚点、左右键逐格增减、右键框选、没有窗口时返回简洁模式。只在无窗口的独立场景运行。测试过程中不应产生原生按键和视频帧。
- `plans.mjs` 检查 320、390、568、844 像素下的四个常驻按钮和七个蓝图工具、拆除与取消、B 键、两类蓝图收藏、搜索、选区增减、嵌套蓝图簿、实际粘贴、升级详情和机器切换。要测真实收藏，可在隔离场景启动前放入含可用蓝图的测试用 `blueprint-storage-2.dat` 副本，运行此用例时设 `FP_TEST_LIBRARY=1`，会连续取用、预览和取消两次。不提交个人蓝图库文件。游戏内的库按 shelf 和 record_id 逐层核对，只用副本，不接受背包的写入命令。引擎测试另检查空白蓝图、背包翻页、过期目标和升级撤销重做。
- `paste-layout.mjs` 用模拟回包检查横竖屏气泡、翻译和重试请求。电脑上按住 Shift 第一次点击仍要先显示警告，按住 Shift 点「重试」才清障。独立场景中的 `paste.mjs` 用真实游戏核对树、岩石、悬崖和铁箱重叠时的结果。普通粘贴应无改动，点击 Shift 后应保留铁箱、标记三处清障、新增四个虚影，一次撤销即可恢复。引擎用例还检查水面、未探索区域、完全阻挡、已匹配和重试编号失效。
- `background.mjs` 在无窗口的独立场景里验证免码连接、操作、断线重连和零视频帧。脚本版使用 `FP_PS1`，清空该变量可测桌面版。运行 `node .\tests\stream.mjs --lifecycle --jpeg` 模拟桌面断开，检查后台开关、串流暂停和按键释放，不会断开实际的 Windows 会话。
- `quickbar.mjs` 检查工具栏三档、安全距离、游戏与网页双向换页和改格、过期操作保护、绑定蓝图连续取用与取消。
- `networks.mjs` 检查红绿线各 122 块铁板和 43 块铜板，核对被动供货、仓储、18 块钢材缺口和搜索筛选，点两种箱子的料槽核对本地库存与供应。
- `picker.mjs` 核对所有可选的官方物品使用本机图标、各液体桶能区分。物品加载完成后切换物流、生产、中间产品、战斗和全部，统计浏览器处理时间和网络请求。在同一个选择窗口内复用物品按钮和已经绘制的图标，离开窗口后可释放。性能数字供比较，断言检查重复绘制、请求次数和选中状态。
- `mobile.mjs` 检查真实地图色块和近景、抽屉打开时操作地图、测试模组物品分类、料槽就地展开、两格各一个插件、申请并取消 100 块铁板、取走并取消 25 块铜板。场景无建设机器人，只验证订单和库存。接线后核对输入、输出各自的红绿线。给同一台机器设置信号条件铁板小于 42 和物流条件铜板不少于 121，切换右侧信号和常数，断开物流后再核对信号条件。横屏用 568、667、844 和 932 像素宽度检查组装机列内滚动、滑回第一栏和再次右拖收起。
- `drawers.mjs` 从统计行和科研条目上开始右拖，检查横屏从完全展开到中间再到关闭，核对竖向滑动不会选中科研。也从网络列表、建造栏、物品选择和设置内部起手。新增带滚动条的区域时，要让 `web/drawers.js` 的 `Sheet.begin` 能定位到它，并让 `web/app.css` 的触摸规则覆盖它。
- `panels.mjs` 检查请求箱虚影建成后保留数量上下限和缓冲箱设置、精确数量、配方、分流器、统计、科研、指令平台和横屏布局。拖动工具栏时监测地图尺寸变化。
- `workshop-ui.mjs` 只在专属场景握手后创建测试工厂。检查机械臂三栏、物流箱编组、判断运算器两栏、电网三栏、图标来源、警报定位、不同屏幕宽度及键鼠滚动。若装有太空时代或 Bob，还会检查跨地表切换或 7 × 7 抓放格与偏移。全程检查串流帧数为零。
- `tests/railway.mjs` 随引擎测试运行。使用双向列车、三个车站和一条断轨，检查虚影、蓝图、信号、临时站、过期编辑、列车组和中断。`tests/rail-ui.mjs` 和 `tests/plan-guides.mjs` 随 `-Pocket` 运行。前者在手机和电脑浏览器中核对车头点选、时刻表编辑、发车和模式切换。后者拖动并旋转一张包含车站、电线杆和机械臂的蓝图，检查整张蓝图吸附到铁轨后能同时看到候车位置、供电范围和抓放位置，再逐个比对确认后的虚影坐标。更新试玩图时从 `agent/temp/browser` 取 schedule、guide-train-stop、guide-locomotive、guide-rail-signal、guide-roboport 和 arm-panel，最后一张对应 `preview/inserter.png`。
- `tests/connection-guides.mjs` 在独立游戏场景和触屏浏览器中核对接线距离、剩余连接数、图内断线、重叠、复制虚影、再次粘贴、旋转、拖动和远景。按地图坐标采样画面像素，比较铁矿和铀矿、不同配方的组装机、镜像抽油机、采矿机和汽轮机的箭头，确认放置后从游戏读回真实铜线。更新配图时从测试截图目录取 `wire-plan.png`、`pole-too-far.png` 和 `wire-ghosts.png` 到 `preview/`。
- 要验证 Bob，可给 `tools/test-engine.ps1` 加 `-BobModDirectory` 指向已有的模组目录。只复制 boblibrary、bobinserters 两个 ZIP 到另一个测试目录。示例场景 `-Profile space-age -Pocket -BobModDirectory "$env:APPDATA\Factorio\mods" -GamePort 34875` 的测试文件在 `agent/temp/pocket-space-age-bob-34875/script-output/fixture.json`，调用网页测试时指定该文件。
- `logic.mjs` 从网页放置并操作算术、判断、选择运算器及扬声器虚影。`feedback.mjs` 实测黄框边界与格线的误差，包含负坐标、旋转屏幕和双指缩放。
- `live.mjs` 检查平移和捏合不改变电脑相机、放虚影、撤销重做、八点选框、贴边滚动、预览落点、剪切和普通长按后选择拆除再确认。将预览移到实体上，比对放大镜和预览的像素。数据测试要求收到的视频帧数为零。

传送带测试用独立端口。第一个终端按上面的方法启动 `-Profile base -Pocket -GamePort 34875`，等场景就绪。第二个终端运行以下命令。两项测试都会先核对场景标识，再重置测试工厂。不要把它们连到个人游戏。

```powershell
$env:FP_GAME_PORT='34875'
$env:FP_WEB_PORT='34942'
$env:FP_FIXTURE=(Resolve-Path .\agent\temp\pocket-base-34875\script-output\fixture.json).Path
$env:FP_PS1=(Resolve-Path .\dist\Start-FactoryPad.ps1).Path
node .\tests\belt-engine.mjs
node .\tests\belt-perf.mjs
$env:FP_BELT_PPS='24'
$env:FP_BELT_COLD='1'
node .\tests\belt-perf.mjs
```

`belt-engine.mjs` 检查两侧料道、停带、地下段、分流器和区块复用。换太空时代时把场景和路径中的 `base` 改为 `space-age`，还会核对同一条带上的三种品质和 1、2、4 层堆叠。只有料道上物品种类和品质都相同、物品总数又等于位置数量时，才可以共用物品信息。坐标始终按每个位置读取。

独立游戏会加速跑，`belt-replay.mjs` 按每秒 60 个游戏刻回放采样，检查转弯、旧包、停带和视野。设置 `FP_BELT_JITTER=1` 可给相邻样本加上 0～41 毫秒的不同延迟，`gaps` 统计绘制间隔超过 35 毫秒的次数。单片画面最多保留上一批物品 78 毫秒，让上一段运动结束。停止或丢包时不能让物品超出已知位置。设置 `FP_BELT_COST=1` 可另测约 500～3,000 叠物品的读取时间，包含本机 UDP 往返和等游戏处理的时间。

`belt-perf.mjs` 搭配 `belt-link.mjs`，通过实际打包的脚本连接 1,020 个运输设施，记录平移、缩放帧间隔，以及 22 次从抬手到设备抽屉有内容后第一个绘制机会的时间。数字对依次是中位数和第 95 百分位。下行和上行默认分别为每秒 500 万和 100 万字节，往返时间 `FP_BELT_RTT` 默认 10 毫秒。`FP_BELT_PPS` 按每包 1,200 字节估算两个方向各自的包量，允许短时突发 4 包。默认从进入地图后开始限制，`FP_BELT_COLD=1` 从连接时开始。可用 `FP_BELT_CPU=4` 模拟较慢的浏览器。用旧版模组和对应的旧脚本对照时加 `--baseline`。这项测试模拟应用消息排队，不含 TCP 重传、屏幕扫描或真实手机的性能。Ping 回包率只能辅助选择压力测试参数。

2026 年 12 月 22 日这轮对照在同一台电脑上用 Chromium 模拟横屏手机，视口为 844 × 390，像素比为 2。对照组用加上传送带物品前的模组和脚本。下表记录地图就绪后的结果。每秒 24 包这组从连接时开始限速，首次进图额外点了一次机器，分别等了 232 和 254 毫秒，这次点击不计入后面 22 次。

| 每秒包数 | 传送带物品 | 平移和缩放帧率 | 点击中位数 / 第 95 百分位 | 网页下行 / 上行 |
| --- | --- | --- | --- | --- |
| 24 | 无 | 59.8～60.0 | 104 / 278 毫秒 | 17.2 / 0.8 KB/s |
| 24 | 有 | 59.8～60.0 | 33 / 149 毫秒 | 16.5 / 1.8 KB/s |
| 32 | 无 | 59.8～60.2 | 109 / 280 毫秒 | 19.3 / 0.9 KB/s |
| 32 | 有 | 59.6～60.2 | 37 / 61 毫秒 | 18.5 / 2.0 KB/s |
| 16 | 有 | 59.8～60.3 | 106 / 415 毫秒 | 11.8 / 1.1 KB/s |

下行包含物品数据，流量只统计应用消息。新版同时减少了重复地图和状态消息，不能把差异全归因于物品绘制。这些数字用于复跑时定位变化。实际表现还取决于设备性能、物品分布、连接波动和页面是否刚打开。

本轮在 VPN 上用 1,100 字节的 Ping 包抽测，每秒发 24 包时 96 包全部返回，往返中位数 9 毫秒，第 95 百分位为 11 毫秒。每秒发 32 包时不同轮次的回包率波动很大。设备或网关可能单独限制 Ping，无法用这个结果确定网页连接的包量上限。

另外，用隔离的《太空时代》存档副本和同一套每秒 24 包的限制，在铀处理区平移缩放测到 59.0 帧/秒。网页下行 12.7 KB/s，其中传送带物品 5.1 KB/s，上行 1.4 KB/s。交替点两台离心机 22 次，面板显示耗时中位数约 35 毫秒，第 95 百分位 178 毫秒，最慢 251 毫秒。连续点击结束后约 6.2 秒，面板里的 8 个图标全部换成原尺寸图。测试期间没有视频帧。游戏在测试模式下加速运行，物品移动速度另用正常速度回放核对。

真机验收时在同一场景上用 `powershell.exe -NoProfile -File .\dist\Start-FactoryPad.ps1 -Address <局域网地址>` 连接已有测试场景。不要同时运行浏览器测试和另一个连接工具。测试完先在脚本窗口按 `Q`，再到第一个终端输入 `stop` 回车。临时场景核对本轮标识后自行结束。查看 `agent\temp\pocket-base\script-output\fixture.json` 核对真实结果。不要提交设备或配对信息。

地图与串流性能可独立测，不连接个人存档。用 `node .\tests\map-perf.mjs` 比较缩放和平移耗时。用 `node .\tests\building-art.mjs --preview` 查 90 种建筑的四向绘制、缓存和 ALT 标记，用 `node .\tests\transport-art.mjs --preview` 复核轨道曲线、信号灯、地下出入口和电线端点。模拟串流用 `node .\tests\stream.mjs --avc`，可改为 `--cpu` 或 `--jpeg`，构建测试主机后加 `--dotnet` 测桌面版。设置当前测试进程的 `FP_STREAM_MBPS=24` 可模拟 24 Mbps 下行。端口 34960 和 34961 只用于本机模拟。用 `powershell.exe -NoProfile -File .\tests\icons.ps1 -Executable $game` 检查安装目录内的图标。模拟性能不能替代实际手机和无线网络的测量。

### 前台游戏和桌面实际输入

如果只是把网页从试玩场景切到玩家存档，先停止试玩连接和测试场景。确认游戏已经保存退出后，安装模组，用带 `--enable-lua-udp 34871` 的启动方式重新载入原存档。核对游戏日志里的存档文件名、`__factory-pad__/control.lua` 和 Lua UDP 监听端口。对照上次游戏日志里的模组列表，确认原有模组仍在。不要把临时场景里的建筑或设置写进玩家存档。

接入时可以先让脚本只监听本机，逐个连接两种模式。只发 `hello`、心跳和视频回执，确认游戏时间在走、简洁模式没有视频帧、串流模式有可解码的游戏画面。普通简洁页面会自动进入地图，做只读检查时直接用连接协议。核对完关闭本机测试连接和脚本，再启用局域网地址。下面有模拟输入的测试只在独立场景运行。

保存并关闭普通游戏和连接工具后才用 `-Interactive`。这个测试会启动独立的可见游戏窗口。按 Steam 提示核对隔离目录和场景名 `pad-test`。看到五个钢箱和两台组装机后再执行后续测试。测试期间保持游戏前台，鼠标指针可能跟随测试移动。

```powershell
.\tools\test-engine.ps1 -Factorio $game -Profile base -Interactive
$fixture = '.\agent\temp\visible-base\script-output\fixture.json'
.\tools\test-web.ps1 -LiveFixture $fixture
.\tools\test-web.ps1 -LiveFixture $fixture -Phone
.\tools\test-web.ps1 -LiveFixture $fixture -Machines
```

脚本只接受有新鲜场景数据和本轮重置回执的测试窗口。`-Machines` 依赖中文原版、1440 × 900、默认界面比例和默认快捷键，游戏升级可能改变原版控件坐标。结束后退出测试场景，无需存档。

## 发布核对

### 版本号出现在哪里

以 `mod/info.json` 的 `version` 为准。换版本时按下面三组逐项核对。这里的 `X.Y.Z` 表示本次模组版本，和支持的 Factorio 游戏版本分开管理。

| 手动修改的位置 | 要改的内容 |
| --- | --- |
| `mod/info.json` | `version`。只有游戏兼容范围也改变时才动 `factorio_version` 和 `dependencies` 中的 `base`。 |
| `mod/changelog.txt` | 在最上方加一条 `Version: X.Y.Z`、日期和变动。保留以前版本的记录。 |
| `host/FactoryPad.csproj` | `<Version>`，决定桌面版的程序集版本和文件版本。 |
| `package.json`、`package-lock.json` | 前者的 `version`，后者的顶层 `version` 和 `packages[""].version`。不要改依赖包版本。 |
| 工作区上一级 `../README.md` | 核对本地版本、Windows 压缩包的链接和已公开版本。公开版本等两站上传成功后再改。 |

| 自动取得版本的位置 | 来源和检查方法 |
| --- | --- |
| `mod/browser.lua`、`mod/sharing.lua`、`mod/locale/zh-CN/factory-pad.cfg`、`mod/locale/en/factory-pad.cfg` | 模组版本来自 `script.active_mods[script.mod_name]`。`minimum` 单独维护，只有新功能必须依赖启动器变更时才上调。文件名取最低兼容版本，翻译保留 `__1__`、`__2__`、`__3__`。|
| `companion/Start-FactoryPad.ps1`、`companion/Helper.ps1`、`companion/Wizard.ps1`、`companion/Standby.cs` | `tools/pack-script.ps1` 合并脚本，把 `@VERSION@` 替换成模组版本，供标题、升级检查与后台通信使用。安装检测还依赖脚本第 3 行版本和第 4 行仓库网址。 |
| `host/Program.cs` | 窗口和说明页从程序集读取前三段。生成的 `FactoryPad.exe` 文件版本应为 `X.Y.Z.0`。 |
| `tools/mod.ps1`、`tools/pack-script.ps1`、`tools/build.ps1` | 生成 `dist/factory-pad_X.Y.Z.zip` 及同名内层目录、`dist/FactoryPad-Windows_X.Y.Z.zip`、`Start-FactoryPad.ps1`、`FactoryPad.exe` 和 `SHA256SUMS.txt`。不要手改产物或沿用上次的校验值。 |

| 发布和安装时另查 | 检查要点 |
| --- | --- |
| GitHub 的 `README.md`、`README.en.md`、Release 标签 `vX.Y.Z`、标题、正文及附件 | 玩家说明用 `FactoryPad-Windows_版本号.zip` 等通用文件名，标清游戏模组和 Windows 启动器的分工。先核对同一版本的四个文件和校验清单，再放出下载链接。分开写清从游戏内安装和从 GitHub 下载的两条入口。不要改旧 Release。 |
| `PORTAL.md` 和官方模组站 | 核对中英文简介、正文、Windows 下载地址和上传的模组 ZIP。通用 Releases 链接不含版本。若改用直链，标签和文件名中的两处版本都要改。模组站只上传游戏模组 ZIP。短简介用 PORTAL.md 开头的中英文两段。许可用自定义 MITNC-1.1，核对 LICENSE、脚本和压缩包中的条款。 |
| 实际安装 | 比较游戏 `mods` 的模组 ZIP 与 `%LOCALAPPDATA%\FactoryPad\Start-FactoryPad.ps1` 和对应产物的 SHA-256。同一版本可能重新构建，名字相同仍要看内容。模组单独升级后检查首页响应头和新资源。需要新启动器时再对照它自己的发行包，保留本机偏好。 |

先运行 `tools/build.ps1`，再运行 `tools/check-release.ps1`。后者检查 npm 两个文件中的三个版本、更新日志首条、桌面版版本、中英文 README、脚本绑定的模组校验值、许可、脚本标题与后台版本、ZIP 内容和校验值。文案和站点仍需人工复核。动手修改前，在本目录读取旧版本并查找引用。

```powershell
$previousVersion = (Get-Content -LiteralPath .\mod\info.json -Raw | ConvertFrom-Json).version
rg -n -F -e $previousVersion mod host companion web tools tests package.json package-lock.json README.md PORTAL.md TESTING.md ..\README.md -g '!**/bin/**' -g '!**/obj/**'
```

不要全局替换。历史日志、诊断示例、依赖版本和测试里的 IP 地址都可能包含同样的数字。只有获得本次发布授权后才推送源码或上传文件。只使用隔离场景的截图，不上传备份、配对码、设备信息或玩家存档。
