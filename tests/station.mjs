import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { inflateSync } from "node:zlib";
export async function checkStation(check) {
  const initial = await check("ping");
  assert(initial.remote && initial.pocket >= 1, "Expected the new mod");
  const s = await check("view", { gesture: 40, ax: 0.5, ay: 0.5, x: 0.5, y: 0.5, scale: 1 / initial.zoom });
  const point = (x, y) => ({
    x: 0.5 + ((x - s.x) * 32 * s.zoom * s.density) / s.w,
    y: 0.5 + ((y - s.y) * 32 * s.zoom * s.density) / s.h,
  });
  const decode = (b) => inflateSync(Buffer.from(b, "base64"));
  const map = async (gesture) => {
    let page = 0,
      all = [];
    for (let i = 0; i < 20; i++) {
      const { atlas } = await check("atlas", { page, gesture, mode: "full" });
      assert(atlas && !atlas.error && atlas.page === page, JSON.stringify(atlas)?.slice(0, 250));
      all.push(...Object.values(atlas.chunks));
      if (atlas.last) break;
      page = atlas.next;
    }
    return all;
  };
  const ground = await map(1);
  assert(ground.some((c) => c.live && c.land && decode(c.land.cells).length === 1024));
  assert(ground.some((c) => Object.values(c.types || {}).some((v) => v[0] === "assembling-machine-2")));
  await check("view", { gesture: 41, ax: 0.5, ay: 0.5, x: 0.5, y: 0.5, scale: 0.16 });
  const chart = await map(2);
  assert(chart.some((c) => c.chart && decode(c.chart).length === 2048));
  assert(!chart.some((c) => c.objects || c.land));
  await check("view", { gesture: 42, ax: 0.5, ay: 0.5, x: 0.5, y: 0.5, scale: 6.25 });
  console.log("PASS original RGB565 chart and visible terrain + entities");
  const request = async (action, fields = {}) => (await check("station", { action, ...fields })).station;
  const open = async (x, y) => {
    const info = await request("inspect", point(x, y));
    assert(info?.token, "No mobile panel for " + x + " " + JSON.stringify(info)?.slice(0, 400));
    return info;
  };
  const machine = await open(8.5, -5.5);
  let token = machine.token;
  assert(machine.editable && machine.id === "assembling-machine-2", "Assembler");
  const act = async (action, fields = {}) => {
    const info = await request(action, { ...fields, token });
    assert.equal(info?.error, undefined, action + " " + JSON.stringify(info)?.slice(0, 450));
    return info;
  };
  const lists = async (mode, target = {}) => {
    const result = [];
    for (let page = 0; page < 80; page++) {
      let info = await act("choices", { mode, page, ...target });
      for (let retry = 0; info.waiting && retry < 5; retry++) {
        await delay(4);
        info = await act("choices", { mode, page, ...target });
      }
      assert(!info.waiting);
      result.push(...Object.values(info.items));
      if (info.last) break;
    }
    return result;
  };
  const recipes = await lists("recipe");
  const overview = async (action, fields) => (await check("pocket", { action, ...fields })).panel;
  const tech = await overview("research", { mode: "list", page: 0, gesture: 431 });
  assert(tech && !tech.error && tech.total > 0, JSON.stringify(tech)?.slice(0, 120));
  const stats = await overview("statistics", { mode: "item", slot: 0, page: 0, gesture: 432 });
  assert(stats && !stats.error && stats.total >= 0);
  console.log("PASS research and production statistics", tech.total, "technologies");
  assert(
    recipes.some((i) => i.id === "transport-belt"),
    "Missing recipe"
  );
  const belt = await act("recipe", { id: "transport-belt" });
  assert.equal(belt.recipe.id, "transport-belt");
  assert(belt.recipe.inputs.some((i) => i.id === "iron-plate"));
  assert.equal((await request("recipe", { token, id: "unknown-recipe" })).error, "invalid");
  console.log("PASS choose from", recipes.length, "compatible, unlocked recipes");
  const supplies = await lists("supply");
  assert(supplies.length > 0 && supplies.every((it) => it.category && it.group && it.stack > 0));
  for (const [id, category] of Object.entries({
    "transport-belt": "logistics",
    "assembling-machine-1": "production",
    "iron-plate": "intermediate-products",
    "firearm-magazine": "combat",
  }))
    assert.equal(supplies.find((it) => it.id === id)?.category, category, id);
  console.log("PASS request groups", new Set(supplies.map((it) => it.category)).size, supplies.length);
  const inv = belt.inventories.find((i) => i.role === "input");
  const at = { slot: inv.id, page: 1, id: "iron-plate" };
  const supply = await act("slot", { ...at, mode: "supply" });
  const get = (info, role) => info.inventories.find((v) => v.role === role).slots["1"];
  assert.equal(get(supply, "input")?.order, 100, JSON.stringify(supply.inventories));
  assert.equal((await request("recipe", { token, id: "iron-gear-wheel" })).error, "busy");
  const cancel = await act("slot", { ...at, mode: "cancel" });
  assert(!get(cancel, "input")?.order);
  const one = await act("slot", { ...at, mode: "one" });
  assert.equal(get(one, "input")?.order, 1);
  await act("slot", { ...at, mode: "cancel" });
  console.log("PASS one, a stack, cancellation and recipe-change guard");
  const inspectWorld = async (x, y) => request("inspect", { x, y, world: true, surface: initial.surface });
  const slot = (s, role) => s.inventories.find((v) => v.role === role);
  const modules = slot(belt, "modules");
  assert(modules.size >= 2);
  const mod = { slot: modules.id, page: 1, id: "speed-module" };
  const moduleChoices = await lists("supply", { slot: modules.id, value: 1 });
  assert(moduleChoices.some((v) => v.id === mod.id) && moduleChoices.every((v) => v.stack === 1));
  assert(!moduleChoices.some((v) => v.id === "iron-plate"));
  for (const value of [0, 2, 50, 1.5, undefined]) {
    const refused = await request("slot", { token, ...mod, mode: "amount", value });
    assert.equal(refused.error, "moduleLimit", JSON.stringify(refused).slice(-350));
    assert(!get(refused, "modules")?.order);
  }
  assert.equal((await request("slot", { token, ...mod, id: "iron-plate", mode: "one" })).error, "slot");
  const first = await act("slot", { ...mod, mode: "supply" });
  assert.equal(get(first, "modules").order, 1);
  const repeated = await request("slot", { token, ...mod, id: "efficiency-module", mode: "one" });
  assert.equal(repeated.error, "pendingSlot");
  assert.equal(get(repeated, "modules").id, "speed-module");
  const second = await act("slot", { ...mod, page: 2, mode: "amount", value: 1 });
  for (const i of [1, 2]) assert.equal(slot(second, "modules").slots[i].order, 1);
  const kept = await act("slot", { ...mod, mode: "cancel" });
  assert(!get(kept, "modules") && slot(kept, "modules").slots[2].order === 1);
  await act("slot", { ...mod, page: 2, mode: "cancel" });
  console.log("PASS assembler module capacity per slot, old stack command, stale request and cancellation");
  const opened = await act("device", { mode: "wire" });
  assert(opened.network.logistic && opened.network.test);
  assert.equal(opened.network.flags.read_fuel, undefined);
  assert.equal(opened.network.flags.connect_to_logistic_network, undefined);
  const channel = (mode, id, on) => act("flag", { mode, id, on });
  const channels = (await channel("input_networks", "red", false)).network;
  assert.deepEqual(channels.input, { green: true, red: false });
  assert.deepEqual(channels.output, { green: true, red: true });
  const split = (await channel("output_networks", "green", false)).network;
  assert.deepEqual(split.output, { red: true, green: false });
  assert.deepEqual(split.input, channels.input);
  await act("flag", { id: "circuit_enable_disable", on: true });
  await act("signal", { mode: "left", code: "item", id: "iron-plate", value: 42, on: true });
  const connected = await act("flag", { id: "connect_to_logistic_network", on: true });
  assert(connected.network.logistic.enabled);
  await act("signal", { slot: 1, mode: "left", code: "item", id: "copper-plate", value: 121, on: true });
  const compare = await act("condition", { slot: 1, mode: "≥", value: 121, code: "constant" });
  assert.equal(compare.network.logistic.test.left.id, "copper-plate");
  assert.equal(compare.network.logistic.test.op, "≥");
  assert.equal(compare.network.logistic.test.value, 121);
  assert.equal(compare.network.test.left.id, "iron-plate");
  assert.equal(compare.network.test.value, 42);
  assert.equal(compare.network.test.op, "<");
  assert.equal(
    (await request("signal", { token, slot: 1, mode: "left", code: "fluid", id: "water" })).error,
    "invalid"
  );
  const right = await act("signal", { slot: 1, mode: "right", code: "item", id: "steel-plate" });
  assert.equal(right.network.logistic.test.right.id, "steel-plate");
  assert(!right.network.test.right);
  const disconnected = await act("flag", { id: "connect_to_logistic_network", on: false });
  assert(!disconnected.network.logistic.enabled && disconnected.network.flags.circuit_enable_disable);
  assert.equal((await request("condition", { token, slot: 1, mode: ">", value: 5 })).error, "changed");
  await act("flag", { id: "circuit_enable_disable", on: false });
  console.log("PASS independent red/green input and output, logistic conditions and wired comparisons");
  for (const [index, name] of ["beacon", "lab", "electric-furnace", "electric-mining-drill"].entries()) {
    const entity = await inspectWorld(-8.5 - index * 5, 14.5);
    assert.equal(entity.id, name);
    token = entity.token;
    const at = { slot: slot(entity, "modules").id, id: "speed-module", page: index === 0 ? 2 : 1 };
    if (!index) {
      const full = await request("slot", { token, ...at, page: 1, mode: "one" });
      assert.equal(full.error, "changed");
      assert.equal(get(full, "modules").count, 1);
    }
    assert.equal(
      (await request("slot", { token, ...at, mode: "amount", value: 2 })).error,
      "moduleLimit",
      name
    );
    const allowed = await act("slot", { ...at, mode: "one" });
    assert.equal(slot(allowed, "modules").slots[at.page].order, 1);
    await act("slot", { ...at, mode: "cancel" });
  }
  const barred = await inspectWorld(-4.5, 14.5);
  token = barred.token;
  const bin = { slot: slot(barred, "storage").id, page: 1, id: "speed-module", mode: "amount", value: 2 };
  assert.equal((await request("slot", { token, ...bin, page: 2 })).error, "lockedSlot");
  assert.equal(get(await act("slot", bin), "storage").order, 2);
  await act("slot", { ...bin, mode: "cancel" });
  console.log("PASS beacon, lab, furnace, drill, occupied modules, locked storage and stacking in a chest");
  const hub = await inspectWorld(18, 15);
  assert(hub?.device?.port?.ports >= 1 && hub.device.port.logistic > 0, JSON.stringify(hub)?.slice(0, 480));
  assert(
    hub.inventories.some((v) => v.role === "robots") && hub.inventories.some((v) => v.role === "repair")
  );
  const signals = await request("device", { token: hub.token, mode: "wire" });
  assert(signals.network.settings.some((s) => s.key === "read_items_mode"));
  const readBots = await request("flag", { token: hub.token, id: "read_robot_stats", on: true });
  assert.equal(readBots.network.flags.read_robot_stats, true);
  const chestPanel = await inspectWorld(21.5, 11.5);
  assert.equal(chestPanel.logistics?.rows?.[0].min, 18);
  const policy = {
    token: chestPanel.token,
    mode: "set",
    id: "steel-plate",
    value: 22,
    code: "30",
    slot: 1,
    page: 1,
    gesture: chestPanel.logistics.rev,
  };
  const edited = await request("logistics", policy);
  assert(
    !edited.error && edited.logistics.rows[0].max === 30 && edited.logistics.rows[0].min === 22,
    JSON.stringify(edited.logistics)
  );
  assert.equal((await request("logistics", policy)).error, "changed");
  const restored = await request("logistics", {
    ...policy,
    value: 18,
    code: "",
    gesture: edited.logistics.rev,
  });
  assert.equal(restored.logistics.rows[0].min, 18);
  console.log("PASS roboport coverage, inventory, signal flags, request range and stale rejection");
  const chest = await open(-0.5, -5.5);
  assert.equal((await request("read", { token })).error, "changed");
  token = chest.token;
  const store = chest.inventories.find((i) => i.role === "storage");
  const removed = await act("slot", { mode: "remove", slot: store.id, page: 1, id: "copper-plate" });
  assert.equal(get(removed, "storage")?.count, 25);
  assert.equal(get(removed, "storage")?.remove, 25);
  console.log("PASS live inventory, removal plan and expired selection");
  const missed = await request("inspect", point(2, 5));
  assert(missed.miss, "Empty terrain");
  await check("pick", { id: "steel-chest" });
  const placed = await check("operate", { action: "build", id: "steel-chest", ...point(2.5, 3.5) });
  assert.equal(placed.problem, undefined);
  const built = await map(3);
  assert(
    built.some((c) => Object.values(c.objects || {}).some((v) => v[4] & 1)),
    "ghost in data map"
  );
  console.log("PASS data-driven ghost building", placed.undo);
  const op = async (action, extra = {}) => {
    const result = await check("operate", { action, ...extra });
    assert(!result.problem, action + ": " + result.problem);
    return result;
  };
  await op("undo");
  await op("redo");
  for (const [key, cursor] of [
    ["redWire", "red-wire"],
    ["greenWire", "green-wire"],
    ["remove", "deconstruction-planner"],
    ["cut", "cut-paste-tool"],
    ["copy", "copy-paste-tool"],
  ]) {
    const result = await op(key);
    assert.equal(result.item, cursor);
  }
  console.log("PASS tool selection without keyboard input");
}
