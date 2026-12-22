-- Read-only circuit and logistics pages for the spot selected on the map.
local Camera=require("camera")
local Labels=require("catalog")
local Networks={}
local snapshot
function Networks.reset() snapshot=nil end
local function visible(p,pos)
  return p.force.is_chunk_visible(p.surface,{math.floor(pos.x/32),math.floor(pos.y/32)})
end
local function node(p,pos)
  local first
  for _,e in pairs(p.surface.find_entities_filtered{area={{pos.x-.34,pos.y-.34},{pos.x+.34,pos.y+.34}},force=p.force,limit=48}) do
    if e.valid and e.type~="entity-ghost" and e.type~="item-request-proxy" and e.prototype.selectable_in_game and visible(p,e.position) then
      if e.type=="electric-pole" or e.type:find("combinator") then return e end
      first=first or e
    end
  end
  return first
end
local function wire_rows(e,s,filter,port)
  if not e then return end
  s.id=e.name
  s.networks={}
  local seen={}
  local function read(w,color,direction)
    if filter and color~=filter then return end
    if port and direction~="both" and port~=direction then return end
    local ok,net=pcall(e.get_circuit_network,defines.wire_connector_id[w])
    if not ok or not net or not net.valid then return end
    local key=color..net.network_id
    if seen[key] then return end
    seen[key]=true
    s.networks[#s.networks+1]={color=color,side=direction,id=net.network_id,count=net.connected_circuit_count}
    for _,v in pairs(net.signals or {}) do
      local q=v.signal.quality or "normal"
      s.rows[#s.rows+1]={color=color,side=direction,network=net.network_id,kind=v.signal.type or "item",
        id=v.signal.name,quality=q,count=v.count}
    end
  end
  for _,color in ipairs({"red","green"}) do
    if e.type=="arithmetic-combinator" or e.type=="decider-combinator" or e.type=="selector-combinator" then
      read("combinator_input_"..color,color,"in")
      read("combinator_output_"..color,color,"out")
    else read("circuit_"..color,color,"both") end
  end
end

local function inventory(p,pos,s,filter)
  local net=p.force.find_logistic_network_by_position(pos,p.surface)
  if not net then
    local list=p.surface.find_logistic_networks_by_construction_area(pos,p.force)
    net=list[1]
    s.constructionOnly=true
  end
  if not net or not net.valid then return end
  s.logistic={id=net.network_id,title=net.custom_name,ports=#net.cells,
    free=net.available_logistic_robots,total=net.all_logistic_robots,
    builders=net.available_construction_robots,construction=net.all_construction_robots}
  s.source=net
  local index={}
  local function get(id,q)
    q=q or "normal"
    local key=id.."\n"..q
    local r=index[key]
    if not r then
      r={id=id,kind="item",count=0,quality=q,wanted=0,inFlight=0,missing=0}
      s.rows[#s.rows+1]=r
      index[key]=r
    end
    return r
  end
  if filter then
    get(filter.name,filter.quality).count=net.get_item_count(filter)
  else
    for _,v in pairs(net.get_contents()) do
      local r=get(v.name,v.quality)
      r.count=v.count
    end
  end
  local function matches(v)
    return not filter or (filter.name==v.name and filter.quality==(v.quality or "normal"))
  end
  -- Quantities in transit and gaps are specific to requesting/buffer chests.
  -- Supply counts below come from the engine, including existing reservations.
  local scanned=0
  for _,point in pairs(net.requester_points) do
    if point.valid and point.enabled and point.owner and point.owner.valid and point.owner.type=="logistic-container" then
      scanned=scanned+1
      if scanned>4096 then s.truncated=true;break end
      local incoming={}
      for _,v in pairs(point.targeted_items_deliver or {}) do
        if matches(v) then
          local r=get(v.name,v.quality)
          r.inFlight=r.inFlight+v.count
          incoming[r]=(incoming[r] or 0)+v.count
        end
      end
      for _,f in pairs(point.filters or {}) do
        if f.name and f.count and f.count>0 and (not f.type or f.type=="item") and matches(f) then
          if f.comparator and f.comparator~="=" then s.qualityFilter=true
          else
            local r=get(f.name,f.quality)
            local here=point.owner.get_item_count({name=r.id,quality=r.quality})
            r.wanted=r.wanted+f.count
            r.missing=r.missing+math.max(0,f.count-here-(incoming[r] or 0))
          end
        end
      end
    end
  end
  s.logistic.requesters=math.min(4096,scanned)
end

local function supply(net,row)
  local q={name=row.id,quality=row.quality}
  local counts=net.get_supply_counts(q)
  row.supply={active=counts["active-provider"] or 0,passive=counts["passive-provider"] or 0,
    buffer=counts.buffer or 0,storage=counts.storage or 0}
  row.satisfied=net.can_satisfy_request(q,math.max(1,row.missing),false)
end

-- A slot only needs one quality of one item. Keep this independent from the
-- paginated snapshot in the network drawer.
function Networks.stock(p,pos,id,quality)
  local s={rows={}}
  inventory(p,pos,s,{name=id,quality=quality or "normal"})
  if not s.source then return {offline=true} end
  local row=s.rows[1]
  supply(s.source,row)
  row.constructionOnly=s.constructionOnly
  row.partial=s.truncated or s.qualityFilter
  return row
end

local function label(p,r)
  local pr
  if r.kind=="item" then pr=prototypes.item[r.id]
  elseif r.kind=="fluid" then pr=prototypes.fluid[r.id]
  elseif r.kind=="virtual" then pr=prototypes.virtual_signal[r.id] end
  return Labels.label(p,r.kind,r.id,pr and pr.localised_name)
end

function Networks.read(p,cmd,attached)
  -- The generic pocket dispatcher passes the held tool as argument 3.
  -- Only Station.channel supplies a verified entity.
  if cmd.mode~="attached" then attached=nil end
  local pos=attached and attached.position or Camera.input(p,cmd)
  if not pos or not visible(p,pos) then return {error="fog"} end
  if type(cmd.page)~="number" or cmd.page%1~=0 or cmd.page<0 or cmd.page>4096 then return {error="invalid"} end
  if cmd.mode=="attached" then
    if not attached or (cmd.id~="red" and cmd.id~="green") or (cmd.code~="input" and cmd.code~="output") then
      return {error="invalid"}
    end
  elseif cmd.mode~="signal" and cmd.mode~="logistics" then return {error="invalid"} end
  if cmd.page==0 and (attached or not snapshot or cmd.gesture~=snapshot.seq) then
    local s={pos=pos,surface=p.surface_index,seq=cmd.gesture,mode=cmd.mode,rows={}}
    if attached then
      s.attached=attached
      s.port,s.color=cmd.code,cmd.id
      wire_rows(attached,s,cmd.id,cmd.code=="input" and "in" or "out")
    elseif cmd.mode=="signal" then wire_rows(node(p,pos),s) else inventory(p,pos,s) end
    table.sort(s.rows,function(a,b)
      if a.count==b.count then return a.id<b.id end
      return a.count>b.count
    end)
    snapshot=s
  end
  local s=snapshot
  if attached and (not s or s.attached~=attached or s.color~=cmd.id or s.port~=cmd.code) then return {error="changed"} end
  if not s or s.seq~=cmd.gesture or s.mode~=cmd.mode or s.surface~=p.surface_index or
     s.pos.x~=pos.x or s.pos.y~=pos.y or (s.source and not s.source.valid) then return {error="changed"} end
  local start=cmd.page*40
  local result={mode=s.mode,rows={},networks=s.networks,id=s.id,logistic=s.logistic,
    total=#s.rows,constructionOnly=s.constructionOnly,truncated=s.truncated,qualityFilter=s.qualityFilter,
    last=start+40>=#s.rows,page=cmd.page}
  for i=start+1,math.min(#s.rows,start+40) do
    local row=s.rows[i]
    local name,ready=label(p,row)
    if not ready then result.waiting=true end
    row.name=name
    if s.source and not row.supply then supply(s.source,row) end
    result.rows[#result.rows+1]=row
  end
  return result
end
return Networks
