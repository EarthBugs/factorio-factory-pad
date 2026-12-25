-- Only the local companion talks to this module. Never process remote commands
-- on a multiplayer map, even one currently containing just one player.
local Catalog = require("catalog")
local Camera = require("camera")
local Station = require("station")
local Atlas = require("atlas")
local Frames = require("frames")
local Ops = require("operations")
local Draft = require("draft")
local Networks = require("networks")
local Overview = require("overview")
local Plans = require("plans")
local World = require("world")
local Share = require("sharing")
local Browser = require("browser")
local Guides = require("guides")
local Trains = require("trains")
local session, last_seq
-- Deliberately not in storage. Loading a map must not import the author's
-- network preference, and the local settings channel must not steal FP1.
local local_settings={code={},ranges={}}

local function player()
  if game.is_multiplayer() or #game.connected_players ~= 1 then return end
  return game.connected_players[1]
end

function Share.change(name,value)
  local state=local_settings[name]
  if state.mirrored~=nil then state.pending=value end
end

local function sync_setting(p,name,value,force)
  local state=local_settings[name]
  if force or value==state.pending then state.pending=nil end
  if state.pending~=nil then return state.pending end
  state.mirrored=value
  Share.preference(p,name,value,force)
  return value
end

local function pairing(p,e)
  local token,bit,mode=e.payload:match("^FPSET:(%x+):([01])([!?])$")
  if not token or #token~=32 then return end
  local required=sync_setting(p,"code",bit=="1",mode=="!")
  helpers.send_udp(e.source_port,"FPSET:"..token..":"..(required and "1" or "0"),p.index)
end

local function sync_subnets(p,e)
  local token,mode,value=e.payload:match("^FPNET:(%x+):([!?~])([0-9%.,/ ]*)$")
  if not token or #token~=32 or #value>640 then return end
  if mode=="~" then p.print({"factory-pad.invalid-subnet"}) end
  local current=sync_setting(p,"ranges",value,mode~="?")
  if #current>640 or current:find("[^0-9%.,/;%s]") then current="invalid" end
  helpers.send_udp(e.source_port,"FPNET:"..token..":"..current,p.index)
end

local function remote(p)
  return p.controller_type == defines.controllers.remote
end

local function cursor(p)
  if p.is_cursor_empty() then return "empty" end
  if p.is_cursor_blueprint() then return "blueprint" end
  local record = p.cursor_record
  if record and record.type == "deconstruction-planner" then return "deconstruction-planner" end
  if record and record.type == "upgrade-planner" then return "upgrade-planner" end
  local stack = p.cursor_stack
  if stack and stack.valid_for_read then
    if stack.type == "deconstruction-item" then return "deconstruction-planner" end
    if stack.type == "upgrade-item" then return "upgrade-planner" end
    return stack.name
  end
  local ghost = p.cursor_ghost
  return ghost and ghost.name.name or "other"
end

local function status(p)
  local pos = p.position
  return {remote=remote(p), pocket=3, tick=game.tick, x=pos.x, y=pos.y, zoom=p.zoom,
          w=p.display_resolution.width, h=p.display_resolution.height, density=p.display_density_scale,
          item=cursor(p), dir=Ops.direction(), gui=p.opened_gui_type or 0, surface=p.surface.name,
          undo=p.undo_redo_stack.get_undo_item_count(),
          redo=p.undo_redo_stack.get_redo_item_count()}
end

local function bounded(value, min, max)
  return type(value) == "number" and value >= min and value <= max
end

