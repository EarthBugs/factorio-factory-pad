using System.Diagnostics;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;

namespace FactoryPad;

// The executable has one implementation, backed by the verified Factorio HWND.
// Integration tests can replace that last step with an in-memory target.
internal interface IGameWindow
{
    bool Active { get; }
    Size Size { get; }
    bool Capture(nint hdc);
    bool Post(uint msg, nuint key, nint data, bool release = false);
    bool ToClient(double u, double v, out Point local, out Point screen);
}

// A live Factorio process must own the loopback socket. Never use the title of
// the foreground window to pick a target, and never fall back to desktop capture.
internal sealed record GameWindow(int Pid, nint Handle) : IGameWindow
{
    [DllImport("iphlpapi.dll")]
    private static extern uint GetExtendedUdpTable(nint table, ref int size, bool sort, int family, int kind, int reserved);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(nint hwnd, out int id);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassName(nint hwnd, StringBuilder text, int capacity);
    [DllImport("user32.dll")] private static extern nint GetForegroundWindow();
    [DllImport("user32.dll")] private static extern bool IsIconic(nint hwnd);
    [DllImport("user32.dll")] private static extern bool GetClientRect(nint hwnd, out Rect r);
    [DllImport("user32.dll")] private static extern bool ClientToScreen(nint hwnd, ref Point point);
    [DllImport("user32.dll")] private static extern nint WindowFromPoint(Point point);
    [DllImport("user32.dll")] private static extern bool GetCursorPos(out Point point);
    [DllImport("user32.dll")] private static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] private static extern bool PrintWindow(nint hwnd, nint hdc, uint flags);
    [DllImport("user32.dll")] private static extern bool PostMessageW(nint hwnd, uint message, nuint key, nint data);
    [DllImport("user32.dll")] internal static extern uint MapVirtualKeyW(uint code, uint map);
    [StructLayout(LayoutKind.Sequential)] private struct Rect { public int Left, Top, Right, Bottom; }

    internal static GameWindow? Find(int port)
    {
        int size = 0;
        GetExtendedUdpTable(0, ref size, false, 2, 1, 0);
        if (size < 4 || size > 16_000_000) return null;
        var memory = Marshal.AllocHGlobal(size);
        try
        {
            if (GetExtendedUdpTable(memory, ref size, false, 2, 1, 0) != 0) return null;
            int count = Math.Min(Marshal.ReadInt32(memory), (size - 4) / 12);
            for (int i = 0; i < count; ++i)
            {
                int row = 4 + 12 * i;
                if (Marshal.ReadInt32(memory, row) != 0x0100007f ||
                    (ushort)IPAddress.NetworkToHostOrder(Marshal.ReadInt16(memory, row + 4)) != port) continue;
                using var proc = Process.GetProcessById(Marshal.ReadInt32(memory, row + 8));
                if (!proc.ProcessName.Equals("factorio", StringComparison.OrdinalIgnoreCase)) continue;
                var window = new GameWindow(proc.Id, proc.MainWindowHandle);
                var name = new StringBuilder(80);
                if (window.IsAlive && GetClassName(window.Handle, name, 80) > 0 &&
                    name.ToString().StartsWith("SDL", StringComparison.Ordinal)) return window;
            }
        }
        catch (Exception ex) when (ex is ArgumentException or InvalidOperationException or System.ComponentModel.Win32Exception) { }
        finally { Marshal.FreeHGlobal(memory); }
        return null;
    }

    internal bool IsAlive => Handle != 0 && GetWindowThreadProcessId(Handle, out int id) != 0 && id == Pid;
    public bool Active => IsAlive && GetForegroundWindow() == Handle && !IsIconic(Handle);
    public Size Size => IsAlive && GetClientRect(Handle, out var r) ? new(r.Right, r.Bottom) : Size.Empty;
    public bool Capture(nint hdc) => Active && PrintWindow(Handle, hdc, 3) && Active;
    public bool Post(uint msg, nuint key, nint data, bool release = false) =>
        (release ? IsAlive : Active) && PostMessageW(Handle, msg, key, data);

    public bool ToClient(double u, double v, out Point local, out Point screen)
    {
        local = screen = default;
        var size = Size;
        if (!Active || size.Width < 64 || size.Height < 64 || u is < 0 or > 1 || v is < 0 or > 1) return false;
        local = screen = new(Math.Min((int)(size.Width * u), size.Width - 1), Math.Min((int)(size.Height * v), size.Height - 1));
        if (!ClientToScreen(Handle, ref screen) || WindowFromPoint(screen) != Handle) return false;
        // Factorio samples both SDL's cursor and the position in mouse messages.
        // Keep them aligned so highlights and the clicked entity do not diverge.
        // All button and keyboard messages still go to this game window only.
        if (!GetCursorPos(out var cursor) || cursor != screen)
        {
            if (!Active || !SetCursorPos(screen.X, screen.Y)) return false;
        }
        return Active;
    }
}

