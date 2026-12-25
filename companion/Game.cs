using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using Json = System.Collections.Generic.Dictionary<string,object>;

namespace FactoryPad.Pocket
{
    // One game link per paired browser. All replies are matched by session and
    // sequence. No incoming packet is ever forwarded to Factorio verbatim.
    internal sealed class Game : IDisposable
    {
        readonly int Port;
        readonly UdpClient udp=new UdpClient(new IPEndPoint(IPAddress.Loopback,0));
        readonly string nonce=Guid.NewGuid().ToString("N");
        readonly JavaScriptSerializer json=new JavaScriptSerializer {MaxJsonLength=70000,RecursionLimit=26};
        readonly Stopwatch clock=Stopwatch.StartNew();
        int seq;
        long lastSeen=-10000, nextFind, nextPoll;
        volatile Target window;
        Json state;
        Json reported;
        bool reportedArmed;
        long heartbeat;
        volatile string condition="waiting";
        bool armed;
        internal volatile bool Hidden;
        readonly DesktopStream desktop;
        readonly Pairing preferences;
        // Data-only traffic needs the verified Lua socket, never an input desktop.
        // Re-evaluate the local switch even for an already paired connection.
        bool Background {get {return desktop==null && preferences.Background;}}
        bool Usable(Target game) {return game!=null && (Background ? game.Alive : game.Available);}
        readonly IconLibrary icons=new IconLibrary();
        internal Game(int port,bool stream,Pairing preferences)
        {
            Port=port;
            this.preferences=preferences;
            udp.Connect(IPAddress.Loopback,Port);
            if (stream) desktop=new DesktopStream();
        }
        public void Dispose()
        {
            if (desktop!=null) desktop.Dispose();
            udp.Close();
        }
        public void Frame(Frames link)
        {
            if (desktop==null) return;
            lock (desktop)
            {
                if (!Hidden && condition=="ready" && !Stale) desktop.Frame(link);
            }
        }
        internal void Suspend()
        {
            Hidden=true;
            if (desktop!=null) lock (desktop) desktop.Suspend();
        }

        internal static object Field(Json obj,string name)
        {
            object value;
            return obj!=null && obj.TryGetValue(name,out value) ? value : null;
        }
        internal static string Str(Json obj,string name) {return Field(obj,name) as string;}
        internal static int Int(Json obj,string name)
        {
            object v=Field(obj,name);
            return v is int ? (int)v : -1;
        }
        static bool WorldPoint(Json m,string x,string y)
        {
            return Number(m,x,-999999,999999) && Number(m,y,-999999,999999);
        }
        internal static bool Number(Json m,string name,double min,double max)
        {
            object n=Field(m,name);
            if (!(n is int || n is decimal || n is double || n is long)) return false;
            double v=Convert.ToDouble(n);
            return v>=min && v<=max;
        }
        static readonly string[] fields={"action","gui","button","steps","code","mode","down","id","page","gesture","x","y","ax","ay","scale"};
        static readonly string[] output={"action","token","slot","value","code","mode","on","id","page","gesture","x","y","ax","ay","scale"};
        Json Query(string op,Json m=null,bool wait=true)
        {
            if (!Usable(window)) return null;
            var cmd=new Json {{"op",op},{"nonce",nonce},{"seq",++seq}};
            if (m!=null && (op=="atlas" || op=="pocket" || Str(m,"type")=="world"))
            {
                string surface=Str(m,"surface");
                if (surface!=Str(state,"surface") || String.IsNullOrEmpty(surface)) return null;
                cmd["surface"]=surface;
                cmd["world"]=true;
            }
            if (m!=null)
                for (int i=0;i<fields.Length;++i)
                {
                    object v=Field(m,fields[i]);
                    if (v==null) continue;
                    if (i==0 || i==4 || i==5 || i==7)
                    {
                        if (!(v is string) || ((string)v).Length>(i==7 ? 255 : 48)) return null;
                    }
                    else if (i==6 ? !(v is bool) : (i>=10 ? !Number(m,fields[i],-1000000,1000000) : !(v is int))) return null;
                    cmd[output[i]]=v;
                }
            byte[] packet=Encoding.UTF8.GetBytes("FP1:"+json.Serialize(cmd));
            if (packet.Length>1024) return null;
            try
            {
                udp.Send(packet,packet.Length);
                if (!wait) return null;
                long until=clock.ElapsedMilliseconds+(op=="ping" ? 200 : 550);
                var end=new IPEndPoint(IPAddress.Loopback,Port);
                while (clock.ElapsedMilliseconds<until)
                {
                    udp.Client.ReceiveTimeout=(int)Math.Max(1,until-clock.ElapsedMilliseconds);
                    var bytes=udp.Receive(ref end);
                    string text=Encoding.UTF8.GetString(bytes);
                    if (!text.StartsWith("FP1:",StringComparison.Ordinal)) continue;
                    var reply=json.DeserializeObject(text.Substring(4)) as Json;
                    if (Str(reply,"nonce")!=nonce || Int(reply,"seq")!=seq ||
                        Int(reply,"w")<=0 || Int(reply,"h")<=0 || Str(reply,"item")==null ||
                        !Number(reply,"zoom",0.001,100)) continue;
                    Interlocked.Exchange(ref lastSeen,clock.ElapsedMilliseconds);
                    state=new Json(reply);
                    foreach (var name in new[]{"nonce","seq","catalog","atlas","station","panel","problem"}) state.Remove(name);
                    if (!Remote || Int(state,"gui")!=0 || Held!="deconstruction-planner") armed=false;
                    return reply;
                }
            }
            catch (SocketException) { }
            catch (ArgumentException) { }
            catch (InvalidOperationException) { }
            return null;
        }
        bool Remote {get {return true.Equals(Field(state,"remote"));}}
        string Held {get {return Str(state,"item");}}
        bool Stale {get {return clock.ElapsedMilliseconds-Interlocked.Read(ref lastSeen)>=1100;}}

