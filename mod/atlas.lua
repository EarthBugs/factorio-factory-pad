-- Read the same chart as the player's own force. Never generate chunks and
-- never enumerate live entities under the fog of war.
local Atlas={}
local Camera=require("camera")
local Map=require("map_entities")
local Frames=require("frames")
local Belts=require("belt_items")
local snapshot,cache,revision,next_sweep
function Atlas.reset()
  snapshot=nil
  cache={}
  revision=0
  next_sweep=0
  Belts.reset()
end
Atlas.reset()

local function terrain(surface,cx,cy)
  local tiles,ids,row={},{},{}
  for y=cy*32,cy*32+31 do
    for x=cx*32,cx*32+31 do
      local name=surface.get_tile(x,y).name
      local key=ids[name]
      if not key then
        key=#tiles+1
        if key>255 then key=1 else tiles[key]=name end
        ids[name]=key
      end
      row[#row+1]=string.char(key)
    end
  end
  return {types=tiles,cells=helpers.encode_string(table.concat(row))}
end

local ignored={["item-request-proxy"]=true,["flying-text"]=true,["highlight-box"]=true,
  unit=true,["spider-unit"]=true,["segmented-unit"]=true,
  ["corpse"]=true,["smoke-with-trigger"]=true,["particle-source"]=true,["explosion"]=true}
local function wires(e,out)
  if #out>=180 then return end
  -- Include both sides of combinators and modded devices. Reading existing
  -- connectors must not create a circuit connection on an unwired machine.
  for _,c in pairs(e.get_wire_connectors(false) or {}) do
    local color=c.wire_type
    if (color==defines.wire_type.red or color==defines.wire_type.green or color==defines.wire_type.copper) and c.connection_count>0 then
      for _,v in pairs(c.connections) do
        if #out>=180 then return end
        local other=v.target.owner
        if other and other.valid then
          local a,b=e.position,other.position
          if (a.x<b.x or (a.x==b.x and a.y<b.y)) and e.force==other.force and
            e.force.is_chunk_visible(other.surface,{math.floor(b.x/32),math.floor(b.y/32)}) then
            out[#out+1]={a.x,a.y,b.x,b.y,color==defines.wire_type.red and 1 or color==defines.wire_type.green and 2 or 3,
              Map.pin(e,c),Map.pin(other,v.target),(e.type=="entity-ghost" or other.type=="entity-ghost") or nil}
          end
        end
      end
    end
  end
end
-- The five low bits still describe the entity. Use the upper bits for a
-- compact warning code shared with web/atlas.js. Ignore ordinary idle states.
local warning_codes={}
for key,code in pairs{
  not_plugged_in_electric_network=1,no_power=2,no_fuel=3,disabled_by_control_behavior=4,low_power=5,
  no_ammo=6,no_input_fluid=7,missing_required_fluid=7,frozen=8,pipeline_overextended=9,
  no_minable_resources=10,out_of_logistic_network=11,no_path=12,recharging_after_power_outage=13,
  not_connected_to_hub_or_pad=14,not_connected_to_rail=14,disabled_by_script=15,disabled=15,
  low_input_fluid=16,low_temperature=17
} do
  local id=defines.entity_status[key]
  if id then warning_codes[id]=code end
end
local function warning(e,st,kind)
  local code=warning_codes[st]
  if code==2 and not e.electric_network_id then return 1 end
  if code==3 and kind=="assembling-machine" and e.name=="biochamber" then return 18 end
  return code or 0
end
local function entities(p,cx,cy,data,view)
  local objects,types,connect,keys={},{},{},{}
  local x,y=cx*32,cy*32
  local status=defines.entity_status
  local found=p.surface.find_entities_filtered{area={{x-1,y-1},{x+33,y+33}},limit=1800}
  for _,e in ipairs(found) do
    local pos=e.position
    if pos.x>=x and pos.x<x+32 and pos.y>=y and pos.y<y+32 and not ignored[e.type] and
       (view.robots or (e.type~="construction-robot" and e.type~="logistic-robot")) then
      local ghost=e.type=="entity-ghost" or e.type=="tile-ghost"
      local pr=ghost and e.ghost_prototype or e.prototype
      local kind=e.type=="tile-ghost" and "tile" or pr.type
      local name=pr.name
      local id=keys[name]
      if not id then
        id=#types+1
        keys[name]=id
        types[id]={name,kind,kind=="tile" and 1 or pr.tile_width,kind=="tile" and 1 or pr.tile_height}
        if kind~="tile" and kind~="resource" and Frames.has(pr) then types[id][5]={still=true} end
        if kind=="resource" and pr.mineable_properties.required_fluid then types[id][5]=pr.resource_category end
      end
      local flags=ghost and 1 or 0
      if e.to_be_deconstructed() then flags=flags+2 end
      if kind~="resource" and kind~="tree" and kind~="simple-entity" and not ghost then
        local st=e.status
        if st==status.working then flags=flags+4
        elseif st==status.no_power or st==status.no_fuel then flags=flags+8
        elseif st==status.disabled_by_control_behavior then flags=flags+16
        elseif st==status.low_power and (kind=="assembling-machine" or kind=="furnace") and e.crafting_progress>0 and e.active then
          flags=flags+4
        end
        if e.force==p.force then
          if flags%4==0 then flags=flags+32*warning(e,st,kind) end
          wires(e,connect)
        end
      elseif ghost and kind=="electric-pole" and e.force==p.force then
        wires(e,connect)
      end
      local extra=Map.details(e,kind,ghost,view.alt and e.force==p.force,e.force==p.force)
      objects[#objects+1]={id,math.floor((pos.x-x)*64+.5),math.floor((pos.y-y)*64+.5),e.direction,flags,extra}
      if #objects>=1380 then break end
    end
  end
  data.objects=objects
  data.types=types
  data.wires=connect
  -- Compress the data, not the screen. A dense belt bus still fits in one
  -- game datagram. Different chunk pages are fetched independently.
  if #objects>110 or #types>60 or (view.delta and (#objects>=12 or #connect>4)) then
    data.packed=helpers.encode_string(helpers.table_to_json({objects=objects,types=types,wires=connect}))
    data.objects=nil
    data.types=nil
    data.wires=nil
  end
end

local function new_view(p,cmd)
  local tl,br
  if cmd.world then
    tl,br=Camera.input(p,cmd,true),Camera.input(p,cmd)
  else
    tl=Camera.point(p,cmd.ax or 0,cmd.ay or 0)
    br=Camera.point(p,cmd.x or 1,cmd.y or 1)
  end
  if not tl or not br or br.x<tl.x or br.y<tl.y then return end
  local x,y=(tl.x+br.x)/64,(tl.y+br.y)/64
  local near=cmd.world and cmd.mode~="chart" and cmd.mode~="survey" or not cmd.world and p.zoom>=0.42
  local radius=near and 6 or 19
  local list={}
  for cy=math.max(math.floor(y)-radius,math.floor(tl.y/32)),math.min(math.floor(y)+radius,math.floor(br.y/32)) do
    for cx=math.max(math.floor(x)-radius,math.floor(tl.x/32)),math.min(math.floor(x)+radius,math.floor(br.x/32)) do
      list[#list+1]={x=cx,y=cy,d=(cx+.5-x)^2+(cy+.5-y)^2}
    end
  end
  table.sort(list,function(a,b)return a.d<b.d end)
  local known={}
  if near and cmd.action=="delta" and type(cmd.id)=="string" and #cmd.id<=250 then
    for n in cmd.id:gmatch("%d+") do known[tonumber(n)]=true end
  end
  local held=not near and p.cursor_ghost
  local item=held and held.name.place_result
  return {list=list,surface=p.surface_index,near=near,seq=cmd.gesture,full=cmd.mode=="full",
    poles=not near and (p.is_cursor_blueprint() or (item and item.type=="electric-pole")),
    tl=tl,br=br,
    known=known,delta=cmd.action=="delta",alt=cmd.on==true,robots=cmd.value==1}
end
-- Keep mobile units out of the chunk signatures. Only send current positions
-- within live radar coverage. One response replaces the previous snapshot.
local rolling={"locomotive","cargo-wagon","fluid-wagon","artillery-wagon","infinity-cargo-wagon"}
local function units(p,cmd)
  local a,b=Camera.input(p,cmd,true),Camera.input(p,cmd)
  if not cmd.world or not a or not b or b.x<a.x or b.y<a.y or b.x-a.x>1200 or b.y-a.y>1200 then return end
  local types,rows,index,live={},{},{},{}
  local budget=0
  local function visible(pos)
    local cx,cy=math.floor(pos.x/32),math.floor(pos.y/32)
    local key=cx*65536+cy
    if live[key]==nil then live[key]=p.force.is_chunk_visible(p.surface,{cx,cy}) end
    return live[key]
  end
  for _,e in ipairs(p.surface.find_entities_filtered{area={a,b},type={"unit","spider-unit","segmented-unit"},limit=1600}) do
    local pos=e.position
    if visible(pos) then
      local id=index[e.name]
      if not id then
        id=#types+1
        index[e.name]=id
        types[id]=e.name
        budget=budget+#e.name+4
      end
      rows[#rows+1]={id,e.unit_number or 0,math.floor(pos.x*64+.5),math.floor(pos.y*64+.5)}
      budget=budget+45
      if budget>44000 then break end
    end
  end
  local result={seq=cmd.gesture,surface=p.surface.name,types=types,units=rows,tick=game.tick}
  if #rows>32 then
    result.packed=helpers.encode_string(helpers.table_to_json(rows))
    result.units=nil
    budget=#result.packed+budget-#rows*45
  end
  -- Only detailed views ask for moving machine parts. Keep the per-chunk
  -- arm as a fallback in very dense factories and for older clients.
  if cmd.value==2 or cmd.value==3 then
    local function q(v) return math.floor(v*64+.5) end
    -- Chunk pages can be several ticks apart. Send the whole visible train
    -- in one sample, or keep the chunk fallback if it cannot fit.
    local area={{a.x-4,a.y-4},{b.x+4,b.y+4}}
    local cars=p.surface.find_entities_filtered{area=area,type=rolling,limit=129}
    if #cars<=128 then
      local sample={}
      for _,e in ipairs(cars) do
        local pos=e.position
        if visible(pos) then
          local pr=e.prototype
          local own=e.force==p.force
          local meta=Map.details(e,e.type,false,own and cmd.on,own)
          if not meta or not meta.car then sample=nil;break end
          local flags=e.to_be_deconstructed() and 2 or own and 32*warning(e,e.status,e.type) or 0
          sample[#sample+1]={q(pos.x),q(pos.y),e.direction,flags,meta,
            {e.name,e.type,pr.tile_width,pr.tile_height,Frames.has(pr) and {still=true} or nil}}
        end
      end
      if sample then
        local bytes=#helpers.table_to_json(sample)
        if budget+bytes<44000 then result.cars=sample;budget=budget+bytes end
      end
    end
    local arms,bots={},{}
    result.arms=arms
    -- Docking is independent of the browser's "show robots" preference.
    local ports={}
    result.ports=ports
    for _,e in ipairs(p.surface.find_entities_filtered{area={a,b},type="roboport",limit=64}) do
      local pos=e.position
      if visible(pos) and e.force==p.force then
        local bay=e.get_inventory(defines.inventory.roboport_robot)
        if bay and bay.valid then
          budget=budget+42
          if budget>44000 then break end
          ports[#ports+1]={q(pos.x),q(pos.y),bay.get_item_count()}
        end
      end
    end
    if cmd.value==3 then
      result.robots=bots
      for _,e in ipairs(p.surface.find_entities_filtered{area={a,b},type={"logistic-robot","construction-robot"},limit=180}) do
        local pos=e.position
        if visible(pos) then
          budget=budget+80+#e.name
          if budget>44000 then break end
          bots[#bots+1]={e.name,e.unit_number or 0,q(pos.x),q(pos.y),math.floor(e.orientation*16+.5)%16,
            e.type=="construction-robot" and 1 or 0,Frames.has(e.prototype)}
        end
      end
    end
    for _,e in ipairs(p.surface.find_entities_filtered{area={a,b},type="inserter",limit=240}) do
      local pos=e.position
      if visible(pos) then
        local stack=e.held_stack
        local held=stack and stack.valid_for_read and stack.name or nil
        budget=budget+52+(held and #held or 0)
        if budget>44000 then break end
        local h=e.held_stack_position
        arms[#arms+1]={q(pos.x),q(pos.y),q(h.x-pos.x),q(h.y-pos.y),held}
      end
    end
  end
  return result
end
function Atlas.page(p,cmd)
  if type(cmd.page)~="number" or cmd.page%1~=0 or cmd.page<0 or cmd.page>1700 then return end
  if cmd.mode=="belts" then return Belts.read(p,cmd) end
  if cmd.mode=="units" then return units(p,cmd) end
  if cmd.page==0 then
    snapshot=new_view(p,cmd)
    -- Sweep on starting a view. Continuous panning can cancel every last
    -- page and sampling a tick modulus could then keep all old chunks.
    if game.tick>=next_sweep then
      next_sweep=game.tick+180
      for key,c in pairs(cache) do if game.tick-c.tick>1800 then cache[key]=nil end end
    end
  end
  local view=snapshot
  if not view or view.seq~=cmd.gesture or view.surface~=p.surface_index then return {restart=true} end
  local i=cmd.page+1
  local result={chunks={},seq=view.seq,near=view.near,page=cmd.page,surface=view.surface,beltVersion=1}
  if cmd.page==0 and cmd.code=="ports" then
    result.ports=Map.ports(p,view.tl,view.br)
  end
  if p.physical_surface_index==view.surface then
    local pos=p.physical_position
    result.player={pos.x,pos.y}
  end
  local budget=result.ports and #helpers.table_to_json(result.ports) or 0
  while i<=#view.list and #result.chunks<(view.near and 4 or 18) do
    local chunk=view.list[i]
    local x,y=chunk.x,chunk.y
    local entry={x=x,y=y}
    local key=view.surface.."/"..x.."/"..y
    local loc={x,y}
    local seen=p.force.is_chunk_charted(p.surface,loc)
    if seen then
      local visible=p.force.is_chunk_visible(p.surface,loc)
      local detailed=view.near and visible
      entry.live=detailed
      if detailed then
        local old=cache[key]
        local known=old and view.known[old.rev]
        if (view.full and not known) or not old or game.tick-old.landTick>180 or (view.delta and not known) then
          entry.land=terrain(p.surface,x,y)
        end
        entities(p,x,y,entry,view)
        -- The browser explicitly acknowledges the versions it still holds.
        -- A dropped page or a new connection must never cause missing land.
        local land=entry.land
        entry.land=nil
        local signature=entry.packed or helpers.table_to_json(entry)
        local landKey=land and helpers.table_to_json(land) or old.landKey
        local same=old and signature==old.signature and landKey==old.landKey
        if not same then revision=revision+1 end
        local rev=same and old.rev or revision
        cache[key]={signature=signature,landKey=landKey,rev=rev,tick=game.tick,
          landTick=land and game.tick or old.landTick}
        if known and same then
          entry={x=x,y=y,live=true,keep=true}
        elseif not known or landKey~=old.landKey then
          entry.land=land
        end
        if view.delta then entry.rev=rev end
      else
        if view.near then cache[key]=nil end
        if visible then entry.marks=Map.marks(p,x,y,view.poles) end
        local raw=p.force.get_chunk_chart(p.surface,loc)
        entry.chart=raw and helpers.encode_string(raw) or nil
      end
    end
    local cost=#helpers.table_to_json(entry)
    if budget+cost>45000 and #result.chunks>0 then
      cache[key]=nil
      break
    end
    if cost>48000 then entry={x=x,y=y,chart=helpers.encode_string(p.force.get_chunk_chart(p.surface,loc))} end
    if result.ports and budget+cost>50000 then
      -- Keep the centre chunk intact even on very dense maps.
      while #result.ports>0 and budget+cost>50000 do
        budget=budget-#helpers.table_to_json(table.remove(result.ports))
      end
    end
    budget=budget+cost
    result.chunks[#result.chunks+1]=entry
    i=i+1
  end
  result.next=i-1
  result.last=i>#view.list
  return result
end
return Atlas
