using System.Net.WebSockets;
using System.Text.Json;
using System.Threading.Channels;

namespace FactoryPad;

internal sealed class Connection(WebSocket socket, GameLink game, bool touch)
{
    private readonly Controller controller = new(game, touch);
    private readonly Channel<object> messages = Channel.CreateBounded<object>(16);
    private volatile string mode = "balanced";
    private long active = Environment.TickCount64;
    private long lastAck = Environment.TickCount64;
    private int sent, displayed, resumeAfter;
    private volatile bool hidden;

    public static async Task<Input?> Read(WebSocket socket, byte[] bytes, CancellationToken ct)
    {
        int used = 0;
        while (used < bytes.Length)
        {
            var part = await socket.ReceiveAsync(bytes.AsMemory(used), ct);
            if (part.MessageType != WebSocketMessageType.Text) return null;
            used += part.Count;
            if (part.EndOfMessage) return JsonSerializer.Deserialize<Input>(bytes.AsSpan(0, used), Wire.Json);
        }
        return null;
    }

    public static Task Write(WebSocket socket, object message, CancellationToken ct) =>
        socket.SendAsync(new ArraySegment<byte>(JsonSerializer.SerializeToUtf8Bytes(message, Wire.Json)), WebSocketMessageType.Text, true, ct);

    private async Task Listen(CancellationToken ct)
    {
        var bytes = new byte[2048];
        long period = Environment.TickCount64;
        int count = 0;
        while (!ct.IsCancellationRequested)
        {
            var m = await Read(socket, bytes, ct);
            if (m == null) return;
            var now = Environment.TickCount64;
            if (now - period > 1000) { period = now; count = 0; }
            if (++count > 480) return;
            Interlocked.Exchange(ref active, now);
            if (m.Type == "heartbeat") continue;
            if (m.Type == "visibility")
            {
                Volatile.Write(ref resumeAfter, Volatile.Read(ref sent));
                hidden = m.Mode != "visible";
                controller.Release();
                continue;
            }
            if (m.Type == "ack" && m.Frame is int n)
            {
                if (n > Volatile.Read(ref displayed) && n <= Volatile.Read(ref sent))
                {
                    Interlocked.Exchange(ref lastAck, now);
                    Volatile.Write(ref displayed, n);
                }
                continue;
            }
            if (m.Type == "quality") { mode = m.Mode ?? "balanced"; continue; }
            if (hidden) continue;
            if (m.Type != "release" && game.Condition == "ready" &&
                (Volatile.Read(ref displayed) <= Volatile.Read(ref resumeAfter) || now - Interlocked.Read(ref lastAck) > 1800)) continue;
            var data = await controller.Apply(m, ct);
            if (data != null && !messages.Writer.TryWrite(data)) return;
        }
    }

    private async Task Guard(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            long now = Environment.TickCount64;
            var idle = now - Interlocked.Read(ref active);
            if (hidden || idle > 1700 || game.Condition != "ready" || now - Interlocked.Read(ref lastAck) > 1800)
                controller.Release();
            controller.Observe(game.State);
            if (idle > 6500) return;
            await Task.Delay(90, ct);
        }
    }

    private async Task Stream(CancellationToken ct)
    {
        using var frames = new WindowFrames();
        long nextStatus = 0;
        string previous = "";
        long retry = 0;
        while (!ct.IsCancellationRequested)
        {
            long start = Environment.TickCount64;
            GameState? state = game.State;
            var condition = game.Condition;
            if (start < retry && condition == "ready") condition = "capture";
            if (condition != "ready") Volatile.Write(ref resumeAfter, Volatile.Read(ref sent));
            if (hidden) { await Task.Delay(90, ct); continue; }
            if (start >= nextStatus || previous != condition)
            {
                await Write(socket, new { type = "state", condition, game = state, armed = controller.Armed }, ct);
                previous = condition;
                nextStatus = start + 130;
            }
            while (messages.Reader.TryRead(out var data)) await Write(socket, data, ct);
            var profile = VideoMode.From(mode);
            var win = game.Window;
            if (condition == "ready" && win != null && Volatile.Read(ref sent) - Volatile.Read(ref displayed) < 2)
            {
                if (frames.Grab(win, profile, out var bytes))
                {
                    Interlocked.Increment(ref sent);
                    await socket.SendAsync(bytes, WebSocketMessageType.Binary, true, ct);
                }
                else retry = start + 550;
                await Task.Delay(Math.Max(1, (int)(1000 / profile.Fps - (Environment.TickCount64 - start))), ct);
            }
            else await Task.Delay(condition == "ready" ? 8 : 55, ct);
        }
    }

    public async Task Run(CancellationToken token)
    {
        using var cancel = CancellationTokenSource.CreateLinkedTokenSource(token);
        var tasks = new[] { Listen(cancel.Token), Guard(cancel.Token), Task.Run(() => Stream(cancel.Token), cancel.Token) };
        try { await Task.WhenAny(tasks); }
        finally
        {
            cancel.Cancel();
            controller.Release();
            try { await Task.WhenAll(tasks).WaitAsync(TimeSpan.FromSeconds(2)); }
            catch (Exception e) when (e is WebSocketException or OperationCanceledException or TimeoutException or JsonException or IOException) { }
            finally { controller.Release(); }
        }
    }
}
