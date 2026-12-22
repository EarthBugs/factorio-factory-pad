// Used by the .NET app and by Windows PowerShell 5.1. Keep this file C# 5 compatible.
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;

#nullable disable
namespace FactoryPad
{
    // The executable has one implementation, backed by the verified Factorio HWND.
    // Integration tests can replace that last step with an in-memory target.
    internal interface IGameWindow
    {
        bool Active { get; }
        bool CanStream { get; }
        Size Size { get; }
        bool Capture(IntPtr hdc);
        bool Post(uint msg, UIntPtr key, IntPtr data, bool release = false);
        bool ToClient(double u, double v, out Point local, out Point screen);
    }

    // A live Factorio process must own the loopback socket. Never use the title of
    // the foreground window to pick a target, and never fall back to desktop capture.
    internal sealed class GameWindow : IGameWindow
    {
        readonly int Pid;
        readonly IntPtr Handle;
        internal readonly Target Owner;
        private GameWindow(Target owner, int pid, IntPtr handle) { Owner = owner; Pid = pid; Handle = handle; }
        public override bool Equals(object obj)
        {
            var other = obj as GameWindow;
            return other != null && Pid == other.Pid && Handle == other.Handle && Owner.SameProcess(other.Owner);
        }
        public override int GetHashCode() { return Pid ^ Handle.GetHashCode(); }
        [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hwnd, out int id);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassName(IntPtr hwnd, StringBuilder text, int capacity);
        [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr hwnd);
        [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr hwnd);
        [DllImport("user32.dll")] private static extern bool GetClientRect(IntPtr hwnd, out Rect r);
        [DllImport("user32.dll")] private static extern bool ClientToScreen(IntPtr hwnd, ref Point point);
        [DllImport("user32.dll")] private static extern IntPtr WindowFromPoint(Point point);
        [DllImport("user32.dll")] private static extern bool GetCursorPos(out Point point);
        [DllImport("user32.dll")] private static extern bool SetCursorPos(int x, int y);
        [DllImport("user32.dll")] private static extern bool PrintWindow(IntPtr hwnd, IntPtr hdc, uint flags);
        [DllImport("user32.dll")] private static extern bool PostMessageW(IntPtr hwnd, uint message, UIntPtr key, IntPtr data);
        [DllImport("user32.dll")] internal static extern uint MapVirtualKeyW(uint code, uint map);
        [StructLayout(LayoutKind.Sequential)] private struct Rect { public int Left, Top, Right, Bottom; }

        internal static IGameWindow Find(int port)
        {
            var target = Target.Find(port);
            if (target == null) return null;
            // A zero handle can represent the owner of a Lua socket but can
            // never capture a frame or receive window messages.
            return target.Window() ?? new GameWindow(target, 0, IntPtr.Zero);
        }

        internal static GameWindow FromProcess(Target owner, int pid, IntPtr handle)
        {
            var win = new GameWindow(owner, pid, handle);
            var name = new StringBuilder(80);
            return win.IsAlive && GetClassName(handle, name, 80) > 0 &&
                name.ToString().StartsWith("SDL", StringComparison.Ordinal) ? win : null;
        }
        private bool IsAlive
        {
            get
            {
                int id;
                return Handle != IntPtr.Zero && GetWindowThreadProcessId(Handle, out id) != 0 && id == Pid;
            }
        }
        public bool Active { get { return IsAlive && GetForegroundWindow() != IntPtr.Zero && Target.SessionAvailable(); } }
        public bool CanStream { get { return Active && IsWindowVisible(Handle) && !IsIconic(Handle); } }
        public Size Size
        {
            get
            {
                Rect r;
                return IsAlive && GetClientRect(Handle, out r) ? new Size(r.Right, r.Bottom) : Size.Empty;
            }
        }
        public bool Capture(IntPtr hdc) { return CanStream && PrintWindow(Handle, hdc, 3) && CanStream; }
        public bool Post(uint msg, UIntPtr key, IntPtr data, bool release = false)
        {
            return (release ? IsAlive : Active) && PostMessageW(Handle, msg, key, data);
        }