        // Poll the game as before. On a quiet map the tick is often the
        // only change. Leave packets for actual replies while still sending
        // a heartbeat well inside the browser's 1.7 s freshness limit.
        bool SameMapState()
        {
            if (reported==null || state==null || reported.Count!=state.Count || reportedArmed!=armed ||
                !Number(state,"tick",0,9007199254740991) || !Number(reported,"tick",0,9007199254740991) ||
                Convert.ToDouble(state["tick"])<Convert.ToDouble(reported["tick"])) return false;
            foreach (var field in state)
                if (field.Key!="tick" && !Object.Equals(field.Value,Field(reported,field.Key))) return false;
            return true;
        }

        public object Poll()
        {
            long now=clock.ElapsedMilliseconds;
            if (Hidden || now<Interlocked.Read(ref nextPoll)) return null;
            if (now>=nextFind || (window!=null && !window.Alive))
            {
                var found=Target.Find(Port);
                if (window==null || !window.SameProcess(found)) {state=null; armed=false; Interlocked.Exchange(ref lastSeen,-10000);}
                window=found;
                nextFind=now+650;
            }
            if (window==null) {condition="waiting"; state=null;}
            else if (!Usable(window)) condition="unavailable";
            else
            {
                if (now-lastSeen>115) Query("ping");
                condition=state==null ? "waiting" : Stale ? "paused" : Int(state,"pocket")<2 ? "upgrade" : "ready";
            }
            if (desktop!=null) condition=desktop.Status(window,condition);
            if (condition!="ready") armed=false;
            Interlocked.Exchange(ref nextPoll,clock.ElapsedMilliseconds+(condition=="ready" ? 105 : 300));
            if (desktop==null && condition=="ready" && Remote && Int(state,"gui")==0)
            {
                if (now<heartbeat && SameMapState()) return null;
                reported=state;
                reportedArmed=armed;
                heartbeat=now+390;
            }
            else reported=null;
            return new { type="state",condition,game=condition=="unavailable" ? null : state,armed,
                video=desktop!=null,supportsVideo=false };
        }

