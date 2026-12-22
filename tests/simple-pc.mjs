import { setup, login, assert, delay, fixture, shot, script } from "./support.mjs";
import { resetScenario } from "./scenario.mjs";
import { touchDriver } from "./touch.mjs";
assert(script);
await resetScenario();
const app = await setup();
const page = await app.open(false, 1280, 720);
const { enter, view, point } = await touchDriver(page);
let frames = 0;
const sent = [];
const recent = [];
page.on("websocket", (ws) => {
  ws.on("framereceived", ({ payload }) => {
    if (typeof payload !== "string") frames++;
    else {
      const msg = JSON.parse(payload);
      if (msg.type === "pocket" || msg.type === "notice")
        recent.push([msg.type, msg.request, msg.data?.total, msg.data?.error, msg.text]);
    }
  });
  ws.on("framesent", ({ payload }) => {
    if (typeof payload === "string") sent.push(JSON.parse(payload));
  });
});
const mouseAt = async (x, y, button = "left") => {
  const p = await point(x, y);
  await page.mouse.click(p.x, p.y, { button });
  await delay(180);
};
const count = async (n) =>
  page.waitForFunction((n) => document.querySelector("#draftInfo:enabled")?.innerText.endsWith(" " + n), n);
try {
  await page.waitForSelector("#login .choice");
  assert.equal(await page.locator("#login [data-mode=touch]").getAttribute("aria-pressed"), "true");
  assert(await page.getByText("串流模式", { exact: true }).isVisible());
  await shot(page, "pc-modes");
  await login(page, app.code, "touch");
  await enter();
  const before = await fixture();
  for (const [code, axis, sign] of [
    ["KeyW", "y", -1],
    ["KeyS", "y", 1],
    ["KeyA", "x", -1],
    ["KeyD", "x", 1],
  ]) {
    const prev = await view();
    await page.keyboard.down(code);
    await delay(230);
    await page.keyboard.up(code);
    await delay(80);
    const after = await view();
    assert((after[axis] - prev[axis]) * sign > 1, code);
    await delay(120);
    assert.deepEqual(await view(), after, "movement stops on key up");
  }
  await page.keyboard.down("KeyD");
  await delay(100);
  await page.evaluate(() => dispatchEvent(new Event("blur")));
  await delay(110);
  const idle = await view();
  await delay(180);
  assert.deepEqual(idle, await view());
  await page.keyboard.up("KeyD");
  await page.click("[data-do=fit]");
  await delay(230);
  const start = await view();
  await page.mouse.move(start.cx, start.cy);
  await page.mouse.down();
  await delay(530);
  await page.mouse.move(start.cx + 120, start.cy - 45, { steps: 8 });
  await page.mouse.up();
  await delay(160);
  const shifted = await view();
  assert(Math.abs((shifted.x - start.x) * start.px + 120) < 1);
  assert(Math.abs((shifted.y - start.y) * start.px - 45) < 1);
  assert(await page.locator("#draftBar").isHidden(), "even a slow left-drag pans");
  const q = await point(-2.5, -5.5);
  await page.mouse.move(q.x, q.y);
  await page.mouse.wheel(0, -120);
  await delay(240);
  const zoom = await view(),
    anchored = await point(-2.5, -5.5);
  assert(zoom.px > shifted.px && Math.hypot(q.x - anchored.x, q.y - anchored.y) < 1, "zoom around pointer");
  console.log("PASS PC simple WASD, blur, slow left-drag and pointer-anchored wheel");
  await mouseAt(-2.5, -5.5, "right");
  await count(1);
  assert.equal(await page.locator("#draftBar").getAttribute("data-mode"), "select");
  assert(await page.locator("#draftApply").isHidden());
  await mouseAt(-2.5, -5.5, "right");
  await count(0);
  await mouseAt(-2.5, -5.5);
  await count(1);
  await mouseAt(-0.5, -5.5);
  await count(2);
  await mouseAt(1.5, -5.5);
  await count(3);
  await mouseAt(-0.5, -5.5, "right");
  await count(2);
  await page.click('#draftChoices [data-choice="copy"]');
  await count(2);
  await page.click("#draftInfo");
  await page.waitForSelector("#details");
  await page.keyboard.press("Escape");
  await page.waitForSelector("#machineDrawer", { state: "hidden" });
  await shot(page, "pc-selection");
  assert(await page.locator("#draftBar").isVisible());
  await page.keyboard.press("Escape");
  await page.waitForSelector("#draftBar", { state: "hidden" });
  await page.click('[data-do="build"]');
  const stable = await view();
  await page.locator("#search").pressSequentially("wasd");
  assert.equal(await page.inputValue("#search"), "wasd");
  assert.deepEqual(await view(), stable);
  await page.keyboard.press("Escape");
  await page.waitForSelector("#machineDrawer", { state: "hidden" });
  await page.click('[data-do="clipboard"]');
  await page.click('[data-do="upgrade"]');
  await page.waitForFunction(() => document.querySelector("#tool").textContent.includes("升级"));
  await page.waitForSelector("#machineDrawer", { state: "hidden" });
  const a = await point(6.5, -7.5),
    b = await point(10.5, -3.5);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(b.x, b.y, { steps: 12 });
  await page.mouse.up({ button: "right" });
  await count(1);
  assert.equal(await page.locator("#draftBar").getAttribute("data-mode"), "upgrade");
  await page.keyboard.press("Escape");
  await delay(250);
  const after = await fixture();
  assert.deepEqual(after.physical, before.physical);
  assert.deepEqual(after.camera, before.camera);
  assert.equal(after.count, 0);
  assert.equal(after.marked, 0);
  assert.equal(frames, 0);
  assert(!sent.some((m) => ["key", "move", "up", "down", "video", "wheel"].includes(m.type)));
  console.log(
    "PASS right-click starts tile selection, left adds, right subtracts, Esc backs out, typing and tool box selection"
  );
  await page.click("header [data-do=menu]");
  await page.click("#switch");
  await page.waitForSelector("#returnSimple");
  await page.getByRole("heading", { name: "没有可串流的游戏窗口" }).waitFor();
  await shot(page, "pc-no-window");
  assert.equal(sent.filter((m) => m.type === "hello").at(-1).mode, "desktop");
  assert.equal(frames, 0, "headless game never captures the other Factorio instance");
  await page.click("#returnSimple");
  await enter();
  assert.equal(sent.filter((m) => m.type === "hello").at(-1).mode, "touch");
  await page.click("header [data-do=menu]");
  await page.click("#settings [data-do=leave]");
  await page.waitForSelector("#login");
  await login(page, app.code, "desktop");
  await page.getByRole("heading", { name: "没有可串流的游戏窗口" }).waitFor();
  console.log("PASS explicit mode choice, safe handling of headless game, and return to simple");
} catch (e) {
  console.log(recent.slice(-6), sent.filter((m) => ["action", "world", "pocket"].includes(m.type)).slice(-5));
  console.error(
    await page
      .locator("body")
      .innerText()
      .then((s) => s.slice(0, 360)),
    sent.filter((m) => m.type === "hello").map((m) => m.mode)
  );
  await shot(page, "pc-error");
  throw e;
} finally {
  await app.stop();
}
