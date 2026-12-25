using System.Diagnostics;
using System.Reflection;
using System.Globalization;
using System.Text.Json;
using Microsoft.Win32;
using QRCoder;

namespace FactoryPad;

internal static class Program
{
    internal const int WebPort = 34870;
    internal const int GamePort = 34871;
    internal static readonly string Version = typeof(Program).Assembly.GetName().Version!.ToString(3);

    [STAThread]
    private static int Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        if (args.Contains("--console"))
        {
            try { ConsoleMain(args).GetAwaiter().GetResult(); return 0; }
            catch (Exception ex) { Console.Error.WriteLine(ex.Message); return 1; }
        }
        Application.Run(new Dashboard());
        return 0;
    }

    // Used by the browser integration tests. Without an explicit address this
    // mode only listens on the loopback interface.
    private static async Task ConsoleMain(string[] args)
    {
        string? Value(string key)
        {
            int i = Array.IndexOf(args, key);
            return i >= 0 && i + 1 < args.Length ? args[i + 1] : null;
        }
        var ip = Value("--bind") ?? "127.0.0.1";
        var network = Network.Available().First(n => n.Address.ToString() == ip);
        var port = int.Parse(Value("--port") ?? WebPort.ToString());
        var gamePort = int.Parse(Value("--game-port") ?? GamePort.ToString());
        await using var server = new Server(network, port, gamePort, Value("--preferences-directory"));
        await server.Start();
        void Report() => Console.WriteLine(JsonSerializer.Serialize(new
            { url = server.Url, code = server.RequireCode ? server.Code : "", required = server.RequireCode,
              allowBackground = server.Game.AllowBackground }));
        Report();
        while (await Console.In.ReadLineAsync() is string line && line != "stop")
        {
            if (line == "reset") server.ResetPairing();
            if (line == "P") server.TogglePairing();
            if (line == "B") server.ToggleBackground();
            Report();
        }
    }
}

internal sealed class Dashboard : Form
{
    private static readonly Color Base = Color.FromArgb(49, 48, 48);
    private static readonly Color Card = Color.FromArgb(158, 157, 158);
    private static readonly Color Amber = Color.FromArgb(255, 177, 60);
    private static readonly Color Muted = Color.FromArgb(212, 209, 205);
    private static readonly Color Mint = Color.FromArgb(128, 220, 114);
    private readonly Label code, address, status, client;
    private readonly CheckBox codeRequired, background;
    private string? shownCode;
    private readonly Button reset, start, change;
    private readonly Button interfaces;
    private Network selectedNetwork;
    private readonly ContextMenuStrip networks = new();
    private readonly PictureBox qr;
    private Server? server;
    private bool finished, closing;
    private readonly SemaphoreSlim binding = new(1, 1);
    private readonly System.Windows.Forms.Timer refresh = new() { Interval = 450 };
    private readonly Icon? customIcon;
    private readonly bool chinese;
    private string T(string zh, string en) => chinese ? zh : en;

