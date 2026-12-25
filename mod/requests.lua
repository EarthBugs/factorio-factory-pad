-- Edit one section of the selected entity. This also works on ghosts.
-- A shared group must never be edited from a local chest: other buildings
-- may be linked to it. Add a private section instead.
local Labels=require("catalog")
local Requests={}
local Slots=require("slot_state")
local window=24
local function integer(v,a,b) return type(v)=="number" and v%1==0 and v>=a and v<=b end
local members={
  ["logistic-container"]="logistic_container",["roboport"]="roboport_requester",
  ["car"]="car_requester",["spider-vehicle"]="spidertron_requester",
  ["space-platform-hub"]="space_platform_hub_requester",["cargo-landing-pad"]="cargo_landing_pad_requester",
  ["rocket-silo"]="rocket_silo_requester"
}
local function source(e)
  local ghost=e.type=="entity-ghost"
  local t=ghost and e.ghost_type or e.type
  local pr=ghost and e.ghost_prototype or e.prototype
  local mode=t=="logistic-container" and pr.logistic_mode
  if t=="logistic-container" and mode~="requester" and mode~="buffer" then return end
  if not members[t] and t~="constant-combinator" then return end
  local sets=e.get_logistic_sections()
  if not sets then return end
  local point=members[t] and e.get_logistic_point(defines.logistic_member_index[members[t]])
  local kind=t=="constant-combinator" and "signals" or t=="roboport" and "robots" or "stock"
  local d={kind=kind,count=sets.sections_count}
  if point and kind=="stock" then
    d.enabled=point.enabled
    if mode=="requester" or mode=="buffer" then d.trash=point.trash_not_requested end
  end
  if mode=="requester" then d.buffers=e.request_from_buffers end
  return sets,point,d
end
local function current(e,state)
  local sets,point,d=source(e)
  if not sets then return end
  d.page=math.min(state.section or 1, math.max(d.count,1))
  local section=d.count>0 and sets.get_section(d.page)
  local filters={}
  if section then
    d.active=section.active
    d.manual=section.is_manual
    d.group=section.group
    d.scale=section.multiplier
    d.editable=d.manual and d.group==""
    filters=section.filters
  end
  -- Re-read the actual game state before each edit. Only successful reads
  -- refresh the browser's revision, including edits made at the computer.
  local stamp=helpers.table_to_json{section=d,filters=filters}
  if state.stamp~=stamp then
    state.stamp=stamp
    state.revision=((state.revision or 0)%2147483646)+1
  end
  d.rev=state.revision
  return d,section,filters,sets,point
end
local function signal(kind,name)
  local list=kind=="item" and prototypes.item or kind=="fluid" and prototypes.fluid or
    kind=="virtual" and prototypes.virtual_signal
  if list and type(name)=="string" then return list[name] end
