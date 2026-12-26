import { delay, assert } from "./support.mjs";

// Dispatch real multi-pointer events. Read the viewport in CSS pixels because
// the phone camera has a scale and center independent of Factorio's window.
export async function touchDriver(page) {
  const cdp = await page.context().newCDPSession(page);
  const dispatch = async (type, ...points) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: points.map(({ x, y }, i) => ({ x, y, id: i + 1 })),
    });
  const center = async (q) => {
    const r = await page.locator(q).boundingBox();
    assert(r, q + " must be visible");
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  };
  const view = () =>
    page.locator("#screen").evaluate((el) => {
      const [x, y, px] = el.dataset.eye.split(",").map(Number);
      const r = el.getBoundingClientRect();
      return {
        x,
        y,
        px,
        cx: r.x + r.width / 2,
        cy: r.y + r.height / 2,
        width: r.width,
        height: r.height,
        layer: el.dataset.layer,
      };
    });
  const point = async (x, y) => {
    const v = await view();
    const dx = (x - v.x) * v.px,
      dy = (y - v.y) * v.px;
    assert(
      Math.abs(dx) < v.width / 2 && Math.abs(dy) < v.height / 2,
      "off-screen world point " + [x, y] + " in " + JSON.stringify(v)
    );
    return { x: v.cx + dx, y: v.cy + dy };
  };
  const world = async (x, y, ms = 260) => {
    const p = await point(x, y);
    await page.touchscreen.tap(p.x, p.y);
    await delay(ms);
  };
  const tap = async (q, ms = 180) => {
    await page.tap(q);
    await delay(ms);
  };
  const tool = async (id) => {
    if (["copy", "cut", "paste", "upgrade", "plans", "remove", "library"].includes(id))
      await tap('#tools [data-do="clipboard"]', 55);
    await tap('[data-do="' + id + '"]:visible');
  };
  const drag = async (a, b, { hold = 0, rest = 100, steps = 8, after = 240 } = {}) => {
    await dispatch("touchStart", a);
    if (hold) await delay(hold);
    for (let i = 1; i <= steps; i++) {
      await dispatch("touchMove", { x: a.x + ((b.x - a.x) * i) / steps, y: a.y + ((b.y - a.y) * i) / steps });
      await delay(12);
    }
    await delay(rest);
    await dispatch("touchEnd");
    await delay(after);
  };
  const pull = async (q, x, y, opts) => {
    const p = await center(q);
    await drag(p, { x: p.x + x, y: p.y + y }, opts);
  };
  const pinch = async (ratio, dx = 0, dy = 0, oy = 0) => {
    const v = await view();
    const half = Math.min(104, (v.width * 0.34) / Math.max(1, ratio));
    const ends = (n, u) => [-1, 1].map((i) => ({ x: v.cx + dx * u + half * i * n, y: v.cy + oy + dy * u }));
    await dispatch("touchStart", ...ends(1, 0));
    for (let i = 1; i <= 8; i++) {
      await dispatch("touchMove", ...ends(1 + ((ratio - 1) * i) / 8, i / 8));
      await delay(15);
    }
    await dispatch("touchEnd");
    await delay(280);
  };
  const enter = async () => {
    await page.waitForSelector("#screen[data-map=ready]", { timeout: 12000 });
    await page.waitForSelector("#cover", { state: "hidden" });
    assert.equal(await page.locator('#enterMap:visible,[data-do="map"]:visible').count(), 0);
    assert(!["角色视图", "Character"].includes(await page.locator("#tool").textContent()));
    await delay(260);
  };
  return { dispatch, center, view, point, world, tap, tool, drag, pull, pinch, enter };
}
