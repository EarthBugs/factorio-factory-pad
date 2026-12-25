-- The request lives only for this running single-player session. A saved
-- panel, including a previous pairing code, must not re-open on load.
local Share={}
local encode=require("address_qr")
local Browser=require("browser")
local desired,started,last,info=false,false,nil,nil
local initialized,expiry=false,6000
local preferences={}
local decision
local button="factory_pad_share"
local panel="factory_pad_panel"
local function tr(key,...) return {"factory-pad."..key,...} end
local function close(p)
  local f=p.gui.screen[panel]
  if f then f.destroy() end
end

local function icon(p)
  local b=p.gui.top[button]
  if game.is_multiplayer() then
    if b then b.destroy() end
    return
  end
  if not b then b=p.gui.top.add{type="button",name=button,caption=tr("title")} end
  b.caption=tr(info and info.ip and info.ip~="" and "alert" or "title")
  b.style=started and "confirm_button" or "button"
  b.tooltip=tr(started and "online" or info and "start" or "setup")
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

-- Only show public information here. These fields are selectable even when
-- the helper is absent and there is no connection to the Windows host.
local function guide(p,parent)
  local version=script.active_mods[script.mod_name]
  local width=math.max(285,math.min(490,math.floor(p.display_resolution.width/p.display_scale)-116))
  local scroll=parent.add{type="scroll-pane",name="guide",direction="vertical",
    horizontal_scroll_policy="never",vertical_scroll_policy="auto"}
  scroll.style.maximal_height=math.max(145,math.min(470,math.floor(p.display_resolution.height/p.display_scale)-210))
  scroll.style.width=width+34
  local function label(key,...)
    local m=scroll.add{type="label",caption=tr(key,...)}
    m.style.single_line=false
    m.style.width=width
    m.style.bottom_margin=4
  end
  local function field(name,value)
    local box=scroll.add{type="textfield",name=name,text=value,tooltip=tr("copy-hint")}
    box.read_only=true
    box.style.width=width
  end
  local file="FactoryPad-Windows_"..Browser.minimum..".zip"
  if info and info.mismatch then
    label("update-guide",version,info.version,Browser.minimum)
  else
    label("instructions",version,file)
  end
  field("factory_pad_download","https://github.com/EarthBugs/factorio-factory-pad/releases")
  if info and info.mismatch then
    label("update-steps",Browser.minimum,file)
    return
  end
  label("install",Browser.minimum,file)
  label("steam")
  field("factory_pad_launch","--enable-lua-udp 34871")
  label("connect")
  label("trouble",file)
end

local function access(p)
  local f=p.gui.screen[panel]
  if not f or not f.body.access then return end
  local box=f.body.access
  if not started then box.clear();return end
  if not box.factory_pad_code then
    box.add{type="checkbox",name="factory_pad_code",caption=tr("pair"),tooltip=tr("pair-tip"),state=true}
    box.add{type="label",caption=tr("ranges"),tooltip=tr("ranges-tip")}
    local line=box.add{type="flow",name="line",direction="horizontal"}
    line.add{type="textfield",name="ranges",text="",tooltip=tr("ranges-tip")}.style.width=230
    line.add{type="button",name="factory_pad_apply",caption=tr("apply")}.style.width=78
    box.add{type="label",name="request",caption=""}
    local buttons=box.add{type="flow",name="choices",direction="horizontal"}
    buttons.add{type="button",name="factory_pad_accept",caption=tr("accept"),style="confirm_button",tooltip=tr("accept-tip")}
    buttons.add{type="button",name="factory_pad_deny",caption=tr("deny"),style="red_button"}
  end
  local code=box.factory_pad_code
  code.enabled=preferences.code~=nil
  if code.enabled then code.state=preferences.code end
  local line=box.line
  line.ranges.enabled=preferences.ranges~=nil
  line.factory_pad_apply.enabled=line.ranges.enabled
  if preferences.ranges and line.tags.saved~=preferences.ranges then
    line.ranges.text=preferences.ranges
    line.tags={saved=preferences.ranges}
  end
  local pending=info.request and info.request~=""
  box.request.caption=pending and tr("request",info.ip) or tr("waiting")
  box.choices.visible=pending or false
  box.choices.tags={id=info.request or ""}
end

