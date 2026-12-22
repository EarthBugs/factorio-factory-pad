namespace FactoryPad;

internal sealed record Input(
    string? Type, string? Action, string? Code, string? Id, string? Mode, string? Secret,
    double? X, double? Y, double? Ax, double? Ay, double? Scale, int? Gesture, int? Page,
    int? Button, int? Steps, bool Down, int? Frame, int? Gui, bool Ctrl, bool Shift, string? Surface = null,
    string[]? Ids = null)
{
    public bool WorldPoint => X is >= -999999 and <= 999999 && Y is >= -999999 and <= 999999;
    public bool Point => X is >= 0 and <= 1 && Y is >= 0 and <= 1;
    public bool View => Point && Ax is >= 0 and <= 1 && Ay is >= 0 and <= 1 &&
                        Scale is >= .05 and <= 20 && Gesture >= 0;
}

internal sealed partial class NativeInput
{
    public void Pointer(IGameWindow game, Input m, string type, int b = 0)
        => Pointer(game, m.X ?? -1, m.Y ?? -1, m.Steps ?? 0, type, b);
}
