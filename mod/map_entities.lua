-- Compact optional details for the close map. Positions of rail ends are
-- relative to the actual rail centre, not its footprint or collision box.
local Map={}
local Frames=require("frames")
local Guides=require("guides")
local signal,chain=defines.signal_state,defines.chain_signal_state
local lamp={
  [signal.open]="green",[signal.closed]="red",[signal.reserved]="yellow",
  [signal.reserved_by_circuit_network]="red"
}
local chain_lamp={
  [chain.all_open]="green",[chain.none_open]="red",[chain.partially_open]="blue",[chain.none]="off"
}
local function light(e)
  if e.type=="rail-chain-signal" then return chain_lamp[e.chain_signal_state] or "off" end
  if e.type=="rail-signal" then return lamp[e.signal_state] or "off" end
  return "off"
end
local function round(x) return math.floor(x*64+.5) end
local function poleInfo(e,ghost)
  local pr=ghost and e.ghost_prototype or e.prototype
  local cover=Guides.describe(pr,e.quality.name)
  if not cover then return end
  local terminal=e.get_wire_connector(defines.wire_connector_id.pole_copper,false)
  if terminal and terminal.connection_count>0 then cover.used=terminal.connection_count end
  return cover
end
-- A close view can be narrower than one logistics link. Send centres only,
-- without asking the browser to fetch full off-screen map chunks.
function Map.ports(p,tl,br)
  local rows={}
  local x,y=(tl.x+br.x)/2,(tl.y+br.y)/2
  local w,h=math.min(720,x-tl.x+96),math.min(720,y-tl.y+96)
  for _,filter in ipairs({"type","ghost_type"}) do
    local args={area={{x-w,y-h},{x+w,y+h}},force=p.force,limit=512}
    args[filter]="roboport"
    for _,e in pairs(p.surface.find_entities_filtered(args)) do
      local pos=e.position
      if p.force.is_chunk_visible(p.surface,{math.floor(pos.x/32),math.floor(pos.y/32)})
        and not e.to_be_deconstructed() then
        local pr=filter=="type" and e.prototype or e.ghost_prototype
        local r=pr.logistic_parameters
        rows[#rows+1]={pos.x,pos.y,math.max(r.logistic_radius,r.logistics_connection_distance or 0)}
      end
    end
  end
  return rows
end
function Map.marks(p,cx,cy,showPoles)
  local x,y=cx*32,cy*32
  local markers={}
  for _,e in pairs(p.surface.find_entities_filtered{area={{x,y},{x+32,y+32}},
      type={"rail-signal","rail-chain-signal","locomotive","cargo-wagon","fluid-wagon",
        "artillery-wagon","infinity-cargo-wagon","train-stop"},force=p.force,limit=280}) do
    local pos=e.position
    if pos.x>=x and pos.y>=y and pos.x<x+32 and pos.y<y+32 then
      if e.type=="locomotive" or e.type:find("wagon") then
        if e.train then
          markers[#markers+1]={round(pos.x-x),round(pos.y-y),"train",e.train.id,e.orientation,
            e.name,e.type,Frames.has(e.prototype)}
        end
      elseif e.type=="train-stop" then
        markers[#markers+1]={round(pos.x-x),round(pos.y-y),"stop",e.direction}
      else
        markers[#markers+1]={round(pos.x-x),round(pos.y-y),light(e),e.type=="rail-chain-signal"}
      end
    end
  end
  if showPoles then
    for _,filter in ipairs({"type","ghost_type"}) do
      local args={area={{x,y},{x+32,y+32}},force=p.force,limit=128}
      args[filter]="electric-pole"
      for _,e in pairs(p.surface.find_entities_filtered(args)) do
        local pos=e.position
        if pos.x>=x and pos.y>=y and pos.x<x+32 and pos.y<y+32 and not e.to_be_deconstructed() then
          local ghost=filter=="ghost_type"
          local pr=ghost and e.ghost_prototype or e.prototype
          local ok,c=pcall(poleInfo,e,ghost)
          if ok and c then markers[#markers+1]={round(pos.x-x),round(pos.y-y),"pole",pr.name,pr.tile_width,c} end
        end
      end
    end
  end
  return #markers>0 and markers or nil
end

local pi=defines.inventory
local slots={container=pi.chest,["logistic-container"]=pi.chest,["infinity-container"]=pi.chest,
  ["linked-container"]=pi.linked_container_main,["cargo-wagon"]=pi.cargo_wagon,
  ["infinity-cargo-wagon"]=pi.cargo_wagon,["cargo-landing-pad"]=pi.cargo_landing_pad_main,
  ["space-platform-hub"]=pi.hub_main,["asteroid-collector"]=pi.asteroid_collector_output,
  ["agricultural-tower"]=pi.agricultural_tower_output,["ammo-turret"]=pi.turret_ammo,
  ["artillery-turret"]=pi.artillery_turret_ammo,["artillery-wagon"]=pi.artillery_wagon_ammo,
  ["car"]=pi.car_trunk,["spider-vehicle"]=pi.spider_trunk,lab=pi.lab_input,beacon=pi.beacon_modules,
  roboport=pi.roboport_robot}
local fluids={pipe=true,["pipe-to-ground"]=true,pump=true,["storage-tank"]=true,["fluid-wagon"]=true}
local function icons(e,t,ghost)
  if t=="assembling-machine" or t=="furnace" or t=="rocket-silo" then
    local r=e.get_recipe()
    if r then
      local product=r.prototype.main_product or r.products[1]
      return {{product and product.name or r.name,product and product.type or "recipe"}}
    elseif not ghost then
      local inv=e.get_output_inventory()
      if inv and not inv.is_empty() then
        local v=inv.get_contents()[1]
        if v then return {{v.name,"item",v.count}} end
      end
    end
  elseif t=="inserter" then
    local a={}
    if not ghost then
      local held=e.held_stack
      if held and held.valid_for_read then a[1]={held.name,"item",held.count} end
    end
    if e.use_filters then
      for i=1,math.min(4,e.filter_slot_count) do
        local f=e.get_filter(i)
        if f then a[#a+1]={f.name,"item"} end
      end
    end
    return #a>0 and a or nil
  elseif not ghost then
    if slots[t] then
      local inv=e.get_inventory(slots[t])
      if not inv or inv.is_empty() then return end
      local a={}
      for _,v in ipairs(inv.get_contents()) do
        if #a==4 then break end
        a[#a+1]={v.name,"item",v.count}
      end
      return a
    elseif fluids[t] then
      local f=e.fluids_count>0 and e.get_fluid(1)
      if f then return {{f.name,"fluid",math.floor(f.amount+.5)}} end
    elseif t=="mining-drill" then
      local target=e.mining_target
      if target and target.valid then return {{target.name,"resource"}} end
    elseif t=="locomotive" or t=="boiler" or t=="burner-generator" then
      local fuel=e.burner and e.burner.currently_burning
      if fuel then return {{fuel.name,"item"}} end
    end
  end
end
local rolling={locomotive=true,["cargo-wagon"]=true,["infinity-cargo-wagon"]=true,
  ["fluid-wagon"]=true,["artillery-wagon"]=true}
local rail={}
for _,name in ipairs{"straight-rail","curved-rail-a","curved-rail-b","half-diagonal-rail",
    "legacy-straight-rail","legacy-curved-rail","rail-ramp","elevated-straight-rail",
    "elevated-half-diagonal-rail","elevated-curved-rail-a","elevated-curved-rail-b"} do rail[name]=true end
local function ends(e)
  local p=e.position
  local a=e.get_rail_end(defines.rail_direction.front).location
  local b=e.get_rail_end(defines.rail_direction.back).location
  return {a.position.x-p.x,a.position.y-p.y,a.direction,b.position.x-p.x,b.position.y-p.y,b.direction}
end
local function mask(e)
  local bits=0
  for _,link in pairs(e.get_fluid_box_pipe_connections(1) or {}) do
    if link.target and link.connection_type~="underground" then
      local a,b=link.position,link.target_position
      local bit=b.x>a.x and 2 or b.x<a.x and 8 or b.y>a.y and 4 or 1
      if bit32.band(bits,bit)==0 then bits=bits+bit end
    end
  end
  return bits
end
local function meta(e,t,ghost)
  if t=="cliff" and not ghost then
    return {cliff=e.cliff_orientation}
  elseif (t=="tree" or t=="plant") and not ghost then
    return {tree=(e.graphics_variation-1)%16}
  elseif t=="transport-belt" then
    local shape=e.belt_shape
    if shape=="left" then return {bend=-1} end
    if shape=="right" then return {bend=1} end
  elseif t=="underground-belt" or t=="linked-belt" then
    local kind=t=="underground-belt" and e.belt_to_ground_type or e.linked_belt_type
    return {out=kind=="output" and 1 or 0}
  elseif t=="loader" or t=="loader-1x1" then return {out=e.loader_type=="output" and 1 or 0}
  elseif t=="pipe" and not ghost then return {mask=mask(e)}
  elseif rail[t] then return {ends=ends(e)}
  elseif t=="rail-signal" or t=="rail-chain-signal" then return {signal=light(e)}
  elseif rolling[t] then
    local c=e.color
    local r={angle=math.floor(e.orientation*4096+.5)/4096}
    if c then r.color={math.floor(c.r*255),math.floor(c.g*255),math.floor(c.b*255)} end
    if not ghost then
      local train=e.train
      r.car=e.unit_number
      r.train=train and train.id
      local front=train and train.valid and train.front_end
      local track=front and front.valid and front.rail
      r.upper=track and track.type:find("^elevated")~=nil or nil
    end
    return r
  elseif t=="electric-pole" then
    return {cover=poleInfo(e,ghost)}
  elseif t=="roboport" or t=="beacon" then
    return {cover=Guides.describe(ghost and e.ghost_prototype or e.prototype,e.quality.name)}
  elseif t=="inserter" and not ghost then
    local h,p=e.held_stack_position,e.position
    return {arm={round(h.x-p.x),round(h.y-p.y)}}
  elseif t=="fish" or t=="logistic-robot" or t=="construction-robot" then
    return {angle=math.floor(e.orientation*32+.5)/32}
  end
end
-- Some modded and ghost prototypes do not expose the same runtime fields.
-- Missing optional geometry must never discard a whole chunk of machines.
function Map.details(e,t,ghost,alt,own)
  local ok,m=pcall(meta,e,t,ghost)
  if not ok then m=nil end
  if m and m.cover and not own then return end
  if alt then
    local valid,a=pcall(icons,e,t,ghost)
    if valid and a then m=m or {};m.alt=a end
    if t~="tile" and t~="resource" and t~="tree" and t~="simple-entity" then
      local success,io,mirror,drill=pcall(Guides.placedPorts,e,ghost,ghost and e.ghost_prototype or e.prototype)
      if success and io then m=m or {};m.io=io;m.mirror=mirror;m.drill=drill end
    end
  end
  return m
end
local poles={["small-electric-pole"]=1,["medium-electric-pole"]=2,["big-electric-pole"]=3,
  substation=4}
function Map.pin(e,c)
  if e.type=="electric-pole" or (e.type=="entity-ghost" and e.ghost_type=="electric-pole") then
    local pr=e.type=="entity-ghost" and e.ghost_prototype or e.prototype
    return poles[pr.name] or ((pr.tile_width or 1)>1 and 4 or 2)
  end
  if e.type=="power-switch" then
    if c.wire_connector_id==defines.wire_connector_id.power_switch_left_copper then return 5 end
    if c.wire_connector_id==defines.wire_connector_id.power_switch_right_copper then return 6 end
  end
  return 0
end
return Map
