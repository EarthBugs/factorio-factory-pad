-- Independent of the static atlas pages. Sampling a belt never changes its
-- contents and cannot replace an in-progress map view or the player's cursor.
local Camera=require("camera")
local Belts={}
local lanes={"transport-belt","underground-belt","linked-belt","splitter","lane-splitter","loader","loader-1x1"}
local previous={}
function Belts.reset()
  previous={}
end

local floor,abs,char=math.floor,math.abs,string.char
local function bytepair(v) return char(v%256,floor(v/256)%256) end
local function coord(n) return floor(n*64+.5) end
local function exposed(kind,delta,x,y,dir)
  local along=dir==4 and x or dir==12 and -x or dir==8 and y or -y
  if kind=="underground-belt" or kind=="linked-belt" then
    return along*delta>=.055 and along*delta<=.565
  end
  return abs(along)>.265
end

local function type_id(frame,name,count,quality)
  local key=count==1 and quality==0 and name or name.."/"..quality.."/"..count
  local id=frame.ids[key]
  if not id then
    id=#frame.types+1
    frame.types[id]={name,count,quality}
    frame.ids[key]=id
    frame.bytes=frame.bytes+#name+24
    if id>255 or frame.bytes>5400 then frame.large=true;return end
  end
  return id
end

-- If a line has only one item + quality and exactly one item per
-- position, none of its stacks can differ. Otherwise read each stack.
local function uniform_id(frame,line,n)
  if n<3 then return end
  local totals=line.get_contents()
  local first=totals[1]
  if not first or totals[2] or first.count~=n then return end
  local quality=first.quality or "normal"
  local level=frame.levels[quality]
  if not level then
    level=prototypes.quality[quality].level
    frame.levels[quality]=level
  end
  return type_id(frame,first.name,1,level)
end

local function capture(e,frame,index)
  local kind,pos=e.type,e.position
  local plain=kind=="transport-belt"
  local tube=kind=="underground-belt" or kind=="linked-belt"
  local lines=(plain or tube) and 2 or math.min(e.get_max_transport_line_index(),8)
  local sign=1
  if tube then
    local side=kind=="underground-belt" and e.belt_to_ground_type or e.linked_belt_type
    if side=="input" then sign=-1 end
  end
  local ox,oy=floor(pos.x)*64,floor(pos.y)*64
  local group,n={},0
  local old=frame.old
  for i=1,lines do
    local line=e.get_transport_line(i)
    if line and line.valid and #line>0 then
      local contents=line.get_detailed_contents()
      local shared=plain and uniform_id(frame,line,#contents)
      if frame.large then return end
      local location=line.get_line_item_position
      for _,v in ipairs(contents) do
        local at=location(v.position)
        if plain or exposed(kind,sign,at.x-pos.x,at.y-pos.y,e.direction) then
          local x,y=coord(at.x),coord(at.y)
          local ux,uy=x-ox+96,y-oy+96
          if ux>=0 and uy>=0 and ux<256 and uy<256 then
            local id=shared
            if not id then
              local stack=v.stack
              id=type_id(frame,stack.name,stack.count,stack.quality.level)
              if not id then return end
            end
            local dx,dy=0,0
            local uid=v.unique_id
            local was=old and old.positions[uid]
            if was then
              dx=x-(old.x+floor(was/65536))
              dy=y-(old.y+was%65536)
              -- Don't draw a teleport across a gap, linked belt or missed
              -- snapshot as a straight line across unrelated buildings.
              if dx*dx+dy*dy>frame.max_move then dx,dy=0,0 end
            end
            frame.positions[uid]=(x-frame.x)*65536+y-frame.y
            n=n+1
            group[n]=char(ux,uy,id,dx+128,dy+128)
          end
        end
      end
    end
  end
  if n>0 then
    frame.count=frame.count+n
    if n>255 or frame.count>4096 then frame.large=true;return end
    frame.packets[#frame.packets+1]=bytepair(index-frame.last)..char(n)..table.concat(group)
    frame.last=index
  end
end

function Belts.read(p,cmd)
  local a,b=Camera.input(p,cmd,true),Camera.input(p,cmd)
  local slot=cmd.page
  if not cmd.world or not a or not b or slot>63 or type(cmd.gesture)~="number" then return end
  local x0,y0,x1,y1=floor(a.x),floor(a.y),math.ceil(b.x),math.ceil(b.y)
  local width,height=x1-x0,y1-y0
  local reply={belts=1,seq=cmd.gesture,page=slot,tick=game.tick,surface=p.surface.name}
  local function split()
    reply.split=true
    previous[slot]=nil
    return reply
  end
  if width<1 or height<1 or width>512 or height>512 or width*height>65535 then return split() end
  local surface,force=p.surface,p.force
  if slot==0 then
    for n,saved in pairs(previous) do
      if saved.surface~=p.surface_index or game.tick-saved.tick>45 then previous[n]=nil end
    end
  end
  -- Clip by entity centre. Two adjacent requests share neither stacks nor
  -- transport lines, even where a splitter straddles the edge of the view.
  local found=surface.find_entities_filtered{force=force,type=lanes,area={{x0,y0},{x1,y1}},limit=521}
  if #found>520 then return split() end
  local old=previous[slot]
  if old and (tostring(old.seq)~=cmd.code or game.tick<=old.tick or game.tick-old.tick>45 or
      old.surface~=p.surface_index) then old=nil end
  local frame={old=old,x=x0*64-256,y=y0*64-256,ids={},types={},positions={},packets={},last=0,
    levels={},bytes=0,count=0,max_move=old and math.min(127,9*(game.tick-old.tick)+2)^2 or 0}
  local visible={}
  for _,e in ipairs(found) do
    local pos=e.position
    if pos.x>=x0 and pos.x<x1 and pos.y>=y0 and pos.y<y1 then
      local cx,cy=floor(pos.x/32),floor(pos.y/32)
      local chunk=cx*65536+cy
      if visible[chunk]==nil then
        visible[chunk]=force.is_chunk_visible(surface,{cx,cy}) and force.is_chunk_charted(surface,{cx,cy})
      end
      if visible[chunk] then
        local index=(floor(pos.y)-y0)*width+floor(pos.x)-x0
        capture(e,frame,index)
        if frame.large then return split() end
      end
    end
  end
  reply.x,reply.y,reply.width=x0,y0,width
  reply.count=frame.count
  reply.types=frame.types
  reply.items=frame.count>0 and helpers.encode_string(table.concat(frame.packets)) or nil
  if #helpers.table_to_json(reply)>46000 then return split() end
  if old then reply.from=old.seq end
  previous[slot]={tick=game.tick,surface=p.surface_index,seq=cmd.gesture,x=frame.x,y=frame.y,
    positions=frame.positions}
  return reply
end
return Belts
