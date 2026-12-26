// Data-only path uses an isolated single-player test scenario. Only a verified
// interactive scenario may run the optional native desktop input section.
import { setup, login, assert, delay, fixture, shot, waitGame, script } from "./support.mjs";
import { resetScenario } from "./scenario.mjs";
import { touchDriver } from "./touch.mjs";
await resetScenario();
const app = await setup();
const page = await app.open(true, 390, 844);
const {
  center,
  tap,
  tool: action,
  world,
  view,
  drag,
  pinch,
  point,
  enter,
  pull,
  dispatch,
} = await touchDriver(page);
let binary = 0,
  tiles = 0;
let trace = "";
page.on("websocket", (ws) =>
  ws.on("framesent", ({ payload }) => {
    if (typeof payload === "string" && payload.includes('"sweep"')) trace = JSON.parse(payload).id;
  })
);
page.on("websocket", (ws) =>
  ws.on("framereceived", ({ payload }) => {
    if (typeof payload !== "string") {
      binary++;
      return;
    }
    const m = JSON.parse(payload);
    if (m.type === "atlas") tiles += Object.keys(m.data?.chunks || {}).length;
    if (m.type === "notice" || m.error || m.data?.error)
      console.log(m.type, m.text || m.error || m.data?.error);
  })
);
const count = (n, label) => waitGame((s) => s.count === n, label);
const bounds = async () => (await page.getAttribute("#ink", "data-bounds")).split(",").map(Number);
const review = async (mode, n) => {
  await page.waitForSelector(
    '#draftBar[data-mode="' +
      mode +
      '"] ' +
      (mode === "select" ? "#draftInfo:enabled" : "#draftApply:enabled")
  );
  await page.waitForFunction((n) => document.getElementById("draftInfo").textContent.endsWith(" " + n), n);
};
const details = async (n) => {
  await tap("#draftInfo");
  assert.match(await page.innerText("#totals"), new RegExp("共 " + n + " 个"));
  assert.match(await page.innerText("#breakdown"), new RegExp("× " + n));
  await tap("#details [data-do=close]");
};
const hold = async (x, y, a = x, b = y) => {
  const p = await point(x, y),
    q = await point(a, b);
  if (x === a && y === b) {
    await dispatch("touchStart", p);
    await delay(500);
    await dispatch("touchEnd");
    await delay(200);
  } else await drag(p, q, { hold: 470, rest: 20, after: 260 });
};
const pan = async (dx, dy, oy = 0) => {
  const v = await view();
  await drag({ x: v.cx, y: v.cy + oy }, { x: v.cx + dx, y: v.cy + oy + dy });
};
try {
  await login(page, app.code);
  await enter();
  await shot(page, "live-portrait");
  const start = await fixture(),
    v = await view();
  await pan(69, 42);
  const panned = await view();
  assert(Math.abs((panned.x - v.x) * v.px + 69) < 1);
  assert(Math.abs((panned.y - v.y) * v.px + 42) < 1);
  await pinch(1.35, 17, -23);
  const after = await view();
  assert(Math.abs(after.px / v.px - 1.35) < 0.01);
  assert(Math.abs((after.x - panned.x) * after.px + 17) < 1);
  assert(Math.abs((after.y - panned.y) * after.px - 23) < 1);
  assert.deepEqual((await fixture()).camera, start.camera);
  assert.equal((await fixture()).zoom, start.zoom);
  await action("fit");
  await count(0, "free camera follows a moving pinch, independent of game camera");
  await action("build");
  await page.fill("#search", "iron-chest");
  await tap('[data-item="iron-chest"]');
  await waitGame((s) => s.holding === "iron-chest", "select a building");
  await world(3.5, 3.5);
  await count(1, "tap to build one ghost");
  await action("clear");
  await action("undo");
  await count(0, "undo");
  await action("redo");
  await count(1, "redo");
  await hold(3.5, 3.5);
  await review("select", 1);
  assert(await page.locator("#draftApply").isHidden());
  await details(1);
  await count(1, "hold previews right click without removing anything");
  await tap("#draftCancel");
  await count(1, "cancel right click");
  await hold(3.5, 3.5);
  await review("select", 1);
  await tap('#draftChoices [data-choice="remove"]');
  await review("remove", 1);
  await tap("#draftApply");
  await count(0, "right click requires an explicit confirm");
  await action("copy");
  await pan(40, 14, 130);
  await page.waitForSelector("#ink", { state: "hidden" });
  assert((await view()).x < -0.9);
  await action("fit");
  await hold(-3.5, -7.5, 0.5, -3.5);
  await review("copy", 4);
  assert.equal(await page.locator("#selection .knob:visible").count(), 8);
  assert.deepEqual(await bounds(), [-4, -8, 1, -3]);
  const initialSize = await page.locator("#draftApply").boundingBox();
  const px = (await view()).px;
  await pull('[data-handle="e"]', px * 1.16, 0);
  await review("copy", 5);
  assert.deepEqual(await bounds(), [-4, -8, 2, -3]);
  await shot(page, "live-review");
  await details(5);
  const before = await center('[data-handle="nw"]');
  await pan(36, 22, 155);
  assert.deepEqual(await bounds(), [-4, -8, 2, -3]);
  const moved = await center('[data-handle="nw"]');
  assert(Math.abs(moved.x - before.x - 36) < 1 && Math.abs(moved.y - before.y - 22) < 1);
  await pinch(1.2, 0, 0, 160);
  assert.deepEqual(await bounds(), [-4, -8, 2, -3]);
  const size = await page.locator("#draftApply").boundingBox();
  assert(
    Math.abs(size.width - initialSize.width) < 0.01 && Math.abs(size.height - initialSize.height) < 0.01
  );
  await action("fit");
  await review("copy", 5);
  console.log("PASS eight handles snap to world coordinates and controls keep a constant size");
  const edge = await center('[data-handle="e"]');
  const prior = await view();
  await dispatch("touchStart", edge);
  await dispatch("touchMove", { x: 382, y: edge.y });
  await delay(430);
  const scrolled = await view();
  assert(scrolled.x > prior.x + 2, JSON.stringify(scrolled));
  await dispatch("touchEnd");
  await delay(280);
  const stopped = await view();
  await delay(110);
  assert.equal((await view()).x, stopped.x);
  console.log("PASS holding a handle at the edge scrolls until release");
  await tap("#draftCancel");
  await action("fit");
  await action("copy");
  await hold(-3.5, -7.5, 2.5, -3.5);
  await review("copy", 5);
  await tap("#draftApply");
  await review("blueprint", 5);
  await details(5);
  assert((await view()).width <= 390, "blueprint tools cannot push map beyond viewport");
  await shot(page, "live-preview");
  assert.equal((await fixture()).count, 0);
  const preview = await bounds();
  assert.equal(preview[2] - preview[0], 5);
  assert.equal(preview[3] - preview[1], 1);
  // Move the plan over the real chests. The preview must mask the contents
  // below it, including at the centre of the live magnifier.
  const grip = await point(preview[0] + 2.5, preview[1] + 0.5);
  const over = await point(-0.5, -5.5);
  await dispatch("touchStart", grip);
  await delay(470);
  await dispatch("touchMove", over);
  await delay(115);
  await page.waitForSelector("#lens");
  const samples = await page.evaluate(({ x, y }) => {
    const read = (name, cx, cy) => {
      const canvas = document.getElementById(name),
        r = canvas.getBoundingClientRect();
      const X = cx === null ? canvas.width / 2 : ((cx - r.x) * canvas.width) / r.width;
      const Y = cy === null ? canvas.height / 2 : ((cy - r.y) * canvas.height) / r.height;
      return Array.from(canvas.getContext("2d").getImageData(Math.floor(X), Math.floor(Y), 1, 1).data);
    };
    return { ink: read("ink", x, y), base: read("screen", x, y), lens: read("lens", null, null) };
  }, over);
  assert.equal(samples.ink[3], 255, "preview has an opaque footprint");
  const diff = (a, b) => a.slice(0, 3).reduce((v, k, i) => v + Math.abs(k - b[i]), 0);
  assert(diff(samples.lens, samples.ink) < diff(samples.lens, samples.base), JSON.stringify(samples));
  await shot(page, "live-lens");
  await dispatch("touchMove", grip);
  await dispatch("touchEnd");
  await delay(200);
  assert.deepEqual(await bounds(), preview);
  console.log("PASS pending blueprint covers built chests and appears in magnifier");
  await world(4.5, 5.5);
  await count(0, "a map tap cannot commit a blueprint");
  await tap("#draftTurn", 310);
  await review("blueprint", 5);
  const rotated = await bounds();
  assert.equal(rotated[3] - rotated[1], 5);
  for (let i = 0; i < 3; i++) {
    await tap("#draftTurn", 260);
    await review("blueprint", 5);
  }
  const pos = await bounds();
  await hold((pos[0] + pos[2]) / 2, (pos[1] + pos[3]) / 2, 0.5, 5.5);
  const placedBounds = await bounds();
  assert.deepEqual(placedBounds, [-2, 5, 3, 6]);
  await pan(15, 16, -90);
  await pinch(0.85, 0, 0, -134);
  assert.deepEqual(await bounds(), placedBounds);
  await shot(page, "live-moved");
  await tap("#draftApply");
  const group = await count(5, "confirm exact five blueprint ghosts");
  assert.deepEqual(
    group.ghosts.map((g) => g.x).sort((a, b) => a - b),
    [-1.5, -0.5, 0.5, 1.5, 2.5]
  );
  assert(group.ghosts.every((g) => g.y === 5.5));
  await action("paste");
  await review("blueprint", 5);
  await tap("#draftCancel");
  await count(5, "cancel automatically shown paste preview");
  await hold(-1.5, 5.5, 0.5, 5.5);
  await review("select", 3);
  await count(5, "sweep previews only the three touched ghosts");
  await tap('#draftChoices [data-choice="remove"]');
  await review("remove", 3);
  await tap("#draftApply");
  await count(2, "confirmed sweep");
  await action("remove");
  await pan(-22, 8, -165);
  await page.waitForSelector("#ink", { state: "hidden" });
  await hold(0.5, 4.5, 3.5, 6.5);
  await review("remove", 2);
  await details(2);
  await count(2, "deconstruction planner requires confirmation");
  await tap("#draftApply");
  await count(0, "confirm box removal");
  await action("cut");
  await hold(-2.5, -6.5, 1.5, -4.5);
  await review("cut", 5);
  await details(5);
  assert.equal((await fixture()).marked, 0);
  await tap("#draftApply");
  await review("blueprint", 5);
  await waitGame((s) => s.marked === 5, "cut only marks the selection after confirmation");
  await tap("#draftCancel");
  await action("undo");
  await waitGame((s) => s.marked === 0, "undo the cut");
  assert.deepEqual((await fixture()).physical, start.physical);
  await action("build");
  await page.fill("#search", "transport-belt");
  await tap('[data-item="transport-belt"]');
  await action("rotate");
  for (const x of [-1.5, -0.5, 0.5]) await world(x, 3.5, 110);
  const belts = await count(3, "tap three rotated belt ghosts");
  await action("clear");
  await page.setViewportSize({ width: 844, height: 430 });
  await delay(420);
  await shot(page, "live-landscape");
  assert.equal(binary, 0);
  assert(tiles > 0);
  console.log("PASS mobile data only", tiles, "chunks, no video frames");
  if (!script) {
    const clickAt = world;
    const tool = async (label) =>
      page.waitForFunction((s) => document.querySelector("#tool").textContent.includes(s), label);
    await action("menu");
    await action("video");
    await page.waitForSelector("#cover", { state: "hidden" });
    await page.waitForSelector("#watchTools");
    assert(binary > 0, "Explicit fallback did not start video");
    await action("nativePicker");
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
    await login(pc, app.code, "desktop");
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
    await login(pc2, app.code, "desktop");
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
    await tool("请先点「蓝图 → 拆除」");
    await clickAt(sample.x, sample.y);
    await waitGame(
      (s) => !s.stack && s.count === belts.count && s.marked === 0,
      "mobile cannot inherit desktop removal permission"
    );
  }
  console.log("LIVE PASS");
} catch (e) {
  console.log("Last sweep", trace);
  console.error("Browser status:", (await page.locator("body").innerText()).slice(0, 350));
  await shot(page, "live-error");
  throw e;
} finally {
  await app.stop();
}
