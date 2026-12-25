import assert from "node:assert/strict";
export async function checkRailway(check, start) {
  const { surface } = await check("clear");
  const base = { surface, world: true };
  const send = async (action, mode, fields = {}) =>
    (await check("pocket", { ...base, action, mode, ...fields })).panel;
  const ok = (data) => {
    assert.ok(data && !data.error, JSON.stringify(data)?.slice(0, 450));
    return data;
  };
  const inspect = async (x, y) => (await check("station", { ...base, action: "inspect", x, y })).station;
  start();
  for (let n = 0; n < 20; n++) if ((await inspect(33, 23))?.kind === "train-stop") break;
  const ready = await inspect(33, 23);
  assert.equal(ready.kind, "train-stop", JSON.stringify(ready).slice(0, 300));
  let id;
  async function pick(item) {
    id = item;
    const state = await check("pick", { id });
    assert.equal(state.item, id);
    const r = ok(await send("guide", "info", { id }));
    assert(r.pr?.[4], id + " " + JSON.stringify(r));
    return r.pr[4];
  }
  const snap = async (x, y) => ok(await send("guide", "snap", { id, x, y }));
  const place = async (s, gesture = 0) =>
    ok(await send("guide", "place", { id, x: s.x, y: s.y, value: s.dir, code: "normal", gesture }));
  const undo = async () => {
    assert(!(await check("operate", { action: "undo" })).problem);
    await check("clear");
  };
  assert.equal((await pick("substation")).power, 9);
  const pole = await pick("medium-electric-pole");
  assert.equal(pole.wire, 9);
  assert.equal(pole.auto, 5);
  assert.deepEqual((await pick("long-handed-inserter")).pick, [0, -2]);
  assert.equal((await pick("roboport")).construction, 55);
  assert.equal((await pick("beacon")).effect, 3);
  assert.equal((await pick("gun-turret")).radius, 18);
  const mining = await pick("electric-mining-drill");
  assert(mining.mine > 2);
  assert.deepEqual(mining.io[0], [0, -1.85, 0, 0]);
  assert.deepEqual((await pick("steam-turbine")).io, [
    [0, 2, 8, 3],
    [0, -2, 0, 3],
  ]);
  assert.deepEqual((await pick("pumpjack")).io, [[1, -1, 0, 2]]);
  assert.deepEqual(
    (await pick("chemical-plant")).io.map((p) => p[3]),
    [1, 1, 2, 2]
  );
  assert((await pick("assembling-machine-3")).recipePorts);
  console.log("PASS auto wire limit, mined item, steam through ports, pumpjack and chemical inputs/outputs");
  assert.equal((await pick("radar")).radar, 3);
  assert.equal((await pick("underground-belt")).tunnel, 5);
  await pick("train-stop");
  const stop = await snap(3.4, 30.7);
  assert.equal(stop.x, 3, JSON.stringify(stop).slice(-500));
  assert.equal(stop.dir, 4);
  assert.deepEqual(stop.bays[0], [0, 29, 4]);
  assert.deepEqual(stop.bays[1], [-7, 29, 4]);
  assert((await place(stop)).placed);
  await check("clear");
  assert((await inspect(3, 31)).ghost);
  await undo();
  for (const name of ["rail-signal", "rail-chain-signal"]) {
    await pick(name);
    const signal = await snap(3.3, 30.2);
    assert(signal.ok && signal.points.length > 8, JSON.stringify(signal).slice(0, 420));
    assert.equal(signal.dir, 12);
    assert((await place(signal)).placed);
    await check("clear");
    assert.equal((await inspect(signal.x, signal.y)).kind, name);
    await undo();
  }
  for (const name of ["locomotive", "cargo-wagon", "fluid-wagon", "artillery-wagon"]) {
    await pick(name);
    const car = await snap(3, 28.2);
    assert(car.ok && car.y === 29, JSON.stringify(car));
    const blocked = await send("guide", "place", { id, x: 2, y: 2, code: "normal", value: 0, gesture: 0 });
    assert.equal(blocked.error, "blocked-rail");
    assert((await place(car)).placed);
    await check("clear");
    const ghost = await inspect(3, 29);
    assert.equal(ghost.kind, name);
    assert(ghost.ghost);
    await undo();
  }
  console.log(
    "PASS prototype ranges, station alignment and bays, signals, rolling stock ghosts and native undo"
  );
  await check("clear");
  assert(!(await check("operate", { action: "copy" })).problem);
  const area = ok(await send("region", "copy", { ax: -32, ay: 19, x: -8, y: 23 }));
  assert(
    area.rows.some((v) => v.id === "locomotive" && v.count === 2),
    JSON.stringify(area.rows)
  );
  ok(await send("confirm", "copy", { token: area.token }));
  const shape = ok(await send("preview", "blueprint"));
  const stock = shape.parts.filter(([id]) => shape.types[id - 1][4]?.rail === "stock");
  assert.equal(stock.length, 3);
  assert.deepEqual(
    stock.map((v) => v[3]).sort((a, b) => a - b),
    [4, 4, 12]
  );
  const [sx, sy, px, py] = shape.snap;
  const x = Math.round((19 - px) / sx) * sx + px,
    y = Math.round((38 - py) / sy) * sy + py;
  const order = ok(await send("confirm", "blueprint", { token: shape.token, x, y }));
  assert(order.done && order.placed === shape.total, JSON.stringify({ order, stock, x, y }));
  for (const [id, u, v] of stock) {
    const e = await inspect(x + u, y + v);
    assert(
      e?.ghost && e.kind === shape.types[id - 1][1],
      JSON.stringify({ stock, x, y, u, v, entity: e?.kind })
    );
  }
  const rail = shape.parts.find(([n, u]) => shape.types[n - 1][1] === "straight-rail" && Math.abs(u) < 2);
  assert(rail);
  const rx = x + rail[1],
    ry = y + rail[2];
  await pick("train-stop");
  const planned = await snap(rx, ry + 2);
  assert(planned.ok && planned.bays.length > 0, JSON.stringify(planned).slice(0, 310));
  await pick("rail-chain-signal");
  assert((await snap(rx + 0.5, ry + 1.5)).ok);
  await pick("fluid-wagon");
  const over = await snap(rx, ry);
  assert(over.planned && !over.ok);
  await check("clear");
  await undo();
  console.log("PASS copy and paste double-ended train, orientations and matching ghost centers");
  const list = ok(await send("train", "list"));
  assert(list.total >= 1);
  const id1 = list.rows.find((t) => t.length === 3).id;
  const at = await inspect(-13, 21);
  assert.equal(at.trainId, id1);
  const train = (op, args = {}) => send("train", op, { gesture: id1, ...args });
  for (const code of ["item", "fluid", "virtual"]) {
    const choices = ok(await train("choices", { code, page: 0 }));
    assert(choices.rows.length > 0 && choices.rows.length <= 64, code);
  }
  let r = ok(await train("read"));
  assert.equal(r.cars.length, 3);
  assert.equal(r.cargo[0].count, 120);
  assert(r.manual);
  const stops = ok(await train("stops")).rows;
  const change = async (mode, extra = {}) => {
    const token = r.token;
    const result = ok(await train(mode, { token, ...extra }));
    assert(result.done, mode);
    assert.equal((await train(mode, { token, ...extra })).error, "train-stale");
    r = ok(await train("read"));
  };
  for (const id of ["东站", "西站"]) {
    const slot = stops.find((x) => x.name === id).id;
    await change("add", { id, slot });
    const i = r.total;
    await change("wait", { slot: i, ax: 1, code: "time", value: 36000 });
    assert.equal(r.records[i - 1].wait[0].ticks, 36000);
  }
  await change("wait", { slot: 1, ax: 2, ay: 1, code: "item_count", id: "item|iron-plate|≥", value: 150 });
  assert.equal(r.records[0].wait[1].condition.constant, 150);
  assert.equal(r.records[0].wait[1].compare_type, "or");
  await change("move-wait", { slot: 1, ax: 2, value: 1 });
  assert.equal(r.records[0].wait[0].type, "item_count");
  await change("move-wait", { slot: 1, ax: 1, value: 2 });
  await change("remove-wait", { slot: 1, ax: 2 });
  await change("move", { slot: 1, value: 2 });
  assert.equal(r.records[0].name, "西站");
  await change("unload", { slot: 1 });
  assert.equal(r.records[0].unload, false);
  const aim = (x, y) => train("path", { x, y, token: r.token });
  const impossible = ok(await aim(3, 29));
  assert.equal(impossible.reachable, false);
  assert.equal((await train("dispatch", { token: r.token, slot: impossible.ticket })).error, "no-path");
  const reachable = ok(await aim(21, 21));
  assert(reachable.reachable && reachable.track.length > 3);
  assert.equal((await train("read")).total, 2);
  await change("dispatch", { slot: reachable.ticket });
  assert(!r.manual && r.records.some((v) => v.temp && v.wait[0].ticks === 300));
  await change("manual", { value: 1 });
  assert(r.manual);
  const temp = Object.values(r.records).find((v) => v.temp);
  if (temp) await change("remove", { slot: temp.index });
  await change("go", { slot: 2 });
  assert(!r.manual);
  await change("manual", { value: 1 });
  await change("group", { id: "测试线路", on: true });
  assert.equal(r.group, "测试线路");
  assert.equal((await train("remove", { token: r.token, slot: 1 })).error, "train-group");
  await change("group", { id: "", on: true });
  const via = ok(await aim(11, 23));
  assert.equal(via.name, "中央");
  await change("append", { slot: via.ticket });
  assert.equal(r.records.at(-1).name, "中央");
  await change("new-rule", { id: "空车回站", slot: stops.find((x) => x.name === "中央").id, code: "empty" });
  assert.equal(r.rules[0].name, "空车回站");
  const rule = { slot: 1, on: true };
  await change("rule-inside", rule);
  assert(r.rules[0].inside);
  await change("rule-wait", { ...rule, ax: 2, page: 0, code: "at_station", id: "西站" });
  assert.equal(r.rules[0].conditions[1].station, "西站");
  await change("rule-wait", { ...rule, ax: 1, page: 1, code: "time", value: 900 });
  assert.equal(r.rules[0].targets[0].wait[0].ticks, 900);
  await change("rule-add-stop", { ...rule, id: "东站", value: stops.find((v) => v.name === "东站").id });
  await change("rule-move-stop", { ...rule, page: 2, value: 1 });
  assert.equal(r.rules[0].targets[0].name, "东站");
  await change("rule-remove-stop", { ...rule, page: 1 });
  await change("rule-remove-wait", { ...rule, page: 0, ax: 2 });
  assert.equal(r.rules[0].conditions.length, 1);
  assert.equal(r.rules[0].targets[0].wait[0].ticks, 900);
  assert.equal((await train("rule-remove-stop", { ...rule, token: r.token, page: 1 })).error, "invalid");
  await change("drop-rule", { slot: 1 });
  assert.equal(r.interruptCount, 0);
  console.log(
    "PASS train consist, cargo, timetable, waits, groups, interrupts, route, temporary stop, stale protection"
  );
}
