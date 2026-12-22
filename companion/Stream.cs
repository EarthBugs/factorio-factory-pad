// Built into the standalone script. Only a paired desktop connection creates
// this object. Both Windows hosts use the same SDL window checks, video pipeline,
// input allowlist and release logic. Simple mode does not touch a window.
using System;
using System.Threading;
using Json = System.Collections.Generic.Dictionary<string,object>;

namespace FactoryPad.Pocket
{
    internal sealed class DesktopStream : IDisposable
    {
        readonly NativeInput native = new NativeInput();
        readonly Timer guard;
        readonly VideoPipe pipe;
        volatile IGameWindow window;
        volatile Frames connection;
        public DesktopStream()
        {
            pipe = new VideoPipe(delegate(object header, ArraySegment<byte> data) {
                if (header != null) connection.Send(header);
                connection.SendFrame(data);
            },delegate {
                native.Release();
                if (connection != null) connection.Close();
            });
            guard = new Timer(delegate {
                // Also works when a broken socket is blocking a write.
                if (!pipe.Fresh) native.Release();
            }, null, 90, 90);
        }
        public void Dispose()
        {
            guard.Dispose();
            native.Release();
            pipe.Dispose();
        }
        public void Release() { pipe.RequireNewFrame(); native.Release(); }
        public void Suspend()
        {
            pipe.SetTarget(null);
            native.Release();
        }
        public string Status(Target target, string condition)
        {
            if (condition != "ready")
            {
                Suspend();
                return condition;
            }
            var found = target.Window();
            if (!Equals(window,found))
            {
                Suspend();
                window = found;
            }
            if (window == null) return "window";
            if (!window.CanStream) { Suspend(); return "minimized"; }
            if (pipe.CaptureFailed) { Suspend(); return "capture"; }
            return "ready";
        }
        public void Frame(Frames link)
        {
            connection = link;
            pipe.SetTarget(window);
        }
        public void Apply(Json request,string condition)
        {
            string type = Game.Str(request,"type");
            if (type == "quality") { pipe.SetQuality(Game.Str(request,"mode"), Game.Str(request,"code")=="avc"); return; }
            if (type == "ack") { pipe.Ack(Game.Int(request,"frame")); return; }
            var active = window;
            if (active == null || !active.CanStream) { Suspend(); return; }
            string action = Game.Str(request,"action"), code = Game.Str(request,"code");
            bool down = true.Equals(Game.Field(request,"down"));
            if (condition == "paused")
            {
                if ((type=="action" && action=="resume") || (type=="key" && code=="Escape" && down)) native.Tap(active,27);
                else if ((type=="action" && action=="unpause") || (type=="key" && code=="Pause" && down)) native.Tap(active,19);
                return;
            }
            if (condition!="ready" || !pipe.Fresh)
            {
                native.Release();
                return;
            }
            if (type=="key") native.Keyboard(active,code,down);
            else if (type=="action" && action=="escape") native.Tap(active,27);
            else if (type=="move" || type=="wheel" || type=="up" || type=="down")
            {
                int b=Game.Int(request,"button");
                if ((type=="up" || type=="down") && (b<0 || b>4)) return;
                if (!Game.Number(request,"x",0,1) || !Game.Number(request,"y",0,1))
                {
                    if (type=="up") native.Release();
                    return;
                }
                int steps=Game.Field(request,"steps") is int ? Game.Int(request,"steps") : 0;
                native.Pointer(active,Convert.ToDouble(request["x"]),Convert.ToDouble(request["y"]),steps,type,b);
            }
        }
    }
}
