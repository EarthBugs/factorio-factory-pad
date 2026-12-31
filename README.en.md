# FactoryPad

[简体中文](README.md) · **English**

Control a single-player Factorio 2.1 game running on Windows from a browser on your LAN. Space Age is optional. Any device can choose **Simple** for an independent map drawn from game data or **Stream** for the game window. Simple is selected by default. Switch modes in Settings.

## Download

The game mod includes the browser interface and map. The Windows helper serves the page on your network and reads artwork from the local Factorio installation. Your phone only needs a browser.

[Windows downloads](https://github.com/EarthBugs/factorio-factory-pad/releases) · [Factorio Mod Portal](https://mods.factorio.com/mod/factory-pad)

### Installed through the in-game mod browser

Load a single-player save and click FactoryPad in the top left to see the required helper version. **Download the Windows helper separately from GitHub**. Open Assets for that release or a newer one and choose `FactoryPad-Windows_<version>.zip`.

### Starting on GitHub

Under Releases → Assets, download `FactoryPad-Windows_<version>.zip`. It contains the mod ZIP and a Windows helper that runs independently of Factorio. The smaller `factory-pad_` ZIP contains only the mod.

## First connection

1. Press Ctrl+J in your browser. Click the folder icon to open the download folder. Right-click the Windows ZIP → Extract All → Extract. Keep the files together and double-click **`Setup-FactoryPad.cmd`** (Setup-FactoryPad if extensions are hidden).
2. Press A to install. Menu keys act immediately. Press Enter only after typing a path or network list.
3. Press A if the mod is installed. Otherwise press B, paste the path to factorio.exe and press Enter. Check the location found in the game log and confirm with Y. If the log is missing, run this copy to the main menu, quit and try again.
4. Press A for a single session or B to install the sign-in helper. Press the number for the Ethernet or Wi-Fi network shared with your phone. The recommendation uses internet ping replies. Local only limits access to the gaming PC.

### Temporary sharing

Run Setup each time. Save and exit Factorio if prompted. Setup launches the game with the required option and starts sharing. Load a single-player save. Click FactoryPad to scan the QR code or open the URL displayed in Setup. Enter the pairing code if prompted. Leave the window open. Click Stop sharing, exit the game or press Q in Setup to end the session.

### Share from the game

Check the network and install location (`%LOCALAPPDATA%\FactoryPad`). Press Y to install or N to choose another network. The helper starts immediately and waits in the background at each sign-in without opening a terminal. Start web sharing separately in Factorio.

- **Steam** Press A. In Library → right-click Factorio → Properties → General → Launch Options, append the following option after a space. Add it only once.

  ```text
  --enable-lua-udp 34871
  ```

- **Direct launch** Press B and then Y to create a game shortcut next to factorio.exe. Use that shortcut to start Factorio.

Save and quit if the game is running. Restart as configured above. Check FactoryPad is enabled in Mods → Manage. Load your save, click FactoryPad at the top left or enter `/factory-pad`. Click Start sharing if stopped. When sharing is active, scan the QR or open the URL and enter the eight-digit code if prompted. Stop sharing disconnects. × closes the panel.

## Update or uninstall

Normally, update the mod in Factorio, restart when prompted, load your save and click FactoryPad to share again. Refresh your browser. If you see the QR code, keep your current helper.

If a terminal appears at sign-in or FactoryPad requests a helper update, download the latest Windows ZIP. Updating the mod alone leaves the login shortcut unchanged. Extract it and run the new Setup-FactoryPad.cmd. Press A to update or repair, then A for the installed mod. For the sign-in helper press B, keep the old network with A and confirm with Y. The helper restarts and disconnects active sessions. Share again and refresh your browser. For temporary use, run the new wizard.

To uninstall the sign-in helper, run Setup again, press B, review the files and press Y to remove them or N to cancel. Setup stops sharing and removes the sign-in executable, installed script, WebP codec and startup shortcut. To stop using FactoryPad completely, disable the mod and remove its Steam option or optional game shortcut.

In the temporary window, P toggles pairing, R disconnects and generates a new code, N edits subnet exemptions and B toggles background operation. If scripts are restricted, a compatible `FactoryPad.exe` can share manually. To reduce map traffic, keep `FactoryPad-webp.dll` from the Windows ZIP beside the executable. Without it the host uses PNG. Run one host at a time.

Keep Windows signed in, the PC awake and the simulation running. Simple mode stays available by default when the PC locks or Remote Desktop disconnects. The same pairing and network rules apply. Press `B` in the script or change the desktop checkbox to disable this. Video and native input require an unlocked desktop.

Select a locomotive or open Trains in the expanded tool drawer (O). On desktop, Ctrl-click a rail to dispatch or Shift-click a stop to append it. Preview rolling stock, station bays, signal slots and building ranges. When building or pasting, solid orange lines show saved copper wires. Pale yellow dashes estimate possible outside connections to visible poles. Red crosses mark isolated or out-of-reach poles. Factorio decides final connections.

### Controls

- **Save game** in Simple mode settings requests a separate copy called `_autosave-FactoryPad`. Find it under Load game. All maps share this slot. Save manually on the PC to keep a permanent copy.
- **Logistics links** appear as dashed yellow lines when placing roboports or charging stations, including inside copied layouts and blueprints. Move the preview to check reach. Ghosts need construction and power before they operate.

Simple mode loads small images first, then adds detail and smoother motion as you zoom in. The host reads artwork from Factorio, its expansions and installed mods. Rails and belts load in their actual directions from the first view. Trains retain their game artwork on the chart. Other buildings may briefly face their default direction. Unsupported graphics use a still image, an icon or a simplified drawing. ALT arrows follow the actual ports. Working machines with animation stay animated until the map switches to chart colors. On slower devices you may see a new pose only every second or two. In areas with live vision, circles with unit icons follow moving enemies. Nests appear as still images up close.

A yellow plug means disconnected, a red lightning bolt means no power on a connected machine, and a yellow bolt means low power. A pump, drop or bullets warn about missing fuel, fluid or ammunition. A snowflake means frozen. A yellow circuit symbol means a control condition stopped the machine. Turn on ALT to see warnings beside recipe icons. Select the machine for its status.

Open **Display and controls → Map detail threshold**. At the default 80%, the map can request more detail as soon as a texture pixel spans 0.8 screen pixels. Move the slider left for earlier detail or right to reduce load. Upgrades require a sustained 60 FPS. After the first view loads, a tip appears at most once per visit if rendering drops below 30 FPS. The setting stays in this browser.

Yellow logistics slots mean a delivery or pickup is pending. Red indicates a supply, robot or coverage problem. Satisfied requests return to their normal color. In production machines, red marks ingredients short of one craft, a faded icon shows what belongs in an empty slot and yellow marks a full output.

Open **Blueprints → Library** or press **B** on the map. Switch between My blueprints and Game blueprints, search the current folder by name, and open nested books. Tap a blueprint or **Use page** to preview a copy. Press **Esc** to go up one level or **B** to close. Manage originals and use saved planners with custom filters in Factorio itself.

1. Pan with one finger and pinch to zoom. Pull up the tool drawer to use or edit Factorio’s top quickbar row. Hold and drag to select tiles, then tap to add or hold to subtract. Open **Blueprints** to choose Copy, Cut, Upgrade or Remove. With a tool selected, hold and drag a box and adjust its eight handles. Review counts and upgrade targets. Use Copy to save into the backpack or nested books. Choose Backpack to use an existing plan. Hold a blueprint preview to move it. You must confirm to commit. If blocked, move the preview or use the orange Shift button to mark trees, rocks and removable cliffs for clearance and skip occupied positions. The result lists new ghosts, existing matches and skipped objects.
2. Use the planet button to switch to an available planet or platform, ALT to show contents, yellow item outputs and cyan fluid directions on machines, ghosts and placement previews and the triangle to locate active alerts. Toggle flying robots in Settings. Select an electric pole for grid satisfaction, production and storage. The installed game provides supported inventory icons on demand. Close up, items move along both visible belt lanes even with ALT off. Zoom out to the chart to stop loading belt contents.
3. Tap a machine or ghost to edit recipes and robot orders. Tap another machine to switch in place. Tap a slot for stock and supply. Each module slot takes one module. Pick items by in-game group and enter exact quantities or request ranges in the fixed footer. Circuit and logistic connections have independent conditions. Use the ⓘ buttons for signals at each wire connector. Standard arms rotate as a pair. Bob’s Adjustable Inserters supports researched pickup and drop positions and offsets. Confirming a pickup from a hand or belt puts those items on the ground and marks them for construction robots. Expand the tool drawer for statistics and research.
4. Pan and zoom beside an open drawer without losing edits. In landscape, a fully expanded drawer leaves the left toolbar visible. Pull down at the top of the list in portrait, or swipe right from the first column in landscape to dismiss it.
5. In Simple mode, use WASD or left-drag to pan, wheel to zoom, and Esc to go back. Right-click to start a selection, then left-click to add or right-click to subtract. Right-drag to draw a box with a tool or move a blueprint. Device sections stack vertically on desktop. Stream uses the original controls and shows only the game window. Video quality adjusts to your connection.

HTTP and WebSocket traffic is unencrypted. Use a trusted LAN, never forward the ports and keep the code and QR private. Pairing is on by default. With it off, any allowed LAN device can control the game. Both hosts save settings in `%APPDATA%\Factorio\mods\factory-pad.preferences.json`. Change the pairing switch to disconnect the client. Click FactoryPad at the top left of a single-player game and start sharing. Change pairing or edit **LAN subnet exemptions** below the QR code and click Apply. The temporary console also accepts `N` to save a subnet list. Enter CIDRs separated by commas or leave blank to clear. Pairing still follows its own setting. One client at a time. Touch controls do not include walking or driving yet.

When another private subnet reaches the listener, the first connection is blocked. Verify the IP below the QR code. **Allow and save IP** remembers only that address (/32). Remove it from the list and click Apply to revoke. In the temporary console press A to allow only for this session or D to deny. Ask the device to refresh after approval. Requests expire after two minutes. Denying suppresses repeat prompts for one minute.

[MITNC-1.1 license](LICENSE) · [Development and tests](https://github.com/EarthBugs/factorio-factory-pad/blob/main/TESTING.md)
