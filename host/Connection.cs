using System.Net.WebSockets;
using System.Text.Json;
using System.Threading.Channels;

namespace FactoryPad;

internal sealed class Connection(WebSocket socket, GameLink game, bool touch)
{
    private readonly Controller controller = new(game, touch);
    private readonly IconLibrary icons = new();
    private readonly Channel<object> messages = Channel.CreateBounded<object>(16);
    private readonly SemaphoreSlim writer = new(1, 1);
    private long active = Environment.TickCount64;
    private volatile bool hidden;
    // A touch connection starts with no capture object, no JPEG encoder and
    // no video acknowledgements. Only an explicit request enables capture.
    private volatile bool video = !touch;
    private long zoomThrottle;
    private long beltThrottle;
    private long unitThrottle;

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

    private async Task Send(object? message, ArraySegment<byte> binary, CancellationToken ct)
    {
        await writer.WaitAsync(ct);
        try
        {
            if (message != null) await Write(socket, message, ct);
            if (binary.Count != 0) await socket.SendAsync(binary, WebSocketMessageType.Binary, true, ct);
        }
        finally { writer.Release(); }
    }

    private async Task Listen(VideoPipe pipe, CancellationToken ct)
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
                hidden = m.Mode != "visible";
                pipe.SetTarget(null);
                controller.Release();
                continue;
            }
            if (m.Type == "ack" && m.Frame is int n)
            {
                pipe.Ack(n);
                continue;
            }
            if (m.Type == "quality") { pipe.SetQuality(m.Mode, !touch && m.Code == "avc"); continue; }
            if (hidden) continue;
            if (m.Type == "icons")
            {
                var target = touch && !video ? game.IconTarget() : null;
                if (m.Mode == "sprite")
                {
                    await Send(icons.Frame(target, game.Port, m.Page ?? -1, m.Ids, m.Steps ?? 0, m.Code == "png"), default, ct);
                    continue;
                }
                int offset = m.Mode is "part" or "belt" ? m.Steps ?? -1 : -1;
                await Send(icons.Get(target, m.Page ?? -1, m.Ids, offset, m.Mode == "belt", game.AllowBackground), default, ct);
                continue;
            }
            if (touch && m.Type == "video")
            {
                controller.Release();
                pipe.SetTarget(null);
                controller.Video = m.Down;
                video = m.Down;
                continue;
            }
            if (m.Type == "atlas")
            {
                if (!touch || video) continue;
                if (m.Mode == "belts")
                {
                    if (now - beltThrottle < 12) continue;
                    beltThrottle = now;
                }
                else if (m.Mode == "units")
                {
                    if (now - unitThrottle < 45) continue;
                    unitThrottle = now;
                }
                else
                {
                    if (now - zoomThrottle < 12) continue;
                    zoomThrottle = now;
                }
            }
            if (video && m.Type != "release" && game.Status(true) == "ready" && !pipe.Fresh) continue;
            var data = await controller.Apply(m, ct);
            if (data != null && !messages.Writer.TryWrite(data)) return;
        }
    }

    private async Task Guard(VideoPipe pipe, CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            long now = Environment.TickCount64;
            var idle = now - Interlocked.Read(ref active);
            if (hidden || idle > 1700 || game.Status(video) != "ready" || (video && !pipe.Fresh))
                controller.Release();
            controller.Observe(game.State);
            if (idle > 6500) return;
            await Task.Delay(90, ct);
        }
    }

    private async Task Stream(VideoPipe pipe, CancellationToken ct)
    {
        long nextStatus = 0;
        long heartbeat = 0;
        GameState? reported = null;
        bool reportedArmed = false;
        string previous = "";
        bool previousVideo = false;
        while (!ct.IsCancellationRequested)
        {
            long start = Environment.TickCount64;
            GameState? state = game.State;
            var sendVideo = video;
            var condition = game.Status(sendVideo);
            if (condition == "unavailable") state = null;
            if (touch && state is { Pocket: < 2 } && condition == "ready") condition = "upgrade";
            if (video && game.Window is { CanStream: false } && condition == "ready") condition = "minimized";
            if (video && pipe.CaptureFailed && condition == "ready") condition = "capture";
            if (hidden || !video || condition != "ready") pipe.SetTarget(null);
            if (hidden) { reported = null; await Task.Delay(90, ct); continue; }
            if (start >= nextStatus || previous != condition || previousVideo != sendVideo)
            {
                bool armed = controller.Armed;
                bool simple = !sendVideo && condition == "ready" && state is { Remote: true, Gui: 0 };
                // The simple map has its own animations. Skip identical
                // game states between heartbeats, never a change of tool.
                if (!simple || start >= heartbeat || armed != reportedArmed ||
                    state == null || reported == null || !state.SameMapState(reported))
                {
                    await Send(new { type = "state", condition, game = state, armed, video=sendVideo, supportsVideo = true }, default, ct);
                    reported = simple ? state : null;
                    reportedArmed = armed;
                    heartbeat = start + 390;
                }
                previous = condition;
                previousVideo = sendVideo;
                nextStatus = start + 130;
            }
            while (messages.Reader.TryRead(out var data)) await Send(data, default, ct);
            if (sendVideo && video && !hidden && condition == "ready") pipe.SetTarget(game.Window);
            await Task.Delay(condition == "ready" ? 8 : 55, ct);
        }
    }

    public async Task Run(CancellationToken token)
    {
        using var cancel = CancellationTokenSource.CreateLinkedTokenSource(token);
        using var pipe = new VideoPipe((header, frame) => Send(header, frame, cancel.Token).GetAwaiter().GetResult(), socket.Abort);
        var tasks = new[] { Listen(pipe, cancel.Token), Guard(pipe, cancel.Token), Task.Run(() => Stream(pipe, cancel.Token), cancel.Token) };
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
