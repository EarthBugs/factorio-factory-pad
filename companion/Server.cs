// This host needs no HTTP.sys URL reservation or administrator rights.
// It accepts one bounded GET per TCP connection and a single same-origin
// controller. Only the packaged text resources can be requested.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using Json = System.Collections.Generic.Dictionary<string,object>;

namespace FactoryPad.Pocket
{
    public sealed class Server : IDisposable
    {
        readonly Dictionary<string,WebAsset> assets=new Dictionary<string,WebAsset>(StringComparer.Ordinal);
        readonly List<TcpListener> listeners=new List<TcpListener>();
        readonly Dictionary<TcpClient,IPAddress> clients=new Dictionary<TcpClient,IPAddress>();
        readonly Queue<long> failures=new Queue<long>();
        readonly object gate=new object();
        readonly Stopwatch clock=Stopwatch.StartNew();
        public sealed class AccessRequest
        {
            internal readonly IPAddress Ip;
            internal readonly long Until;
            public readonly string Id=Guid.NewGuid().ToString("N");
            public string Address {get {return Ip.ToString();}}
            internal AccessRequest(IPAddress ip,long until) {Ip=ip;Until=until;}
        }
        readonly List<AccessRequest> requests=new List<AccessRequest>();
        readonly List<AccessRequest> rejected=new List<AccessRequest>();
        readonly HashSet<IPAddress> temporary=new HashSet<IPAddress>();
        void Prune()
        {
            long now=clock.ElapsedMilliseconds;
            requests.RemoveAll(r=>r.Until<=now || Allows(r.Ip));
            rejected.RemoveAll(r=>r.Until<=now);
        }
        void RequestAccess(IPAddress ip)
        {
            if (mask==null || !SubnetExemptions.IsPrivate(ip)) return;
            Prune();
            if (requests.Count>=16 || requests.Exists(r=>r.Ip.Equals(ip)) || rejected.Exists(r=>r.Ip.Equals(ip))) return;
            requests.Add(new AccessRequest(ip,clock.ElapsedMilliseconds+120000));
        }
        public AccessRequest Pending
        {
            get {lock(gate) {Prune();return requests.Count==0 ? null : requests[0];}}
        }
        public bool Decide(string id,bool allow,bool remember)
        {
            AccessRequest request;
            lock(gate)
            {
                Prune();
                request=requests.Find(r=>r.Id==id);
                if (stopped || request==null) return false;
                if (allow && !remember && temporary.Count>=32) return false;
                requests.Remove(request);
                if (!allow)
                {
                    if (rejected.Count>=64) rejected.RemoveAt(0);
                    rejected.Add(new AccessRequest(request.Ip,clock.ElapsedMilliseconds+60000));
                    return true;
                }
                if (!remember) return temporary.Add(request.Ip);
            }
            // Preference callbacks take gate. Do not invert the lock order.
            preferences.AddDevice(request.Ip);
            return true;
        }
        IPAddress bind;
        byte[] mask;
        TcpClient owner;
        volatile bool stopped;
        readonly int gamePort;
        readonly Pairing preferences;
        SubnetExemptions exemptions;
        volatile bool required=true;
        public bool RequireCode {get {return required;}}
        public bool AllowBackground {get {return preferences.Background;}}
        public void SetBackground(bool value) {preferences.SetBackground(value);}
        public bool Announce {get;set;}
        readonly ModWeb browser;
        public Server(int gamePort,string directory,string helperVersion)
        {
            if (gamePort<1024 || gamePort>65535) throw new ArgumentOutOfRangeException("gamePort");
            this.gamePort=gamePort;
            browser=new ModWeb(gamePort,helperVersion,true);
            preferences=new Pairing(directory,gamePort,delegate(int port) {
                var game=Target.Find(port);
                return game!=null && (AllowBackground ? game.Alive : game.Available);
            },UpdatePreference,UpdateSubnets);
            preferences.HelperVersion=helperVersion;
        }
        public void SetRequired(bool value) {preferences.SetRequired(value);}
        public string Subnets {get {return preferences.Subnets;}}
        public void SetSubnets(string value) {preferences.SetSubnets(value);}
        void UpdateSubnets(SubnetExemptions value)
        {
            lock (gate)
            {
                exemptions=value;
                foreach (var client in clients)
                {
                    if (Allows(client.Value)) continue;
                    if (owner==client.Key) owner=null;
                    client.Key.Close();
                }
            }
        }
        void UpdatePreference(bool value)
        {
            lock(gate)
            {
                required=value;
                if (bind==null) return;
                Revoke();
                if (Announce)
                {
                    string msg=required ? "Pairing code / 配对码  "+Code : "No pairing code / 已关闭配对码";
                    Console.WriteLine("\nFactoryPad   "+Url+"   "+msg);
                }
            }
        }
        public string Code {get;private set;}
        public string Url {get;private set;}
        public string Peer
        {
            get { lock(gate) return owner==null ? "" : ((IPEndPoint)owner.Client.RemoteEndPoint).Address.ToString(); }
        }

