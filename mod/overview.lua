-- Current single-player force only. Counts and research are read from the
-- running game, including prototypes supplied by the current mod list.
local Labels=require("catalog")
local Overview={}
local latest={}
local function integer(n,a,b) return type(n)=="number" and n%1==0 and n>=a and n<=b end
local function name(p,kind,id,pr)
  return Labels.label(p,kind,id,pr and pr.localised_name)
end
local periods={"five_seconds","one_minute","ten_minutes","one_hour","ten_hours","fifty_hours","two_hundred_fifty_hours","one_thousand_hours"}
local function statistics(p,cmd)
  local f,s=p.force,p.surface
  local kind,counts,protos
  if cmd.mode=="item" then kind="item";counts=f.get_item_production_statistics(s);protos=prototypes.item
  elseif cmd.mode=="fluid" then kind="fluid";counts=f.get_fluid_production_statistics(s);protos=prototypes.fluid
  elseif cmd.mode=="build" then kind="entity";counts=f.get_entity_build_count_statistics(s);protos=prototypes.entity
  elseif cmd.mode=="kill" then kind="entity";counts=f.get_kill_count_statistics(s);protos=prototypes.entity
  else return {error="invalid"} end
  if not integer(cmd.slot,0,#periods) then return {error="invalid"} end
  local idx=cmd.slot>0 and defines.flow_precision_index[periods[cmd.slot]]
  local function amount(id,category,n)
    if not idx then return n or 0 end
    return counts.get_flow_count{category=category,name=id,precision_index=idx,count=true}
  end
  local input,output=counts.input_counts,counts.output_counts
  local ids={}
  for k in pairs(input) do ids[k]=true end
  for k in pairs(output) do ids[k]=true end
  local rows={}
  for id in pairs(ids) do
    local a,b=amount(id,"input",input[id]),amount(id,"output",output[id])
    if a~=0 or b~=0 then
      rows[#rows+1]={id=id,kind=kind,plus=a,minus=b}
    end
  end
  table.sort(rows,function(a,b)
    local x,y=a.plus+a.minus,b.plus+b.minus
    if x==y then return a.id<b.id end
    return x>y
  end)
  return {rows=rows,kind=kind,surface=s.name}
end
local function queueOf(force)
  local list,planned={},{}
  for _,t in pairs(force.research_queue or {}) do
    list[#list+1]=t.name
    planned[t.name]=#list
  end
  return list,planned
end
local function available(t,planned)
  if not t or t.researched or not t.enabled or t.prototype.hidden or t.prototype.research_trigger or planned[t.name] then return false end
  for k,v in pairs(t.prerequisites) do if not v.researched and not planned[k] then return false end end
  return true
end
local function tech(p,cmd)
  local f=p.force
  local queue,planned=queueOf(f)
  local function row(t)
    local trigger=t.prototype.research_trigger
    local state=t.researched and "done" or planned[t.name] and "queue" or available(t,planned) and "ready" or "locked"
    local v={id=t.name,kind="technology",state=state,order=planned[t.name],level=t.level,
      progress=f.current_research==t and f.research_progress or t.saved_progress,trigger=trigger and trigger.type}
    if not trigger then
      v.count=t.research_unit_count
      v.seconds=t.research_unit_energy/60
      v.packs={}
      for _,part in pairs(t.research_unit_ingredients) do v.packs[#v.packs+1]={part.name,part.amount} end
    end
    return v
  end
  if cmd.mode=="add" or cmd.mode=="drop" then
    if not integer(cmd.slot,0,10000) or cmd.slot~=#queue or type(cmd.id)~="string" then return {error="changed"} end
    local t=f.technologies[cmd.id]
    if cmd.mode=="add" then
      if not available(t,planned) or not f.add_research(t) then return {error="queueChanged"} end
    else
      -- Only remove the last entry. Never silently discard dependent work.
      if #queue<1 or queue[#queue]~=cmd.id then return {error="changed"} end
      if #queue==1 then f.cancel_current_research()
      else table.remove(queue);f.research_queue=queue end
    end
    latest.research=nil
    return {saved=true}
  end
  if cmd.mode=="detail" then
    local t=type(cmd.id)=="string" and f.technologies[cmd.id]
    if not t or t.prototype.hidden then return {error="changed"} end
    local r=row(t)
    r.prerequisites={}
    r.recipes={}
    for id,k in pairs(t.prerequisites) do
      if #r.prerequisites<32 then
        r.prerequisites[#r.prerequisites+1]={id=id,done=k.researched or planned[id]~=nil,name=(name(p,"technology",id,k))}
      end
    end
    for _,eff in pairs(t.prototype.effects or {}) do
      if eff.type=="unlock-recipe" and #r.recipes<30 then
        local id=type(eff.recipe)=="string" and eff.recipe or eff.recipe.name
        r.recipes[#r.recipes+1]={id=id,name=(name(p,"recipe",id,f.recipes[id]))}
      end
    end
    return r
  end
  local rows={}
  for _,t in pairs(f.technologies) do
    if not t.prototype.hidden and (t.enabled or t.visible_when_disabled or t.researched) then rows[#rows+1]=row(t) end
  end
  local rank={queue=1,ready=2,locked=3,done=4}
  for i,r in ipairs(rows) do r.index=i end
  table.sort(rows,function(a,b)
    if a.state~=b.state then return rank[a.state]<rank[b.state] end
    return (a.order or a.index)<(b.order or b.index)
  end)
  return {rows=rows,kind="technology",queue=queue}
end
function Overview.reset() latest={} end
function Overview.read(p,cmd)
  local research=cmd.action=="research"
  if research and cmd.mode~="list" then return tech(p,cmd) end
  if not integer(cmd.page,0,4096) or not integer(cmd.gesture,0,2147483647) then return {error="invalid"} end
  local data=latest[cmd.action]
  if cmd.page==0 and (not data or data.seq~=cmd.gesture) then
    data=research and tech(p,cmd) or statistics(p,cmd)
    if data.error then return data end
    data.seq=cmd.gesture
    data.surfaceIndex=p.surface_index
    data.force=p.force.index
    latest[cmd.action]=data
  end
  if not data or data.seq~=cmd.gesture or data.surfaceIndex~=p.surface_index or data.force~=p.force.index then return {error="changed"} end
  local rows={}
  local waiting=false
  for i=cmd.page*32+1, math.min(#data.rows,cmd.page*32+32) do
    local v=data.rows[i]
    local list=research and p.force.technologies or data.kind=="item" and prototypes.item or data.kind=="fluid" and prototypes.fluid or prototypes.entity
    local title,ok=name(p,data.kind,v.id,list[v.id])
    if not ok then waiting=true end
    v.name=title
    rows[#rows+1]=v
  end
  return {rows=rows,waiting=waiting,last=(cmd.page+1)*32>=#data.rows,total=#data.rows,queue=data.queue,surface=data.surface}
end
return Overview
