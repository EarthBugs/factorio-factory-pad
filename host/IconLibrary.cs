using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32.SafeHandles;

#nullable disable
namespace FactoryPad
{
    // Created once per paired connection. Only the local, live game supplies
    // an installation path. The client can ask for prototype names, never a
    // file, pack, extension or subdirectory. No image is written to disk.
    internal sealed partial class IconLibrary
    {
        static readonly Dictionary<string,string> Files = KnownFiles();
        readonly Dictionary<string,string> cache = new Dictionary<string,string>(StringComparer.Ordinal);
        readonly Stopwatch clock = Stopwatch.StartNew();
        int batches;
        Target owner;
        string directory;

        public object Get(Target game, int page, object[] ids, int offset = -1, bool belt = false, bool background = false)
        {
            var icons = new Dictionary<string,string>(StringComparer.Ordinal);
            var reply = new { type = "icons", page = page, icons = icons };
            if (game == null || page < 0 || ids == null || ids.Length < 1 || ids.Length > 12) return reply;
            if (belt && (ids.Length != 1 || offset < 0)) return reply;
            if (clock.ElapsedMilliseconds >= 1000) { clock.Restart(); batches = 0; }
            // Allow a full initial catalogue (including unsupported mod ids)
            // without letting repeated requests saturate the connection.
            if (++batches > 128 || !(background ? game.Alive : game.Available)) return reply;
            if (!game.SameProcess(owner))
            {
                cache.Clear();
                owner = game;
                directory = ResolveDirectory(game.ExecutablePath());
            }
            if (directory == null) return reply;
            foreach (object value in ids)
            {
                string id = value as string;
                if (id == null || id.Length > 96 || !Files.ContainsKey(id)) continue;
                string png;
                string key = belt ? "belt:" + id : id;
                if (!cache.TryGetValue(key, out png)) cache[key] = png = ReadIcon(directory, id, belt);
                if (png != null) icons[id] = png;
            }
            if (!(background ? game.Alive : game.Available)) icons.Clear();
            // Small interactive requests share the connection with button
            // replies. Let the client yield between pieces of a large PNG.
            if (ids.Length == 1 && icons.Count == 1 && offset >= 0)
            {
                string id = (string)ids[0], png = icons[id];
                int end = Math.Min(png.Length, Math.Min(offset, 24000) + 2048);
                if (offset >= end) icons.Clear();
                else icons[id] = png.Substring(offset, end - offset);
                return new { type = "icons", page = page, icons = icons, offset = offset,
                    next = end < png.Length ? end : 0 };
            }
            return reply;
        }

        internal static string ResolveDirectory(string executable)
        {
            const string suffix = @"\bin\x64\factorio.exe";
            try
            {
                if (String.IsNullOrEmpty(executable) || executable.Length <= suffix.Length + 2 ||
                    !executable.EndsWith(suffix, StringComparison.OrdinalIgnoreCase) ||
                    executable[1] != ':' || executable[2] != '\\' || executable.IndexOf(':', 2) >= 0 ||
                    !String.Equals(Path.GetFullPath(executable), executable, StringComparison.Ordinal) ||
                    new DriveInfo(executable.Substring(0, 3)).DriveType != DriveType.Fixed ||
                    !PlainPath(executable)) return null;
                var info = FileVersionInfo.GetVersionInfo(executable);
                if (info.ProductName != "Factorio" || info.OriginalFilename != "factorio.exe" ||
                    info.CompanyName == null || !info.CompanyName.StartsWith("Wube Software", StringComparison.Ordinal)) return null;
                string data = executable.Substring(0, executable.Length - suffix.Length) + @"\data";
                return PlainPath(data) && Directory.Exists(data) ? data : null;
            }
            catch (Exception) { return null; } // Optional artwork must never interrupt control.
        }

        static bool PlainPath(string path)
        {
            // Check ancestors first. Even probing a child of an unverified
            // junction could otherwise follow it to a network location.
            var chain = new Stack<string>();
            for (; path != null; path = Path.GetDirectoryName(path)) chain.Push(path);
            foreach (var component in chain)
                if ((File.GetAttributes(component) & FileAttributes.ReparsePoint) != 0) return false;
            return true;
        }