local function dispatch(p, cmd)
  if cmd.world and cmd.surface~=p.surface.name then return nil,nil,nil,"changed" end
  if cmd.op == "catalog" and bounded(cmd.page, 0, 4096) and cmd.page%1 == 0 then
    return Catalog.page(p, cmd.page, cmd.mode=="packed")
  end
  if cmd.op == "enter" and not remote(p) and (p.opened_gui_type or 0)==0 then
    if p.controller_type == defines.controllers.character or p.controller_type == defines.controllers.god then
      Camera.reset()
      p.set_controller{type=defines.controllers.remote, position=p.position, surface=p.surface}
    end
  elseif remote(p) then
    if cmd.op=="pocket" then
      local fn=cmd.action=="guide" and Guides.request or
        cmd.action=="train" and Trains.request or
        cmd.action=="network" and (cmd.mode=="slot" and Station.stock or
        cmd.mode=="attached" and Station.channel or Networks.read) or
        (cmd.action=="alerts" or cmd.action=="surfaces") and World.read or
        cmd.action=="quick" and Catalog.quick or cmd.action=="plans" and Plans.request or
        (cmd.action=="research" or cmd.action=="statistics") and Overview.read or Draft.request
      local ok,data=pcall(fn,p,cmd,cursor(p),Ops.direction())
      if not ok then
        log("FactoryPad pocket: "..tostring(data))
        data={error="unsupported"}
      elseif cmd.action=="surfaces" and cmd.mode=="switch" and not data.error then
        Trains.reset()
        Camera.reset()
        Station.reset()
        Atlas.reset()
        Ops.reset()
        Draft.reset()
        Networks.reset()
        Plans.reset()
        Overview.reset()
      elseif (cmd.action=="quick" or cmd.action=="plans") and cmd.mode=="use" and not data.error then
        Ops.reset()
        Draft.reset()
      end
      return nil,nil,nil,nil,data
    end
    if cmd.op=="leave" then
      Trains.reset()
      Draft.reset()
      Plans.reset()
      Networks.reset()
      p.exit_remote_view()
      return
    end
    if cmd.op=="close" then p.opened=nil; return end
    if cmd.op=="atlas" then
      local ok,data=pcall(Atlas.page,p,cmd)
      if not ok then
        log("FactoryPad atlas: "..tostring(data))
        return nil,nil,{error="unsupported"}
      end
      return nil,nil,data
    elseif cmd.op=="operate" then
      local ok,err=pcall(Ops.execute,p,cmd,cursor(p))
      if not ok then log("FactoryPad operation: "..tostring(err));err="unsupported" end
      return nil,nil,nil,err
    elseif cmd.op == "station" then
      local ok,data=pcall(Station.handle,p,cmd)
      if not ok then
        log("FactoryPad station: "..tostring(data))
        return nil,{error="unsupported"}
      end
      return nil,data
    elseif cmd.op=="hover" and not p.opened then
      local pos=Camera.point(p,cmd.x,cmd.y)
      if pos then p.update_selected_entity(pos) end
    elseif cmd.op == "clear" then
      Draft.reset()
      Station.reset()
      Ops.reset()
      p.clear_cursor()
    elseif cmd.op == "view" and bounded(cmd.gesture, 0, 2147483647)
      and bounded(cmd.ax,0,1) and bounded(cmd.ay,0,1) and bounded(cmd.x,0,1) and bounded(cmd.y,0,1)
      and bounded(cmd.scale,0.05,20) then
      Camera.view(p,cmd)
    elseif cmd.op == "pick" and type(cmd.id) == "string" and #cmd.id <= 255 then
      Draft.reset()
      Ops.reset()
      Catalog.pick(p, cmd.id)
    end
  end
end

script.on_event(defines.events.on_gui_checked_state_changed,function(e)
  local p=player()
  local el=e.element
  if p and p.index==e.player_index and el.valid and el.get_mod()==script.mod_name and el.name=="factory_pad_code" then
    Share.change("code",el.state)
  end
end)
script.on_event(defines.events.on_gui_click,function(e)
  local p=player()
  if p and p.index==e.player_index and e.element.valid and e.element.get_mod()==script.mod_name then
    Share.click(p,e.element.name)
  end
end)
script.on_nth_tick(2, function()
  local p = player()
  if p then
    if game.tick%30==0 or game.tick<30 then Share.tick(p) end
    helpers.recv_udp(p.index)
  end
end)

script.on_event(defines.events.on_udp_packet_received, function(e)
  local p = player()
  if not p or e.player_index ~= p.index or #e.payload > 1024 then return end
  if e.payload:sub(1,6)=="FPART:" then Frames.reply(p,e);return end
  if e.payload:sub(1,5)=="FPUI:" then Share.receive(p,e);return end
  if e.payload:sub(1,6)=="FPWEB:" then Share.inspect(p,Browser.reply(p,e));return end
  if e.payload:sub(1,6)=="FPSET:" then pairing(p,e);return end
  if e.payload:sub(1,6)=="FPNET:" then sync_subnets(p,e);return end
  if e.payload:sub(1,4)~="FP1:" then return end
  local cmd = helpers.json_to_table(e.payload:sub(5))
  if type(cmd) ~= "table" or type(cmd.nonce) ~= "string" or #cmd.nonce > 64
    or not bounded(cmd.seq,0,9007199254740991) then return end
  if session ~= cmd.nonce then
    if cmd.op ~= "ping" then return end
    session, last_seq = cmd.nonce, -1
    Trains.reset()
    Camera.reset()
    Station.reset()
    Atlas.reset()
    Ops.reset()
    Draft.reset()
    Networks.reset()
    Plans.reset()
    Overview.reset()
  end
  if cmd.seq <= last_seq then return end
  last_seq = cmd.seq
  local page,station,atlas,problem,panel = dispatch(p, cmd)
  local s = status(p)
  s.catalog = page
  s.station = station
  s.atlas=atlas
  s.problem=problem
  s.panel=panel
  s.nonce = cmd.nonce
  s.seq = cmd.seq
  helpers.send_udp(e.source_port, "FP1:" .. helpers.table_to_json(s), p.index)
end)

commands.add_command("factory-pad", {"factory-pad.help"}, function(e)
  if not e.player_index then return end
  local p = game.get_player(e.player_index)
  if p and player()==p then Share.show(p)
  elseif p then p.print({"factory-pad.single-player"}) end
end)
