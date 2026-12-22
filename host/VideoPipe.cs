// One capture/encode/send worker per active stream, shared by both Windows hosts.
// The browser input path never waits for PrintWindow, encoding, writes or UDP polls.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using Microsoft.Win32.SafeHandles;

#nullable disable
namespace FactoryPad
{
    // A private one-shot waitable timer avoids rounding each 16.7 ms deadline
    // up to scheduler ticks. It never changes the system timer resolution.
    internal sealed class FrameTimer : WaitHandle
    {
        [DllImport("kernel32.dll")]
        static extern SafeWaitHandle CreateWaitableTimerExW(IntPtr security,IntPtr name,uint flags,uint access);
        [DllImport("kernel32.dll")]
        static extern bool SetWaitableTimer(SafeWaitHandle timer,ref long due,int period,IntPtr callback,IntPtr state,bool resume);
        readonly WaitHandle[] waits;
        public FrameTimer(AutoResetEvent wake)
        {
            SafeWaitHandle = CreateWaitableTimerExW(IntPtr.Zero,IntPtr.Zero,2,0x00100002);
            waits = new WaitHandle[] { wake, this };
        }
        public void Until(double milliseconds)
        {
            long due = -(long)Math.Ceiling(milliseconds * 10000);
            if (!SafeWaitHandle.IsInvalid && SetWaitableTimer(SafeWaitHandle,ref due,0,IntPtr.Zero,IntPtr.Zero,false))
                WaitAny(waits);
            else waits[0].WaitOne((int)Math.Ceiling(milliseconds));
        }
    }

    internal sealed class VideoPipe : IDisposable
    {
        readonly Action<object, ArraySegment<byte>> write;
        readonly Action failed;
        readonly AutoResetEvent wake = new AutoResetEvent(false);
        readonly Stopwatch clock = Stopwatch.StartNew();
        readonly object gate = new object();
        Thread worker;
        volatile bool stopping;
        volatile IGameWindow target;
        volatile string quality = "balanced";
        volatile bool preferAvc;
        volatile int reduction;
        VideoEncoder encoder;
        int generation, sent, shown, resumeAfter;
        long retry, lastAck = -10000, lastCheck;
        public VideoPipe(Action<object,ArraySegment<byte>> output, Action disconnected)
        {
            write = output;
            failed = disconnected;
        }
        public bool CaptureFailed { get { return clock.ElapsedMilliseconds < Interlocked.Read(ref retry); } }
        public bool Fresh
        {
            get
            {
                return target != null && !CaptureFailed &&
                    clock.ElapsedMilliseconds - Interlocked.Read(ref lastCheck) < 700 &&
                    Volatile.Read(ref shown) > Volatile.Read(ref resumeAfter) &&
                    clock.ElapsedMilliseconds - Interlocked.Read(ref lastAck) < 1700;
            }
        }
        public void Ack(int n)
        {
            if (n <= Volatile.Read(ref shown) || n > Volatile.Read(ref sent)) return;
            Interlocked.Exchange(ref lastAck, clock.ElapsedMilliseconds);
            Volatile.Write(ref shown, n);
            try { wake.Set(); } catch (ObjectDisposedException) { }
        }
        public void SetQuality(string name, bool h264)
        {
            var value = name == "smooth" || name == "detail" ? name : "balanced";
            lock (gate)
            {
                if (stopping || (value == quality && h264 == preferAvc && reduction == 0)) return;
                quality = value;
                preferAvc = h264;
                Reconfigure();
            }
        }
        public void RequireNewFrame() { Volatile.Write(ref resumeAfter, Volatile.Read(ref sent)); }
        void Reconfigure()
        {
            RequireNewFrame();
            Interlocked.Increment(ref generation);
            wake.Set();
        }
        public void SetTarget(IGameWindow game)
        {
            lock (gate)
            {
                if (stopping) return;
                Interlocked.Exchange(ref lastCheck, clock.ElapsedMilliseconds);
                if (Equals(target, game)) return;
                target = game;
                Reconfigure();
                if (worker == null && game != null)
                {
                    worker = new Thread(Run) { IsBackground = true, Name = "FactoryPad video" };
                    worker.Start();
                }
            }
        }
        bool Valid(int epoch, IGameWindow game)
        {
            return !stopping && epoch == Volatile.Read(ref generation) && game != null &&
                clock.ElapsedMilliseconds - Interlocked.Read(ref lastCheck) < 700;
        }
        bool Deliver(int epoch, IGameWindow game, object header, ArraySegment<byte> packet)
        {
            lock (gate)
            {
                if (!Valid(epoch,game) || !game.CanStream) return false;
                Interlocked.Increment(ref sent);
            }
            write(header,packet);
            return true;
        }
        void StopEncoder()
        {
            var old = Interlocked.Exchange(ref encoder, null);
            if (old != null) old.Dispose();
        }
        void Run()
        {
            try
            {
                using (var timer = new FrameTimer(wake))
                using (var frames = new WindowFrames()) Loop(frames,timer);
            }
            catch (Exception ex)
            {
                if (!stopping)
                {
                    if (!(ex is IOException || ex is ObjectDisposedException || ex is OperationCanceledException))
                        Console.Error.WriteLine("FactoryPad video: " + ex.GetType().Name);
                    failed();
                }
            }
            finally
            {
                lock (gate) { stopping = true; target = null; }
                StopEncoder();
                wake.Dispose();
            }
        }

