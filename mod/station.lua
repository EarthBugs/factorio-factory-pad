-- Phone inspector. One temporary selection per local session, never saved.
-- Commands address this selection, never an entity ID supplied by a client.
local Camera=require("camera")
local Labels=require("catalog")
local Requests=require("requests")
local Devices=require("devices")
local Arms=require("arms")
local Collection=require("collection")
local Power=require("electricity")
local Logic=require("logic")
local Networks=require("networks")
local Station={}
local Slots=require("slot_state")
local current, serial=nil,0
local health_names={}
for key,id in pairs(defines.entity_status) do health_names[id]=key end
local function read(o,k)
  return o[k]
end
local function prop(o,k)
  if not o then return nil end
  local ok,v=pcall(read,o,k)
  if ok then return v end
end
local function integer(n,low,high)
  return type(n)=="number" and n>=low and n<=high and n%1==0
end
local function visible(p,e)
  if not (e and e.valid and e.surface==p.surface and e.force==p.force and e.operable) then return false end
  local pos=e.position
  return p.force.is_chunk_visible(p.surface,{math.floor(pos.x/32),math.floor(pos.y/32)})
end
local function label(p,kind,id,prototype)
  return Labels.label(p,kind,id,prototype and prototype.localised_name)
end
local function item(p,id)
  if not id then return nil end
  return (label(p,"item",id,prototypes.item[id]))
end
local function entity_type(e)
  if e.type=="entity-ghost" then return e.ghost_type,e.ghost_prototype end
  return e.type,e.prototype
end
local function recipe_ok(e,r)
  local kind,pr=entity_type(e)
  if not r or not r.enabled or r.hidden or kind~="assembling-machine" then return false end
  if pr.fixed_recipe or e.recipe_locked then return false end
  for _,cat in pairs(r.categories) do
    if pr.crafting_categories[cat] then return true end
  end
  return false
end
-- An item stack in storage and a specific machine slot can have different
-- capacities. Use the same limits in the picker and when creating an order.
local inventories
local function slot_context(e,id,index)
  if not integer(index,1,96) or not integer(id,1,512) then return end
  for _,v in ipairs(inventories(e)) do
    local inv=v.inv
    if v.id==id and index<=#inv then
      v.stack=inv[index]
      v.locked=inv.supports_bar() and index>=inv.get_bar()
      if v.role=="storage" then v.custom=prop(e.prototype,"inventory_properties") end
      local weight=inv.max_weight
      if weight then v.free=weight-inv.weight end
      local proxy=e.item_request_proxy
      v.proxy=proxy
      v.plan=proxy and proxy.insert_plan or {}
      v.removal=proxy and proxy.removal_plan or {}
      for _,plans in ipairs({v.plan,v.removal}) do
        for _,row in pairs(plans) do
          for _,at in pairs(row.items.in_inventory or {}) do
            if at.inventory==id then
              if at.stack==index-1 then v.pending=row.id end
              if v.free and plans==v.plan then
                v.free=v.free-prototypes.item[row.id.name].weight*(at.count or 1)
              end
            end
          end
        end
      end
      return v
    end
  end
end
local function slot_limit(v,pr)
  if v.role=="modules" then return pr.type=="module" and 1 or 0 end
  local n=pr.stack_size
  local c=v.custom
  if c then
    n=c.stack_size_override[pr.name] or math.max(c.stack_size_min,math.min(c.stack_size_max,math.floor(n*c.stack_size_multiplier)))
  end
  if v.free and pr.weight>0 then n=math.min(n,math.floor(v.free/pr.weight)) end
  return math.max(0,n)
