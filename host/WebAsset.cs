using System;
using System.IO;
using System.IO.Compression;

namespace FactoryPad
{
    // Embedded public files only. Never combine pairing or session data
    // with a static response. Shared by Windows PowerShell and .NET.
    internal sealed class WebAsset
    {
        readonly byte[] content;
        readonly Lazy<byte[]> compressed;
        public WebAsset(byte[] data)
        {
            content = data;
            compressed = new Lazy<byte[]>(Compress);
        }

        byte[] Compress()
        {
            using (var buffer = new MemoryStream())
            {
                using (var gzip = new GZipStream(buffer, CompressionLevel.Optimal, true))
                    gzip.Write(content, 0, content.Length);
                return buffer.ToArray();
            }
        }

        public byte[] Choose(string acceptEncoding, out bool encoded)
        {
            // Browser requests list plain coding names. For unspecified or
            // qualified values (in particular gzip;q=0), keep identity.
            encoded = false;
            foreach (var part in acceptEncoding.Split(','))
            {
                if (String.Equals(part.Trim(), "gzip", StringComparison.OrdinalIgnoreCase))
                {
                    encoded = true;
                    return compressed.Value;
                }
            }
            return content;
        }
    }
}