        public bool ToClient(double u, double v, out Point local, out Point screen)
        {
            local = screen = Point.Empty;
            var size = Size;
            if (!CanStream || size.Width < 64 || size.Height < 64 || !(u >= 0 && u <= 1 && v >= 0 && v <= 1)) return false;
            local = screen = new Point(Math.Min((int)(size.Width * u), size.Width - 1), Math.Min((int)(size.Height * v), size.Height - 1));
            if (!ClientToScreen(Handle, ref screen)) return false;
            // Background input is delivered to Factorio by window handle. Never
            // move the physical pointer or send input to a covering application.
            if (GetForegroundWindow() != Handle) return Active;
            if (WindowFromPoint(screen) != Handle) return false;
            // Factorio samples both SDL's cursor and the position in mouse messages.
            // Keep them aligned so highlights and the clicked entity do not diverge.
            // All button and keyboard messages still go to this game window only.
            Point cursor;
            if (!GetCursorPos(out cursor) || cursor != screen)
            {
                if (!Active || GetForegroundWindow() != Handle || !SetCursorPos(screen.X, screen.Y)) return false;
            }
            return Active;
        }
    }

    internal struct VideoMode
    {
        public readonly int MaxWidth, MaxHeight, Fps, Quality, Bitrate;
        private VideoMode(int width, int height, int fps, int quality, int bitrate)
        {
            MaxWidth = width; MaxHeight = height; Fps = fps; Quality = quality; Bitrate = bitrate;
        }
        internal static VideoMode From(string name, bool avc, int reduction)
        {
            int level = (name == "smooth" ? 1 : name == "detail" ? -1 : 0) + reduction;
            if (level < 0) return new VideoMode(1920, 1440, avc ? 60 : 35, 81, 18500);
            if (level == 0) return new VideoMode(1440, 1080, avc ? 60 : 45, 69, 10800);
            if (level == 1) return new VideoMode(1024, 720, avc ? 60 : 50, 57, 5200);
            if (level == 2) return new VideoMode(800, 600, avc ? 60 : 32, 48, 3300);
            return new VideoMode(640, 480, avc ? 60 : 25, 40, 1950);
        }
    }

    internal sealed class WindowFrames : IDisposable
    {
        private static readonly ImageCodecInfo Jpeg = ImageCodecInfo.GetImageEncoders().First(x => x.FormatID == ImageFormat.Jpeg.Guid);
        private Bitmap source, scaled;
        private Graphics target, scaler;
        private readonly MemoryStream buffer = new MemoryStream(512 * 1024);
        private readonly EncoderParameters parameters = new EncoderParameters(1);
        private int quality;

        public Bitmap Grab(IGameWindow game)
        {
            if (!game.CanStream) return null;
            var size = game.Size;
            if (size.Width < 160 || size.Height < 120 || (long)size.Width * size.Height > 40000000) return null;
            if (source == null || source.Size != size)
            {
                if (target != null) target.Dispose();
                if (source != null) source.Dispose();
                source = new Bitmap(size.Width, size.Height, PixelFormat.Format32bppRgb);
                target = Graphics.FromImage(source);
            }
            var dc = target.GetHdc();
            try { if (!game.Capture(dc)) return null; }
            finally { target.ReleaseHdc(dc); }
            return game.CanStream ? source : null;
        }

        public ArraySegment<byte> EncodeJpeg(VideoMode mode)
        {
            var size = source.Size;
            Bitmap frame = source;
            double factor = Math.Min((double)mode.MaxWidth / size.Width, (double)mode.MaxHeight / size.Height);
            if (factor < 1)
            {
                var output = new Size((int)Math.Round(size.Width * factor), (int)Math.Round(size.Height * factor));
                if (scaled == null || scaled.Size != output)
                {
                    if (scaler != null) scaler.Dispose();
                    if (scaled != null) scaled.Dispose();
                    scaled = new Bitmap(output.Width, output.Height, PixelFormat.Format32bppRgb);
                    scaler = Graphics.FromImage(scaled);
                    scaler.CompositingMode = CompositingMode.SourceCopy;
                    scaler.InterpolationMode = InterpolationMode.Bilinear;
                    scaler.PixelOffsetMode = PixelOffsetMode.Half;
                }
                scaler.DrawImage(source, new Rectangle(Point.Empty, output), 0, 0, size.Width, size.Height, GraphicsUnit.Pixel);
                frame = scaled;
            }
            if (quality != mode.Quality)
            {
                quality = mode.Quality;
                if (parameters.Param[0] != null) parameters.Param[0].Dispose();
                parameters.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, (long)quality);
            }
            buffer.SetLength(0);
            frame.Save(buffer, Jpeg, parameters);
            return new ArraySegment<byte>(buffer.GetBuffer(), 0, checked((int)buffer.Length));
        }

        public void ReleaseSurfaces()
        {
            if (target != null) target.Dispose();
            if (scaler != null) scaler.Dispose();
            if (source != null) source.Dispose();
            if (scaled != null) scaled.Dispose();
            target = scaler = null;
            source = scaled = null;
        }
        public void Dispose()
        {
            ReleaseSurfaces();
            buffer.Dispose();
            parameters.Dispose();
        }
    }
}
