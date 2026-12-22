-- A pole identifies a subnetwork. Power switches can connect several of
-- these to one live grid. Never cache a network across a pole inspection.
local Labels=require("catalog")
local Power={}
local periods={"five_seconds","one_minute","ten_minutes","one_hour","ten_hours","fifty_hours","two_hundred_fifty_hours","one_thousand_hours"}
local function rounded(n) return math.floor(n+.5) end
local function breakdown(p,stat,period,kind)
  local ids=kind=="input" and stat.input_counts or stat.output_counts
  local rows={}
  local options={category=kind,precision_index=defines.flow_precision_index[periods[period]],count=false}
  for id in pairs(ids) do
    local pr=prototypes.entity[id]
    if pr then
      options.name=id
      local watts=stat.get_flow_count(options)*60
      if watts>.01 then rows[#rows+1]={id=id,watts=rounded(watts)} end
    end
  end
  table.sort(rows,function(a,b) if a.watts==b.watts then return a.id<b.id end return a.watts>b.watts end)
  local data={total=#rows,rows={},trend={}}
  for i=1,math.min(24,#rows) do
    local r=rows[i]
    r.name=Labels.label(p,"entity",r.id,prototypes.entity[r.id].localised_name)
    data.rows[i]=r
    -- Group the 300 samples in the selected game window into 60 bins.
    -- Only graph the top contributors, named in the UI, to bound Lua work.
    if i<=5 then
      options.name=r.id
      for j=1,60 do
        options.sample_index=1+(60-j)*5
        data.trend[j]=rounded((data.trend[j] or 0)+60*stat.get_flow_count(options))
      end
    end
  end
  return data
end
function Power.period(state,v)
  if type(v)~="number" or v%1~=0 or not periods[v] then return false end
  state.powerPeriod=v
  return true
end
function Power.read(p,e,state)
  local period=state.powerPeriod or 1
  local sub=e.electric_network
  if not sub or not sub.valid then return {offline=true,period=period} end
  local grid=sub.parent_network
  if not grid or not grid.valid then return {offline=true,period=period} end
  local f=grid.flow_last_tick
  local store=grid.get_accumulators_energy{}
  local out={id=sub.id,period=period,
    used=rounded(f.total_transfer*60),demand=rounded(f.maximum_consumption*60),
    available=rounded(f.maximum_production*60),
    demandRatio=f.consumption_satisfaction,outputRatio=f.production_satisfaction,
    stored=rounded(store.energy),capacity=rounded(store.capacity)}
  local stats=grid.statistics
  out.consumption=breakdown(p,stats,period,"input")
  out.production=breakdown(p,stats,period,"output")
  return out
end
return Power
