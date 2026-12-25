-- Preview geometry is disposable. Only the explicit place request may build,
-- and it always goes through the player's current ghost cursor.
local Camera=require("camera")
local G={}
local Frames=require("frames")
local rolling={locomotive=true,["cargo-wagon"]=true,["fluid-wagon"]=true,
  ["artillery-wagon"]=true,["infinity-cargo-wagon"]=true}
local signals={["rail-signal"]=true,["rail-chain-signal"]=true}
local tracks={"straight-rail","curved-rail-a","curved-rail-b","half-diagonal-rail",
  "legacy-straight-rail","legacy-curved-rail","elevated-straight-rail","rail-ramp",
  "elevated-curved-rail-a","elevated-curved-rail-b","elevated-half-diagonal-rail"}
local front,back=defines.rail_direction.front,defines.rail_direction.back
local function vec(d)
  local a=d*math.pi/8
  return math.sin(a),-math.cos(a)
end
local function dist(a,b) return (a.x-b.x)^2+(a.y-b.y)^2 end
local function visible(p,pos)
  return p.force.is_chunk_visible(p.surface,{math.floor(pos.x/32),math.floor(pos.y/32)})
end
local function vector(v)
  if v then return {v.x or v[1],v.y or v[2]} end
end
local function describe(pr,q)
  local t=pr.type
  if t=="electric-pole" then return {power=pr.get_supply_area_distance(q),wire=pr.get_max_wire_distance(q),auto=pr.auto_connect_up_to_n_wires}
  elseif t=="beacon" then return {effect=pr.get_supply_area_distance(q)}
  elseif t=="roboport" then
    local r=pr.logistic_parameters
    return {logistic=r.logistic_radius,construction=r.construction_radius,
      link=math.max(r.logistic_radius,r.logistics_connection_distance or 0)}
  elseif t=="inserter" then return {pick=vector(pr.inserter_pickup_position),drop=vector(pr.inserter_drop_position)}
  elseif t=="mining-drill" then return {mine=pr.get_mining_drill_radius(q)}
  elseif t=="agricultural-tower" then return {farm=pr.agricultural_tower_radius}
  elseif t=="radar" or t=="cargo-landing-pad" then return {radar=pr.get_max_distance_of_nearby_sector_revealed(q)}
  elseif t=="pipe-to-ground" or t=="underground-belt" then return {tunnel=pr.max_underground_distance}
  elseif t=="rail-support" or t=="rail-ramp" then return {support=pr.support_range}
  elseif t=="train-stop" then return {rail="stop"}
  elseif signals[t] then return {rail="signal"}
  elseif rolling[t] then return {rail="stock",pitch=(pr.connection_distance or 3)+(pr.joint_distance or 4)}
  elseif t:find("turret") then
    local a=pr.attack_parameters or {}
    return {radius=pr.turret_range or a.range,min=a.min_range,arc=a.turn_range}
  elseif (pr.heating_radius or 0)>0 then return {heat=pr.heating_radius}
  elseif t=="lightning-attractor" then return {lightning=pr.get_attraction_range_elongation(q)}
  elseif t=="land-mine" then return {radius=pr.trigger_radius}
  end
  local spec=pr.radius_visualisation_specification
  if spec and spec.draw_in_cursor and spec.distance>0 then
    local scale=spec.distance_quality_multiplier and spec.distance_quality_multiplier[q] or 1
    return {area=spec.distance*scale,offset=vector(spec.offset)}
  end
