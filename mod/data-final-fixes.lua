-- Capture only the source rectangles and transforms of local animation sheets.
-- No image bytes are placed in a save or distributed in FactoryPad.
local frames={}
local crops={}
local function channel(t,k,i)
  local v=t[k] or t[i]
  if v==nil then return 255 end
  if math.max(t.r or t[1] or 1,t.g or t[2] or 1,t.b or t[3] or 1,t.a or t[4] or 1)<=1 then v=v*255 end
  return math.max(0,math.min(255,math.floor(v+.5)))
end
local dirs={"north","east","south","west"}
local rail_dirs={"north","northeast","east","southeast","south","southwest","west","northwest"}
local pipes={"straight_vertical_single","ending_up","ending_right","corner_up_right","ending_down","straight_vertical",
  "corner_down_right","t_right","ending_left","corner_up_left","straight_horizontal","t_up","corner_down_left","t_left","t_down","cross"}
local belt={"north","east","south","west","east_to_north","north_to_east","west_to_north","north_to_west",
  "south_to_east","east_to_south","south_to_west","west_to_south"}
-- Sprite sheet rows are one-based. The names refer to travel directions,
-- not the sides of the tile at which the belt enters and leaves.
local belt_row={3,1,4,2,7,9,5,11,6,12,8,10}
local cliffs={"north_to_south","west_to_east","east_to_west","south_to_north",
  "west_to_north","north_to_east","east_to_south","south_to_west",
  "west_to_south","north_to_west","east_to_north","south_to_east",
  "west_to_none","east_to_none","north_to_none","south_to_none"}
