-- The optional rectangle is edited by toggling individual world tiles. The
-- same footprint test is used for clipboard, upgrade and removal operations.
local Camera=require("camera")
local Selection={}

local function visible(p,x,y)
  return p.force.is_chunk_visible(p.surface,{math.floor(x/32),math.floor(y/32)})
end

function Selection.start(p,cmd)
  local s={cells={},size=0,x1=math.huge,y1=math.huge,x2=-math.huge,y2=-math.huge}
  if not cmd.ax and not cmd.ay and not cmd.x and not cmd.y and cmd.action=="sweep" then return s end
  local a,b=Camera.input(p,cmd,true),Camera.input(p,cmd)
  if not a or not b or a.x%1~=0 or a.y%1~=0 or b.x%1~=0 or b.y%1~=0 or a.x>=b.x or a.y>=b.y then
    return nil,"invalid"
  end
  if b.x-a.x>256 or b.y-a.y>256 then return nil,"large" end
  for x=math.floor(a.x/32),math.floor((b.x-1)/32) do
    for y=math.floor(a.y/32),math.floor((b.y-1)/32) do
      if not p.force.is_chunk_visible(p.surface,{x,y}) then return nil,"fog" end
    end
  end
  s.rect={a.x,a.y,b.x,b.y}
  s.x1,s.y1,s.x2,s.y2=a.x,a.y,b.x,b.y
  return s
end

function Selection.edit(p,s,text)
  if type(text)~="string" or #text==0 or #text>240 then return "invalid" end
  for part in text:gmatch("[^;]+") do
    local a,b=part:match("^(%-?%d+),(%-?%d+)$")
    if not a then return "invalid" end
    local x,y=tonumber(a),tonumber(b)
    if math.abs(x)>=1e6 or math.abs(y)>=1e6 then return "invalid" end
    if not visible(p,x,y) then return "fog" end
    s.cells[x]=s.cells[x] or {}
    if not s.cells[x][y] then
      s.size=s.size+1
      if s.size>768 then return "large" end
      s.cells[x][y]=true
      s.x1,s.y1=math.min(s.x1,x),math.min(s.y1,y)
      s.x2,s.y2=math.max(s.x2,x+1),math.max(s.y2,y+1)
    end
  end
end

local function chosen(s,x,y)
  local r=s.rect
  local inside=r~=nil and x>=r[1] and y>=r[2] and x<r[3] and y<r[4]
  return inside~=(s.cells[x]~=nil and s.cells[x][y]==true)
end

local function intersects(s,e)
  if s.size==0 then return true end
  local box=e.bounding_box
  local a,b=box.left_top,box.right_bottom
  for x=math.max(s.x1,math.floor(a.x)),math.min(s.x2,math.ceil(b.x))-1 do
    for y=math.max(s.y1,math.floor(a.y)),math.min(s.y2,math.ceil(b.y))-1 do
      if chosen(s,x,y) then return true end
    end
  end
  return false
end

function Selection.area(s)
  return {{s.x1+.001,s.y1+.001},{s.x2-.001,s.y2-.001}}
end

function Selection.each(p,s,visit)
  -- A freehand line may cross hundreds of otherwise empty tiles. Query only
  -- touched squares when the bounding box would cover a large factory.
  if not s.rect and (s.x2-s.x1)*(s.y2-s.y1)>s.size*6 then
    for x,column in pairs(s.cells) do
      for y in pairs(column) do
        local area={{x+.001,y+.001},{x+.999,y+.999}}
        for _,e in pairs(p.surface.find_entities_filtered{area=area}) do visit(e) end
      end
    end
    return
  end
  local list=p.surface.find_entities_filtered{area=Selection.area(s),limit=65537}
  if #list>65536 then return "large" end
  for _,e in pairs(list) do
    if intersects(s,e) then visit(e) end
  end
end

-- Keep the original entity numbers. Factorio renumbers the retained entries
-- and prunes wire endpoints that belonged to removed entries.
function Selection.blueprint(p,s,stack,trains)
  if s.x2-s.x1>256 or s.y2-s.y1>256 then return nil,"large" end
  local sources=stack.create_blueprint{surface=p.surface,force=p.force,area=Selection.area(s),
    include_entities=true,include_modules=true,include_fuel=false,include_trains=trains==true}
  if not stack.is_blueprint_setup() then return nil,"empty-area" end
  if stack.get_blueprint_entity_count()>32768 then return nil,"large" end
  if s.size==0 then return sources end
  local kept,entities={},{}
  local items=stack.get_blueprint_entities() or {}
  for _,v in ipairs(items) do
    local e=sources[v.entity_number]
    if e and e.valid and intersects(s,e) and visible(p,e.position.x,e.position.y) then
      entities[#entities+1]=v
      kept[#kept+1]=e
    end
  end
  if #items>0 then
    if #entities==0 then return nil,"empty-area" end
    if #entities~=#items then stack.set_blueprint_entities(entities) end
  else
    local tiles={}
    for _,v in ipairs(stack.get_blueprint_tiles() or {}) do
      if chosen(s,v.position.x,v.position.y) then tiles[#tiles+1]=v end
    end
    if #tiles==0 then return nil,"empty-area" end
    stack.set_blueprint_tiles(tiles)
  end
  return kept
end
return Selection
