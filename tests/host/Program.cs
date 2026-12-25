using System.Net;
using System.Reflection;
using FactoryPad;
using ZXing;

internal static class Checks
{
    private static void Assert(bool ok, string message)
    {
        if (!ok) throw new InvalidOperationException(message);
    }

    [STAThread]
    public static void Main(string[] args)
    {
        if (args is ["--address", var expected])
        {
            string[] lines = Console.ReadLine()!.Split('/');
            Assert(lines.Length == 33 && lines.All(s => s.Length == 33), "QR dimensions");
            const int side = 33 * 7;
            byte[] raster = new byte[side * side * 3];
            for (int i = 0; i < raster.Length; i++)
                raster[i] = lines[i / 3 / side / 7][i / 3 % side / 7] == '1' ? (byte)0 : (byte)255;
            var qr = new BarcodeReaderGeneric().Decode(raster, side, side, RGBLuminanceSource.BitmapFormat.RGB24);
            Assert(qr?.Text == expected, "QR payload");
            Console.WriteLine("PASS in-game panel QR scan " + qr!.Text);
            return;
        }
        if (args is ["--icons", var executable])
        {
            IconChecks.Run(executable);
            return;
        }
        if (args is ["--stream"])
        {
            StreamingChecks.Run().GetAwaiter().GetResult();
            return;
        }
        if (args is ["--bridge"])
        {
            Bridge.Run().GetAwaiter().GetResult();
            return;
        }
        Application.SetHighDpiMode(HighDpiMode.PerMonitorV2);
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        var network = new Network(IPAddress.Parse("192.168.12.100"), 24, "Ethernet");
        foreach (var ip in new[] { "192.168.12.11", "192.168.12.190", "127.0.0.1" })
            Assert(network.Allows(IPAddress.Parse(ip)), ip);
        foreach (var ip in new[] { "192.168.13.100", "10.0.0.1", "172.20.9.4", "203.0.113.9", "::ffff:192.168.12.4", "0.0.0.0" })
            Assert(!network.Allows(IPAddress.Parse(ip)), ip);
        var subnet = new Network(IPAddress.Parse("10.0.0.10"), 27, "LAN");
        Assert(subnet.Allows(IPAddress.Parse("10.0.0.31")) && !subnet.Allows(IPAddress.Parse("10.0.0.32")), "non-byte subnet");
        Assert(!Network.Local.Allows(network.Address), "local mode");
        var extra = SubnetExemptions.Parse("172.16.7.8/16; 192.168.13.27/27, 172.16.0.0/16");
        Assert(extra.Text == "172.16.0.0/16, 192.168.13.0/27", "canonical CIDRs");
        foreach (var ip in new[] { "172.16.0.9", "172.16.255.254", "192.168.13.31", "192.168.12.11" })
            Assert(network.Allows(IPAddress.Parse(ip), extra), "allowed: " + ip);
        foreach (var ip in new[] { "172.15.255.254", "172.17.0.1", "192.168.13.32", "8.8.8.8" })
            Assert(!network.Allows(IPAddress.Parse(ip), extra), "blocked: " + ip);
        Assert(!Network.Local.Allows(IPAddress.Parse("172.16.0.9"), extra), "local ignores exemptions");
        foreach (var bad in new[] { "0.0.0.0/0", "172.16.0.0/11", "192.168.0.0/15", "10.0.0.1/33",
            "192.168.256.1/32", "::ffff:172.16.0.0/112", "172.16.0/16", "10.0.0.0/8,8.8.8.8/32" })
        {
            bool rejected = false;
            try { SubnetExemptions.Parse(bad); }
            catch (ArgumentException) { rejected = true; }
            Assert(rejected, "must reject: " + bad);
        }
        Console.WriteLine("PASS LAN boundaries");
        static byte[] Text(string text) => System.Text.Encoding.UTF8.GetBytes(text);
        static string Row(string key, string data) => key+" "+Text(data).Length+"\n"+data;
        static bool Valid(string text, bool script = false)
        {
            byte[] bytes = Text(text);
            string hash = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(bytes));
            var files = ModWeb.Parse(bytes, hash, script);
            if (files == null) return false;
            var page = System.Text.Encoding.UTF8.GetString(files["/"].Choose("", out _));
            return page.Contains("掌上工厂") && page.Contains("data-mod-web") && page.Contains("data-script") == script;
        }
        string bundle = Row("index.html", "<html lang=\"zh\">掌上工厂</html>") + Row("app.css","a{}") + Row("app.js","ok()");
        Assert(Valid(bundle) && Valid(bundle, true) && Valid(bundle+Row("future.js","ok")), "mod web text");
        Assert(ModWeb.Parse(Text(bundle),new string('0',64),false) == null, "wrong web fingerprint");
        foreach (var tail in new[] { "../bad.js 1\nX", "app.js 1\nX", "test.ps1 1\nX", "x.js 12\nX",
                                      "pairing 1\nX", "connect 1\nX", "test.json 1\nX", "index.html 1\nx" })
            Assert(!Valid(bundle+tail), "invalid web entry: "+tail);
        Assert(!Valid(bundle[..^1]) && !Valid(Row("app.js","ok")), "incomplete archive");
        Console.WriteLine("PASS mod web integrity, script marker, UTF-8, new JS, reserved paths and truncation");
        foreach (string key in new[] { "MetaLeft", "OSLeft", "Process", "LaunchMail", "BrowserHome", "F24", "Win", "Super", "Power", "Key1" })
            Assert(NativeInput.VirtualKey(key) == 0, key);
        foreach (string key in new[] { "KeyM", "KeyE", "KeyQ", "KeyW", "F1", "F12", "Escape", "AltLeft", "ShiftRight", "ArrowUp", "ControlLeft" })
            Assert(NativeInput.VirtualKey(key) != 0, key);
        Console.WriteLine("PASS keyboard mapping");
        foreach (bool armed in new[] { false, true })
            foreach (string item in new[] { "empty", "transport-belt", "cut-paste-tool", "blueprint", "deconstruction-planner" })
                foreach (string? intent in new string?[] { null, "right", "left", "remove" })
                {
                    bool allowed = Controller.AllowsTouch(intent, armed, item);
                    bool planner = item == "deconstruction-planner";
                    Assert(allowed == (planner == armed && intent == (planner ? "remove" : "left")), "touch intent");
                }
        Console.WriteLine("PASS 40 touch and removal combinations");
        var machine = new GameState(true, 1, 0, 0, 1, 1440, 900, 1, "empty", 1, "nauvis", 0, 0);
        var tap = System.Text.Json.JsonSerializer.Deserialize<Input>(
            """{"type":"tap","action":"panel","button":2,"gui":1,"x":0.5,"y":0.5}""", Wire.Json)!;
        foreach (int? button in new int?[] { null, -1, 0, 1, 2, 3, 4 })
            Assert(Controller.PanelClick(tap with { Button = button }, machine) == (button is >= 0 and <= 2), "panel buttons");
        Assert(!Controller.PanelClick(tap with { Action = "remove" }, machine), "no removal in panel");
        Assert(!Controller.PanelClick(tap, machine with { Gui = 0 }), "no panel clicks on the map");
        Assert(!Controller.PanelClick(tap, machine with { Gui = 3 }), "no stale panel clicks");
        Assert(!Controller.PanelClick(tap, machine with { Remote = false }), "no touch control outside remote view");
        Assert(!Controller.PanelClick(tap, machine with { Item = "deconstruction-planner" }), "no planner in panel");
        foreach (string value in new[] { "0", "42", "-2147483648", "0.000005", "-25.31" })
            Assert(Controller.IsNumber(value), "number: " + value);
        foreach (string? value in new string?[] { null, "", "-", "a42", "42\n", "+5", "5e3", "1.", "2.3.4", "0.1234567", "1234567890123", "１", "12 34" })
            Assert(!Controller.IsNumber(value), "bad number accepted");
        Console.WriteLine("PASS machine panel boundaries and numeric input");
        var asm = typeof(Dashboard).Assembly;
        string[] names = asm.GetManifestResourceNames();
        Assert(names.Contains("Web/stream.js"), "streaming player");
        foreach (string path in new[] { "Web/index.html", "Web/gestures.js", "Web/panel.js", "Web/atlas.js", "Web/drawers.js", "Web/networks.js", "Web/review.js", "Web/trains.js", "Web/guides.js", "Web/plans.js", "Web/station.js", "Web/overview.js", "Web/transport.js", "Web/world.js", "Web/buildings.js", "Web/widgets.js", "Web/machines.js", "Web/game-icons.js", "Web/lod.js", "Licenses/libwebp.txt", "Web/belt-items.js", "Web/icons-logistics.js", "Web/icons-factory.js", "Web/icons-materials.js", "Web/icons-tools.js", "Web/locale.js", "Web/app.css", "Web/app.js", "Web/logo.svg", "Licenses/QRCoder.txt", "Licenses/FactoryPad.txt", "Licenses/DotNet.txt" })
            Assert(names.Contains(path), path);
        Assert(names.All(n => n.StartsWith("Web/") || n.StartsWith("Licenses/")), "unexpected assembly resource");
        Console.WriteLine("PASS self-contained assets and licenses");

