-- The engine owns placement, clearance, settings paste and the undo group.
-- can_build_from_cursor alone also accepts an entirely obstructed Shift paste.
-- Count the synchronous events from this call, not the size of the undo stack
-- (which stops growing after 100 actions).
local Catalog=require("catalog")
local Placement={}
local active,serial=nil,0
script.on_event(defines.events.on_built_entity,function(e)
  if active and active.player==e.player_index then active.placed=active.placed+1 end
end)
script.on_event(defines.events.on_blueprint_settings_pasted,function(e)
  if active and active.player==e.player_index then active.matched=active.matched+1 end
end)

local function shares(a,b)
  for layer in pairs(a) do if b[layer] then return true end end
  return false
end

-- Only diagnose failed placements. Never clear an area from a guessed
-- footprint. Rotated rail shapes and signals are decided by the game.
local function obstacle(surface,force,pr,at,dir,info)
  local check={name=pr.name,position=at,direction=dir,force=force,
    build_check_type=defines.build_check_type.blueprint_ghost}
  if surface.can_place_entity(check) then return end
  local box=pr.collision_box
  local l,t,r,b=box.left_top.x,box.left_top.y,box.right_bottom.x,box.right_bottom.y
  if dir==4 then l,t,r,b=-b,l,-t,r
  elseif dir==8 then l,t,r,b=-r,-b,-l,-t
  elseif dir==12 then l,t,r,b=t,-r,b,-l end
  l,t,r,b=at.x+l,at.y+t,at.x+r,at.y+b
  local area={{l,t},{r,b}}
  local layers=pr.collision_mask.layers
  local nearby=surface.find_entities_filtered{area=area,limit=64}
  for _,e in pairs(nearby) do
    local other=e.type=="entity-ghost" and e.ghost_prototype or e.prototype
    if other.name==pr.name and e.force==force and e.position.x==at.x and e.position.y==at.y
        and (not pr.type:find("rail") or e.direction==dir) then
      return
    end
  end
  local blocked=false
  for _,e in pairs(nearby) do
    local ghost=e.type=="entity-ghost"
    local other=ghost and e.ghost_prototype or e.prototype
    if e.type~="tile-ghost" and e.type~="resource" and e.type~="item-entity" and
        not e.to_be_deconstructed() and shares(layers,other.collision_mask.layers) then
      if e.type=="tree" then info.tree=true
      elseif e.type=="cliff" then
        info.cliff=true
        local tech=force.technologies["cliff-explosives"]
        if tech and not tech.researched then info.lockedCliff=true end
      elseif e.type=="simple-entity" and e.force.name=="neutral" then info.rock=true
      elseif not info.object then
        info.object=other.name
        info.ghost=ghost
      end
      blocked=true
    end
  end
  if blocked then return true end
  -- Unconnected signals can fail an individual check until their rail is
  -- built. Report a terrain conflict only for an actual colliding tile.
  if (r-l)*(b-t)<=256 then
    for x=math.floor(l),math.ceil(r)-1 do
      for y=math.floor(t),math.ceil(b)-1 do
        local tile=surface.get_tile(x,y)
        if shares(layers,tile.prototype.collision_mask.layers) then
          info.terrain=tile.name
          return true
        end
      end
    end
  end
end

local function explain(p,d,pos)
  local surface,force=p.surface,p.force
  local info,seen={marks={}},{}
  for i,v in ipairs(d.parts) do
    local at={x=pos.x+v[2],y=pos.y+v[3]}
    local cx,cy=math.floor(at.x/32),math.floor(at.y/32)
    local key=cx*65536+cy
    if seen[key]==nil then
      seen[key]=force.is_chunk_charted(surface,{cx,cy}) and force.is_chunk_visible(surface,{cx,cy})
    end
    local kind=d.types[v[1]]
    local blocked
    if not seen[key] then
      info.fog=true
    elseif kind[2]~="tile" then
      blocked=obstacle(surface,force,prototypes.entity[kind[1]],at,v[4],info)
    end
    if blocked and #info.marks<256 then info.marks[#info.marks+1]=i end
  end
  return info
end

local function names(p,offer)
  local label={}
  for _,kind in ipairs{"entity","tile"} do
    local name=offer[kind]
    if name then
      local text,ready=Catalog.label(p,kind,name,prototypes[kind][name].localised_name)
      label[kind]=text
      if not ready then label.waiting=true end
    end
  end
  return label
end

function Placement.label(p,d,id)
  if not d.offer or d.offer.id~=id then return {error="changed"} end
  return names(p,d.offer)
end

local function declined(p,d,pos,retry)
  local info=explain(p,d,pos)
  local offer={x=pos.x,y=pos.y,entity=info.object,tile=info.terrain}
  local reply={blocked=info,attempted=retry,names=names(p,offer)}
  if not retry then
    serial=serial%2147483646+1
    offer.id=serial
    d.offer=offer
    reply.retry=serial
  end
  return reply
end

function Placement.apply(p,d,pos,cmd)
  local retry=cmd.on==true
  local offer=d.offer
  d.offer=nil
  if retry and (not offer or cmd.gesture~=offer.id or offer.x~=pos.x or offer.y~=pos.y) then
    return {blocked={stale=true}}
  end
  local chunk={math.floor(pos.x/32),math.floor(pos.y/32)}
  if not p.force.is_chunk_charted(p.surface,chunk) then return {blocked={unexplored=true}} end
  local args={position=pos,direction=d.dir,skip_fog_of_war=false,
    build_mode=retry and defines.build_mode.forced or defines.build_mode.normal}
  if not p.can_build_from_cursor(args) then return declined(p,d,pos,retry) end
  local counts={player=p.index,placed=0,matched=0}
  active=counts
  local ok,err=pcall(p.build_from_cursor,args)
  active=nil
  if not ok then
    log("FactoryPad blueprint: "..tostring(err))
    return {blocked={refused=true}}
  end
  if counts.placed==0 and counts.matched<#d.parts then return declined(p,d,pos,retry) end
  return {done=true,mode="blueprint",placed=counts.placed,matched=counts.matched,total=#d.parts,
    skipped=math.max(0,#d.parts-counts.placed-counts.matched)}
end
return Placement