    public Dashboard(Network? displayNetwork = null, bool? useChinese = null)
    {
        SuspendLayout();
        chinese = useChinese ?? CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "zh";
        Text = T("掌上工厂  ·  FactoryPad", "FactoryPad");
        BackColor = Base;
        ForeColor = Color.White;
        StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new Size(668, 478);
        FormBorderStyle = FormBorderStyle.FixedSingle;
        MaximizeBox = false;
        Font = new Font("Microsoft YaHei UI", 10);
        AutoScaleDimensions = new SizeF(96, 96);
        AutoScaleMode = AutoScaleMode.Dpi;
        customIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        if (customIcon != null) Icon = customIcon;
        AddLabel(T("掌上工厂", "FactoryPad"), 24, 15, chinese ? 138 : 188, 46, chinese ? 21 : 20, Color.White, true);
        AddLabel(T("FACTORYPAD  /  " + Program.Version, "v" + Program.Version), chinese ? 166 : 215, 25, 169, 28, 10, Amber, true);
        AddLabel(T("局域网   ·   单人模式", "LAN   ·   Single player"), 370, 23, 185, 30, 10, Muted, false, ContentAlignment.MiddleRight);
        AddButton(T("关于", "About"), 572, 18, 69, 40, false).Click += (_, _) => About();
        var qrBack = new Panel { BackColor = Color.White, Bounds = new Rectangle(26, 82, 222, 222) };
        qr = new PictureBox { Dock = DockStyle.Fill, SizeMode = PictureBoxSizeMode.Zoom };
        qrBack.Controls.Add(qr);
        Controls.Add(qrBack);
        AddLabel(T("用手机相机扫码连接", "Scan with your camera"), 20, 310, 234, 30, 11, Color.White, true, ContentAlignment.MiddleCenter);

        AddLabel(T("或在另一台设备的浏览器输入", "Or open this address on another device"), 276, 76, 364, 26, 10, Muted);
        address = AddLabel(T("正在启动…", "Starting…"), 274, 103, 381, 35, 14, Color.White, true);
        codeRequired = new CheckBox
        {
            Text = T("连接时需要配对码", "Require a pairing code"),
            Bounds = new Rectangle(277, 144, 360, 30), Checked = true,
            AutoCheck = false, ForeColor = Muted, Name = "requirePairingCode"
        };
        Controls.Add(codeRequired);
        codeRequired.Click += (_, _) =>
        {
            if (server == null) return;
            if (server.RequireCode && MessageBox.Show(this,
                T("关闭后，能访问网页的局域网设备都可以直接控制游戏。确定关闭并记住吗？",
                    "Any allowed LAN device will be able to control the game. Turn pairing off and remember this?"),
                "FactoryPad", MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
            ChangePairing(false);
        };
        code = AddLabel("—", 272, 174, 237, 52, 24, Amber, true);
        reset = AddButton(T("更换配对码", "New code"), 511, 179, 129, 42, false);
        reset.Click += (_, _) => ChangePairing(true);
        AddLabel(T("主机网络", "Host network"), 276, 238, 170, 24, 10, Muted);
        selectedNetwork = displayNetwork ?? Network.Available().First();
        interfaces = AddButton("▾   " + selectedNetwork, 277, 267, 363, 36, false);
        interfaces.Name = "network";
        interfaces.UseMnemonic = false;
        interfaces.AutoEllipsis = true;
        interfaces.TextAlign = ContentAlignment.MiddleLeft;
        interfaces.AccessibleName = T("主机网络", "Host network");
        interfaces.Click += (_, _) =>
        {
            foreach (var previous in networks.Items.Cast<ToolStripItem>().ToArray()) previous.Dispose();
            foreach (var net in Network.Available())
            {
                var option = new ToolStripMenuItem(net.ToString().Replace("&", "&&")) { Checked = net == selectedNetwork };
                option.Click += async (_, _) =>
                {
                    if (net == selectedNetwork) return;
                    selectedNetwork = net;
                    interfaces.Text = "▾   " + net;
                    if (server != null) await Bind();
                };
                networks.Items.Add(option);
            }
            networks.Show(interfaces, new Point(0, interfaces.Height));
        };

        background = new CheckBox
        {
            Text = T("锁屏或断开桌面后允许简洁模式连接", "Allow simple mode while locked or disconnected"),
            Bounds = new Rectangle(277, 310, 388, 30), Checked = true, AutoCheck = false, ForeColor = Muted, Name = "allowBackground"
        };
        Controls.Add(background);
        background.Click += (_, _) =>
        {
            try { server?.ToggleBackground(); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                MessageBox.Show(this, T("无法保存后台设置。", "Cannot save background preference.") + "\n" + ex.Message, "FactoryPad");
            }
            background.Checked = server?.Game.AllowBackground == true;
        };
        status = AddLabel(T("等待游戏", "Waiting for the game"), 26, 356, 414, 27, 11, Mint, true);
        client = AddLabel("", 26, 386, 405, 27, 10, Muted);
        start = AddButton(T("启动异星工厂", "Start Factorio"), 449, 358, 191, 49, true);
        start.Click += (_, _) => Launch();
        change = AddButton(T("停止共享", "Stop sharing"), 511, 423, 129, 36, false);
        change.Click += async (_, _) => await Bind(stop: server != null);
        AddLabel(T("仅限可信局域网。默认进入简洁模式。关闭本窗口即停止共享。",
            "Trusted LAN only. Starts in simple mode. Close to stop sharing."), 26, 423, 477, 38, 9, Muted);
        refresh.Tick += (_, _) => UpdateStatus();
        Shown += async (_, _) => { await Bind(); if (!closing) refresh.Start(); };
        FormClosing += async (_, e) =>
        {
            if (finished) return;
            e.Cancel = true;
            if (closing) return;
            closing = true;
            Enabled = false;
            refresh.Stop();
            await Task.Yield();
            await Bind(stop: true);
            finished = true;
            Close();
        };
        FormClosed += (_, _) => { refresh.Dispose(); customIcon?.Dispose(); networks.Dispose(); };
        ResumeLayout(true);
    }

    private Label AddLabel(string text, int x, int y, int w, int h, float size, Color color, bool bold = false,
        ContentAlignment align = ContentAlignment.MiddleLeft)
    {
        var label = new Label
        {
            Text = text,
            Bounds = new(x, y, w, h),
            ForeColor = color,
            TextAlign = align,
            Font = new Font("Microsoft YaHei UI", size, bold ? FontStyle.Bold : FontStyle.Regular),
            AutoEllipsis = true,
            UseMnemonic = false
        };
        Controls.Add(label);
        return label;
    }

    private Button AddButton(string text, int x, int y, int w, int h, bool primary)
    {
        var b = new Button
        {
            Text = text,
            Bounds = new(x, y, w, h),
            ForeColor = Color.FromArgb(24, 23, 22),
            BackColor = primary ? Amber : Card,
            FlatStyle = FlatStyle.Flat,
            Cursor = Cursors.Hand,
            Font = new Font("Microsoft YaHei UI", primary ? 12 : 10, FontStyle.Bold),
            TabStop = true
        };
        b.FlatAppearance.BorderSize = 1;
        b.FlatAppearance.BorderColor = Color.FromArgb(25, 24, 23);
        b.FlatAppearance.MouseOverBackColor = primary ? Color.FromArgb(255, 204, 100) : Amber;
        b.FlatAppearance.MouseDownBackColor = Color.FromArgb(218, 150, 51);
        b.Paint += (_, e) =>
        {
            var rect = Rectangle.Inflate(b.ClientRectangle, -1, -1);
            ControlPaint.DrawBorder(e.Graphics, rect,
                ControlPaint.Light(b.BackColor), 2, ButtonBorderStyle.Solid,
                ControlPaint.LightLight(b.BackColor), 2, ButtonBorderStyle.Solid,
                ControlPaint.Dark(b.BackColor), 2, ButtonBorderStyle.Solid,
                ControlPaint.DarkDark(b.BackColor), 3, ButtonBorderStyle.Solid);
        };
        Controls.Add(b);
        return b;
    }

    private void ChangePairing(bool resetCode)
    {
        try
        {
            if (resetCode) server?.ResetPairing();
            else server?.TogglePairing();
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            MessageBox.Show(this, T("无法保存偏好。请在重启前核对当前开关。", "Cannot save preference. Check pairing before restarting.") + "\n" + ex.Message, "FactoryPad");
        }
        UpdateCode();
    }

    private void UpdateCode()
    {
        qr.Image?.Dispose();
        qr.Image = null;
        reset.Enabled = codeRequired.Enabled = background.Enabled = server != null;
        background.Checked = server?.Game.AllowBackground == true;
        shownCode = server?.Code;
        if (server == null) { address.Text = T("共享已停止", "Sharing stopped"); code.Text = "—"; return; }
        DisplayPairing(server.Url, server.RequireCode ? server.Code : "", server.QrUrl);
    }

    internal void DisplayPairing(string url, string digits, string payload)
    {
        address.Text = url;
        codeRequired.Checked = digits.Length > 0;
        code.Text = codeRequired.Checked ? digits.Insert(4, "  ") : T("免配对码", "No code");
        reset.Text = codeRequired.Checked ? T("更换配对码", "New code") : T("启用新码", "Require code");
        byte[] bytes = PngByteQRCodeHelper.GetQRCode(payload, QRCodeGenerator.ECCLevel.M, 10);
        using var stream = new MemoryStream(bytes);
        using var image = Image.FromStream(stream);
        qr.Image = new Bitmap(image);
    }

    private void About()
    {
        var assembly = Assembly.GetExecutingAssembly();
        var lines = new List<string>{ "FactoryPad " + Program.Version + " · EarthBugs",
            "https://github.com/EarthBugs/factorio-factory-pad",
            "An independent project. Not affiliated with Wube Software." };
        foreach (string name in assembly.GetManifestResourceNames().Where(s => s.StartsWith("Licenses/")).Order())
        {
            using var text = new StreamReader(assembly.GetManifestResourceStream(name)!);
            lines.Add(name[9..]);
            lines.Add(text.ReadToEnd().ReplaceLineEndings());
        }
        using var dialog = new Form
        {
            Text = T("关于掌上工厂 · 开源许可", "About FactoryPad · Licenses"),
            ClientSize = new(640, 480),
            StartPosition = FormStartPosition.CenterParent,
            MinimizeBox = false
        };
        dialog.Controls.Add(new TextBox
        {
            Dock = DockStyle.Fill,
            ForeColor = Color.White,
            BackColor = Base,
            ReadOnly = true,
            Multiline = true,
            ScrollBars = ScrollBars.Vertical,
            Font = new Font("Consolas", 10),
            Text = string.Join("\r\n\r\n", lines),
            SelectionLength = 0
        });
        dialog.ShowDialog(this);
    }

    private void UpdateStatus()
    {
        if (server == null) return;
        if (shownCode != server.Code || codeRequired.Checked != server.RequireCode) UpdateCode();
        status.ForeColor = server.Game.Condition == "ready" ? Mint : Amber;
        status.Text = server.Game.Condition switch
        {
            "ready" => T("游戏已连接   ·   ", "Connected   ·   ") + (server.Game.State?.Remote == true ? T("地图视图", "Map") : T("单人游戏", "Single player")),
            "unavailable" => T("请确认主机已登录并解锁", "Sign in and unlock your PC"),
            "paused" => T("等待单人存档，已暂停请先继续", "Load or resume a single-player game"),
            _ => T("请从这里启动游戏并载入单人存档", "Start Factorio and load a single-player save")
        };
        client.Text = server.Peer is string p ? T("已连接   ·   ", "Device   ·   ") + p :
            server.RequireCode ? T("等待设备配对", "Waiting for device") : T("免码已开启，允许访问的设备都能连接", "No code. Any allowed device can connect.");
    }

    private async Task Bind(bool stop = false)
    {
        await binding.WaitAsync();
        change.Enabled = interfaces.Enabled = false;
        try
        {
            if (server != null) await Unbind();
            if (!stop && !closing) await StartHost();
        }
        finally
        {
            change.Enabled = interfaces.Enabled = !closing;
            UpdateCode();
            binding.Release();
        }
    }

    private async Task StartHost()
    {
        var host = new Server(selectedNetwork, Program.WebPort, Program.GamePort);
        try
        {
            await host.Start();
            server = host;
            change.Text = T("停止共享", "Stop sharing");
            UpdateStatus();
        }
        catch (Exception e)
        {
            await host.DisposeAsync();
            client.Text = T("请检查端口 34870 或切换网卡", "Check port 34870 or change the network");
            status.Text = T("启动失败   ·   ", "Cannot start   ·   ") + e.GetBaseException().Message;
            change.Text = T("重试连接", "Retry");
        }
    }

    private async Task Unbind()
    {
        var old = server;
        server = null;
        UpdateCode();
        if (old != null) await old.DisposeAsync();
        status.Text = T("已停止共享", "Sharing stopped");
        client.Text = T("游戏仍可正常运行", "Factorio can keep running");
        change.Text = T("开始共享", "Start sharing");
    }

    private void Launch()
    {
        if (Process.GetProcessesByName("factorio").Length > 0)
        {
            MessageBox.Show(this, T("异星工厂已经在运行。\n\n若已通过本程序启动，直接载入单人存档即可。否则请先保存并退出游戏，确认已启用 FactoryPad 模组，再从这里启动。",
                "If launched from FactoryPad, load a single-player save. Otherwise, save and quit, enable the mod and start the game here."), T("已有游戏窗口", "Factorio is already running"));
            return;
        }
        var steam = Registry.GetValue(@"HKEY_CURRENT_USER\Software\Valve\Steam", "SteamPath", null) as string;
        var path = Path.Combine(steam ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Steam"),
            "steamapps", "common", "Factorio", "bin", "x64", "factorio.exe");
        if (!File.Exists(path))
        {
            using var dialog = new OpenFileDialog { Title = T("选择异星工厂的 factorio.exe", "Select factorio.exe"), Filter = "Factorio|factorio.exe" };
            if (dialog.ShowDialog(this) != DialogResult.OK) return;
            path = dialog.FileName;
        }
        if (!Path.GetFileName(path).Equals("factorio.exe", StringComparison.OrdinalIgnoreCase)) return;
        try
        {
            Process.Start(new ProcessStartInfo(path, "--enable-lua-udp " + Program.GamePort)
            { UseShellExecute = false, WorkingDirectory = Path.GetDirectoryName(path)! });
        }
        catch (Exception ex) { MessageBox.Show(this, ex.Message, T("启动失败", "Unable to launch")); }
    }
}
