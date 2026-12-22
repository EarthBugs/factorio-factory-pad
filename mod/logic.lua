-- Structured fields for combinators and speakers. The browser sends only a
-- displayed row number and one typed value. Rebuild and check the configuration
-- before applying it so an edit can't hit a newly rearranged condition.
local Labels=require("catalog")
local Logic={}
local supported={
  ["arithmetic-combinator"]=true,["decider-combinator"]=true,
  ["selector-combinator"]=true,["programmable-speaker"]=true
}
local ops={"*","/","+","-","%","^","<<",">>","AND","OR","XOR"}
local compare={"<",">","=","≥","≤","≠"}
local function signal_prototype(t,id)
  if not id then return end
  if t=="item" or t==nil then return prototypes.item[id] end
  if t=="fluid" then return prototypes.fluid[id] end
  if t=="virtual" then return prototypes.virtual_signal[id] end
end
local function signal_info(p,v)
  if not v or not v.name then return end
  local t=v.type or "item"
  local pr=signal_prototype(t,v.name)
  return {kind=t,id=v.name,quality=v.quality,name=Labels.label(p,t,v.name,pr and pr.localised_name)}
end
local function parse(c,cmd)
  if c.type=="switch" then
    if type(cmd.on)=="boolean" then return true,cmd.on end
  elseif c.type=="number" then
    local n=cmd.value
    if type(n)=="number" and n%1==0 and n>=c.min and n<=c.max then return true,n end
  elseif c.type=="text" then
    if type(cmd.id)=="string" and #cmd.id<=240 and not cmd.id:find("%c") then return true,cmd.id end
  elseif c.type=="choice" then
    for _,v in ipairs(c.options) do if cmd.code==v then return true,v end end
  elseif c.type=="signal" then
    if cmd.code=="reset" and not c.fixed then return true,nil end
    if type(cmd.id)~="string" or not cmd.code then return end
    local pr=signal_prototype(cmd.code,cmd.id)
    if pr and (cmd.code~="virtual" or not pr.special or c.special) then
      return true,{name=cmd.id,type=cmd.code}
    end
  elseif c.type=="action" and cmd.code=="apply" then return true end
