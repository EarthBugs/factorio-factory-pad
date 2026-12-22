-- The mod sends prototype ids and translated names. The Windows host can
-- resolve icons for known ids from its game install, separately from Lua.
local Catalog = {}
local rows, allowed, translations, language
local words, extra = {}, {}
local page_size = 32

local function eligible(item)
  if item.hidden then return false end
  if item.type == "rail-planner" then return true end
  if item.place_as_tile_result then return true end
  local entity = item.place_result
  return entity and not entity.flags["not-blueprintable"] and entity.selectable_in_game
end

local function prepare(p)
  if rows and language == p.locale then return end
  language = p.locale
  words, extra = {}, {}
  rows, allowed, translations = {}, {}, {}
  local labels, keys, groups = {}, {}, {}
  for id, item in pairs(prototypes.item) do
    if eligible(item) then
      local group = item.group
      local row = {id=id, name=id, category=group.name, section=item.subgroup.name}
      allowed[id] = true
      rows[#rows+1] = row
      -- prototypes.item is already ordered by group, subgroup and item.
      if not groups[group.name] then
        local g = {name=group.name}
        groups[group.name] = g
        labels[#labels+1], keys[#keys+1] = group.localised_name, g
      end
      row.group = groups[group.name]
      labels[#labels+1], keys[#keys+1] = item.localised_name, row
    end
  end
  local ids = p.request_translations(labels)
  for i, id in ipairs(ids) do translations[id] = keys[i] end
end

script.on_event(defines.events.on_string_translated, function(e)
  if extra[e.id] then
    local w=extra[e.id]
    if e.translated and #e.result>0 and #e.result<=180 then w.text=e.result end
    w.ready=true
    extra[e.id]=nil
    return
  end
  if not translations or not translations[e.id] then return end
  if e.translated and #e.result > 0 and #e.result <= 512 then
    translations[e.id].name = e.result
  end
  translations[e.id] = nil
end)

-- Use the running game's translations, including names contributed by mods.
-- A panel asks only for its visible slots or a single page of search results.
function Catalog.label(p, kind, id, source)
  prepare(p)
  local key=kind.."/"..id
  local w=words[key]
  if w then return w.text,w.ready end
  w={key=key,text=id,ready=false}
  words[key]=w
  local ticket=source and p.request_translation(source)
  if ticket then extra[ticket]=w else w.ready=true end
  return w.text,w.ready
end

function Catalog.waiting()
  return next(extra)~=nil
end

function Catalog.page(p, page, compact)
  prepare(p)
  if next(translations) then return {waiting=true} end
  local items = {}
  for i=page*page_size+1, math.min((page+1)*page_size, #rows) do
    local r = rows[i]
    items[#items+1] = {id=r.id, name=r.name, group=r.group.name, category=r.category, section=r.section}
  end
  local result={page=page,total=#rows,last=(page+1)*page_size>=#rows,items=items}
  -- The first catalogue pages compete with taps and live map samples.
  -- Keep the regular representation for older clients and short pages.
  if compact and #items>=6 then
    local raw=helpers.table_to_json(items)
    local packed=helpers.encode_string(raw)
    if #packed+16<#raw then
      result.items=nil
      result.packed=packed
    end
  end
  -- Filled barrels use one shared icon with two fluid-coloured overlays.
  -- Pass only the live colours, including changes made by other mods.
  if page==0 then
    local colors={}
    local count=0
    for name,f in pairs(prototypes.fluid) do
      local id=name.."-barrel"
      if prototypes.item[id] and not prototypes.item[id].hidden and #id<=96 then
        local a,b=f.base_color,f.flow_color
        colors[id]={a.r,a.g,a.b,b.r,b.g,b.b}
        count=count+1
        if count==96 then break end
      end
    end
    result.barrels=colors
  end
  return result
end

function Catalog.pick(p, id)
  prepare(p)
  if allowed[id] and p.clear_cursor() then p.cursor_ghost = id end
end

function Catalog.selected_plan(p,r,s)
  if r then
    for _=1,16 do
      if not r or not r.valid then return end
      if r.type=="blueprint" then return r end
      if r.type~="blueprint-book" then return end
      r=r.get_selected_record(p)
    end
    return
  end
  while s and s.valid and s.valid_for_read do
    if s.is_blueprint then return s end
    if not s.is_blueprint_book or not s.active_index then return end
    local book=s.get_inventory(defines.inventory.item_main)
    if not book or s.active_index<1 or s.active_index>#book then return end
    s=book[s.active_index]
  end
end

-- Copy the contents to the game's clipboard. Never move a linked original out
-- of the player's inventory or change a record in the blueprint library.
function Catalog.use_plan(p,plan,record)
  if not plan or not plan.is_blueprint_setup() then return "special" end
  -- add_to_clipboard can consume its argument. Transfer a private copy in
  -- both cases, including when the source is already a real item stack.
  local tmp=game.create_inventory(1)
  local ok,done=pcall(function()
    if record then
      if tmp[1].import_stack(plan.export_record())~=0 then return false end
    elseif not tmp[1].set_stack(plan) then return false end
    p.add_to_clipboard(tmp[1])
    return true
  end)
  tmp.destroy()
  if not ok or not done then return "special" end
  if not p.clear_cursor() then return "changed" end
  p.activate_paste()
  if not p.is_cursor_blueprint() then return "paste" end
end

local function use_link(p,v)
  local rec=v.type=="record" and v.record
  local stack=v.type=="item" and v.item and v.item.valid and v.item.item_stack
  return Catalog.use_plan(p,Catalog.selected_plan(p,rec,stack),rec)
end

local function describe(p,v)
  if not v then return nil,"/normal" end
  local link=v.type=="record" and v.record or v.type=="item" and v.item
  local id,quality,label,plan
  if link and link.valid then
    id=link.name
    plan=link.type=="blueprint" or link.type=="blueprint-book"
    if plan then
      if v.type=="record" then label=link.label
      elseif link.item_stack then label=link.item_stack.label end
    end
    if v.type=="item" then quality=link.quality.name end
  elseif v.filter then
    id=v.filter.name
    quality=v.filter.quality
  end
  id=id or v.type
  local pr=prototypes.item[id]
  local name=Catalog.label(p,"item",id,pr and pr.localised_name)
  if label and #label>0 and #label<=180 then name=label end
  quality=quality or "normal"
  local key=v.type.."/"..id.."/"..quality
  return {id=id,name=name,quality=quality,locked=v.type~="filter",plan=plan},key,link
end

-- A quickbar slot can refer to a particular blueprint or remote. Only edit
-- ordinary item filters. Stale clicks cannot update a different page.
local quick_snapshot
local quick_serial=0
function Catalog.quick(p,cmd)
  prepare(p)
  local page=p.get_active_quick_bar_page(1) or 1
  local width=p.quick_bar_width
  local n=cmd.page
  if cmd.mode=="items" then
    if type(n)~="number" or n%1~=0 or n<0 or n>4096 then return {error="invalid"} end
    local out,count={},0
    local more,waiting=false,false
    for id,pr in pairs(prototypes.item) do
      if not pr.hidden and not pr.has_flag("only-in-cursor") then
        if count>=n*48 then
          if #out>=48 then more=true;break end
          local name,ready=Catalog.label(p,"item",id,pr.localised_name)
          local group,done=Catalog.label(p,"group",pr.group.name,pr.group.localised_name)
          if not ready or not done then waiting=true end
          out[#out+1]={id=id,name=name,group=group,category=pr.group.name}
        end
        count=count+1
      end
    end
    return {page=n,items=out,last=not more,waiting=waiting}
  elseif cmd.mode=="page" then
    if type(n)~="number" or n%1~=0 or n<1 or n>10 then return {error="invalid"} end
    if cmd.token and (not quick_snapshot or cmd.token~=quick_snapshot.token or page~=quick_snapshot.page) then
      return {error="changed"}
    end
    p.set_active_quick_bar_page(1,n)
    page=p.get_active_quick_bar_page(1) or n
  elseif cmd.mode=="set" or cmd.mode=="empty" or cmd.mode=="use" then
    local i=cmd.slot
    if type(i)~="number" or i%1~=0 or i<1 or i>width or n~=page or not quick_snapshot or
        cmd.token~=quick_snapshot.token or page~=quick_snapshot.page then return {error="changed"} end
    local v=p.get_quick_bar_slot(page,i)
    local desc,key,link=describe(p,v)
    if quick_snapshot.ids[i]~=key or quick_snapshot.links[i]~=link then return {error="changed"} end
    if desc and desc.locked then
      if cmd.mode~="use" or not desc.plan then return {error="special"} end
      local problem=use_link(p,v)
      if problem then return {error=problem} end
    elseif cmd.mode=="set" then
      local pr=type(cmd.id)=="string" and prototypes.item[cmd.id]
      if not pr or pr.hidden or pr.has_flag("only-in-cursor") then return {error="invalid"} end
      p.set_quick_bar_slot(page,i,{type="filter",filter={name=cmd.id,quality="normal"}})
    elseif cmd.mode=="empty" then p.set_quick_bar_slot(page,i,nil)
    else
      if not desc or not allowed[desc.id] then return {error="not-building"} end
      if not p.clear_cursor() then return {error="changed"} end
      p.cursor_ghost={name=desc.id,quality=desc.quality}
    end
  end
  local slots,ids,links={},{},{}
  local relinked=false
  for i=1,width do
    local desc,key,link=describe(p,p.get_quick_bar_slot(page,i))
    slots[tostring(i)],ids[i],links[i]=desc,key,link
    if quick_snapshot and quick_snapshot.links[i]~=link then relinked=true end
  end
  local key=page..":"..table.concat(ids,"|")
  if not quick_snapshot or relinked or quick_snapshot.key~=key then
    quick_serial=quick_serial%2147483646+1
    quick_snapshot={ids=ids,page=page,key=key,links=links,token=quick_serial}
  end
  return {page=page,width=width,slots=slots,token=quick_snapshot.token}
end

return Catalog