internal readonly record struct VideoMode(int MaxWidth, int MaxHeight, int Fps, int Quality)
{
    internal static VideoMode From(string? name) => name switch
    {
        "smooth" => new(1024, 720, 24, 63),
        "detail" => new(1920, 1440, 25, 84),
        _ => new(1440, 1080, 24, 74)
    };
}

internal sealed class WindowFrames : IDisposable
{
    private static readonly ImageCodecInfo Jpeg = ImageCodecInfo.GetImageEncoders().First(x => x.FormatID == ImageFormat.Jpeg.Guid);
    private Bitmap? source, scaled;
    private Graphics? target, scaler;
    private readonly MemoryStream buffer = new(512 * 1024);
    private readonly EncoderParameters parameters = new(1);
    private int quality;

    public bool Grab(IGameWindow game, VideoMode mode, out ArraySegment<byte> result)
    {
        result = default;
        if (!game.Active) return false;
        var size = game.Size;
        if (size.Width < 160 || size.Height < 120 || (long)size.Width * size.Height > 40_000_000) return false;
        if (source?.Size != size)
        {
            target?.Dispose();
            source?.Dispose();
            source = new Bitmap(size.Width, size.Height, PixelFormat.Format32bppRgb);
            target = Graphics.FromImage(source);
        }
        var dc = target!.GetHdc();
        try { if (!game.Capture(dc)) return false; }
        finally { target.ReleaseHdc(dc); }
        Bitmap frame = source;
        double factor = Math.Min((double)mode.MaxWidth / size.Width, (double)mode.MaxHeight / size.Height);
        if (factor < 1)
        {
            var output = new Size((int)Math.Round(size.Width * factor), (int)Math.Round(size.Height * factor));
            if (scaled?.Size != output)
            {
                scaler?.Dispose();
                scaled?.Dispose();
                scaled = new Bitmap(output.Width, output.Height, PixelFormat.Format32bppRgb);
                scaler = Graphics.FromImage(scaled);
                scaler.CompositingMode = CompositingMode.SourceCopy;
                scaler.InterpolationMode = InterpolationMode.Bilinear;
                scaler.PixelOffsetMode = PixelOffsetMode.Half;
            }
            scaler!.DrawImage(source, new Rectangle(Point.Empty, output), 0, 0, size.Width, size.Height, GraphicsUnit.Pixel);
            frame = scaled;
        }
        if (quality != mode.Quality)
        {
            quality = mode.Quality;
            parameters.Param[0]?.Dispose();
            parameters.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, (long)quality);
        }
        buffer.SetLength(0);
        frame.Save(buffer, Jpeg, parameters);
        return game.Active && buffer.TryGetBuffer(out result);
    }

    public void Dispose()
    {
        target?.Dispose();
        scaler?.Dispose();
        source?.Dispose();
        scaled?.Dispose();
        buffer.Dispose();
        parameters.Dispose();
    }
}
