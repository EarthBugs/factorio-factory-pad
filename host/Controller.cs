namespace FactoryPad;

// PC input and touch-map intent are deliberately separate. A later driving
// controller can have its own allowlist and release rules, without treating map
// drags as movement or exposing a keyboard to the current phone mode.
internal sealed class Controller(GameLink game, bool touch)
{
    private readonly NativeInput native = new();
    private volatile bool armed;
    private volatile bool dragging;
    private int dragButton;
    private int dragGui;
    private long armUntil;
    private int lastGesture = -1;
    private int viewId;
    public bool Armed => armed;
    public bool Video { get; set; } = !touch;

    // A regular tap is legal only when neither the toolbar nor the cursor
    // can remove anything. The three signals must agree before any click.
    internal static bool AllowsTouch(string? intent, bool armed, string item) =>
        intent switch
        {
            "left" => !armed && item != "deconstruction-planner",
            "remove" => armed && item == "deconstruction-planner",
            _ => false
        };

    public void Release()
    {
        native.Release();
        dragging = false;
        armed = false;
    }

    public void Observe(GameState? state)
    {
        if (touch && dragging && (state?.Remote != true || state.Gui != dragGui)) Release();
        if (armed && (state?.Remote != true || state.Gui != 0 ||
            (state.Item != "deconstruction-planner" && Environment.TickCount64 > Interlocked.Read(ref armUntil))))
            armed = false;
    }

    internal static bool PanelClick(Input m, GameState state) =>
        state.Remote && state.Gui > 0 && m.Gui == state.Gui && m.Action == "panel" &&
        m.Button is >= 0 and <= 2 && state.Item != "deconstruction-planner";

    internal static bool IsNumber(string? text) =>
        text is { Length: >= 1 and <= 16 } && System.Text.RegularExpressions.Regex.IsMatch(text,
            @"\A-?[0-9]{1,12}(?:\.[0-9]{1,6})?\z", System.Text.RegularExpressions.RegexOptions.CultureInvariant);

    private async Task PanelAction(Input m, IGameWindow win, CancellationToken ct)
    {
        if (dragging || m.Gui is not > 0) return;
        if (m.Action == "scroll" && m.Point) { native.Pointer(win, m, "move"); await Task.Delay(35, ct); }
        var fresh = (await game.Request("ping", null, ct))?.State;
        if (fresh?.Remote != true || fresh.Gui != m.Gui || !win.Active || game.Window != win) return;
        armed = false;
        switch (m.Action)
        {
            case "back": native.Tap(win, 27); break;
            case "clear": await game.Request("clear", null, ct); break;
            case "accept": native.Tap(win, 13); break;
            case "scroll" when m.Point && m.Steps is 1 or -1:
                native.Pointer(win, m, "wheel"); break;
            case "number" when IsNumber(m.Id):
                // Only numeric values reach a focused control in a native panel.
                // Do not use the clipboard or expose arbitrary text commands.
                // Win32 translates a synthetic Ctrl+A into a literal 'a' in
                // some SDL text fields. Clear a bounded numeric field without
                // touching the user's physical modifier state.
                native.Tap(win, 35 | 256);
                for (int i = 0; i < 20; ++i) native.Tap(win, 8);
                await Task.Delay(35, ct);
                foreach (char c in m.Id!)
                {
                    if (game.Window != win || !win.Active || game.State?.Gui != m.Gui) return;
                    native.Tap(win, c == '-' ? 189 : c == '.' ? 190 : c);
                }
                break;
        }
    }

