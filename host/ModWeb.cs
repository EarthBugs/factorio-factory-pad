using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

#nullable disable
namespace FactoryPad
{
    // Never execute mod code on Windows. Only a local archive can supply browser
    // text. The running Factorio identifies it with a version and a fingerprint.
    internal sealed class ModWeb
    {
        readonly int port;
        readonly string helper;
        readonly bool script;
        readonly object gate=new object();
        Target owner;
        string identity;
        Dictionary<string,WebAsset> files;
        string error;
        const int Limit=4*1024*1024;
        static readonly UTF8Encoding Utf8=new UTF8Encoding(false,true);
        const string Number=@"[0-9]{1,5}\.[0-9]{1,5}\.[0-9]{1,5}";
        static readonly Regex Manifest=new Regex(@"\A("+Number+"):("+Number+@"):([A-F0-9]{64})\z");
        static readonly Regex Row=new Regex(@"\A(index\.html|[a-z0-9-]{1,64}\.(?:js|css|svg)) ([0-9]{1,7})\z");

        internal ModWeb(int gamePort,string version,bool isScript)
        {
            port=gamePort;
            helper=version;
            script=isScript;
        }

        // A single lookup per navigation. Requests for CSS, modules and images
        // use the same immutable dictionary and never wait on game ticks.
        internal bool Lookup(string path,out WebAsset asset,out string source,out string failure)
        {
            lock(gate)
            {
                if (path=="/" || path=="/web-version") Refresh();
                failure=error;
                source=identity ?? "embedded/"+helper;
                asset=null;
                if (files==null) return error!=null;
                files.TryGetValue(path,out asset);
                return true;
            }
        }

        void Refresh()
        {
            var game=Target.Find(port);
            if (game==null || !game.SameProcess(owner))
            {
                owner=game;files=null;identity=null;error=null;
                if (game==null) return;
            }
            try
            {
                using(var link=new UdpClient(new IPEndPoint(IPAddress.Loopback,0)))
                {
                    string key="FPWEB:"+Guid.NewGuid().ToString("N")+":";
                    byte[] query=Encoding.ASCII.GetBytes(key+helper);
                    link.Connect(IPAddress.Loopback,port);
                    link.Client.ReceiveTimeout=450;
                    link.Send(query,query.Length);
                    var remote=new IPEndPoint(IPAddress.Loopback,port);
                    string answer=Encoding.ASCII.GetString(link.Receive(ref remote));
                    if (answer.Length>160 || !answer.StartsWith(key,StringComparison.Ordinal) ||
                        !game.SameProcess(Target.Find(port))) return;
                    var fields=Manifest.Match(answer.Substring(key.Length));
                    if (!fields.Success) return;
                    string version=fields.Groups[1].Value,minimum=fields.Groups[2].Value,hash=fields.Groups[3].Value;
                    string id="mod/"+version+"/"+hash;
                    if (new Version(helper)<new Version(minimum))
                    {
                        files=null;identity=null;
                        error="请更新掌上工厂 Windows 启动器。Update FactoryPad Windows helper "+helper+" → "+minimum+"+";
                        return;
                    }
                    if (id==identity && files!=null) return;
                    var loaded=Load(game,version,hash);
                    files=loaded;
                    identity=loaded==null ? null : id;
                    error=loaded==null ? "无法读取掌上工厂 "+version+" 的网页。请核对已启用的模组 ZIP 和模组目录，重新载入后刷新。Unable to verify the active FactoryPad ZIP. Check the mods folder and reload." : null;
                }
            }
            catch(SocketException) { } // Main menu, paused game or legacy mod.
        }

        Dictionary<string,WebAsset> Load(Target game,string version,string hash)
        {
            string data=IconLibrary.ResolveDirectory(game.ExecutablePath());
            if (data==null) return null;
            string name="factory-pad_"+version;
            // An explicit directory is set by the local operator or test runner,
            // never by a browser, the UDP reply or the contents of the archive.
            string custom=Environment.GetEnvironmentVariable("FACTORYPAD_MOD_DIRECTORY");
            string[] roots=String.IsNullOrEmpty(custom) ? new[]{
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),"Factorio","mods"),
                Path.Combine(Path.GetDirectoryName(data),"mods")} : new[]{custom};
            foreach (var root in roots)
            {
                try
                {
                    using(var file=String.IsNullOrEmpty(custom) ? IconLibrary.OpenLocal(root,name+".zip") :
                        File.OpenRead(Path.Combine(root,name+".zip")))
                    {
                        if (file==null || file.Length>32*1024*1024) continue;
                        using(var zip=new ZipArchive(file,ZipArchiveMode.Read))
                        {
                            var entry=zip.GetEntry(name+"/browser.txt");
                            if (entry==null || entry.Length<=0 || entry.Length>Limit) continue;
                            byte[] bytes=new byte[(int)entry.Length];
                            using(var input=entry.Open())
                            {
                                int read=0,n;
                                while(read<bytes.Length && (n=input.Read(bytes,read,bytes.Length-read))>0) read+=n;
                                if (read!=bytes.Length || input.ReadByte()!=-1) continue;
                            }
                            var result=Parse(bytes,hash,script);
                            if (result!=null && game.SameProcess(Target.Find(port))) return result;
                        }
                    }
                }
                catch(Exception ex)
                {
                    if (!(ex is IOException || ex is InvalidDataException || ex is UnauthorizedAccessException ||
                          ex is ArgumentException || ex is NotSupportedException)) throw;
                }
            }
            return null;
        }

        internal static Dictionary<string,WebAsset> Parse(byte[] bytes,string hash,bool isScript)
        {
            if (bytes.Length>Limit) return null;
            using(var digest=SHA256.Create())
                if (BitConverter.ToString(digest.ComputeHash(bytes)).Replace("-","")!=hash) return null;
            var assets=new Dictionary<string,WebAsset>(StringComparer.Ordinal);
            int pos=0;
            while(pos<bytes.Length)
            {
                int end=Array.IndexOf(bytes,(byte)10,pos);
                if (end<0 || end-pos>80 || assets.Count>=128) return null;
                var row=Row.Match(Encoding.ASCII.GetString(bytes,pos,end-pos));
                if (!row.Success) return null;
                string path=row.Groups[1].Value=="index.html" ? "/" : "/"+row.Groups[1].Value;
                int count=int.Parse(row.Groups[2].Value);
                pos=end+1;
                if (count<1 || count>bytes.Length-pos || assets.ContainsKey(path)) return null;
                string text=Utf8.GetString(bytes,pos,count);
                pos+=count;
                if (path=="/")
                {
                    if (!text.Contains("<html lang=")) return null;
                    text=text.Replace("<html lang=",isScript ? "<html data-mod-web data-script lang=" : "<html data-mod-web lang=");
                }
                assets.Add(path,new WebAsset(Utf8.GetBytes(text)));
            }
            return assets.ContainsKey("/") && assets.ContainsKey("/app.js") && assets.ContainsKey("/app.css") ? assets : null;
        }
    }
}
