-- Only the local companion talks to this module. Never process remote commands
-- on a multiplayer map, even one currently containing just one player.
local Catalog = require("catalog")
local Camera = require("camera")
local session, last_seq

local function player()
  if game.is_multiplayer() or #game.connected_players ~= 1 then return end
  return game.connected_players[1]
end

local function remote(p)
  return p.controller_type == defines.controllers.remote
end

local function cursor(p)
  if p.is_cursor_empty() then return "empty" end
  if p.is_cursor_blueprint() then return "blueprint" end
  local record = p.cursor_record
  if record and record.type == "deconstruction-planner" then return "deconstruction-planner" end
  local stack = p.cursor_stack
  if stack and stack.valid_for_read then
    if stack.type == "deconstruction-item" then return "deconstruction-planner" end
    return stack.name
  end
  local ghost = p.cursor_ghost
  return ghost and ghost.name.name or "other"
end

local function status(p)
  local pos = p.position
  return {remote=remote(p), tick=game.tick, x=pos.x, y=pos.y, zoom=p.zoom,
          w=p.display_resolution.width, h=p.display_resolution.height, density=p.display_density_scale,
          item=cursor(p), gui=p.opened_gui_type or 0, surface=p.surface.name,
          undo=p.undo_redo_stack.get_undo_item_count(),
          redo=p.undo_redo_stack.get_redo_item_count()}
end

local function bounded(value, min, max)
  return type(value) == "number" and value >= min and value <= max
end

local function dispatch(p, cmd)
  if cmd.op == "catalog" and bounded(cmd.page, 0, 4096) and cmd.page%1 == 0 then
    return Catalog.page(p, cmd.page)
  end
  if cmd.op == "enter" and not remote(p) then
    if p.controller_type == defines.controllers.character or p.controller_type == defines.controllers.god then
      Camera.reset()
      p.set_controller{type=defines.controllers.remote, position=p.position, surface=p.surface}
    end
  elseif remote(p) then
    if cmd.op == "clear" then
      p.clear_cursor()
    elseif cmd.op == "view" and bounded(cmd.gesture, 0, 2147483647)
      and bounded(cmd.ax,0,1) and bounded(cmd.ay,0,1) and bounded(cmd.x,0,1) and bounded(cmd.y,0,1)
      and bounded(cmd.scale,0.05,20) then
      Camera.view(p,cmd)
    elseif cmd.op == "pick" and type(cmd.id) == "string" and #cmd.id <= 255 then
      Catalog.pick(p, cmd.id)
    end
  end
end

script.on_nth_tick(2, function()
  local p = player()
  if p then helpers.recv_udp(p.index) end
end)

script.on_event(defines.events.on_udp_packet_received, function(e)
  local p = player()
  if not p or e.player_index ~= p.index or #e.payload > 1024 or e.payload:sub(1,4) ~= "FP1:" then return end
  local cmd = helpers.json_to_table(e.payload:sub(5))
  if type(cmd) ~= "table" or type(cmd.nonce) ~= "string" or #cmd.nonce > 64
    or not bounded(cmd.seq,0,9007199254740991) then return end
  if session ~= cmd.nonce then
    if cmd.op ~= "ping" then return end
    session, last_seq = cmd.nonce, -1
    Camera.reset()
  end
  if cmd.seq <= last_seq then return end
  last_seq = cmd.seq
  local page = dispatch(p, cmd)
  local s = status(p)
  s.catalog = page
  s.nonce = cmd.nonce
  s.seq = cmd.seq
  helpers.send_udp(e.source_port, "FP1:" .. helpers.table_to_json(s), p.index)
end)

commands.add_command("factory-pad", {"factory-pad.help"}, function(e)
  if not e.player_index then return end
  local p = game.get_player(e.player_index)
  if p then p.print({game.is_multiplayer() and "factory-pad.single-player" or "factory-pad.setup"}) end
end)
