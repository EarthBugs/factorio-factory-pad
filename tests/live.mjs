// Requires a visible, unpaused pad-test scenario. The test checks the game's
// fixture output after actions. Never point it at an ordinary save.
import { setup, login, assert, delay, fixture, shot, waitGame } from "./support.mjs";
import { resetScenario } from "./scenario.mjs";
await resetScenario();
const app = await setup();
const page = await app.open(true, 844, 430);
let previousCondition = "";
page.on("websocket", (ws) =>
  ws.on("framereceived", ({ payload }) => {
    if (typeof payload !== "string") return;
    const m = JSON.parse(payload);
    if (m.type === "state" && m.condition !== previousCondition) {
      previousCondition = m.condition;
      console.log("Host", m.condition);
    }
    if (m.type === "notice") console.log("Host", m.text);
  })
);
await page.evaluate(() => {
  window.liveTrace = [];
  for (const name of ["pointerdown", "pointerup", "click"]) {
    window.addEventListener(
      name,
      (e) => {
        const b = e.target.closest("button");
        window.liveTrace.push([name, b?.dataset.do || b?.dataset.item || e.target.id || e.target.tagName]);
        if (window.liveTrace.length > 24) window.liveTrace.shift();
      },
      true
    );
  }
});
const cdp = await page.context().newCDPSession(page);
const tap = async (name) => {
  await page.tap('#tools [data-do="' + name + '"]');
  await delay(240);
};
const xy = async (x, y) => {
  const r = await page.locator("#screen").boundingBox();
  return { x: r.x + r.width * x, y: r.y + r.height * y };
};
const world = async (x, y) => {
  const s = await fixture();
  const unit = 32 * (s.density || 1.25) * s.zoom;
  return xy(0.5 + ((x - s.camera.x) * unit) / s.width, 0.5 + ((y - s.camera.y) * unit) / s.height);
};
const finger = async (type, ...points) => {
  await cdp.send("Input.dispatchTouchEvent", {
    type,
    touchPoints: points.map((p, i) => ({ id: i + 1, x: p.x, y: p.y, force: 1 })),
  });
};
async function clickAt(x, y) {
  const p = await world(x, y);
  await page.touchscreen.tap(p.x, p.y);
}
async function drag(a, b, hold = true, steps = 8) {
  await finger("touchStart", a);
  await delay(hold ? 475 : 32);
  for (let i = 1; i <= steps; i++) {
    await finger("touchMove", { x: a.x + ((b.x - a.x) * i) / steps, y: a.y + ((b.y - a.y) * i) / steps });
    await delay(22);
  }
  await finger("touchEnd");
}
async function panAndBack() {
  const a = await xy(0.46, 0.5),
    b = await xy(0.55, 0.53);
  const start = await fixture();
  await drag(a, b, false);
  const moved = await waitGame((s) => s.camera.x < start.camera.x - 1, "pan without click");
  assert.equal(moved.count, start.count);
  assert.equal(moved.marked, start.marked);
  await delay(220);
  await drag(b, a, false);
  const end = await waitGame((s) => Math.abs(s.camera.x - start.camera.x) < 0.12, "pan back");
  assert.deepEqual(end.physical, start.physical);
  assert.equal(end.count, start.count);
  assert.equal(end.marked, start.marked);
}
async function pinch(ratio) {
  const a = await xy(0.5, 0.5);
  const old = await fixture();
  const half = Math.min(74, 158 / ratio);
  const ends = (n) => [
    { x: a.x - half * n, y: a.y },
    { x: a.x + half * n, y: a.y },
  ];
  await finger("touchStart", ...ends(1));
  for (let i = 1; i <= 6; i++) {
    await finger("touchMove", ...ends(1 + ((ratio - 1) * i) / 6));
    await delay(27);
  }
  await finger("touchEnd");
  const after = await waitGame(
    (s) => Math.abs(s.zoom / old.zoom - ratio) < 0.04,
    "pinch ratio " + ratio.toFixed(2)
  );
  assert.equal(after.count, old.count);
  await delay(240);
}
async function pick(id, term) {
  await tap("build");
  await page.fill("#search", term);
  await page.tap('[data-item="' + id + '"]');
  await page.waitForSelector("#catalog", { state: "hidden" });
  await delay(320);
}
async function box(x1, y1, x2, y2) {
  await drag(await world(x1, y1), await world(x2, y2));
}
async function count(n, label) {
  return waitGame((s) => s.count === n, label);
}
async function tool(text) {
  await page.waitForFunction((s) => document.querySelector("#tool").textContent.includes(s), text);
}
try {
  await login(page, app.code);
  await page.waitForSelector("#player");
  await page.waitForFunction(() => document.querySelector("#dot").classList.contains("live"), null, {
    timeout: 8000,
  });
  if (!(await fixture()).remote) {
    await page.tap("#enterMap");
    await waitGame((s) => s.remote, "open remote view");
  }
  await page.waitForSelector("#cover", { state: "hidden" });
  await delay(350);
  const px = await page.evaluate(() => {
    const c = document.querySelector("#screen"),
      data = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    const set = new Set();
    for (let i = 0; i < data.length; i += 1532) set.add(data[i]);
    return { w: c.width, h: c.height, levels: set.size };
  });
  assert(px.levels > 25, "Blank game frame " + JSON.stringify(px));
  console.log("PASS live image", px);
  await tap("clear");
  let s = await fixture();
  if (s.zoom < 0.42) await pinch(2);
  s = await fixture();
  if (s.zoom < 0.8) await pinch(2);
  await pinch(0.8);
  await pinch(1 / (await fixture()).zoom);
  await panAndBack();
  await tap("build");
  await page.waitForSelector('[data-item="transport-belt"]');
  await shot(page, "live-catalog");
  await page.tap('[data-item="steel-chest"]');
  await tool("钢箱");
  await panAndBack();
  await clickAt(2.5, 3.5);
  s = await count(1, "tap creates one steel chest ghost");
  assert.equal(s.ghosts[0].name, "steel-chest");
  assert(Math.abs(s.ghosts[0].x - 2.5) < 0.1 && Math.abs(s.ghosts[0].y - 3.5) < 0.1);
  await tap("undo");
  await count(0, "undo via game queue");
  await tap("redo");
  await count(1, "redo");
  await tap("copy");
  await tool("复制");
  await box(1.6, 2.6, 3.4, 4.4);
  await tool("粘贴");
  await clickAt(-3.5, 3.5);
  await count(2, "copy rectangle and place");
  await tap("clear");
  await tap("paste");
  await tool("粘贴");
  await clickAt(-5.5, 3.5);
  await count(3, "explicit paste");
  await tap("cut");
  await tool("剪切");
  await box(1.6, 2.6, 3.4, 4.4);
  await count(2, "cut rectangle removes source");
  await tool("粘贴");
  await clickAt(5.5, 3.5);
  await count(3, "paste cut ghosts");
  await tap("remove");
  await tool("拆除中");
  await panAndBack();
  await clickAt(5.5, 3.5);
  await count(2, "remove a single ghost");
  await box(-6.3, 2.7, -2.8, 4.4);
  await count(0, "drag to remove ghosts");
  await box(-3.3, -6.3, 2.3, -4.6);
  await waitGame((s) => s.marked === 5, "mark five real chests for deconstruction");
  await shot(page, "live-remove");
  await tap("clear");
  await tap("undo");
  await waitGame((s) => s.marked === 0, "undo deconstruction");
  await pick("transport-belt", "传送带");
  await tool("传送带");
  await tap("rotate");
  await box(-4.5, 2.5, 3.5, 2.5);
  const placed = await waitGame((s) => s.count > 0, "belt rotation and first placement");
  // Factorio remembers the last direction between sessions. A north-south
  // belt locks the line vertically even if the finger moves horizontally.
  if (placed.ghosts[0].dir % 8 === 0) {
    await tap("undo");
    await count(0, "clear perpendicular belt");
    await tap("rotate");
    await box(-4.5, 2.5, 3.5, 2.5);
  }
  const belts = await waitGame((s) => s.count === 9, "long press paints all nine belt cells");
  assert(belts.ghosts.every((g) => g.name === "transport-belt"));
  await delay(1800);
  await shot(page, "live-landscape");
  await page.setViewportSize({ width: 390, height: 844 });
  await delay(520);
  await shot(page, "live-portrait");
  await page.setViewportSize({ width: 844, height: 430 });
  await delay(420);
  await tap("clear");
  await tap("build");
  await page.tap("#picker");
  await waitGame((s) => s.gui === 3, "native E picker");
  await delay(350);
  await shot(page, "live-native");
  await page.tap('[data-panel="back"]');
  await waitGame((s) => s.gui === 0, "close native picker");
  await page.tap('[data-do="menu"]');
  console.log("Measured", await page.textContent("#streamInfo"));
  await page.tap('[data-do="leave"]');
  await delay(500);
  const pc = await app.open(false, 1300, 820);
  pc.on("websocket", (ws) =>
    ws.on("framesent", ({ payload }) => {
      if (typeof payload !== "string") return;
      const m = JSON.parse(payload);
      if (["down", "up", "release", "wheel"].includes(m.type)) console.log("PC", m);
    })
  );
  await login(pc, app.code);
  await pc.waitForSelector("#player");
  await pc.waitForSelector("#cover", { state: "hidden" });
  const rect = await pc.locator("#screen").boundingBox();
  const pcPoint = async (x, y) => {
    const s = await fixture();
    const unit = 32 * s.density * s.zoom;
    return [
      rect.x + rect.width * (0.5 + ((x - s.camera.x) * unit) / s.width),
      rect.y + rect.height * (0.5 + ((y - s.camera.y) * unit) / s.height),
    ];
  };
  const sample = belts.ghosts[Math.trunc(belts.count / 2)];
  await pc.mouse.move(...(await pcPoint(sample.x, sample.y)));
  await delay(150);
  await pc.keyboard.press("KeyQ");
  await waitGame((s) => s.holding === "transport-belt", "desktop pipette on a belt ghost");
  await pc.mouse.click(...(await pcPoint(0.5, 5.5)), { delay: 60 });
  await count(belts.count + 1, "desktop left click places a ghost");
  await pc.keyboard.press("KeyQ");
  await delay(150);
  await pc.mouse.click(...(await pcPoint(0.5, 5.5)), { button: "right", delay: 520 });
  await delay(300);
  await shot(pc, "live-desktop");
  await count(belts.count, "desktop right click removes a ghost");
  await pc.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  const old = (await fixture()).zoom;
  await pc.mouse.wheel(0, -120);
  await waitGame((s) => s.zoom > old, "desktop wheel");
  await pc.mouse.wheel(0, 120);
  await delay(320);
  await pc.keyboard.press("KeyM");
  await waitGame((s) => !s.remote, "desktop M exits map");
  const before = (await fixture()).physical;
  await pc.keyboard.down("KeyD");
  await delay(420);
  await pc.keyboard.up("KeyD");
  await waitGame((s) => s.physical.x > before.x + 0.1, "desktop native movement");
  await delay(450);
  const stopped = (await fixture()).physical;
  await delay(350);
  assert.deepEqual((await fixture()).physical, stopped);
  await pc.keyboard.press("KeyM");
  await waitGame((s) => s.remote, "desktop M opens map");
  await pc.keyboard.press("Control+KeyC");
  await waitGame((s) => s.stack === "copy-paste-tool", "desktop keyboard shortcut");
  await pc.keyboard.press("KeyQ");
  await delay(200);
  await pc.keyboard.down("KeyA");
  await delay(320);
  await pc.close();
  await delay(750);
  const rest = await fixture();
  await delay(550);
  assert.deepEqual((await fixture()).camera, rest.camera);
  console.log("PASS release held keys on disconnect");
  const pc2 = await app.open(false, 1300, 820);
  await login(pc2, app.code);
  await pc2.waitForSelector("#player");
  await pc2.waitForSelector("#cover", { state: "hidden" });
  await pc2.keyboard.press("KeyM");
  await waitGame((s) => !s.remote, "desktop return after movement");
  await pc2.keyboard.press("KeyM");
  await waitGame((s) => s.remote, "recenter on the player");
  await pc2.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await pc2.mouse.wheel(0, -500);
  await delay(450);
  await pc2.keyboard.press("Alt+KeyD");
  await waitGame((s) => s.stack === "deconstruction-planner", "desktop arms the native planner");
  await pc2.close();
  await delay(700);
  await login(page, app.code);
  await page.waitForSelector("#player");
  await page.waitForSelector("#cover", { state: "hidden" });
  await tool("请先点拆除");
  await clickAt(sample.x, sample.y);
  await waitGame(
    (s) => !s.stack && s.count === belts.count && s.marked === 0,
    "mobile cannot inherit desktop removal permission"
  );
  console.log("LIVE PASS");
} catch (e) {
  console.error("Browser status:", (await page.locator("body").innerText()).slice(0, 350));
  console.error("Touch sequence", await page.evaluate(() => JSON.stringify(window.liveTrace)));
  await shot(page, "live-error");
  throw e;
} finally {
  await app.stop();
}
