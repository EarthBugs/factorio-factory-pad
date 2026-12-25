import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
export async function checkDraft(check, fixture) {
  const s = await check("ping");
  const world = { surface: s.surface, world: true };
  const ask = async (action, extra = {}) => {
    const msg = await check("pocket", { ...world, action, ...extra });
    assert(
      msg.panel && !msg.panel.error,
      action +
        " " +
        JSON.stringify(extra).slice(0, 150) +
        " " +
        JSON.stringify(msg.panel || msg.problem || null).slice(0, 240)
    );
    return msg.panel;
  };
  const ports = await check("atlas", { ...world, mode:"chart", code:"ports", gesture:123, page:0, ax:0, ay:0, x:2, y:2 });
  assert(ports.atlas.ports.some(([x,y,r]) => x===18 && y===15 && r===25), JSON.stringify(ports.atlas.ports));
  assert((await ask("surfaces", {mode:"save-game"})).requested);
  console.log("PASS offscreen logistics link range and named save request");
  const op = async (action, extra = {}) => {
    const r = await check("operate", { action, ...extra });
    assert(!r.problem, r.problem);
    return r;
  };
  const objects = async () => {
    const { atlas } = await check("atlas", {
      ...world,
      mode: "full",
      gesture: 961,
      page: 0,
      ax: -23,
      ay: -23,
      x: 29,
      y: 29,
    });
    assert(atlas && atlas.chunks, JSON.stringify(atlas));
    return Object.values(atlas.chunks)
      .flatMap((c) => {
        if (c.packed) Object.assign(c, JSON.parse(inflateSync(Buffer.from(c.packed, "base64"))));
        return Object.values(c.objects || {})
          .filter((o) => o[4] & 1)
          .map(([n, x, y]) => [c.types[n - 1][0], c.x * 32 + x / 64, c.y * 32 + y / 64].join(":"));
      })
      .sort();
  };
  const pos = { x: 17.5, y: 11.5, page: 0 };
  const first = await ask("quick", { mode: "read" });
  const quick = async (m, cmd, id) => ask("quick", { page: m.page, token: m.token, slot: 3, mode: cmd, id });
  const page = await ask("quick", { mode: "page", page: 4 });
  assert.equal(page.page, 4);
  assert(Number.isInteger(page.width) && page.width >= 3);
  const filled = await quick(page, "set", "transport-belt");
  assert.equal(filled.slots["3"].id, "transport-belt");
  assert.equal(
    (await check("pocket", { ...world, action: "quick", mode: "empty", slot: 3, token: page.token, page: 4 }))
      .panel.error,
    "changed"
  );
  const used = await quick(filled, "use");
  assert.equal((await check("ping")).item, "transport-belt");
  const empty = await quick(used, "empty");
  assert(!empty.slots["3"]);
  fixture(11);
  const linked = await ask("quick", { mode: "read" });
  assert.equal(linked.slots["3"]?.name, "Pocket test plan", JSON.stringify(linked));
  assert(linked.slots["3"].plan && linked.slots["3"].locked);
  const denied = await check("pocket", {
    ...world,
    action: "quick",
    mode: "empty",
    slot: 3,
    token: linked.token,
    page: 4,
  });
  assert.equal(denied.panel.error, "special");
  await quick(linked, "use");
  assert.equal((await ask("preview")).total, 3);
  await check("clear");
  const kept = await ask("quick", { mode: "read" });
  assert.equal(kept.slots["3"].name, "Pocket test plan", JSON.stringify(kept));
  await quick(kept, "use");
  assert.equal((await ask("preview")).total, 3);
  await check("clear");
  assert((await ask("quick", { mode: "items", page: 0 })).items.length > 10);
  await ask("quick", { mode: "page", page: first.page });
  console.log(
    "PASS game quickbar width, page, set, stale edit protection, use, clear and linked blueprint preview"
  );
  const c = await ask("network", { ...pos, mode: "signal", gesture: 88 });
  const l = await ask("network", { ...pos, mode: "logistics", gesture: 89 });
  const r = Object.values(l.rows || {});
  assert(
    r.some((v) => v.id === "iron-plate" && v.count === 122 && v.supply.passive === 122),
    JSON.stringify(l)
  );
  assert(
    r.some((v) => v.id === "copper-plate" && v.supply.storage === 43),
    JSON.stringify(l)
  );
  assert(
    r.some((v) => v.id === "steel-plate" && v.missing === 18),
    JSON.stringify(l)
  );
  for (const color of ["red", "green"])
    assert(
      Object.values(c.rows || {}).some((v) => v.color === color && v.id === "iron-plate" && v.count === 122),
      JSON.stringify(c)
    );
  console.log("PASS live signal networks, storage, providers and outstanding requests");
  await check("clear");
  await op("copy");
  const rect = { mode: "copy", ax: -3, ay: -6, x: 2, y: -5 };
  const box = await ask("region", rect);
  assert.equal(box.total, 5);
  assert.equal(box.rows[0].count, 5);
  assert.equal((await check("ping")).item, "copy-paste-tool");
  await ask("confirm", { mode: "copy", token: box.token });
  const bp = await ask("preview");
  assert.equal(bp.total, 5);
  assert.equal((await objects()).length, 1);
  const land = { token: bp.token, mode: "blueprint", x: 4.5, y: 7.5 };
  await ask("confirm", land);
  assert.equal((await objects()).length, 6);
  assert((await check("pocket", { ...world, ...land, action: "confirm" })).panel.error, "stale token");
  const paint = await ask("sweep", {
    mode: "right",
    code: "remove",
    gesture: 10,
    page: 0,
    id: "2,7;3,7;4,7",
    on: true,
  });
  assert.equal(paint.total, 3);
  assert.equal((await objects()).length, 6);
  await ask("confirm", { mode: "right", code: "remove", token: paint.token });
  assert.equal((await objects()).length, 3);
  await op("remove");
  const remove = await ask("region", { mode: "remove", ax: 1, ay: 2, x: 9, y: 9 });
  assert.equal(remove.total, 3);
  assert.equal((await objects()).length, 3);
  await ask("confirm", { mode: "remove", token: remove.token });
  assert.equal((await objects()).length, 0);
  console.log("PASS review, counts, right drag, exact removal targets and one-use confirmation");
  const deny = async (action, fields) => {
    const answer = await check("pocket", { ...world, action, ...fields });
    assert(answer.panel?.error, "expected refusal " + action + JSON.stringify(answer.panel));
  };
  const stroke = { mode: "right", gesture: 11, page: 0, on: true, id: "-3,-6;-1,-6;1,-6;" };
  await deny("sweep", stroke);
  const neutral = await ask("sweep", { ...stroke, code: "select" });
  assert.equal(neutral.total, 3);
  await deny("confirm", { mode: "right", code: "remove", token: neutral.token });
  await ask("sweep", { ...stroke, gesture: 12, id: "-3,-6;", on: false, code: "copy" });
  const sparse = await ask("sweep", { ...stroke, gesture: 12, page: 1, code: "copy", id: "-1,-6;1,-6;" });
  assert.equal(sparse.total, 3);
  const plans = (mode, token, extra = {}) => ask("plans", { mode, token, ...extra });
  const find = (d, name) => {
    const row = Object.values(d.rows || {}).find((x) => x.label === name);
    assert(row, name + " not found " + JSON.stringify(d));
    return row;
  };
  let root = await plans("root");
  await ask("store", { token: sparse.token, mode: "right", gesture: root.token, id: "散点" });
  await deny("store", { token: sparse.token, mode: "right", gesture: root.token, id: "duplicate" });
  root = await plans("root");
  assert.equal(find(root, "散点").count, 3);
  const use = async (folder, label, count) => {
    const row = find(folder, label);
    assert(row.usable, label);
    assert((await plans("use", folder.token, { slot: row.slot })).used);
    const preview = await ask("preview");
    assert.equal(preview.total, count);
    await check("clear");
    return preview;
  };
  const shape = await use(root, "散点", 3);
  assert.deepEqual(
    Object.values(shape.parts)
      .map((p) => p[1])
      .sort((a, b) => a - b),
    [-2, 0, 2]
  );
  await op("copy");
  const adjusted = await ask("sweep", { ...rect, gesture: 13, page: 0, on: true, id: "-2,-6;0,-6;" });
  assert.equal(adjusted.total, 3);
  root = await plans("root");
  const book = async (folder, name) => plans("open", folder.token, { slot: find(folder, name).slot });
  const add = async (folder, name) => book(await plans("newBook", folder.token, { id: name }), name);
  const outer = await add(root, "工厂");
  const inner = await add(outer, "产线");
  assert.equal(inner.depth, 2);
  await deny("store", { token: adjusted.token, mode: "copy", gesture: outer.token, id: "wrong" });
  assert(
    (await ask("store", { token: adjusted.token, mode: "copy", gesture: inner.token, id: "钢箱" })).stored
  );
  assert.equal((await check("ping")).item, "empty");
  const nested = async () => book(await book(await plans("root"), "工厂"), "产线");
  const reread = await nested();
  assert.equal(find(reread, "钢箱").count, 3);
  const parent = await plans("up", reread.token);
  assert.equal(parent.folder, "工厂");
  await deny("plans", { mode: "up", token: reread.token });
  await use(parent, "产线", 3);
  await use(await nested(), "钢箱", 3);
  await use(await plans("root"), "工厂", 3);
  assert.equal(find(await nested(), "钢箱").count, 3);
  console.log("PASS sparse clipboard, backpack, nested books, active pages, re-use and stale destinations");
  await op("upgrade");
  const area = { mode: "upgrade", ax: 7, ay: -7, x: 10, y: -4 };
  const change = await ask("region", area);
  assert.equal(change.total, 1, JSON.stringify(change));
  assert.equal(change.rows[0].to, "assembling-machine-3");
  assert.equal((await ask("confirm", { mode: "upgrade", token: change.token })).applied, 1);
  await op("upgrade");
  assert.equal((await ask("region", area)).total, 0);
  await op("undo");
  assert.equal((await ask("region", area)).total, 1);
  await check("clear");
  await check("pick", { id: "transport-belt" });
  for (const x of [2.5, 3.5, 4.5]) await op("build", { ...world, id: "transport-belt", x, y: 3.5 });
  await check("clear");
  const group = { mode: "right", gesture: 14, page: 0, on: true, id: "2,3;4,3;" };
  const summary = await ask("sweep", { ...group, code: "select" });
  assert.equal(summary.rows[0].upgrades, 2);
  assert.equal(summary.rows[0].to, "fast-transport-belt");
  const promotion = await ask("sweep", { ...group, code: "upgrade" });
  assert.equal((await ask("confirm", { mode: "right", code: "upgrade", token: promotion.token })).applied, 2);
  const upgraded = await objects();
  assert.deepEqual(upgraded, [
    "fast-transport-belt:2.5:3.5",
    "fast-transport-belt:4.5:3.5",
    "transport-belt:3.5:3.5",
  ]);
  await op("undo");
  assert((await objects()).every((o) => o.startsWith("transport-belt:")));
  await op("redo");
  assert.deepEqual(await objects(), upgraded);
  const cut = await ask("sweep", { ...group, code: "cut" });
  await ask("confirm", { mode: "right", code: "cut", token: cut.token });
  assert.equal((await ask("preview")).total, 2);
  assert.deepEqual(await objects(), ["transport-belt:3.5:3.5"]);
  await check("clear");
  await op("remove");
  const last = await ask("region", { mode: "remove", ax: 2, ay: 3, x: 5, y: 4 });
  await ask("confirm", { mode: "remove", token: last.token });
  console.log("PASS real upgrade order, two separated ghost upgrades, undo/redo and masked cut");
  fixture(12);
  await check("ping");
  root = await plans("root");
  assert.equal(root.last, false);
  const tail = await plans("list", root.token, { page: 1 });
  const all = [...root.rows, ...tail.rows];
  assert.equal(all.length, root.total);
  const blanks = all.filter((r) => r.label?.startsWith("Blank "));
  assert.equal(blanks.length, 26);
  assert(blanks.every((r) => !r.usable));
  await deny("plans", { mode: "use", token: root.token, slot: blanks[0].slot });
  console.log("PASS backpack pagination and blank plan guard");
  for (let i = 1; i <= 10; i++) {
    for (let dir = 0; dir < 4; dir++) {
      await check("clear");
      fixture(i);
      const seen = await check("ping");
      assert.equal(seen.item, "blueprint", "test blueprint " + i);
      for (let d = 0; d < dir; d++) await op("rotate");
      const shape = await ask("preview");
      const [sx, sy, px, py] = shape.snap;
      const x = Math.floor((9.24 - px) / sx + 0.5) * sx + px;
      const y = Math.floor((6.27 - py) / sy + 0.5) * sy + py;
      const expected = Object.values(shape.parts)
        .map(([n, u, v]) => [shape.types[n - 1][0], x + u, y + v].join(":"))
        .sort();
      assert.equal((await objects()).length, 0);
      await ask("confirm", { token: shape.token, mode: "blueprint", x, y });
      const real = await objects();
      assert.deepEqual(
        real,
        expected,
        "Blueprint " + i + " rotated " + dir + " at " + x + "," + y + " grid " + shape.snap.join(",")
      );
    }
  }
  console.log("PASS actual ghost centers match previews across 40 blueprint rotations");
  await check("clear");
  fixture(1);
  await check("ping");
  const two = await ask("preview");
  const covered = { token: two.token, mode: "blueprint", x: 8, y: -5.5 };
  assert((await ask("confirm", { ...covered, x: 7000 })).blocked.unexplored);
  const conflict = await ask("confirm", covered);
  assert.equal(conflict.blocked.object, "assembling-machine-2");
  const none = await ask("confirm", { ...covered, on: true, gesture: conflict.retry });
  assert(none.blocked && !none.retry && none.attempted, JSON.stringify(none));
  assert.equal((await check("ping")).item, "blueprint");
  assert.equal((await objects()).length, 0);
  const same = await ask("confirm", { ...covered, x: -1 });
  assert.equal(same.matched, 2);
  assert.equal(same.placed, 0);
  fixture(13);
  await check("ping");
  const shore = await ask("preview");
  const water = await ask("confirm", { mode: "blueprint", token: shore.token, x: 13, y: 6.5 });
  assert.equal(water.blocked?.terrain, "water", JSON.stringify(water));
  await check("clear");
  fixture(14);
  await check("ping");
  fixture("OBSTACLES");
  const pre = await check("ping");
  const test = await ask("preview");
  const target = { token: test.token, mode: "blueprint", x: 2.5, y: 10.5 };
  assert((await ask("confirm", { ...target, on: true, gesture: 123 })).blocked.stale);
  const failed = await ask("confirm", target);
  assert(failed.retry && failed.blocked.tree && failed.blocked.rock && failed.blocked.cliff);
  assert.equal(failed.blocked.object, "iron-chest");
  assert.deepEqual(failed.blocked.marks, [1, 2, 3, 4]);
  const translated = await ask("more", { mode: "blueprint", token: test.token, gesture: failed.retry });
  assert(translated.entity);
  assert.equal((await check("ping")).undo, pre.undo);
  assert.equal((await objects()).length, 0);
  assert((await ask("confirm", { ...target, x: 3.5, on: true, gesture: failed.retry })).blocked.stale);
  const fresh = await ask("confirm", target);
  assert.notEqual(fresh.retry, failed.retry);
  const shift = await ask("confirm", { ...target, on: true, gesture: fresh.retry });
  assert(shift.done && shift.placed === 4 && shift.skipped === 1, JSON.stringify([shift, await objects()]));
  assert.equal((await objects()).length, 4);
  assert(!(await objects()).includes("steel-chest:2.5:10.5"));
  await deny("confirm", { ...target, on: true, gesture: fresh.retry });
  await op("undo");
  assert.equal((await objects()).length, 0);
  console.log("PASS normal refusal, no forced bypass, building preserved, clearance and grouped undo");
}
