using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;

#nullable disable
namespace FactoryPad
{
    // Both launchers ship the same pinned x64 codec. Never search PATH for it.
    public static class Webp
    {
        const string Digest="188ACFF0CE3DF371CC665ACEB5DB12A76AB26C5BAD717977A96E38C9BFEAC141";
        [DllImport("kernel32.dll",CharSet=CharSet.Unicode,ExactSpelling=true)]
        static extern IntPtr LoadLibraryExW(string path,IntPtr file,uint flags);
        [DllImport("kernel32.dll",ExactSpelling=true)]
        static extern IntPtr GetProcAddress(IntPtr module,string name);
        [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
        delegate UIntPtr Encoder(IntPtr data,int width,int height,int stride,float quality,out IntPtr result);
        [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
        delegate void Release(IntPtr data);
        static Encoder encode;
        static Release release;
        public static string DirectoryPath;
        static bool started;
        static void Initialize()
        {
            try
            {
                if(IntPtr.Size!=8) return;
                string path=Path.Combine(DirectoryPath ?? AppDomain.CurrentDomain.BaseDirectory, "FactoryPad-webp.dll");
                using(var guard=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read))
                using(var hash=SHA256.Create())
                {
                    if(guard.Length!=536064 || BitConverter.ToString(hash.ComputeHash(guard)).Replace("-","")!=Digest) return;
                    IntPtr lib=LoadLibraryExW(path,IntPtr.Zero,0x800);
                    if(lib==IntPtr.Zero) return;
                    release=(Release)Marshal.GetDelegateForFunctionPointer(GetProcAddress(lib,"WebPFree"),typeof(Release));
                    encode=(Encoder)Marshal.GetDelegateForFunctionPointer(GetProcAddress(lib,"WebPEncodeBGRA"),typeof(Encoder));
                }
            } catch(Exception) { /* PNG is available even if native codecs are disabled. */ }
        }
        public static byte[] Pack(Bitmap image)
        {
            lock(typeof(Webp)) { if (!started) {started=true; Initialize();} }
            if(encode==null) return null;
            IntPtr result=IntPtr.Zero;
            var bits=image.LockBits(new Rectangle(0,0,image.Width,image.Height),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
            try
            {
                int length=checked((int)encode(bits.Scan0,bits.Width,bits.Height,bits.Stride,78f,out result).ToUInt64());
                if(length==0) return null;
                var data=new byte[length];
                Marshal.Copy(result,data,0,length);
                return data;
            }
            finally {if(result!=IntPtr.Zero) release(result); image.UnlockBits(bits);}
        }
    }
}
