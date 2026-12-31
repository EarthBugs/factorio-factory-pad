using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;

// Windows GUI entry point. Never allocate a console, even before PowerShell starts.
internal static class SignIn
{
    private static bool Port(string value)
    {
        ushort port;
        return ushort.TryParse(value, out port) && port >= 1024 && port.ToString() == value;
    }

    private static int Main(string[] args)
    {
        IPAddress ip;
        if (args.Length != 3 || !IPAddress.TryParse(args[0], out ip) ||
            ip.AddressFamily != AddressFamily.InterNetwork || ip.ToString() != args[0] ||
            !Port(args[1]) || !Port(args[2])) return 2;

        var dir = AppDomain.CurrentDomain.BaseDirectory;
        var script = Path.Combine(dir, "Start-FactoryPad.ps1");
        if (!File.Exists(script)) return 3;
        try
        {
            using (var child = Process.Start(new ProcessStartInfo {
                FileName = Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe"),
                WorkingDirectory = dir,
                Arguments = "-NoProfile -WindowStyle Hidden -File \"" + script +
                    "\" -Standby -Address " + ip + " -Port " + args[1] + " -GamePort " + args[2],
                UseShellExecute = false,
                CreateNoWindow = true
            })) return child == null ? 1 : 0;
        }
        catch (System.ComponentModel.Win32Exception) { return 1; }
    }
}
