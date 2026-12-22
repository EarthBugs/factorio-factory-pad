-- A hand and a transport line are not LuaInventory slots. The native
-- removal plan cannot address them. Spill exactly the selected stacks as
-- construction jobs, with the same metadata and quality, never to a belt.
local Collection={}
local belts={["transport-belt"]=true,["underground-belt"]=true,["linked-belt"]=true,
  splitter=true,["lane-splitter"]=true,loader=true,["loader-1x1"]=true}
local function scan(e,keep)
  local result,byId={},{}
  local function add(stack,line,index)
    if not (stack and stack.valid_for_read) then return end
    local key=stack.name.."/"..stack.quality.name
    local row=byId[key]
    if not row then
      row={name=stack.name,quality=stack.quality.name,count=0,places=keep and {} or nil}
      result[#result+1]=row
      byId[key]=row
    end
    row.count=row.count+stack.count
    if keep then row.places[#row.places+1]={line=line,index=index,count=stack.count} end
  end
  if e.type=="inserter" then add(e.held_stack)
  elseif belts[e.type] then
    for i=1,math.min(e.get_max_transport_line_index(),8) do
      local line=e.get_transport_line(i)
      if line and line.valid then
        -- Remove higher positions first so lower indices remain valid.
        for j=#line,1,-1 do add(line[j],i,j) end
      end
    end
  end
  return result
end
function Collection.read(e)
  return scan(e,false)
end
local function move(p,e,stack)
  local n,name,quality=stack.count,stack.name,stack.quality.name
  local dropped=e.surface.spill_item_stack{
    position=e.position,stack=stack,force=p.force,allow_belts=false,enable_looted=false,
    drop_full_stack=true,max_radius=3,use_start_position_on_failure=false}
  local count=0
  local function undo()
    for _,v in pairs(dropped) do if v.valid then v.destroy() end end
    return false
  end
  for _,v in pairs(dropped) do
    if not v.valid or v.type~="item-entity" or not v.stack.valid_for_read or
      v.stack.name~=name or v.stack.quality.name~=quality or not v.to_be_deconstructed() then return undo() end
    count=count+v.stack.count
  end
  if count~=n or not stack.valid_for_read or stack.count~=n or stack.name~=name or stack.quality.name~=quality then return undo() end
  if not pcall(stack.clear) then return undo() end
  return true
end
function Collection.mark(p,e,cmd)
  if not p.is_cursor_empty() or not (e.type=="inserter" or belts[e.type]) or
      type(cmd.id)~="string" or type(cmd.code)~="string" or type(cmd.value)~="number" or cmd.value<1 then return "invalid" end
  for _,row in ipairs(scan(e,true)) do
    if row.name==cmd.id and row.quality==cmd.code and row.count==cmd.value then
      local moved=0
      for _,v in ipairs(row.places) do
        local stack=v.line and e.get_transport_line(v.line)[v.index] or e.held_stack
        if not stack or not stack.valid_for_read or stack.name~=row.name or stack.quality.name~=row.quality
          or stack.count~=v.count then return "changed",moved end
        if not move(p,e,stack) then return "noDrop",moved end
        moved=moved+v.count
      end
      return nil,moved
    end
  end
  return "changed"
end
return Collection
