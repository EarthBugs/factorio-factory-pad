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
        Console.WriteLine("PASS LAN boundaries");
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
        foreach (string path in new[] { "Web/index.html", "Web/gestures.js", "Web/panel.js", "Web/locale.js", "Web/app.css", "Web/app.js", "Web/logo.svg", "Licenses/QRCoder.txt", "Licenses/FactoryPad.txt", "Licenses/DotNet.txt" })
            Assert(names.Contains(path), path);
        Assert(names.All(n => n.StartsWith("Web/") || n.StartsWith("Licenses/")), "unexpected assembly resource");
        Console.WriteLine("PASS self-contained assets and licenses");

        // Render the form in memory. The IP and pairing value are fixtures.
        foreach (bool chinese in new[] { true, false })
        {
            var previewNetwork = new Network(IPAddress.Parse("192.168.255.254"), 24, chinese ? "家庭网络" : "Home network");
            using var form = new Dashboard(previewNetwork, chinese);
            var selector = form.Controls.OfType<Button>().Single(c => c.Name == "network");
            Assert(selector.Text.Contains(previewNetwork.ToString()), "Missing network selector");
            const string url = "http://192.168.255.254:34870/";
            const string payload = url + "#0123456789ABCDEF0123456789ABCDEF01234567";
            form.DisplayPairing(url, "12345678", payload);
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
            canvas.Save(Path.Combine(output, chinese ? "preview.png" : "preview-en.png"), System.Drawing.Imaging.ImageFormat.Png);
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
