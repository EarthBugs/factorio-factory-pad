using System.Collections.Concurrent;
using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace FactoryPad;

internal sealed record GameState(bool Remote, long Tick, double X, double Y, double Zoom, int W, int H,
    double Density, string Item, int Gui, string Surface, int Undo, int Redo)
{
    [JsonIgnore] public long Seen { get; } = Environment.TickCount64;
    [JsonIgnore] public long Age => Environment.TickCount64 - Seen;
}

internal sealed record Reply(GameState State, JsonElement? Catalog);

internal static class Wire
{
    internal static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        NumberHandling = JsonNumberHandling.Strict,
        MaxDepth = 10
    };
}

// This is a local, narrow protocol. It never forwards arbitrary JSON, commands,
// Lua or key codes from the network to the Factorio API.
internal sealed class GameLink(int port, Func<int, IGameWindow?> locate) : IDisposable
{
    private readonly UdpClient socket = new(new IPEndPoint(IPAddress.Loopback, 0));
    private readonly CancellationTokenSource stopping = new();
    private readonly ConcurrentDictionary<long, TaskCompletionSource<Reply>> waiting = new();
    private readonly string nonce = Convert.ToHexString(RandomNumberGenerator.GetBytes(16));
    private readonly object gate = new();
    private long seq, lastReply;
    private volatile IGameWindow? window;
    private volatile GameState? state;
    public GameState? State => state;
    public IGameWindow? Window => window;
    public string Condition => window is not { } current ? "waiting" :
        state is not { Age: < 1100 } ? "paused" : !current.Active ? "background" : "ready";

    public void Start()
    {
        socket.Connect(IPAddress.Loopback, port);
        _ = Task.Run(Watch);
        _ = Task.Run(Receive);
    }

    private async Task Watch()
    {
        var token = stopping.Token;
        long next = 0;
        while (!token.IsCancellationRequested)
        {
            if (Environment.TickCount64 >= next)
            {
                var found = locate(port);
                if (!Equals(found, window))
                {
                    lock (gate)
                    {
                        state = null;
                        window = found;
                        lastReply = seq;
                    }
                }
                next = Environment.TickCount64 + 600;
            }
            if (window != null) Send("ping");
            await Task.Delay(state is { Age: < 1100 } ? 170 : 400, token);
        }
    }

    private async Task Receive()
    {
        var token = stopping.Token;
        while (!token.IsCancellationRequested)
        {
            try
            {
                var packet = (await socket.ReceiveAsync(token)).Buffer;
                if (!packet.AsSpan().StartsWith("FP1:"u8)) continue;
                using var doc = JsonDocument.Parse(packet.AsMemory(4));
                var root = doc.RootElement;
                if (!root.TryGetProperty("nonce", out var n) || n.GetString() != nonce ||
                    !root.TryGetProperty("seq", out var sn) || !sn.TryGetInt64(out long number)) continue;
                var fresh = root.Deserialize<GameState>(Wire.Json);
                if (fresh is not { W: > 0, H: > 0, Item: not null, Zoom: > 0, Surface: not null }) continue;
                lock (gate)
                {
                    if (window is null || number > seq || number <= lastReply) continue;
                    lastReply = number;
                    state = fresh;
                }
                if (waiting.TryGetValue(number, out var pending))
                    pending.TrySetResult(new(fresh, root.TryGetProperty("catalog", out var items) ? items.Clone() : null));
            }
            catch (OperationCanceledException) { return; }
            catch (ObjectDisposedException) { return; }
            catch (SocketException) { await Task.Delay(100, token); }
            catch (Exception ex) when (ex is JsonException or InvalidOperationException or FormatException) { }
        }
    }

    private long Send(string op, Input? input = null, TaskCompletionSource<Reply>? completion = null)
    {
        lock (gate)
        {
            if (window == null || stopping.IsCancellationRequested) return 0;
            if (op != "ping" && Condition != "ready") return 0;
            long number = ++seq;
            var message = new
            {
                nonce,
                seq = number,
                op,
                id = input?.Id,
                page = input?.Page,
                gesture = input?.Gesture,
                x = input?.X,
                y = input?.Y,
                ax = input?.Ax,
                ay = input?.Ay,
                scale = input?.Scale
            };
            byte[] bytes = Encoding.UTF8.GetBytes("FP1:" + JsonSerializer.Serialize(message, Wire.Json));
            if (bytes.Length > 1024) return 0;
            if (completion != null) waiting[number] = completion;
            try { socket.Send(bytes, bytes.Length); }
            catch (SocketException) { waiting.TryRemove(number, out _); return 0; }
            return number;
        }
    }

    public void MoveView(Input input) => Send("view", input);

    public async Task<Reply?> Request(string op, Input? input, CancellationToken token)
    {
        var pending = new TaskCompletionSource<Reply>(TaskCreationOptions.RunContinuationsAsynchronously);
        long number = Send(op, input, pending);
        if (number == 0) return null;
        try { return await pending.Task.WaitAsync(TimeSpan.FromMilliseconds(550), token); }
        catch (TimeoutException) { return null; }
        finally { waiting.TryRemove(number, out _); }
    }

    public void Dispose()
    {
        stopping.Cancel();
        lock (gate) socket.Dispose();
    }
}
