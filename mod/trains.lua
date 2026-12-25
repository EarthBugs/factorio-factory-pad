-- A train can move without the camera moving. Address it by ID, never by
-- the tile where it was first clicked. Invalidate edits if the PC user or
-- an interrupt changed the schedule, even if the schedule length is equal.
local Camera=require("camera")
local Catalog=require("catalog")
local Trains={}
local current,offer,serial=nil,nil,0
local states={}
for name,id in pairs(defines.train_state) do states[id]=name end
local function nextid() serial=serial%2147483646+1;return serial end
function Trains.reset() current,offer=nil,nil end
local function fail(reason) return {error=reason or "changed"} end
local function integer(n,a,b) return type(n)=="number" and n%1==0 and n>=a and n<=b end
local function own(p,e)
  return e and e.valid and e.surface==p.surface and e.force==p.force
end
local function visible(p,e)
  if not own(p,e) then return false end
  local v=e.position
  return p.force.is_chunk_visible(p.surface,{math.floor(v.x/32),math.floor(v.y/32)})
end
local function allowed(p,t)
  return t and t.valid and own(p,t.front_stock) and own(p,t.back_stock)
end
local function stopList(p,name)
  return game.train_manager.get_train_stops{surface=p.surface,force=p.force,station_name=name}
end
local function point(e)
  local pos=e.position
  return {x=pos.x,y=pos.y}
end
local function basic(p,t)
  local a=t.front_stock
  local r=point(a)
  local dest=t.path_end_stop
  r.id=t.id
  r.icon=a.name
  r.manual=t.manual_mode
  r.state=states[t.state]
  r.speed=math.floor(math.abs(t.speed)*216+.5)
  r.group=t.group
  r.station=own(p,t.station) and t.station.backer_name or nil
  r.destination=own(p,dest) and dest.backer_name or nil
  r.length=#t.carriages
  return r
