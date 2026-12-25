// Only runs after the private disposable single-player scenario handshake.
import { setup, login, assert, delay, fixture, waitGame, shot, script } from "./support.mjs";
import { resetScenario } from "./scenario.mjs";
import { touchDriver } from "./touch.mjs";
assert(script);
const command = await resetScenario();
await command("WORKSHOP");
const ws = await waitGame((s) => s.workshop, "workshop with a live grid, arms, chests and combinators");
const bob = !!ws.workshop.bob;
if (bob) await command("REACH");
const app = await setup();
const page = await app.open(true, 390, 844);
const { view, world, enter, tap, drag } = await touchDriver(page);
const op = (id) => tap('#station [data-op="' + id + '"]', 270);
const images = new Set(),
  requests = [],
  errors = [];
let video = 0;
const record = (p) =>
  p.on("websocket", (sock) => {
    sock.on("framereceived", ({ payload }) => {
      if (typeof payload !== "string") {
        video++;
        return;
      }
      const msg = JSON.parse(payload);
      if (msg.type === "icons") for (const id of Object.keys(msg.icons)) images.add(id);
      if (msg.data?.error) errors.push(msg.data.error);
    });
    sock.on("framesent", ({ payload }) => {
      const m = JSON.parse(payload);
      if (m.type === "icons") requests.push(...m.ids);
    });
  });
