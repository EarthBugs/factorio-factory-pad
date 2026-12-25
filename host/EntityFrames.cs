using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Drawing.Drawing2D;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

#nullable disable
namespace FactoryPad
{
    // A browser may ask for a prototype ID only. Only the verified running
    // game's data-stage manifest supplies the pack, version and rectangles.
    internal sealed partial class IconLibrary
    {
        readonly object frameGate=new object();
        readonly Dictionary<string,object> frames=new Dictionary<string,object>();
        readonly Queue<string> order=new Queue<string>();
        readonly Dictionary<string,string> specs=new Dictionary<string,string>();
        // Only one batch at a time. Decoding two low stills in parallel
        // overlaps cold sheet reads. Animation and HD requests stay serial.
        readonly Dictionary<string,Bitmap> sheets=new Dictionary<string,Bitmap>();
        readonly Queue<string> fifo=new Queue<string>();
        readonly object largeSheet=new object();
        int sheetPixels;
        Target sheetOwner;
        bool rendering;
        Target frameOwner;
        public object Frame(Target game,int port,int page,object[] ids,int steps=0,bool png=false)
        {
            var empty=new {type="icons",page=page};
            if (steps<0 || steps>=65536 || steps%4==3 || game==null || page<0 ||
                ids==null || ids.Length<1 || ids.Length>(steps==0 ? 6 : 1)) return empty;
            var names=new List<string>();
            foreach(var raw in ids)
            {
                string name=raw as string;
                if(String.IsNullOrEmpty(name) || Encoding.UTF8.GetByteCount(name)>180 ||
                    Regex.IsMatch(name,@"[\x00-\x1f/\\:]")) return empty;
                if(!names.Contains(name)) names.Add(name);
            }
            string prefix=steps+":"+(png?"p":"w");
            lock(frameGate)
            {
                if (!game.SameProcess(frameOwner)) {frames.Clear();order.Clear();frameOwner=game;}
                var batch=new List<object>();
                foreach(string name in names)
                {
                    object result;
                    if (!frames.TryGetValue(prefix+name,out result)) break;
                    batch.Add(result);
                }
                if (batch.Count==names.Count)
                    return new {type="icons",page=page,frame=batch[0],more=batch.Count>1 ? batch.GetRange(1,batch.Count-1) : null};
                if (!rendering)
                {
                    rendering=true;
                    ThreadPool.QueueUserWorkItem(delegate {
                        try
                        {
                            if(!game.SameProcess(sheetOwner))
                            {
                                foreach(var sheet in sheets.Values) sheet.Dispose();
                                sheets.Clear();fifo.Clear();sheetPixels=0;specs.Clear();sheetOwner=game;
                            }
                            Action<string> render=delegate(string name)
                            {
                                lock(frameGate)
                                {
                                    if (!game.SameProcess(frameOwner) || frames.ContainsKey(prefix+name)) return;
                                }
                                Prepare(game,port,name,steps,png,prefix+name);
                            };
                            if (names.Count==1) render(names[0]);
                            else Parallel.ForEach(names,new ParallelOptions {MaxDegreeOfParallelism=2},render);
                        }
                        finally { lock(frameGate) rendering=false; }
                    });
                }
                return new {type="icons",page=page,retry=true};
            }
        }
        void Prepare(Target game,int port,string id,int steps,bool png,string key)
        {
            int angle=(steps/4)%16;
            object result=null;
            bool answered=false;
            try {
                string variant=angle.ToString("x")+"\t"+id,rows;
                lock(specs) specs.TryGetValue(variant,out rows);
                if (rows==null)
                {
                    rows=Describe(game,port,variant);
                    if (rows!=null)
                    lock(specs)
                    {
                        if(specs.Count>=1024) specs.Clear();
                        specs[variant]=rows;
                    }
                }
                answered=rows!=null;
                if (!String.IsNullOrEmpty(rows))
                {
                    string root=ResolveDirectory(game.ExecutablePath());
                    if (root!=null) result=Compose(root,rows,steps%4,steps/64,png);
                }
            } catch(Exception) { /* Optional art never blocks the controller. */ }
            finally {
                lock(frameGate)
                {
                    if (answered && game.SameProcess(frameOwner))
                    {
                        if (frames.Count>=384) frames.Remove(order.Dequeue());
                        frames[key]=result;
                        order.Enqueue(key);
                    }
                }
            }
        }
        static string Describe(Target game,int port,string id)
        {
            if (!game.SameProcess(Target.Find(port))) return null;
            using(var udp=new UdpClient(new IPEndPoint(IPAddress.Loopback,0)))
            {
                udp.Connect(IPAddress.Loopback,port);
                udp.Client.ReceiveTimeout=480;
                string key="FPART:"+Guid.NewGuid().ToString("N")+":";
                byte[] request=Encoding.UTF8.GetBytes(key+id);
                udp.Send(request,request.Length);
                var remote=new IPEndPoint(IPAddress.Loopback,port);
                var text=Encoding.UTF8.GetString(udp.Receive(ref remote));
                return text.Length<=16000 && text.StartsWith(key,StringComparison.Ordinal) &&
                    game.SameProcess(Target.Find(port)) ? text.Substring(key.Length) : null;
            }
        }