        public void Asset(string path,string content)
        {
            if (bind!=null) throw new InvalidOperationException();
            assets.Add(path,new WebAsset(Encoding.UTF8.GetBytes(content)));
        }

        bool Allows(IPAddress remote)
        {
            if (IPAddress.IsLoopback(remote)) return true;
            if (mask==null || !SubnetExemptions.IsPrivate(remote)) return false;
            if (temporary.Contains(remote) || exemptions.Allows(remote)) return true;
            byte[] local=bind.GetAddressBytes(), other=remote.GetAddressBytes();
            for (int i=0;i<4;i++) if (((local[i]^other[i])&mask[i])!=0) return false;
            return true;
        }
        static string NewCode()
        {
            using (var rng=RandomNumberGenerator.Create())
            {
                byte[] b=new byte[4];
                uint n;
                do { rng.GetBytes(b); n=BitConverter.ToUInt32(b,0); } while(n>=4200000000u);
                return (n%100000000u).ToString("D8");
            }
        }

        public void Revoke()
        {
            lock(gate)
            {
                Code=NewCode();
                failures.Clear();
                if (owner!=null) owner.Close();
                owner=null;
            }
        }
        public void Start(string address,int port)
        {
            if (bind!=null || port<1024 || port>65535) throw new ArgumentException();
            bind=IPAddress.Parse(address);
            if (!bind.Equals(IPAddress.Loopback))
            {
                if (!SubnetExemptions.IsPrivate(bind)) throw new ArgumentException("Choose a private IPv4 address.");
                foreach (var nic in NetworkInterface.GetAllNetworkInterfaces())
                {
                    if (nic.OperationalStatus!=OperationalStatus.Up || nic.NetworkInterfaceType==NetworkInterfaceType.Tunnel) continue;
                    foreach (var ip in nic.GetIPProperties().UnicastAddresses)
                    {
                        if (ip.Address.Equals(bind) && ip.IPv4Mask!=null && !ip.IPv4Mask.Equals(IPAddress.Any))
                            mask=ip.IPv4Mask.GetAddressBytes();
                    }
                }
                if (mask==null) throw new ArgumentException("Address is not on an active LAN adapter.");
            }
            Url="http://"+bind+":"+port+"/";
            Code=NewCode();
            Listen(IPAddress.Loopback,port);
            if (!bind.Equals(IPAddress.Loopback)) Listen(bind,port);
            preferences.Start();
        }
        void Listen(IPAddress address,int port)
        {
            var server=new TcpListener(address,port);
            server.ExclusiveAddressUse=true;
            server.Start(16);
            listeners.Add(server);
            var thread=new Thread(new ThreadStart(delegate { Accept(server); }));
            thread.IsBackground=true;
            thread.Start();
        }
        void Accept(TcpListener server)
        {
            while (!stopped)
            {
                try
                {
                    var c=server.AcceptTcpClient();
                    var address=((IPEndPoint)c.Client.RemoteEndPoint).Address;
                    lock (gate)
                    {
                        bool allowed=Allows(address);
                        if (!stopped && !allowed) RequestAccess(address);
                        if (stopped || clients.Count>=24 || !allowed)
                        {
                            c.Close();
                            continue;
                        }
                        clients.Add(c,address);
                    }
                    ThreadPool.QueueUserWorkItem(delegate { Handle(c); });
                }
                catch (SocketException) { if (stopped) return; Thread.Sleep(25); }
                catch (ObjectDisposedException) { return; }
                catch (InvalidOperationException) { return; }
            }
        }

