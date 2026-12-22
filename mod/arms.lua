-- Directions and grid positions are absolute on the map. Vanilla arms can
-- rotate only as a pair. Bob's independent vectors also work on ghosts.
local Arms={}
local abs,max=math.abs,math.max
local function sign(v) return v>.01 and 1 or v<-.01 and -1 or 0 end
local function grid(v) return math.floor(v+.5) end
local function distance(x,y) return max(abs(x),abs(y)) end
local function unlocked(force,name)
  local tech=force.technologies["bob-"..name]
  return tech and tech.researched or false
end
local function shift(pr,dir)
  if pr.tile_height==0 and pr.tile_width==1 then
    if dir==0 then return 0,-.5 end
    if dir==8 then return 0,.5 end
    if dir==4 then return .5,0 end
    if dir==12 then return -.5,0 end
  end
  return 0,0
end
local function coords(e,pr)
  local o,p,d=e.position,e.pickup_position,e.drop_position
  local sx,sy=shift(pr,e.direction)
  local x,y=grid(p.x-o.x+sx),grid(p.y-o.y+sy)
  local u,v=d.x-o.x-sx,d.y-o.y-sy
  local a,b=grid(u),grid(v)
  return x,y,a,b,sign(u-a),sign(v-b)
end
function Arms.read(p,e,pr)
  local x,y,a,b,ox,oy=coords(e,pr)
  local r1,r2=distance(x,y),distance(a,b)
  local bob=not not (script.active_mods.bobinserters and pr.allow_custom_vectors)
  local f=p.force
  local long=bob and unlocked(f,"long-inserters-1")
  local far=bob and unlocked(f,"long-inserters-2")
  local diag=bob and unlocked(f,"more-inserters-1")
  local all=bob and unlocked(f,"more-inserters-2")
  local offset=bob and unlocked(f,"near-inserters")
  local ranges={[1]=long or far or r1==1 or r2==1,[2]=long or r1==2 or r2==2,[3]=far or r1==3 or r2==3}
  local cells={}
  local radius=ranges[3] and 3 or ranges[2] and 2 or 1
  for j=-radius,radius do
    for i=-radius,radius do
      local dist=distance(i,j)
      local diagonal=abs(i)==abs(j)
      if ranges[dist] and (i==0 or j==0 or (diagonal and diag) or (not diagonal and all)) then
        cells[#cells+1]={i,j}
      end
    end
  end
  return {pickup={x,y},drop={a,b},offset={ox,oy},custom=bob,near=offset,radius=radius,cells=cells,
    stamp=table.concat({e.direction,x,y,a,b,ox,oy},",")}
end
local function offset(old,target,oldOffset)
  if target==0 then return 0 end
  return sign(target)*sign(old)*oldOffset
end
local function notify(e,before)
  local iface=remote.interfaces.bobinserters
  local data={entity=e,original_positions=before,new_positions={pickup_position=e.pickup_position,drop_position=e.drop_position}}
  local event=defines.events.on_bobs_inserter_adjusted
  if iface and iface.get_changed_position_event_id then
    local ok,id=pcall(remote.call,"bobinserters","get_changed_position_event_id")
    if ok and id and id~=event then script.raise_event(id,data) end
  end
  if event then script.raise_event(event,data) end
end
function Arms.edit(p,e,pr,cmd)
  local x,y=cmd.x,cmd.y
  if type(x)~="number" or type(y)~="number" or x%1~=0 or y%1~=0 or abs(x)>3 or abs(y)>3 then return "invalid" end
  local c=Arms.read(p,e,pr)
  if cmd.id~=c.stamp then return "changed" end
  if cmd.code=="offset" then
    if not c.near or abs(x)>1 or abs(y)>1 then return "armLocked" end
  elseif cmd.code=="pickup" or cmd.code=="drop" then
    local allowed=false
    for _,cell in ipairs(c.cells) do if cell[1]==x and cell[2]==y then allowed=true;break end end
    if not allowed then return "armLocked" end
  else return "invalid" end
  if not c.custom then
    local a,b=table.unpack(c[cmd.code])
    for turns=0,3 do
      if a==x and b==y then
        local original=e.direction
        for i=1,math.min(turns,4-turns) do
          if not e.rotate{reverse=turns==3,by_player=p} then
            if e.valid and e.direction~=original then e.direction=original end
            return "armLocked"
          end
        end
        return
      end
      a,b=-b,a
    end
    return "armLocked"
  end
  local sx,sy=shift(pr,e.direction)
  local origin=e.position
  local before={pickup_position=e.pickup_position,drop_position=e.drop_position}
  if cmd.code=="pickup" then
    e.pickup_position={x=origin.x+x-sx,y=origin.y+y-sy}
  else
    local a,b=table.unpack(c.drop)
    local dx,dy=x,y
    if cmd.code=="drop" then
      local ox,oy=table.unpack(c.offset)
      dx=a==0 and offset(b,x,oy) or offset(a,x,ox)
      dy=b==0 and offset(a,y,ox) or offset(b,y,oy)
      a,b=x,y
    end
    -- Bob exposes the offsets through its integration API.
    local shiftX,shiftY=.2*dx,.2*dy
    local iface=remote.interfaces.bobinserters
    if iface and iface.get_offset then
      local ok,delta=pcall(remote.call,"bobinserters","get_offset",{position=5+dx+3*dy})
      if ok and delta then shiftX,shiftY=delta.x,delta.y end
    end
    e.drop_position={x=origin.x+a+shiftX+sx,y=origin.y+b+shiftY+sy}
  end
  e.direction=e.direction
  notify(e,before)
end
return Arms
