// Run against the disposable --test-scenario instance only, never a personal save.
import { setup, login, assert, delay, waitGame, shot, fixture } from "./support.mjs";
import { touchDriver } from "./touch.mjs";
import { resetScenario } from "./scenario.mjs";
const command = await resetScenario({ headless: true });
await command("RAIL");
const first = await waitGame((s) => s.yard, "isolated double-ended train and test tracks");
const host = await setup();
let page,
  video = 0,
  notes = [],
  errors = [];
const watch = (p) =>
  p.on("websocket", (socket) => {
    socket.on("framesent", ({ payload }) => {
      if (typeof payload !== "string") return;
      const m = JSON.parse(payload);
      if (m.type === "pocket" && ["train", "guide"].includes(m.action))
        notes.push([m.action, m.mode, m.id, m.x, m.y, m.gesture, m.button]);
    });
    socket.on("framereceived", ({ payload }) => {
      if (typeof payload !== "string") {
        video++;
        return;
      }
      const m = JSON.parse(payload);
      if (m.data?.error) errors.push(m.data.error);
    });
  });
const visible = (q) => page.waitForSelector(q, { state: "visible" });
const op = (id) => '[data-op="' + id + '"]';
const train = async () => {
  await visible("#trains .railStatus");
  assert.equal(await page.locator("#trains [data-op=car]").count(), 3);
  const over = await page
    .locator("#trains,.railBody,.railTools,.railSection")
    .evaluateAll((nodes) =>
      nodes
        .filter((n) => n.scrollWidth > n.clientWidth + 2)
        .map((n) => [n.className, n.clientWidth, n.scrollWidth])
    );
  assert.deepEqual(over, []);
};
try {
  page = await host.open(true, 390, 844);
  watch(page);
  await login(page, host.code);
  const { enter, tap, tool, view, drag, world, pinch } = await touchDriver(page);
  await enter();
  const center = async (x, y) => {
    for (let i = 0; i < 16; i++) {
      const v = await view();
      const dx = (v.x - x) * v.px,
        dy = (v.y - y) * v.px;
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      await drag(
        { x: v.cx, y: v.cy },
        { x: v.cx + Math.max(-132, Math.min(132, dx)), y: v.cy + Math.max(-170, Math.min(170, dy)) },
        { rest: 140, steps: 6, after: 180 }
      );
    }
    throw Error("Unable to pan " + JSON.stringify(await view()));
  };
  await tap("#deckGrip", 360);
  await tap('[data-do="trains"]', 420);
  await visible(op("openTrain"));
  await shot(page, "trains");
  await tap(op("openTrain"), 500);
  await train();
  assert.equal(await page.getAttribute("#trains", "data-train"), String(first.yard.id));
  assert.equal(await page.locator(".railCargo b").first().innerText(), "120");
  await tap(op("addStop"));
  await visible(op("chooseStop"));
  await page.fill(".railTools input", "东站");
  await page.waitForFunction(() => document.querySelectorAll("[data-op=chooseStop]").length === 1);
  await tap(op("chooseStop"), 480);
  await waitGame((s) => s.yard.stops === 1, "first station added");
  await tap(op("addWait"));
  await page.selectOption(".railForm select", "inactivity");
  await page.fill(".railForm input", "7.5");
  await tap(op("saveWait"), 450);
  assert.match(await page.innerText(op("editWait")), /7\.5/);
  await tap(op("addWait"));
  await page.selectOption(".railForm > select:nth-of-type(2)", "item_count");
  await page.waitForSelector('.railForm select option[value="iron-plate"]', { state: "attached" });
  await page.selectOption('.railForm select[aria-label="选择信号"]', "iron-plate");
  await page.fill(".railForm input", "125");
  await tap(op("saveWait"), 450);
  await train();
  assert.match(await page.locator(op("editWait")).last().innerText(), /125/);
  await tap(op("newRule"));
  await page.locator(op("chooseStop")).filter({ hasText: "西站" }).tap();
  await page.fill(".railForm input", "空车回站");
  await tap(op("saveRule"), 420);
  await tap(op("editRule"));
  await page.locator(op("addRuleWait")).first().tap();
  await page.selectOption(".railForm > select:nth-of-type(2)", "at_station");
  await tap(op("conditionStation"));
  await page.locator(op("chooseStop")).filter({ hasText: "中央" }).tap();
  await tap(op("saveWait"));
  await tap(op("commit"), 380);
  await visible(op("inside"));
  assert.match(await page.innerText(".railForm"), /位于车站 中央/);
  await tap(op("back"), 350);
  await train();
  await tap("#trains .heading h2", 400);
  await shot(page, "schedule");
  await page.setViewportSize({ width: 844, height: 390 });
  await delay(420);
  await train();
  await shot(page, "schedule-side");
  await page.setViewportSize({ width: 390, height: 844 });
  await delay(420);
  await tap(op("dropRule"));
  await tap(op("commit"), 400);
  await tap(op("route"), 430);
  await visible("#trainTarget");
  await center(10, 23);
  await world(10, 29, 500);
  assert(await page.locator(op("sendTrain")).isDisabled());
  assert.match(await page.innerText("#trainTarget"), /无可用路径/);
  await world(12, 21, 450);
  assert(await page.locator(op("sendTrain")).isEnabled());
  await shot(page, "train-route");
  assert.equal((await fixture()).yard.stops, 1);
  await tap(op("cancelRoute"), 460);
  await train();
  assert.equal((await fixture()).yard.manual, true);
  await tap(op("railClose"), 400);
  await center(-13, 21);
  await world(-13, 21, 380);
  await train();
  await tap(op("railClose"), 400);
  console.log(
    "PASS tappable locomotive, consist, schedule, stops, wait editor, phone landscape, path and cancel"
  );
  const pick = async (id) => {
    await tool("build");
    await page.fill("#search", id);
    await tap('[data-item="' + id + '"]', 360);
    await waitGame((s) => s.holding === id, "held " + id);
    await visible("#placeHint");
  };
  const confirm = async (id, x, y) => {
    await visible("#placeHint button:enabled");
    assert(!Object.values((await fixture()).ghosts).some((g) => g.name === id));
    await shot(page, "guide-" + id);
    await tap("#placeHint button", 330);
    await waitGame(
      (s) =>
        Object.values(s.ghosts).some(
          (g) => g.name === id && Math.abs(g.x - x) < 0.05 && Math.abs(g.y - y) < 0.05
        ),
      "confirmed " + id + " at " + [x, y]
    );
    await tool("clear");
  };
  await center(1, 26);
  await pick("train-stop");
  await world(3.3, 30.7, 480);
  await confirm("train-stop", 3, 31);
  await pick("rail-signal");
  await world(-3.6, 30.2, 480);
  await confirm("rail-signal", -3.5, 30.5);
  await pick("locomotive");
  await world(0.45, 28.4, 420);
  await confirm("locomotive", 0, 29);
  await center(0, 9);
  await pick("inserter");
  await world(-2.5, 9.5);
  await confirm("inserter", -2.5, 9.5);
  await pick("substation");
  await world(3, 10);
  await confirm("substation", 3, 10);
  await pick("roboport");
  await pinch(0.5);
  await pinch(0.55);
  await world(-5, 9, 350);
  await shot(page, "guide-roboport");
  await tool("clear");
  assert.equal(video, 0);
  assert.deepEqual(errors, []);
  console.log(
    "PASS station, signal and rolling stock ghost snapping, arm, power, roboport and zero video frames"
  );
  await page.close();
  await delay(420);
  page = await host.open(false, 1280, 760);
  watch(page);
  await login(page, host.code, "touch");
  const desktop = await touchDriver(page);
  await desktop.enter();
  await page.keyboard.press("o");
  await page.click(op("openTrain"));
  await train();
  await delay(530);
  await shot(page, "train-desktop");
  const adjust = async (x, y) => {
    for (let j = 0; j < 9; j++) {
      const v = await desktop.view(),
        dx = (v.x - x) * v.px - 240,
        dy = (v.y - y) * v.px;
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return;
      await page.mouse.move(390, v.cy);
      await page.mouse.down();
      await page.mouse.move(
        390 + Math.max(-240, Math.min(210, dx)),
        v.cy + Math.max(-170, Math.min(170, dy)),
        { steps: 7 }
      );
      await delay(150);
      await page.mouse.up();
      await delay(240);
    }
  };
  await adjust(9, 22);
  const send = async (x, y, key) => {
    const p = await desktop.point(x, y);
    await page.keyboard.down(key);
    await page.mouse.move(p.x, p.y);
    await delay(300);
    await page.mouse.click(p.x, p.y);
    await page.keyboard.up(key);
    await delay(460);
  };
  await send(11, 23, "Shift");
  await waitGame((s) => s.yard.stops === 2, "Shift-click adds a station");
  await send(9, 21, "Control");
  await waitGame((s) => !s.yard.manual, "Ctrl-click sends train to a rail");
  await train();
  await page.click(op("manual"));
  await waitGame((s) => s.yard.manual, "return to manual");
  await page.keyboard.press("Escape");
  await delay(400);
  assert(await page.locator("#shade").isHidden());
  assert.equal(video, 0);
  assert.deepEqual(errors, []);
  console.log("PASS desktop list, Shift-click, Ctrl-click, manual mode and Esc");
} catch (error) {
  console.error("recent requests", notes.slice(-12), "errors", errors.slice(-8));
  if (page && !page.isClosed()) await shot(page, "rail-ui-failure");
  throw error;
} finally {
  await host.stop();
}