    public async Task<object?> Apply(Input m, CancellationToken ct)
    {
        if (m.Type == "release") { Release(); return null; }
        var win = game.Window;
        var state = game.State;
        if (win == null || state == null || !game.Usable(win, !touch || Video)) { Release(); return null; }
        if (state.Age >= 1100)
        {
            Release();
            // A paused game does not dispatch Lua events. The only permitted
            // recovery is to close that menu on the same, still active window.
            if (!win.Active) return null;
            if (m is { Type: "action", Action: "resume" } or { Type: "key", Code: "Escape", Down: true })
                native.Tap(win, 27);
            else if (m is { Type: "action", Action: "unpause" } or { Type: "key", Code: "Pause", Down: true })
                native.Tap(win, 19);
            return null;
        }

        if (!touch)
        {
            switch (m.Type)
            {
                case "key": native.Keyboard(win, m.Code, m.Down); break;
                case "move": case "wheel": native.Pointer(win, m, m.Type); break;
                case "down":
                case "up":
                    if (m.Button is int b && b is >= 0 and <= 4) native.Pointer(win, m, m.Type, b);
                    break;
                case "action" when m.Action == "escape": native.Tap(win, 27); break;
            }
            return null;
        }

        if (m.Type == "action" && m.Action is "enterMap" or "map")
        {
            if (!state.Remote && state.Gui == 0)
            {
                Release();
                await game.Request("enter", null, ct);
            }
            return null;
        }
        if (m.Type == "action" && m.Action == "escape")
        {
            Release();
            if (Video) native.Tap(win, 27);
            else await game.Request("close", null, ct);
            return null;
        }
        if (!state.Remote) { Release(); return null; }
        if (state.Pocket < 2) return null;
        if ((m.Type is "atlas" or "world" or "pocket") && m.Surface != state.Surface) return null;
        if (m.Type == "pocket" && !Video && state.Gui == 0 &&
            m.Action is "preview" or "region" or "sweep" or "more" or "confirm" or "discard" or
                "plans" or "store" or "network" or "quick" or "statistics" or "research" or "alerts" or "surfaces" or "guide" or "train")
        {
            if (m.Mode == "remove" && (!armed || state.Item != "deconstruction-planner"))
                return new { type = "pocket", request = m.Frame, data = new { error = "changed" } };
            var answer = await game.Request("pocket", m, ct);
            return new { type = "pocket", request = m.Frame, data = answer?.Panel };
        }
        if (m.Type == "atlas" && !Video && m.Page is >= 0 and <= 1700 && m.Gesture >= 0)
        {
            var reply = await game.Request("atlas", m, ct);
            return new { type = "atlas", seq = m.Gesture, data = reply?.Atlas };
        }
        if (m.Type == "station" && m.Gui > 0 && m.Action is "read" or "choices" or "slot" or "flag" or "condition" or "signal" or "recipe" or "logistics" or "device" or "native")
        {
            if (m.Action == "native" && !Video) return null;
            if (armed || state.Gui != 0 || m.Id?.Length > 250 || m.Code?.Length > 32 || m.Mode?.Length > 48) return null;
            var reply = await game.Request("station", m, ct);
            return new { type = "station", request = m.Frame, data = reply?.Station };
        }
        if (!Video && m.Type == "world" && m.WorldPoint && state.Gui == 0)
        {
            if (m.Id != state.Item || !AllowsTouch(m.Mode == "remove" ? "remove" : "left", armed, state.Item))
            {
                if (!armed && state.Item == "deconstruction-planner")
                    await game.Request("clear", null, ct);
                return new { type = "notice", text = state.Item == "deconstruction-planner" ? "要拆除，请先点下方的「拆除」" : "工具已变化，请重试" };
            }
            if (m.Action == "inspect" && state.Item == "empty")
            {
                var reply = await game.Request("station", m, ct);
                return new { type = "station", request = m.Frame, data = reply?.Station };
            }
            if (m.Action is not ("build" or "wire")) return null;
            var result = await game.Request("operate", m, ct);
            return new { type = "world", error = result == null ? "timeout" : result.Problem };
        }
        if (!Video && m.Type is "tap" or "move" or "down" or "up" or "panel") return null;
        if (m.Type == "catalog" && m.Page is >= 0 and <= 4096)
        {
            var response = await game.Request("catalog", m, ct);
            return new { type = "catalog", page = m.Page, data = response?.Catalog };
        }
        if (m.Type == "panel") { await PanelAction(m, win, ct); return null; }
        if (Video && m.Type == "view" && m.View && !dragging && state.Gui == 0)
        {
            // Re-key gestures on the host. Reconnecting tabs may restart their counters.
            if (lastGesture != m.Gesture)
            {
                lastGesture = m.Gesture!.Value;
                viewId = Random.Shared.Next();
            }
            game.MoveView(m with { Gesture = viewId });
            return null;
        }
        if (m.Type == "up")
        {
            if (dragging)
            {
                native.Pointer(win, m, "up", dragButton);
                if (dragGui != 0) native.Release();
                dragging = false;
            }
            return null;
        }
        if (m.Type == "move" && dragging)
        {
            native.Pointer(win, m, "move");
            return null;
        }
        if (m.Type is "down" or "tap" && m.Point && !dragging)
        {
            if (state.Gui != 0 && !PanelClick(m, state)) return null;
            if (state.Gui == 0 && m.Action == "panel") return null;
            // A finger can jump straight to a distant machine. Give the game a
            // tick to update the hovered entity before the click reaches SDL.
            native.Pointer(win, m, "move");
            await Task.Delay(35, ct);
            // Recheck the actual cursor when the board is touched. Selecting
            // the vanilla red planner in the HUD cannot silently arm deletion.
            var check = (await game.Request("ping", null, ct))?.State;
            if (check?.Remote != true || !win.Active || game.Window != win) return null;
            if (check.Gui != 0 || m.Action == "panel")
            {
                if (!PanelClick(m, check)) return null;
                if (m.Shift) native.Keyboard(win, "ShiftLeft", true);
                if (m.Ctrl) native.Keyboard(win, "ControlLeft", true);
                dragButton = m.Button!.Value;
                dragGui = check.Gui;
                native.Pointer(win, m, m.Type, dragButton);
                dragging = m.Type == "down";
                if (!dragging) native.Release();
                return null;
            }
            bool planner = check.Item == "deconstruction-planner";
            if (!AllowsTouch(m.Action, armed, check.Item))
            {
                if (planner && !armed) await game.Request("clear", null, ct);
                return new { type = "notice", text = "要拆除，请先点下方的「拆除」" };
            }
            dragButton = dragGui = 0;
            native.Pointer(win, m, m.Type);
            dragging = m.Type == "down";
            return null;
        }
        if (m.Type != "action" || dragging || state.Gui != 0) return null;
        if (m.Action != "rotate") armed = false;
        if (!Video && m.Action is "copy" or "cut" or "remove" or "upgrade" or "redWire" or "greenWire" or "copperWire" or "rotate" or "paste" or "undo" or "redo")
        {
            var result = await game.Request("operate", m, ct);
            armed = m.Action == "remove" && result?.State.Item == "deconstruction-planner";
            return new { type = "world", error = result == null ? "timeout" : result.Problem };
        }
        switch (m.Action)
        {
            case "clear":
                // With a wire the first Q drops the anchor and the second Q
                // drops the tool. The touch toolbar has a single Clear button.
                var clear = await game.Request("clear", null, ct);
                if (clear?.State.Item is "red-wire" or "green-wire" or "copper-wire")
                    await game.Request("clear", null, ct);
                break;
            case "pick" when m.Id is { Length: > 0 and <= 255 }:
                var r = await game.Request("pick", m, ct);
                if (r?.State.Item != m.Id) return new { type = "notice", text = "未能选中物品，请重试" };
                break;
            case "picker" when Video: native.Tap(win, 'E'); break;
            case "rotate": native.Tap(win, 'R'); break;
            case "redWire": native.Tap(win, 'R', 18); break;
            case "greenWire": native.Tap(win, 'G', 18); break;
            case "copy": native.Tap(win, 'C', 17); break;
            case "cut": native.Tap(win, 'X', 17); break;
            case "paste": native.Tap(win, 'V', 17); break;
            case "undo": native.Tap(win, 'Z', 17); break;
            case "redo": native.Tap(win, 'Y', 17); break;
            case "remove":
                if (state.Item != "deconstruction-planner") native.Tap(win, 'D', 18);
                Interlocked.Exchange(ref armUntil, Environment.TickCount64 + 650);
                armed = true;
                break;
        }
        return null;
    }
}