        internal static FileStream OpenLocal(string root,string relative)
        {
            string path=Path.Combine(root,relative);
            if (!Regex.IsMatch(path,@"^[a-zA-Z]:\\") || !String.Equals(path,Path.GetFullPath(path),StringComparison.OrdinalIgnoreCase) ||
                !PlainPath(path)) return null;
            var h=CreateFileW(path,0x80000000,1,IntPtr.Zero,3,0x00200000,IntPtr.Zero);
            try
            {
                FileInfoByHandle info;
                var resolved=new StringBuilder(path.Length+8);
                if (h.IsInvalid || !GetFileInformationByHandle(h,out info) || info.Links!=1 ||
                    (info.Attributes & (uint)(FileAttributes.Directory | FileAttributes.ReparsePoint))!=0 ||
                    GetFinalPathNameByHandleW(h,resolved,(uint)resolved.Capacity,0)==0 ||
                    !String.Equals(resolved.ToString(),@"\\?\"+path,StringComparison.OrdinalIgnoreCase)) return null;
                var file=new FileStream(h,FileAccess.Read,8192,false);
                h=null;
                return file;
            }
            finally {if (h!=null) h.Dispose();}
        }

        Bitmap LoadFrame(string data,string[] f,Dictionary<string,string> cropIndex)
        {
            string pack=f[0].TrimStart('@'), version=f[1], path=f[2].Replace('\\','/');
            if (!Regex.IsMatch(pack,@"\A[\w -][\w .-]{0,119}\z") || pack.EndsWith(".") || pack.EndsWith(" ") ||
                !Regex.IsMatch(version,@"\A\d{1,5}\.\d{1,5}\.\d{1,5}\z") ||
                !path.EndsWith(".png",StringComparison.OrdinalIgnoreCase) || path.Length>350) return null;
            foreach(string piece in path.Split('/'))
                if (piece.Length==0 || piece.EndsWith(".") || piece.EndsWith(" ") ||
                    piece.IndexOfAny(Path.GetInvalidFileNameChars())>=0) return null;
            Bitmap cached;
            string sheet=f[0]+"|"+f[1]+"|"+path;
            string cut=sheet+"|"+String.Join(",",f,3,4);
            lock(sheets)
            {
                if (sheets.TryGetValue(cut,out cached)) return (Bitmap)cached.Clone();
                if (sheets.TryGetValue(sheet,out cached))
                {
                    int x=int.Parse(f[3]),y=int.Parse(f[4]),w=int.Parse(f[5]),h=int.Parse(f[6]);
                    if(x<0||y<0||w<1||h<1||w>2048||h>2048||x>cached.Width-w||y>cached.Height-h) return null;
                    return cached.Clone(new Rectangle(x,y,w,h),PixelFormat.Format32bppArgb);
                }
            }
            string relative=path.Replace('/','\\');
            if (pack=="core" || pack=="base" || pack=="space-age" || pack=="quality" || pack=="elevated-rails" || pack=="recycler")
            {
                using(var file=OpenLocal(data,Path.Combine(pack,relative)))
                    return Crop(file,f,cropIndex);
            }
            string name=pack+"_"+version;
            foreach(string root in new[]{Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),"Factorio","mods"),
                                        Path.Combine(Path.GetDirectoryName(data),"mods")})
            {
                foreach(string folder in new[]{name,pack})
                {
                    try {
                        using(var file=OpenLocal(root,Path.Combine(folder,relative)))
                            if (file!=null) return Crop(file,f);
                    } catch(FileNotFoundException) {} catch(DirectoryNotFoundException) {}
                }
                try {
                    using(var file=OpenLocal(root,name+".zip"))
                    {
                        if (file==null) continue;
                        using(var zip=new ZipArchive(file,ZipArchiveMode.Read))
                        {
                            var entry=zip.GetEntry(name+"/"+path) ?? zip.GetEntry(pack+"/"+path);
                            if (entry==null || entry.Length<33 || entry.Length>33554432) continue;
                            using(var stream=entry.Open())
                            using(var bytes=new MemoryStream())
                            {
                                byte[] block=new byte[16384];
                                int n;
                                while((n=stream.Read(block,0,block.Length))>0)
                                {
                                    if (bytes.Length+n>entry.Length) return null;
                                    bytes.Write(block,0,n);
                                }
                                bytes.Position=0;
                                return Crop(bytes,f);
                            }
                        }
                    }
                } catch(FileNotFoundException) {} catch(DirectoryNotFoundException) {}
            }
            return null;
        }
        Bitmap Crop(Stream stream,string[] f,Dictionary<string,string> cropIndex=null)
        {
            if (stream==null || stream.Length<33 || stream.Length>33554432) return null;
            int x=int.Parse(f[3]),y=int.Parse(f[4]),w=int.Parse(f[5]),h=int.Parse(f[6]);
            using(var input=new BinaryReader(stream,Encoding.UTF8,true))
            {
                if(input.ReadUInt64()!=0x0a1a0a0d474e5089UL || input.ReadUInt32()!=0x0d000000 || input.ReadUInt32()!=0x52444849) return null;
                int width=IPAddress.NetworkToHostOrder(input.ReadInt32()), height=IPAddress.NetworkToHostOrder(input.ReadInt32());
                bool rail=(f[0]=="base" || f[0]=="elevated-rails") && f[2].StartsWith("graphics/entity/rails/",StringComparison.Ordinal);
                if(width<1 || height<1 || (long)width*height>(rail ? 33554432 : 24000000) || x<0 || y<0 || w<1 || h<1 ||
                    w>2048 || h>2048 || x>width-w || y>height-h) return null;
                stream.Position=0;
                if (width*height>12000000)
                {
                    // Decode large atlases one at a time. Recheck after
                    // waiting in case another direction filled the cache.
                    lock(largeSheet)
                    {
                        string prefix=f[0]+"|"+f[1]+"|"+f[2].Replace('\\','/')+"|";
                        string key=prefix+String.Join(",",f,3,4);
                        Bitmap found;
                        lock(sheets) if(sheets.TryGetValue(key,out found)) return (Bitmap)found.Clone();
                        using(var source=Image.FromStream(stream,false,false) as Bitmap)
                        {
                            string regions;
                            if(rail && cropIndex!=null && cropIndex.TryGetValue(f[2],out regions))
                            {
                                // GDI+ stream bitmaps can re-decode the PNG on each
                                // Clone(rect). Hold one pixel lock for every crop.
                                var pixels=source.LockBits(new Rectangle(0,0,width,height),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
                                try { RememberRailCuts(pixels,prefix,regions); }
                                finally { source.UnlockBits(pixels); }
                                lock(sheets) if(sheets.TryGetValue(key,out found)) return (Bitmap)found.Clone();
                            }
                            var cut=source.Clone(new Rectangle(x,y,w,h),PixelFormat.Format32bppArgb);
                            Remember(key,cut);
                            return cut;
                        }
                    }
                }
            }
            using(var bitmap=new Bitmap(stream))
            {
                if(int.Parse(f[14])>1) Remember(f[0]+"|"+f[1]+"|"+f[2].Replace('\\','/'),bitmap);
                return bitmap.Clone(new Rectangle(x,y,w,h),PixelFormat.Format32bppArgb);
            }
        }
        // One vanilla sheet occupies 128 MiB decoded. Retain only the
        // direction rectangles named by the running game, never the sheet.
        void RememberRailCuts(BitmapData source,string prefix,string regions)
        {
            int remaining=6*1024*1024;
            string[] cuts=regions.Split(';');
            if(cuts.Length>32) return;
            foreach(string rect in cuts)
            {
                var r=rect.Split(',');
                int x,y,w,h;
                if(r.Length!=4 || !int.TryParse(r[0],out x) || !int.TryParse(r[1],out y) ||
                    !int.TryParse(r[2],out w) || !int.TryParse(r[3],out h) ||
                    w<1 || h<1 || w>1024 || h>1024 || x<0 || y<0 ||
                    x>source.Width-w || y>source.Height-h || w*h>remaining) continue;
                lock(sheets) if(sheets.ContainsKey(prefix+rect)) continue;
                remaining-=w*h;
                using(var tile=new Bitmap(w,h,PixelFormat.Format32bppArgb))
                {
                    var target=tile.LockBits(new Rectangle(0,0,w,h),ImageLockMode.WriteOnly,PixelFormat.Format32bppArgb);
                    try
                    {
                        var row=new byte[w*4];
                        for(int i=0;i<h;i++)
                        {
                            var from=IntPtr.Add(source.Scan0,checked((y+i)*source.Stride+x*4));
                            var to=IntPtr.Add(target.Scan0,i*target.Stride);
                            System.Runtime.InteropServices.Marshal.Copy(from,row,0,row.Length);
                            System.Runtime.InteropServices.Marshal.Copy(row,0,to,row.Length);
                        }
                    }
                    finally { tile.UnlockBits(target); }
                    Remember(prefix+rect,tile);
                }
            }
        }
        void Remember(string key,Bitmap bitmap)
        {
            const int limit=40*1024*1024;
            int size=bitmap.Width*bitmap.Height;
            lock(sheets)
            {
                if (sheets.ContainsKey(key) || size>12*1024*1024) return;
                while (sheetPixels+size>limit || sheets.Count>=192)
                {
                    string old=fifo.Dequeue();
                    var item=sheets[old];
                    sheetPixels-=item.Width*item.Height;
                    item.Dispose();
                    sheets.Remove(old);
                }
                sheets[key]=bitmap.Clone(new Rectangle(0,0,bitmap.Width,bitmap.Height),PixelFormat.Format32bppArgb);
                sheetPixels+=size;
                fifo.Enqueue(key);
            }
        }
        sealed class Layer
        {
            public Bitmap Image;
            public RectangleF Rect;
            public ColorMatrix Tint;
        }
        static float Number(string value)
        {
            float n=float.Parse(value,CultureInfo.InvariantCulture);
            if (float.IsNaN(n) || Math.Abs(n)>1024) throw new FormatException();
            return n;
        }
        sealed class Track
        {
            public string[] F;
            public int N,Length;
            public float Rate;
            public string[] Sequence;
            public Track(string[] f)
            {
                F=f;
                N=int.Parse(f[14]);
                Rate=60*Number(f[16]);
                if(N<1 || N>1024 || Rate<=0 || Rate>1024) throw new FormatException();
                Sequence=f[20].Length>0 ? f[20].Split(',') : null;
                Length=Sequence!=null ? Sequence.Length : F[19]=="forward-then-backward" && N>1 ? N*2-2 : N;
            }
            public string[] At(int step,float rate)
            {
                int i=(int)Math.Floor(step*(double)Rate/rate+1e-6)%Length;
                if(Sequence!=null) i=int.Parse(Sequence[i])-1;
                else if(F[19]=="backward") i=N-1-i;
                else if(i>=N) i=Length-i;
                if(i<0 || i>=N) throw new FormatException();
                int index=checked(int.Parse(F[17])+i), cols=int.Parse(F[15]), lines=int.Parse(F[18]);
                int row=index/cols;
                if (lines>0)
                {
                    F[2]=F[2].Split('|')[row/lines];
                    row%=lines;
                }
                F[3]=checked(int.Parse(F[3])+index%cols*int.Parse(F[5])).ToString();
                F[4]=checked(int.Parse(F[4])+row*int.Parse(F[6])).ToString();
                return F;
            }
        }
        object Compose(string data,string rows,int tier,int step,bool png)
        {
            var layers=new List<Layer>();
            var bounds=RectangleF.Empty;
            bool icon=false;
            int pixels=0;
            try
            {
                var lines=rows.Split('\n');
                string keys=lines[0];
                if (!Regex.IsMatch(keys,"^[a-f0-9]{16}$")) return null;
                var tracks=new List<Track>();
                var cropIndex=new Dictionary<string,string>();
                int count=1;
                float rate=60;
                foreach(string line in lines)
                {
                    if(line.StartsWith("~",StringComparison.Ordinal))
                    {
                        int sep=line.IndexOf('|');
                        if(sep>1 && sep<=350) cropIndex[line.Substring(1,sep-1)]=line.Substring(sep+1);
                        continue;
                    }
                    string[] fields=line.Split('\t');
                    if(fields.Length!=21 || tracks.Count>=17) continue;
                    try {
                        var track=new Track(fields);
                        tracks.Add(track);
                        if(track.Length>1 && (count==1 || track.Length/track.Rate>count/rate))
                        {
                            count=track.Length;
                            rate=track.Rate;
                        }
                    } catch(Exception) {}
                }
                if (step>=count) return null;
                foreach(var track in tracks)
                {
                    string[] f=track.F;
                    bool fallback=f[0].StartsWith("@",StringComparison.Ordinal);
                    if (fallback && layers.Count>0) continue;
                    try
                    {
                        float scale=Number(f[7]),cx=32*Number(f[8]),cy=32*Number(f[9]);
                        if (scale<=0 || scale>64) continue;
                        var tint=new ColorMatrix {Matrix00=Number(f[10])/255,Matrix11=Number(f[11])/255,
                            Matrix22=Number(f[12])/255,Matrix33=Number(f[13])/255};
                        var tile=LoadFrame(data,track.At(step,rate),cropIndex);
                        if (tile==null) continue;
                        pixels+=tile.Width*tile.Height;
                        if (pixels>8000000) {tile.Dispose();break;}
                        float w=tile.Width*scale,h=tile.Height*scale;
                        var rect=new RectangleF(cx-w/2,cy-h/2,w,h);
                        bounds=layers.Count==0 ? rect : RectangleF.Union(bounds,rect);
                        layers.Add(new Layer{Image=tile,Rect=rect,Tint=tint});
                        icon=fallback;
                    }
                    catch(Exception) { /* An unsupported layer can still fall back to its icon. */ }
                }
                if (layers.Count==0 || bounds.Width>4096 || bounds.Height>4096) return null;
                float factor=(1<<tier)*Math.Min(.5f,80/Math.Max(bounds.Width,bounds.Height));
                using(var image=new Bitmap(Math.Max(1,(int)Math.Ceiling(bounds.Width*factor)),Math.Max(1,(int)Math.Ceiling(bounds.Height*factor))))
                using(var bytes=new MemoryStream())
                {
                    using(var g=Graphics.FromImage(image))
                    {
                        g.InterpolationMode=InterpolationMode.HighQualityBicubic;
                        g.PixelOffsetMode=PixelOffsetMode.Half;
                        foreach(var layer in layers)
                        using(var attr=new ImageAttributes())
                        {
                            attr.SetColorMatrix(layer.Tint);
                            var r=layer.Rect;
                            var dest=new Rectangle((int)Math.Round((r.X-bounds.X)*factor),(int)Math.Round((r.Y-bounds.Y)*factor),
                                Math.Max(1,(int)Math.Round(r.Width*factor)),Math.Max(1,(int)Math.Round(r.Height*factor)));
                            g.DrawImage(layer.Image,dest,0,0,layer.Image.Width,layer.Image.Height,GraphicsUnit.Pixel,attr);
                        }
                    }
                    byte[] packed=png ? null : Webp.Pack(image);
                    if(packed==null) image.Save(bytes,ImageFormat.Png);
                    return new {webp=packed==null ? null : Convert.ToBase64String(packed),
                        png=packed!=null ? null : Convert.ToBase64String(bytes.ToArray()),
                        x=bounds.X,y=bounds.Y,w=bounds.Width,h=bounds.Height,icon=icon,
                        keys=keys,count=icon ? 1 : count,rate=rate};
                }
            }
            finally {foreach(var layer in layers) layer.Image.Dispose();}
        }
    }
}