end
-- Port coordinates are in the north-facing prototype's frame. Use the
-- connection's flow, not the fluid box production type (a turbine consumes
-- steam but can pass it on through either end). Only transmit visible ports.
local portCache={}
local function readPorts(pr)
  local rows={}
  local drop=vector(pr.vector_to_place_result)
  if drop and (drop[1]~=0 or drop[2]~=0) then
    local x,y=drop[1],drop[2]
    local d=math.abs(x)>math.abs(y) and (x>0 and 4 or 12) or (y>0 and 8 or 0)
    rows[1]={x,y,d,0}
  end
  for _,box in pairs(pr.fluidbox_prototypes or {}) do
    for _,c in pairs(box.pipe_connections or {}) do
      if c.connection_type=="normal" and not c.hide_connection_info and c.positions[1] and c.direction then
        local p=c.positions[1]
        local row={p.x,p.y,c.direction,c.flow_direction=="input" and 1 or c.flow_direction=="output" and 2 or 3}
        if c.alt_position or c.alt_direction then
          local alt=c.alt_position or p
          row[5],row[6],row[7]=alt.x,alt.y,c.alt_direction or c.direction
        end
        rows[#rows+1]=row
      end
    end
  end
  if #rows>0 then return rows end
end
local function ports(pr)
  local name=pr.name
  if portCache[name]==nil then
    local ok,rows=pcall(readPorts,pr)
    portCache[name]=ok and rows or false
  end
  return portCache[name] or nil
end
function G.describe(pr,q,preview)
  local ok,g=pcall(describe,pr,q or "normal")
  if not ok or not g then g={} end
  local io=ports(pr)
  if io then
    g.io=io
    g.recipePorts=pr.fluid_boxes_off_when_no_fluid_recipe or nil
    if g.mine and io[1][4]==0 and #io>1 then g.needsOre=pr.resource_categories end
  end
  -- Plain items still use one-tap building. A blueprint needs their art even
  -- without a range or ports, but artwork alone must not prompt for placement.
  if (preview or next(g)) and Frames.has(pr) then g.still=true end
  if next(g) then return g end
end
local function usesFluid(recipe)
  if not recipe then return false end
  for _,a in pairs({recipe.ingredients,recipe.products}) do
    for _,v in pairs(a) do if v.type=="fluid" then return true end end
  end
  return false
end
function G.placedPorts(e,ghost,pr)
  local io=ports(pr)
  if not io then return end
  if pr.fluid_boxes_off_when_no_fluid_recipe then
    local r=e.get_recipe()
    if not usesFluid(r and r.prototype) then return end
  end
  if pr.type=="mining-drill" and io[1][4]==0 and #io>1 then
    if ghost then
      return io,e.mirroring or nil,{mine=pr.get_mining_drill_radius(e.quality.name),needsOre=pr.resource_categories}
    elseif e.fluids_count==0 then io={io[1]} end
  end
  return io,e.mirroring or nil
end
function G.override(v,dir,spec)
  local ext={}
  if v.pickup_position or v.drop_position then
    ext.pick,ext.drop,ext.turn=vector(v.pickup_position),vector(v.drop_position),dir
  elseif v.type=="output" then ext.out=true end
  if v.mirror then ext.mirror=true end
  if spec and spec.recipePorts and v.recipe and usesFluid(prototypes.recipe[v.recipe]) then ext.fluid=true end
  if next(ext) then return ext end
end

-- Interpolate along the tangent at each end. Straight segments remain
-- exact, and the headings of the two pieces of a curve stay continuous.
local function along(a,b,len,u)
  local x1,y1=vec(a.direction+8)
  local x2,y2=vec(b.direction)
  local v=1-u
  local function component(x,y,start,finish)
    return x*(1+2*u)*v*v+y*(1+2*v)*u*u+len*u*v*(start*v-finish*u)
  end
  return component(a.position.x,b.position.x,x1,x2),component(a.position.y,b.position.y,y1,y2),
    (a.direction+8+((b.direction-a.direction)%16-8)*u)%16
end
-- A station is two tiles to the right of the travel direction. Measure
-- backwards along real connections, including curves, in seven-tile steps.
local function bays(p,rail,dir)
  local result={}
  local start=rail.get_rail_end(front)
  if start.location.direction==dir then start.flip_direction() end
  local target,total=3,-rail.rail_length/2
  for _=1,64 do
    local seg=start.rail
    if not seg or not seg.valid or not visible(p,seg.position) then break end
    local len=seg.rail_length
    if target<=total+len then
      local a=start.make_copy()
      a.flip_direction()
      local u,v=a.location,start.location
      local t=(target-total)/len
      local x,y,heading=along(u,v,len,t)
      result[#result+1]={x,y,(heading+8)%16}
      if #result>=8 then break end
      target=target+7
    end
    total=total+len
    if not start.move_natural() then break end
  end
  return result
end
local function plannedBays(p,rail,dir)
  local dx,dy=vec(dir)
  local result={}
  for i=0,7 do
    local x,y=rail.position.x-dx*(3+7*i),rail.position.y-dy*(3+7*i)
    if not visible(p,{x=x,y=y}) then break end
    local point={x=x,y=y}
    local function count(key)
      local args={position=point,radius=1.1,force=p.force,limit=1,direction={dir,(dir+8)%16}}
      args[key]={"straight-rail","legacy-straight-rail"}
      return p.surface.count_entities_filtered(args)>0
    end
    if not count("ghost_type") and not count("type") then break end
    result[#result+1]={x,y,dir}
  end
  return result
end
local function railHints(p,pos,pr,kind,dir,preview)
  local out={points={}}
  local near,seen={},{}
  local function candidate(x,y,d,rail,upper,heading)
    local key=x..":"..y..":"..d..(upper and "u" or "g")
    if seen[key] then return end
    seen[key]=true
    local point={x=x,y=y}
    if not visible(p,point) then return end
    near[#near+1]={x=x,y=y,dir=d,rail=rail,distance=dist(pos,point),upper=upper,heading=heading}
  end
  local radius=kind=="stock" and 5 or 18
  for _,r in pairs(p.surface.find_entities_filtered{position=pos,radius=radius,type=tracks,force=p.force,limit=240}) do
    if visible(p,r.position) and not r.to_be_deconstructed() then
      if kind=="stop" then
        if (r.type=="straight-rail" or r.type=="legacy-straight-rail") and r.direction%4==0 then
          for _,d in ipairs{r.direction,(r.direction+8)%16} do
            local dx,dy=vec(d)
            candidate(r.position.x-math.floor(dy+.5)*2,r.position.y+math.floor(dx+.5)*2,d,r)
          end
        end
      elseif kind=="signal" then
        for _,side in ipairs{front,back} do
          local e=r.get_rail_end(side)
          for _,k in ipairs{"in_signal_location","out_signal_location","alternative_in_signal_location","alternative_out_signal_location"} do
            local loc=e[k]
            if loc then candidate(loc.position.x,loc.position.y,loc.direction,r,loc.rail_layer~=defines.rail_layer.ground) end
          end
        end
      else
        local a,b=r.get_rail_end(front).location,r.get_rail_end(back).location
        local u,v=a.position,b.position
        local dx,dy=v.x-u.x,v.y-u.y
        local t=math.max(0,math.min(1,((pos.x-u.x)*dx+(pos.y-u.y)*dy)/math.max(.01,dx*dx+dy*dy)))
        local x,y,d=along(a,b,r.rail_length,t)
        d=(d+8)%16
        if (d-dir)%16>4 and (d-dir)%16<=12 then d=(d+8)%16 end
        candidate(x,y,math.floor(d+.5)%16,r,a.rail_layer~=defines.rail_layer.ground,d)
      end
    end
  end
  -- Rail ghosts do not provide LuaRailEnd. For a planned straight segment
  -- use the two side slots of each end. Check every spot with the engine.
  local planned=p.surface.find_entities_filtered{position=pos,radius=radius,force=p.force,
    ghost_type={"straight-rail","legacy-straight-rail"},limit=180}
  for _,r in pairs(planned) do
    if visible(p,r.position) and r.direction%4==0 then
      if kind=="stock" then
        if dist(r.position,pos)<9 then out.planned=true end
      else
        for _,d in ipairs{r.direction,(r.direction+8)%16} do
          local x,y=r.position.x,r.position.y
          local dx,dy=vec(d)
          dx,dy=math.floor(dx+.5),math.floor(dy+.5)
          if kind=="stop" then candidate(x-dy*2,y+dx*2,d,r)
          else
            for _,sign in ipairs{-1,1} do
              candidate(x+dx*sign*.5+dy*1.5,y+dy*sign*.5-dx*1.5,d,r)
            end
          end
        end
      end
    end
  end
  table.sort(near,function(a,b)
    if a.distance~=b.distance then return a.distance<b.distance end
    return math.min((a.dir-dir)%16,(dir-a.dir)%16)<math.min((b.dir-dir)%16,(dir-b.dir)%16)
  end)
  if kind=="stock" and near[1] then
    local c=near[1]
    -- Most placements are on straight rail. Show the coupled position
    -- instead of the pointer position near an existing carriage or stop.
    local best=math.huge
    for _,e in pairs(p.surface.find_entities_filtered{position=pos,radius=11,force=p.force,
        type={"locomotive","cargo-wagon","artillery-wagon","fluid-wagon","infinity-cargo-wagon","entity-ghost","train-stop"},limit=96}) do
      local ghost=e.type=="entity-ghost"
      local t=ghost and e.ghost_type or e.type
      if (rolling[t] or t=="train-stop") and visible(p,e.position) then
        local dx,dy=vec(t=="train-stop" and e.direction or e.orientation*16)
        local function consider(x,y,range)
          local gap=dist({x=x,y=y},pos)
          if gap<best and (x-c.x)^2+(y-c.y)^2<=range^2 and
            math.abs((x-c.x)*dy-(y-c.y)*dx)<.25 then
            best=gap;c.x=x;c.y=y
          end
        end
        if t=="train-stop" then consider(e.position.x+2*dy-3*dx,e.position.y-2*dx-3*dy,2)
        else
          local other=ghost and e.ghost_prototype or e.prototype
          local pitch=((pr.joint_distance or 4)+(pr.connection_distance or 3)+
            (other.joint_distance or 4)+(other.connection_distance or 3))/2
          for _,i in ipairs{-1,1} do consider(e.position.x+i*pitch*dx,e.position.y+i*pitch*dy,1.5) end
        end
      end
    end
  end
  for i=1,math.min(#near,kind=="stock" and 1 or 128) do
    local c=near[i]
    local pt={x=c.x,y=c.y}
    local valid
    if preview then
      valid=p.surface.can_place_entity{name=pr.name,position=pt,direction=c.dir,force=p.force,build_check_type=defines.build_check_type.ghost_place}
    else valid=p.can_build_from_cursor{position=pt,direction=c.dir} end
    if valid then out.points[#out.points+1]={c.x,c.y,c.dir,c.upper or nil} end
    if not out.x and c.distance<=(kind=="signal" and 1.8 or 2.85)^2 and (valid or kind=="stock") then
      out.x,out.y,out.dir,out.ok=c.x,c.y,c.dir,valid
      out.heading=c.heading
      if kind=="stop" then
        out.bays=c.rail.type=="entity-ghost" and plannedBays(p,c.rail,c.dir) or bays(p,c.rail,c.dir)
      end
    end
  end
  return out
end
local function fail(k) return {error=k} end
function G.request(p,cmd,held,dir)
  if not cmd.world or cmd.surface~=p.surface.name or p.opened then return fail("changed") end
  local blueprint=held=="blueprint" and cmd.mode=="layout"
  local ghost=p.cursor_ghost
  if not blueprint and (not ghost or held~=cmd.id or ghost.name.name~=held) then return fail("changed") end
  local pr=blueprint and prototypes.entity[cmd.id] or (not blueprint and ghost.name.place_result)
  if not pr then return {none=true} end
  local spec=G.describe(pr,not blueprint and ghost.quality and ghost.quality.name or "normal")
  if not spec then return {none=true} end
  if cmd.mode=="info" then return {pr={pr.name,pr.type,pr.tile_width,pr.tile_height,spec},quality=ghost.quality and ghost.quality.name or "normal"} end
  local pos=Camera.input(p,cmd)
  if not pos or not visible(p,pos) then return fail("fog") end
  if blueprint or cmd.mode=="snap" then
    if not spec.rail then return fail("invalid") end
    return railHints(p,pos,pr,spec.rail,blueprint and cmd.value or dir,blueprint)
  end
  if cmd.mode~="place" or cmd.gesture~=dir or cmd.code~=(ghost.quality and ghost.quality.name or "normal") then return fail("changed") end
  local args={position=pos,direction=dir}
  if spec.rail then
    local snap=railHints(p,pos,pr,spec.rail,dir,false)
    if not snap.ok or dist(pos,snap)>.01 or snap.dir~=cmd.value then return fail("blocked-rail") end
    args.direction=snap.dir
  end
  if not p.can_build_from_cursor(args) then return fail("blocked-build") end
  p.build_from_cursor(args)
  return {placed=true}
end
return G
