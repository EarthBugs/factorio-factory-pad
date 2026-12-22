using System;
using System.Collections.Generic;
using System.Drawing;
using System.Linq;

#nullable disable
namespace FactoryPad
{
    // Only posts input to the verified SDL client window. No SendInput, global
    // keyboard hook or arbitrary window/message parameters are exposed.
    internal sealed partial class NativeInput
    {
        private readonly HashSet<int> keys = new HashSet<int>();
        private readonly object gate = new object();
        private IGameWindow target;
        private int buttons;
        private Point last;
        private static readonly int[] Flags = { 1, 16, 2, 32, 64 };
        private static readonly uint[] DownMessages = { 0x201, 0x207, 0x204, 0x20b, 0x20b };

        private static readonly Dictionary<string, int> Names = new Dictionary<string, int>(StringComparer.Ordinal)
        {
            { "Escape", 27 },
            { "Enter", 13 },
            { "NumpadEnter", 13 | 256 },
            { "Tab", 9 },
            { "Space", 32 },
            { "ArrowLeft", 37 | 256 },
            { "ArrowUp", 38 | 256 },
            { "ArrowRight", 39 | 256 },
            { "ArrowDown", 40 | 256 },
            { "Backspace", 8 },
            { "Delete", 46 | 256 },
            { "Insert", 45 | 256 },
            { "Home", 36 | 256 },
            { "End", 35 | 256 },
            { "PageUp", 33 | 256 },
            { "PageDown", 34 | 256 },
            { "Pause", 19 },
            { "CapsLock", 20 },
            { "ShiftLeft", 16 },
            { "ShiftRight", 161 },
            { "ControlLeft", 17 },
            { "ControlRight", 17 | 256 },
            { "AltLeft", 18 },
            { "AltRight", 18 | 256 },
            { "Minus", 189 },
            { "Equal", 187 },
            { "Backquote", 192 },
            { "BracketLeft", 219 },
            { "BracketRight", 221 },
            { "Semicolon", 186 },
            { "Quote", 222 },
            { "Comma", 188 },
            { "Period", 190 },
            { "Slash", 191 },
            { "Backslash", 220 },
            { "IntlBackslash", 226 },
            { "NumpadAdd", 107 },
            { "NumpadSubtract", 109 },
            { "NumpadMultiply", 106 },
            { "NumpadDivide", 111 | 256 },
            { "NumpadDecimal", 110 }
        };

        internal static int VirtualKey(string name)
        {
            if (String.IsNullOrEmpty(name)) return 0;
            if (name.Length == 4 && name.StartsWith("Key", StringComparison.Ordinal) && name[3] >= 'A' && name[3] <= 'Z') return name[3];
            if (name.Length == 6 && name.StartsWith("Digit", StringComparison.Ordinal) && name[5] >= '0' && name[5] <= '9') return name[5];
            if (name.Length == 7 && name.StartsWith("Numpad", StringComparison.Ordinal) && name[6] >= '0' && name[6] <= '9') return 96 + name[6] - '0';
            int f;
            if ((name.Length == 2 || name.Length == 3) && name[0] == 'F' && int.TryParse(name.Substring(1), out f) && f >= 1 && f <= 12) return 111 + f;
            return Names.TryGetValue(name, out f) ? f : 0;
        }

        private static IntPtr Pack(int x, int y) { return new IntPtr((x & 0xffff) | (y << 16)); }
        private bool Attach(IGameWindow game)
        {
            if (!Equals(target, game)) { Release(); target = game; }
            return game.Active;
        }

        private void Key(int key, bool down)
        {
            if (key == 0 || target == null || (down ? keys.Contains(key) : !keys.Contains(key))) return;
            uint vk = (uint)(key & 255);
            uint scan = GameWindow.MapVirtualKeyW(vk, 0);
            uint bits = 1 | (scan << 16) | (uint)((key & 256) << 16) | (down ? 0u : 0xc0000000u);
            if (vk == 161) vk = 16;
            if (target.Post(down ? 0x100u : 0x101u, new UIntPtr(vk), new IntPtr((long)bits), !down) && down) keys.Add(key);
            if (!down) keys.Remove(key);
        }

        public void Keyboard(IGameWindow game, string name, bool down)
        {
            lock (gate)
            {
                if (!Attach(game)) return;
                int key = VirtualKey(name);
                if (down && ((key == 115 || key == 9) && (keys.Contains(18) || keys.Contains(274)))) return;
                Key(key, down);
            }
        }

        public void Tap(IGameWindow game, int key, int modifier = 0)
        {
            lock (gate)
            {
                if (!Attach(game)) return;
                bool modHeld = keys.Contains(modifier);
                if (modifier != 0 && !modHeld) Key(modifier, true);
                Key(key, true);
                Key(key, false);
                if (!modHeld) Key(modifier, false);
            }
        }

        private int Modifiers { get { return (keys.Contains(17) || keys.Contains(273) ? 8 : 0) |
                                 (keys.Contains(16) || keys.Contains(161) ? 4 : 0); } }
        private void Button(int b, bool down)
        {
            if (target == null || b < 0 || b > 4 || ((buttons & Flags[b]) != 0) == down) return;
            int mask = down ? buttons | Flags[b] : buttons & ~Flags[b];
            int extra = b > 2 ? (b - 2) << 16 : 0;
            if (target.Post(DownMessages[b] + (down ? 0u : 1u), new UIntPtr((uint)(mask | Modifiers | extra)), Pack(last.X, last.Y), !down) || !down)
                buttons = mask;
        }

        public void Pointer(IGameWindow game, double x, double y, int steps, string type, int b = 0)
        {
            lock (gate)
            {
                Point p, screen;
                if (!Attach(game) || !(x>=0 && x<=1 && y>=0 && y<=1) || !game.ToClient(x, y, out p, out screen))
                {
                    if (type == "up") Button(b, false);
                    return;
                }
                last = p;
                game.Post(0x200, new UIntPtr((uint)(buttons | Modifiers)), Pack(p.X, p.Y));
                if (type == "down" || type == "tap") Button(b, true);
                if (type == "up" || type == "tap") Button(b, false);
                if (type == "wheel" && steps >= -6 && steps <= 6)
                    for (int i = 0; i < Math.Abs(steps); i++)
                        game.Post(0x20a, new UIntPtr(unchecked((uint)((Math.Sign(steps) * 120 << 16) | buttons | Modifiers))), Pack(screen.X, screen.Y));
            }
        }

        public void Release()
        {
            lock (gate)
            {
                for (int i = 0; i < Flags.Length; i++) Button(i, false);
                foreach (int k in keys.ToArray()) Key(k, false);
                target = null;
                buttons = 0;
                keys.Clear();
            }
        }
    }
}
