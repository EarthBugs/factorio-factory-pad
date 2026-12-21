-- Runs only in the disposable test scenario. No production mod may depend on this.
local reset_counter = 0
local function sample_id()
  return tostring(game.surfaces[1].map_gen_settings.seed)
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
  local iron=0
  local proxy=m.item_request_proxy
  if proxy then
    for _,item in pairs(proxy.item_requests) do
      if item.name=="iron-plate" then iron=iron+item.count end
    end
  end
  return {recipe=recipe and recipe.name,red=count(defines.wire_connector_id.circuit_red),
    green=count(defines.wire_connector_id.circuit_green),enabled=cb and cb.circuit_enable_disable or false,
    signal=test and test.first_signal and test.first_signal.name,value=test and test.constant,
    comparator=test and test.comparator,iron=iron}
end

-- This command exists only in the temporary scenario. It lets the test runner
-- repeat a failed run without restarting Steam or modifying any player saves.
script.on_event(defines.events.on_udp_packet_received, function(e)
  if game.is_multiplayer() or e.player_index ~= 1 or e.payload:sub(1,9) ~= "PAD-TEST-" then return end
  local p = game.get_player(1)
  if not p then return end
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
  p.zoom=1
  log("FACTORYPAD FIXTURE READY")
end)

script.on_nth_tick(10, function()
  local p=game.get_player(1)
  if not p then return end
  if script.test_arg=="fp-bridge" and game.tick%100~=0 then return end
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
  local stack = p.cursor_stack
  local info={scenario="pad-test",seed=sample_id(),resets=reset_counter,machine=inspect_machine(surface),
    chest=inspect_chest(surface),
    tick=game.tick,physical={x=pos.x,y=pos.y}, camera=p.position, zoom=p.zoom, remote=p.controller_type==defines.controllers.remote,
    ghosts=ghosts, count=#ghosts, marked=marked, gui=p.opened_gui_type or 0,
    width=p.display_resolution.width,height=p.display_resolution.height,density=p.display_density_scale,
    holding=p.cursor_ghost and p.cursor_ghost.name.name or nil,
    stack=stack and stack.valid_for_read and stack.name or nil,
    undo=p.undo_redo_stack.get_undo_item_count(),redo=p.undo_redo_stack.get_redo_item_count()}
  helpers.write_file("fixture.json",helpers.table_to_json(info),false)
end)
