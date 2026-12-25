using System;
using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Web.Script.Serialization;

namespace FactoryPad.Pocket
{
    // No LAN socket while idle. The game can only request the locally
    // configured listener, never supply addresses, paths or commands.
    public sealed class Standby
    {
        readonly int port;
        readonly Stopwatch silence=Stopwatch.StartNew();
        readonly JavaScriptSerializer json=new JavaScriptSerializer();
        Target owner;
        readonly string version;
        readonly string session=Guid.NewGuid().ToString("N");
        public bool StopRequested {get;private set;}
        bool accessFailed;
        public void ReportTemporary(Server host) {Exchange(host,false,true);}
        public Standby(int gamePort, string helperVersion) {port=gamePort;version=helperVersion;}
        public bool Step(Server host,bool failed)
        {
            return Exchange(host,failed,false);
        }
        bool Exchange(Server host,bool failed,bool temporary)
        {
            Target game=Target.Find(port);
            if (game==null || !game.SameProcess(owner))
            {
                owner=game;
                silence.Restart();
                if ((!temporary && host!=null) || game==null) return false;
            }
            string nonce="FPUI:"+Guid.NewGuid().ToString("N")+":";
            var pending=host==null ? null : host.Pending;
            var data=new {
                request=pending==null ? "" : pending.Id, ip=pending==null ? "" : pending.Address,
                accessFailed=accessFailed,
                url=host==null ? "" : host.Url, code=host!=null && host.RequireCode ? host.Code : "",
                // Released 0.3.0 compares this legacy protocol field for equality.
                // Later mods read the actual installed version from helperVersion.
                peer=host==null ? "" : host.Peer, failed=failed, version="0.3.0", helperVersion=version,
                temporary=temporary ? session : ""
            };
            try
            {
                using (var link=new UdpClient(new IPEndPoint(IPAddress.Loopback,0)))
                {
                    link.Connect(IPAddress.Loopback,port);
                    link.Client.ReceiveTimeout=450;
                    byte[] payload=Encoding.ASCII.GetBytes(nonce+json.Serialize(data));
                    if (payload.Length>1024) return false;
                    link.Send(payload,payload.Length);
                    var source=new IPEndPoint(IPAddress.Loopback,port);
                    string result=Encoding.ASCII.GetString(link.Receive(ref source));
                    if (pending!=null && (result==nonce+"allow:"+pending.Id || result==nonce+"deny:"+pending.Id))
                    {
                        if (!game.SameProcess(Target.Find(port))) return temporary || host!=null;
                        try {accessFailed=!host.Decide(pending.Id,result==nonce+"allow:"+pending.Id,true);}
                        catch (Exception ex)
                        {
                            if (!(ex is ArgumentException || ex is System.IO.IOException || ex is UnauthorizedAccessException)) throw;
                            accessFailed=true;
                        }
                        return true;
                    }
                    if (result==nonce+"0" || result==nonce+"1") accessFailed=false;
                    if (temporary)
                    {
                        // Older mods return 0 even when a manual listener is active.
                        StopRequested=result==nonce+"stop" && game.SameProcess(Target.Find(port));
                        return !StopRequested;
                    }
                    if (result==nonce+"0" || result==nonce+"1")
                    {
                        silence.Restart();
                        return result==nonce+"1" && game.SameProcess(Target.Find(port));
                    }
                }
            }
            catch (SocketException) { }
            return host!=null && silence.ElapsedMilliseconds<12000;
        }
    }
}
