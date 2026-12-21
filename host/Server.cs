using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Net.WebSockets;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;

namespace FactoryPad;

internal sealed record Network(IPAddress Address, int Prefix, string Label)
{
    public static readonly Network Local = new(IPAddress.Loopback, 8,
        System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "zh" ? "仅本机" : "Local only");
    public override string ToString() => $"{Label}   ·   {Address}";

    private static bool Private(IPAddress address)
    {
        byte[] b = address.GetAddressBytes();
        return b.Length == 4 && (b[0] == 10 || (b[0] == 172 && b[1] is >= 16 and <= 31) ||
                                (b[0] == 192 && b[1] == 168));
    }

    public static List<Network> Available()
    {
        var networks = new List<(Network Net, bool Main)>();
        foreach (var card in NetworkInterface.GetAllNetworkInterfaces())
        {
            if (card.OperationalStatus != OperationalStatus.Up ||
                card.NetworkInterfaceType is NetworkInterfaceType.Loopback or NetworkInterfaceType.Tunnel) continue;
            var props = card.GetIPProperties();
            bool main = props.GatewayAddresses.Any(g => g.Address.AddressFamily == AddressFamily.InterNetwork);
            foreach (var ip in props.UnicastAddresses)
                if (Private(ip.Address)) networks.Add((new(ip.Address, ip.PrefixLength, card.Name), main));
        }
        return networks.OrderByDescending(x => x.Main).Select(x => x.Net).Append(Local).ToList();
    }

    public bool Allows(IPAddress? address)
    {
        if (address == null) return false;
        if (IPAddress.IsLoopback(address)) return true;
        if (this == Local || !Private(address) || Prefix < 1) return false;
        var a = Address.GetAddressBytes();
        var b = address.GetAddressBytes();
        for (int i = 0; i < Prefix; ++i)
            if (((a[i / 8] ^ b[i / 8]) & (128 >> (i % 8))) != 0) return false;
        return true;
    }
}

internal sealed class Server(Network network, int port, GameLink link) : IAsyncDisposable
{
    internal Server(Network network, int port, int gamePort)
        : this(network, port, new GameLink(gamePort, GameWindow.Find)) { }

    internal readonly GameLink Game = link;
    private WebApplication? application;
    private readonly object gate = new();
    private readonly Queue<long> failures = new();
    private CancellationTokenSource? owner;
    public string? Peer { get; private set; }
    public string Url => $"http://{network.Address}:{port}/";
    public string Code { get; private set; } = NewCode();
    private string token = NewToken();
    public string QrUrl => Url + "#" + token;
    private static string NewToken() => Convert.ToHexString(RandomNumberGenerator.GetBytes(20));
    private static string NewCode() => RandomNumberGenerator.GetInt32(100000000).ToString("D8");
    public void Revoke()
    {
        lock (gate)
        {
            Code = NewCode();
            token = NewToken();
            failures.Clear();
            owner?.Cancel();
        }
    }

    public async Task Start()
    {
        var builder = WebApplication.CreateSlimBuilder(new WebApplicationOptions
        {
            ContentRootPath = AppContext.BaseDirectory,
            Args = []
        });
        builder.Logging.ClearProviders();
        builder.WebHost.ConfigureKestrel(o =>
        {
            o.AddServerHeader = false;
            o.Limits.MaxConcurrentConnections = 32;
            o.Limits.MaxConcurrentUpgradedConnections = 10;
            o.Limits.MaxRequestBodySize = 0;
            o.Limits.RequestHeadersTimeout = TimeSpan.FromSeconds(7);
            o.Listen(IPAddress.Loopback, port);
            if (network != Network.Local) o.Listen(network.Address, port);
        });
        application = builder.Build();
        application.UseWebSockets(new WebSocketOptions { KeepAliveInterval = TimeSpan.FromSeconds(8) });
        application.Run(Handle);
        await application.StartAsync();
        Game.Start();
    }