end
local function list(p,cmd)
  local page=cmd.page or 0
  if not integer(page,0,65535) then return fail("invalid") end
  local rows={}
  local search=type(cmd.id)=="string" and string.lower(cmd.id) or ""
  local function match(str) return string.find(string.lower(str or ""),search,1,true) end
  if cmd.mode=="stops" then
    for _,e in pairs(stopList(p)) do
      if own(p,e) and match(e.backer_name) then
        local v=point(e)
        v.name=e.backer_name
        v.id=e.unit_number
        v.limit=e.trains_limit
        v.count=e.trains_count
        v.connected=e.connected_rail~=nil
        rows[#rows+1]=v
      end
    end
  else
    for _,t in pairs(game.train_manager.get_trains{surface=p.surface,force=p.force}) do
      if allowed(p,t) then
        local v=basic(p,t)
        if match(tostring(v.id)) or match(v.group) or match(v.station) or match(v.destination) then
          rows[#rows+1]=v
        end
      end
    end
  end
  table.sort(rows,function(a,b) if a.name~=b.name then return a.name<b.name end return a.id<b.id end)
  local result={total=#rows,rows={},page=page,last=(page+1)*32>=#rows}
  for i=page*32+1,math.min(#rows,page*32+32) do result.rows[#result.rows+1]=rows[i] end
  return result
end

local function pathPoints(p,rails,first,last)
  local points={}
  local step=math.max(1,math.ceil((last-first+1)/360))
  local prev
  for i=first,last,step do
    local e=rails[i]
    if not own(p,e) then break end
    local v=e.position
    if not p.force.is_chunk_charted(p.surface,{math.floor(v.x/32),math.floor(v.y/32)}) then break end
    points[#points+1]={v.x,v.y}
    prev=i
  end
  if prev and prev<last and last-prev<step and own(p,rails[last]) then
    local v=rails[last].position
    points[#points+1]={v.x,v.y}
  end
  return points
end
local function cars(p,t,r)
  r.cars={}
  for i,e in ipairs(t.carriages) do
    if i>96 then break end
    local v=point(e)
    v.name=e.name
    v.dir=e.orientation
    v.reverse=not e.is_headed_to_trains_front
    v.engine=e.type=="locomotive"
    if v.engine then
      local inv=e.get_fuel_inventory()
      v.fuel=inv and not inv.is_empty() or (e.burner and e.burner.remaining_burning_fuel>0) or false
    end
    r.cars[i]=v
  end
  local path=t.path
  if path and path.valid and path.size>0 then
    r.track=pathPoints(p,path.rails,math.max(path.current,1),path.size)
    r.remaining=math.floor(math.max(0,path.total_distance-path.travelled_distance)+.5)
  end
  r.cargo={}
  for _,v in pairs(t.get_contents()) do
    if #r.cargo>=40 then break end
    r.cargo[#r.cargo+1]={id=v.name,count=v.count,quality=v.quality}
  end
  for name,count in pairs(t.get_fluid_contents()) do
    if #r.cargo>=48 then break end
    r.cargo[#r.cargo+1]={id=name,count=math.floor(count),fluid=true}
  end
end
local function records(s)
  local rows={}
  for i,v in ipairs(s.get_records() or {}) do
    local rail=v.rail
    local r={name=v.station,temp=v.temporary,unload=v.allows_unloading,interrupt=v.created_by_interrupt,
      wait=v.wait_conditions or {},index=i}
    if rail and rail.valid then
      r.x,r.y=rail.position.x,rail.position.y
      r.rail=rail.unit_number
      r.direction=v.rail_direction
    end
    rows[i]=r
  end
  return rows
end
local function translate_waits(p,waits)
  for _,w in ipairs(waits or {}) do
    if w.condition then
      for _,key in ipairs{"first_signal","second_signal"} do
        local v=w.condition[key]
        if v and v.name then
          local k=v.type or "item"
          local items=k=="item" and prototypes.item or k=="fluid" and prototypes.fluid or
            k=="virtual" and prototypes.virtual_signal
          local pr=items and items[v.name]
          if pr then w[key.."_label"]=Catalog.label(p,k,v.name,pr.localised_name) end
        end
      end
    end
  end
end
local function read(p,t,cmd,write)
  local s=t.get_schedule()
  local rows=records(s)
  local interrupts={}
  for i,rule in ipairs(s.get_interrupts() or {}) do
    local targets={}
    for _,v in ipairs(rule.targets or {}) do
      targets[#targets+1]={name=v.station,wait=v.wait_conditions}
    end
    interrupts[i]={name=rule.name,conditions=rule.conditions,targets=targets,inside=rule.inside_interrupt}
  end
  local stamp=helpers.table_to_json({t.id,t.manual_mode,t.group,rows,interrupts})
  local same=current and current.stamp==stamp and current.train==t
  if write and (not same or cmd.token~=current.token) then return fail("train-stale") end
  if write then return nil,s,rows end
  if not same then
    current={stamp=stamp,train=t,token=nextid(),manual=t.manual_mode}
    offer=nil
  end
  local r=basic(p,t)
  r.token=current.token
  r.current=s.current
  r.ticks=s.ticks_in_station
  r.total=#rows
  r.interruptCount=#interrupts
  r.records,r.rules={},{}
  local page=math.min(math.max(0,math.ceil(#rows/12)-1),cmd.page or 0)
  if not integer(page,0,65535) then return fail("invalid") end
  r.page=page
  local budget=0
  for i=page*12+1,math.min(page*12+12,#rows) do
    local row=rows[i]
    translate_waits(p,row.wait)
    local bytes=#helpers.table_to_json(row)
    if budget+bytes>18000 then
      row.waitCount=#row.wait
      row.wait=nil
    else budget=budget+bytes end
    r.records[#r.records+1]=row
  end
  for i=1,math.min(40,#interrupts) do
    local rule=interrupts[i]
    translate_waits(p,rule.conditions)
    for _,target in ipairs(rule.targets) do translate_waits(p,target.wait) end
    budget=budget+#helpers.table_to_json(rule)
    if budget>24500 then break end
    r.rules[i]=rule
  end
  cars(p,t,r)
  if #helpers.table_to_json(r)>50000 then return fail("large") end
  return r
end

local railTypes={"straight-rail","curved-rail-a","curved-rail-b","half-diagonal-rail",
  "legacy-straight-rail","legacy-curved-rail","elevated-straight-rail","rail-ramp",
  "elevated-curved-rail-a","elevated-curved-rail-b","elevated-half-diagonal-rail"}
local function target(p,pos,kind,radius)
  local best,nearest=nil,radius^2
  for _,e in pairs(p.surface.find_entities_filtered{type=kind,force=p.force,position=pos,radius=radius,limit=80}) do
    local d=(e.position.x-pos.x)^2+(e.position.y-pos.y)^2
    if d<=nearest and visible(p,e) and not e.to_be_deconstructed() then
      best,nearest=e,d
    end
  end
  return best
end
local function route(t,e)
  local stop=e.type=="train-stop"
  if stop and not e.connected_rail then return end
  local goals=stop and {e} or {{rail=e,direction=defines.rail_direction.front},{rail=e,direction=defines.rail_direction.back}}
  local result=game.train_manager.request_train_path{train=t,goals=goals,return_path=true,steps_limit=12000}
  if result.found_path then return result end
end
local function preview(p,t,cmd)
  offer=nil
  local pos=Camera.input(p,cmd)
  if not pos then return fail("invalid") end
  local e=cmd.code~="rail" and target(p,pos,"train-stop",1.6)
  if not e and cmd.code~="stop" then e=target(p,pos,railTypes,math.max(3,math.min(10,cmd.scale or 3))) end
  if not e then return fail("no-track") end
  local r=point(e)
  r.name=e.type=="train-stop" and e.backer_name or nil
  local path=route(t,e)
  r.reachable=path~=nil
  if path and path.path then
    r.track=pathPoints(p,path.path,1,#path.path)
    r.distance=math.floor(path.total_length or path.distance or 0)
  end
  r.ticket=nextid()
  offer={entity=e,train=t,ticket=r.ticket,name=r.name,token=current.token}
  return r
end
local function dispatch(p,t,s,cmd)
  local o=offer
  offer=nil
  if not o or cmd.slot~=o.ticket or o.train~=t or current.token~=o.token or
    not visible(p,o.entity) or o.entity.to_be_deconstructed() then return fail("train-stale") end
  local e=o.entity
  if o.name and o.name~=e.backer_name then return fail("train-stale") end
  local r
  if cmd.mode=="append" and o.name then
    r={station=o.name}
  else
    if not route(t,e) then return fail("no-path") end
    r={rail=o.name and e.connected_rail or e,rail_direction=o.name and e.connected_rail_direction or nil,
      temporary=true,index={schedule_index=math.max(1,s.current)},wait_conditions={{type="time",ticks=300}}}
  end
  local index=s.add_record(r)
  if not index then return fail("train-stale") end
  if r.temporary then s.go_to_station(index) end
  return {done=true}
end
local simple={full=true,empty=true,not_empty=true,passenger_present=true,passenger_not_present=true,
  robots_inactive=true,fuel_full=true}
local byStation={specific_destination_full=true,specific_destination_not_full=true,
  at_station=true,not_at_station=true}
local comparators={["<"]=true,[">"]=true,["="]=true,["≤"]=true,["≥"]=true,["≠"]=true}
local function waitCondition(cmd,p,trigger)
  local key=cmd.code
  local wait={type=key,compare_type=cmd.ay==1 and "or" or "and"}
  if simple[key] then return wait end
  if trigger and key=="destination_full_or_no_path" then return wait
  elseif trigger and byStation[key] then
    if type(cmd.id)~="string" or #cmd.id>255 or not stopList(p,cmd.id)[1] then return end
    wait.station=cmd.id
  elseif key=="time" or key=="inactivity" then
    if not integer(cmd.value,1,2147483647) then return end
    wait.ticks=cmd.value
  elseif key=="item_count" or key=="fluid_count" or key=="circuit" or key=="fuel_item_count_all" or key=="fuel_item_count_any" then
    if type(cmd.id)~="string" or #cmd.id>250 or not integer(cmd.value,-2147483648,2147483647) then return end
    local kind,signal,op,quality=cmd.id:match("^(%a+)|(.+)|([^|]+)|([^|]+)$")
    if not kind then kind,signal,op=cmd.id:match("^(%a+)|(.+)|([^|]+)$") end
    if not kind or not comparators[op] then return end
    if key=="fluid_count" and kind~="fluid" or key~="circuit" and key~="fluid_count" and kind~="item" then return end
    local set=kind=="fluid" and prototypes.fluid or kind=="item" and prototypes.item or kind=="virtual" and prototypes.virtual_signal
    if not set or not set[signal] then return end
    wait.condition={first_signal={type=kind,name=signal},comparator=op,constant=cmd.value}
    if quality and quality~="normal" then
      if kind~="item" or not prototypes.quality[quality] or prototypes.quality[quality].hidden then return end
      wait.condition.first_signal.quality=quality
    end
  else return end
  return wait
end
local function choices(p,cmd)
  local kind=cmd.code
  local items=kind=="fluid" and prototypes.fluid or kind=="item" and prototypes.item or kind=="virtual" and prototypes.virtual_signal
  if not items or not integer(cmd.page,0,512) then return fail("invalid") end
  local data={rows={},last=true}
  if kind=="item" and cmd.page==0 then
    data.qualities={}
    for name,q in pairs(prototypes.quality) do
      if not q.hidden then
        local label,ready=Catalog.label(p,"quality",name,q.localised_name)
        if not ready then data.waiting=true end
        data.qualities[#data.qualities+1]={id=name,label=label,level=q.level}
      end
    end
  end
  local i=0
  for name,pr in pairs(items) do
    if not pr.hidden then
      i=i+1
      if i>cmd.page*64+64 then data.last=false;break end
      if i>cmd.page*64 then
        local text,ready=Catalog.label(p,kind,name,pr.localised_name)
        if not ready then data.waiting=true end
        data.rows[#data.rows+1]={id=name,label=text}
      end
    end
  end
  return data
end
local function stationById(p,id)
  for _,e in pairs(stopList(p)) do if e.unit_number==id then return e end end
end
local function ruleEdit(p,s,cmd)
  if not integer(cmd.slot,1,s.interrupt_count) or not cmd.on then return fail("train-stale") end
  local r=s.get_interrupt(cmd.slot)
  if not r then return fail("train-stale") end
  r.conditions=r.conditions or {}
  r.targets=r.targets or {}
  local op=cmd.mode
  if op=="rule-inside" then
    r.inside_interrupt=not r.inside_interrupt
  elseif op=="rule-add-stop" then
    local station=stationById(p,cmd.value)
    if not station or station.backer_name~=cmd.id then return fail("train-stale") end
    r.targets[#r.targets+1]={station=station.backer_name,wait_conditions={{type="inactivity",ticks=300}}}
  elseif op=="rule-remove-stop" then
    if #r.targets<2 or not integer(cmd.page,1,#r.targets) then return fail("invalid") end
    table.remove(r.targets,cmd.page)
  elseif op=="rule-move-stop" then
    if not integer(cmd.page,1,#r.targets) or not integer(cmd.value,1,#r.targets) then return fail("invalid") end
    table.insert(r.targets,cmd.value,table.remove(r.targets,cmd.page))
  elseif op=="rule-wait" or op=="rule-remove-wait" then
    if not integer(cmd.page,0,#r.targets) then return fail("invalid") end
    local waits=r.conditions
    if cmd.page>0 then
      local target=r.targets[cmd.page]
      target.wait_conditions=target.wait_conditions or {}
      waits=target.wait_conditions
    end
    if op=="rule-wait" then
      local w=waitCondition(cmd,p,cmd.page==0)
      if not w or not integer(cmd.ax,1,#waits+1) then return fail("invalid") end
      waits[cmd.ax]=w
    else
      if not integer(cmd.ax,1,#waits) or (cmd.page==0 and #waits<2) then return fail("invalid") end
      table.remove(waits,cmd.ax)
    end
  else return fail("invalid") end
  -- Write the complete structure returned by the engine, including fields
  -- that a small-screen editor cannot represent. Never rebuild from labels.
  s.change_interrupt(cmd.slot,r)
  return {done=true}
end
local function edit(p,t,s,rows,cmd)
  local op=cmd.mode
  if op=="manual" and integer(cmd.value,0,1) then
    t.manual_mode=cmd.value==1
  elseif op=="go" and rows[cmd.slot] then
    s.go_to_station(cmd.slot)
  elseif op=="path" then return preview(p,t,cmd)
  elseif op=="dispatch" then return dispatch(p,t,s,cmd)
  elseif op=="activate" and integer(cmd.slot,1,s.interrupt_count) then
    s.activate_interrupt(cmd.slot)
  elseif op=="group" and type(cmd.id)=="string" and #cmd.id<=160 and cmd.on and not cmd.id:find("%c") then
    t.group=cmd.id
  elseif t.group~="" and not cmd.on then return fail("train-group")
  elseif op=="append" then return dispatch(p,t,s,cmd)
  elseif op=="add" and type(cmd.id)=="string" and #cmd.id<=255 then
    local found=false
    for _,e in pairs(stopList(p,cmd.id)) do
      if e.unit_number==cmd.slot then found=true;break end
    end
    if not found then return fail("train-stale") end
    s.add_record{station=cmd.id}
  elseif op=="drop-rule" and integer(cmd.slot,1,s.interrupt_count) then s.remove_interrupt(cmd.slot)
  elseif op=="move-rule" and integer(cmd.slot,1,s.interrupt_count) and integer(cmd.value,1,s.interrupt_count) then
    s.drag_interrupt(cmd.slot,cmd.value)
  elseif op=="new-rule" then
    if type(cmd.id)~="string" or #cmd.id<1 or #cmd.id>160 or cmd.id:find("%c") then return fail("invalid") end
    for _,rule in ipairs(s.get_interrupts() or {}) do if rule.name==cmd.id then return fail("train-duplicate") end end
    local station=stationById(p,cmd.slot)
    if not station then return fail("train-stale") end
    local w=waitCondition(cmd,p)
    if not w then return fail("invalid") end
    s.add_interrupt{name=cmd.id,conditions={w},targets={{station=station.backer_name,wait_conditions={{type="inactivity",ticks=300}}}}}
  elseif type(op)=="string" and op:sub(1,5)=="rule-" then return ruleEdit(p,s,cmd)
  else
    local v=rows[cmd.slot]
    if not v then return fail("train-stale") end
    local where={schedule_index=cmd.slot}
    if op=="remove" then s.remove_record(where)
    elseif op=="move" and rows[cmd.value] then s.drag_record(cmd.slot,cmd.value)
    elseif op=="unload" then s.set_allow_unloading(where,not v.unload)
    elseif op=="move-wait" and v.wait[cmd.ax] and v.wait[cmd.value] then s.drag_wait_condition(where,cmd.ax,cmd.value)
    elseif op=="remove-wait" and v.wait[cmd.ax] then s.remove_wait_condition(where,cmd.ax)
    elseif op=="wait" and integer(cmd.ax,1,#v.wait+1) then
      local w=waitCondition(cmd,p)
      if not w then return fail("invalid") end
      local add=not v.wait[cmd.ax]
      if add then s.add_wait_condition(where,cmd.ax,w.type) end
      local ok=pcall(s.change_wait_condition,where,cmd.ax,w)
      if not ok then
        if add then s.remove_wait_condition(where,cmd.ax) end
        return fail("invalid")
      end
    else return fail("invalid") end
  end
  return {done=true}
end
function Trains.request(p,cmd,held)
  if not cmd.world or cmd.surface~=p.surface.name or p.opened or held~="empty" then return fail() end
  if cmd.mode=="list" or cmd.mode=="stops" then return list(p,cmd) end
  if cmd.mode=="choices" then return choices(p,cmd) end
  if not integer(cmd.gesture,1,4294967295) then return fail("invalid") end
  local t=game.train_manager.get_train_by_id(cmd.gesture)
  if not allowed(p,t) then return fail("train-gone") end
  if cmd.mode=="read" then return read(p,t,cmd,false) end
  -- A temporary stop may disappear just before the player presses Manual.
  -- Stopping does not apply a schedule edit. Never accept a token from a
  -- different train, an already handled request or a changed drive mode.
  if cmd.mode=="manual" and cmd.value==1 and current and current.train==t
      and cmd.token==current.token and t.manual_mode==current.manual then
    t.manual_mode=true
    Trains.reset()
    return {done=true}
  end
  local err,s,rows=read(p,t,cmd,true)
  if err then return err end
  local r=edit(p,t,s,rows,cmd)
  if r.done then Trains.reset() end
  return r
end
return Trains
