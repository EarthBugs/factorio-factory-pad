-- Remote view stays on the same player. Never create a new planet surface,
-- board a platform, or teleport the physical character.
local Label=require("catalog")
local World={}
local names={}
for name,k in pairs(defines.alert_type) do names[k]=name end
local function integer(n,m) return type(n)=="number" and n%1==0 and n>=0 and n<=m end
local function allowed(p,s)
  if not (s and s.valid) then return false end
  if s==p.surface or s==p.physical_surface then return true end
  if p.force.get_surface_hidden(s) then return false end
  local platform=s.platform
  if platform then return platform.valid and platform.force==p.force end
  local planet=s.planet
  return planet and planet.valid and p.force.is_space_location_unlocked(planet.name)
end
local function title(p,s)
  if s.platform then return s.platform.name,true end
  if s.planet then
    return Label.label(p,"space-location",s.planet.name,s.planet.prototype.localised_name)
  end
  return Label.label(p,"surface",s.name,s.localised_name)
end
local function origin(p,s)
  if p.physical_surface==s then return p.physical_position end
  if s.platform then
    local hub=s.platform.hub
    if hub and hub.valid then return hub.position end
    return {x=0,y=0}
  end
  if s==p.surface then return p.position end
  return p.force.get_spawn_position(s)
end
local function entry(p,s)
  local label,ok=title(p,s)
  local pos=origin(p,s)
  local location=s.platform and s.platform.space_location
  local orbit
  if location then
    local text,translated=Label.label(p,"space-location",location.name,location.localised_name)
    orbit=text
    ok=ok and translated
  end
  return {id=s.index,key=s.name,name=label,ready=ok,platform=s.platform and true or nil,
    planet=s.planet and s.planet.name or nil,home=p.physical_surface==s,active=p.surface==s,
    x=pos.x,y=pos.y,orbit=orbit}
end
local function surfaces(p,cmd)
  if cmd.mode=="switch" then
    if not integer(cmd.slot,4294967295) then return {error="invalid"} end
    local s=game.surfaces[cmd.slot]
    if not allowed(p,s) or s.name~=cmd.id then return {error="changed"} end
    if p.controller_type~=defines.controllers.remote or p.opened or not p.is_cursor_empty() then return {error="busy"} end
    if s~=p.surface then
      p.set_controller{type=defines.controllers.remote,surface=s,position=origin(p,s)}
      if p.surface~=s or p.controller_type~=defines.controllers.remote then return {error="changed"} end
    end
    return entry(p,s)
  end
  if cmd.mode~="list" or not integer(cmd.page or 0,100000) then return {error="invalid"} end
  local list={}
  for _,s in pairs(game.surfaces) do
    if allowed(p,s) then list[#list+1]=s.index end
  end
  table.sort(list)
  local start=(cmd.page or 0)*42
  local result={rows={},last=start+42>=#list}
  for i=start+1,math.min(start+42,#list) do
    local row=entry(p,game.surfaces[list[i]])
    if not row.ready then result.waiting=true end
    result.rows[#result.rows+1]=row
  end
  return result
end
local function describe(p,s,k,a)
  local e=a.target
  if e and not e.valid then e=nil end
  local pos=a.position or (e and e.position)
  local pr=a.prototype or (e and e.prototype)
  if e and e.type=="entity-ghost" then pr=e.ghost_prototype end
  local label,ready=title(p,s)
  local r={kind=names[k] or "custom",tick=a.tick,surface=s.index,key=s.name,title=label,
    x=pos and pos.x,y=pos and pos.y}
  if pr and pr.valid then
    local name,ok=Label.label(p,"entity",pr.name,pr.localised_name)
    r.name,r.id=name,pr.name
    ready=ready and ok
  end
  if a.icon then r.icon=a.icon.name;r.iconType=a.icon.type end
  if a.message then
    if type(a.message)=="string" then r.message=a.message:sub(1,512)
    else
      local key=helpers.table_to_json(a.message)
      if #key<512 then
        local text,ok=Label.label(p,"alert",key,a.message)
        if ok and text~=key then r.message=text end
        ready=ready and ok
      end
    end
  end
  return r,ready
end
local function alerts(p,cmd)
  if cmd.mode~="count" and cmd.mode~="list" then return {error="invalid"} end
  if not integer(cmd.page or 0,1000000) then return {error="invalid"} end
  local buckets,total,counts={},0,{}
  for index,types in pairs(p.get_alerts{}) do
    local s=game.surfaces[index]
    if allowed(p,s) then
      for kind,alerts in pairs(types) do
        if #alerts>0 and p.is_alert_enabled(kind) then
          local name=names[kind] or "custom"
          total=total+#alerts
          counts[name]=(counts[name] or 0)+#alerts
          if cmd.mode=="list" and (not cmd.code or cmd.code=="" or name==cmd.code) then
            buckets[#buckets+1]={s=s,k=kind,alerts=alerts}
          end
        end
      end
    end
  end
  if cmd.mode=="count" then return {total=total} end
  table.sort(buckets,function(a,b)
    if a.s==b.s then return a.k<b.k end
    if a.s==p.surface or b.s==p.surface then return a.s==p.surface end
    return a.s.index<b.s.index
  end)
  local first=(cmd.page or 0)*24
  local result={rows={},counts=counts,total=total}
  local n=0
  for _,group in ipairs(buckets) do
    local list=group.alerts
    for i=math.max(1,first-n+1),math.min(#list,first+24-n) do
      local row,ready=describe(p,group.s,group.k,list[i])
      result.rows[#result.rows+1]=row
      if not ready then result.waiting=true end
    end
    n=n+#list
  end
  result.filtered=n
  result.last=first+24>=n
  return result
end
local lastSave
function World.read(p,cmd)
  if cmd.action=="alerts" then return alerts(p,cmd) end
  if cmd.mode=="save-game" then
    if not cmd.world or game.is_multiplayer() then return {error="unsupported"} end
    if lastSave and game.tick-lastSave<300 then return {error="saving"} end
    game.auto_save("FactoryPad")
    lastSave=game.tick
    return {requested=true}
  end
  return surfaces(p,cmd)
end
return World
