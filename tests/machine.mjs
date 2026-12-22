import { setup, login, assert, delay, fixture, shot, waitGame, frame } from "./support.mjs";
import { resetScenario } from "./scenario.mjs";
import { touchDriver } from "./touch.mjs";

await resetScenario();
const side = 8.5;
const inspect = (fn, name) => waitGame((s) => s.machine && fn(s.machine), name);
const start = await fixture();
assert(
  start.machine && start.chest && start.density === 1 && start.chest.copper === 25,
  "Use the 1440 × 900 base pad-test scenario at standard density"
);
const app = await setup();
const page = await app.open(true, 844, 430);
const tap = async (selector) => {
  await page.tap(selector);
  await delay(350);
};
const at = async (x, y) => {
  const r = await page.locator("#screen").boundingBox();
  const s = await fixture();
  const p = { x: r.x + (x * r.width) / s.width, y: r.y + (y * r.height) / s.height };
  await page.touchscreen.tap(p.x, p.y);
  await delay(430);
};
const world = async (x, y) => {
  const s = await fixture();
  const scale = s.density * s.zoom * 32;
  await at(s.width / 2 + (x - s.camera.x) * scale, s.height / 2 + (y - s.camera.y) * scale);
};
try {
  await login(page, app.code);
  await page.waitForSelector("#screen[data-map=ready]");
  await tap('[data-do="menu"]');
  await tap('[data-do="video"]');
  await waitGame((s) => s.remote, "map ready");
  for (let i = 0; i < 5 && (await fixture()).zoom > 0.14; i++) await tap('[data-do="zoomOut"]');
  await delay(300);
  await shot(page, "machine-map");
  assert((await fixture()).zoom < 0.15);
  for (let i = 0; i < 14 && (await fixture()).zoom < 0.8; i++) await tap('[data-do="zoomIn"]');
  const zoomed = await fixture();
  assert(zoomed.zoom >= 0.8);
  await delay(300);
  await shot(page, "machine-world");
  await world(side, -5.5);
  await waitGame((s) => s.gui === 1, "open a new machine");
  await frame(page, "native-recipe");
  await shot(page, "machine-recipe");
  await at(600, 368);
  await at(584, 450);
  await shot(page, "machine-selected");
  await inspect((m) => m.recipe === "transport-belt", "choose the transport belt recipe");
  await tap('[data-panel="back"]');
  await waitGame((s) => s.gui === 0, "close recipe panel");
  // Wiring belongs to the touch map. The optional video toolbar is for
  // interacting with panels which have no touch equivalent.
  await tap('#watchTools [data-do="stopVideo"]');
  await page.waitForSelector("#screen[data-map=ready]");
  const touch = await touchDriver(page);
  await touch.pinch(0.62);
  for (const wire of ["red", "green"]) {
    await tap("#network");
    await tap('[data-net="' + wire + 'Wire"]');
    await waitGame((s) => s.stack === wire + "-wire", "pick " + wire + " wire");
    await touch.world(side, -5.5);
    await touch.world(1.5, -5.5);
    await shot(page, "machine-wire-" + wire);
    await tap('[data-do="clear"]');
    await waitGame((s) => !s.stack, "put the wire away");
    await inspect((m) => m[wire] === 1, "connect the " + wire + " wire");
  }
  await tap('[data-do="menu"]');
  await tap('[data-do="video"]');
  await page.waitForSelector("#watchTools");
  await world(side, -5.5);
  const opened = await waitGame((s) => s.gui !== 0, "open assembling machine");
  console.log("Machine UI type", opened.gui);
  await frame(page, "native-machine");
  await shot(page, "machine-panel");
  await page.setViewportSize({ width: 390, height: 844 });
  await delay(400);
  await shot(page, "machine-panel-portrait");
  await page.setViewportSize({ width: 844, height: 430 });
  await delay(400);
  await at(1002, 296);
  await inspect((m) => m.enabled, "enable circuit control");
  await at(1092, 323);
  await tap('[data-panel="number"]');
  await page.locator("#digits button", { hasText: "4" }).tap();
  await page.locator("#digits button", { hasText: "2" }).tap();
  await shot(page, "machine-keypad");
  await tap("#writeValue");
  await tap('[data-do="fit"]');
  await shot(page, "machine-constants");
  await frame(page, "native-constants");
  await at(1350, 720);
  await tap('[data-do="fit"]');
  await shot(page, "machine-written");
  await inspect((m) => m.value === 42, "write 42");
  await at(485, 303);
  await shot(page, "machine-items");
  await at(349, 387);
  await waitGame((s) => s.holding === "iron-plate", "select iron plate from the native panel");
  await at(675, 459);
  await tap('[data-panel="clear"]');
  await shot(page, "machine-request");
  await inspect((m) => m.iron === 100, "request a stack of 100 iron plates");
  await frame(page, "native-request");
  await at(1011, 323);
  await tap('[data-do="fit"]');
  await shot(page, "machine-signal");
  await frame(page, "native-signal");
  await at(1138, 51);
  await at(1029, 220);
  await tap('[data-do="fit"]');
  await shot(page, "machine-programmed");
  await inspect((m) => m.signal === "iron-plate" && m.value === 42, "select iron plate as the signal");
  await tap('[data-panel="right"]');
  await at(675, 459);
  await shot(page, "machine-slot-right");
  await inspect((m) => m.iron === 0, "cancel the request with right click");
  assert.equal(await page.locator('[data-panel="right"]').getAttribute("aria-pressed"), "false");
  await tap('[data-panel="back"]');
  await waitGame((s) => s.gui === 0, "return to map");
  await world(side, -5.5);
  await waitGame((s) => s.gui === 1, "reopen machine and inspect condition");
  await shot(page, "machine-reopened");
  await inspect(
    (m) =>
      m.enabled &&
      m.recipe === "transport-belt" &&
      m.signal === "iron-plate" &&
      m.comparator === "<" &&
      m.value === 42 &&
      m.iron === 0 &&
      m.red === 1 &&
      m.green === 1,
    "verify machine settings after reopening"
  );
  await tap('[data-panel="back"]');
  await waitGame((s) => s.gui === 0, "close the machine");
  await world(-0.5, -5.5);
  await waitGame((s) => s.gui === 1, "open a chest with real items");
  await shot(page, "machine-chest");
  await frame(page, "native-chest");
  await at(748, 432);
  await shot(page, "machine-withdraw");
  await waitGame(
    (s) => s.chest.copper === 25 && s.chest.removing,
    "request removal of the copper without teleporting items"
  );
  await tap('[data-panel="back"]');
  await waitGame(
    (s) => s.gui === 0 && s.remote && s.physical.x === 0 && s.physical.y === 0,
    "leave the machine without moving the player"
  );
  console.log("MACHINE PASS");
} catch (e) {
  await shot(page, "machine-error");
  throw e;
} finally {
  await app.stop();
}
