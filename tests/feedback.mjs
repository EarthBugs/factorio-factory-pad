// Check the visible box against the projected tile, not only the selection data.
import { setup, login, assert, delay, fixture, shot, script } from "./support.mjs";
import { resetScenario } from "./scenario.mjs";
import { touchDriver } from "./touch.mjs";
assert(script);
await resetScenario();
const app = await setup(),
  page = await app.open(true, 390, 844);
const { point, view, enter, dispatch, pinch, drag } = await touchDriver(page);
const read = () =>
  page.evaluate(() => {
    const el = document.getElementById("feedback");
    const r = el.getBoundingClientRect();
    return {
      active: !el.hidden,
      kind: el.className,
      bounds: el.dataset.bounds,
      box: [r.x, r.y, r.width, r.height],
      color: getComputedStyle(el.firstElementChild).borderLeftColor,
      corners: el.children.length,
    };
  });
const inspect = async (x, y, expected, name, release = true) => {
  const p = await point(x, y),
    v = await view();
  await dispatch("touchStart", p);
  if (release) await dispatch("touchEnd");
  const actual = await read();
  try {
    assert(actual.active, JSON.stringify({ p, v, actual }));
    assert.equal(actual.kind, release ? "tap" : "waiting");
    assert.equal(actual.bounds, expected.join(","));
    assert.equal(actual.corners, 4);
    assert.equal(actual.color, "rgb(255, 223, 50)");
    const [a, b, w, h] = expected;
    const projected = [v.cx + (a - v.x) * v.px, v.cy + (b - v.y) * v.px, w * v.px, h * v.px];
    assert(
      actual.box.every((c, i) => Math.abs(c - projected[i]) < 0.25),
      JSON.stringify({ actual, projected, v })
    );
    if (name) await shot(page, name);
    return actual.box;
  } finally {
    if (!release) await dispatch("touchCancel");
  }
};
try {
  await login(page, app.code);
  await enter();
  const a = await inspect(-1.86, 2.1, [-2, 2, 1, 1]);
  const b = await inspect(-1.1, 2.88, [-2, 2, 1, 1]);
  assert.deepEqual(a, b, "touching different corners of a tile gives the same box");
  await inspect(-0.88, 2.7, [-1, 2, 1, 1]);
  await inspect(-0.5, -5.5, [-1, -6, 1, 1], null, false);
  await inspect(7.22, -4.24, [7, -7, 3, 3], "tap-machine", false);
  // The game reply and Playwright's polling interval can outlast the
  // animation. Time the actual visible interval in the browser instead.
  await page.evaluate(() => {
    const el = document.getElementById("feedback");
    let started;
    window.tapLifetime = new Promise((resolve) => {
      const observer = new MutationObserver(() => {
        if (!el.hidden && el.className === "tap") started ??= performance.now();
        if (started != null && el.hidden) {
          observer.disconnect();
          resolve(performance.now() - started);
        }
      });
      observer.observe(el, { attributes: true, attributeFilter: ["class", "hidden"] });
      setTimeout(() => {
        observer.disconnect();
        resolve(0);
      }, 2000);
    });
  });
  await inspect(8.11, -5.26, [7, -7, 3, 3]);
  await page.waitForSelector("#station .heading");
  const life = await page.evaluate(() => window.tapLifetime);
  assert(life >= 300, "opening a drawer hid the 320 ms animation after " + life + " ms");
  console.log("PASS tap highlight while opening the drawer", Math.round(life), "ms");
  await page.tap('#station [data-op="close"]');
  await delay(300);
  const v = await view();
  await drag({ x: v.cx, y: v.cy + 80 }, { x: v.cx + 47.5, y: v.cy + 139.75 });
  await pinch(1.63, -15, 12);
  await inspect(-2.15, -5.21, [-3, -6, 1, 1], "tap-chest", false);
  await pinch(1.75, 11, 18);
  await inspect(-2.12, -5.84, [-3, -6, 1, 1], "tap-zoom", false);
  await inspect(-1.08, -2.85, [-2, -3, 1, 1], "tap-grid");
  await delay(390);
  assert.equal((await read()).active, false);
  await pinch(0.14);
  assert.equal((await view()).layer, "chart");
  await inspect(-2.5, 2.5, [-3, 2, 1, 1]);
  await page.setViewportSize({ width: 844, height: 390 });
  await delay(400);
  await pinch(2.23, -17, 5);
  await inspect(1.8, 1.3, [1, 1, 1, 1]);
  assert.equal((await fixture()).count, 0);
  console.log(
    "PASS visible yellow corners on adjacent tiles, negative coordinates, 1x1 and 3x3, fractional pan, pinch, chart and landscape"
  );
} finally {
  await app.stop();
}