function Share.preference(p,name,value,force)
  if preferences[name]==value and not force then return end
  preferences[name]=value
  local f=p.gui.screen[panel]
  if force and name=="ranges" and f and f.body.access and f.body.access.line then
    f.body.access.line.tags={}
  end
  access(p)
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
    body.add{type="flow",name="access",direction="vertical"}
    body.add{type="button",name="factory_pad_toggle",caption=""}
  end
  local key=not info and "missing" or info.mismatch and "mismatch" or info.failed and "failed" or
    (started and (info.peer~="" and "connected" or "online") or "idle")
  status.caption=key=="connected" and tr(key,info.peer) or key=="mismatch" and tr(key,info.version,Browser.minimum) or tr(key)
  status.style.font_color=started and {0.55,1,0.5} or {1,0.78,0.4}
  local details=body.details
  local id=started and (info.url..info.code) or key..(info and info.version or "")
  if details.tags.id~=id then
    details.clear()
    details.tags={id=id}
    if started then
      qr(details,info.url)
      details.add{type="label",caption=info.url,style="heading_2_label"}
      details.add{type="label",caption=info.code=="" and tr("free") or tr("code",info.code)}
    elseif key=="idle" then
      details.add{type="label",caption=tr("ready")}
    else
      guide(p,details)
    end
  end
  access(p)
  local action=body.factory_pad_toggle
  action.caption=tr(not info and "check" or info.mismatch and "select-download" or desired and "stop" or "start")
  action.style=info and desired and "red_button" or "confirm_button"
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
    if not started and info and not info.mismatch then desired=true end
    f.auto_center=true
  end
  render(p)
end
function Share.click(p,name)
  if name=="factory_pad_close" then close(p);return end
  local f=p.gui.screen[panel]
  if f and started and f.body.access.line then
    local box=f.body.access
    if name=="factory_pad_apply" then
      Share.change("ranges",box.line.ranges.text)
      return
    elseif name=="factory_pad_accept" or name=="factory_pad_deny" then
      if info.request and info.request~="" and info.request==box.choices.tags.id then
        decision={id=info.request,action=name=="factory_pad_accept" and "allow:" or "deny:"}
        box.choices.visible=false
      end
      return
    end
  end
  if f and f.body.details.guide and (name=="factory_pad_download" or name=="factory_pad_launch") then
    local box=f.body.details.guide[name]
    box.focus()
    box.select_all()
    return
  end
  if name==button and not p.gui.screen[panel] then Share.show(p);return end
  if (name==button or name=="factory_pad_toggle") and p.gui.screen[panel] then
    if info and info.mismatch then Share.click(p,"factory_pad_download");return end
    desired=not info or not desired
    if not info then p.print(tr("check-hint")) end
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
  elseif not p.gui.top[button] then icon(p) end
end
-- Manual hosts also report their version, but cannot request sharing or
-- override an active QR session on this read-only discovery channel.
function Share.inspect(p,v)
  if not v or (info and not info.probe) then return end
  local ok,version=Browser.compatible(v)
  if ok then
    if info then info=nil;render(p) end
    return
  end
  local changed=not info or info.version~=version
  desired,started,last=false,false,game.tick
  info={url="",peer="",code="",mismatch=true,probe=true,version=version}
  if changed then render(p) end
end
function Share.receive(p,e)
  local nonce,msg=e.payload:match("^FPUI:(%x+):(.+)$")
  if not nonce or #nonce~=32 then return end
  local data=helpers.json_to_table(msg)
  if type(data)~="table" or type(data.url)~="string" or type(data.code)~="string" or type(data.peer)~="string" then return end
  if data.url~="" and not data.url:match("^http://%d+%.%d+%.%d+%.%d+:%d+/$") then return end
  if not data.peer:match("^[%d%.]*$") or not data.code:match("^%d*$") then return end
  local compatible,version=Browser.compatible(data.helperVersion or data.version)
  data.version=version
  if not compatible then
    desired=false
    data={url="",peer="",code="",mismatch=true,version=version}
  elseif type(data.temporary)=="string" and #data.temporary==32 and data.url~="" then
    if not info or info.temporary~=data.temporary then desired=true end
    if not desired then
      helpers.send_udp(e.source_port,"FPUI:"..nonce..":stop",p.index)
      started,info,last=false,{url="",code="",peer="",temporary=data.temporary},game.tick
      render(p)
      return
    end
  elseif data.failed and desired then desired=false
  elseif not desired and info and info.failed and data.url=="" then data.failed=true end
  if type(data.request)~="string" or #data.request~=32 or not data.request:match("^%x+$") or
      type(data.ip)~="string" or not data.ip:match("^%d+%.%d+%.%d+%.%d+$") then data.request,data.ip="","" end
  if data.accessFailed and not (info and info.accessFailed) then p.print(tr("access-failed")) end
  local changed=not info or info.version~=data.version or info.request~=data.request or info.mismatch~=data.mismatch or info.url~=data.url or info.peer~=data.peer or info.code~=data.code or info.failed~=data.failed
  -- Heartbeats are real-time. Accelerated simulations run many more ticks
  -- between them. At normal speed allow at least five seconds of silence.
  if last then expiry=math.min(12000,math.max(300,(game.tick-last)*5)) end
  started,info,last=data.url~="",data,game.tick
  local reply=desired and "1" or "0"
  if decision and decision.id~=data.request then decision=nil end
  if decision and started and (desired or data.temporary and data.temporary~="") then
    reply=decision.action..decision.id
  end
  helpers.send_udp(e.source_port,"FPUI:"..nonce..":"..reply,p.index)
  if changed then render(p) end
end
return Share
