// Optional encoder shared by the standalone script (C# 5) and the desktop host.
// FFmpeg only sees raw pixels over an inherited pipe. It never opens a screen,
// an input file, a network origin or a path supplied by a browser.
using System;
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

#nullable disable
namespace FactoryPad
{
    internal sealed class VideoEncoder : IDisposable
    {
        // No search of the working directory, personal folders or network shares.
        // An unknown installation is skipped and the in-process JPEG path remains available.
        internal static string FindTool()
        {
            try
            {
                var roots = new[] { Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
                                    Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86) };
                string path = Environment.GetEnvironmentVariable("PATH") ?? "";
                foreach (var root in roots)
                {
                    if (String.IsNullOrEmpty(root) || root.Length < 3 || root[1] != ':') continue;
                    var prefix = root.TrimEnd('\\') + "\\";
                    foreach (var raw in (path + ";" + prefix + @"ffmpeg\bin").Split(';'))
                    {
                        var dir = raw.Trim().Trim('"');
                        if (!dir.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)) continue;
                        try
                        {
                            var exe = Path.GetFullPath(Path.Combine(dir, "ffmpeg.exe"));
                            if (exe.StartsWith(prefix, StringComparison.OrdinalIgnoreCase) &&
                                exe.IndexOf(':', 2) < 0 && File.Exists(exe)) return exe;
                        }
                        catch (Exception e)
                        {
                            if (!(e is IOException || e is ArgumentException || e is NotSupportedException)) throw;
                        }
                    }
                }
            }
            catch (UnauthorizedAccessException) { }
            catch (System.Security.SecurityException) { }
            return null;
        }

        readonly Process process;
        readonly Stream input, output;
        readonly Thread reader;
        readonly System.Threading.Timer watchdog;
        readonly AutoResetEvent wake;
        readonly ConcurrentQueue<byte[]> encoded = new ConcurrentQueue<byte[]>();
        readonly byte[] pixels;
        int pending;
        long writing;
        volatile bool closed, broken;
        public readonly Size Size;
        public readonly string Encoder;
        public string Codec { get; private set; }
        public bool Failed { get { return broken; } }
        public int Pending { get { return Volatile.Read(ref pending); } }

        public VideoEncoder(string executable, Size size, VideoMode mode, bool gpu, AutoResetEvent wakeEvent)
        {
            Size = size;
            wake = wakeEvent;
            Encoder = gpu ? "NVENC" : "x264";
            double scale = Math.Min(1, Math.Min((double)mode.MaxWidth / size.Width, (double)mode.MaxHeight / size.Height));
            int w = Math.Max(2, (int)Math.Round(size.Width * scale / 2) * 2);
            int h = Math.Max(2, (int)Math.Round(size.Height * scale / 2) * 2);
            int rate = mode.Bitrate;
            // No look-ahead or B-frames. One FFmpeg fragment per picture keeps
            // the browser independent of keyframe-length segment buffering.
            string encoder = gpu ? "h264_nvenc -tune ull -preset p3 -zerolatency 1 -rc cbr -delay 0" :
                "libx264 -preset ultrafast -tune zerolatency -threads 5";
            var args = String.Format(CultureInfo.InvariantCulture,
                "-hide_banner -loglevel error -nostdin -protocol_whitelist pipe -f rawvideo -pix_fmt bgr0 " +
                "-s {0}x{1} -r {2} -probesize 32 -analyzeduration 0 -i pipe:0 -an " +
                "-vf scale={3}:{4}:flags=fast_bilinear,format=yuv420p -filter_threads 3 -c:v {5} " +
                "-profile:v main -bf 0 -b:v {6}k -maxrate {6}k -bufsize {7}k -g {2} " +
                "-f mp4 -movflags empty_moov+default_base_moof+frag_every_frame+skip_trailer -flush_packets 1 pipe:1",
                size.Width, size.Height, mode.Fps, w, h, encoder, rate, rate / 12);
            var start = new ProcessStartInfo(executable, args) {
                UseShellExecute = false, CreateNoWindow = true,
                WorkingDirectory = Path.GetDirectoryName(executable),
                RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true
            };
            start.EnvironmentVariables.Remove("FFREPORT");
            pixels = new byte[checked(size.Width * size.Height * 4)];
            process = Process.Start(start);
            try
            {
                process.ErrorDataReceived += delegate { };
                process.BeginErrorReadLine();
                input = process.StandardInput.BaseStream;
                output = process.StandardOutput.BaseStream;
                reader = new Thread(ReadFragments) { IsBackground = true, Name = "FactoryPad FFmpeg" };
                reader.Start();
                // A stalled driver must not strand a synchronous pipe write.
                // Only the child started above is ever stopped.
                watchdog = new System.Threading.Timer(delegate {
                    long startWrite = Interlocked.Read(ref writing);
                    if (!closed && startWrite != 0 && Stopwatch.GetTimestamp() - startWrite > 2 * Stopwatch.Frequency)
                        EndProcess();
                }, null, 500, 500);
            }
            catch
            {
                Dispose();
                throw;
            }
        }

        public void Push(Bitmap frame)
        {
            var bits = frame.LockBits(new Rectangle(Point.Empty, Size), ImageLockMode.ReadOnly, PixelFormat.Format32bppRgb);
            try
            {
                if (bits.Stride != Size.Width * 4) throw new IOException("Unexpected BGRA row stride");
                Marshal.Copy(bits.Scan0, pixels, 0, pixels.Length);
            }
            finally { frame.UnlockBits(bits); }
            Interlocked.Increment(ref pending);
            Interlocked.Exchange(ref writing, Stopwatch.GetTimestamp());
            try { input.Write(pixels, 0, pixels.Length); }
            finally { Interlocked.Exchange(ref writing, 0); }
        }

        public bool Take(out byte[] fragment)
        {
            if (!encoded.TryDequeue(out fragment)) return false;
            Interlocked.Decrement(ref pending);
            return true;
        }

        void ReadExactly(byte[] dst, int offset, int length)
        {
            while (length > 0)
            {
                int n = output.Read(dst, offset, length);
                if (n == 0) throw new EndOfStreamException();
                offset += n;
                length -= n;
            }
        }

        // FFmpeg does the muxing. Preserve each box verbatim and group the
        // initialization segment and subsequent fragments at mdat boundaries.
        void ReadFragments()
        {
            try
            {
                var header = new byte[8];
                using (var packet = new MemoryStream(262144))
                {
                    while (!closed)
                    {
                        ReadExactly(header, 0, 8);
                        int size = (header[0]<<24) | (header[1]<<16) | (header[2]<<8) | header[3];
                        if (size < 8 || packet.Length + size > 4194304) throw new InvalidDataException();
                        var tag = Encoding.ASCII.GetString(header, 4, 4);
                        int start = (int)packet.Length;
                        packet.SetLength(start + size);
                        var bytes = packet.GetBuffer();
                        Buffer.BlockCopy(header, 0, bytes, start, 8);
                        ReadExactly(bytes, start + 8, size - 8);
                        if (tag == "moov")
                        {
                            for (int i = start + 8; i + 7 < start + size; i++)
                                if (bytes[i] == 'a' && bytes[i+1] == 'v' && bytes[i+2] == 'c' &&
                                    bytes[i+3] == 'C' && bytes[i+4] == 1)
                                {
                                    Codec = "avc1." + BitConverter.ToString(bytes, i+5, 3).Replace("-", "").ToLowerInvariant();
                                    break;
                                }
                        }
                        if (tag != "mdat") continue;
                        if (Codec == null || encoded.Count >= 6) throw new InvalidDataException();
                        encoded.Enqueue(packet.ToArray());
                        packet.SetLength(0);
                        wake.Set();
                    }
                }
            }
            catch (Exception e)
            {
                if (!closed && !(e is IOException || e is ObjectDisposedException || e is InvalidDataException))
                    Console.Error.WriteLine("FactoryPad video: " + e.GetType().Name);
            }
            finally
            {
                broken = true;
                try { wake.Set(); } catch (ObjectDisposedException) { }
            }
        }

        void EndProcess()
        {
            try { if (!process.HasExited) process.Kill(); }
            catch (InvalidOperationException) { }
            catch (System.ComponentModel.Win32Exception) { }
        }

        public void Dispose()
        {
            if (closed) return;
            closed = true;
            if (watchdog != null) watchdog.Dispose();
            EndProcess();
            try { if (input != null) input.Dispose(); } catch (IOException) { }
            if (reader != null && reader.IsAlive) reader.Join(450);
            if (output != null) output.Dispose();
            process.Dispose();
        }
    }
}
