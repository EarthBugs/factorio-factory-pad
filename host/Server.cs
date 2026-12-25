using System.Collections.Concurrent;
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
                if (SubnetExemptions.IsPrivate(ip.Address)) networks.Add((new(ip.Address, ip.PrefixLength, card.Name), main));
        }
        return networks.OrderByDescending(x => x.Main).Select(x => x.Net).Append(Local).ToList();
    }

    public bool Allows(IPAddress? address, SubnetExemptions? extra = null)
    {
        if (address == null) return false;
        if (IPAddress.IsLoopback(address)) return true;
        if (this == Local || !SubnetExemptions.IsPrivate(address) || Prefix < 1) return false;
        if (extra?.Allows(address) == true) return true;
        var a = Address.GetAddressBytes();
        var b = address.GetAddressBytes();
        for (int i = 0; i < Prefix; ++i)
            if (((a[i / 8] ^ b[i / 8]) & (128 >> (i % 8))) != 0) return false;
        return true;
    }
}

internal sealed class Server(Network network, int port, GameLink link) : IAsyncDisposable
{
    internal Server(Network network, int port, int gamePort, string? preferencesDirectory = null)
        : this(network, port, new GameLink(gamePort, GameWindow.Find))
    {
        preferences = new Pairing(preferencesDirectory ?? "", gamePort,
            _ => Game.Window is { } target && Game.Usable(target, false), SetRequired, SetSubnets);
        Game.AllowBackground = preferences.Background;
        preferences.HelperVersion = typeof(Server).Assembly.GetName().Version!.ToString(3);
    }

    internal readonly GameLink Game = link;
    private readonly ModWeb browser = new(link.Port, typeof(Server).Assembly.GetName().Version!.ToString(3), false);
    private static readonly ConcurrentDictionary<string, WebAsset> assets = new();
    private WebApplication? application;
    private readonly object gate = new();
    private readonly Pairing? preferences;
    private volatile SubnetExemptions exemptions = SubnetExemptions.Empty;
    private volatile bool required = true;
    internal bool RequireCode => required;
    private readonly Queue<long> failures = new();
    private CancellationTokenSource? owner;
    private IPAddress? ownerAddress;
    public string? Peer { get; private set; }
    public string Url => $"http://{network.Address}:{port}/";
    public string Code { get; private set; } = NewCode();
    private string token = NewToken();
    public string QrUrl => required ? Url + "#" + token : Url;
    private void SetRequired(bool value)
    {
        lock (gate)
        {
            required = value;
            Revoke();
        }
    }
    private void SetSubnets(SubnetExemptions extra)
    {
        lock (gate)
        {
            exemptions = extra;
            if (ownerAddress != null && !network.Allows(ownerAddress, extra)) owner?.Cancel();
        }
    }
    internal void TogglePairing() => preferences?.SetRequired(!required);
    internal void ToggleBackground()
    {
        if (preferences == null) return;
        preferences.SetBackground(!preferences.Background);
        Game.AllowBackground = preferences.Background;
    }
    internal void ResetPairing()
    {
        if (!required && preferences != null) preferences.SetRequired(true);
        else Revoke();
    }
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
        preferences?.Start();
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
        res.Headers.ContentSecurityPolicy = "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; img-src 'self' blob: data:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' ws://" + host;
        if (!network.Allows(address, exemptions) || !String.Equals(host, req.Host.Value, StringComparison.OrdinalIgnoreCase) || req.Method != "GET")
        { res.StatusCode = 403; return; }

