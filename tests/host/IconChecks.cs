using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;

#nullable disable
namespace FactoryPad
{
#if SCRIPT_ICONS
    // Offline only. This assembly contains no network, game or input code.
    internal sealed class Target
    {
        internal string Path;
        internal bool Available = true;
        internal bool Alive = true;
        internal bool SameProcess(Target other) { return other == this; }
        internal string ExecutablePath() { return Path; }
    }
#endif

    public static class IconChecks
    {
        static void Check(bool ok, string message)
        {
            if (!ok) throw new InvalidOperationException(message);
        }

        static void Expect(object reply, int page, int count)
        {
#if SCRIPT_ICONS
            var json = new System.Web.Script.Serialization.JavaScriptSerializer { MaxJsonLength = 300000 };
            var data = (Dictionary<string,object>)json.DeserializeObject(json.Serialize(reply));
            Check(data.Count == 3 && (string)data["type"] == "icons" && (int)data["page"] == page &&
                ((Dictionary<string,object>)data["icons"]).Count == count, "script reply");
#else
            var data = System.Text.Json.JsonSerializer.SerializeToElement(reply, Wire.Json);
            Check(data.EnumerateObject().Count() == 3 && data.GetProperty("type").GetString() == "icons" &&
                data.GetProperty("page").GetInt32() == page && data.GetProperty("icons").EnumerateObject().Count() == count,
                "EXE reply");
#endif
        }

