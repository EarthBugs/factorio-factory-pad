-- The phone has its own camera and sends absolute surface positions.
-- Use the engine's build, wire, clipboard and deconstruction interfaces.
local Camera=require("camera")
local Ops={}
local direction=0
function Ops.reset()
  direction=0
end
function Ops.direction() return direction end

local function inside(p,v)
  return p.force.is_chunk_charted(p.surface,{math.floor(v.x/32),math.floor(v.y/32)})
end
local function place(p,pos)
  p.build_from_cursor{position=pos,direction=direction,skip_fog_of_war=false}
end
-- Cursor-only tools already provided by the game. The red planner must
-- disappear on clear, even if the character has a free inventory slot.
local handheld={copy="copy-paste-tool",cut="cut-paste-tool",remove="deconstruction-planner",upgrade="upgrade-planner",
                redWire="red-wire",greenWire="green-wire",copperWire="copper-wire"}
local function tool(p,id)
  p.clear_cursor()
  if not p.is_cursor_empty() then p.clear_cursor() end
  if not p.is_cursor_empty() or not p.cursor_stack then return "changed" end
  if not p.cursor_stack.set_stack{name=id,count=1} then return "invalid" end
  if id=="deconstruction-planner" or id=="upgrade-planner" then p.cursor_stack_temporary=true end
  Ops.reset()
end
function Ops.execute(p,cmd,held)
  if p.opened~=nil then return "changed" end
  if handheld[cmd.action] then return tool(p,handheld[cmd.action]) end
  if cmd.action=="undo" then
    if not p.undo_redo_stack.undo() then return "no-undo" end
    return
  end
  if cmd.action=="redo" then
    if not p.undo_redo_stack.redo() then return "no-redo" end
    return
  end
  if cmd.action=="rotate" then
    local pr=p.cursor_ghost and p.cursor_ghost.name
    local step=pr and pr.type=="rail-planner" and 2 or 4
    local kind=pr and pr.place_result and pr.place_result.type
    if kind=="locomotive" or (kind and kind:find("%-wagon$")) then step=8 end
    direction=(direction+step)%16
    return
  end
  if cmd.action=="paste" then
    p.clear_cursor()
    p.activate_paste()
    Ops.reset()
    if not p.is_cursor_blueprint() then return "paste" end
    return
  end
  local pos=Camera.input(p,cmd)
  if not pos or not inside(p,pos) then return "fog" end
  if cmd.id~=held then return "changed" end
  if cmd.action=="wire" and (held=="red-wire" or held=="green-wire" or held=="copper-wire") then
    p.update_selected_entity(pos)
    if not p.drag_wire{position=pos} then return "wire-end" end
    return
  end
  if cmd.action=="build" and p.cursor_ghost and not p.is_cursor_blueprint() then
    place(p,pos)
    return
  end
  return "invalid"
end
return Ops