const visible = async (q) => page.waitForSelector(q, { state: "visible" });
const center = async (x, y) => {
  for (let i = 0; i < 8; i++) {
    const v = await view();
    let dx = (v.x - x) * v.px,
      dy = (v.y - y) * v.px;
    if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return;
    dx = Math.min(130, Math.max(-130, dx));
    dy = Math.min(155, Math.max(-155, dy));
    await drag({ x: v.cx, y: v.cy }, { x: v.cx + dx, y: v.cy + dy }, { rest: 155, after: 220 });
  }
  throw Error("could not center " + JSON.stringify(await view()));
};
const opened = async (x, y, kind) => {
  await center(x, y);
  await world(x, y, 350);
  await visible('#station [data-kind="' + kind + '"]');
};
const expand = async () => {
  if ((await page.getAttribute("#machineDrawer", "data-level")) === "1")
    await tap("#station .heading h2", 410);
};
const panes = async (keys) => {
  assert.deepEqual(
    await page.locator("#station .machinePane").evaluateAll((nodes) => nodes.map((n) => n.dataset.panel)),
    keys
  );
  const overflow = await page
    .locator("#station .machinePane")
    .evaluateAll((nodes) =>
      nodes
        .filter((n) => n.scrollWidth > n.clientWidth + 2)
        .map((n) => [n.dataset.panel, n.scrollWidth, n.clientWidth])
    );
  assert.deepEqual(overflow, []);
};
record(page);
try {
  await login(page, app.code);
  await enter();
  await tap("#altMode");
  assert.equal(await page.getAttribute("#altMode", "aria-pressed"), "true");
  await tap('[data-do="menu"]');
  await tap("#showRobots");
  assert.equal(await page.getAttribute("#showRobots", "aria-pressed"), "true");
  await tap('#settings [data-do="close"]', 380);
  await tap("#surfaceList");
  await visible('.worldItem[data-key="nauvis"]');
  await page.waitForFunction(
    () => document.querySelector('.worldItem[data-key="nauvis"] strong')?.textContent !== "nauvis"
  );
  await visible('.worldItem[data-key="nauvis"] canvas[data-source="game"]');
  await shot(page, "worlds");
  const platforms = page.locator(".worldItem").filter({ hasText: "Aster" });
  if (await platforms.count()) {
    const platformKey = await platforms.getAttribute("data-key");
    for (const name of ["vulcanus", platformKey, "nauvis"]) {
      await tap('.worldItem[data-key="' + name + '"]', 580);
      await waitGame((s) => s.workshop.surface === name && s.workshop.home === "nauvis", "surface " + name);
      await enter();
      if (name !== "nauvis") await tap("#surfaceList");
    }
  } else await tap('.worldItem[data-key="nauvis"]', 400);
  await tap("#alerts");
  const alert = page.locator(".worldItem").filter({ hasText: "Workshop 42" }).first();
  await alert.waitFor();
  await shot(page, "world-alert");
  await alert.tap();
  await delay(570);
  const eye = await view();
  assert(Math.abs(eye.x + 14.5) < 0.1 && Math.abs(eye.y + 5.5) < 0.1, JSON.stringify(eye));
  await shot(page, "workshop-map");
  console.log("PASS switch, map overlay toggles and focus by native alert");
  await world(-14.5, -5.5, 430);
  await expand();
  await panes(["main", "network", "reach"]);
  assert.doesNotMatch(await page.innerText("#station"), /抓取[左右]侧|[左右]侧料道|允许抓取的料道/);
  await page.waitForFunction(
    () => document.querySelector(".collectRow .component span")?.textContent === "铜板"
  );
  if (bob) assert.equal(await page.textContent(".collectRow small"), "精良");
  await shot(page, "arm-panel");
  await op("network");
  await op("wire-info-input-red");
  await visible('.channelRows [data-id="iron-plate"]');
  await op("wire-info-input-green");
  await visible('.channelRows [data-id="copper-plate"]');
  await shot(page, "arm-green");
  await op("reach");
  await visible('[data-op="reach"][aria-pressed=true]');
  assert.equal(await page.locator(".armGrid").count(), bob ? 3 : 2);
  await shot(page, "arm-grid");
  const cell = (key, x, y) => '.armGrid[data-mode="' + key + '"] [data-xy="' + x + "," + y + '"]';
  await tap(cell("pickup", 1, 0), 360);
  await visible(cell("pickup", 1, 0) + '[aria-pressed="true"]');
  if (bob) {
    await tap(cell("drop", 3, 1), 350);
    await visible(cell("drop", 3, 1) + '[aria-pressed="true"]');
    await tap(cell("offset", -1, 0), 350);
    await visible(cell("offset", -1, 0) + '[aria-pressed="true"]');
    await page.setViewportSize({ width: 920, height: 420 });
    await delay(430);
    await expand();
    await op("reach");
    await shot(page, "arm-wide");
    await page.setViewportSize({ width: 390, height: 844 });
    await delay(420);
  }
  await op("main");
  await op("collect-copper-plate");
  await op("confirm-collect");
  await waitGame(
    (s) => Object.keys(s.workshop.marked).some((q) => q.startsWith("copper-plate/")),
    "native robot order"
  );
  await op("close");
  console.log(
    "PASS hand removal, circuit inspection, " +
      (bob ? "researched Bob pickup, drop and offset" : "paired vanilla arm")
  );
  await opened(-10.5, -5.5, "logistic-container");
  await expand();
  await panes(["main", "logistics", "network"]);
  await shot(page, "chest-portrait");
  await visible('[data-inventory="trash"]');
  await op("bar");
  await page.fill('.capacityEdit input[type="number"]', "38");
  await op("applyBar");
  await visible('[data-slot="storage-39"].locked');
  await op("logistics");
  await op("addSection");
  await op("editSection");
  await page.fill(".groupEdit input", "Pad local test");
  await op("applyGroup");
  await page.getByText("Pad local test", { exact: true }).first().waitFor();
  await op("dropSection");
  await op("confirmDropSection");
  await visible('[data-request="coal"]');
  await op("close");
  console.log("PASS inventory, red capacity control, requests, local group deletion and trash slots");
  await opened(-19.5, -9, "decider-combinator");
  await expand();
  await panes(["logic", "result"]);
  await visible('.signalGrid [data-signal="steel-plate"]');
  await shot(page, "logic-live");
  await op("add_conditions");
  await visible('.compareLine [data-setting="compare_type"]');
  await op("add_else_outputs");
  await visible('[data-setting="else_result"]');
  await op("wire-info-output-red");
  await visible('.channelRows [data-id="copper-plate"]');
  await page.setViewportSize({ width: 905, height: 420 });
  await delay(450);
  await expand();
  await op("logic");
  await shot(page, "logic-live-landscape");
  await panes(["logic", "result"]);
  await op("close");
  await page.setViewportSize({ width: 390, height: 844 });
  await delay(380);
  await opened(-27, -26, "electric-pole");
  await expand();
  await panes(["main", "production", "reserve"]);
  await shot(page, "power-live");
  await op("production");
  await visible('[data-op="production"][aria-pressed=true]');
  await op("main");
  await page.locator(".powerTools select").selectOption("2");
  await delay(550);
  assert.equal(await page.inputValue(".powerTools select"), "2");
  await op("reserve");
  await shot(page, "power-reserve");
  await op("close");
  console.log("PASS two combinator panes, local signal grids and three electricity panes");

  await page.close();
  await delay(400);
  const pc = await app.open(false, 1540, 1010);
  record(pc);
  await login(pc, app.code, "touch");
  const driver = await touchDriver(pc);
  await driver.enter();
  await pc.keyboard.press("Alt");
  await pc.waitForSelector("#altMode[aria-pressed=true]");
  const inspect = async (x, y, kind) => {
    const a = await driver.point(x, y);
    await pc.mouse.click(a.x, a.y);
    await pc.waitForSelector('#station [data-kind="' + kind + '"]');
    await delay(300);
    const shape = await pc.locator("#station .deviceBody").evaluate((body) => ({
      flow: getComputedStyle(body).overflowY,
      overshoot: body.scrollWidth - body.clientWidth,
      starts: [...body.querySelectorAll(".machinePane")].map((p) => p.getBoundingClientRect().left),
    }));
    assert.equal(shape.overshoot, 0);
    assert.equal(shape.flow, "auto");
    assert(shape.starts.every((x) => x === shape.starts[0]));
  };
  await inspect(-10.5, -5.5, "logistic-container");
  await shot(pc, "chest-desktop");
  await inspect(-14.5, -5.5, "inserter");
  await shot(pc, "arm-desktop");
  await inspect(-19.5, -9, "decider-combinator");
  await shot(pc, "logic-desktop");
  if (bob) {
    await inspect(-14.5, -5.5, "inserter");
    await pc.click("#station .heading h2");
    await delay(420);
    await pc.click('[data-op="reach"]');
    await delay(260);
    await shot(pc, "arm-desktop-wide");
  }
  console.log("PASS mouse mode Alt key, vertical panes and switch without closing");
  const s = await fixture();
  assert(s.physical.x === 0 && s.physical.y === 0 && s.workshop.home === s.workshop.surface);
  assert.equal(video, 0);
  assert.deepEqual(errors, []);
  console.log(
    "Game icon requests",
    requests.length,
    "unique game icons",
    images.size,
    ["coal", "sulfur", "iron-plate"].map((id) => [id, images.has(id)])
  );
  assert(images.has("coal") && images.has("iron-plate") && images.has("sulfur"));
  console.log("PASS game icons, no video and player stays on home surface");
} catch (err) {
  console.log("errors", errors, "requests", requests.length, "images", images.size);
  if (!page.isClosed()) await shot(page, "workshop-error");
  throw err;
} finally {
  await app.stop();
}
