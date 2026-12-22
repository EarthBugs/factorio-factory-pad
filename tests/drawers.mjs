// Exercise real touch events on the innermost scrolling content, not the handle.
import { setup, login, assert, delay, fixture, shot, script } from "./support.mjs";
import { resetScenario } from "./scenario.mjs";
import { touchDriver } from "./touch.mjs";
assert(script);
const command = await resetScenario();
await command("METRICS");
const app = await setup();
const page = await app.open(true, 844, 390);
const { tap, drag, center, enter, tool, world, pinch } = await touchDriver(page);
const drawer = page.locator("#machineDrawer");
const settle = () => drawer.evaluate((el) => Promise.allSettled(el.getAnimations().map((a) => a.finished)));
async function bounds(selector) {
  await page.waitForSelector(selector);
  await settle();
  const rect = await page.locator(selector).boundingBox();
  assert(rect.width > 180 && rect.height > 26, selector + " " + JSON.stringify(rect));
  return rect;
}
async function stroke(selector, options = {}) {
  const b = await bounds(selector);
  const from = { x: b.x + Math.min(119, b.width * 0.3), y: b.y + Math.min(28, b.height * 0.5) };
  const to = { x: from.x + 130, y: from.y + 2 };
  const list = page.locator(selector);
  if (options.scroll) {
    await drag(to, from);
    const x = await list.evaluate((n) => n.scrollLeft);
    assert(x > 25, selector + " should scroll horizontally");
    await drag(from, { ...to, x: from.x + x });
    assert.equal(await list.evaluate((n) => n.scrollLeft), 0);
    assert.equal(await drawer.getAttribute("data-level"), "1");
  }
  if (options.vertical) {
    const a = { x: from.x, y: b.y + b.height - 22 };
    await drag(a, { x: a.x + 2, y: a.y - 82 });
    assert(await list.evaluate((n) => n.scrollTop > 60), "scroll list vertically: " + selector);
    assert.equal(await drawer.getAttribute("data-level"), "1");
  }
  await drag(from, to);
  await settle();
  if (options.full) {
    assert.equal(await drawer.getAttribute("data-level"), "1", selector + " full to middle");
    return;
  }
  assert(await drawer.isHidden(), selector + " right drag must dismiss");
  console.log("PASS right drag from", selector);
}
try {
  await login(page, app.code);
  await enter();
  await tap("#deckGrip", 260);
  for (const name of ["statistics", "research"]) {
    await tool(name);
    await page.waitForSelector(name === "research" ? ".techRow" : '[data-stat="iron-plate"]');
    await bounds("#overview .reportBody");
    await shot(page, name + "-landscape");
    const h = await center("#machineGrip");
    await page.touchscreen.tap(h.x, h.y);
    await settle();
    assert.equal(await drawer.getAttribute("data-level"), "2");
    await stroke(".reportBody", { full: true });
    await stroke(".reportBody", { vertical: name === "research" });
    assert(!(await fixture()).research, "swiping must not queue research");
    console.log("PASS", name, "landscape full to middle to closed");
  }
  await tap("#deckGrip", 260);
  await tap("#network");
  await stroke("#net .netTable");
  await tool("build");
  await page.waitForSelector("#items button");
  await stroke("#items", { scroll: true });
  await pinch(0.55);
  await delay(350);
  await world(-0.5, -5.5, 400);
  await tap('[data-slot="storage-2"]');
  await tap('[data-op="choose"]');
  await page.waitForFunction(
    () => document.querySelector(".pickGrid button") && !document.querySelector(".pickGrid p")
  );
  await stroke(".pickGrid", { scroll: true });
  await tool("menu");
  await stroke("#settings");
} catch (e) {
  await shot(page, "drawer-check-error");
  throw e;
} finally {
  await app.stop();
}
