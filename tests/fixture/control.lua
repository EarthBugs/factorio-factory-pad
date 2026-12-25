-- Runs only in the disposable test scenario. No production mod may depend on this.
local reset_counter = 0
local function sample_id()
  return tostring(game.surfaces[1].map_gen_settings.seed)
end

local function quick_plan(p,page,index)
  if not storage.quick_test then storage.quick_test=game.create_inventory(1) end
  local plan=storage.quick_test[1]
  plan.set_stack{name="blueprint"}
  plan.set_blueprint_entities({
    {entity_number=1,name="steel-chest",position={x=2.5,y=1.5}},
    {entity_number=2,name="steel-chest",position={x=3.5,y=1.5}},
    {entity_number=3,name="steel-chest",position={x=3.5,y=2.5}}
  })
  plan.label="Pocket test plan"
  p.set_quick_bar_slot(page,index,plan)
end

-- Only this temporary scene exposes observations to the test process. Using
-- the actual machine lets us tell a successful click from a stale video frame.
local machine_position = {x=8.5,y=-5.5}
local stock_position = {x=-0.5,y=-5.5}
local function fresh_chest(p)
  local old=p.surface.find_entity("steel-chest",stock_position)
  if old then old.destroy() end
  local chest=p.surface.create_entity{name="steel-chest",position=stock_position,force=p.force}
  assert(chest.insert{name="copper-plate",count=25}==25)
end
local function inspect_chest(surface)
  local chest=surface.find_entity("steel-chest",stock_position)
  if not chest then return nil end
  local proxy=chest.item_request_proxy
  return {copper=chest.get_item_count("copper-plate"),removing=proxy and next(proxy.removal_plan)~=nil or false}
end
local function fresh_machine(p)
  local old=p.surface.find_entity("assembling-machine-2",machine_position)
  if old then old.destroy() end
  return p.surface.create_entity{name="assembling-machine-2",position=machine_position,force=p.force}
end
local function inspect_machine(surface)
  local m=surface.find_entity("assembling-machine-2",machine_position)
  if not m then return nil end
  local function count(id)
    local connector=m.get_wire_connector(id,false)
    return connector and connector.connection_count or 0
  end
  local recipe=m.get_recipe()
  local cb=m.get_control_behavior()
  local test=cb and cb.circuit_condition
  local logistic=cb and cb.logistic_condition
  local iron,modules=0,{}
  local proxy=m.item_request_proxy
  if proxy then
    for _,item in pairs(proxy.item_requests) do
      if item.name=="iron-plate" then iron=iron+item.count end
    end
    local index=m.get_module_inventory().index
    for _,row in pairs(proxy.insert_plan) do
      for _,at in pairs(row.items.in_inventory or {}) do
        if at.inventory==index then modules[tostring(at.stack+1)]={id=row.id.name,count=at.count or 1} end
      end
    end
  end
  return {recipe=recipe and recipe.name,red=count(defines.wire_connector_id.circuit_red),
    green=count(defines.wire_connector_id.circuit_green),enabled=cb and cb.circuit_enable_disable or false,
    signal=test and test.first_signal and test.first_signal.name,value=test and test.constant,
    comparator=test and test.comparator,iron=iron,modules=modules,
    wires=cb and {input=cb.input_networks,output=cb.output_networks,contents=cb.circuit_read_contents,
      recipe=cb.circuit_read_recipe_finished,finished=cb.circuit_recipe_finished_signal},
    connection=cb and {enabled=cb.connect_to_logistic_network,op=logistic and logistic.comparator,
      left=logistic and logistic.first_signal,right=logistic and logistic.second_signal,value=logistic and logistic.constant}}
end

