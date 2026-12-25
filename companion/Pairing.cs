// Shared by the two local Windows hosts, including PowerShell 5.1.
// Only a host-side command or the verified game's local settings link may
// change this preference. The HTTP server never accepts preference writes.
using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;

namespace FactoryPad
{
    public sealed class Pairing : IDisposable
    {
        [DataContract]
        sealed class Preferences
        {
            [DataMember(Name="requirePairingCode",IsRequired=true)]
            public bool Required = true;
            [DataMember(Name="subnetExemptions")]
            public string Subnets = "";
            [DataMember(Name="allowBackground",EmitDefaultValue=false)]
            public bool? Background;
        }

        readonly string file;
        readonly int port;
        readonly Func<int,bool> available;
        readonly Action<bool> change;
        readonly Action<SubnetExemptions> changeSubnets;
        readonly object gate=new object();
        readonly ManualResetEvent stop=new ManualResetEvent(false);
        readonly Thread worker;
        volatile bool required;
        volatile bool background;
        volatile SubnetExemptions subnets;
        int revision;
        bool push,pushSubnets,rejectSubnets;
        public bool Required {get {return required;}}
        public bool Background {get {return background;}}
        public string Subnets {get {return subnets.Text;}}
        internal string HelperVersion {get;set;}

        internal Pairing(string directory,int gamePort,Func<int,bool> check,Action<bool> apply,Action<SubnetExemptions> applySubnets)
        {
            if (String.IsNullOrWhiteSpace(directory))
                directory=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),"Factorio","mods");
            file=Path.Combine(Path.GetFullPath(directory),"factory-pad.preferences.json");
            available=check;
            change=apply;
            changeSubnets=applySubnets;
            port=gamePort;
            HelperVersion=String.Empty;
            var saved=Read();
            required=saved.Required;
            // Old hosts wrote only pairing and subnet preferences.
            background=saved.Background ?? true;
            try {subnets=SubnetExemptions.Parse(saved.Subnets);}
            catch (ArgumentException) {subnets=SubnetExemptions.Empty;}
            change(required);
            changeSubnets(subnets);
            worker=new Thread(Watch){IsBackground=true,Name="FactoryPad local settings"};
        }
        public void Start() {worker.Start();}

        Preferences Read()
        {
            try
            {
                if (!File.Exists(file)) return new Preferences();
                using (var input=File.OpenRead(file))
                {
                    if (input.Length>4096) return new Preferences();
                    var s=new DataContractJsonSerializer(typeof(Preferences));
                    return s.ReadObject(input) as Preferences ?? new Preferences();
                }
            }
            catch (Exception ex)
            {
                if (!(ex is IOException || ex is UnauthorizedAccessException || ex is SerializationException || ex is FormatException)) throw;
                return new Preferences();
            }
        }

        void Save(bool value,SubnetExemptions ranges,bool? allowBackground=null)
        {
            var dir=Path.GetDirectoryName(file);
            if (String.IsNullOrEmpty(dir)) throw new IOException("Invalid preferences directory.");
            Directory.CreateDirectory(dir);
            var s=new DataContractJsonSerializer(typeof(Preferences));
            string temp=Path.Combine(dir,Path.GetRandomFileName());
            var output=new FileStream(temp,FileMode.CreateNew,FileAccess.Write,FileShare.None);
            try
            {
                using(output)
                {
                    s.WriteObject(output,new Preferences {Required=value,Subnets=ranges.Text,
                        Background=(allowBackground ?? background) ? (bool?)null : false});
                    output.Flush(true);
                }
                if (File.Exists(file)) File.Replace(temp,file,null);
                else File.Move(temp,file);
            }
            finally
            {
                File.Delete(temp);
            }
        }

        // Host-only preference. Never accept this setting from a browser or a save.
        public void SetBackground(bool value)
        {
            lock(gate)
            {
                if (value==background) return;
                Save(required,subnets,value);
                background=value;
            }
        }

        public void SetRequired(bool value)
        {
            lock (gate)
            {
                // If the disk is full we can still secure the current session.
                if (value && !required) Apply(true);
                Save(value,subnets);
                if (value!=required) Apply(value);
                push=true;
                revision++;
            }
        }
        public void SetSubnets(string value)
        {
            var next=SubnetExemptions.Parse(value);
            lock (gate)
            {
                Save(required,next);
                ApplySubnets(next);
                pushSubnets=true;
                rejectSubnets=false;
                revision++;
            }
        }
        internal void AddDevice(IPAddress address)
        {
            lock (gate)
            {
                if (!subnets.Allows(address)) SetSubnets(subnets.Text+","+address+"/32");
            }
        }
        void ApplySubnets(SubnetExemptions next)
        {
            if (next.Text==subnets.Text) return;
            subnets=next;
            changeSubnets(next);
        }
        void Apply(bool value)
        {
            required=value;
            change(value);
        }

        void Watch()
        {
            // Separate from FP1 so checking a preference neither takes over a
            // browser's session nor clears its selection or blueprint.
            bool warned=false;
            do
            {
                try
                {
                    if (!available(port)) continue;
                    using(var socket=new UdpClient(new IPEndPoint(IPAddress.Loopback,0)))
                    {
                        socket.Connect(IPAddress.Loopback,port);
                        socket.Client.ReceiveTimeout=320;
                        SyncCode(socket);
                        SyncSubnets(socket);
                        // Manual hosts have no FPUI heartbeat. Report the version
                        // after preference replies, without waiting on legacy mods.
                        if (!String.IsNullOrEmpty(HelperVersion))
                        {
                            var msg=Encoding.ASCII.GetBytes("FPWEB:"+Guid.NewGuid().ToString("N")+":"+HelperVersion);
                            socket.Send(msg,msg.Length);
                        }
                        warned=false;
                    }
                }
                catch (SocketException) { }
                catch (Exception ex)
                {
                    if (!(ex is IOException || ex is UnauthorizedAccessException || ex is InvalidOperationException ||
                          ex is System.ComponentModel.Win32Exception || ex is ArgumentException || ex is SerializationException)) throw;
                    if (!warned) Console.Error.WriteLine("FactoryPad: cannot sync local preferences ("+ex.GetType().Name+").");
                    warned=true;
                }
            } while (!stop.WaitOne(700));
        }
        static bool Exchange(UdpClient socket,string key,string value,out string result)
        {
            byte[] bytes=Encoding.ASCII.GetBytes(key+value);
            socket.Send(bytes,bytes.Length);
            var peer=new IPEndPoint(IPAddress.Loopback,0);
            string response=Encoding.ASCII.GetString(socket.Receive(ref peer));
            bool matches=response.StartsWith(key,StringComparison.Ordinal);
            result=matches ? response.Substring(key.Length) : "";
            return matches;
        }
        void SyncCode(UdpClient socket)
        {
            bool wanted,force;
            int stamp;
            lock (gate) {wanted=required;force=push;stamp=revision;}
            string key="FPSET:"+Guid.NewGuid().ToString("N")+":";
            string bit;
            if (!Exchange(socket,key,(wanted?"1":"0")+(force?"!":"?"),out bit) || (bit!="0" && bit!="1")) return;
            bool next=bit=="1";
            lock (gate)
            {
                if (stamp!=revision || (force && next!=wanted)) return;
                push=false;
                if (next==required) return;
                if (next) Apply(true);
                Save(next,subnets);
                if (!next) Apply(false);
            }
        }
        void SyncSubnets(UdpClient socket)
        {
            string wanted;
            string mode;
            int stamp;
            lock (gate)
            {
                wanted=subnets.Text;
                mode=rejectSubnets?"~":pushSubnets?"!":"?";
                stamp=revision;
            }
            string key="FPNET:"+Guid.NewGuid().ToString("N")+":";
            string value;
            if (!Exchange(socket,key,mode+wanted,out value)) return;
            lock (gate)
            {
                if (stamp!=revision || (mode!="?" && value!=wanted)) return;
                SubnetExemptions next;
                try {next=SubnetExemptions.Parse(value);}
                catch (ArgumentException)
                {
                    // Restore the last accepted value in the game setting.
                    rejectSubnets=true;
                    return;
                }
                rejectSubnets=false;
                pushSubnets=value!=next.Text;
                if (next.Text==wanted) return;
                Save(required,next);
                ApplySubnets(next);
            }
        }
        public void Dispose()
        {
            stop.Set();
            if (worker.IsAlive) worker.Join();
            stop.Dispose();
        }
    }
}