        // Render the form in memory. The IP and pairing value are fixtures.
        foreach (bool chinese in new[] { true, false })
        foreach (bool requiresCode in new[] { true, false })
        {
            var previewNetwork = new Network(IPAddress.Parse("192.168.255.254"), 24, chinese ? "家庭网络" : "Home network");
            using var form = new Dashboard(previewNetwork, chinese);
            Assert(form.Controls.OfType<CheckBox>().Single(c => c.Name == "allowBackground").Checked, "Background default");
            var selector = form.Controls.OfType<Button>().Single(c => c.Name == "network");
            Assert(selector.Text.Contains(previewNetwork.ToString()), "Missing network selector");
            const string url = "http://192.168.255.254:34870/";
            string payload = requiresCode ? url + "#0123456789ABCDEF0123456789ABCDEF01234567" : url;
            form.DisplayPairing(url, requiresCode ? "12345678" : "", payload);
            Assert(form.Controls.OfType<CheckBox>().Single(c => c.Name == "requirePairingCode").Checked == requiresCode, "Pairing checkbox");
            static void Realize(Control c)
            {
                _ = c.Handle;
                foreach (Control child in c.Controls) Realize(child);
            }
            Realize(form);
            form.PerformAutoScale();
            form.PerformLayout();
            using var canvas = new Bitmap(form.Width, form.Height);
            form.DrawToBitmap(canvas, new Rectangle(Point.Empty, canvas.Size));
            var output = Path.GetFullPath("agent/temp/dashboard");
            Directory.CreateDirectory(output);
            canvas.Save(Path.Combine(output, (requiresCode ? "preview" : "no-code")+(chinese ? ".png" : "-en.png")), System.Drawing.Imaging.ImageFormat.Png);
            var rgb = new byte[3 * canvas.Width * canvas.Height];
            var pos = 0;
            for (int y = 0; y < canvas.Height; ++y) for (int x = 0; x < canvas.Width; ++x)
            {
                Color c = canvas.GetPixel(x, y);
                rgb[pos++] = c.R; rgb[pos++] = c.G; rgb[pos++] = c.B;
            }
            var reader = new BarcodeReaderGeneric();
            var result = reader.Decode(rgb, canvas.Width, canvas.Height, RGBLuminanceSource.BitmapFormat.RGB24);
            Assert(result?.Text == payload, "QR failed to decode");
            Console.WriteLine("PASS QR round trip from rendered dashboard " + (chinese ? "zh-CN" : "en"));
        }
    }
}