end
local function form(p,e,t,pr,state)
  if not supported[t] then return end
  local speaker=t=="programmable-speaker"
  local cb=e.get_control_behavior()
  local data=speaker and {speaker=e.parameters,alert=e.alert_parameters,circuit=cb and cb.circuit_parameters}
    or (cb and cb.parameters or {})
  local pages=state.pages or {}
  state.pages=pages
  local stamp=helpers.table_to_json{data,pages}
  if stamp~=state.logicStamp then
    state.logicStamp=stamp
    state.logicRev=(state.logicRev or 0)%2147483646+1
  end
  local rows,apply={},{}
  local function add(row,fn)
    row.index=#rows+1
    rows[row.index]=row
    apply[row.index]=fn
  end
  local function heading(k,n,total)
    add({type="heading",key=k,position=n,total=total})
  end
  local function action(k,fn,danger)
    add({key=k,type="action",danger=danger},fn)
  end
  local function choice(k,options,value,fn,titles)
    add({key=k,type="choice",options=options,value=value,labels=titles},fn)
  end
  local function flag(group,k,default)
    local value=group[k]
    if value==nil then value=default or false end
    add({key=k,type="switch",value=value},function(v) group[k]=v end)
  end
  local function number(group,k,min,max,clear,caption)
    add({key=caption or k,type="number",value=group[k] or 0,min=min or -2147483648,max=max or 2147483647},
      function(n) group[k]=n;if clear then group[clear]=nil end end)
  end
  local function signal(group,k,clear,fixed,caption)
    add({key=caption or k,type="signal",value=signal_info(p,group[k]),fixed=fixed,special=not speaker},
      function(v)
        group[k]=v
        if clear then if v then group[clear]=nil else group[clear]=0 end end
      end)
  end
  local function network(group,k)
    local v=group[k] or {red=true,green=true}
    choice(k,{"both","red","green"},v.red and (v.green and "both" or "red") or "green",
      function(x) group[k]={red=x~="green",green=x~="red"} end)
  end
  local function operand(group,key,constant)
    signal(group,key,constant)
    if group[key] then network(group,key.."_networks")
    elseif constant then number(group,constant,nil,nil,key) end
  end
  local function options(group,k,list,initial)
    choice(k,list,group[k] or initial,function(x) group[k]=x end)
  end
  local function save()
    local behavior=cb or e.get_or_create_control_behavior()
    if not behavior then error("control") end
    behavior.parameters=data
  end
  local commit=save
  if t=="arithmetic-combinator" then
    operand(data,"first_signal","first_constant")
    options(data,"operation",ops,"*")
    operand(data,"second_signal","second_constant")
    signal(data,"output_signal")
  elseif t=="decider-combinator" then
    -- Several rows are visible simultaneously, but bound snapshots sent to
    -- phones even for imported combinators with hundreds of instructions.
    for _,group in ipairs{"conditions","outputs","else_outputs"} do
      local entries=data[group] or {}
      data[group]=entries
      local n=#entries
      local focus=math.max(1,math.min(n,pages[group] or 1))
      local first=math.floor((focus-1)/6)*6+1
      heading(group,n>0 and focus or 0,n)
      if n>6 then
        add({type="number",key="show_"..group,value=focus,min=1,max=n},function(i) pages[group]=i;return "view" end)
      end
      for index=first,math.min(first+5,n) do
        local obj=entries[index]
        local start=#rows+1
        if group=="conditions" then
          if index>1 then options(obj,"compare_type",{"and","or"},"or") end
          operand(obj,"first_signal")
          options(obj,"comparator",compare,"<")
          operand(obj,"second_signal","constant")
        else
          local prefix=group=="outputs" and "output_" or "else_"
          signal(obj,"signal",nil,false,prefix.."result")
          flag(obj,"copy_count_from_input",true)
          if obj.copy_count_from_input==false then number(obj,"constant",nil,nil,nil,prefix.."constant") else network(obj,"networks") end
        end
        if n>1 or group=="else_outputs" then
          action("remove_"..group,function() table.remove(entries,index);pages[group]=math.max(1,index-1) end,true)
        end
        for i=start,#rows do rows[i].line=index end
      end
      if n<100 then
        action("add_"..group,function()
          if group=="conditions" then
            entries[n+1]={comparator=">",constant=0,compare_type="and"}
          else
            entries[n+1]={copy_count_from_input=true}
          end
          pages[group]=n+1
        end)
      end
    end
  elseif t=="selector-combinator" then
    local modes={"select","count","random","stack-size","rocket-capacity","time"}
    local all,titles={},{}
    for id,q in pairs(prototypes.quality) do
      if not q.hidden and id~="quality-unknown" then
        all[#all+1]=id
        titles[id]=Labels.label(p,"quality",id,q.localised_name)
      end
    end
    if #all>1 then
      for _,id in ipairs{"quality-filter","quality-select","quality-transfer"} do modes[#modes+1]=id end
    end
    local mode=data.operation or "select"
    choice("selector_mode",modes,mode,function(v)
      data={operation=v}
      if v=="quality-transfer" then data.quality_destination_signal={type="virtual",name="signal-each"} end
    end)
    if mode=="select" then
      flag(data,"select_max",true)
      options(data,"index_comparator",compare,"=")
      signal(data,"index_signal","index_constant")
      if not data.index_signal then number(data,"index_constant",nil,nil,"index_signal") end
    elseif mode=="count" then signal(data,"count_signal")
    elseif mode=="random" then number(data,"random_update_interval",0)
    elseif mode=="time" then
      for _,id in ipairs{"game_tick_signal","day_tick_signal","day_length_signal"} do signal(data,id) end
    elseif mode=="quality-select" then flag(data,"select_highest_quality",true)
    elseif mode=="quality-filter" then
      local f=data.quality_filter or {}
      if type(f)=="string" then f={quality=f} end
      f.comparator=f.comparator or "="
      f.quality=f.quality or "normal"
      data.quality_filter=f
      options(f,"comparator",compare,"=")
      choice("quality_filter",all,f.quality or "normal",function(k) f.quality=k end,titles)
    elseif mode=="quality-transfer" then
      flag(data,"select_quality_from_signal")
      if data.select_quality_from_signal then signal(data,"quality_source_signal")
      else choice("quality_source_static",all,(data.quality_source_static or {}).name or "normal",
              function(k) data.quality_source_static={name=k} end,titles) end
      signal(data,"quality_destination_signal",nil,true)
    end
  else
    local a,alert=data.speaker,data.alert
    local function section(key,object,field)
      -- A single section is written for each edit. Even an unset alert icon
      -- or custom note on another section survives changes to the volume.
      return function(fn)
        return function(value) fn(value);object[field]=data[key];return "view" end
      end
    end
    local function bind(first,key,object,field)
      for i=first,#rows do
        if apply[i] then apply[i]=section(key,object,field)(apply[i]) end
      end
    end
    heading("speaker")
    add({key="volume",type="number",min=0,max=100,value=math.floor(a.playback_volume*100+.5)},
      function(n) a.playback_volume=n/100 end)
    options(a,"playback_mode",{"local","surface","global"},"local")
    flag(a,"allow_polyphony")
    flag(a,"volume_controlled_by_signal")
    if a.volume_controlled_by_signal then signal(a,"volume_signal_id") end
    bind(1,"speaker",e,"parameters")
    local first=#rows+1
    heading("alert")
    flag(alert,"show_alert")
    flag(alert,"show_on_map")
    signal(alert,"icon_signal_id")
    add({key="alert_message",type="text",value=alert.alert_message},function(s) alert.alert_message=s end)
    bind(first,"alert",e,"alert_parameters")
    local circuit=data.circuit
    if circuit then
      first=#rows+1
      heading("melody")
      local instruments=pr.instruments or {}
      local function pick(k,list)
        local opts,labels={},{}
        for i=1,math.min(#list,256) do
          opts[i]=tostring(i-1)
          local name=type(list[i])=="table" and list[i].name or list[i]
          labels[opts[i]]=tostring(i).." · "..tostring(name):sub(1,90)
        end
        if #opts>0 then
          choice(k,opts,tostring(circuit[k]),function(s)
            if k=="instrument_id" then circuit.note_id=0 end
            circuit[k]=tonumber(s)
          end,labels)
        end
      end
      pick("instrument_id",instruments)
      local instrument=instruments[circuit.instrument_id+1]
      if instrument then pick("note_id",instrument.notes) end
      flag(circuit,"signal_value_is_pitch")
      flag(circuit,"stop_playing_sounds")
      bind(first,"circuit",cb,"circuit_parameters")
    else
      action("setup_speaker",function() e.get_or_create_control_behavior();return "view" end)
    end
  end
  return {rows=rows,rev=state.logicRev},apply,commit
end
local function live_signals(p,e)
  local io={input={},output={},wires={input={},output={}}}
  local function append(to,signals,color)
    local n=0
    for _,v in pairs(signals or {}) do
      if n==20 then io.more=true;break end
      if v.signal and v.signal.name then
        local s=signal_info(p,v.signal)
        s.count=v.count
        s.color=color
        to[#to+1]=s
        n=n+1
      end
    end
  end
  for _,port in ipairs{"input","output"} do
    for _,color in ipairs{"red","green"} do
      local key=defines.wire_connector_id["combinator_"..port.."_"..color]
      local net=e.get_circuit_network(key)
      if net and net.valid then
        io.wires[port][color]=net.network_id
        if port=="input" then append(io.input,net.signals,color) end
      end
    end
  end
  local behavior=e.get_control_behavior()
  -- Output wires may also carry signals from *other* machines. The two
  -- info buttons inspect the wires, this grid shows this combinator alone.
  if behavior then append(io.output,behavior.signals_last_tick) end
  return io
end
function Logic.read(p,e,t,pr,state)
  local panel=form(p,e,t,pr,state)
  if panel and t~="programmable-speaker" and e.type~="entity-ghost" then
    panel.io=live_signals(p,e)
  end
  return panel
end
function Logic.edit(p,e,t,pr,state,cmd)
  local panel,apply,commit=form(p,e,t,pr,state)
  if not panel or cmd.gesture~=panel.rev then return "changed" end
  local row=panel.rows[cmd.slot]
  if not row or not apply[cmd.slot] then return "invalid" end
  local valid,value=parse(row,cmd)
  if not valid then return "invalid" end
  local ok,mode=pcall(apply[cmd.slot],value)
  if not ok then return "invalid" end
  if mode~="view" and not pcall(commit) then return "invalid" end
end
return Logic
