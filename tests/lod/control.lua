-- Repeatable moving-machine load. Never runs inside a user save.
local patrol={"small-biter","medium-biter","big-spitter","big-biter"}
local function place(s,p,name,x,y,d)
  return assert(s.create_entity{name=name,position={x,y},direction=d or 0,force=p.force},name)
end
script.on_event(defines.events.on_player_created,function(ev)
  local p=game.get_player(ev.player_index)
  local s=p.surface
  s.request_to_generate_chunks({0,0},3)
  s.force_generate_chunk_requests()
  for _,e in pairs(s.find_entities_filtered{area={{-50,-42},{50,88}}}) do
    if e.valid and e.type~="character" then e.destroy() end
  end
  local tiles={}
  for x=-50,49 do for y=-42,87 do tiles[#tiles+1]={name="grass-1",position={x,y}} end end
  s.set_tiles(tiles)
  p.teleport({1,0})
  p.force.chart(s,{{-64,-64},{64,64}})
  p.force.set_cease_fire("enemy",true)
  game.forces.enemy.set_cease_fire(p.force,true)
  s.always_day=true
  -- An isolated power grid keeps the centre row working. Filling a machine's
  -- buffer alone still reports "not connected to electric network".
  for x=-35,36,6 do place(s,p,"medium-electric-pole",x+.5,-2.5) end
  local power=place(s,p,"electric-energy-interface",39,-2)
  power.electric_buffer_size=100000000
  power.power_production=1000000
  storage.line={}
  local types={"assembling-machine-2","assembling-machine-3","assembling-machine-1"}
  for i=-9,9 do for j=-7,7 do
    local x,y=i*4+.5,j*4+.5
    if math.abs(i)>4 or math.abs(j)>2 or (j==0 and (i<=-3 or i>=2)) then
      local e=place(s,p,types[(i+j)%3+1],x,y,((i+j)%4)*4)
      e.set_recipe("iron-gear-wheel")
      storage.line[#storage.line+1]=e
    end
  end end
  local sample={"texugo-wind-turbine","superheat-gas-boiler","drone-charging-port","boiler","steam-engine",
    "oil-refinery","chemical-plant","electric-mining-drill","roboport","superheat-gas-boiler","radar",
    "lab","stone-furnace","electric-furnace"}
  if script.active_mods["space-age"] then sample[12]="electromagnetic-plant" end
  for k,name in ipairs(sample) do
    local e=place(s,p,name,((k-1)%7-3)*5+.5,k<=7 and -7.5 or 7.5,k==10 and 4 or 0)
    if name=="roboport" then storage.hub=e end
  end
  -- Five identical motors, different pickup and drop radii. The test copy
  -- alone permits custom vectors, even with Bob's Inserters disabled.
  storage.arms={}
  for i,r in ipairs{{1,2},{2,1},{1,3},{3,1},{2,3}} do
    local x=(i-3)*3-.5
    local src=place(s,p,"steel-chest",x,.5-r[1])
    local dst=place(s,p,"steel-chest",x,.5+r[2])
    local arm=place(s,p,"inserter",x,.5)
    arm.pickup_position=src.position
    arm.drop_position=dst.position
    assert(arm.pickup_position.y==.5-r[1] and arm.drop_position.y==.5+r[2] and r[1]~=r[2])
    storage.arms[i]={src=src,dst=dst,arm=arm,total=0}
  end
  storage.hub.energy=100000000
  storage.launches=0
  storage.stock=place(s,p,"passive-provider-chest",-7.5,-3.5)
  storage.sink=place(s,p,"requester-chest",7.5,-3.5)
  local point=storage.sink.get_logistic_point(defines.logistic_member_index.logistic_container)
  local section=point.get_section(1) or point.add_section()
  section.set_slot(1,{value={type="item",name="copper-plate",quality="normal"},min=40})
  storage.bugs={}
  p.print("中排从左到右，抓取 → 放下（格）  1 → 2    2 → 1    1 → 3    3 → 1    2 → 3。上方运铜板，下方有虫子。")
  log("LOD samples ready")
  -- Separate from the timing benchmark, south of the production line.
  for i=0,7 do
    local x,y=i*4-13.5,36.5
    local d=(i%4)*4
    local input=(d+(i<4 and 4 or 12))%16
    local dx,dy=math.sin(input*math.pi/8),-math.cos(input*math.pi/8)
    place(s,p,"fast-transport-belt",x-dx,y-dy,input)
    local bend=place(s,p,"fast-transport-belt",x,y,d)
    place(s,p,"fast-transport-belt",x+math.sin(d*math.pi/8),y-math.cos(d*math.pi/8),d)
    log("LOD turn "..input.." -> "..d.." "..bend.belt_shape)
  end
  for x=-6,0 do
    if x==-3 then place(s,p,"fast-splitter",x+.5,41,4)
    else for _,y in ipairs{40.5,41.5} do place(s,p,"fast-transport-belt",x+.5,y,4) end end
  end
  place(s,p,"beacon",3.5,41.5)
  for i=1,3 do s.create_entity{name="tree-0"..i,position={-16+i*3,41}} end
  s.create_entity{name="cliff",position={8,42},cliff_orientation="none-to-east"}
  s.create_entity{name="cliff",position={12,42},cliff_orientation="west-to-none"}
  for _,mirror in ipairs{-1,1} do
    local x=15*mirror
    for y=61,85,2 do place(s,p,"straight-rail",x,y,0) end
    local d=mirror==1 and 0 or 2
    place(s,p,"curved-rail-a",x,58,d)
    place(s,p,"curved-rail-b",x-2*mirror,53,d)
    for j=0,2 do place(s,p,"straight-rail",x-(5+2*j)*mirror,50-2*j,mirror==1 and 6 or 2) end
  end
  storage.engine=place(s,p,"locomotive",15,65,0)
  -- A crossing with a diagonal and a switch, centred on (-31, 55).
  for x=-47,-19,2 do place(s,p,"straight-rail",x,55,4) end
  for y=43,69,2 do place(s,p,"straight-rail",-31,y,0) end
  for i=-5,5 do place(s,p,"straight-rail",-30+2*i,56-2*i,2) end
  place(s,p,"curved-rail-a",-31,58,0)
  place(s,p,"curved-rail-b",-33,53,0)
  for j=0,3 do place(s,p,"straight-rail",-36-2*j,50-2*j,6) end
  place(s,p,"cargo-wagon",15,72,0)
  place(s,p,"fluid-wagon",15,79,0)
  p.force.chart(s,{{-50,30},{50,88}})
end)
script.on_nth_tick(1,function()
  if storage.drive then
    local loco=storage.engine
    if (storage.drive>0 and loco.position.y<=48) or (storage.drive<0 and loco.position.y>=65) then
      loco.train.speed=0
      storage.drive=nil
    else loco.train.speed=storage.drive*.004 end
  end
  if not storage.line then return end
  for _,r in ipairs(storage.arms) do
    if r.arm.valid then r.arm.energy=100000 end
    if game.tick%60==0 then
      if r.src.valid and r.src.get_item_count("iron-plate")<10 then r.src.insert{name="iron-plate",count=40} end
      if r.dst.valid then r.total=r.total+r.dst.remove_item{name="iron-plate",count=50} end
    end
  end
  if storage.hub.valid then
    storage.hub.energy=100000000
    -- Releasing the fleet together makes all five robots overlap in flight.
    if storage.launches<5 and game.tick%50==0 then
      storage.launches=storage.launches+storage.hub.get_inventory(defines.inventory.roboport_robot).insert{name="logistic-robot",count=1}
    end
  end
  if game.tick%60==0 then
    if storage.stock.valid and storage.stock.get_item_count("copper-plate")<50 then storage.stock.insert{name="copper-plate",count=100} end
    if storage.sink.valid then storage.sink.remove_item{name="copper-plate",count=100} end
  end
  -- Unattached enemy units can despawn in a long session. Keep all four
  -- patrols present, even when the headless engine runs at thousands of UPS.
  for i,name in ipairs(patrol) do
    local t=game.tick/(script.test_arg=="fp-data" and 1300 or 80)+i*1.6
    local pos={i*4-10+math.cos(t)*1.45,4.6+math.sin(t)*.42}
    local bug=storage.bugs[i]
    if not bug or not bug.valid then
      storage.bugs[i]=assert(game.surfaces[1].create_entity{name=name,position=pos,force="enemy"})
    else bug.teleport(pos) end
  end
  for _,e in ipairs(storage.line) do
    if e.valid then
      e.energy=1000000
      if game.tick%60==0 then
        e.get_inventory(defines.inventory.crafter_input).insert{name="iron-plate",count=10}
        e.get_output_inventory().clear()
      end
    end
  end
  if game.tick%120==0 then
    if script.test_arg=="fp-data" then
      local working=0
      for _,a in ipairs(storage.line) do if a.valid and a.status==defines.entity_status.working then working=working+1 end end
      local delivered={}
      for i,r in ipairs(storage.arms) do delivered[i]=r.total end
      local warnings={}
      for i,entity in ipairs(storage.warnings or {}) do
        for name,id in pairs(defines.entity_status) do
          if entity.status==id then warnings[i]={name,entity.electric_network_id or false} end
        end
      end
      helpers.write_file("fixture.json",helpers.table_to_json{scenario="pad-test",working=working,delivered=delivered,warnings=warnings,
        bugs=game.surfaces[1].count_entities_filtered{type="unit",area={{-9,3},{9,6}}},
        flying=game.surfaces[1].count_entities_filtered{type="logistic-robot"},seed=tostring(game.surfaces[1].map_gen_settings.seed),
        pocket=true,tick=game.tick,width=1920,height=1080,lod=#storage.line},false)
    end
  end
end)
if script.test_arg=="fp-data" then
  script.on_event(defines.events.on_udp_packet_received,function(e)
    if e.payload=="PAD-TEST-DRIVE:"..tostring(game.surfaces[1].map_gen_settings.seed) then
      storage.drive=storage.engine.position.y<55 and -1 or 1
    end
    if e.payload=="PAD-TEST-WARN:"..tostring(game.surfaces[1].map_gen_settings.seed) then
      if storage.warnings then
        storage.warnings[4].get_inventory(defines.inventory.turret_ammo).clear()
        return
      end
      local p=game.get_player(1)
      local s=p.surface
      local function sample(name,x,y) return place(s,p,name,x,y or -35.5) end
      local unplugged=sample("assembling-machine-2",-9.5)
      local blackout=sample("assembling-machine-2",-4.5)
      unplugged.set_recipe("iron-gear-wheel")
      blackout.set_recipe("iron-gear-wheel")
      sample("small-electric-pole",-3.5,-37.5)
      local burner=sample("stone-furnace",0,-35)
      burner.insert{name="iron-ore",count=5}
      local turret=sample("gun-turret",4,-35)
      local drill=sample("burner-mining-drill",8,-35)
      drill.insert{name="coal",count=5}
      local circuit=sample("constant-combinator",11.5)
      circuit.get_or_create_control_behavior().enabled=false
      storage.warnings={unplugged,blackout,burner,turret,drill,circuit}
      p.force.chart(s,{{-32,-55},{32,-32}})
    end
    if e.payload=="PAD-TEST-SUPPLY:"..tostring(game.surfaces[1].map_gen_settings.seed) and storage.warnings then
      storage.warnings[4].insert{name="firearm-magazine",count=10}
    end
    if e.payload=="PAD-TEST-DOCK:"..tostring(game.surfaces[1].map_gen_settings.seed) then
      storage.hub.get_inventory(defines.inventory.roboport_robot).insert{name="construction-robot",count=1}
    end
    if e.payload=="PAD-TEST-FINISH:"..tostring(game.surfaces[1].map_gen_settings.seed) then
      log("FACTORYPAD POCKET PASS")
      script.finish_test(true)
    end
  end)
end
