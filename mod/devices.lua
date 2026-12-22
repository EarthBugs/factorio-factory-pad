-- The browser only receives controls for properties supported by this
-- prototype. Never write a property name received from a phone directly.
local Labels=require("catalog")
local Arms=require("arms")
local Collection=require("collection")
local Devices={}
local function read(o,k) return o[k] end
local function get(o,k)
  if not o then return end
  local ok,v=pcall(read,o,k)
  if ok then return v end
end
local function value(o,k,v) o[k]=v end
local function set(o,k,v)
  local ok=pcall(value,o,k,v)
  if not ok then return "invalid" end
end
local function oneof(s,t)
  for _,v in ipairs(t) do if v==s then return true end end
end
local function integer(n,a,b)
  return type(n)=="number" and n==math.floor(n) and n>=a and n<=b
end
local function add(t,v) t[#t+1]=v end
local function item(p,id,kind,count)
  local pr=kind=="fluid" and prototypes.fluid[id] or kind=="virtual" and prototypes.virtual_signal[id]
    or kind=="entity" and prototypes.entity[id] or prototypes.item[id]
  local name=pr and Labels.label(p,kind,id,pr.localised_name) or id
  return {id=id,kind=kind,name=name,count=count}
end
local function describe_signal(p,v,kind)
  if not v then return end
  if type(v)=="string" then return item(p,v,kind or "item") end
  if not v.name then return end
  local r=item(p,v.name,v.type or kind or "item")
  r.quality=v.quality
  return r
end
local wires={}
for _,t in ipairs{"container","assembling-machine","furnace","rocket-silo","inserter","logistic-container",
  "mining-drill","roboport","accumulator","agricultural-tower","lab","loader","loader-1x1","train-stop",
  "transport-belt","splitter","pump","offshore-pump","storage-tank","power-switch","lamp","arithmetic-combinator",
  "decider-combinator","constant-combinator","selector-combinator","programmable-speaker","display-panel",
  "rail-signal","rail-chain-signal","reactor","heat-pipe","radar","wall","ammo-turret","electric-turret",
  "pipe","pipe-to-ground","land-mine","boiler",
  "fluid-turret","artillery-turret","asteroid-collector","space-platform-hub","cargo-landing-pad","proxy-container"} do wires[t]=true end
function Devices.can_wire(kind) return wires[kind] end

-- Only needed before the player opens the connection panel for an unwired
-- entity. Once a behavior exists, query that behavior for the actual fields.
local logistic={}
for _,kind in ipairs{"assembling-machine","furnace","inserter","mining-drill","pump","offshore-pump","boiler",
  "lamp","transport-belt","power-switch","train-stop","loader","loader-1x1","land-mine","agricultural-tower",
  "ammo-turret","electric-turret","fluid-turret","artillery-turret","asteroid-collector"} do logistic[kind]=true end
function Devices.can_connect(kind) return logistic[kind] end

local cb_def=defines.control_behavior
local modes={
  {"read_items_mode",cb_def.roboport.read_items_mode},
  {"circuit_hand_read_mode",cb_def.inserter.hand_read_mode},
  {"color_mode",cb_def.lamp.color_mode},
  {"resource_read_mode",cb_def.mining_drill.resource_read_mode},
  {"mode",cb_def.radar.mode,"LuaRadarControlBehavior"},
  {"read_mode",cb_def.rocket_silo.read_mode},
  {"circuit_exclusive_mode_of_operation",cb_def.single_fluid_box.exclusive_mode},
  {"read_contents_mode",cb_def.transport_belt.content_read_mode}
}
local outputs={
  "available_construction_output_signal","available_logistic_output_signal","total_construction_output_signal",
  "total_logistic_output_signal","roboport_count_output_signal","output_signal","temperature_signal",
  "circuit_recipe_finished_signal","circuit_working_signal","empty_slots_signal","circuit_stack_control_signal",
  "technology_level_signal","blue_signal","red_signal","green_signal","rgb_signal","orange_signal",
  "universe_channel","launched_signal","damage_taken_signal","speed_signal","priority_signal",
  "stopped_train_signal","trains_count_signal","trains_limit_signal"
}
function Devices.circuit(p,cb)
  local out={}
  for _,row in ipairs(modes) do
    local v=get(cb,row[1])
    if v~=nil and (not row[3] or row[3]==cb.object_name) then
      local list,choice={}
      for k,n in pairs(row[2]) do add(list,k); if n==v then choice=k end end
      table.sort(list)
      add(out,{key=row[1],type="choice",options=list,value=choice})
    end
  end
  for i,k in ipairs(outputs) do
    local ok,v=pcall(read,cb,k)
    if ok then add(out,{key=k,type="output",index=i,value=describe_signal(p,v)}) end
  end
  return out
end

local priority={"none","left","right"}
local filters={"whitelist","blacklist"}
-- key, widget, optional choices or numeric bounds
local options={
  inserter={{"use_filters","switch"},{"inserter_filter_mode","choice",filters},
    {"inserter_stack_size_override","number",0,255},{"inserter_spoil_priority","choice",{"none","fresh-first","spoiled-first"}},
    {"pickup_from_left_lane","switch"},{"pickup_from_right_lane","switch"}},
  splitter={{"splitter_input_priority","choice",priority},{"splitter_output_priority","choice",priority},
    {"splitter_filter","supply"}},
  loader={{"loader_type","choice",{"input","output"}},{"loader_filter_mode","choice",filters},
    {"loader_belt_stack_size_override","number",0,255}},
  ["mining-drill"]={{"mining_drill_filter_mode","choice",filters}},
  ["power-switch"]={{"power_switch_state","switch"}},
  ["train-stop"]={{"backer_name","text"},{"train_stop_priority","number",0,255},{"trains_limit","limit",0,4294967294}},
  ["display-panel"]={{"display_panel_text","text"},{"display_panel_icon","signal"},{"display_panel_always_show","switch"},{"display_panel_show_in_chart","switch"}},
  ["rocket-silo"]={{"send_to_orbit_automatically","switch"},{"request_missing_construction_materials","switch"}},
  ["artillery-turret"]={{"artillery_auto_targeting","switch"}},
  ["spider-vehicle"]={{"enable_logistics_while_moving","switch"}},
  ["space-platform-hub"]={{"request_missing_construction_materials","switch"},{"providing_to_other_platforms","switch"}},
  ["valve"]={{"valve_threshold_override","percent",0,100}},
  lamp={{"always_on","switch"}},
  ["ammo-turret"]={{"ignore_unprioritised_targets","switch"}},
  lab={{"backer_name","text"}}
}
options["loader-1x1"]=options.loader
options["lane-splitter"]=options.splitter
options["electric-turret"]=options["ammo-turret"]
options["fluid-turret"]=options["ammo-turret"]
for _,k in ipairs{"roboport","locomotive","radar"} do options[k]=options.lab end
local function filter_kind(kind)
  if kind=="mining-drill" then return "resource" end
  if kind=="asteroid-collector" then return "chunk" end
  return "supply"
end
local function chest_index(t)
  local I=defines.inventory
  if t=="logistic-container" or t=="container" or t=="infinity-container" then return I.chest end
  if t=="cargo-wagon" or t=="infinity-cargo-wagon" then return I.cargo_wagon end
  if t=="car" then return I.car_trunk end
  if t=="spider-vehicle" then return I.spider_trunk end
  if t=="linked-container" then return I.linked_container_main end
end
local function arm_limit(f,pr)
  local bonus=pr.uses_inserter_stack_size_bonus and
    (pr.bulk and f.bulk_inserter_capacity_bonus or f.inserter_stack_size_bonus) or 0
  return math.min(255,1+pr.inserter_stack_size_bonus+math.floor(bonus))
end
local function settings(p,e,t,pr)
  local controls={}
  for _,spec in ipairs(options[t] or {}) do
    local k,widget=spec[1],spec[2]
    local ok,v=pcall(read,e,k)
    if ok and (v~=nil or widget=="supply" or widget=="signal" or widget=="limit" or widget=="percent") then
      local d={key=k,type=widget,value=v}
      if widget=="choice" then d.options=spec[3]
      elseif widget=="signal" or widget=="supply" then d.value=describe_signal(p,v)
      elseif widget=="percent" and v then d.value=math.floor(v*100+0.5)
      elseif widget=="limit" and v==4294967295 then d.value=nil end
      if widget=="number" or widget=="limit" or widget=="percent" then d.min=spec[3];d.max=spec[4] end
      if k=="inserter_stack_size_override" then d.max=arm_limit(p.force,pr) end
      add(controls,d)
    end
  end
  local index=chest_index(t)
  if index then
    local ok,bar=pcall(e.get_inventory_bar,index)
    if ok and bar then
      local size=pr.get_inventory_size(index,e.quality)
      if e.type~="entity-ghost" and e.get_inventory(index) then size=#e.get_inventory(index) end
      if size then add(controls,{key="bar",type="number",value=bar-1,min=0,max=size}) end
    end
  end
  if t=="logistic-container" and pr.logistic_mode=="storage" then
    add(controls,{key="storage_filter",type="supply",value=describe_signal(p,e.storage_filter)})
  elseif t=="pump" then
    local ok,v=pcall(e.get_fluid_filter,1)
    if ok then add(controls,{key="fluid_filter",type="fluid",value=describe_signal(p,v,"fluid")}) end
  else
    local n=math.min(get(e,"filter_slot_count") or 0,32)
    for i=1,n do
      local ok,v=pcall(e.get_filter,i)
      local kind=filter_kind(t)
      if ok then add(controls,{key="filter",index=i,type=kind,value=describe_signal(p,v,kind=="resource" and "entity" or "item")}) end
    end
  end
  return controls
end
local function port(e,pr,ghost)
  local cell=not ghost and e.logistic_cell
  local net=cell and cell.logistic_network
  local x={logistic=pr.logistic_radius,construction=pr.construction_radius}
  if cell then
    x.logistic=cell.logistic_radius
    x.construction=cell.construction_radius
    x.ready=cell.transmitting
    x.charging=cell.charging_robot_count
    x.waiting=cell.to_charge_robot_count
    x.localLogistic=cell.stationed_logistic_robot_count
    x.localConstruction=cell.stationed_construction_robot_count
  end
  if net then
    x.name=net.custom_name
    x.id=net.network_id
    x.ports=#net.cells
    x.free=net.available_logistic_robots
    x.total=net.all_logistic_robots
    x.builders=net.available_construction_robots
    x.bots=net.all_construction_robots
  end
  return x
end
local function contents(p,e,t)
  local result={}
  local function append(v,kind)
    if #result>=24 or not v.name then return end
    local r=item(p,v.name,kind,v.count or v.amount)
    r.quality=v.quality
    if kind=="item" then r.collect=true end
    r.temp=v.temperature
    add(result,r)
  end
  for i=1,math.min(e.fluids_count,16) do
    local f=e.get_fluid(i)
    if f then append(f,"fluid") end
  end
  for _,v in ipairs(Collection.read(e)) do append(v,"item") end
  return result
end
function Devices.read(p,e,t,pr,ghost)
  local d={quality=e.quality.name,dir=e.direction,controls=settings(p,e,t,pr),metrics={}}
  local function stat(k,n) if type(n)=="number" and math.abs(n)<1e18 then d.metrics[k]=n end end
  if ghost then
    d.build={}
    for _,v in pairs(pr.items_to_place_this or {}) do add(d.build,item(p,v.name,"item",v.count)) end
    d.orders={}
    for _,v in pairs(e.item_requests) do add(d.orders,item(p,v.name,"item",v.count)) end
  else
    stat("health",e.health)
    stat("maxHealth",get(e,"max_health"))
    local power=get(e,"electric_buffer_size")
    if power and power>0 then stat("capacity",power);stat("energy",e.energy) end
    if get(e,"electric_network_id") then stat("grid",e.electric_network_id) end
    if t=="reactor" or t=="heat-pipe" or t=="heat-interface" or t=="boiler" or t=="burner-generator" then stat("temp",get(e,"temperature")) end
    if t=="accumulator" or t=="generator" or t=="solar-panel" or t=="burner-generator" or t=="electric-energy-interface" then
      local production=get(e,"energy_generated_last_tick")
      if production then stat("watts",production*60) end
    end
    if t=="radar" then stat("scan",get(e,"radar_scan_progress")) end
    if t=="mining-drill" then stat("mining",get(e,"mining_progress"));stat("radius",get(pr,"mining_drill_radius")) end
    if t=="inserter" then stat("pickup",get(e,"inserter_target_pickup_count")) end
    if t=="assembling-machine" or t=="furnace" or t=="rocket-silo" then
      stat("speed",get(e,"crafting_speed"))
      stat("finished",get(e,"products_finished"))
      if t=="rocket-silo" then stat("parts",e.rocket_parts) end
    end
    if t=="train-stop" then stat("trains",#e.get_train_stop_trains()) end
    if t=="rail-signal" or t=="rail-chain-signal" then stat("signal",get(e,"signal_state")) end
    if t=="locomotive" or t=="cargo-wagon" or t=="fluid-wagon" or t=="artillery-wagon" then
      local train=e.train
      if train then stat("train",train.id);stat("carriages",#train.carriages);stat("kmh",math.abs(train.speed)*216) end
    end
    if t=="ammo-turret" or t=="electric-turret" or t=="fluid-turret" or t=="artillery-turret" then
      stat("damage",get(e,"damage_dealt"));stat("kills",get(e,"kills"))
    end
    if t=="lab" and p.force.current_research then
      local tech=p.force.current_research
      d.tech=Labels.label(p,"technology",tech.name,tech.localised_name)
      stat("research",p.force.research_progress)
    end
    d.contents=contents(p,e,t)
  end
  local speed=get(pr,"belt_speed")
  if speed and speed>0 then stat("throughput",speed*480) end
  if t=="roboport" then d.port=port(e,pr,ghost) end
  if t=="inserter" then d.arm=Arms.read(p,e,pr) end
  return d
end
local function make_signal(cmd)
  local list=cmd.code=="item" and prototypes.item or cmd.code=="fluid" and prototypes.fluid or cmd.code=="virtual" and prototypes.virtual_signal
  if list and type(cmd.id)=="string" and list[cmd.id] then return {type=cmd.code,name=cmd.id} end
end
function Devices.edit(p,e,cmd,t,pr)
  local op=cmd.mode
  local id=cmd.id
  if op=="inserter_stack_size_override" and
    (t~="inserter" or not integer(cmd.value,0,arm_limit(p.force,pr))) then return "invalid" end
  if op=="wire" then
    if not wires[t] or not e.get_or_create_control_behavior() then return "invalid" end
    return
  end
  if op=="output" or op=="circuit" then
    local cb=e.get_control_behavior()
    if not cb then return "wire" end
    if op=="output" then
      local k=outputs[cmd.slot]
      local s=make_signal(cmd)
      if not k or not s or not pcall(read,cb,k) then return "invalid" end
      return set(cb,k,s)
    end
    for _,row in ipairs(modes) do
      if id==row[1] and type(cmd.code)=="string" and row[2][cmd.code] and
        (not row[3] or cb.object_name==row[3]) and get(cb,id)~=nil then return set(cb,id,row[2][cmd.code]) end
    end
    return "invalid"
  end
  if op=="bar" then
    local i=chest_index(t)
    local n=i and pr.get_inventory_size(i,e.quality)
    if i and e.type~="entity-ghost" and e.get_inventory(i) then n=#e.get_inventory(i) end
    if not n or not integer(cmd.value,0,n) or not pcall(e.set_inventory_bar,i,cmd.value+1) then return "invalid" end
    return
  end
  if op=="fluid_filter" and t=="pump" then
    if id and not prototypes.fluid[id] then return "invalid" end
    if not e.set_fluid_filter(1,id) then return "invalid" end
    return
  end
  if op=="storage_filter" and t=="logistic-container" and pr.logistic_mode=="storage" then
    if id and not prototypes.item[id] then return "invalid" end
    return set(e,"storage_filter",id and {name=id,quality="normal"})
  end
  if op=="filter" then
    local index=cmd.slot
    if not integer(index,1,math.min(e.filter_slot_count,32)) then return "invalid" end
    local v
    if id then
      if t=="mining-drill" then
        if not prototypes.entity[id] or prototypes.entity[id].type~="resource" then return "invalid" end
        v=id
      elseif t=="asteroid-collector" then
        if not prototypes.asteroid_chunk[id] then return "invalid" end
        v=id
      else
        if not prototypes.item[id] then return "invalid" end
        v={name=id,quality="normal"}
      end
    end
    local ok,result=pcall(e.set_filter,index,v)
    if not ok or result==false then return "invalid" end
    return
  end
  for _,spec in ipairs(options[t] or {}) do
    if spec[1]==op then
      local widget=spec[2]
      local v
      if widget=="switch" and type(cmd.on)=="boolean" then v=cmd.on
      elseif widget=="text" and type(id)=="string" and #id<=240 and not id:find("%c") then v=id
      elseif widget=="choice" and oneof(cmd.code,spec[3]) then v=cmd.code
      elseif widget=="number" or widget=="limit" or widget=="percent" then
        if widget~="number" and cmd.code=="reset" then v=nil
        elseif not integer(cmd.value,spec[3],spec[4]) then return "invalid"
        else v=widget=="percent" and cmd.value/100 or cmd.value end
      elseif widget=="supply" and (not id or prototypes.item[id]) then v=id and {name=id,quality="normal"}
      elseif widget=="signal" then v=make_signal(cmd);if id and not v then return "invalid" end
      else return "invalid" end
      return set(e,spec[1],v)
    end
  end
  return "invalid"
end
return Devices
