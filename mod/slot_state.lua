-- Display-only hints. Never create a stack to represent a missing ingredient.
local Slots={}
local function accepts(q,target,op)
  if not target then return true end
  if not op or op=="=" then return q==target end
  local a,b=prototypes.quality[q].level,prototypes.quality[target].level
  return (op==">" and a>b) or (op=="<" and a<b) or ((op=="≥" or op==">=") and a>=b)
    or ((op=="≤" or op=="<=") and a<=b) or ((op=="≠" or op=="!=") and a~=b)
end

function Slots.requests(e,d,point)
  if not point or not point.valid or not point.enabled or d.active==false or d.kind=="signals" or e.type=="entity-ghost" then return end
  local incoming=point.targeted_items_deliver or {}
  local stock=e.type=="logistic-container" and e.get_inventory(defines.inventory.chest)
  local net=point.logistic_network
  local platform=e.type=="space-platform-hub" or e.type=="cargo-landing-pad"
  for _,row in ipairs(d.rows) do
    local target=math.ceil(row.min*(d.scale or 1))
    if row.kind=="item" and target>0 then
      local have,transit=0,0
      local choices={}
      for _,q in pairs(prototypes.quality) do
        if q.name~="quality-unknown" and accepts(q.name,row.quality,row.op) then
          local item={name=row.id,quality=q.name}
          choices[#choices+1]=item
          have=have+(stock or e).get_item_count(item)
        end
      end
      for _,v in pairs(incoming) do
        if v.name==row.id and accepts(v.quality or "normal",row.quality,row.op) then transit=transit+v.count end
      end
      if have<target then
        local missing=target-have-transit
        if missing<=0 then row.state="coming"
        elseif platform then row.state=transit>0 and "coming" or "short"
        elseif not net or not net.valid then row.state="offline"
        elseif d.kind=="robots" then
          local robot=prototypes.item[row.id].place_result
          local count=robot and robot.type=="construction-robot" and net.all_construction_robots or net.all_logistic_robots
          row.state=count>=missing and "waiting" or "short"
        elseif net.all_logistic_robots==0 then row.state="robots"
        else
          for _,item in ipairs(choices) do
            if net.can_satisfy_request(item,missing,d.buffers==true) then missing=0;break end
            if #choices>1 then
              local available=net.get_item_count(item)
              if not d.buffers then available=available-(net.get_supply_counts(item).buffer or 0) end
              missing=missing-math.max(0,available)
            end
          end
          row.state=missing<=0 and (transit>0 and "coming" or "waiting") or "short"
        end
      end
    end
  end
end

local function job(nets,s)
  local state="offline"
  for _,net in pairs(nets) do
    if net.valid then
      if net.all_construction_robots>0 then
        if s.remove or net.can_satisfy_request({name=s.id,quality=s.quality or "normal"},s.order,true) then
          return s.remove and "take" or "waiting"
        end
        state="short"
      elseif state=="offline" then state="builders" end
    end
  end
  return state
end

function Slots.inventory(p,e,info)
  if info.ghost then return end
  local networks
  for _,inv in ipairs(info.inventories) do
    local input=inv.role=="input"
    local recipe=info.recipe
    if recipe and (input or inv.role=="output") then
      local index=0
      for _,v in ipairs(input and recipe.inputs or recipe.outputs) do
        if v.kind=="item" then
          index=index+1
          if index>inv.size then break end
          local actual=inv.slots[tostring(index)]
          local name=actual and actual.id or v.id
          local amount=v.count
          if name~=v.id then
            for _,other in ipairs(input and recipe.inputs or recipe.outputs) do
              if other.id==name then amount=other.count;break end
            end
          end
          local count=actual and actual.count or 0
          if input and count<amount then
            if actual then actual.state="ingredient"
            else
              inv.hints=inv.hints or {}
              inv.hints[tostring(index)]={id=v.id,name=v.name,state="ingredient"}
            end
          elseif not input and actual and count>0 and
              (count+amount>prototypes.item[name].stack_size or
              (info.status=="full_output" and (#recipe.outputs==1 or count>=amount*2))) then
            actual.state="full"
          end
        end
      end
    end
    for _,s in pairs(inv.slots) do
      if s.order or s.remove then
        networks=networks or e.surface.find_logistic_networks_by_construction_area(e.position,p.force)
        s.state=job(networks,s)
      elseif inv.role=="trash" and s.count then
        local net=p.force.find_logistic_network_by_position(e.position,e.surface)
        s.state=not net and "offline" or net.all_logistic_robots==0 and "robots" or "take"
      elseif inv.role=="output" and s.count and s.count>=prototypes.item[s.id].stack_size then
        s.state="full"
      end
    end
  end
end
return Slots
