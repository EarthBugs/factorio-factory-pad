-- The request lives only for this running single-player session. A saved
-- panel, including a previous pairing code, must not re-open on load.
local Share={}
local encode=require("address_qr")
local desired,started,last,info=false,false,nil,nil
local initialized,expiry=false,6000
local button="factory_pad_share"
local panel="factory_pad_panel"
local function tr(key,...) return {"factory-pad."..key,...} end
local function close(p)
  local f=p.gui.screen[panel]
  if f then f.destroy() end
end

local function icon(p)
  local b=p.gui.top[button]
  if game.is_multiplayer() or not p.mod_settings["factory-pad-show-button"].value then
    if b then b.destroy() end
    return
  end
  if not b then b=p.gui.top.add{type="button",name=button,caption=tr("title")} end
  b.style=started and "confirm_button" or "button"
  b.tooltip=tr(started and "online" or "start")
end

-- Merge runs so the GUI needs far fewer children than one sprite per cell.
local function qr(parent,url)
  local matrix=encode(url)
  if not matrix then return end
  local n=33
  local box=parent.add{type="flow",direction="vertical"}
  box.style.vertical_spacing=0
  local size=math.floor(260/n)
  for y=0,n-1 do
    local row=box.add{type="flow",direction="horizontal"}
    row.style.horizontal_spacing=0
    local function run(bit,length)
      local part=row.add{type="sprite",sprite="factory-pad-cell-"..bit}
      part.style.stretch_image_to_widget_size=true
      part.style.width=size*length
      part.style.height=size
    end
    local previous,start=0,0
    for x=0,n-1 do
      local bit=matrix[y-4] and matrix[y-4][x-4] or 0
      if bit~=previous then run(previous,x-start);previous,start=bit,x end
    end
    run(previous,n-start)
  end
end

local function render(p)
  icon(p)
  local f=p.gui.screen[panel]
  if not f then return end
  local body=f.body
  local status=body.status
  if not status then
    status=body.add{type="label",name="status",caption=""}
    body.add{type="flow",name="details",direction="vertical"}
    body.add{type="button",name="factory_pad_toggle",caption=""}
  end
  local key=not info and "missing" or info.failed and "failed" or
    (started and (info.peer~="" and "connected" or "online") or "idle")
  status.caption=key=="connected" and tr(key,info.peer) or tr(key)
  status.style.font_color=started and {0.55,1,0.5} or {1,0.78,0.4}
  local details=body.details
  local id=started and (info.url..info.code) or key
  if details.tags.id~=id then
    details.clear()
    details.tags={id=id}
    if started then
      qr(details,info.url)
      details.add{type="label",caption=info.url,style="heading_2_label"}
      details.add{type="label",caption=info.code=="" and tr("free") or tr("code",info.code)}
    else
      local msg=details.add{type="label",caption=tr("instructions")}
      msg.style.single_line=false
      msg.style.width=350
    end
  end
  local action=body.factory_pad_toggle
  action.caption=tr(desired and "stop" or "start")
  action.style=desired and "red_button" or "confirm_button"
  action.style.horizontally_stretchable=true
  if f.auto_center then f.force_auto_center() end
end

function Share.show(p)
  if not p.gui.screen[panel] then
    local f=p.gui.screen.add{type="frame",name=panel,direction="vertical"}
    local bar=f.add{type="flow",direction="horizontal"}
    bar.drag_target=f
    bar.add{type="label",caption=tr("title"),style="frame_title",ignored_by_interaction=true}
    local line=bar.add{type="empty-widget",style="draggable_space_header",ignored_by_interaction=true}
    line.style.horizontally_stretchable=true
    line.style.height=24
    bar.add{type="sprite-button",sprite="utility/close",style="frame_action_button",name="factory_pad_close"}
    local body=f.add{type="flow",name="body",direction="vertical"}
    body.style.horizontal_align="center"
    body.style.minimal_width=270
    if not started and info then desired=true end
    f.auto_center=true
  end
  render(p)
end
function Share.click(p,name)
  if name=="factory_pad_close" then close(p);return end
  if name==button and not p.gui.screen[panel] then Share.show(p);return end
  if (name==button or name=="factory_pad_toggle") and p.gui.screen[panel] then
    desired=not desired
    render(p)
  end
end
function Share.tick(p)
  if not initialized then
    initialized=true
    close(p)
    icon(p)
  elseif info and game.tick-last>expiry then
    started,info,desired=false,nil,false
    render(p)
  elseif not p.gui.top[button] and p.mod_settings["factory-pad-show-button"].value then icon(p) end
end
function Share.setting(p)
  icon(p)
  if not p.gui.top[button] then close(p) end
end
function Share.receive(p,e)
  local nonce,msg=e.payload:match("^FPUI:(%x+):(.+)$")
  if not nonce or #nonce~=32 then return end
  local data=helpers.json_to_table(msg)
  if type(data)~="table" or type(data.url)~="string" or type(data.code)~="string" or type(data.peer)~="string" then return end
  if data.url~="" and not data.url:match("^http://%d+%.%d+%.%d+%.%d+:%d+/$") then return end
  if not data.peer:match("^[%d%.]*$") or not data.code:match("^%d*$") then return end
  if data.failed and desired then desired=false
  elseif not desired and info and info.failed and data.url=="" then data.failed=true end
  local changed=not info or info.url~=data.url or info.peer~=data.peer or info.code~=data.code or info.failed~=data.failed
  -- Heartbeats are real-time. Accelerated simulations run many more ticks
  -- between them. At normal speed allow at least five seconds of silence.
  if last then expiry=math.min(12000,math.max(300,(game.tick-last)*5)) end
  started,info,last=data.url~="",data,game.tick
  helpers.send_udp(e.source_port,"FPUI:"..nonce..":"..(desired and "1" or "0"),p.index)
  if changed then render(p) end
end
return Share
