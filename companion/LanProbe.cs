using System;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Threading.Tasks;

namespace FactoryPad.Setup
{
    // Each probe has its own source address. A successful ping through the
    // default route alone says nothing about the other adapters.
    public static class LanProbe
    {
        [DllImport("iphlpapi.dll")]
        static extern IntPtr IcmpCreateFile();
        [DllImport("iphlpapi.dll")]
        static extern bool IcmpCloseHandle(IntPtr handle);
        [DllImport("iphlpapi.dll")]
        static extern uint IcmpSendEcho2Ex(IntPtr handle, IntPtr evt, IntPtr callback,
            IntPtr context, uint source, uint destination, byte[] payload, ushort size,
            IntPtr options, [Out] byte[] response, uint capacity, uint timeout);

        static uint IPv4(IPAddress address)
        {
            return BitConverter.ToUInt32(address.GetAddressBytes(), 0);
        }

        static bool Reachable(string source, IPAddress destination)
        {
            if (destination == null) return false;
            IntPtr handle = IcmpCreateFile();
            if (handle == new IntPtr(-1) || handle == IntPtr.Zero) return false;
            try
            {
                byte[] response = new byte[512];
                uint replies = IcmpSendEcho2Ex(handle, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero,
                    IPv4(IPAddress.Parse(source)), IPv4(destination), new byte[8], 8,
                    IntPtr.Zero, response, (uint)response.Length, 750);
                return replies > 0 && BitConverter.ToUInt32(response, 4) == 0 &&
                    BitConverter.ToUInt32(response, 0) == IPv4(destination);
            }
            finally { IcmpCloseHandle(handle); }
        }

        public static bool[] Check(string[] sources)
        {
            var dns = Dns.GetHostAddressesAsync("baidu.com");
            IPAddress baidu = null;
            try
            {
                if (dns.Wait(1000))
                    baidu = Array.Find(dns.Result, ip => ip.AddressFamily == AddressFamily.InterNetwork);
            }
            catch (AggregateException) { }
            var primary = IPAddress.Parse("223.5.5.5");
            var result = new bool[sources.Length];
            Parallel.For(0, sources.Length, i =>
            {
                bool first = Reachable(sources[i], primary);
                bool second = Reachable(sources[i], baidu);
                result[i] = first || second;
            });
            return result;
        }
    }
}