end
function Requests.read(p,e,state)
  local d,s,filters,sets,point=current(e,state)
  if not d then return end
  d.rows={}
  local rows={}
  local empty
  for i=1,#filters do
    local f=filters[i]
    if f.value and f.value.name then
      rows[#rows+1]=i
    elseif not empty then empty=i end
  end
  d.free=empty or #filters+1
  d.total=#rows
  d.pages=math.max(1,math.ceil(#rows/window))
  d.chunk=math.min(state.chunk or 1,d.pages)
  for j=(d.chunk-1)*window+1,math.min(#rows,d.chunk*window) do
    local i=rows[j]
    local f=filters[i]
    local v=f.value
    local kind=v.type or "item"
    local pr=signal(kind,v.name)
    local name=pr and Labels.label(p,kind,v.name,pr.localised_name) or v.name
    d.rows[#d.rows+1]={slot=i,kind=kind,id=v.name,name=name,quality=v.quality,op=v.comparator,
      min=f.min or 0,max=f.max}
  end
  Slots.requests(e,d,point)
  return d
end
function Requests.edit(e,state,cmd)
  local d,s,filters,sets,point=current(e,state)
  if not d or cmd.gesture~=d.rev then return "changed" end
  local mode=cmd.mode
  if mode=="group" or mode=="removeGroup" then
    if not s or not d.manual or d.page~=cmd.page then return "changed" end
    if mode=="group" then
      if type(cmd.id)~="string" or #cmd.id>240 or cmd.id:find("%c") then return "invalid" end
      -- Change only this section's membership. Never write linked filters.
      if not pcall(function() s.group=cmd.id end) then return "invalid" end
    else
      if cmd.code~="confirm" or not sets.remove_section(cmd.page) then return "invalid" end
      state.section=math.max(1,d.page-1)
    end
    state.chunk=1
    return
  end
  if mode=="page" then
    if not integer(cmd.page,1,d.count) or not integer(cmd.slot,1,1000) then return "invalid" end
    state.section=cmd.page
    state.chunk=cmd.slot
    return
  elseif mode=="add" then
    if d.count>=100 then return "invalid" end
    local added=sets.add_section()
    if not added then return "invalid" end
    state.section=added.index
    state.chunk=1
    return
  elseif mode=="enabled" or mode=="trash" or mode=="buffers" or mode=="active" then
    if type(cmd.on)~="boolean" or d[mode]==nil then return "invalid" end
    if mode=="enabled" then point.enabled=cmd.on
    elseif mode=="trash" then point.trash_not_requested=cmd.on
    elseif mode=="buffers" then e.request_from_buffers=cmd.on
    elseif mode=="active" and d.manual then s.active=cmd.on
    else return "invalid" end
    return
  end
  if not s or not d.editable or d.page~=cmd.page then return "changed" end
  if mode=="drop" then
    for _,f in pairs(filters) do if f.value then return "changed" end end
    if d.count<=1 or not sets.remove_section(cmd.page) then return "invalid" end
    state.section=math.max(1,d.page-1)
    state.chunk=1
    return
  end
  local index=cmd.slot
  if not integer(index,1,math.min(1000,#filters+1)) then return "invalid" end
  local old=filters[index] and filters[index].value
  if mode=="clear" then
    if not old or old.name~=cmd.id then return "changed" end
    s.clear_slot(index)
    return
  end
  if mode~="set" then return "invalid" end
  local is_signal=d.kind=="signals"
  local kind=is_signal and cmd.code or "item"
  local pr=signal(kind,cmd.id)
  if not pr or pr.hidden or (kind=="item" and pr.has_flag("only-in-cursor")) then return "invalid" end
  if d.kind=="robots" and not (pr.place_result and
    (pr.place_result.type=="logistic-robot" or pr.place_result.type=="construction-robot")) then return "robots" end
  if not integer(cmd.value,is_signal and -2147483648 or 0,2147483647) then return "invalid" end
  local max
  if not is_signal and cmd.code and cmd.code~="" then
    if type(cmd.code)~="string" or not cmd.code:match("^%d+$") then return "invalid" end
    max=tonumber(cmd.code)
    if not integer(max,cmd.value,2147483647) then return "invalid" end
  end
  local v={type=kind,name=pr.name}
  if kind=="item" then v.quality="normal" end
  if old and old.name==pr.name and (old.type or "item")==kind then v=old end
  for i,f in pairs(filters) do
    if i~=index and f.value and f.value.name==v.name and (f.value.type or "item")==kind and
      f.value.quality==v.quality and (f.value.comparator or "=")==(v.comparator or "=") then return "duplicate" end
  end
  local ok,duplicate=pcall(s.set_slot,index,{value=v,min=cmd.value,max=max})
  if not ok then return "invalid" end
  if duplicate then return "duplicate" end
  local got=s.get_slot(index)
  if not got.value or got.value.name~=v.name or got.min~=cmd.value then return "invalid" end
  local number=0
  for i=1,index do if i==index or (filters[i] and filters[i].value) then number=number+1 end end
  state.chunk=math.ceil(number/window)
end
return Requests
