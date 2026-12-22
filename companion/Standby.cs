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
        public Standby(int gamePort) {port=gamePort;}
        public bool Step(Server host,bool failed)
        {
            Target game=Target.Find(port);
            if (game==null || !game.SameProcess(owner))
            {
                owner=game;
                silence.Restart();
                if (host!=null || game==null) return false;
            }
            string nonce="FPUI:"+Guid.NewGuid().ToString("N")+":";
            var data=new {
                url=host==null ? "" : host.Url, code=host!=null && host.RequireCode ? host.Code : "",
                peer=host==null ? "" : host.Peer, failed=failed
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