        static void Response(Stream stream,string status,string mime,byte[] data,string host,bool? gzip=null,string source=null)
        {
            string headers="HTTP/1.1 "+status+"\r\nConnection: close\r\nCache-Control: no-store\r\n"+
                "Referrer-Policy: no-referrer\r\nX-Content-Type-Options: nosniff\r\nX-Frame-Options: DENY\r\n"+
                "Content-Security-Policy: default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; "+
                "img-src 'self' blob: data:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' ws://"+host+"\r\n"+
                (source!=null ? "X-FactoryPad-Web: "+source+"\r\n" : "")+
                (gzip.HasValue ? "Vary: Accept-Encoding\r\n" : "")+
                (gzip==true ? "Content-Encoding: gzip\r\n" : "")+
                "Content-Type: "+mime+"\r\nContent-Length: "+data.Length+"\r\n\r\n";
            Write(stream,headers);
            if (data.Length>0) stream.Write(data,0,data.Length);
        }
        static void Write(Stream stream,string s)
        {
            var b=Encoding.ASCII.GetBytes(s);
            stream.Write(b,0,b.Length);
        }
        static string Header(Dictionary<string,string> h,string key)
        {
            string value;
            return h.TryGetValue(key,out value) ? value : "";
        }

        void Handle(TcpClient c)
        {
            try
            {
                var socket=c.Client;
                if (socket==null) return;
                c.NoDelay=true;
                c.ReceiveTimeout=4000;
                c.SendTimeout=2800;
                var stream=c.GetStream();
                var host=socket.LocalEndPoint.ToString();
                var head=new byte[8192];
                int n=0;
                long until=clock.ElapsedMilliseconds+5000;
                do
                {
                    if (n>=head.Length || clock.ElapsedMilliseconds>until) return;
                    int read=stream.Read(head,n,head.Length-n);
                    if (read<=0) return;
                    n+=read;
                } while (n<4 || head[n-4]!=13 || head[n-3]!=10 || head[n-2]!=13 || head[n-1]!=10);
                var lines=Encoding.ASCII.GetString(head,0,n-4).Split(new[]{"\r\n"},StringSplitOptions.None);
                var req=lines[0].Split(' ');
                var headers=new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
                for (int i=1;i<lines.Length;i++)
                {
                    int at=lines[i].IndexOf(':');
                    if (at<1) return;
                    var key=lines[i].Substring(0,at);
                    if (headers.ContainsKey(key)) return;
                    headers.Add(key,lines[i].Substring(at+1).Trim());
                }
                if (req.Length!=3 || req[0]!="GET" || req[2]!="HTTP/1.1" || Header(headers,"Host")!=host ||
                    headers.ContainsKey("Transfer-Encoding") || (headers.ContainsKey("Content-Length") && headers["Content-Length"]!="0"))
                {
                    Response(stream,"403 Forbidden","text/plain",new byte[0],host);
                    return;
                }
                if (req[1]=="/?lod=1") req[1]="/";
                if (req[1]=="/pairing")
                {
                    Response(stream,"200 OK","application/json",Encoding.ASCII.GetBytes(required?"{\"required\":true}":"{\"required\":false}"),host);
                    return;
                }
                if (req[1]!="/connect")
                {
                    WebAsset asset;
                    string source,failure;
                    bool fromMod=browser.Lookup(req[1],out asset,out source,out failure);
                    if (failure!=null || req[1]=="/web-version")
                    {
                        Response(stream,failure==null ? "200 OK" : "503 Service Unavailable","text/plain; charset=utf-8",Encoding.UTF8.GetBytes(failure ?? source),host);
                        return;
                    }
                    if (!fromMod) assets.TryGetValue(req[1],out asset);
                    if (asset==null)
                    {
                        Response(stream,"404 Not Found","text/plain",new byte[0],host);
                        return;
                    }
                    string mime=req[1]=="/" ? "text/html" : req[1].EndsWith(".css") ? "text/css" :
                        req[1].EndsWith(".svg") ? "image/svg+xml" : "text/javascript";
                    bool gzip;
                    var data=asset.Choose(Header(headers,"Accept-Encoding"),out gzip);
                    Response(stream,"200 OK",mime+"; charset=utf-8",data,host,gzip,source);
                    return;
                }
                string clientKey=Header(headers,"Sec-WebSocket-Key");
                if (Header(headers,"Origin")!="http://"+host ||
                    !String.Equals(Header(headers,"Upgrade"),"websocket",StringComparison.OrdinalIgnoreCase) ||
                    Header(headers,"Connection").IndexOf("upgrade",StringComparison.OrdinalIgnoreCase)<0 ||
                    Header(headers,"Sec-WebSocket-Version")!="13" || clientKey.Length!=24 ||
                    Convert.FromBase64String(clientKey).Length!=16)
                {
                    Response(stream,"403 Forbidden","text/plain",new byte[0],host);
                    return;
                }
                using (var sha=SHA1.Create()) // RFC 6455 handshake, not authentication.
                {
                    var hash=sha.ComputeHash(Encoding.ASCII.GetBytes(clientKey+"258EAFA5-E914-47DA-95CA-C5AB0DC85B11"));
                    Write(stream,"HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"+
                        "Sec-WebSocket-Accept: "+Convert.ToBase64String(hash)+"\r\n\r\n");
                }
                Control(c,socket,stream);
            }
            catch (Exception ex)
            {
                // A malformed or disconnected client must not end the listener.
                if (!(ex is IOException || ex is SocketException || ex is ObjectDisposedException ||
                    ex is ArgumentException || ex is InvalidOperationException || ex is FormatException))
                    Console.Error.WriteLine("FactoryPad: "+ex.GetType().Name);
            }
            finally
            {
                lock(gate)
                {
                    if (owner==c) owner=null;
                    clients.Remove(c);
                }
                c.Close();
            }
        }