end
local function choices(p,e,cmd)
  local out={}
  local kind=cmd.mode
  if not integer(cmd.page,0,4096) then return {error="invalid"} end
  local list,target
  if (kind=="supply" or kind=="robots") and cmd.slot and cmd.slot>0 then
    target=slot_context(e,cmd.slot,cmd.value)
    if not target or target.stack.valid_for_read or target.pending or target.locked then return {error="changed"} end
  end
  if kind=="recipe" then list=p.force.recipes
  elseif kind=="supply" or kind=="item" or kind=="robots" then list=prototypes.item
  elseif kind=="fluid" then list=prototypes.fluid
  elseif kind=="virtual" then list=prototypes.virtual_signal
  elseif kind=="resource" then list=prototypes.get_entity_filtered{{filter="type",type="resource"}}
  elseif kind=="chunk" then list=prototypes.asteroid_chunk
  else return {error="invalid"} end
  local first=cmd.page*32
  local n,more,waiting=0,false,false
  for id,pr in pairs(list) do
    if (kind=="recipe" and recipe_ok(e,pr)) or
      (kind~="recipe" and not prop(pr,"hidden") and (not prop(pr,"special") or
        (kind=="virtual" and cmd.code=="logic" and entity_type(e):find("combinator")))
      and (kind~="supply" or (not pr.has_flag("only-in-cursor") and pr.type~="selection-tool" and pr.type~="deconstruction-item" and pr.type~="blueprint"))
      and (kind~="robots" or (pr.place_result and (pr.place_result.type=="logistic-robot" or pr.place_result.type=="construction-robot")))
      and (not target or (slot_limit(target,pr)>0 and (target.role~="modules" or target.stack.can_set_stack{name=id,count=1})))) then
      if n>=first then
        if #out>=32 then more=true; break end
        local name,ready=label(p,(kind=="supply" or kind=="robots") and "item" or kind,id,pr)
        if not ready then waiting=true end
        local row={id=id,name=name}
        if kind=="supply" or kind=="item" or kind=="robots" then
          local group=pr.group
          local title,done=label(p,"group",group.name,group)
          if not done then waiting=true end
          row.category=group.name
          row.group=title
          row.stack=target and slot_limit(target,pr) or pr.stack_size
        end
        out[#out+1]=row
      end
      n=n+1
    end
  end
  return {token=current.token,choices=kind,page=cmd.page,items=out,last=not more,waiting=waiting}
end

local storage_types={container=true,["logistic-container"]=true,["infinity-container"]=true,
  ["linked-container"]=true,["cargo-wagon"]=true,["cargo-landing-pad"]=true}
inventories=function(e)
  local result,used={},{}
  if e.type=="entity-ghost" then return result end
  local function add(key,inv)
    if inv and inv.valid and #inv>0 and inv.index and not used[inv.index] then
      result[#result+1]={role=key,inv=inv,id=inv.index}
      used[inv.index]=true
    end
  end
  local I=defines.inventory
  if e.type=="assembling-machine" or e.type=="furnace" or e.type=="rocket-silo" then
    add("input",e.get_inventory(I.crafter_input))
    add("output",e.get_inventory(I.crafter_output))
    add("modules",e.get_module_inventory())
    add("trash",e.get_inventory(I.crafter_trash))
  elseif storage_types[e.type] then
    add("storage",e.get_inventory(e.type=="cargo-wagon" and I.cargo_wagon or e.type=="cargo-landing-pad" and I.cargo_landing_pad_main or e.type=="linked-container" and I.linked_container_main or I.chest))
    if e.type=="logistic-container" then add("trash",e.get_inventory(I.logistic_container_trash)) end
    if e.type=="cargo-landing-pad" then add("trash",e.get_inventory(I.cargo_landing_pad_trash)) end
  elseif e.type=="roboport" then
    add("robots",e.get_inventory(I.roboport_robot))
    add("repair",e.get_inventory(I.roboport_material))
  elseif e.type=="agricultural-tower" then
    add("input",e.get_inventory(I.agricultural_tower_input))
    add("output",e.get_inventory(I.agricultural_tower_output))
    add("modules",e.get_module_inventory())
  elseif e.type=="asteroid-collector" then add("output",e.get_inventory(I.asteroid_collector_output))
  elseif e.type=="space-platform-hub" then
    add("storage",e.get_inventory(I.hub_main))
    add("trash",e.get_inventory(I.hub_trash))
  elseif e.type=="infinity-cargo-wagon" then add("storage",e.get_inventory(I.cargo_wagon))
  elseif e.type=="artillery-wagon" then add("ammo",e.get_inventory(I.artillery_wagon_ammo))
  elseif e.type=="artillery-turret" then add("ammo",e.get_inventory(I.artillery_turret_ammo))
  elseif e.type=="spider-vehicle" then
    add("storage",e.get_inventory(I.spider_trunk))
    add("ammo",e.get_inventory(I.spider_ammo))
    add("trash",e.get_inventory(I.spider_trash))
  elseif e.type=="lab" then
    add("input",e.get_inventory(I.lab_input))
    add("modules",e.get_module_inventory())
    add("trash",e.get_inventory(I.lab_trash))
  elseif e.type=="beacon" or e.type=="mining-drill" then
    add("modules",e.get_module_inventory())
  elseif e.type=="ammo-turret" then add("ammo",e.get_inventory(I.turret_ammo))
  elseif e.type=="car" then add("storage",e.get_inventory(I.car_trunk)); add("ammo",e.get_inventory(I.car_ammo)) end
  add("fuel",e.get_fuel_inventory())
  add("waste",e.get_burnt_result_inventory())
  return result
end
local function fill_orders(p,lookup,plans,field)
  for _,row in pairs(plans or {}) do
    for _,at in pairs(row.items.in_inventory or {}) do
      local inv=lookup[at.inventory]
      if inv and at.stack<inv.size then
        local index=at.stack+1
        local s=inv.slots[tostring(index)] or {id=row.id.name,name=item(p,row.id.name),quality=row.id.quality}
        s[field]=(s[field] or 0)+(at.count or 1)
        inv.slots[tostring(index)]=s
      end
    end
  end
end
local function inventory_info(p,e)
  local out,lookup={},{}
  local budget=96
  for _,v in ipairs(inventories(e)) do
    local inv=v.inv
    local d={role=v.role,id=v.id,size=math.min(#inv,budget),total=#inv,slots={}}
    if d.size>0 then
      for i=1,d.size do
        local s=inv[i]
        if s.valid_for_read then
          d.slots[tostring(i)]={id=s.name,name=item(p,s.name),count=s.count,quality=s.quality.name}
        end
      end
      if inv.supports_bar() then d.bar=inv.get_bar() end
      budget=budget-d.size
      out[#out+1]=d
      lookup[v.id]=d
    end
  end
  local proxy=prop(e,"item_request_proxy")
  if proxy then
    fill_orders(p,lookup,proxy.insert_plan,"order")
    fill_orders(p,lookup,proxy.removal_plan,"remove")
  end
  return out
end

-- Empty crafting slots still have an expected ingredient or product.
-- Recipe fluid entries do not occupy item inventory slots.
local function slot_item(e,v,index)
  if v.stack.valid_for_read then return v.stack.name,v.stack.quality.name end
  if v.pending then return v.pending.name,v.pending.quality end
  if v.inv.supports_filters() then
    local f=v.inv.get_filter(index)
    if f and f.name then return f.name,f.quality end
  end
  if (v.role~="input" and v.role~="output") or
      (e.type~="assembling-machine" and e.type~="furnace" and e.type~="rocket-silo") then return end
  local recipe,q=e.get_recipe()
  if not recipe then return end
  for _,entry in ipairs(v.role=="input" and recipe.ingredients or recipe.products) do
    if (entry.type or "item")=="item" then
      index=index-1
      if index==0 then return entry.name,q and q.name end
    end
  end
end

function Station.channel(p,cmd)
  if not current or current.token~=cmd.token or not visible(p,current.entity) or p.opened or
      not p.is_cursor_empty() then return {error="changed"} end
  return Networks.read(p,cmd,current.entity)
end
function Station.stock(p,cmd)
  if not current or current.token~=cmd.token or not visible(p,current.entity) or p.opened or
      not p.is_cursor_empty() then return {error="changed"} end
  local e=current.entity
  local v=slot_context(e,cmd.slot,cmd.page)
  if not v then return {error="changed"} end
  local id,q=slot_item(e,v,cmd.page)
  if cmd.id and not v.stack.valid_for_read and not v.pending then
    if not prototypes.item[cmd.id] then return {error="invalid"} end
    id,q=cmd.id,"normal"
  end
  if not id then return {empty=true} end
  local row=Networks.stock(p,e.position,id,q)
  row.name=item(p,id)
  row.id=id
  return row
end

local flags={"circuit_enable_disable","circuit_set_recipe","circuit_read_contents","include_in_crafting",
  "circuit_read_ingredients","circuit_read_recipe_finished","circuit_read_working","read_contents",
  "read_empty_slots","circuit_read_hand_contents","circuit_set_filters","circuit_set_stack_size",
  "circuit_read_resources","read_logistics","read_robot_stats","set_requests","read_charge","include_hands","read_content",
  "enable_harvesting_condition","enable_planting_condition","set_ignore_unlisted_targets",
  "circuit_condition_enabled","use_colors","read_fuel","read_temperature","read_ammo","set_filter",
  "read_from_train","read_stopped_train","read_trains_count","send_to_train","set_priority","set_trains_limit",
  "read_signal","close_signal","open_gate","read_sensor","set_input_side","set_output_side",
  "read_research_cost","read_technology_level","set_research","enabled","read_launched","read_damage_taken",
  "read_moving_from","read_moving_to","read_speed","send_to_platform","set_priority_list","circuit_read_transfers"}
local function prototype(kind,id)
  local map=kind=="item" and prototypes.item or kind=="virtual" and prototypes.virtual_signal or kind=="fluid" and prototypes.fluid
  return map and map[id]
end
local function signal(p,s)
  if not s or not s.name then return nil end
  local kind=s.type or "item"
  return {id=s.name,kind=kind,quality=s.quality,name=(label(p,kind,s.name,prototype(kind,s.name)))}
end
-- Use numeric fields from a closed list. A logistic condition and a wired
-- condition can be active at the same time and must never overwrite each other.
local conditions={[0]="circuit_condition","logistic_condition","harvesting_condition","planting_condition",
  "input_left_condition","input_right_condition","output_left_condition","output_right_condition",
  "ignore_unlisted_targets_condition"}
local function condition_info(p,cb,index)
  local test=prop(cb,conditions[index])
  if not test then return end
  return {index=index,left=signal(p,test.first_signal),right=signal(p,test.second_signal),
    op=test.comparator or "<",value=test.constant or 0,met=test.fulfilled}
end
local function circuit_info(p,e)
  local kind,pr=entity_type(e)
  local d={flags={},red=0,green=0,signals={},extra={}}
  for _,color in ipairs({"red","green"}) do
    local wire=defines.wire_connector_id["circuit_"..color]
    local ok,c=pcall(e.get_wire_connector,wire,false)
    if ok and c and c.connection_count>0 then
      d[color]=c.connection_count
      d[color.."Id"]=c.network_id
      local got,values=pcall(e.get_signals,wire)
      if got and values then
        for _,v in pairs(values) do
          local s=signal(p,v.signal)
          if s and #d.signals<18 then
            s.color=color
            s.count=v.count
            d.signals[#d.signals+1]=s
          end
        end
      end
    end
  end
  local cb=e.get_control_behavior()
  if not cb then
    d.setup=Devices.can_wire(kind)
    d.circuit=d.setup or false
    if Devices.can_connect(kind) then d.logistic={enabled=false} end
    return d
  end
  d.input=prop(cb,"input_networks")
  d.output=prop(cb,"output_networks")
  local enabled=prop(cb,"connect_to_logistic_network")
  if type(enabled)=="boolean" then
    local net=p.force.find_logistic_network_by_position(e.position,e.surface)
    local platform=e.surface.platform
    d.logistic={enabled=enabled,test=condition_info(p,cb,1),id=net and net.network_id,
      title=net and net.custom_name,platform=platform and platform.name}
  end
  d.settings=Devices.circuit(p,cb)
  for _,key in ipairs(flags) do
    local value=prop(cb,key)
    if type(value)=="boolean" then d.flags[key]=value end
  end
  if not prop(pr,"burner_prototype") then d.flags.read_fuel=nil end
  if kind=="electric-turret" then d.flags.read_ammo=nil end
  if kind=="rail-chain-signal" then d.flags.close_signal=nil end
  if kind=="logistic-container" and pr.logistic_mode~="requester" and pr.logistic_mode~="buffer" then
    d.flags.set_requests=nil
  end
  if kind~="rail-chain-signal" then d.test=condition_info(p,cb,0) end
  for i=2,#conditions do
    local test=condition_info(p,cb,i)
    if test then d.extra[conditions[i]]=test end
  end
  d.circuit=not not (d.input or d.output or d.test or next(d.flags) or next(d.settings))
  return d
end

local function describe(p,e)
  local kind,pr=entity_type(e)
  local ghost=e.type=="entity-ghost"
  local info={token=current.token,id=pr.name,title=(label(p,"entity",pr.name,pr)),kind=kind,ghost=ghost,
    status=health_names[prop(e,"status")],x=e.position.x,y=e.position.y,
    network=circuit_info(p,e),inventories=inventory_info(p,e),
    logic=Logic.read(p,e,kind,pr,current),
    logistics=Requests.read(p,e,current),device=Devices.read(p,e,kind,pr,ghost)}
  if info.status=="no_power" and not prop(e,"electric_network_id") then
    info.status="not_plugged_in_electric_network"
  end
  if info.status then
    local text,ready=Labels.label(p,"status",info.status,{"entity-status."..info.status:gsub("_","-")})
    if ready and text~=info.status then info.statusLabel=text end
  end
  if not ghost and (kind=="locomotive" or kind:find("%-wagon$")) and e.train then
    info.trainId=e.train.id
  elseif not ghost and kind=="train-stop" then
    local stopped=e.get_stopped_train()
    info.stoppedTrain=stopped and stopped.id
  end
  if kind=="electric-pole" and not ghost then
    info.power=Power.read(p,e,current)
  elseif kind=="assembling-machine" or kind=="furnace" or kind=="rocket-silo" then
    local r,quality=e.get_recipe()
    info.editable=kind=="assembling-machine" and not pr.fixed_recipe and not e.recipe_locked
    if not ghost then info.progress=e.crafting_progress end
    if r then
      info.recipe={id=r.name,name=(label(p,"recipe",r.name,r)),quality=quality and quality.name,
        time=r.energy,inputs={},outputs={}}
      for _,k in ipairs({"ingredients","products"}) do
        local dest=k=="ingredients" and info.recipe.inputs or info.recipe.outputs
        for _,v in ipairs(r[k]) do
          if #dest<20 then
            local kind=v.type or "item"
            dest[#dest+1]={id=v.name,name=(label(p,kind,v.name,prototype(kind,v.name))),
              kind=kind,count=v.amount or v.amount_min or 1}
          end
        end
      end
    end
  end
  Slots.inventory(p,e,info)
  if Labels.waiting() then info.labelsPending=true end
  return info
end
local function set_recipe(e,p,id)
  local r=type(id)=="string" and p.force.recipes[id]
  if not recipe_ok(e,r) then return "invalid" end
  local before,q=e.get_recipe()
  if before and before.name==id then return end
  -- Never discard ingredients or return them to the remote character. Let
  -- the vanilla panel handle changes requiring item/quality/fluid migration.
  if e.type=="entity-ghost" then
    if next(e.item_requests) then return "busy" end
  elseif e.crafting_progress>0 or e.item_request_proxy or next(e.get_fluid_contents()) then return "busy" end
  for _,slot in ipairs(inventories(e)) do
    if not slot.inv.is_empty() then return "busy" end
  end
  e.set_recipe(r,q and q.name or nil)
  local after=e.get_recipe()
  if not after or after.name~=id then return "invalid" end
end
-- A remote inventory operation only adds/removes a construction-robot
-- request. Do not move, create, or delete physical items. Keep other orders,
-- including orders for grids and other slots of the same prototype.
local function amend(plan,inv,slot,order)
  local changed=false
  for i=#plan,1,-1 do
    local row=plan[i]
    local positions=row.items.in_inventory or {}
    for j=#positions,1,-1 do
      local at=positions[j]
      if at.inventory==inv and at.stack==slot-1 then
        table.remove(positions,j)
        changed=true
      end
    end
    if #positions==0 and (row.items.grid_count or 0)==0 then table.remove(plan,i) end
  end
  if order then
    local found
    for _,row in ipairs(plan) do
      if row.id.name==order.name and (row.id.quality or "normal")==order.quality then found=row; break end
    end
    if not found then
      found={id={name=order.name,quality=order.quality},items={in_inventory={}}}
      plan[#plan+1]=found
    end
    local positions=found.items.in_inventory or {}
    found.items.in_inventory=positions
    positions[#positions+1]={inventory=inv,stack=slot-1,count=order.count}
    changed=true
  end
  return changed
end
local function slot_action(p,e,cmd)
  if not p.is_cursor_empty() then return "invalid" end
  local v=slot_context(e,cmd.slot,cmd.page)
  if not v then return "invalid" end
  if v.pending and cmd.mode~="cancel" then return "pendingSlot" end
  local inv,role,stack=v.inv,v.role,v.stack
  local proxy,plan,removal=v.proxy,v.plan,v.removal
  local give,take
  if cmd.mode=="supply" or cmd.mode=="one" or cmd.mode=="amount" then
    local pr=type(cmd.id)=="string" and prototypes.item[cmd.id]
    if not pr or pr.hidden or stack.valid_for_read then return "changed" end
    if v.locked then return "lockedSlot" end
    if role=="output" or role=="trash" or role=="waste" then return "slot" end
    local limit=slot_limit(v,pr)
    if limit<1 then return "slot" end
    local count=cmd.mode=="one" and 1 or limit
    if cmd.mode=="amount" then count=cmd.value end
    if not integer(count,1,limit) then return role=="modules" and "moduleLimit" or "invalid" end
    if not stack.can_set_stack{name=cmd.id,count=count} then return "slot" end
    give={name=pr.name,quality="normal",count=count}
  elseif cmd.mode=="remove" then
    if not stack.valid_for_read or stack.name~=cmd.id then return "changed" end
    take={name=stack.name,quality=stack.quality.name,count=stack.count}
  elseif cmd.mode~="cancel" then return "invalid" end
  local in_changed=amend(plan,inv.index,cmd.page,give)
  local out_changed=amend(removal,inv.index,cmd.page,take)
  if not in_changed and not out_changed then return "changed" end
  if proxy then
    if #plan==0 and #removal==0 then proxy.destroy()
    else
      if in_changed then proxy.insert_plan=plan end
      if out_changed and proxy.valid then proxy.removal_plan=removal end
    end
  else
    local created=e.surface.create_entity{name="item-request-proxy",position=e.position,
      target=e,force=p.force,modules=plan,removal_plan=removal}
    if not created then return "slot" end
  end
end
local function edit_circuit(e,cmd)
  local cb=e.get_control_behavior()
  if not cb then return "wire" end
  if cmd.action=="flag" then
    if type(cmd.on)~="boolean" then return "invalid" end
    if cmd.mode=="input_networks" or cmd.mode=="output_networks" then
      local channels=prop(cb,cmd.mode)
      if not channels or (cmd.id~="red" and cmd.id~="green") then return "invalid" end
      channels[cmd.id]=cmd.on
      cb[cmd.mode]=channels
      return
    end
    if cmd.id=="connect_to_logistic_network" then
      if type(prop(cb,"connect_to_logistic_network"))~="boolean" then return "invalid" end
      cb.connect_to_logistic_network=cmd.on
      return
    end
    for _,key in ipairs(flags) do
      if key==cmd.id and type(prop(cb,key))=="boolean" and type(cmd.on)=="boolean" then
        cb[key]=cmd.on
        return
      end
    end
    return "invalid"
  end
  local field=conditions[cmd.slot or 0]
  if not field then return "invalid" end
  local test=prop(cb,field)
  if not test then return "invalid" end
  if field=="logistic_condition" and not cb.connect_to_logistic_network then return "changed" end
  if cmd.action=="condition" then
    local valid={["<"]=true,[">"]=true,["="]=true,["≥"]=true,["≤"]=true,["≠"]=true}
    if not valid[cmd.mode] or not integer(cmd.value,-2147483648,2147483647) then return "invalid" end
    test.comparator=cmd.mode
    if cmd.code=="signal" then
      if not test.second_signal then return "invalid" end
    else
      test.constant=cmd.value
      test.second_signal=nil
    end
  elseif cmd.action=="signal" then
    if type(cmd.id)~="string" or not prototype(cmd.code,cmd.id) then return "invalid" end
    if field=="logistic_condition" and cmd.code~="item" then return "invalid" end
    local s={name=cmd.id,type=cmd.code}
    if cmd.mode=="left" then
      test.first_signal=s
      if cmd.on==true then
        if not integer(cmd.value,-2147483648,2147483647) or test.second_signal then return "changed" end
        test.constant=cmd.value
      end
    elseif cmd.mode=="right" then test.second_signal=s; test.constant=nil
    else return "invalid" end
  else return "invalid" end
  test.fulfilled=nil
  cb[field]=test
end

function Station.reset() current=nil end
function Station.handle(p,cmd)
  if p.opened~=nil or not p.is_cursor_empty() then return {error="changed"} end
  if cmd.action=="inspect" then
    -- Empty map taps leave the open editor and its pending logistics slots valid.
    local pos=Camera.input(p,cmd)
    if not pos or not p.force.is_chunk_visible(p.surface,{math.floor(pos.x/32),math.floor(pos.y/32)}) then return {miss=true} end
    p.update_selected_entity(pos)
    local e=p.selected
    if not visible(p,e) and cmd.world then
      for _,v in pairs(p.surface.find_entities_filtered{position=pos,force=p.force}) do
        if visible(p,v) and v.prototype.selectable_in_game then e=v; break end
      end
    end
    if not visible(p,e) or (e.type~="entity-ghost" and not e.prototype.selectable_in_game) then return {miss=true} end
    if current and current.entity==e and current.token==cmd.token then return {miss=true} end
    serial=serial%2147483646+1
    current={entity=e,token=serial}
    return describe(p,e)
  end
  if not current or current.token~=cmd.token then return {error="changed"} end
  if not visible(p,current.entity) then
    current=nil
    return {error="changed"}
  end
  local e=current.entity
  local failure,moved
  if cmd.action=="native" then
    p.opened=e
    current=nil
    return {native=true}
  elseif cmd.action=="choices" then return choices(p,e,cmd)
  elseif cmd.action=="logistics" then failure=Requests.edit(e,current,cmd)
  elseif cmd.action=="device" and cmd.mode=="arm" then
    local kind,pr=entity_type(e)
    if kind~="inserter" then return {error="invalid"} end
    failure=Arms.edit(p,e,pr,cmd)
  elseif cmd.action=="device" and cmd.mode=="collect" then
    failure,moved=Collection.mark(p,e,cmd)
  elseif cmd.action=="device" and cmd.mode=="logic" then
    local kind,pr=entity_type(e)
    failure=Logic.edit(p,e,kind,pr,current,cmd)
  elseif cmd.action=="device" then failure=Devices.edit(p,e,cmd,entity_type(e))
  elseif cmd.action=="recipe" then failure=set_recipe(e,p,cmd.id)
  elseif cmd.action=="slot" then failure=slot_action(p,e,cmd)
  elseif cmd.action=="read" then
    if cmd.mode=="power" and (e.type~="electric-pole" or not Power.period(current,cmd.slot)) then
      failure="invalid"
    end
  else failure=edit_circuit(e,cmd) end
  local snapshot=describe(p,e)
  snapshot.collected=moved
  snapshot.error=failure
  return snapshot
end
return Station