local function capture(pr,variant)
  local rows={}
  local kind=pr.type
  local rolling=kind=="locomotive" or kind:find("wagon")
  local tread=kind=="transport-belt" or (variant%4==2 and (kind=="splitter" or kind=="underground-belt" or kind=="linked-belt"))
  local cardinal=math.floor(variant/4)
  local dir=dirs[cardinal+1]
  local opposite=dirs[(cardinal+2)%4+1]
  local function layer(v,depth,sheet,shift)
    if type(v)~="table" or depth>10 or #rows>=16 or v.draw_as_shadow or v.draw_as_light or v.draw_as_glow or
       (v.blend_mode and v.blend_mode:find("^additive")) then return end
    -- Cargo hubs split one picture across ordered render passes. Ordinary
    -- sprite variation lists still select a single picture below.
    if type(v[1])=="table" and v[1].render_layer then
      for _,part in ipairs(v) do layer(part,depth+1,sheet,shift) end
      return
    end
    if v.layers or v.sheets then
      for _,child in ipairs(v.layers or v.sheets) do layer(child,depth+1,sheet or v.sheets~=nil,shift) end
      return
    end
    local stripe=v.stripes and v.stripes[1]
    local file=v.filename or (v.filenames and v.filenames[1]) or (stripe and stripe.filename)
    if not file then
      -- Two-direction prototypes often supply just north and east. West
      -- must use the horizontal artwork even on the first low-res frame.
      layer(v[dir] or v[opposite] or v.north or v.east or v.south or v.west or v[1] or v.structure or v.main or v.rotated or
        v.sheet or v.animation or v.picture or v.single or v.straight_vertical,depth+1,sheet or v.sheet~=nil,shift)
      return
    end
    if file:find("empty%.png$") or file:find("%c") then return end
    local size=v.size
    local w=v.width or (type(size)=="table" and (size[1] or size.width) or size)
    local h=v.height or (type(size)=="table" and (size[2] or size.height) or size)
    if not w or not h then return end
    local pack,path=file:match("^__(.-)__[/\\](.+)$")
    if not pack or not mods[pack] or not path then return end
    local pos=v.position or {}
    local x,y=v.x or pos.x or pos[1] or 0,v.y or pos.y or pos[2] or 0
    local d,t=v.shift or {},v.tint or {}
    if v.apply_runtime_tint and not v.tint then
      if not pr.color then return end
      t=pr.color
    end
    local n,speed=v.frame_count or 1,v.animation_speed or 1
    local angles=v.direction_count or (sheet and (v.frames or 4)) or 1
    local index=math.floor(variant*angles/16+.5)%angles
    if sheet and not v.direction_count then index=cardinal%angles end
    if kind=="radar" and angles>1 then
      n,speed,index=angles,angles*(pr.rotation_speed or .01),0
    elseif tread and angles>=4 then
      local b=(kind=="transport-belt" and variant or cardinal)+1
      index=(pr.belt_animation_set[belt[b].."_index"] or belt_row[b])-1
      speed=(pr.speed or 1/32)*(pr.animation_speed_coefficient or 32)
    elseif rolling and angles>1 then
      -- Isometric source sheets have a foreshortened vertical axis. Invert
      -- that projection before sampling. Symmetric wagons store half a turn.
      local theta=variant*math.pi/8
      local physical=math.atan2(math.sin(theta)*math.sqrt(.5),math.cos(theta))
      index=math.floor(physical*angles*(v.back_equals_front and 2 or 1)/(2*math.pi)+.5)%angles
    end
    local cols=v.line_length or (n>1 and n or angles)
    if cols<1 then cols=n end
    local files={path}
    if v.filenames and v.lines_per_file then
      for i=2,#v.filenames do
        local p,f=v.filenames[i]:match("^__(.-)__[/\\](.+)$")
        if p~=pack or not f or f:find("%c") then return end
        files[i]=f
      end
    end
    local seq=v.frame_sequence
    if pack=="base" and path:find("^graphics/entity/rails/rail/") and n==1 and angles==1 then
      local cut=table.concat({x,y,w,h},",")
      crops[path]=crops[path] or {}
      crops[path][cut]=true
    end
    if stripe and v.stripes[2] then n=1 end
    rows[#rows+1]=table.concat({pack,mods[pack],table.concat(files,"|"),x+(stripe and stripe.x or 0),y+(stripe and stripe.y or 0),
      w,h,v.scale or 1,(d.x or d[1] or 0)+(shift and (shift.x or shift[1]) or 0),
      (d.y or d[2] or 0)+(shift and (shift.y or shift[2]) or 0),channel(t,"r",1),channel(t,"g",2),channel(t,"b",3),channel(t,"a",4),
      n,cols,speed,index*n,v.lines_per_file or 0,v.run_mode or "forward",seq and #seq<=512 and table.concat(seq,",") or ""},"\t")
  end
  local mobile=kind=="unit" or kind=="spider-unit" or kind=="segmented-unit"
  local set=pr.graphics_set or pr.chargable_graphics or {}
  set=set[dir.."_graphics_set"] or set[opposite.."_graphics_set"] or set
  if tread then
    local art=pr.belt_animation_set and pr.belt_animation_set.animation_set
    if kind=="splitter" then
      for _,off in ipairs{-.5,.5} do layer(art,1,false,cardinal%2==0 and {off,0} or {0,off}) end
    else layer(art,1) end
  elseif kind=="splitter" then
    layer(pr.structure,1)
    layer(pr.structure_patch,1)
  elseif rolling then
    if pr.wheels and pr.joint_distance then
      local theta=variant*math.pi/8
      for _,off in ipairs{-.5,.5} do
        layer(pr.wheels,1,false,{off*pr.joint_distance*math.sin(theta),-off*pr.joint_distance*math.cos(theta)})
      end
    end
    layer(pr.pictures,1)
    layer(pr.cannon_base_pictures,1)
    layer(pr.cannon_barrel_pictures,1)
  elseif kind=="rail-signal" or kind=="rail-chain-signal" then
    layer(pr.ground_picture_set.structure,1)
  elseif kind:find("rail$") or kind:find("curved%-rail%-[ab]$") or kind=="rail-ramp" then
    local parts=pr.pictures[rail_dirs[math.floor(variant/2)+1]] or {}
    -- Ground rails use even numbers for the ballast and sleepers, odd
    -- numbers for the continuous steel running above every crossing.
    local split=kind=="straight-rail" or kind=="curved-rail-a" or kind=="curved-rail-b" or kind=="half-diagonal-rail"
      or kind=="elevated-straight-rail" or kind=="elevated-curved-rail-a" or kind=="elevated-curved-rail-b" or kind=="elevated-half-diagonal-rail"
    if not split or variant%2==0 then
      for _,key in ipairs({"stone_path_background","stone_path","ties","backplates"}) do layer(parts[key],1) end
    end
    if not split or variant%2==1 then layer(parts.metals,1) end
  elseif kind=="cliff" then
    local side=pr.orientations[cliffs[variant+1]]
    if side then layer(side.pictures,1) end
  elseif kind=="plant" or kind=="tree" then
    local plant=pr.variations and #pr.variations>0 and pr.variations[variant%#pr.variations+1]
    if plant then
      layer(plant.trunk,1)
      if plant.leaves and not plant.leaves.tint and pr.colors and #pr.colors>0 then
        local leaves=table.deepcopy(plant.leaves)
        leaves.tint=pr.colors[variant%#pr.colors+1]
        layer(leaves,1)
      else layer(plant.leaves,1) end
      if #rows==0 then layer(plant,1) end
    elseif pr.pictures then
      layer(#pr.pictures>0 and pr.pictures[variant%#pr.pictures+1] or pr.pictures,1)
    end
  elseif kind=="pipe" then layer(pr.pictures[pipes[variant+1]],1)
  elseif kind=="heat-pipe" then layer(pr.connection_sprites,1)
  elseif kind=="inserter" and variant==1 then layer(pr.hand_base_picture,1)
  elseif kind=="inserter" and variant==2 then layer(pr.hand_open_picture,1)
  elseif kind=="inserter" and variant==3 then layer(pr.hand_closed_picture,1)
  -- The antenna loops while powered. The hatch follows robot traffic.
  elseif kind=="roboport" and variant==1 then layer(pr.base_animation,1)
  elseif kind=="underground-belt" or kind=="linked-belt" or kind=="loader" or kind=="loader-1x1" then
    layer(variant%4==1 and pr.structure.direction_out or pr.structure.direction_in,1)
  elseif not mobile then
    if kind=="rocket-silo" then
      layer(pr.hole_sprite,1)
      layer(pr.door_back_sprite,1)
      layer(pr.door_front_sprite,1)
      layer(pr.base_day_sprite,1)
    end
    layer(pr.integration_patch or set.integration_patch,1)
    layer(pr.base_patch or set.base_patch or set.base_pictures,1)
    layer(pr.base_picture or pr.base or pr.platform_picture or set.base_picture or set.picture,1)
    layer(set.base_visualisation,1)
    for _,part in ipairs(set.animation_list or {}) do layer(part.animation,1) end
    layer(set.animation or set.animations or set.idle_animation or set.structure or pr.animation or pr.animations or
      (cardinal%2==1 and pr.horizontal_animation) or pr.vertical_animation or pr.pictures or pr.picture or pr.structure or pr.on_animation or pr.off_animation or
      pr.picture_off or pr.picture_set or pr.picture_safe or pr.sprites or pr.sprite or pr.power_on_animation or
      (pr.robot_door and pr.robot_door.animation) or pr.idle,1)
    for _,v in ipairs(set.working_visualisations or {}) do
      local states=v.draw_in_states
      if not v.apply_recipe_tint and not v.apply_tint and (not states or states[1]=="working-1" or states[1]=="working") then
        layer(v[dir.."_animation"] or v.animation,1,false,v[dir.."_position"] or v.position)
      end
    end
    if kind~="roboport" then layer(pr.base_animation or pr.folded_animation or pr.prepared_animation,1) end
    layer(pr.door_animation_up,1)
    layer(pr.door_animation_down,1)
    layer(pr.base_front_sprite,1)
    layer(pr.top_animations or set.glass_pictures,1)
    if #rows==0 then layer(set,1) end
    if #rows==0 then layer(pr.horizontal_animation or pr.stand_by_animation or pr.idle_animation,1) end
  end
  local icon=pr.icon or (pr.icons and pr.icons[1] and pr.icons[1].icon)
  if icon then
    local n=pr.icon_size or (pr.icons and pr.icons[1].icon_size) or 64
    local before=#rows
    layer({filename=icon,size=n,scale=32/n},1)
    if #rows>before then rows[#rows]="@"..rows[#rows] end
  end
  if #rows>0 then return table.concat(rows,"\n") end
end

-- Different directions which use the same artwork share a single key.
local function collect(pr)
  local t=pr.type
  local many=t=="pipe" or t=="transport-belt" or t=="underground-belt" or t=="locomotive" or t:find("wagon")
    or t=="splitter" or t=="cliff" or t=="tree" or t=="plant"
    or t=="linked-belt" or t:find("^loader") or t:find("rail") or t:find("%-robot$")
  local spec,seen,keys={},{},{}
  for i=0,15 do
    local angle=(many or (t=="inserter" and i<=3) or (t=="roboport" and i==1)) and i or i-i%4
    if t=="transport-belt" and i>=12 then angle=0 end
    if angle==i then
      local row=capture(pr,i)
      if not row or row:sub(1,1)=="@" and t~="unit" and t~="spider-unit" and t~="segmented-unit" then
        if i==0 then return end
      elseif not seen[row] then
        spec[tostring(i)]=row
        seen[row]=i
      end
      keys[i+1]=seen[row] or 0
    else keys[i+1]=keys[angle+1] end
  end
  spec.keys=string.format(("%x"):rep(16),table.unpack(keys))
  frames[pr.name]=spec
end
local ignored={corpse=true,explosion=true,projectile=true,resource=true,character=true,fish=true,
  ["item-entity"]=true}
for kind in pairs(defines.prototypes.entity) do
  if not ignored[kind] then
    for _,pr in pairs(data.raw[kind] or {}) do pcall(collect,pr) end
  end
end
-- A small optional index lets the helper take all useful crops at once.
-- One field per line keeps earlier helpers compatible.
local indexes={}
for path,rects in pairs(crops) do
  local list={}
  for rect in pairs(rects) do list[#list+1]=rect end
  table.sort(list)
  if #list<=32 then indexes[path]="\n~"..path.."|"..table.concat(list,";") end
end
for _,spec in pairs(frames) do
  for key,row in pairs(spec) do
    if key~="keys" and row:find("graphics/entity/rails/rail/",1,true) then
      local extra=""
      for path,index in pairs(indexes) do
        if row:find("\t"..path.."\t",1,true) then extra=extra..index end
      end
      if #row+#extra<15800 then spec[key]=row..extra end
    end
  end
end
data:extend{{type="mod-data",name="factory-pad-frames",data_type="factory-pad-frames",data=frames}}
