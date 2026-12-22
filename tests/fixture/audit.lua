-- Self-contained census for the local --test-scenario runner only.
-- The scenario loads the exact same Station implementation as the mod.
local Station=require("__factory-pad__.station")
local pos={x=24.5,y=24.5}
local rail_vehicle={locomotive=true,["cargo-wagon"]=true,["fluid-wagon"]=true,["artillery-wagon"]=true}
local function check_logic(p,e,info)
  local function field(id,line,group)
    local section
    for _,row in ipairs(info.logic.rows) do
      if row.type=="heading" then section=row.key end
      if row.key==id and (not line or line==row.line) and (not group or section==group) then return row end
    end
  end
  local function edit(id,extra,line,group)
    local row=assert(field(id,line,group),info.id.." missing "..id.." row "..tostring(line))
    local cmd={action="device",mode="logic",token=info.token,gesture=info.logic.rev,slot=row.index}
    for k,v in pairs(extra) do cmd[k]=v end
    local next=Station.handle(p,cmd)
    assert(not next.error,info.id.." "..id.." "..tostring(extra.code or extra.value or extra.on).." "..tostring(next.error))
    info=next
    return cmd
  end
  local signal={id="iron-plate",code="item"}
  local output={id="signal-A",code="virtual"}
  local cb=e.get_control_behavior()
  if info.kind=="arithmetic-combinator" then
    local stale=edit("first_signal",signal)
    assert(Station.handle(p,stale).error=="changed","old row must be rejected")
    edit("operation",{code="+"})
    edit("first_signal_networks",{code="red"})
    edit("second_constant",{value=-31})
    edit("output_signal",output)
    local a=e.get_control_behavior().parameters
    assert(a.operation=="+" and a.first_signal.name=="iron-plate" and a.second_constant==-31 and a.output_signal.name=="signal-A")
    assert(a.first_signal_networks.red and not a.first_signal_networks.green)
  elseif info.kind=="decider-combinator" then
    edit("first_signal",signal)
    edit("comparator",{code="≥"})
    edit("constant",{value=123})
    edit("output_result",output)
    edit("copy_count_from_input",{on=false})
    edit("output_constant",{value=8})
    edit("add_conditions",{code="apply"})
    edit("first_signal",output,2)
    edit("compare_type",{code="and"},2)
    edit("add_else_outputs",{code="apply"})
    edit("else_result",signal,1)
    edit("copy_count_from_input",{on=false},1,"else_outputs")
    edit("else_constant",{value=-9},1)
    local d=e.get_control_behavior().parameters
    assert(#d.conditions==2 and d.conditions[1].constant==123 and d.conditions[1].first_signal.name=="iron-plate")
    assert(d.conditions[2].first_signal.name=="signal-A" and d.conditions[2].compare_type=="and")
    assert(d.outputs[1].constant==8 and not d.outputs[1].copy_count_from_input and #d.else_outputs==1)
    assert(d.else_outputs[1].signal.name=="iron-plate" and d.else_outputs[1].constant==-9)
    edit("remove_else_outputs",{code="apply"})
    edit("remove_conditions",{code="apply"},2)
    assert(#e.get_control_behavior().parameters.conditions==1 and field("constant",1).value==123)
    for i=2,7 do edit("add_conditions",{code="apply"}) end
    assert(not field("constant",1) and field("constant",7))
    edit("constant",{value=77},7)
    edit("show_conditions",{value=1})
    assert(field("constant",1).value==123 and not field("constant",7))
    assert(e.get_control_behavior().parameters.conditions[7].constant==77)
  elseif info.kind=="selector-combinator" then
    edit("index_constant",{value=3})
    edit("selector_mode",{code="count"})
    edit("count_signal",output)
    assert(e.get_control_behavior().parameters.count_signal.name=="signal-A")
    edit("selector_mode",{code="random"})
    edit("random_update_interval",{value=360})
    assert(e.get_control_behavior().parameters.random_update_interval==360)
    edit("selector_mode",{code="time"})
    edit("day_tick_signal",output)
    assert(e.get_control_behavior().parameters.day_tick_signal.name=="signal-A")
    if script.active_mods.quality then
      edit("selector_mode",{code="quality-filter"})
      edit("quality_filter",{code="rare"})
      edit("selector_mode",{code="quality-transfer"})
      edit("quality_source_static",{code="epic"})
    end
  elseif info.kind=="programmable-speaker" then
    edit("volume",{value=32})
    edit("playback_mode",{code="surface"})
    edit("allow_polyphony",{on=true})
    edit("icon_signal_id",signal)
    edit("alert_message",{id="缺铁"})
    edit("show_alert",{on=true})
    if field("setup_speaker") then edit("setup_speaker",{code="apply"}) end
    edit("instrument_id",{code="1"})
    edit("note_id",{code="1"})
    local c=e.get_control_behavior().circuit_parameters
    assert(c.instrument_id==1 and c.note_id==1 and e.alert_parameters.alert_message=="缺铁")
    assert(math.abs(e.parameters.playback_volume-.32)<.001 and e.parameters.playback_mode=="surface")
  end
end
local function exercise(p,e,phase,into)
  local result={phase=phase}
  into[phase]=result
  if not e or not e.valid then result.skip="not placeable";return end
  local function inspect()
    local info=Station.handle(p,{action="inspect",x=e.position.x,y=e.position.y,world=true,surface=p.surface.name})
    if info.miss or not info.token then
      result.skip=e.force~=p.force and "different force" or not e.operable and "not operable" or "no selection"
      return
    end
    if info.id~=(phase=="ghost" and e.ghost_name or e.name) then result.skip="different selection";return end
    result.kind=info.kind
    result.inventory=#info.inventories
    result.settings=#info.device.controls
    result.requests=info.logistics and info.logistics.kind
    result.metrics=info.device.metrics
    result.bytes=#helpers.table_to_json(info)
    if info.logic then check_logic(p,e,info);result.logic=true end
    if into.type:find("combinator") or into.type=="programmable-speaker" then
      local cb=e.get_or_create_control_behavior()
      if into.type=="programmable-speaker" then
        result.params={e.parameters,e.alert_parameters,cb.circuit_parameters}
      elseif into.type~="constant-combinator" then result.params=cb.parameters end
    end
    if info.network.setup then
      local wired=Station.handle(p,{action="device",mode="wire",token=info.token})
      if not wired.error then
        result.flags=wired.network.flags
        result.signals=#wired.network.settings
        result.wired=#helpers.table_to_json(wired)
      end
    end
    -- On disposable entities only, also ask Factorio which controls exist
    -- without any wires. Opening a real machine should not create settings.
    local made,cb=pcall(e.get_or_create_control_behavior)
    if made and cb then
      local function option(k)
        local ok,v=pcall(function() return cb[k] end)
        if ok then return v end
      end
      result.control={name=cb.object_name,input=option("input_networks"),output=option("output_networks"),
        logistics=option("connect_to_logistic_network"),condition=option("circuit_condition"),
        logistic=option("logistic_condition"),fuel=(phase=="ghost" and e.ghost_prototype or e.prototype).burner_prototype~=nil}
      local view=Station.handle(p,{action="read",token=info.token})
      assert((view.network.logistic~=nil)==(result.control.logistics~=nil),"logistic capability")
      assert((view.network.input~=nil)==(result.control.input~=nil),"input capability")
      assert((view.network.output~=nil)==(result.control.output~=nil),"output capability")
      assert(view.network.flags.connect_to_logistic_network==nil,"logistic flag leaked to circuit tab")
      result.flags=view.network.flags
      result.fields={}
      for _,field in ipairs(view.network.settings or {}) do result.fields[#result.fields+1]=field.key end
    end
    result.ok=true
  end
  local ok,problem=pcall(inspect)
  if not ok then result.error=tostring(problem) end
end
script.on_event(defines.events.on_player_created,function(event)
  local p=game.get_player(event.player_index)
  local s=p.surface
  s.request_to_generate_chunks(pos,3)
  s.force_generate_chunk_requests()
  for _,v in pairs(s.find_entities_filtered{area={{10,10},{40,40}}}) do if v.valid then v.destroy() end end
  local tiles={}
  for x=10,40 do for y=10,40 do tiles[#tiles+1]={name="grass-1",position={x,y}} end end
  s.set_tiles(tiles)
  p.teleport({19,19})
  p.force.chart(s,{{0,0},{64,64}})
  p.set_controller{type=defines.controllers.remote,position=pos,surface=s}
end)
script.on_nth_tick(40,function(ev)
  if game.tick<40 then return end
  local p=game.get_player(1)
  local report={}
  local good,failed,skipped=0,0,0
  local seen={}
  local icons={}
  for _,it in pairs(prototypes.item) do
    if not it.hidden then icons[#icons+1]=it.name end
    local pr=it.place_result
    if pr and not it.hidden and not seen[pr.name] and pr.selectable_in_game and not pr.flags["not-blueprintable"] then
      seen[pr.name]=true
      local pair={type=pr.type}
      report[pr.name]=pair
      for _,phase in ipairs{"ghost","built"} do
        local opts={name=pr.name,force=p.force,position=pos,create_build_effect_smoke=false}
        local tracks={}
        if rail_vehicle[pr.type] then
          for i=-3,3 do
            local track=p.surface.create_entity{name="straight-rail",force=p.force,position={25,25+i*2},direction=defines.direction.north}
            if track then
              tracks[#tracks+1]=track
              if i==0 then opts.position=track.position end
            end
          end
        end
        if phase=="ghost" then opts.inner_name=pr.name;opts.name="entity-ghost" end
        local ok,e=pcall(p.surface.create_entity,opts)
        exercise(p,ok and e,phase,pair)
        local r=pair[phase]
        if r.error then
          log("PAD AUDIT ERROR "..pr.name.." "..phase.." "..r.error)
          failed=failed+1
        elseif r.ok then good=good+1 else skipped=skipped+1 end
        if ok and e and e.valid then e.destroy() end
        for _,track in pairs(tracks) do if track.valid then track.destroy() end end
      end
    end
  end
  helpers.write_file("audit.json",helpers.table_to_json(report),false)
  helpers.write_file("items.json",helpers.table_to_json(icons),false)
  log("PAD AUDIT "..good.." panels, "..failed.." errors, "..skipped.." skipped")
  script.finish_test(failed==0)
end)
