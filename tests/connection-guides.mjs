// Run only against the private --test-scenario with a fresh handshake.
import { setup, login, assert, delay, waitGame, shot, fixture } from "./support.mjs";
import { resetScenario } from "./scenario.mjs";
import { touchDriver } from "./touch.mjs";
const trigger = await resetScenario({ headless: true });
await trigger("PORTS");
await waitGame((s) => s.portLinks, "live fluid, item and pole fixtures");
const host = await setup();
const page = await host.open(true, 390, 844);
const { enter, view, point, world, tool, tap, drag, pinch } = await touchDriver(page);
const errors = [],
  plans = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("websocket", (s) =>
  s.on("framereceived", ({ payload }) => {
    if (typeof payload !== "string") return;
    const m = JSON.parse(payload);
    if (m.data?.error) errors.push(m.data.error);
    if (m.data?.mode === "blueprint" && m.data.parts?.length) plans.push(m.data);
  })
);
async function center(x, y) {
  for (let i = 0; i < 9; i++) {
    const v = await view(),
      dx = (v.x - x) * v.px,
      dy = (v.y - y) * v.px;
    if (Math.hypot(dx, dy) < 6) return;
    await drag(
      { x: v.cx, y: v.cy },
      { x: v.cx + Math.max(-122, Math.min(122, dx)), y: v.cy + Math.max(-156, Math.min(156, dy)) }
    );
  }
  throw Error("Could not center " + JSON.stringify(await view()));
}
async function pick(id) {
  await tool("build");
  await page.fill("#search", id);
  await tap('[data-item="' + id + '"]', 360);
  await page.waitForSelector("#placeHint button:enabled");
}
const bounds = async () => (await page.locator("#ink").getAttribute("data-bounds")).split(",").map(Number);
// Capture actual pixels in a small region at the projected world position.
// Testing only the server response would miss offsets and overdraw.
const count = async (layer, x, y, color, radius = 0.36) => {
  const pos = await point(x, y),
    v = await view();
  return page.locator(layer).evaluate(
    (c, { pos, v, color, radius }) => {
      const box = c.getBoundingClientRect(),
        scale = c.width / box.width;
      const size = Math.max(4, Math.round(radius * v.px * scale));
      const a = c
        .getContext("2d")
        .getImageData(
          Math.round((pos.x - box.x) * scale) - size,
          Math.round((pos.y - box.y) * scale) - size,
          2 * size,
          2 * size
        ).data;
      let n = 0;
      for (let i = 0; i < a.length; i += 4)
        if (
          Math.abs(a[i] - color[0]) + Math.abs(a[i + 1] - color[1]) + Math.abs(a[i + 2] - color[2]) < 16 &&
          a[i + 3] > 225
        )
          n++;
      return n;
    },
    { pos, v, color, radius }
  );
};
const cyan = [32, 218, 250],
  gold = [255, 232, 33],
  copper = [255, 170, 78];
