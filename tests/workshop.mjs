import { readFile } from "node:fs/promises";
import { inflateSync } from "node:zlib";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
export async function checkWorkshop(check, start, reach, file, fetchOrders) {
  const initial = await check("ping");
  const surface = initial.surface;
  const world = { world: true, surface };
  const call = async (op, params = {}) => {
    const r = await check(op, { ...world, ...params });
    assert(!r.problem, op + " " + JSON.stringify(params) + " " + r.problem);
    return r;
  };
  const read = async () => JSON.parse(await readFile(file, "utf8"));
  const station = async (x, y) => (await call("station", { action: "inspect", x, y })).station;
  const ask = async (action, params = {}) => (await call("pocket", { action, ...params })).panel;
  const act = async (token, params) =>
    (await call("station", { token, action: "device", ...params })).station;
  const ok = (o) => {
    assert(o && !o.error, JSON.stringify(o)?.slice(0, 540));
    return o;
  };
  await check("clear");
  await check("clear");
  start();
  let fixture;
  for (let i = 0; i < 80; i++) {
    await delay(30);
    fixture = await read().catch(() => null);
    if (fixture?.workshop) break;
  }
  assert(fixture?.workshop, "Workshop did not load");
  console.log("Workshop", fixture.workshop);
  const query = async (mode, gesture, flags = {}) => {
    const result = await call("atlas", { ax: -31, ay: -31, x: -1, y: -1, mode, gesture, page: 0, ...flags });
    const c = result.atlas?.chunks?.[0];
    assert(c, JSON.stringify(result).slice(0, 260));
    if (c.packed) Object.assign(c, JSON.parse(inflateSync(Buffer.from(c.packed, "base64"))));
    return c;
  };
  const area = await query("full", 411, { on: true, value: 1 });
  const all = Object.values(area.objects || {}).map((o) => [area.types[o[0] - 1][0], o[5], o[3]]);
  const find = (name) => all.find((o) => o[0] === name)?.[1];
  assert(
    find("assembling-machine-2")?.alt?.[0][0] === "electronic-circuit",
    "ALT recipe " + JSON.stringify(find("assembling-machine-2"))
  );
  assert(all.some(([name, m]) => name === "transport-belt" && m?.bend === -1));
  assert(all.some(([name, m]) => name === "underground-belt" && m?.out === 1));
  assert(all.some(([name, m]) => name === "pipe" && m?.mask === 5));
  assert(find("curved-rail-a")?.ends?.length === 6 && find("curved-rail-b")?.ends?.length === 6);
  assert(
    Number.isFinite(find("locomotive")?.angle) && Number.isFinite(find("cargo-wagon")?.angle),
    JSON.stringify(all.filter(([n]) => /locomotive|wagon/.test(n)))
  );
  assert(find("rail-signal")?.signal && find("rail-chain-signal")?.signal);
  assert(all.some((o) => o[0] === "construction-robot"));
  assert(Object.values(area.wires).some((w) => w[4] === 3 && w[5] && w[6]));
  const chart = await query("chart", 412);
  assert(chart.marks?.length >= 2 && !chart.objects);
  const normal = await query("full", 413);
  assert(!normal.types.some((t) => t[1] === "construction-robot"));
  assert(!normal.objects.some((o) => o[5]?.alt));
  console.log(
    "PASS ALT recipe, robots, copper spans, belt turn/exit, pipe, rail ends, rolling stock and chart signals"
  );
  const grid = ok(await station(-27, -26));
  assert(grid.power?.capacity >= 5000000 && grid.power.stored > 0, JSON.stringify(grid.power));
  assert(grid.power.available > 0 && grid.power.production.rows.some((x) => x.id === "solar-panel"));
  const period = ok(
    (await call("station", { action: "read", token: grid.token, mode: "power", slot: 2 })).station
  );
  assert.equal(period.power.period, 2);
  const other = ok(await station(-5.5, -28.5));
  assert(
    other.power.id !== grid.power.id &&
      !other.power.capacity &&
      other.power.available === 0 &&
      other.power.demand > 0,
    JSON.stringify(other.power)
  );
  console.log("PASS isolated power grids, demand, power generation, stored energy and time window");
  let chest = ok(await station(-10.5, -5.5));
  const group = async (mode, data = {}) => {
    const r = await call("station", {
      action: "logistics",
      token: chest.token,
      mode,
      page: chest.logistics.page,
      gesture: chest.logistics.rev,
      ...data,
    });
    chest = ok(r.station);
  };
  assert(
    chest.inventories.some((x) => x.role === "trash"),
    JSON.stringify(chest.inventories).slice(-240)
  );
  assert.equal(chest.logistics.total, 2);
  await group("add");
  await group("group", { id: "Test group 42" });
  assert.equal(chest.logistics.group, "Test group 42");
  assert.equal(chest.logistics.editable, false);
  await group("group", { id: "" });
  assert.equal(chest.logistics.editable, true);
  await group("removeGroup", { code: "confirm" });
  assert.equal(chest.logistics.total, 2);
  console.log("PASS logistic trash, group link, unlink and removal without changing the existing requests");
  const arm = ok(await station(-14.5, -5.5));
  assert.equal(arm.kind, "inserter");
  assert(!arm.device.controls.some(c=>/^pickup_from_.*_lane$/.test(c.key)));
  assert.equal(arm.device.arm.custom, !!fixture.workshop.bob);
  const limit = arm.device.controls.find((c) => c.key === "inserter_stack_size_override").max;
  assert(limit >= 1 && limit < 255);
  assert.equal(
    (await act(arm.token, { mode: "inserter_stack_size_override", value: limit + 1 })).error,
    "invalid"
  );
  assert.equal(
    ok(await act(arm.token, { mode: "inserter_stack_size_override", value: 1 })).device.controls.find(
      (c) => c.key === "inserter_stack_size_override"
    ).value,
    1
  );
  const edit = (a, code, x, y) => act(a.token, { mode: "arm", id: a.device.arm.stamp, code, x, y });
  let a = ok(await edit(arm, "pickup", 1, 0));
  assert.deepEqual(a.device.arm.pickup, [1, 0]);
  assert.deepEqual(a.device.arm.drop, arm.device.arm.custom ? [0, 1] : [-1, 0]);
  assert.equal((await edit(arm, "drop", 1, 0)).error, "changed");
  assert.equal((await edit(a, "drop", 3, 1)).error, "armLocked");
  if (arm.device.arm.custom) {
    reach();
    await delay(75);
    a = ok((await call("station", { token: a.token, action: "read" })).station);
    assert.equal(a.device.arm.cells.length, 48);
    a = ok(await edit(a, "drop", 3, 1));
    a = ok(await edit(a, "offset", -1, 0));
    assert.deepEqual(a.device.arm.drop, [3, 1]);
    assert.deepEqual(a.device.arm.offset, [-1, 0]);
  }
  const take = async (st, it) =>
    act(st.token, { mode: "collect", id: it.id, code: it.quality, value: it.count });
  const held = a.device.contents[0];
  assert(held?.collect);
  assert.equal((await take(a, { ...held, count: 999 })).error, "changed");
  a = ok(await take(a, held));
  assert.equal(a.collected, 1);
  assert(!(a.device.contents || []).length);
  assert.equal((await take(a, held)).error, "changed");
  console.log(
    "PASS",
    arm.device.arm.custom ? "Bob 3.0 research and offsets" : "paired vanilla rotation",
    "and hand collection"
  );
  const ghost = ok(await station(-16.5, -5.5));
  assert(ghost.ghost && ghost.device.arm);
  assert.deepEqual(ok(await edit(ghost, "pickup", 0, 1)).device.arm.pickup, [0, 1]);
  const belt = ok(await station(-12.5, -2.5));
  const it = Object.values(belt.device.contents).find((v) => v.id === "iron-plate");
  assert(it?.collect);
  const after = ok(await take(belt, it));
  assert.equal(after.collected, 1);
  assert.equal(after.device.contents[0].id, "copper-plate");
  await delay(90);
  const items = (await read()).workshop.marked;
  assert.equal(items["copper-plate/" + held.quality], 1, JSON.stringify(items));
  assert.equal(items["iron-plate/normal"], 1);
  console.log(
    "PASS ghost vectors, native marked items on ground, quality preserved and other lane unchanged"
  );
  const channel = async (token, code, id) =>
    ok(await ask("network", { mode: "attached", token, code, id, page: 0, gesture: 231 }));
  const machine = ok(await station(-14.5, -5.5));
  const red = await channel(machine.token, "input", "red");
  const green = await channel(machine.token, "input", "green");
  assert(red.rows.some((x) => x.id === "iron-plate" && x.count === 12));
  assert(green.rows.some((x) => x.id === "copper-plate" && x.count === 34));
  const comp = ok(await station(-17.5, -9));
  const ci = await channel(comp.token, "input", "red");
  const co = await channel(comp.token, "output", "red");
  assert(ci.rows.some((x) => x.id === "iron-plate") && !ci.rows.some((x) => x.id === "copper-plate"));
  assert(co.rows.some((x) => x.id === "copper-plate") && !co.rows.some((x) => x.id === "iron-plate"));
  assert.equal(
    (await ask("network", { mode: "attached", token: machine.token, code: "input", id: "red", page: 0 }))
      .error,
    "changed"
  );
  const decider = ok(await station(-19.5, -9));
  const io = decider.logic.io;
  assert(io.wires.input.green && io.wires.input.red && io.wires.output.red, JSON.stringify(io));
  assert(io.input.some((x) => x.id === "iron-plate" && x.color === "red" && x.count === 12));
  assert(io.input.some((x) => x.id === "copper-plate" && x.color === "green" && x.count === 34));
  assert(
    io.output.length === 1 && io.output[0].id === "steel-plate" && io.output[0].count === 42,
    JSON.stringify(io)
  );
  console.log("PASS decider inputs by wire and own output independent of mixed output network");
  console.log("PASS live red/green, combinator input vs output, and stale station rejection");
  const tool = await call("operate", { action: "copperWire" });
  assert.equal(tool.item, "copper-wire");
  for (const x of [-17.5, -12.5]) await call("operate", { action: "wire", id: "copper-wire", x, y: -7.5 });
  await check("clear");
  await check("clear");
  assert.equal((await check("ping")).item, "empty");
  const unlinked = await query("full", 414);
  assert(!Object.values(unlinked.wires).some((w) => w[4] === 3 && w[0] === -17.5 && w[2] === -12.5));
  console.log("PASS native copper tool detaches and clears");
  const alerts = ok(await ask("alerts", { mode: "list", page: 0 }));
  assert(
    alerts.total > 0 && Object.values(alerts.rows).some((a) => a.message === "Workshop 42"),
    JSON.stringify(alerts).slice(0, 620)
  );
  const surfaces = ok(await ask("surfaces", { mode: "list", page: 0 }));
  const list = Object.values(surfaces.rows);
  const home = list.find((r) => r.home);
  assert.equal(home.key, surface);
  if (list.some((x) => x.planet === "vulcanus")) {
    let from = surface;
    assert(
      list.some((r) => r.platform && r.name === "Aster"),
      JSON.stringify(list)
    );
    for (const row of [
      list.find((r) => r.planet === "vulcanus"),
      list.find((r) => r.platform && r.name === "Aster"),
      home,
    ]) {
      const wrong = await check("pocket", {
        world: true,
        surface: from,
        action: "surfaces",
        mode: "switch",
        slot: row.id,
        id: "stale",
      });
      assert.equal(wrong.panel.error, "changed");
      const switched = await check("pocket", {
        world: true,
        surface: from,
        action: "surfaces",
        mode: "switch",
        slot: row.id,
        id: row.key,
      });
      ok(switched.panel);
      assert.equal(switched.surface, row.key);
      assert.equal((await check("atlas", { ...world, surface: from, page: 0 })).problem, "changed");
      from = row.key;
    }
    console.log("PASS planet and real platform roundtrip, stale coordinates rejected");
  }
  console.log("PASS native alerts and home selection");
  fetchOrders();
  let found;
  for (let i = 0; i < 90; i++) {
    await delay(32);
    found = (await read().catch(() => null))?.workshop;
    if (found?.delivered?.["copper-plate/" + held.quality] && found.delivered["iron-plate/normal"]) break;
  }
  assert.equal(found?.delivered?.["copper-plate/" + held.quality], 1, JSON.stringify(found));
  assert.equal(found.delivered["iron-plate/normal"], 1);
  assert.equal(Object.keys(found.marked).length, 0);
  console.log(
    "PASS construction robots delivered exactly one item of each type and quality to a storage chest"
  );
}
