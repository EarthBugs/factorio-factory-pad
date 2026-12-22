// Both Windows hosts only use the Factorio process owning the local Lua socket.
using System;
using System.Net;
using System.Diagnostics;
using System.Text;
using System.Runtime.InteropServices;

#nullable disable
namespace FactoryPad
{
    internal sealed class Target
    {
        [DllImport("iphlpapi.dll")]
        static extern uint GetExtendedUdpTable(IntPtr buffer, ref int size, bool sort, int family, int kind, int reserved);
        [DllImport("user32.dll")] static extern IntPtr OpenInputDesktop(uint flags, bool inherit, uint access);
        [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr desktop);
        [DllImport("user32.dll")] static extern IntPtr GetThreadDesktop(uint thread);
        [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
        [DllImport("kernel32.dll")] static extern bool ProcessIdToSessionId(int pid,out uint session);
        [DllImport("kernel32.dll",CharSet=CharSet.Unicode,ExactSpelling=true)]
        static extern bool QueryFullProcessImageNameW(IntPtr process,uint flags,StringBuilder name,ref int size);
        [DllImport("user32.dll", CharSet=CharSet.Unicode)]
        static extern bool GetUserObjectInformationW(IntPtr obj, int index, StringBuilder data, int bytes, out int needed);
        [DllImport("wtsapi32.dll")]
        static extern bool WTSQuerySessionInformationW(IntPtr server, int id, int kind, out IntPtr buffer, out int bytes);
        [DllImport("wtsapi32.dll")] static extern void WTSFreeMemory(IntPtr buffer);
        readonly int pid;
        readonly DateTime started;
        Target(Process proc) {pid=proc.Id; started=proc.StartTime;}
        // On the Framework used by Windows PowerShell, ProcessName and
        // SessionId each request a system-wide process snapshot. Query the
        // actual owner of the game socket instead, still on every check.
        static string ImageName(Process proc)
        {
            int size=1024;
            var path=new StringBuilder(size);
            if (!QueryFullProcessImageNameW(proc.Handle,0,path,ref size))
            {
                size=32768;
                path=new StringBuilder(size);
                if (!QueryFullProcessImageNameW(proc.Handle,0,path,ref size)) return null;
            }
            string name=path.ToString();
            return name.EndsWith(@"\factorio.exe",StringComparison.OrdinalIgnoreCase) ? name : null;
        }
        internal bool SameProcess(Target other) {return other!=null && other.pid==pid && other.started==started;}
        internal string ExecutablePath()
        {
            try
            {
                // Only IconLibrary uses this path. It checks its own connection's
                // permission before and after loading the allowlisted resources.
                if (!Alive) return null;
                using (var proc=Process.GetProcessById(pid))
                {
                    if (proc.HasExited || proc.StartTime!=started) return null;
                    return ImageName(proc);
                }
            }
            catch (ArgumentException) {return null;}
            catch (InvalidOperationException) {return null;}
            catch (System.ComponentModel.Win32Exception) {return null;}
            catch (NotSupportedException) {return null;}
        }
        internal GameWindow Window()
        {
            try
            {
                using(var proc=Process.GetProcessById(pid))
                {
                    if (proc.HasExited || proc.StartTime!=started) return null;
                    return GameWindow.FromProcess(this,pid,proc.MainWindowHandle);
                }
            }
            catch (ArgumentException) {return null;}
            catch (InvalidOperationException) {return null;}
            catch (System.ComponentModel.Win32Exception) {return null;}
        }

        public bool Alive
        {
            get
            {
                try
                {
                    using (var proc=Process.GetProcessById(pid))
                        return !proc.HasExited && proc.StartTime==started && ImageName(proc)!=null;
                }
                catch (ArgumentException) {return false;}
                catch (InvalidOperationException) {return false;}
                catch (System.ComponentModel.Win32Exception) {return false;}
            }
        }
        public bool Available {get {return Alive && SessionAvailable();}}
        internal static bool SessionAvailable()
        {
                int length;
                IntPtr memory;
                if (!WTSQuerySessionInformationW(IntPtr.Zero,-1,8,out memory,out length)) return false;
                try { if (length<4 || Marshal.ReadInt32(memory)!=0) return false; }
                finally { WTSFreeMemory(memory); }
                IntPtr input=OpenInputDesktop(0,false,1);
                if (input==IntPtr.Zero) return false;
                try
                {
                    var active=new StringBuilder(256);
                    var own=new StringBuilder(256);
                    return GetUserObjectInformationW(input,2,active,512,out length)
                        && GetUserObjectInformationW(GetThreadDesktop(GetCurrentThreadId()),2,own,512,out length)
                        && String.Equals(active.ToString(),own.ToString(),StringComparison.OrdinalIgnoreCase);
                }
                finally { CloseDesktop(input); }
        }

        public static Target Find(int port)
        {
            int size=0;
            GetExtendedUdpTable(IntPtr.Zero,ref size,false,2,1,0);
            if (size<4 || size>16000000) return null;
            var memory=Marshal.AllocHGlobal(size);
            try
            {
                if (GetExtendedUdpTable(memory,ref size,false,2,1,0)!=0) return null;
                int count=Math.Min(Marshal.ReadInt32(memory),(size-4)/12);
                for (int i=0;i<count;++i)
                {
                    int row=4+12*i;
                    if (Marshal.ReadInt32(memory,row)!=0x0100007f ||
                        (ushort)IPAddress.NetworkToHostOrder(Marshal.ReadInt16(memory,row+4))!=port) continue;
                    using (var proc=Process.GetProcessById(Marshal.ReadInt32(memory,row+8)))
                    {
                        if (proc.HasExited || ImageName(proc)==null) continue;
                        uint ownerId,localId;
                        using (var local=Process.GetCurrentProcess())
                            if (!ProcessIdToSessionId(proc.Id,out ownerId) ||
                                !ProcessIdToSessionId(local.Id,out localId) || ownerId!=localId) continue;
                        return new Target(proc);
                    }
                }
            }
            catch (ArgumentException) { }
            catch (InvalidOperationException) { }
            catch (System.ComponentModel.Win32Exception) { }
            finally { Marshal.FreeHGlobal(memory); }
            return null;
        }

    }
}