        if (req.Path == "/pairing")
        {
            await res.WriteAsJsonAsync(new { required }, context.RequestAborted);
            return;
        }
        if (req.Path == "/connect")
        {
            if (!context.WebSockets.IsWebSocketRequest || req.Headers.Origin.ToString() != "http://" + host)
            { res.StatusCode = 403; return; }
            using var socket = await context.WebSockets.AcceptWebSocketAsync();
            try { await Pair(socket, address!, context.RequestAborted); }
            catch (Exception e) when (e is WebSocketException or JsonException or OperationCanceledException or IOException) { }
            return;
        }
        var path = req.Path.Value ?? "";
        bool fromMod = browser.Lookup(path, out var asset, out var source, out var failure);
        if (failure != null || path == "/web-version")
        {
            res.StatusCode = failure == null ? 200 : 503;
            res.ContentType = "text/plain; charset=utf-8";
            await res.WriteAsync(failure ?? source, context.RequestAborted);
            return;
        }
        res.Headers["X-FactoryPad-Web"] = source;
        var file = path switch
        {
            "/" => ("index.html", "text/html; charset=utf-8"),
            "/app.js" => ("app.js", "text/javascript; charset=utf-8"),
            "/stream.js" => ("stream.js", "text/javascript; charset=utf-8"),
            "/atlas.js" => ("atlas.js", "text/javascript; charset=utf-8"),
            "/belt-items.js" => ("belt-items.js", "text/javascript; charset=utf-8"),
            "/icons-logistics.js" => ("icons-logistics.js", "text/javascript; charset=utf-8"),
            "/icons-factory.js" => ("icons-factory.js", "text/javascript; charset=utf-8"),
            "/icons-materials.js" => ("icons-materials.js", "text/javascript; charset=utf-8"),
            "/icons-tools.js" => ("icons-tools.js", "text/javascript; charset=utf-8"),
            "/station.js" => ("station.js", "text/javascript; charset=utf-8"),
            "/review.js" => ("review.js", "text/javascript; charset=utf-8"),
            "/guides.js" => ("guides.js", "text/javascript; charset=utf-8"),
            "/trains.js" => ("trains.js", "text/javascript; charset=utf-8"),
            "/plans.js" => ("plans.js", "text/javascript; charset=utf-8"),
            "/networks.js" => ("networks.js", "text/javascript; charset=utf-8"),
            "/overview.js" => ("overview.js", "text/javascript; charset=utf-8"),
            "/transport.js" => ("transport.js", "text/javascript; charset=utf-8"),
            "/world.js" => ("world.js", "text/javascript; charset=utf-8"),
            "/buildings.js" => ("buildings.js", "text/javascript; charset=utf-8"),
            "/widgets.js" => ("widgets.js", "text/javascript; charset=utf-8"),
            "/machines.js" => ("machines.js", "text/javascript; charset=utf-8"),
            "/game-icons.js" => ("game-icons.js", "text/javascript; charset=utf-8"),
            "/lod.js" => ("lod.js", "text/javascript; charset=utf-8"),
            "/drawers.js" => ("drawers.js", "text/javascript; charset=utf-8"),
            "/locale.js" => ("locale.js", "text/javascript; charset=utf-8"),
            "/gestures.js" => ("gestures.js", "text/javascript; charset=utf-8"),
            "/panel.js" => ("panel.js", "text/javascript; charset=utf-8"),
            "/app.css" => ("app.css", "text/css; charset=utf-8"),
            "/logo.svg" => ("logo.svg", "image/svg+xml"),
            _ => ("", "")
        };
        if (fromMod)
        {
            if (asset == null) { res.StatusCode = 404; return; }
            file = (path, path == "/" ? "text/html; charset=utf-8" :
                path.EndsWith(".css") ? "text/css; charset=utf-8" :
                path.EndsWith(".svg") ? "image/svg+xml" : "text/javascript; charset=utf-8");
        }
        else if (file.Item1.Length == 0) { res.StatusCode = 404; return; }
        else if (!assets.TryGetValue(file.Item1, out asset))
        {
            using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("Web/" + file.Item1);
            if (stream == null) { res.StatusCode = 404; return; }
            var bytes = new byte[stream.Length];
            stream.ReadExactly(bytes);
            asset = assets.GetOrAdd(file.Item1, new WebAsset(bytes));
        }
        var data = asset.Choose(req.Headers.AcceptEncoding.ToString(), out var gzip);
        res.Headers.Vary = "Accept-Encoding";
        if (gzip) res.Headers.ContentEncoding = "gzip";
        res.ContentType = file.Item2;
        res.ContentLength = data.Length;
        await res.Body.WriteAsync(data, context.RequestAborted);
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
            if (!network.Allows(address, exemptions)) error = "access";
            else if (required && failures.Count >= 8 && hello.Secret.Length != token.Length) error = "limit";
            else if (required ? !Check(hello.Secret) : hello.Secret.Length != 0)
            {
                if (required && failures.Count < 8) failures.Enqueue(now);
                error = "code";
            }
            else if (owner != null) error = "busy";
            else { owner = lease; ownerAddress = address; Peer = address.ToString(); }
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
            lock (gate) { owner = null; ownerAddress = null; Peer = null; }
        }
    }

    public async ValueTask DisposeAsync()
    {
        preferences?.Dispose();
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
