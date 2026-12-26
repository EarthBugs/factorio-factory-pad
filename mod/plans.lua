-- Navigate real items in the character's backpack. A remote controller has
-- no main inventory of its own. Recheck the identity of every containing book
-- before using an item or saving into the folder shown by the phone.
local Catalog=require("catalog")
local Plans={}
local current,serial=nil,0
local page_size=24

function Plans.reset() current=nil end

local function backpack(p)
  if p.character and p.character.valid then return p.character.get_main_inventory() end
  return p.get_main_inventory()
end

local function item_at(inv,entry)
  if not entry then return end
  local function same(s)
    return s.valid_for_read and s.item_number==entry.number and
      (s.is_blueprint or s.is_blueprint_book)
  end
  if entry.slot<=#inv and same(inv[entry.slot]) then return inv[entry.slot] end
  -- Auto-sort can move a newly inserted book on the following tick.
  -- Resolve the same numbered item inside this folder only, never a replacement.
  for i=1,#inv do
    if same(inv[i]) then return inv[i] end
  end
end

local function resolve(p,token)
  if not current or current.shelf or current.token~=token or current.player~=p.index or
      current.force~=p.force_index or current.surface~=p.surface_index then return end
  local inv=backpack(p)
  if not inv or not current.root.valid or current.root~=inv then return end
  for _,entry in ipairs(current.path) do
    local s=item_at(inv,entry)
    if not s or not s.is_blueprint_book then return end
    inv=s.get_inventory(defines.inventory.item_main)
    if not inv then return end
  end
  return inv
end

local function name(s)
  if s.label and #s.label>0 and #s.label<=240 then return s.label end
end