        // Inspect a user-supplied installation in memory. No process launch, HTTP
        // listener, screen capture, image output or dependency on a running game.
        public static void Run(string exe)
        {
            string data = IconLibrary.ResolveDirectory(exe);
            Check(data != null, "expected a local Factorio installation");
            foreach (var bad in new[] { null, "", exe + ":stream", "factorio.exe", @"\\server\share\bin\x64\factorio.exe",
                exe.Replace(@"\bin\", @"\bin\..\bin\"), exe.Replace(@"\x64\", @"\x86\") })
                Check(IconLibrary.ResolveDirectory(bad) == null, "invalid location accepted");

            string[] illegal = { null, "", "Iron-plate", "iron-plate.png", "iron-plate:stream", "../iron-plate",
                @"..\iron-plate", @"C:\Windows\win", "iron-plate\0.jpg", "atomic-bomb-light", "coal-1", "__proto__" };
            foreach (string id in illegal)
                Check(IconLibrary.ReadIcon(data, id) == null, "unexpected prototype");

            var ids = new[] { "iron-plate", "copper-plate", "electronic-circuit", "transport-belt", "stone-wall",
                "barrel", "water", "signal-A", "rail", "assembling-machine-2", "inserter", "radar" };
            var library = new IconLibrary();
            Expect(library.Get(null, 12, ids), 12, 0);
#if SCRIPT_ICONS
            var game = new Target { Path = exe };
            Expect(library.Get(game, 99, new object[13]), 99, 0);
            Expect(library.Get(game, -1, ids), -1, 0);
            Expect(library.Get(game, 123, illegal), 123, 0);
            Expect(library.Get(game, Int32.MaxValue, ids), Int32.MaxValue, ids.Length);
            Expect(library.Get(game, 1, new object[] { "water", 42, "water", "../water" }), 1, 1);
            var parser = new System.Web.Script.Serialization.JavaScriptSerializer();
            string combined = "";
            for (int part = 0; part < 16; part++)
            {
                var response = library.Get(game, 22, new[] { "assembling-machine-2" }, combined.Length);
                var dataPart = (Dictionary<string,object>)parser.DeserializeObject(parser.Serialize(response));
                Check((int)dataPart["offset"] == combined.Length, "unexpected icon position");
                string pngPart = (string)((Dictionary<string,object>)dataPart["icons"])["assembling-machine-2"];
                Check(pngPart.Length > 0 && pngPart.Length <= 2048, "oversized icon part");
                combined += pngPart;
                if ((int)dataPart["next"] == 0) break;
                Check((int)dataPart["next"] == combined.Length, "unexpected icon continuation");
            }
            Check(combined == IconLibrary.ReadIcon(data, "assembling-machine-2"), "icon reassembly changed the PNG");
            var belt = library.Get(game, 24, new[] { "assembling-machine-2" }, 0, true);
            var mini = (Dictionary<string,object>)parser.DeserializeObject(parser.Serialize(belt));
            string first = (string)((Dictionary<string,object>)mini["icons"])["assembling-machine-2"];
            Check(first.Length > 0 && IconLibrary.ReadIcon(data, "assembling-machine-2", true).StartsWith(first) &&
                !combined.StartsWith(first), "separate thumbnail and original caches");
            Expect(library.Get(game, 24, ids, 0, true), 24, 0);
            Expect(library.Get(game, 1, new[] { "../iron-plate" }, 0), 1, 0);
            game.Available = false;
            Expect(library.Get(game, 2, ids), 2, 0);
            Expect(library.Get(game, 2, ids, -1, false, true), 2, ids.Length);
            game.Alive = false;
            Expect(library.Get(game, 2, ids, -1, false, true), 2, 0);
            Expect(library.Get(new Target(), 3, ids), 3, 0);
#else
            var request = System.Text.Json.JsonSerializer.Deserialize<Input>(
                "{\"type\":\"icons\",\"page\":7,\"ids\":[\"rail\",\"barrel\"]}", Wire.Json);
            Check(request.Page == 7 && request.Ids.Length == 2 && request.Ids[1] == "barrel", "EXE request");
#endif
            var files = (Dictionary<string,string>)typeof(IconLibrary).GetField("Files",
                BindingFlags.NonPublic | BindingFlags.Static).GetValue(null);
            int found = 0, total = 0, smallTotal = 0;
            var watch = Stopwatch.StartNew();
            foreach (var pair in files)
            {
                Check(System.Text.RegularExpressions.Regex.IsMatch(pair.Value,
                    @"^(base|core|quality|recycler|elevated-rails|space-age)\\graphics\\icons\\([a-z-]+\\)*[a-zA-Z0-9_-]+\.png$"),
                    "untrusted path in allowlist");
                string png = IconLibrary.ReadIcon(data, pair.Key);
                if (png == null)
                {
                    Check(Array.IndexOf(ids, pair.Key) < 0, "missing core icon " + pair.Key);
                    continue; // Other versions and DLC can have a different item set.
                }
                Check(png.Length <= 24000 && png.StartsWith("iVBOR"), "unexpected PNG encoding");
                using (var source = new MemoryStream(Convert.FromBase64String(png)))
                using (var icon = Image.FromStream(source))
                    Check(icon.Width == 64 && icon.Height == 64, "mipmaps in returned icon");
                total += png.Length;
                string small = IconLibrary.ReadIcon(data, pair.Key, true);
                Check(small != null && small.StartsWith("iVBOR"), "missing belt icon " + pair.Key);
                using (var source = new MemoryStream(Convert.FromBase64String(small)))
                using (var tile = new Bitmap(source))
                {
                    Check(tile.Width == 32 && tile.Height == 32, "belt icon dimensions");
                    bool visible = false;
                    for (int y = 0; y < 32 && !visible; y++)
                        for (int x = 0; x < 32 && !visible; x++) visible = tile.GetPixel(x, y).A != 0;
                    Check(visible, "blank belt icon " + pair.Key);
                }
                smallTotal += small.Length;
                ++found;
            }
            Check(found >= ids.Length, "too few item icons");
            Check(smallTotal < total, "belt icons did not save bandwidth");
            Console.WriteLine("PASS belt thumbnails: {0} base64 bytes", smallTotal);
            Console.WriteLine("PASS {0}/{1} icons, {2} base64 bytes, {3} ms including round-trip decoding",
                found, files.Count, total, watch.ElapsedMilliseconds);
        }
    }
}