        [StructLayout(LayoutKind.Sequential)]
        struct FileInfoByHandle
        {
            internal uint Attributes, CreateLow, CreateHigh, AccessLow, AccessHigh, WriteLow, WriteHigh;
            internal uint Volume, SizeHigh, SizeLow, Links, IndexHigh, IndexLow;
        }
        [DllImport("kernel32.dll", ExactSpelling = true, CharSet = CharSet.Unicode)]
        static extern SafeFileHandle CreateFileW(string path, uint access, uint share, IntPtr security,
            uint creation, uint flags, IntPtr template);
        [DllImport("kernel32.dll", ExactSpelling = true)]
        static extern bool GetFileInformationByHandle(SafeFileHandle handle, out FileInfoByHandle info);
        [DllImport("kernel32.dll", ExactSpelling = true, CharSet = CharSet.Unicode)]
        static extern uint GetFinalPathNameByHandleW(SafeFileHandle handle, StringBuilder path, uint size, uint flags);

        internal static string ReadIcon(string data, string id, bool belt = false)
        {
            string relative;
            if (data == null || id == null || !Files.TryGetValue(id, out relative)) return null;
            try
            {
                string path = Path.Combine(data, relative);
                if (!PlainPath(path)) return null;
                // Open the final component without following links, then check
                // the very handle that we decode. Reject hard links, redirection
                // through a changed parent directory and oversized files.
                using (var handle = CreateFileW(path, 0x80000000, 1, IntPtr.Zero, 3, 0x00200000, IntPtr.Zero))
                {
                    FileInfoByHandle info;
                    if (handle.IsInvalid || !GetFileInformationByHandle(handle, out info) ||
                        info.Links != 1 || info.SizeHigh != 0 || info.SizeLow < 33 || info.SizeLow > 65536 ||
                        (info.Attributes & (uint)(FileAttributes.Directory | FileAttributes.ReparsePoint)) != 0) return null;
                    var resolved = new StringBuilder(path.Length + 8);
                    uint n = GetFinalPathNameByHandleW(handle, resolved, (uint)resolved.Capacity, 0);
                    if (n == 0 || n >= resolved.Capacity ||
                        !String.Equals(resolved.ToString(), @"\\?\" + path, StringComparison.OrdinalIgnoreCase)) return null;
                    using (var input = new FileStream(handle, FileAccess.Read, 8192, false))
                        return IconTile(input, belt);
                }
            }
            catch (Exception) { return null; }
        }

        static string IconTile(Stream input, bool belt)
        {
            // Factorio 2.x icon strips contain the 64px image on the left
            // and smaller mipmaps on the right. Return only newly encoded
            // pixels. Never pass file metadata or extra bytes to the browser.
            using (var reader = new BinaryReader(input, Encoding.UTF8, true))
            {
                if (reader.ReadUInt64() != 0x0a1a0a0d474e5089UL ||
                    reader.ReadUInt32() != 0x0d000000 || reader.ReadUInt32() != 0x52444849) return null;
                uint width = reader.ReadUInt32();
                if ((width != 0x40000000 && width != 0x78000000) || reader.ReadUInt32() != 0x40000000) return null;
                input.Position = 0;
            }
            int side = belt ? 32 : 64;
            using (var image = Image.FromStream(input, false, true))
            using (var tile = new Bitmap(side, side, PixelFormat.Format32bppArgb))
            using (var output = new MemoryStream())
            {
                if ((image.Width != 64 && image.Width != 120) || image.Height != 64) return null;
                using (var graphics = Graphics.FromImage(tile))
                {
                    graphics.CompositingMode = CompositingMode.SourceCopy;
                    if (!belt) graphics.DrawImageUnscaled(image, 0, 0);
                    else if (image.Width == 120) graphics.DrawImageUnscaled(image, -64, 0);
                    else
                    {
                        graphics.InterpolationMode = InterpolationMode.HighQualityBicubic;
                        graphics.PixelOffsetMode = PixelOffsetMode.Half;
                        graphics.DrawImage(image, 0, 0, side, side);
                    }
                }
                tile.Save(output, ImageFormat.Png);
                if (output.Length > 18000) return null;
                return Convert.ToBase64String(output.GetBuffer(), 0, (int)output.Length);
            }
        }

        // Static allowlist of prototype names, not a directory scan. Each
        // token is a prototype id, or id=filename when the two differ.
        static void Add(Dictionary<string,string> files, string dir, string names)
        {
            foreach (string token in names.Split((char[])null, StringSplitOptions.RemoveEmptyEntries))
            {
                var pair = token.Split('=');
                files.Add(pair[0], dir + @"\" + pair[pair.Length - 1] + ".png");
            }
        }

        static Dictionary<string,string> KnownFiles()
        {
            var files = new Dictionary<string,string>(StringComparer.Ordinal);
            Add(files, @"base\graphics\icons", @"
                accumulator active-provider-chest advanced-circuit arithmetic-combinator artillery-shell
                artillery-targeting-remote artillery-turret artillery-wagon artillery-wagon-cannon=tank-cannon
                assembling-machine-1 assembling-machine-2 assembling-machine-3 atomic-bomb automation-science-pack
                battery battery-equipment battery-mk2-equipment beacon belt-immunity-equipment big-electric-pole
                blueprint blueprint-book boiler bottomless-chest=steel-chest buffer-chest bulk-inserter
                burner-generator=steam-engine burner-inserter burner-mining-drill cannon-shell car cargo-landing-pad
                cargo-wagon centrifuge chemical-plant chemical-science-pack cliff-explosives cluster-grenade coal coin
                combat-shotgun concrete constant-combinator construction-robot copper-cable copper-ore copper-plate
                copper-wire copy-paste-tool curved-rail-a=curved-rail curved-rail-b cut-paste-tool decider-combinator
                deconstruction-planner defender-capsule depleted-uranium-fuel-cell destroyer-capsule
                discharge-defense-equipment discharge-defense-remote=discharge-defense-equipment-controller
                display-panel distractor-capsule efficiency-module efficiency-module-2 efficiency-module-3
                electric-energy-interface-equipment=fission-reactor-equipment electric-energy-interface=accumulator
                electric-engine-unit electric-furnace electric-mining-drill electronic-circuit energy-shield-equipment
                energy-shield-mk2-equipment engine-unit exoskeleton-equipment explosive-cannon-shell explosive-rocket
                explosive-uranium-cannon-shell explosives express-loader express-splitter express-transport-belt
                express-underground-belt fast-inserter fast-loader fast-splitter fast-transport-belt
                fast-underground-belt firearm-magazine fission-reactor-equipment flamethrower flamethrower-ammo
                flamethrower-turret fluid-wagon flying-robot-frame gate green-wire grenade gun-turret
                half-diagonal-rail hazard-concrete heat-exchanger=heat-boiler heat-interface heat-pipe heavy-armor
                infinity-cargo-wagon=cargo-wagon infinity-chest infinity-pipe=pipe inserter iron-chest iron-gear-wheel
                iron-ore iron-plate iron-stick kovarex-enrichment-process lab land-mine landfill lane-splitter=splitter
                laser-turret legacy-straight-rail=legacy-rail light-armor linked-belt linked-chest=linked-chest-icon
                loader locomotive logistic-robot logistic-science-pack long-handed-inserter low-density-structure
                medium-electric-pole military-science-pack modular-armor nauvis night-vision-equipment
                normal=quality-normal nuclear-fuel nuclear-fuel-reprocessing nuclear-reactor offshore-pump oil-refinery
                passive-provider-chest personal-laser-defense-equipment personal-roboport-equipment
                personal-roboport-mk2-equipment piercing-rounds-magazine piercing-shotgun-shell pipe pipe-to-ground
                pistol plastic-bar poison-capsule power-armor power-armor-mk2 power-switch processing-unit
                production-science-pack productivity-module productivity-module-2 productivity-module-3
                programmable-speaker proxy-container=linked-chest-icon pump pumpjack radar rail rail-chain-signal
                rail-signal raw-fish=fish red-wire refined-concrete refined-hazard-concrete repair-pack requester-chest
                roboport rocket rocket-fuel rocket-launcher rocket-part rocket-silo satellite science
                selection-tool=blueprint selector-combinator shotgun shotgun-shell signal-dot=list-dot signal-info=info
                simple-entity-with-force=steel-chest simple-entity-with-owner=wooden-chest slowdown-capsule
                small-electric-pole small-lamp solar-panel solar-panel-equipment solid-fuel solid-fuel-from-heavy-oil
                solid-fuel-from-light-oil solid-fuel-from-petroleum-gas space-science-pack speed-module speed-module-2
                speed-module-3 spidertron spidertron-remote spidertron-rocket-launcher-1=rocket-launcher
                spidertron-rocket-launcher-2=rocket-launcher spidertron-rocket-launcher-3=rocket-launcher
                spidertron-rocket-launcher-4=rocket-launcher splitter steam-engine steam-turbine steel-chest
                steel-furnace steel-plate stone stone-brick stone-furnace stone-wall=wall storage-chest storage-tank
                straight-rail=rail submachine-gun substation sulfur tank tank-cannon tank-flamethrower=flamethrower
                tank-machine-gun=submachine-gun train-stop transport-belt underground-belt upgrade-planner uranium-235
                uranium-238 uranium-cannon-shell uranium-fuel-cell uranium-ore uranium-processing
                uranium-rounds-magazine utility-science-pack vehicle-machine-gun=submachine-gun wood wooden-chest");
            Add(files, @"base\graphics\icons\arrows", @"
                down-arrow down-left-arrow down-right-arrow left-arrow right-arrow signal-anticlockwise-circle-arrow
                signal-clockwise-circle-arrow signal-input signal-left-right-arrow signal-output
                signal-rightwards-leftwards-arrow signal-shuffle signal-up-down-arrow signal-upwards-downwards-arrow
                up-arrow up-left-arrow up-right-arrow");
            Add(files, @"base\graphics\icons\fluid", @"
                advanced-oil-processing basic-oil-processing coal-liquefaction crude-oil heavy-oil heavy-oil-cracking
                light-oil light-oil-cracking lubricant petroleum-gas steam sulfuric-acid water");
            Add(files, @"base\graphics\icons\fluid\barreling", @"
                barrel=empty-barrel fp-barrel-side=barrel-side-mask fp-barrel-top=barrel-hoop-top-mask");
            Add(files, @"base\graphics\icons\parameter", @"
                parameter-0 parameter-1 parameter-2 parameter-3 parameter-4 parameter-5 parameter-6 parameter-7
                parameter-8 parameter-9");
            Add(files, @"base\graphics\icons\shapes", @"
                shape-circle shape-corner shape-corner-2 shape-corner-3 shape-corner-4 shape-cross shape-curve
                shape-curve-2 shape-curve-3 shape-curve-4 shape-diagonal shape-diagonal-2 shape-diagonal-cross
                shape-horizontal shape-t shape-t-2 shape-t-3 shape-t-4 shape-vertical");
            Add(files, @"base\graphics\icons\signal", @"
                signal-0=signal_0 signal-1=signal_1 signal-2=signal_2 signal-3=signal_3 signal-4=signal_4
                signal-5=signal_5 signal-6=signal_6 signal-7=signal_7 signal-8=signal_8 signal-9=signal_9
                signal-A=signal_A signal-B=signal_B signal-C=signal_C signal-D=signal_D signal-E=signal_E
                signal-F=signal_F signal-G=signal_G signal-H=signal_H signal-I=signal_I signal-J=signal_J
                signal-K=signal_K signal-L=signal_L signal-M=signal_M signal-N=signal_N signal-O=signal_O
                signal-P=signal_P signal-Q=signal_Q signal-R=signal_R signal-S=signal_S signal-T=signal_T
                signal-U=signal_U signal-V=signal_V signal-W=signal_W signal-X=signal_X signal-Y=signal_Y
                signal-Z=signal_Z signal-alarm signal-alert signal-ampersand signal-anything=signal_anything
                signal-apostrophe signal-battery-full signal-battery-low signal-battery-mid-level
                signal-black=signal_black signal-blue=signal_blue signal-check=signal-checked-green
                signal-circumflex-accent signal-clock signal-colon signal-comma signal-cyan=signal_cyan signal-damage
                signal-deny signal-division signal-each=signal_each signal-equal signal-everything=signal_everything
                signal-exclamation-mark signal-explosion signal-fire signal-fluid-parameter signal-fuel
                signal-fuel-parameter signal-ghost signal-greater-than signal-greater-than-or-equal-to
                signal-green=signal_green signal-grey=signal_grey signal-heart signal-hourglass signal-item-parameter
                signal-left-parenthesis signal-left-square-bracket signal-less-than signal-less-than-or-equal-to
                signal-letter-dot signal-lightning signal-liquid signal-lock signal-map-marker signal-mining
                signal-minus signal-moon signal-multiplication signal-no-entry signal-not-equal signal-number-sign
                signal-percent signal-pink=signal_pink signal-plus signal-question-mark signal-quotation-mark
                signal-radioactivity signal-recycle signal-red=signal_red signal-right-parenthesis
                signal-right-square-bracket signal-science-pack signal-signal-parameter signal-skull signal-slash
                signal-snowflake signal-speed signal-stack-size signal-star signal-sun signal-thermometer-blue
                signal-thermometer-red signal-trash-bin signal-unlock signal-weapon signal-white-flag
                signal-white=signal_white signal-yellow=signal_yellow");
            Add(files, @"core\graphics\icons", @"
                signal-any-quality=any-quality");
            Add(files, @"core\graphics\icons\alerts", @"
                fp-alert-plug=electricity-icon-unplugged fp-alert-power=electricity-icon-red
                fp-alert-fuel=fuel-icon-red fp-alert-ammo=ammo-icon-red fp-alert-fluid=fluid-icon-red
                fp-alert-frozen=frozen-icon fp-alert-nutrients=nutrients-icon-red
                fp-alert-pipe=pipeline-disabled-icon fp-alert-depleted=resources-depleted-icon
                fp-alert-network=too-far-from-roboport-icon fp-alert-path=no-path-icon
                fp-alert-recharge=recharge-icon fp-alert-link=broken-link-icon");
            Add(files, @"elevated-rails\graphics\icons", @"
                elevated-curved-rail-a=elevated-curved-rail elevated-curved-rail-b elevated-half-diagonal-rail
                elevated-straight-rail=elevated-rail rail-ramp rail-support");
            Add(files, @"quality\graphics\icons", @"
                epic=quality-epic legendary=quality-legendary quality-module quality-module-2 quality-module-3
                rare=quality-rare uncommon=quality-uncommon");
            Add(files, @"recycler\graphics\icons", @"
                recycler recycling scrap-recycling=recycling");
            Add(files, @"space-age\graphics\icons", @"
                advanced-carbonic-asteroid-crushing advanced-metallic-asteroid-crushing
                advanced-oxide-asteroid-crushing advanced-thruster-fuel advanced-thruster-oxidizer
                agricultural-science-pack agricultural-tower ammonia-rocket-fuel aquilo artificial-jellynut-soil
                artificial-yumako-soil asteroid-collector battery-mk3-equipment big-mining-drill biochamber bioflux
                biolab bioplastic biosulfur biter-egg burnt-spoilage calcite captive-biter-spawner
                capture-robot-rocket=capture-bot carbon carbon-fiber carbonic-asteroid-chunk carbonic-asteroid-crushing
                carbonic-asteroid-reprocessing cargo-bay casting-copper casting-copper-cable casting-iron
                casting-iron-gear-wheel casting-iron-stick casting-low-density-structure casting-pipe
                casting-pipe-to-ground casting-steel coal-synthesis concrete-from-molten-iron copper-bacteria
                copper-bacteria-cultivation copper-ore-melting crusher cryogenic-plant cryogenic-science-pack
                electromagnetic-plant electromagnetic-science-pack fish-breeding foundation foundry fulgora
                fusion-generator fusion-power-cell fusion-reactor fusion-reactor-equipment gleba heating-tower
                holmium-ore holmium-plate ice ice-platform iron-bacteria iron-bacteria-cultivation iron-ore-melting
                jelly jellynut jellynut-processing jellynut-seed landing-pad-unloading-bay=cargo-unloading-bay
                lightning-collector lightning-rod lithium lithium-plate mech-armor metallic-asteroid-chunk
                metallic-asteroid-crushing metallic-asteroid-reprocessing metallurgic-science-pack nutrients
                nutrients-from-bioflux nutrients-from-biter-egg nutrients-from-fish nutrients-from-spoilage
                nutrients-from-yumako-mash overgrowth-jellynut-soil overgrowth-yumako-soil oxide-asteroid-chunk
                oxide-asteroid-crushing oxide-asteroid-reprocessing pentapod-egg promethium-asteroid-chunk
                promethium-science-pack quantum-processor railgun railgun-ammo railgun-turret rocket-fuel-from-jelly
                rocket-turret scrap shattered-planet solar-system-edge solid-fuel-from-ammonia
                space-platform-foundation space-platform-hub space-platform-starter-pack spoilage stack-inserter
                supercapacitor superconductor tesla-ammo tesla-turret teslagun thruster toolbelt-equipment tree-seed
                tungsten-carbide tungsten-ore tungsten-plate turbo-loader turbo-splitter turbo-transport-belt
                turbo-underground-belt vulcanus yumako yumako-mash yumako-processing yumako-seed");
            Add(files, @"space-age\graphics\icons\fluid", @"
                acid-neutralisation ammonia ammoniacal-solution ammoniacal-solution-separation biolubricant electrolyte
                fluorine fluoroketone-cold fluoroketone-cooling fluoroketone-hot fluoroketone=fluoroketone-cold
                fusion-plasma holmium-solution ice-melting lava lithium-brine molten-copper molten-copper-from-lava
                molten-iron molten-iron-from-lava simple-coal-liquefaction steam-condensation thruster-fuel
                thruster-oxidizer");
            return files;
        }
    }
}
