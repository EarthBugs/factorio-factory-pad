// Draw moving tiles in memory. The top row encodes capture time and the state
// of W so tests measure what was actually drawn, not network packet counts.
// Also compiled by the standalone script tests with the windows target removed.
using System;
using System.Drawing;
using System.Threading;

namespace FactoryPad
{
    internal sealed class StreamFixture : IGameWindow
    {
        readonly Bitmap pattern;
        volatile bool key;
        volatile bool enabled = true;
        int captures, inputs;
        public bool Active { get { return enabled; } }
        public bool CanStream { get { return Active; } }
        public Size Size { get { return new Size(1920,1080); } }
        public static readonly StreamFixture Window = new StreamFixture();
        StreamFixture()
        {
            var r = new Random(12345);
            pattern = new Bitmap(2200,1080);
            using (var g = Graphics.FromImage(pattern))
            {
                g.Clear(Color.FromArgb(45, 54, 49));
                using (var brush = new SolidBrush(Color.Black))
                    for (int y=0; y<1080; y+=24)
                        for (int x=0; x<2200; x+=24)
                        {
                            brush.Color = Color.FromArgb(r.Next(45,180),r.Next(50,150),r.Next(55,180));
                            g.FillRectangle(brush,x,y,22,22);
                            g.DrawRectangle(Pens.DarkSlateGray,x+2,y+2,17,17);
                            g.FillEllipse(Brushes.DimGray,x+4,y+4,14,14);
                            g.DrawLine(Pens.LightGray,x+5,y+11,x+16,y+r.Next(4,16));
                        }
            }
        }
        public bool Capture(IntPtr hdc)
        {
            int stamp = (int)((DateTime.UtcNow.Ticks/10000 - 62135596800000L) & 0x0fffffff);
            if (key) stamp |= 0x10000000;
            var index = Interlocked.Increment(ref captures);
            using (var g = Graphics.FromHdc(hdc))
            {
                g.DrawImageUnscaled(pattern, -(index*4%252), 0);
                for (int i=0; i<29; i++)
                    g.FillRectangle((stamp & (1<<i)) != 0 ? Brushes.White : Brushes.Black, i*36,0,36,36);
            }
            return Active;
        }
        public bool Post(uint msg, UIntPtr value, IntPtr data, bool release = false)
        {
            if (value.ToUInt32() == 87 && (msg==0x100 || msg==0x101))
            {
                key = msg == 0x100;
                Interlocked.Increment(ref inputs);
            }
            return true;
        }
        public bool ToClient(double u, double v, out Point local, out Point screen)
        {
            local = screen = new Point((int)(u*Size.Width),(int)(v*Size.Height));
            return Active;
        }
        public object Command(string cmd)
        {
            if (cmd == "inactive") enabled = false;
            if (cmd == "active") enabled = true;
            return new { active = enabled, held = key, captures = captures, inputs = inputs };
        }
    }

#if STREAM_SCRIPT
    // This stub replaces the production Target class in memory. It can only
    // represent this isolated fixture. No real HWND, PID or capture API is used.
    internal sealed class Target
    {
        public static Target Find(int port) { return port == 34961 ? new Target() : null; }
        public bool SameProcess(Target other) { return other != null; }
        public string ExecutablePath() { return null; }
        public bool Available { get { return StreamFixture.Window.Active; } }
        public bool Alive { get { return true; } }
        public static bool SessionAvailable() { return false; }
        public IGameWindow Window() { return StreamFixture.Window; }
    }
    public static class StreamProbe
    {
        public static object Command(string cmd) { return StreamFixture.Window.Command(cmd); }
    }
#else
    internal static class StreamingChecks
    {
        public static async System.Threading.Tasks.Task Run()
        {
            var image = StreamFixture.Window;
            await using var server = new Server(Network.Local,34960,new GameLink(34961, _ => image));
            await server.Start();
            Console.WriteLine(System.Text.Json.JsonSerializer.Serialize(new { url=server.Url,code=server.Code }));
            while (await Console.In.ReadLineAsync() is string cmd && cmd != "stop")
                Console.WriteLine(System.Text.Json.JsonSerializer.Serialize(image.Command(cmd)));
        }
    }
#endif
}
