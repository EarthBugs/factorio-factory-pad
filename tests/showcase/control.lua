-- Isolated visual acceptance scene. No dependencies on a player save.
local function make(s,p,name,x,y,d,force)
  local e=s.create_entity{name=name,position={x,y},direction=d or defines.direction.north,force=force or p.force}
  assert(e,"Missing "..name)
  return e
end
script.on_event(defines.events.on_player_created,function(event)
  local p=game.get_player(event.player_index)
  local s=p.surface
  s.request_to_generate_chunks({0,0},3)
  s.force_generate_chunk_requests()
  s.always_day=true
  p.force.set_cease_fire("enemy",true)
  game.forces.enemy.set_cease_fire(p.force,true)
  for _,e in pairs(s.find_entities_filtered{area={{-40,-32},{40,32}}}) do
    if e.valid and e.type~="character" then e.destroy() end
  end
  local tiles={}
  for y=-32,31 do for x=-40,39 do tiles[#tiles+1]={name="grass-1",position={x,y}} end end
  s.set_tiles(tiles)
  p.teleport({0,0})
  p.force.chart(s,{{-48,-48},{48,48}})
  local function build(...) return make(s,p,...) end
  build("superheat-gas-boiler",-7.5,-4,defines.direction.north)
  build("superheat-gas-boiler",-3,-4.5,defines.direction.east)
  build("drone-charging-port",1.5,-4.5)
  build("texugo-wind-turbine",-14,-4)
  p.force.recipes["electronic-circuit"].enabled=true
  p.force.recipes["iron-gear-wheel"].enabled=true
  local empty=build("assembling-machine-2",-7.5,.5)
  empty.set_recipe("electronic-circuit")
  empty.get_inventory(defines.inventory.crafter_input).insert{name="copper-cable",count=2}
  local full=build("assembling-machine-2",-3.5,.5)
  full.set_recipe("iron-gear-wheel")
  full.get_output_inventory().insert{name="iron-gear-wheel",count=100}
  full.get_inventory(defines.inventory.crafter_input).insert{name="iron-plate",count=6}
  storage.machines={empty,full}
  storage.hub=build("roboport",-6,6)
  storage.hub.energy=100000000
  storage.hub.get_inventory(defines.inventory.roboport_robot).insert{name="logistic-robot",count=2}
  storage.stock=build("passive-provider-chest",-10.5,5.5)
  storage.stock.insert{name="iron-plate",count=300}
  storage.box=build("requester-chest",-.5,3.5)
  storage.box.insert{name="stone",count=10}
  local point=storage.box.get_logistic_point(defines.logistic_member_index.logistic_container)
  local section=point.get_section(1) or point.add_section()
  for i,name in ipairs{"iron-plate","steel-plate","stone"} do
    section.set_slot(i,{value={type="item",name=name,quality="normal"},min=10})
  end
  build("biter-spawner",7,-3,nil,"enemy")
  build("spitter-spawner",15,-3,nil,"enemy")
  storage.bugs={}
  for i,name in ipairs{"small-biter","medium-biter","big-spitter","behemoth-biter"} do
    local bug=build(name,2+i*2,3,nil,"enemy")
    storage.bugs[i]=bug
  end
  if script.test_arg=="fp-data" then
    -- Wrong-quality stock must not satisfy the request for normal steel.
    if script.active_mods.quality then
      assert(storage.box.insert{name="steel-plate",quality="rare",count=10}==10)
    end
    -- Out of the initial viewport. Zooming out exercises compressed units.
    storage.cluster={}
    for x=23,28 do for y=1,6 do
      local b=build("small-biter",x,y,nil,"enemy")
      storage.cluster[#storage.cluster+1]={unit=b,home={x,y}}
    end end
  end
  p.zoom=1
  if script.test_arg~="fp-data" then
    p.print("掌上工厂验收场景 · 点左上角「掌上工厂」连接，在网页里开启 ALT。")
    p.print("上排从左到右是风机、朝向不同的两台锅炉、充电平台和两种虫巢。右下方有四只巡逻的虫子。")
    p.print("中间两台组装机分别缺料和产物满。蓝箱会反复请求铁板，缺少钢材，石头已备齐。")
  end
  log("FactoryPad showcase ready")
end)
script.on_event(defines.events.on_entity_spawned,function(event)
  if event.entity.valid then event.entity.destroy() end
end)
script.on_nth_tick(4,function()
  if not storage.hub then return end
  for _,machine in ipairs(storage.machines) do
    if machine.valid then machine.energy=100000 end
  end
  if storage.hub.valid then storage.hub.energy=100000000 end
  if game.tick%60==0 then
    for _,r in ipairs(storage.cluster or {}) do
      if r.unit.valid then r.unit.teleport(r.home) end
    end
    if storage.stock.valid and storage.stock.get_item_count("iron-plate")<100 then storage.stock.insert{name="iron-plate",count=200} end
    if storage.box.valid then storage.box.remove_item{name="iron-plate",count=100} end
  end
  local time=game.tick/(script.test_arg=="fp-data" and 1800 or 90)
  for i,bug in ipairs(storage.bugs) do
    if bug.valid then bug.teleport({2+i*2+math.cos(time+i)*.7,3+math.sin(time+i)*1.6}) end
  end
  if script.test_arg=="fp-data" and game.tick%120==0 then
    helpers.write_file("fixture.json",helpers.table_to_json({scenario="pad-test",seed=tostring(game.surfaces[1].map_gen_settings.seed),
      pocket=true,tick=game.tick,width=1920,height=1080,showcase=true}),false)
  end
  if script.test_arg=="fp-review" and game.tick>=240 then
    assert(storage.machines[1].status==defines.entity_status.item_ingredient_shortage)
    assert(storage.machines[2].status==defines.entity_status.full_output)
    assert(storage.box.valid and #storage.bugs==4 and game.get_player(1).gui.top.factory_pad_share)
    log("FACTORYPAD REVIEW PASS")
    script.finish_test(true)
  end
end)
if script.test_arg=="fp-data" then
  script.on_event(defines.events.on_udp_packet_received,function(e)
    if e.payload=="PAD-TEST-FINISH:"..tostring(game.surfaces[1].map_gen_settings.seed) then
      log("FACTORYPAD POCKET PASS (showcase)")
      script.finish_test(true)
    end
  end)
end