        string Pair(TcpClient c,Json hello)
        {
            lock(gate)
            {
                IPAddress address;
                if (!clients.TryGetValue(c,out address) || !Allows(address)) return "access";
                long now=clock.ElapsedMilliseconds;
                while (failures.Count>0 && now-failures.Peek()>60000) failures.Dequeue();
                if (required && failures.Count>=8) return "limit";
                string value=Game.Str(hello,"secret");
                string mode=Game.Str(hello,"mode");
                if (value==null || Game.Str(hello,"type")!="hello" || (mode!="touch" && mode!="desktop")) return "code";
                int diff=value.Length^Code.Length;
                for (int i=0;i<8;i++) diff|=Code[i]^(i<value.Length ? value[i] : 0);
                if (required ? diff!=0 : value.Length!=0)
                {
                    if (required) failures.Enqueue(now);
                    return "code";
                }
                if (owner!=null) return "busy";
                owner=c;
                return null;
            }
        }

        void Control(TcpClient c,Socket socket,NetworkStream stream)
        {
            var link=new Frames(stream);
            var hello=link.Receive();
            if (hello==null) return;
            string error=Pair(c,hello);
            if (error!=null) {link.Send(new {type="denied",error});return;}
            link.Send(new {type="welcome"});
            long last=clock.ElapsedMilliseconds,period=last;
            int count=0;
            bool desktop=Game.Str(hello,"mode")=="desktop";
            using (var game=new Game(gamePort,desktop,preferences))
            {
                // Never keep a key release waiting behind a game status request.
                // Simple mode still runs serially because it issues game commands.
                Thread poll=null;
                int finished=0;
                if (desktop)
                {
                    poll=new Thread(new ThreadStart(delegate {
                        try
                        {
                            while (!stopped && Volatile.Read(ref finished)==0)
                            {
                                var status=game.Poll();
                                if (status!=null) link.Send(status);
                                game.Frame(link);
                                Thread.Sleep(15);
                            }
                        }
                        catch (Exception) { link.Close(); }
                    })) { IsBackground=true, Name="FactoryPad state" };
                    poll.Start();
                }
                try
                {
                    while (!stopped && clock.ElapsedMilliseconds-last<6500)
                    {
                        if (socket.Poll(desktop ? 200000 : 9000,SelectMode.SelectRead))
                        {
                            var m=link.Receive();
                            if (m==null) break;
                            last=clock.ElapsedMilliseconds;
                            if (last-period>=1000) {period=last;count=0;}
                            if (++count>480) break;
                            lock(gate) {if (owner!=c) break;}
                            var r=game.Apply(m);
                            if (r!=null) link.Send(r);
                        }
                        if (desktop) continue;
                        var status=game.Poll();
                        if (status!=null) link.Send(status);
                    }
                }
                finally
                {
                    if (poll!=null)
                    {
                        Volatile.Write(ref finished,1);
                        game.Suspend();
                        link.Close();
                        poll.Join(600);
                    }
                }
            }
        }