local function describe(s,slot,p)
  -- A library record has no inventory or item_number. Keep its original in
  -- Factorio and only copy the selected page when the player chooses Use.
  local bookType
  if p then bookType=s.type=="blueprint-book" else bookType=s.is_blueprint_book end
  local row={slot=slot,book=bookType,label=name(s),icons={}}
  if p and not row.book and s.type~="blueprint" then
    row.planner=s.type
  elseif p and s.is_preview and not row.book then
    row.pending=true
  elseif row.book then
    local active
    if p then
      row.count=0
      for _ in pairs(s.contents) do row.count=row.count+1 end
      active=Catalog.selected_plan(p,s)
      if active and active.is_preview then active=nil end
    else
      local book=s.get_inventory(defines.inventory.item_main)
      row.count=book and #book or 0
      active=Catalog.selected_plan(nil,nil,s)
    end
    row.usable=active and active.is_blueprint_setup() or false
    if row.usable then row.active=name(active) end
  else
    row.usable=s.is_blueprint_setup()
    row.count=s.get_blueprint_entity_count()
    if row.usable and row.count==0 then row.tiles=#(s.get_blueprint_tiles() or {}) end
  end
  local icons=s.preview_icons
  if p and not row.book and row.usable and not next(icons or {}) then icons=s.default_icons end
  for _,icon in pairs(icons or {}) do
    if icon.signal and icon.signal.name and #row.icons<4 then
      row.icons[#row.icons+1]={id=icon.signal.name,kind=icon.signal.type or "item"}
    end
  end
  return row
end

local function page(inv,n,p)
  local first=n*page_size+1
  local entries=current.entries
  if n<0 or n%1~=0 or (n>0 and first>#entries) then return {error="invalid"} end
  local result={token=current.token,depth=#current.path,rows={},page=n,total=#entries,last=first+page_size>#entries}
  local folder=current.path[#current.path]
  if folder then result.folder=folder.label;result.slot=folder.slot end
  for i=first,math.min(#entries,first+page_size-1) do
    local entry=entries[i]
    local s
    if p then
      s=inv[entry.slot]
      if not s or not s.valid or s.record_id~=entry.record then return {error="changed"} end
    else
      s=item_at(inv,entry)
    end
    if not s then return {error="changed"} end
    result.rows[#result.rows+1]=describe(s,entry.slot,p)
  end
  return result
end

local function list(p,inv,path)
  serial=serial%2147483646+1
  current={token=serial,player=p.index,force=p.force_index,surface=p.surface_index,
    root=backpack(p),path=path,entries={},slots={}}
  for i=1,#inv do
    local s=inv[i]
    if s.valid_for_read and (s.is_blueprint or s.is_blueprint_book) and s.item_number then
      local entry={slot=i,number=s.item_number,label=name(s)}
      current.entries[#current.entries+1]=entry
      current.slots[i]=entry
    end
  end
  return page(inv,0)
end

local function put(inv,stack,label)
  if label~=nil and (type(label)~="string" or #label>192 or label:find("%c")) then return "invalid" end
  if label and label~="" then stack.label=label end
  -- Insertion also grows an empty book whose inventory has length zero.
  if not inv.can_insert(stack) or inv.insert(stack)~=1 then return "full" end
end

function Plans.store(p,cmd,stack)
  local inv=resolve(p,cmd.gesture)
  if not inv then return "changed" end
  local err=put(inv,stack,cmd.id)
  if not err then Plans.reset() end
  return err
end

local function create_book(p,inv,label)
  local tmp=game.create_inventory(1)
  local ok,err=pcall(function()
    if not tmp[1].set_stack{name="blueprint-book",count=1} then return "unsupported" end
    return put(inv,tmp[1],label)
  end)
  tmp.destroy()
  if not ok then error(err) end
  if err then return {error=err} end
  return list(p,inv,current.path)
end

-- Keep the two shelves separate from writable backpack destinations.
-- Re-resolve the whole path: a record can move while a drawer is open.
local function records(p,shelf,books)
  local items
  if shelf=="personal" then items=p.blueprints else items=game.blueprints end
  for _,entry in ipairs(books) do
    local r=items[entry.slot]
    if not r or not r.valid or r.record_id~=entry.record or r.type~="blueprint-book" then return end
    items=r.contents
  end
  return items
end

local function library(p,shelf,path,items,query)
  serial=serial%2147483646+1
  current={token=serial,player=p.index,force=p.force_index,surface=p.surface_index,
    shelf=shelf,path=path,entries={},slots={}}
  for slot,r in pairs(items) do
    if r.valid then
      local label=name(r)
      if not query or (label or ""):lower():find(query,1,true) then
        local entry={slot=slot,record=r.record_id,label=label}
        current.entries[#current.entries+1]=entry
        current.slots[slot]=entry
      end
    end
  end
  table.sort(current.entries,function(a,b) return a.slot<b.slot end)
  return page(items,0,p)
end

local function browse(p,cmd)
  local c=current
  if cmd.token~=c.token or c.player~=p.index or c.surface~=p.surface_index or c.force~=p.force_index then
    return {error="changed"}
  end
  local items=records(p,c.shelf,c.path)
  if not items then return {error="changed"} end
  if cmd.mode=="list" and type(cmd.page)=="number" then return page(items,cmd.page,p) end
  if cmd.mode=="search" and type(cmd.id)=="string" and #cmd.id<=192 then
    return library(p,c.shelf,c.path,items,cmd.id:lower())
  end
  if cmd.mode=="up" and #c.path>0 then
    table.remove(c.path)
    return library(p,c.shelf,c.path,records(p,c.shelf,c.path))
  end
  local entry=c.slots[cmd.slot]
  local r=entry and items[entry.slot]
  if not r or not r.valid or r.record_id~=entry.record then return {error="changed"} end
  if cmd.mode=="open" and r.type=="blueprint-book" then
    c.path[#c.path+1]=entry
    return library(p,c.shelf,c.path,r.contents)
  end
  if cmd.mode=="use" then
    local plan=Catalog.selected_plan(p,r)
    if not plan or plan.is_preview or not plan.is_blueprint_setup() then return {error="empty-plan"} end
    local err=Catalog.use_plan(p,plan,true)
    if err then return {error=err} end
    Plans.reset()
    return {used=true}
  end
  return {error="invalid"}
end

function Plans.request(p,cmd)
  if p.opened or not cmd.world or cmd.surface~=p.surface.name then return {error="changed"} end
  if cmd.mode=="root" then
    local inv=backpack(p)
    if not inv then return {error="backpack"} end
    return list(p,inv,{})
  end
  if cmd.mode=="personal" or cmd.mode=="shared" then
    return library(p,cmd.mode,{},records(p,cmd.mode,{}))
  end
  if current and current.shelf then return browse(p,cmd) end
  local inv=resolve(p,cmd.token)
  if not inv then return {error="changed"} end
  if cmd.mode=="list" and type(cmd.page)=="number" then return page(inv,cmd.page) end
  if cmd.mode=="newBook" then return create_book(p,inv,cmd.id) end
  if cmd.mode=="up" and #current.path>0 then
    table.remove(current.path)
    local parent=resolve(p,cmd.token)
    if not parent then Plans.reset();return {error="changed"} end
    return list(p,parent,current.path)
  end
  local entry=current.slots[cmd.slot]
  local s=item_at(inv,entry)
  if not s then return {error="changed"} end
  if cmd.mode=="open" and s.is_blueprint_book then
    local children=s.get_inventory(defines.inventory.item_main)
    if not children then return {error="changed"} end
    current.path[#current.path+1]=entry
    return list(p,children,current.path)
  end
  if cmd.mode=="use" then
    local plan=Catalog.selected_plan(p,nil,s)
    if not plan or not plan.is_blueprint_setup() then return {error="empty-plan"} end
    local err=Catalog.use_plan(p,plan,false)
    if err then return {error=err} end
    Plans.reset()
    return {used=true}
  end
  return {error="invalid"}
end
return Plans