        void Loop(WindowFrames frames, FrameTimer timer)
        {
            string tool = null;
            bool searched = false, gpu = true;
            int current = -1, start = 0;
            bool first = true, announceJpeg = false;
            double next = 0;
            long lastOutput = 0;
            long measured = 0, blocked = 0;
            int previousSent = 0;
            while (!stopping)
            {
                int epoch = Volatile.Read(ref generation);
                var game = target;
                if (current != epoch)
                {
                    StopEncoder();
                    current = epoch;
                    start = previousSent = Volatile.Read(ref sent);
                    measured = clock.ElapsedMilliseconds;
                    blocked = 0;
                    reduction = 0;
                    next = 0;
                    first = true;
                }
                if (!Valid(epoch, game) || CaptureFailed)
                {
                    StopEncoder();
                    frames.ReleaseSurfaces();
                    first = true;
                    wake.WaitOne(40);
                    continue;
                }
                if (preferAvc && !searched)
                {
                    tool = VideoEncoder.FindTool();
                    searched = true;
                }
                bool avc = preferAvc && tool != null;
                var mode = VideoMode.From(quality, avc, reduction);
                long now = clock.ElapsedMilliseconds;
                int ahead = Volatile.Read(ref sent) - Math.Max(start, Volatile.Read(ref shown));
                // Only lower resolution after sustained backpressure, never on
                // a single keyframe spike or slow window capture. Re-selecting
                // the preset or reconnecting restores its full resolution.
                if (now - measured >= 1250)
                {
                    long elapsed = now - measured;
                    int count = Volatile.Read(ref sent) - previousSent;
                    if (blocked * 3 > elapsed && count > 1 && count * 1250 < mode.Fps * elapsed &&
                        reduction < (quality == "smooth" ? 2 : 3))
                    {
                        reduction++;
                        mode = VideoMode.From(quality, avc, reduction);
                        StopEncoder();
                        first = true;
                    }
                    measured = now;
                    blocked = 0;
                    previousSent = Volatile.Read(ref sent);
                }
                // Stop capturing when the browser falls behind. The next capture
                // is always current. Never queue old pictures to catch up later.
                if (ahead >= (avc ? 6 : 2))
                {
                    wake.WaitOne(35);
                    blocked += clock.ElapsedMilliseconds - now;
                    continue;
                }
                if (encoder != null)
                {
                    byte[] data;
                    if (encoder.Failed || (encoder.Pending > 0 && now - lastOutput > 1300))
                    {
                        if (gpu) gpu = false; else tool = null;
                        StopEncoder();
                        first = true;
                        continue;
                    }
                    if (encoder.Take(out data))
                    {
                        lastOutput = now;
                        object header = first ? new { type="stream", codec=encoder.Codec, fps=mode.Fps, encoder=encoder.Encoder } : null;
                        if (Deliver(epoch, game, header, new ArraySegment<byte>(data)))
                        {
                            first = false;
                            announceJpeg = true;
                        }
                        continue;
                    }
                    if (encoder.Pending >= 4)
                    {
                        wake.WaitOne(20);
                        continue;
                    }
                }

                double due = next - clock.Elapsed.TotalMilliseconds;
                if (due >= 0.25)
                {
                    timer.Until(Math.Min(35,due));
                    continue;
                }
                double began = clock.Elapsed.TotalMilliseconds;
                double interval = 1000.0 / mode.Fps;
                next = began - next > interval ? began + interval : next + interval;
                var frame = frames.Grab(game);
                if (frame == null)
                {
                    Interlocked.Exchange(ref retry, clock.ElapsedMilliseconds + 550);
                    RequireNewFrame();
                    continue;
                }
                if (!Valid(epoch, game)) continue;
                if (!avc)
                {
                    var bytes = frames.EncodeJpeg(mode);
                    if (Deliver(epoch,game,announceJpeg ? new { type="stream", codec="jpeg" } : null,bytes))
                        announceJpeg = false;
                    continue;
                }
                try
                {
                    if (encoder == null || encoder.Size != frame.Size)
                    {
                        StopEncoder();
                        first = true;
                        encoder = new VideoEncoder(tool, frame.Size, mode, gpu, wake);
                        lastOutput = clock.ElapsedMilliseconds;
                    }
                    if (encoder.Pending == 0) lastOutput = clock.ElapsedMilliseconds;
                    encoder.Push(frame);
                }
                catch (Exception e)
                {
                    if (stopping) return;
                    if (!(e is IOException || e is InvalidOperationException || e is System.ComponentModel.Win32Exception ||
                        e is UnauthorizedAccessException || e is System.Security.SecurityException)) throw;
                    if (gpu) gpu = false; else tool = null;
                    StopEncoder();
                    first = true;
                }
            }
        }

        public void Dispose()
        {
            lock (gate)
            {
                if (stopping) return;
                stopping = true;
                target = null;
                if (worker == null) { wake.Dispose(); return; }
                try { wake.Set(); } catch (ObjectDisposedException) { }
            }
            if (!worker.Join(350))
            {
                StopEncoder();
                worker.Join(350);
            }
        }
    }
}