async function mark(layer, x, y, color, on = true) {
  let n = 0;
  for (let i = 0; i < 12; i++) {
    n = await count(layer, x, y, color);
    if (on ? n >= 2 : n === 0) return;
    await delay(145);
  }
  throw Error(JSON.stringify({ layer, x, y, color, on, n, view: await view() }));
}
try {
  await login(page, host.code);
  await enter();
  await tool("menu");
  await tap('[data-do="saveGame"]');
  await page.waitForSelector('#toast:has-text("_autosave-FactoryPad")');
  await tap('#settings [data-do="close"]');
  const links = await page.evaluate(async () => {
    const {portLinks} = await import("/guides.js");
    const row = portLinks([[0,0,25],[8,0,25]], {x:2,y:15}, [[18,15,25]]);
    if (JSON.stringify(row) !== "[[2,15,18,15]]") throw Error("overlapping dashes");
    return portLinks([[0,0,25],[50,50,25]], {x:-50,y:-50},
      [[0,0,25],[27,0,2],[28,0,2],[-101,-50,25]]);
  });
  assert.deepEqual(links, [[-50,-50,0,0],[0,0,27,0]]);
  console.log("PASS save confirmation, internal blueprint link, charging range, overlaps and gaps");
  const checks = await page.evaluate(async () => {
    const { wirePlan } = await import("/guides.js");
    const pole = (wire, used = 0, auto = 5) => [
      "medium-electric-pole",
      "electric-pole",
      1,
      1,
      { wire, used, auto },
    ];
    const make = (near, nodes = [[1, pole(9), 0, 0]], links = []) => {
      const s = wirePlan(nodes, { x: 0, y: 0 }, near, links);
      return [s.saved, s.external, s.loose.length, s.matched, s.invalid];
    };
    return [
      make([[pole(7.5), 7.5, 0]]),
      make([[pole(7.5), 8, 0]]),
      make([[pole(12), 11, 0]], [[1, pole(12), 0, 0]]),
      make([[pole(9, 5), 6, 0]]),
      make([[pole(9), 0, 0]]),
      make(
        [
          [pole(9), 3, 0],
          [pole(9), 5, 0],
        ],
        undefined,
        [[3, 0, 5, 0]]
      ),
      make(
        [],
        [
          [1, pole(9), 0, 0],
          [2, pole(9), 7, 0],
        ]
      ),
      make(
        [],
        [
          [1, pole(9), 0, 0, [4]],
          [4, pole(7.5), 8, 0],
        ]
      ),
      make(
        [[pole(9), 0, 0]],
        [
          [2, pole(9), 0, 0, [4]],
          [4, pole(9), 8, 0],
        ]
      ),
      make(
        [
          [pole(9), 3, 0],
          [pole(9), 0, 4],
        ],
        [[1, pole(9, 0, 1), 0, 0]]
      ),
    ];
  });
  assert.deepEqual(checks, [
    [0, 1, 0, 0, 0],
    [0, 0, 1, 0, 0],
    [0, 1, 0, 0, 0],
    [0, 0, 1, 0, 0],
    [0, 0, 0, 1, 0],
    [0, 1, 0, 0, 0],
    [0, 0, 2, 0, 0],
    [0, 0, 2, 0, 1],
    [1, 0, 0, 1, 0],
    [0, 1, 0, 0, 0],
  ]);
  console.log("PASS reach on both poles, connection caps, redundant edges, overlaps and unwired plans");
  await center(0, 6);
  await mark("#screen", 2.02, 3.5, cyan, false);
  await tap("#altMode", 450);
  await mark("#screen", 2.02, 3.5, cyan);
  await mark("#screen", 6.98, 3.5, cyan);
  await mark("#screen", -2.65, 3.5, gold);
  await mark("#screen", 2.5, -2.98, cyan);
  await shot(page, "ports-live");
  console.log("PASS projected ALT markers on real turbine, mining drill and chemical plant");
  await center(12,15);
  await pick("roboport");
  await world(8,15);
  await mark("#screen", 13, 15, [255,237,56]);
  await shot(page,"roboport-link");
  await tool("clear");
  await center(6,15);
  await trigger("HUBS");
  await page.waitForSelector('#draftBar[data-mode="blueprint"] #draftApply:enabled');
  const [hubX, hubY] = await bounds();
  await mark("#ink",hubX+6,hubY+2,[255,237,56]);
  await mark("#ink",(hubX+10+18)/2,(hubY+2+15)/2,[255,237,56]);
  await shot(page,"roboport-blueprint");
  await tap("#draftTurn",450);
  const [turnX, turnY] = await bounds();
  await mark("#ink",turnX+2,turnY+6,[255,237,56]);
  await tap("#draftCancel",350);
  console.log("PASS single, internal, external and rotated yellow logistics guides");
  await center(0,6);
  await pick("medium-electric-pole");
  await world(-0.5, 10.5);
  assert.match(await page.innerText("#placeHint"), /可接 1 根/);
  await shot(page, "pole-reach");
  await world(0.5, 10.5);
  assert.match(await page.innerText("#placeHint"), /超出接线距离/);
  await shot(page, "pole-too-far");
  await tool("clear");
  await pick("steam-turbine");
  await world(2.5, 10.5);
  await mark("#screen", 2.5, 8.02, cyan);
  await page.keyboard.press("Alt");
  await mark("#screen", 2.5, 8.02, cyan, false);
  await page.keyboard.press("Alt");
  await mark("#screen", 2.5, 8.02, cyan);
  await tool("clear");
  await center(0, 11);
  await trigger("MIRRORED");
  await page.waitForSelector('#draftBar[data-mode="blueprint"] #draftApply:enabled');
  const [left, top] = await bounds();
  await mark("#ink", left + 4.5, top + 0.02, cyan);
  await mark("#ink", left + 6.5, top + 0.02, cyan, false);
  await mark("#ink", left + 1.5, top + 0.02, cyan);
  await mark("#ink", left + 9.5, top + 0.02, cyan, false);
  await tap("#draftCancel", 350);
  console.log("PASS mirrored pumpjack and recipe-dependent ports");
  await trigger("WIRED");
  await page.waitForSelector('#draftBar[data-mode="blueprint"] #draftApply:enabled');
  await delay(520);
  assert.deepEqual(await bounds(), [-5, 8, 5, 14]);
  assert.match(await page.innerText("#wireHint"), /图内铜线 1 · 可接外线 1/);
  assert.equal(plans.at(-1).parts.filter((r) => r[4]?.copper).length, 1);
  await mark("#ink", 0, 12.555, copper);
  await mark("#ink", 2.5, 8.02, cyan);
  await mark("#ink", -2.5, 8.65, gold);
  await mark("#ink", -1.02, 10.5, cyan, false);
  await shot(page, "wire-plan");
  await page.keyboard.press("Alt");
  await mark("#ink", 2.5, 8.02, cyan, false);
  await mark("#ink", 0, 12.555, copper);
  await tap("#altMode");
  await tap("#draftTurn", 450);
  await mark("#ink", 2.98, 13.5, cyan);
  await mark("#ink", 2.35, 8.5, gold);
  await mark("#ink", -2.5, 10.055, copper);
  await shot(page, "wire-plan-turned");
  for (let i = 0; i < 3; i++) await tap("#draftTurn", 350);
  await drag(await point(0, 11), await point(0, 18), { hold: 470, after: 430 });
  assert.match(await page.innerText("#wireHint"), /图内铜线 1 · 未找到外接电杆/);
  const [, y] = await bounds();
  await mark("#ink", -1.02, y + 2.5, cyan);
  await drag(await point(0, y + 3), await point(0, 11), { hold: 470, after: 430 });
  assert.deepEqual(await bounds(), [-5, 8, 5, 14]);
  assert.equal((await fixture()).count, 0);
  await tap("#draftApply", 490);
  const state = await waitGame((s) => s.count === 4, "confirmed four ghosts");
  assert.equal(state.portLinks.length, 3, JSON.stringify(state.portLinks));
  assert(!state.holding && !state.stack);
  await page.waitForSelector("#wireHint", { state: "hidden" });
  await mark("#screen", 2.5, 8.02, cyan);
  await mark("#screen", -2.5, 8.65, gold);
  await mark("#screen", -1.02, 10.5, cyan, false);
  await shot(page, "wire-ghosts");
  await tool("copy");
  await drag(await point(-5.5, 7.5), await point(5.5, 14.5), { hold: 470 });
  await page.waitForSelector('#draftBar[data-mode="copy"] #draftApply:enabled');
  await tap("#draftApply", 380);
  for (const action of ["copy", "paste"]) {
    if (action === "paste") await tool("paste");
    await page.waitForSelector('#draftBar[data-mode="blueprint"] #draftApply:enabled');
    await page.waitForFunction(() => document.querySelector("#wireHint").innerText.includes("图内铜线 1"));
    assert.equal(plans.at(-1).parts.filter((r) => r[4]?.copper).length, 1);
    const [x0, y0, x1, y1] = await bounds();
    assert.equal(x1 - x0, 10);
    assert.equal(y1 - y0, 6);
    await mark("#ink", x0 + 7.5, y0 + 0.02, cyan);
    await mark("#ink", x0 + 2.5, y0 + 0.65, gold);
    await tap("#draftCancel", 330);
    await page.waitForSelector("#wireHint", { state: "hidden" });
    assert.equal((await fixture()).count, 4);
  }
  console.log("PASS copy from placed ghosts and paste from clipboard, no placement until confirmed");
  await pick("medium-electric-pole");
  await world(4.5, 20.5, 430);
  assert.match(await page.innerText("#placeHint"), /可接 1 根/);
  await pinch(0.45);
  await delay(550);
  assert.match(await page.innerText("#placeHint"), /可接 1 根/);
  assert.deepEqual(errors, []);
  console.log(
    "PASS single cursor and ALT toggle, exact mixed reach, saved copper, drag/rotate, ghost wire counts, near and chart"
  );
} catch (e) {
  console.error(
    "Connection test",
    errors,
    JSON.stringify(plans.at(-1)?.parts),
    await bounds().catch(() => null),
    await page.innerText("#placeHint"),
    await page.innerText("#wireHint")
  );
  await shot(page, "port-failure");
  throw e;
} finally {
  await host.stop();
}