        public void Dispose()
        {
            stopped=true;
            preferences.Dispose();
            foreach (var listener in listeners) listener.Stop();
            lock(gate)
            {
                foreach (var c in clients.Keys) c.Close();
                owner=null;
            }
        }
    }

    internal sealed class Frames
    {
        readonly Stream stream;
        readonly object writer=new object();
        // Up to twelve re-encoded PNGs, capped at 18,000 bytes each before base64.
        readonly JavaScriptSerializer responses=new JavaScriptSerializer {MaxJsonLength=300000,RecursionLimit=28};
        readonly JavaScriptSerializer json=new JavaScriptSerializer {MaxJsonLength=140000,RecursionLimit=28};
        readonly UTF8Encoding utf8=new UTF8Encoding(false,true);
        public Frames(Stream s) {stream=s;}
        void Read(byte[] data,int length)
        {
            int n=0;
            while (n<length)
            {
                int part=stream.Read(data,n,length-n);
                if (part<=0) throw new EndOfStreamException();
                n+=part;
            }
        }
        // Browser commands are short, final, masked UTF-8 text frames only.
        public Json Receive()
        {
            var h=new byte[4];
            Read(h,2);
            if (h[0]==0x88) {SendBytes(0x88,new byte[0]);return null;}
            if (h[0]!=0x81 || (h[1]&128)==0) return null;
            int length=h[1]&127;
            if (length==127) return null;
            if (length==126)
            {
                Read(h,2);
                length=h[0]*256+h[1];
                if (length<126 || length>2048) return null;
            }
            Read(h,4);
            var b=new byte[length];
            Read(b,length);
            for (int i=0;i<length;++i) b[i]^=h[i%4];
            return json.DeserializeObject(utf8.GetString(b)) as Json;
        }
        public void Close() {stream.Close();}
        public void Send(object value) {lock(writer) SendBytes(0x81,utf8.GetBytes(responses.Serialize(value)));}
        public void SendFrame(ArraySegment<byte> frame) {SendBytes(0x82,frame.Array,frame.Offset,frame.Count);}
        void SendBytes(byte opcode,byte[] bytes,int offset=0,int count=-1)
        {
            if (count<0) count=bytes.Length;
            int n=count;
            // TCP_NODELAY is intentional for controls. Keep the small
            // WebSocket header with the payload in one write over a VPN.
            bool together=opcode==0x81 && count<=48000;
            var head=new byte[together ? 10+count : 10];
            head[0]=opcode;
            int size=n<126 ? 2 : n<=65535 ? 4 : 10;
            head[1]=(byte)(size==2 ? n : size==4 ? 126 : 127);
            for (int i=size-1;i>=2;--i) {head[i]=(byte)n;n>>=8;}
            lock(writer)
            {
                if (together)
                {
                    Buffer.BlockCopy(bytes,offset,head,size,count);
                    stream.Write(head,0,size+count);
                }
                else
                {
                    stream.Write(head,0,size);
                    if (count>0) stream.Write(bytes,offset,count);
                }
            }
        }
    }
}
