using System.Collections.Concurrent;
using System.Text.Json;
using FactoryPad;

// No HWND and no desktop access. This process is built only by the test project.
// The production web server, JPEG encoder, input dispatcher and UDP transport
// remain unchanged. The actual game runs the packaged mod in --test-scenario.
internal sealed class Bridge : IGameWindow
{
    private readonly ConcurrentQueue<object> events = new();
    private volatile bool active = true;
    public bool Active => active;
    public bool CanStream => Active;
    public Size Size => new(1920, 1080);

    public bool Capture(nint hdc)
    {
        using var canvas = Graphics.FromHdc(hdc);
        canvas.Clear(Color.FromArgb(34, 66, 76));
        for (int x = 0; x < Size.Width; x += 40) canvas.DrawLine(Pens.SlateGray, x, 0, x, Size.Height);
        for (int y = 0; y < Size.Height; y += 40) canvas.DrawLine(Pens.SlateGray, 0, y, Size.Width, y);
        canvas.FillEllipse(Brushes.Orange, 918, 498, 84, 84);
        return Active;
    }

    public bool Post(uint msg, nuint key, nint data, bool release = false)
    {
        if (!Active && !release) return false;
        events.Enqueue(new { msg, key = (uint)key, data = (int)data, release });
        return true;
    }

    public bool ToClient(double u, double v, out Point local, out Point screen)
    {
        local = screen = new((int)(u * Size.Width), (int)(v * Size.Height));
        return Active;
    }

    public static async Task Run()
    {
        var surface = new Bridge();
        await using var server = new Server(Network.Local, 34877, new GameLink(34878, _ => surface));
        await server.Start();
        Console.WriteLine(JsonSerializer.Serialize(new { url = server.Url, code = server.Code }));
        while (await Console.In.ReadLineAsync() is string request && request != "stop")
        {
            if (request == "background") surface.active = false;
            if (request == "foreground") surface.active = true;
            var entries = new List<object>();
            while (surface.events.TryDequeue(out var e)) entries.Add(e);
            Console.WriteLine(JsonSerializer.Serialize(new { events = entries, state = server.Game.State }, Wire.Json));
        }
    }
}