        public object Apply(Json m)
        {
            string type=Str(m,"type"),action=Str(m,"action"),mode=Str(m,"mode"),id=Str(m,"id");
            if (type=="visibility" || type=="release")
            {
                if (type=="visibility") {Hidden=mode!="visible";Interlocked.Exchange(ref nextPoll,0);}
                if (type=="visibility" && desktop==null) reported=null;
                if (desktop!=null)
                {
                    if (type=="visibility") {lock (desktop) desktop.Suspend();}
                    else desktop.Release();
                }
                armed=false;
                return null;
            }
            if (type=="heartbeat") return null;
            if (type=="icons")
            {
                var current=window;
                var game=desktop==null && !Hidden && condition=="ready" && !Stale && Int(state,"pocket")>=2
                    && current!=null ? Target.Find(Port) : null;
                if (game!=null && !game.SameProcess(current)) game=null;
                if (mode=="sprite") return icons.Frame(game,Port,Int(m,"page"),Field(m,"ids") as object[],Int(m,"steps"),Str(m,"code")=="png");
                return icons.Get(game,Int(m,"page"),Field(m,"ids") as object[],
                    mode=="part" || mode=="belt" ? Int(m,"steps") : -1,mode=="belt",Background);
            }
            if (desktop!=null)
            {
                var current=window;
                if (type=="quality" || type=="ack" || (!Hidden && current!=null && current.Available))
                    desktop.Apply(m,Stale && condition=="ready" ? "waiting" : condition);
                return null;
            }
            if (Hidden || type=="quality" || !Usable(window)) return null;
            if (condition!="ready" || Stale)
            {
                armed=false;
                return null;
            }
            if (type=="action" && (action=="enterMap" || action=="map" || action=="escape"))
            {
                if (action=="escape")
                {
                    armed=false;
                    if (Remote) Query("close");
                }
                else if (!Remote && Int(state,"gui")==0)
                {
                    armed=false;
                    Query("enter");
                }
                nextPoll=0;
                return null;
            }
            if (!Remote) return null;
            int page=Int(m,"page"),gesture=Int(m,"gesture");
            if (type=="catalog" && page>=0 && page<=4096)
                return new {type,page,data=Field(Query("catalog",m),"catalog")};
            if (Int(state,"gui")!=0) return null;
            if (type=="atlas" && page>=0 && page<=1700 && gesture>=0 && WorldPoint(m,"x","y") && WorldPoint(m,"ax","ay"))
                return new {type,seq=gesture,data=Field(Query("atlas",m),"atlas")};
            if (type=="pocket")
            {
                if (mode=="remove" && (!armed || Held!="deconstruction-planner")) return new {type,request=Int(m,"frame"),data=new {error="changed"}};
                switch (action)
                {
                    case "preview": case "region": case "sweep": case "more": case "confirm": case "discard":
                    case "plans": case "store": case "network": case "quick": case "research": case "statistics":
                    case "alerts": case "surfaces": case "guide": case "train":
                        var answer=Query("pocket",m);
                        nextPoll=0;
                        return new {type,request=Int(m,"frame"),data=Field(answer,"panel")};
                }
                return null;
            }
            if (type=="station" && !armed && Int(m,"gui")>0)
            {
                switch (action)
                {
                    case "read": case "choices": case "slot": case "flag": case "condition": case "signal": case "recipe": case "logistics": case "device":
                        return new {type,request=Int(m,"frame"),data=Field(Query("station",m),"station")};
                }
                return null;
            }
            if (type=="world" && WorldPoint(m,"x","y"))
            {
                bool planner=Held=="deconstruction-planner";
                if (id!=Held || armed!=planner || (mode=="remove")!=armed)
                {
                    if (!armed && planner) Query("clear");
                    return new {type="notice",text=planner ? "要拆除，请先点下方的「拆除」" : "工具已变化，请重试"};
                }
                if (action=="inspect" && Held=="empty")
                    return new {type="station",request=Int(m,"frame"),data=Field(Query("station",m),"station")};
                if (action!="build" && action!="wire") return null;
                return Operate(m);
            }
            if (type!="action") return null;
            nextPoll=0;
            if (action!="rotate") armed=false;
            switch (action)
            {
                case "clear":
                    Query("clear");
                    if (Held=="red-wire" || Held=="green-wire" || Held=="copper-wire") Query("clear");
                    break;
                case "pick":
                    if (String.IsNullOrEmpty(id) || Query("pick",m)==null || Held!=id)
                        return new {type="notice",text="未能选中物品，请重试"};
                    break;
                case "rotate": case "paste": case "redWire": case "greenWire": case "copperWire":
                case "copy": case "cut": case "upgrade": case "undo": case "redo": return Operate(m);
                case "remove":
                    var reply=Operate(m);
                    armed=Held=="deconstruction-planner";
                    return reply;
            }
            return null;
        }

        object Operate(Json m)
        {
            var r=Query("operate",m);
            return new {type="world",error=r==null ? "timeout" : Str(r,"problem")};
        }
    }
}