-- This command exists only in the temporary scenario. It lets the test runner
-- repeat a failed run without restarting Steam or modifying any player saves.
local function build_workshop(p)
  local s=p.physical_surface
  local f=p.force
  local buildings={}
  local function place(id,x,y,dir,more)
    local opts={name=id,position={x,y},force=f,direction=dir or 0}
    for k,v in pairs(more or {}) do opts[k]=v end
    local built=assert(s.create_entity(opts),"could not create test "..id)
    buildings[#buildings+1]=built
    return built
  end
  local arm=place("inserter",-14.5,-5.5)
  arm.disabled_by_script=true
  arm.get_or_create_control_behavior()
  arm.held_stack.set_stack{name="copper-plate",count=1,quality=script.active_mods.quality and "uncommon" or "normal"}
  local ghost=place("entity-ghost",-16.5,-5.5,4,{inner_name="inserter"})
  local belt=place("transport-belt",-14.5,-2.5)
  place("transport-belt",-15.5,-2.5,4)
  belt.disabled_by_script=true
  local a=place("transport-belt",-12.5,-2.5)
  a.disabled_by_script=true
  a.get_transport_line(1).insert_at_back{name="copper-plate",count=1}
  a.get_transport_line(2).insert_at_back{name="iron-plate",count=1}
  place("underground-belt",-17.5,-1.5,4,{type="input"})
  place("underground-belt",-14.5,-1.5,4,{type="output"})
  place("pipe-to-ground",-11.5,-4.5)
  place("pipe",-11.5,-5.5)
  place("pipe",-11.5,-6.5)
  place("pipe",-10.5,-6.5)
  local asm=place("assembling-machine-2",-14.5,-9.5)
  asm.set_recipe("electronic-circuit")
  local small=place("small-electric-pole",-17.5,-7.5)
  local med=place("medium-electric-pole",-12.5,-7.5)
  local copper=defines.wire_connector_id.pole_copper
  local one,two=small.get_wire_connector(copper,true),med.get_wire_connector(copper,true)
  if one.connection_count==0 then one.connect_to(two,false) end
  place("big-electric-pole",-21,-8)
  place("substation",-20,-12)
  place("radar",-19.5,-4.5)
  local box=place("steel-chest",-12.5,-5.5)
  box.insert{name="iron-plate",count=12}
  box.get_or_create_control_behavior().read_contents=true
  local green=place("steel-chest",-15.5,-7.5)
  green.insert{name="copper-plate",count=34}
  green.get_or_create_control_behavior().read_contents=true
  local function connect(e,a,q,b)
    local c=e.get_wire_connector(defines.wire_connector_id[a],true)
    local d=q.get_wire_connector(defines.wire_connector_id[b or a],true)
    assert(c.connect_to(d,false))
  end
  connect(box,"circuit_red",arm)
  connect(green,"circuit_green",arm)
  local comp=place("arithmetic-combinator",-17.5,-9)
  comp.get_or_create_control_behavior()
  connect(box,"circuit_red",comp,"combinator_input_red")
  connect(green,"circuit_red",comp,"combinator_output_red")
  local decider=place("decider-combinator",-19.5,-9)
  decider.get_or_create_control_behavior().parameters={
    conditions={{first_signal={type="item",name="iron-plate"},comparator=">",constant=3}},
    outputs={{signal={type="item",name="steel-plate"},copy_count_from_input=false,constant=42}}}
  connect(box,"circuit_red",decider,"combinator_input_red")
  connect(green,"circuit_green",decider,"combinator_input_green")
  connect(green,"circuit_red",decider,"combinator_output_red")
  local power=place("electric-energy-interface",-18,-14)
  power.power_production=1e6
  power.energy=1e7
  local chest=place("requester-chest",-10.5,-5.5)
  chest.insert{name="coal",count=201}
  chest.insert{name="sulfur",count=201}
  local pt=chest.get_logistic_point(defines.logistic_member_index.logistic_container)
  local sec=pt.get_section(1) or pt.add_section()
  sec.set_slot(1,{value={name="coal",quality="normal"},min=200})
  sec.set_slot(2,{value={name="sulfur",quality="normal"},min=200})
  chest.get_or_create_control_behavior()
  connect(box,"circuit_red",chest)
  place("substation",-27,-26)
  place("solar-panel",-23.5,-25.5)
  local acc=place("accumulator",-28,-23)
  acc.energy=3900000
  place("small-lamp",-26.5,-23.5)
  place("small-electric-pole",-5.5,-28.5)
  place("radar",-3.5,-28.5)
  local rail
  for x=-27,-11,2 do
    local track=place("straight-rail",x,-17,4)
    if x==-21 then rail=track end
  end
  local loco=place("locomotive",-21,-17,4)
  place("cargo-wagon",-14,-17,4)
  place("curved-rail-a",-6,-19,2)
  place("curved-rail-b",-6,-24,2)
  place("rail-signal",-22.5,-15.5,0)
  place("rail-chain-signal",-20.5,-15.5,0)
  local robot=place("construction-robot",-13.5,-11.5)
  robot.disabled_by_script=true
  local spot=s.find_non_colliding_position("fish",{-21.5,-1.5},2,.5)
  if not spot then s.set_tiles({{name="water",position={-22,-2}}}) end
  local fish=place("fish",-21.5,-1.5)
  local data={arm=arm,ghost=ghost,box=box,belt=a,robot=robot,comp=comp,buildings=buildings}
  if script.active_mods["space-age"] then
    f.unlock_space_location("vulcanus")
    data.other=game.planets.vulcanus.surface or game.planets.vulcanus.create_surface()
    if not storage.test_platform or not storage.test_platform.valid then
      local platform=f.create_space_platform{name="Aster",planet="nauvis",starter_pack="space-platform-starter-pack"}
      assert(platform)
      platform.apply_starter_pack(true)
      storage.test_platform=platform
    end
    data.platform=storage.test_platform
  end
  storage.workshop=data
  log("Workshop built")
  p.add_custom_alert(arm,{type="item",name="inserter"},"Workshop 42",true)
end
-- Isolated transport loops keep moving without sources, sinks or electricity.
-- Leave the chests on the north side available for measuring inspection lag.
local function build_belts(p)
  local s=p.physical_surface
  local entities={}
  local function place(name,x,y,d,kind)
    local e=assert(s.create_entity{name=name,position={x,y},force=p.force,direction=d,type=kind})
    entities[#entities+1]=e
    return e
  end
  local goods={"iron-plate","copper-plate","coal","electronic-circuit","iron-gear-wheel","sulfur"}
  for row,top in ipairs{-14,-12,-10,-8,-4,1,3,5,7,9,12} do
    local name=({"transport-belt","fast-transport-belt","express-transport-belt"})[1+row%3]
    local track={}
    local left,right=-24,top>8 and 13 or 23
    for x=left,right do
      track[#track+1]=place(name,x+.5,top+.5,x==right and 8 or 4)
      track[#track+1]=place(name,x+.5,top+1.5,x==left and 0 or 12)
    end
    for i,e in ipairs(track) do
      for lane=1,2 do
        local line=e.get_transport_line(lane)
        for n=0,(row%3==2 and 1 or 3) do
          local id=goods[1+(row*2+lane+(row%3==0 and math.floor(i/3) or 0))%#goods]
          if n*.25+.10<line.line_length then line.insert_at(n*.25+.10,{name=id,count=1}) end
        end
      end
    end
  end
  local u=place("underground-belt",-5.5,-1.5,4,"input")
  place("underground-belt",-1.5,-1.5,4,"output")
  for i=1,2 do
    local line=u.get_transport_line(i)
    line.insert_at_back{name="stone",count=1}
  end
  local straight=place("transport-belt",3.5,-1.5,4)
  straight.disabled_by_script=true
  for i,item in ipairs{"copper-plate","iron-plate"} do
    local line=straight.get_transport_line(i)
    for j=0,2 do
      assert(line.insert_at(.15+.25*j,{name=item,count=1,quality=script.active_mods.quality and "uncommon" or "normal"}))
    end
  end
  if script.active_mods["space-age"] then
    -- One lane changes only quality, the other only stack height.
    local mixed=place("transport-belt",5.5,-1.5,4)
    mixed.disabled_by_script=true
    for j,q in ipairs{"normal","uncommon","rare"} do
      local pos=.15+.25*(j-1)
      assert(mixed.get_transport_line(1).insert_at(pos,{name="copper-plate",count=1,quality=q}))
      assert(mixed.get_transport_line(2).insert_at(pos,{name="iron-plate",count=2^(j-1)},4))
    end
  end
  local cross=place("splitter",7.5,-1,4)
  for i=1,4 do
    local line=cross.get_transport_line(i)
    if line and line.valid then line.insert_at_back{name="steel-plate",count=1} end
  end
  storage.bus=entities
end
script.on_event(defines.events.on_udp_packet_received, function(e)
  if game.is_multiplayer() or e.player_index ~= 1 or e.payload:sub(1,9) ~= "PAD-TEST-" then return end
  local p = game.get_player(1)
  if not p then return end
  if (script.test_arg=="fp-engine" or script.test_arg=="fp-data") and e.payload=="PAD-TEST-RAIL:"..sample_id() then
    if not storage.yard then
      local s=p.physical_surface
      storage.yard_entities={}
      local function put(name,x,y,d)
        local e=assert(s.create_entity{name=name,position={x,y},direction=d or 4,force=p.force},name)
        table.insert(storage.yard_entities,e)
        return e
      end
      for x=-43,43,2 do
        put("straight-rail",x,21)
        put("straight-rail",x,29)
      end
      put("train-stop",33,23).backer_name="东站"
      put("train-stop",11,23).backer_name="中央"
      put("train-stop",-35,19,12).backer_name="西站"
      local loco=put("locomotive",-13,21)
      local wagon=put("cargo-wagon",-20,21)
      local rear=put("locomotive",-27,21,12)
      loco.insert{name="coal",count=32}
      rear.insert{name="coal",count=32}
      wagon.insert{name="iron-plate",count=120}
      storage.yard=loco
      log("FACTORYPAD YARD READY")
    end
    return
  end
  if script.test_arg=="fp-data" and e.payload=="PAD-TEST-PORTS:"..sample_id() then
    if not storage.port_fixtures then
      storage.port_fixtures={}
      table.insert(storage.port_fixtures,assert(p.surface.create_entity{name="iron-ore",position={-2.5,10.5},amount=10000}))
      table.insert(storage.port_fixtures,assert(p.surface.create_entity{name="uranium-ore",position={-2.5,17.5},amount=10000}))
      for _,row in ipairs{{"small-electric-pole",-7.5,10.5,0},{"electric-mining-drill",-4.5,3.5,4},
          {"steam-turbine",4.5,3.5,4},{"chemical-plant",3.5,-1.5,0},{"boiler",-3.5,-1,0}} do
        local item=assert(p.surface.create_entity{name=row[1],position={row[2],row[3]},direction=row[4],force=p.force})
        table.insert(storage.port_fixtures,item)
      end
    end
    return
  end
  if script.test_arg=="fp-data" and e.payload=="PAD-TEST-HUBS:"..sample_id() then
    p.clear_cursor()
    p.cursor_stack.set_stack{name="blueprint",count=1}
    p.cursor_stack_temporary=true
    p.cursor_stack.set_blueprint_entities{
      {entity_number=1,name="roboport",position={-4,0}},
      {entity_number=2,name="roboport",position={4,0}}
    }
    return
  end
  if script.test_arg=="fp-data" and e.payload=="PAD-TEST-MIRRORED:"..sample_id() then
    p.clear_cursor()
    p.cursor_stack.set_stack{name="blueprint",count=1}
    p.cursor_stack_temporary=true
    p.cursor_stack.set_blueprint_entities{
      {entity_number=1,name="pumpjack",position={0.5,0.5},mirror=true},
      {entity_number=2,name="assembling-machine-3",position={-3.5,0.5},recipe="processing-unit"},
      {entity_number=3,name="assembling-machine-3",position={4.5,0.5},recipe="iron-gear-wheel"}
    }
    return
  end
  if script.test_arg=="fp-data" and e.payload=="PAD-TEST-WIRED:"..sample_id() then
    p.clear_cursor()
    p.cursor_stack.set_stack{name="blueprint",count=1}
    p.cursor_stack_temporary=true
    p.cursor_stack.set_blueprint_entities{
      {entity_number=1,name="medium-electric-pole",position={-4.5,2.5},wires={{1,5,2,5}}},
      {entity_number=2,name="medium-electric-pole",position={4.5,2.5},wires={{2,5,1,5}}},
      {entity_number=3,name="electric-mining-drill",position={-2.5,-0.5}},
      {entity_number=4,name="steam-turbine",position={2.5,-0.5}}
    }
    return
  end
  if script.test_arg=="fp-data" and e.payload=="PAD-TEST-GUIDE-PLAN:"..sample_id() then
    p.clear_cursor()
    p.cursor_stack.set_stack{name="blueprint",count=1}
    p.cursor_stack_temporary=true
    p.cursor_stack.set_blueprint_entities{
      {entity_number=1,name="train-stop",position={3,31},direction=4},
      {entity_number=2,name="medium-electric-pole",position={5.5,32.5}},
      {entity_number=3,name="inserter",position={7.5,32.5},direction=4}
    }
    return
  end
  if (script.test_arg=="fp-engine" or script.test_arg=="fp-data") and e.payload=="PAD-TEST-OBSTACLES:"..sample_id() then
    if not storage.obstacles then
      local s=p.surface
      p.force.technologies["cliff-explosives"].researched=true
      storage.obstacles={
        assert(s.create_entity{name="tree-01",position={-5.5,10.5},force="neutral"}),
        assert(s.create_entity{name="big-rock",position={-1.5,10.5},force="neutral"}),
        assert(s.create_entity{name="iron-chest",position={2.5,10.5},force=p.force}),
        assert(s.create_entity{name="cliff",position={6,8},cliff_orientation="west-to-east",force="neutral"})
      }
    end
    p.clear_cursor()
    p.cursor_stack.set_stack{name="blueprint",count=1}
    p.cursor_stack_temporary=true
    local targets={}
    for n,x in ipairs({-6,-2,2,6,10}) do
      targets[n]={entity_number=n,name="steel-chest",position={x=x+.5,y=.5}}
    end
    p.cursor_stack.set_blueprint_entities(targets)
    return
  end
  if (script.test_arg=="fp-engine" or script.test_arg=="fp-data") and e.payload=="PAD-TEST-WORKSHOP:"..sample_id() then
    if not storage.workshop then
      local ok,err=pcall(build_workshop,p)
      if not ok then log("Workshop error "..tostring(err)) end
    end
    return
  end
  if storage.workshop and e.payload=="PAD-TEST-REACH:"..sample_id() then
    for _,name in ipairs({"long-inserters-1","long-inserters-2","near-inserters","more-inserters-1","more-inserters-2"}) do
      local tech=p.force.technologies["bob-"..name]
      if tech then tech.researched=true end
    end
    return
  end
  if script.test_arg=="fp-engine" and storage.workshop and e.payload=="PAD-TEST-FETCH:"..sample_id() then
    local w=storage.workshop
    if not w.hub then
      local s=p.physical_surface
      w.hub=s.create_entity{name="roboport",force=p.force,position={-38,-9}}
      w.store=s.create_entity{name="storage-chest",force=p.force,position={-35.5,-9.5}}
      table.insert(w.buildings,w.hub)
      table.insert(w.buildings,w.store)
      w.hub.energy=100000000
      p.force.worker_robots_speed_modifier=10
      assert(w.hub.get_inventory(defines.inventory.roboport_robot).insert{name="construction-robot",count=4}==4)
    end
    return
  end
  if (script.test_arg=="fp-data" or script.test_arg=="fp-bridge") and e.payload=="PAD-TEST-BELTS:"..sample_id() then
    if not storage.bus then build_belts(p) end
    return
  end
  if script.test_arg=="fp-data" then
    local subnet_prefix="PAD-TEST-SUBNETS:"..sample_id()..":"
    if e.payload=="PAD-TEST-FINISH:"..sample_id() then
      assert(math.abs(p.physical_position.x)<0.01 and math.abs(p.physical_position.y)<0.01)
      log("FACTORYPAD POCKET PASS")
      script.finish_test(true)
      return
    elseif e.payload=="PAD-TEST-QUICK:"..sample_id() then
      -- A change initiated on the game side, independent of the web client.
      p.set_active_quick_bar_page(1,3)
      p.set_quick_bar_slot(3,2,{type="filter",filter={name="steel-chest",quality="normal"}})
      return
    elseif e.payload=="PAD-TEST-REPLACE:"..sample_id() then
      p.set_quick_bar_slot(3,2,{type="filter",filter={name="stone-furnace",quality="normal"}})
      return
    elseif e.payload=="PAD-TEST-SHARE:"..sample_id() then
      if remote.interfaces["factory-pad-test"] then remote.call("factory-pad-test","share",p.index) end
      return
    elseif e.payload=="PAD-TEST-ALLOW:"..sample_id() or e.payload=="PAD-TEST-DENY:"..sample_id() then
      if remote.interfaces["factory-pad-test"] then remote.call("factory-pad-test","decision",p.index,e.payload=="PAD-TEST-ALLOW:"..sample_id()) end
      return
    elseif e.payload=="PAD-TEST-PAIR:"..sample_id() then
      if remote.interfaces["factory-pad-test"] then remote.call("factory-pad-test","toggle",p.index) end
      return
    elseif e.payload:sub(1,#subnet_prefix)==subnet_prefix then
      if remote.interfaces["factory-pad-test"] then
        remote.call("factory-pad-test","subnets",p.index,e.payload:sub(#subnet_prefix+1))
      end
      return
    elseif e.payload=="PAD-TEST-METRICS:"..sample_id() then
      local force=p.force
      force.get_item_production_statistics(p.surface).on_flow("iron-plate",123)
      force.get_item_production_statistics(p.surface).on_flow("iron-plate",-37)
      force.get_fluid_production_statistics(p.surface).on_flow("water",250)
      for _,v in pairs(force.technologies.automation.prerequisites) do v.researched=true end
      return
    elseif e.payload=="PAD-TEST-REVIVE:"..sample_id() then
      for _,g in pairs(p.surface.find_entities_filtered{type="entity-ghost",ghost_name="requester-chest",area={{3,1},{6,4}},force=p.force}) do
        local _,v=g.revive()
        if v and v.valid then storage.test_built=v end
        break
      end
      return
    end
  end
  local plan,seed=e.payload:match("^PAD%-TEST%-SHAPE:(%d+):(%d+)$")
  if script.test_arg=="fp-engine" and plan and seed==sample_id() then
    p.clear_cursor()
    p.cursor_stack.set_stack{name="blueprint",count=1}
    p.cursor_stack_temporary=true
    local stack=p.cursor_stack
    local function entity(n,name,x,y,d)
      return {entity_number=n,name=name,position={x=x,y=y},direction=d or 0}
    end
    local function chest(n,x,y) return entity(n,"steel-chest",x,y) end
    local shapes={
      {chest(1,2.5,1.5),chest(2,3.5,1.5)},
      {chest(1,2.5,1.5),chest(2,3.5,1.5),chest(3,3.5,2.5)},
      {entity(1,"stone-furnace",3,4)},
      {entity(1,"assembling-machine-2",5.5,3.5),chest(2,8.5,4.5)},
      {entity(1,"assembling-machine-2",5.5,3.5),chest(2,7.5,4.5)},
      {entity(1,"transport-belt",5.5,3.5,0),entity(2,"transport-belt",6.5,3.5,4),entity(3,"transport-belt",6.5,4.5,8)},
      {entity(1,"splitter",4,3.5,0),chest(2,6.5,5.5)},
      {chest(1,2.5,1.5),chest(2,3.5,1.5)},
      {entity(1,"straight-rail",1,1)},
      {chest(1,2.5,1.5),chest(2,3.5,1.5)}
    }
    local index=tonumber(plan)
    if index==11 then
      p.clear_cursor()
      quick_plan(p,4,3)
      return
    end
    if index==12 then
      p.clear_cursor()
      local inv=p.character.get_main_inventory()
      for i=1,26 do
        local blank=inv.find_empty_stack("blueprint")
        assert(blank.set_stack{name="blueprint"})
        blank.label="Blank "..i
      end
      return
    end
    if index==13 then
      local s=p.surface
      s.set_tiles({{position={12,6},name="water"}})
      stack.set_blueprint_entities(shapes[1])
      return
    elseif index==14 then
      p.surface.set_tiles({{position={12,6},name="grass-1"}})
      p.clear_cursor()
      return
    end
    if not shapes[index] then return end
    for _,v in pairs(p.surface.find_entities_filtered{type={"entity-ghost","tile-ghost"},area={{-40,-25},{40,25}}}) do
      if v.valid then v.destroy() end
    end
    stack.set_blueprint_entities(shapes[index])
    if index==8 then
      stack.blueprint_snap_to_grid={x=4,y=6}
      stack.blueprint_absolute_snapping=true
      stack.blueprint_position_relative_to_grid={x=1,y=2}
    elseif index==10 then
      stack.set_blueprint_tiles({{name="stone-path",position={1,1}},{name="stone-path",position={2,1}}})
    end
    return
  end
  if script.test_arg == "fp-bridge" then
    if e.payload == "PAD-TEST-FINISH:" .. sample_id() then
      assert(math.abs(p.physical_position.x)<0.01 and math.abs(p.physical_position.y)<0.01)
      assert(p.surface.count_entities_filtered{type={"entity-ghost","tile-ghost"}}==0)
      log("FACTORYPAD BRIDGE PASS")
      script.finish_test(true)
      return
    elseif e.payload == "PAD-TEST-PLANNER:" .. sample_id() then
      p.clear_cursor()
      p.cursor_stack.set_stack{name="deconstruction-planner"}
      return
    end
  end
  if e.payload ~= "PAD-TEST-RESET:" .. sample_id() then return end
  p.opened = nil
  p.clear_cursor()
  p.clear_cursor()
  if p.controller_type == defines.controllers.remote then p.exit_remote_view() end
  if p.controller_type ~= defines.controllers.character then return end
  local area = {{-64,-48},{64,48}}
  if storage.port_fixtures then
    for _,e in ipairs(storage.port_fixtures) do if e.valid then e.destroy() end end
    storage.port_fixtures=nil
  end
  if storage.yard_entities then
    for i=#storage.yard_entities,1,-1 do
      local e=storage.yard_entities[i]
      if e.valid then e.destroy() end
    end
    storage.yard_entities,storage.yard=nil,nil
  end
  if storage.obstacles then
    for _,e in ipairs(storage.obstacles) do if e.valid then e.destroy() end end
    storage.obstacles=nil
  end
  if storage.bus then
    for _,e in ipairs(storage.bus) do if e.valid then e.destroy() end end
    storage.bus=nil
  end
  if storage.workshop then
    local buildings=storage.workshop.buildings
    for i=#buildings,1,-1 do if buildings[i].valid then buildings[i].destroy() end end
    for _,it in pairs(p.surface.find_entities_filtered{type="item-entity",area={{-20,-11},{-8,-1}}}) do
      if it.valid and it.to_be_deconstructed() then it.destroy() end
    end
    storage.workshop=nil
  end
  if storage.test_built and storage.test_built.valid then storage.test_built.destroy() end
  storage.test_built=nil
  for _,g in pairs(p.surface.find_entities_filtered{area=area,type={"entity-ghost","tile-ghost"}}) do
    if g.valid then g.destroy() end
  end
  for _,obj in pairs(p.surface.find_entities_filtered{area=area,name="steel-chest"}) do
    if obj.to_be_deconstructed() then obj.cancel_deconstruction(p.force) end
  end
  p.teleport({0,0})
  fresh_machine(p)
  fresh_chest(p)
  p.zoom = 1
  if script.test_arg=="fp-data" then
    p.set_active_quick_bar_page(1,1)
    for i=1,p.quick_bar_width do p.set_quick_bar_slot(1,i,nil) end
    p.set_quick_bar_slot(1,1,{type="filter",filter={name="transport-belt",quality="normal"}})
    p.set_quick_bar_slot(1,2,{type="filter",filter={name="inserter",quality="normal"}})
    quick_plan(p,1,4)
  end
  reset_counter = reset_counter + 1
end)

script.on_event(defines.events.on_player_created, function(e)
  local p = game.get_player(e.player_index)
  local surface = p.surface
  surface.request_to_generate_chunks({0, 0}, 5)
  surface.force_generate_chunk_requests()
  for _, obj in pairs(surface.find_entities_filtered{area={{-64,-48},{64,48}}, type={"tree","resource","simple-entity","cliff","fish"}}) do
    if obj.valid then obj.destroy() end
  end
  local tiles = {}
  for x=-64,63 do
    for y=-48,47 do
      tiles[#tiles+1] = {name="grass-1",position={x,y}}
    end
  end
  surface.set_tiles(tiles)
  p.teleport({0,0})
  p.force.chart(surface, {{-150,-150},{150,150}})
  surface.always_day = true
  -- Do not trigger research events while other mods initialize their players.
  for i = 1, 5 do
    if i~=3 then surface.create_entity{name="steel-chest",position={x=i-3.5,y=-5.5},force=p.force} end
  end
  fresh_chest(p)
  surface.create_entity{name="assembling-machine-2",position={x=-8.5,y=-5.5},force=p.force}
  fresh_machine(p)
  p.insert{name="iron-plate",count=50}
  p.insert{name="transport-belt",count=50}
  if script.test_arg=="fp-engine" or script.test_arg=="fp-data" or script.test_arg=="fp-net" then
    local function build(id,x,y)
      local e=surface.create_entity{name=id,force=p.force,position={x,y}}
      assert(e,"missing test entity "..id)
      return e
    end
    if script.test_arg=="fp-engine" then
      for i,name in ipairs({"beacon","lab","electric-furnace","electric-mining-drill"}) do
        local entity=build(name,-3.5-i*5,14.5)
        if i==1 then assert(entity.get_module_inventory().insert{name="speed-module",count=1}==1) end
      end
      build("steel-chest",-4.5,14.5).get_inventory(defines.inventory.chest).set_bar(2)
    end
    local hub=build("roboport",18,15)
    hub.energy=100000000
    if script.test_arg=="fp-data" then storage.fixture_hub=hub end
    local source=build("passive-provider-chest",17.5,11.5)
    assert(source.insert{name="iron-plate",count=122}==122)
    local store=build("storage-chest",19.5,11.5)
    store.insert{name="copper-plate",count=43}
    local req=build("requester-chest",21.5,11.5)
    local requests=req.get_logistic_point(defines.logistic_member_index.logistic_container)
    if requests then
      local section=requests.get_section(1) or requests.add_section()
      section.set_slot(1,{value={type="item",name="steel-plate",quality="normal"},min=18})
    end
    local function link(color)
      local id=defines.wire_connector_id["circuit_"..color]
      source.get_wire_connector(id,true).connect_to(store.get_wire_connector(id,true),false)
    end
    link("red")
    link("green")
    source.get_or_create_control_behavior().read_contents=true
    store.get_or_create_control_behavior().read_contents=true
  end
  p.zoom=1
  log("FACTORYPAD FIXTURE READY")
end)

script.on_nth_tick(10, function()
  local p=game.get_player(1)
  if not p then return end
  if (script.test_arg=="fp-bridge" or script.test_arg=="fp-data") and game.tick%100~=0 then return end
  if storage.fixture_hub and storage.fixture_hub.valid then storage.fixture_hub.energy=100000000 end
  if storage.yard and game.tick%100==0 then p.force.chart(p.physical_surface,{{-64,0},{64,48}}) end
  if storage.workshop and storage.workshop.hub then storage.workshop.hub.energy=100000000 end
  if storage.workshop and game.tick%100==0 then
    local a=storage.workshop.arm
    if a.valid then p.add_custom_alert(a,{type="item",name="inserter"},"Workshop 42",true) end
    p.force.chart(p.physical_surface,{{-64,-32},{32,32}})
  end
  if script.test_arg=="fp-offline" and game.tick>=150 then
    assert(p.controller_type==defines.controllers.character)
    assert(math.abs(p.physical_position.x)<0.01 and math.abs(p.physical_position.y)<0.01)
    assert(p.is_cursor_empty())
    assert(p.surface.count_entities_filtered{type={"entity-ghost","tile-ghost"}}==0)
    log("FACTORYPAD OFFLINE PASS")
    script.finish_test(true)
    return
  end
  if script.test_arg=="fp-engine" and p.cursor_ghost and p.cursor_ghost.name.name=="iron-chest"
     and p.controller_type==defines.controllers.remote and game.tick>5 then
    assert(math.abs(p.physical_position.x)<0.01 and math.abs(p.physical_position.y)<0.01)
    assert(p.surface.count_entities_filtered{type={"entity-ghost","tile-ghost"}}==0)
    log("FACTORYPAD ENGINE PASS")
    script.finish_test(true)
    return
  end
  local ghosts={}
  local marked=0
  local surface=p.surface
  for _,g in pairs(surface.find_entities_filtered{type={"entity-ghost","tile-ghost"},area={{-64,-48},{64,48}}}) do
    ghosts[#ghosts+1]={name=g.ghost_name,x=g.position.x,y=g.position.y,dir=g.direction}
  end
  for _,obj in pairs(surface.find_entities_filtered{name="steel-chest",area={{-64,-48},{64,48}}}) do
    if obj.to_be_deconstructed() then marked=marked+1 end
  end
  local pos=p.physical_position
  if storage.workshop then surface=p.physical_surface end
  local stack = p.cursor_stack
  local info={scenario="pad-test",seed=sample_id(),resets=reset_counter,machine=inspect_machine(surface),
    chest=inspect_chest(surface),
    tick=game.tick,physical={x=pos.x,y=pos.y}, camera=p.position, zoom=p.zoom, remote=p.controller_type==defines.controllers.remote,
    ghosts=ghosts, count=#ghosts, marked=marked, gui=p.opened_gui_type or 0,
    width=p.display_resolution.width,height=p.display_resolution.height,density=p.display_density_scale,
    holding=p.cursor_ghost and p.cursor_ghost.name.name or nil,
    stack=stack and stack.valid_for_read and stack.name or nil,
    undo=p.undo_redo_stack.get_undo_item_count(),redo=p.undo_redo_stack.get_redo_item_count()}
  if storage.obstacles then
    info.obstacles={}
    for _,o in ipairs(storage.obstacles) do
      if o.valid then info.obstacles[o.name]=o.to_be_deconstructed() end
    end
  end
  if storage.workshop then
    local marked_items={}
    for _,item in pairs(p.physical_surface.find_entities_filtered{area={{-20,-11},{-8,-1}},type="item-entity"}) do
      if item.valid and item.to_be_deconstructed() then
        local k=item.stack.name.."/"..item.stack.quality.name
        marked_items[k]=(marked_items[k] or 0)+item.stack.count
      end
    end
    info.workshop={marked=marked_items,bob=script.active_mods.bobinserters or false,
      surface=p.surface.name,home=p.physical_surface.name}
    if storage.workshop.store then
      local delivered={}
      for _,v in pairs(storage.workshop.store.get_inventory(defines.inventory.chest).get_contents()) do
        delivered[v.name.."/"..v.quality]=v.count
      end
      info.workshop.delivered=delivered
    end
  end
  if script.test_arg=="fp-data" then
    info.pocket=true
    if storage.port_fixtures then
      info.portLinks={}
      for _,pole in pairs(surface.find_entities_filtered{ghost_type="electric-pole",force=p.force}) do
        local wire=pole.get_wire_connector(defines.wire_connector_id.pole_copper,false)
        for _,link in pairs(wire and wire.connections or {}) do
          local q=link.target.owner.position
          table.insert(info.portLinks,{pole.position.x,pole.position.y,q.x,q.y})
        end
      end
    end
    if storage.yard and storage.yard.valid then
      local t=storage.yard.train
      local records=t.get_schedule().get_records() or {}
      info.yard={id=t.id,x=storage.yard.position.x,y=storage.yard.position.y,
        manual=t.manual_mode,stops=#records,group=t.group}
    end
    info.belts=storage.bus and #storage.bus or nil
    info.beltQuality=script.active_mods.quality and 1 or 0
    info.pairDriver=remote.interfaces["factory-pad-test"]~=nil
    if info.pairDriver then info.share=remote.call("factory-pad-test","panel",p.index) end
    if info.pairDriver then
      local prefs=remote.call("factory-pad-test","preferences")
      info.pairing=prefs.code
      info.subnetExemptions=prefs.ranges
    end
    info.research=p.force.current_research and p.force.current_research.name
    if storage.test_built and storage.test_built.valid then
      local point=storage.test_built.get_logistic_point(defines.logistic_member_index.logistic_container)
      local f=point.get_section(1).get_slot(1)
      info.built={id=f.value and f.value.name,min=f.min,max=f.max,buffers=storage.test_built.request_from_buffers}
    end
    info.page=p.get_active_quick_bar_page(1)
    info.width_slots=p.quick_bar_width
    info.slots={}
    for i=1,p.quick_bar_width do
      local v=p.get_quick_bar_slot(info.page,i)
      if v and v.type=="filter" then info.slots[tostring(i)]=v.filter.name end
      if v and v.type=="item" and v.item.valid then info.slots[tostring(i)]=v.item.name end
    end
  end
  helpers.write_file("fixture.json",helpers.table_to_json(info),false)
end)
