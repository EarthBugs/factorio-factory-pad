using System;
using System.Collections.Generic;
using System.Globalization;
using System.Net;
using System.Net.Sockets;
using System.Text.RegularExpressions;

namespace FactoryPad
{
    // Extra sources for the selected LAN listener. Loopback-only hosts never use this list.
    internal sealed class SubnetExemptions
    {
        const int MaxLength=640;
        static readonly Regex Cidr=new Regex(@"\A[0-9]{1,3}(\.[0-9]{1,3}){3}/[0-9]{1,2}\z",RegexOptions.CultureInvariant);
        static readonly Regex Separator=new Regex(@"[\s,;]+",RegexOptions.CultureInvariant);
        static readonly Subnet[] PrivateRanges={
            new Subnet(0x0A000000,8),new Subnet(0xAC100000,12),new Subnet(0xC0A80000,16)
        };
        internal static readonly SubnetExemptions Empty=new SubnetExemptions("",new Subnet[0]);
        readonly Subnet[] ranges;
        internal readonly string Text;

        struct Subnet
        {
            readonly uint network,mask;
            internal readonly int Prefix;
            internal Subnet(uint address,int prefix)
            {
                Prefix=prefix;
                mask=prefix==0 ? 0 : UInt32.MaxValue<<(32-prefix);
                network=address&mask;
            }
            internal bool Contains(uint address) {return (address&mask)==network;}
            public override string ToString()
            {
                return String.Format(CultureInfo.InvariantCulture,"{0}.{1}.{2}.{3}/{4}",
                    network>>24,(network>>16)&255,(network>>8)&255,network&255,Prefix);
            }
        }

        SubnetExemptions(string text,Subnet[] ranges)
        {
            Text=text;
            this.ranges=ranges;
        }

        internal static SubnetExemptions Parse(string text)
        {
            if (text==null) return Empty;
            if (text.Length>MaxLength) throw Invalid();
            var ranges=new List<Subnet>();
            var names=new List<string>();
            var seen=new HashSet<string>(StringComparer.Ordinal);
            foreach (string entry in Separator.Split(text))
            {
                if (entry.Length==0) continue;
                if (!Cidr.IsMatch(entry)) throw Invalid();
                string[] fields=entry.Split('.','/');
                uint address=0;
                for (int i=0;i<4;i++)
                {
                    byte octet;
                    if (!Byte.TryParse(fields[i],NumberStyles.None,CultureInfo.InvariantCulture,out octet)) throw Invalid();
                    address=(address<<8)|octet;
                }
                int prefix=Int32.Parse(fields[4],CultureInfo.InvariantCulture);
                if (prefix>32 || !Array.Exists(PrivateRanges,p=>prefix>=p.Prefix && p.Contains(address))) throw Invalid();
                var subnet=new Subnet(address,prefix);
                string name=subnet.ToString();
                if (!seen.Add(name)) continue;
                if (ranges.Count==32) throw Invalid();
                ranges.Add(subnet);
                names.Add(name);
            }
            return ranges.Count==0 ? Empty : new SubnetExemptions(String.Join(", ",names.ToArray()),ranges.ToArray());
        }

        internal static bool IsPrivate(IPAddress address)
        {
            if (address.AddressFamily!=AddressFamily.InterNetwork) return false;
            uint n=Number(address);
            return Array.Exists(PrivateRanges,net=>net.Contains(n));
        }
        internal bool Allows(IPAddress address)
        {
            if (ranges.Length==0 || address.AddressFamily!=AddressFamily.InterNetwork) return false;
            uint n=Number(address);
            return Array.Exists(ranges,net=>net.Contains(n));
        }
        static uint Number(IPAddress address)
        {
            byte[] bytes=address.GetAddressBytes();
            return (uint)bytes[0]<<24 | (uint)bytes[1]<<16 | (uint)bytes[2]<<8 | bytes[3];
        }
        static ArgumentException Invalid()
        {
            return new ArgumentException("Enter up to 32 private IPv4 subnets in CIDR notation (10/8, 172.16/12, 192.168/16).");
        }
    }
}