    private async Task Handle(HttpContext context)
    {
        var req = context.Request;
        var res = context.Response;
        var address = context.Connection.RemoteIpAddress;
        var host = $"{context.Connection.LocalIpAddress}:{port}";
        res.Headers.CacheControl = "no-store";
        res.Headers["X-Content-Type-Options"] = "nosniff";
        res.Headers["Referrer-Policy"] = "no-referrer";
        res.Headers["X-Frame-Options"] = "DENY";
        res.Headers.ContentSecurityPolicy = "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; connect-src 'self' ws://" + host;
        if (!network.Allows(address) || !String.Equals(host, req.Host.Value, StringComparison.OrdinalIgnoreCase) || req.Method != "GET")
        { res.StatusCode = 403; return; }

        if (req.Path == "/connect")
        {
            if (!context.WebSockets.IsWebSocketRequest || req.Headers.Origin.ToString() != "http://" + host)
            { res.StatusCode = 403; return; }
            using var socket = await context.WebSockets.AcceptWebSocketAsync();
            try { await Pair(socket, address!, context.RequestAborted); }
            catch (Exception e) when (e is WebSocketException or JsonException or OperationCanceledException or IOException) { }
            return;
        }
        var file = req.Path.Value switch
        {
            "/" => ("index.html", "text/html; charset=utf-8"),
            "/app.js" => ("app.js", "text/javascript; charset=utf-8"),
            "/locale.js" => ("locale.js", "text/javascript; charset=utf-8"),
            "/gestures.js" => ("gestures.js", "text/javascript; charset=utf-8"),
            "/panel.js" => ("panel.js", "text/javascript; charset=utf-8"),
            "/app.css" => ("app.css", "text/css; charset=utf-8"),
            "/logo.svg" => ("logo.svg", "image/svg+xml"),
            _ => ("", "")
        };
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("Web/" + file.Item1);
        if (stream == null) { res.StatusCode = 404; return; }
        res.ContentType = file.Item2;
        res.ContentLength = stream.Length;
        await stream.CopyToAsync(res.Body, context.RequestAborted);
    }

    private bool Check(string value)
    {
        var expected = value.Length == 8 ? Code : token;
        return CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(value), Encoding.UTF8.GetBytes(expected));
    }

    private async Task Pair(WebSocket ws, IPAddress address, CancellationToken ct)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(6));
        var hello = await Connection.Read(ws, new byte[1024], timeout.Token);
        if (hello is not { Type: "hello", Secret: not null, Mode: "touch" or "desktop" }) return;
        using var lease = CancellationTokenSource.CreateLinkedTokenSource(ct);
        string? error = null;
        lock (gate)
        {
            long now = Environment.TickCount64;
            while (failures.TryPeek(out long first) && now - first > 60000) failures.Dequeue();
            if (failures.Count >= 8 && hello.Secret.Length != token.Length) error = "limit";
            else if (!Check(hello.Secret))
            {
                if (failures.Count < 8) failures.Enqueue(now);
                error = "code";
            }
            else if (owner != null) error = "busy";
            else { owner = lease; Peer = address.ToString(); }
        }
        if (error != null)
        {
            await Connection.Write(ws, new { type = "denied", error }, timeout.Token);
            await ws.CloseOutputAsync(WebSocketCloseStatus.PolicyViolation, error, timeout.Token);
            return;
        }
        try
        {
            await Connection.Write(ws, new { type = "welcome", mode = hello.Mode }, lease.Token);
            await new Connection(ws, Game, hello.Mode == "touch").Run(lease.Token);
        }
        finally
        {
            lock (gate) { owner = null; Peer = null; }
        }
    }

    public async ValueTask DisposeAsync()
    {
        Revoke();
        if (application is not null)
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(3));
            try { await application.StopAsync(timeout.Token); } catch (OperationCanceledException) { }
            await application.DisposeAsync();
        }
        Game.Dispose();
    }
}
