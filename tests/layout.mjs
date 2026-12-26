// Layout-only tests. A generated calibration grid stands in for the game.
// Real game operations are separately checked in live.mjs.
import { setup, assert, shot, delay } from "./support.mjs";
const app = await setup();
let page;
try {
  page = await app.open(true, 390, 844);
  const events = [];
  const frame = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 1440;
    c.height = 900;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#263d49";
    ctx.fillRect(0, 0, 1440, 900);
    ctx.strokeStyle = "#466477";
    for (let x = 0; x <= 1440; x += 40) for (let y = 10; y < 900; y += 40) ctx.strokeRect(x, y, 40, 40);
    ctx.fillStyle = "#e8b957";
    ctx.fillRect(716, 428, 8, 44);
    ctx.fillRect(698, 446, 44, 8);
    return c.toDataURL("image/jpeg").split(",")[1];
  });
  const jpg = Buffer.from(frame, "base64");
  const game = { w: 1440, h: 900, remote: true, gui: 0, tick: 100, item: "empty", density: 1.25, zoom: 1 };
  const names = [
    "木箱",
    "铁箱",
    "钢箱",
    "储液罐",
    "基础传送带",
    "高速传送带",
    "极速传送带",
    "基础地下传送带",
    "高速地下传送带",
    "极速地下传送带",
    "基础分流器",
    "高速分流器",
    "热能机械臂",
    "电力机械臂",
    "长臂机械臂",
    "石炉",
    "钢炉",
    "电炉",
  ];
  const ids = [
    "wooden-chest",
    "iron-chest",
    "steel-chest",
    "storage-tank",
    "transport-belt",
    "fast-transport-belt",
    "express-transport-belt",
    "underground-belt",
    "fast-underground-belt",
    "express-underground-belt",
    "splitter",
    "fast-splitter",
    "burner-inserter",
    "inserter",
    "long-handed-inserter",
    "stone-furnace",
    "steel-furnace",
    "electric-furnace",
  ];
  const items = ids.map((id, i) => ({
    id,
    name: names[i],
    category: i < 15 ? "logistics" : "production",
    group: i < 15 ? "物流" : "生产",
  }));
  let socket;
  const status = () =>
    socket.send(
      JSON.stringify({
        type: "state",
        game,
        condition: "ready",
        armed: game.item === "deconstruction-planner",
      })
    );
  await page.routeWebSocket("**/connect", (ws) => {
    socket = ws;
    ws.onMessage((message) => {
      const m = JSON.parse(message);
      events.push(m);
      if (m.type === "hello") {
        ws.send(JSON.stringify({ type: "welcome", mode: m.mode }));
        status();
        ws.send(jpg);
      }
      if (m.type === "catalog")
        ws.send(JSON.stringify({ type: "catalog", page: 0, data: { items, page: 0, last: true } }));
      if (m.action === "pick") {
        game.item = m.id;
        status();
      }
      if (m.action === "remove") {
        game.item = "deconstruction-planner";
        status();
      }
      if (m.action === "clear") {
        game.item = "empty";
        status();
      }
      if (m.type === "heartbeat") ws.send(jpg);
    });
  });
  await page.goto(app.url + "#" + "A".repeat(40));
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#cover").hidden);
  assert(!page.url().includes("#"));
  const entries = () => events.filter((m) => m.type === "action" && m.action === "enterMap");
  assert.equal(entries().length, 0, "connecting while on the map must not toggle it");
  assert.equal(await page.locator('#enterMap,[data-do="map"]').count(), 0);
  game.remote = false;
  game.gui = 3;
  status();
  await page.waitForSelector("#cover");
  assert((await page.locator("#hint").textContent()).includes("自动打开地图"));
  assert.equal(entries().length, 0, "do not close a PC panel to enter the map");
  game.gui = 0;
  for (let i = 0; i < 5; i++) status();
  await delay(180);
  assert.equal(entries().length, 1, "auto-enter once on a burst of character states");
  assert.equal(await page.locator("#tool").textContent(), "正在打开地图");
  await delay(950);
  status();
  await delay(120);
  assert.equal(entries().length, 2, "retry a dropped request");
  game.remote = true;
  status();
  await page.waitForSelector("#cover", { state: "hidden" });
  console.log("PASS touch auto-entry, blocked inventory, bounded retry and no character toggle");
  for (const [width, height] of [
    [390, 844],
    [360, 640],
    [320, 568],
    [844, 390],
    [667, 375],
    [568, 320],
    [1024, 768],
    [1366, 768],
  ]) {
    await page.setViewportSize({ width, height });
    await delay(120);
    const bounds = await page.evaluate(() =>
      [...document.querySelectorAll("#tools button")].map((el) => el.getBoundingClientRect().toJSON())
    );
    assert.equal(bounds.length, 4);
    await page.tap('[data-do="clipboard"]');
    await delay(225);
    const tray = await page.locator("#clipboard").boundingBox();
    assert(tray.x >= 0 && tray.y >= 0 && tray.x + tray.width <= width + 0.5);
    assert.equal(await page.locator("#clipboard button:visible").count(), 4);
    await page.tap('#blueprints [data-do="close"]');
    assert(
      bounds.every(
        (b) =>
          b.left >= 0 &&
          b.top > 0 &&
          b.bottom <= height + 0.5 &&
          b.width >= 42 &&
          b.height >= 42 &&
          b.right <= width + 0.5
      )
    );
    const s = await page.locator("#stage").boundingBox();
    await page.touchscreen.tap(s.x + s.width / 2, s.y + s.height / 2);
    await delay(60);
    const tap = events.findLast((e) => e.type === "tap");
    const ring = await page.locator("#feedback").boundingBox();
    assert(Math.abs(ring.x + ring.width / 2 - (s.x + s.width / 2)) < 1);
    assert(Math.abs(tap.x - 0.5) < 0.01 && Math.abs(tap.y - 0.5) < 0.01);
    await shot(page, "grid-" + width);
    await page.tap('[data-do="build"]');
    await page.waitForSelector('[data-item="steel-chest"]');
    await delay(220);
    await shot(page, "catalog-" + width);
    await page.fill("#search", "钢箱");
    assert.equal(await page.locator("#items button").count(), 1);
    await page.tap('[data-item="steel-chest"]');
    await page.waitForFunction(() => document.querySelector("#tool").textContent === "钢箱");
    await page.tap('[data-do="clipboard"]');
    await page.tap('#clipboard [data-do="remove"]');
    await page.waitForSelector(".removing");
    await page.tap('[data-do="clear"]');
    await page.waitForSelector(".removing", { state: "hidden" });
    assert(await page.locator("#toast").isHidden());
    console.log("PASS toolbar, centered tap, search, pick, remove, cancel", width, height);
  }
  await page.setViewportSize({ width: 844, height: 390 });
  await delay(180);
  const display = await page.locator("#stage").boundingBox();
  const fill = await page.locator("#screen").boundingBox();
  assert(Math.abs(fill.width - display.width) < 1 && fill.height > display.height);
  const cdp = await page.context().newCDPSession(page);
  const finger = async (type, p) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: p ? [{ ...p, id: 1, force: 1 }] : [] });
  const target = { x: display.x + display.width / 2, y: display.y + display.height / 2 };
  await finger("touchStart", target);
  await page.waitForSelector("#feedback.hold");
  await page.waitForSelector("#lens");
  const center = await page
    .locator("#lens")
    .evaluate((c) => [...c.getContext("2d").getImageData(112, 112, 1, 1).data]);
  assert(center[0] > 185 && center[1] > 120 && center[2] < 160);
  await shot(page, "lens-landscape");
  await finger("touchMove", { x: target.x + 75, y: target.y + 25 });
  await finger("touchEnd");
  await page.waitForSelector("#lens", { state: "hidden" });
  assert.deepEqual(
    events
      .filter((e) => ["down", "move", "up"].includes(e.type))
      .slice(-3)
      .map((e) => e.type),
    ["down", "move", "up"]
  );
  await page.tap('[data-do="fit"]');
  await delay(100);
  const fit = await page.locator("#screen").boundingBox();
  assert(Math.abs(fit.height - display.height) < 1 && fit.width < display.width);
  console.log("PASS touch hold, live magnifier, drag, fit and fill");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.tap('[data-do="menu"]');
  await shot(page, "settings-portrait");
  await page.tap("#settings [data-language]");
  await page.getByText("Display and controls").waitFor();
  await shot(page, "settings-english");
  await page.uncheck("#magnify");
  await page.tap('#settings [data-do="close"]');
  const centerStage = await page.locator("#stage").boundingBox();
  await finger("touchStart", {
    x: centerStage.x + centerStage.width / 2,
    y: centerStage.y + centerStage.height / 2,
  });
  await page.waitForSelector("#feedback.hold");
  assert(await page.locator("#lens").isHidden());
  await finger("touchEnd");
  console.log("PASS magnifier opt-out");
  await page.getByRole("button", { name: "Blueprints", exact: true }).tap();
  await page.getByRole("button", { name: "Remove", exact: true }).waitFor();
  await page.tap('#blueprints [data-do="close"]');
  await page.waitForSelector("#machineDrawer", { state: "hidden" });
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await delay(100);
  assert(events.some((x) => x.type === "release"));
  console.log("PASS release when blurred");
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await delay(120);
  assert.equal(events.findLast((m) => m.type === "visibility")?.mode, "hidden");
  await page.waitForSelector("#cover");
  await page.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForSelector("#cover", { state: "hidden" });
  assert.equal(events.findLast((m) => m.type === "visibility")?.mode, "visible");
  console.log("PASS return from a hidden tab requires a new frame");

  game.gui = 1;
  status();
  await page.waitForSelector("#panelTools");
  assert(await page.locator("#tools").isHidden());
  const panelStart = await page.locator("#screen").boundingBox();
  const point = { x: centerStage.x + centerStage.width / 2, y: centerStage.y + centerStage.height / 2 };
  events.length = 0;
  await finger("touchStart", point);
  await finger("touchMove", { ...point, x: point.x - 95 });
  await finger("touchEnd");
  await delay(120);
  const panelEnd = await page.locator("#screen").boundingBox();
  assert(Math.abs(panelStart.x - panelEnd.x - 95) < 2);
  assert(!events.some((m) => ["view", "tap", "down"].includes(m.type)));
  const panelTap = async (id) => page.tap('[data-panel="' + id + '"]');
  await panelTap("ctrl");
  await panelTap("right");
  await page.touchscreen.tap(point.x, point.y);
  await page.touchscreen.tap(point.x, point.y);
  await delay(150);
  const touches = events.filter((m) => m.type === "tap");
  assert.deepEqual(
    touches.map((m) => [m.action, m.gui, m.button, m.ctrl]),
    [
      ["panel", 1, 2, true],
      ["panel", 1, 0, false],
    ]
  );
  await panelTap("up");
  await page.touchscreen.tap(point.x, point.y);
  await panelTap("number");
  for (const n of ["4", "2"]) await page.locator("#digits button", { hasText: n }).tap();
  await page.tap("#writeValue");
  await delay(140);
  assert(events.some((m) => m.type === "panel" && m.action === "scroll" && m.steps === 1 && m.gui === 1));
  assert(events.some((m) => m.type === "panel" && m.action === "number" && m.id === "42" && m.gui === 1));
  await panelTap("right");
  game.gui = 0;
  status();
  await page.waitForSelector("#tools");
  await page.touchscreen.tap(point.x, point.y);
  await delay(100);
  assert.equal(events.findLast((m) => m.type === "tap").action, "left");
  console.log("PASS panel pan, modifier, right-click, wheel, number and map transition");

  await page.setViewportSize({ width: 1300, height: 820 });
  await page.mouse.move(130, 160);
  await page.tap('[data-do="menu"]');
  await page.tap("#switch");
  await page.waitForFunction(
    () =>
      document.querySelector("#cover").hidden &&
      !document.querySelector("#player").classList.contains("touch")
  );
  assert.equal(events.findLast((m) => m.type === "hello")?.mode, "desktop");
  assert(await page.locator("#tools").isHidden());
  events.length = 0;
  game.remote = false;
  status();
  await page.waitForFunction(() => document.querySelector("#tool").textContent === "Character");
  assert.equal(entries().length, 0, "desktop character mode stays under keyboard control");
  const screen = await page.locator("#screen").boundingBox();
  const x = screen.x + screen.width * 0.3,
    y = screen.y + screen.height * 0.45;
  events.length = 0;
  for (const button of ["left", "middle", "right"]) await page.mouse.click(x, y, { button });
  await page.mouse.wheel(0, -120);
  await page.keyboard.press("m");
  await page.keyboard.press("Control+KeyC");
  await page.keyboard.press("Control+KeyV");
  await delay(150);
  const clicks = events.filter((m) => m.type === "down" || m.type === "up");
  assert.deepEqual(
    clicks.map((m) => m.type + m.button),
    ["down0", "up0", "down1", "up1", "down2", "up2"]
  );
  assert(clicks.every((m) => Math.abs(m.x - 0.3) < 0.004 && Math.abs(m.y - 0.45) < 0.004));
  assert.equal(events.find((m) => m.type === "wheel")?.steps, 1);
  const keys = events.filter((m) => m.type === "key");
  assert.deepEqual(
    keys.filter((m) => m.down).map((m) => m.code),
    ["KeyM", "ControlLeft", "KeyC", "ControlLeft", "KeyV"]
  );
  assert.equal(keys.length, 10);
  await page.mouse.down({ button: "left" });
  await page.mouse.down({ button: "right" });
  await page.mouse.up({ button: "right" });
  await page.mouse.up({ button: "left" });
  await delay(100);
  assert.deepEqual(
    events
      .filter((m) => m.type === "down" || m.type === "up")
      .slice(-4)
      .map((m) => m.type + m.button),
    ["down0", "down2", "up2", "up0"]
  );
  console.log("PASS desktop buttons, button chords, wheel, M, Ctrl+C and Ctrl+V");
  await page.keyboard.down("KeyD");
  await page.mouse.down();
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await delay(120);
  assert.equal(events.filter((m) => !["ack", "heartbeat"].includes(m.type)).at(-1).type, "release");
  console.log("PASS desktop release during movement and drag");
} catch (e) {
  if (page) await shot(page, "layout-error");
  throw e;
} finally {
  await app.stop();
}
