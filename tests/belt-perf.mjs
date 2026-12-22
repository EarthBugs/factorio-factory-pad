// Repeatable browser + packaged host + real disposable Factorio scenario.
// WebSocket traffic is paced in each direction. PPS is a conservative budget,
// not a claim that ICMP and the browser's TCP connection have the same limit.
import { setup, assert, delay, waitGame, shot, fixture, script } from "./support.mjs";
import { resetScenario } from "./scenario.mjs";
import { touchDriver } from "./touch.mjs";
import { paceConnection } from "./belt-link.mjs";
const baseline = process.argv.includes("--baseline"),
  quick = process.argv.includes("--quick");
const pps = Number(process.env.FP_BELT_PPS || 0);
const cold = process.env.FP_BELT_COLD === "1";
const cpu = Number(process.env.FP_BELT_CPU || 1);
const rtt = Number(process.env.FP_BELT_RTT || 10);
const down = Number(process.env.FP_BELT_DOWN || 5000000),
  up = Number(process.env.FP_BELT_UP || 1000000);
assert(script && process.env.FP_FIXTURE && Number(process.env.FP_GAME_PORT) !== 34871);
const run = await resetScenario();
await run("BELTS");
const bus = await waitGame((s) => s.belts > 950, "isolated two-lane bus");
const app = await setup();
try {
  const errors = [];
  const page = await app.browser.newPage({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
    locale: "zh-CN",
  });
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") console.log(m.text().slice(0, 140));
  });
  page.setDefaultTimeout(cold ? 23000 : 9500);
  await paceConnection(page, { down, up, pps, rtt, cold });
  await page.goto(app.url);
  await page.evaluate(async () => {
    const { MapView } = await import("./atlas.js");
    const draw = MapView.prototype.draw;
    MapView.prototype.draw = function () {
      window.view = this;
      const t = performance.now();
      draw.call(this);
      if (window.costs) window.costs.push(performance.now() - t);
    };
    window.focusMap = (x, y, px) => {
      Object.assign(window.view.camera, { x, y, px });
      window.view.moved();
    };
  });
  await page.fill("#code", app.code);
  await page.tap("#join");
  const driver = await touchDriver(page);
  await driver.enter();
  const ms = () => page.evaluate(() => Math.round(performance.now()));
  const mapMs = await ms();
  await page.evaluate(() => focusMap(0, 0, 29));
  if (cold) {
    await delay(52);
    const where = await driver.point(-8.5, -5.5);
    await page.touchscreen.tap(where.x, where.y);
    await page.waitForFunction(() => window.lag.length > 0);
    console.log(
      "cold tap ms",
      await page.evaluate(() => ({
        tap: lag.splice(0),
        large: queueTrace.filter((a) => a[2] >= 3).slice(0, 14),
      }))
    );
    await page.tap('#station [data-op="close"]');
    await delay(510);
  }
  await delay(1400);
  if (!baseline)
    await page.waitForFunction(
      () => window.belts.some((v) => v[1] > 400) && window.view.belts.cells.size > 90
    );
  if (cold)
    console.log(
      "cold start",
      mapMs,
      "ms to map",
      await ms(),
      "ms incl settle",
      await page.evaluate(() => ({
        rx: traffic.rx,
        first: belts[0],
        slow: queueTrace.filter((a) => a[3] > 200).slice(-6),
      }))
    );
  console.log("bus", bus.belts, "belts", { down, up, rtt, pps, baseline, cpu });
  if (cpu > 1) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpu });
  }
  await page.evaluate(() => {
    window.shaped = true;
    window.t0 = performance.now();
    window.before = { ...traffic };
  });
  if (!baseline) {
    await delay(480);
    await shot(page, "belt-bus");
  }
  for (const [px, phase] of [
    [29, "pan"],
    [29, "pinch"],
    [14, "pan"],
    [11, "pan"],
  ]) {
    await page.evaluate((px) => focusMap(0, 0, px), px);
    await delay(pps ? 1200 : 590);
    const result = await page.evaluate(
      async ({ px, phase, n }) => {
        const raf = () => new Promise((r) => requestAnimationFrame(r));
        const times = [],
          latency = [];
        const view = window.view;
        window.costs = [];
        const tick = performance.now(),
          start = { ...traffic };
        let last = 0;
        for (let i = 0; i <= n; i++) {
          await raf();
          const t = performance.now();
          if (i) times.push(t - last);
          last = t;
          if (phase === "pan") view.camera.x = Math.sin(i * 0.073) * 3.85;
          else view.camera.px = px * (1 + 0.25 * Math.sin(i * 0.09));
          view.moved();
          const wait = t;
          requestAnimationFrame(() => latency.push(performance.now() - wait));
        }
        const elapsed = performance.now() - tick;
        const quant = (a, f) => +(a.slice().sort((a, b) => a - b)[Math.floor(a.length * f)] || 0).toFixed(1);
        const pair = (a) => [quant(a, 0.5), quant(a, 0.95)];
        const result = {
          px,
          phase,
          fps: +((n * 1000) / times.reduce((a, b) => a + b, 0)).toFixed(1),
          frame: pair(times),
          panResponse: pair(latency),
          draw: pair(window.costs),
          long: times.filter((v) => v > 34).length,
          downKiB: +(((traffic.rx - start.rx) * 1000) / elapsed / 1024).toFixed(1),
          beltReq: traffic.items - start.items,
          viewReq: traffic.maps - start.maps,
        };
        window.costs = null;
        return result;
      },
      { px, phase, n: quick ? 46 : 112 }
    );
    console.log("viewport", JSON.stringify(result));
  }
  await page.evaluate(() => focusMap(4, -3, 29));
  await delay(pps ? 2300 : 900);
  for (let i = 0; i < (quick ? 8 : 22); i++) {
    const where = await driver.point(i % 2 ? -2.5 : -8.5, -5.5);
    await page.touchscreen.tap(where.x, where.y);
    try {
      await page.waitForFunction((i) => window.lag.length > i, i, { timeout: 2800 });
    } catch (e) {
      console.log(
        "tap failed",
        i,
        where,
        await page.evaluate(
          ({ x, y }) => [
            document.elementFromPoint(x, y)?.outerHTML.slice(0, 135),
            window.lag.slice(-2),
            window.traffic,
            window.belts.slice(-1),
          ],
          where
        )
      );
      throw e;
    }
    await delay(i === 0 ? 420 : 85 + 13 * (i % 5));
  }
  const stats = await page.evaluate(() => {
    const changes = {};
    const seconds = (performance.now() - window.t0) / 1000;
    for (const k in traffic) changes[k] = traffic[k] - window.before[k];
    return {
      changes,
      seconds,
      lag: window.lag,
      frames: window.belts.filter((v) => v[0] > window.t0),
      queue: window.queueTrace,
      video: traffic.video,
      largest: traffic.largest,
    };
  });
  if (process.env.FP_TRACE) {
    console.log(
      "taps",
      stats.lag.map((a) => Math.round(a[1]))
    );
    console.log("big", stats.queue.filter((v) => v[2] > 3 || v[1] === "icons").slice(-8));
    console.log("queue tail", stats.queue.filter((v) => v[3] > 30).slice(-18));
  }
  const quant = (a, f) => +(a.slice().sort((a, b) => a - b)[Math.floor(a.length * f)] || 0).toFixed(1);
  const median = (a) => quant(a, 0.5),
    pair = (a) => [median(a), quant(a, 0.95)];
  const rate = (k) => +(stats.changes[k] / stats.seconds).toFixed(1);
  console.log(
    "tap-to-drawer",
    JSON.stringify({
      samples: stats.lag.length,
      response: pair(stats.lag.map((x) => x[0])),
      raf: pair(stats.lag.map((x) => x[1])),
      incomingBps: rate("rx"),
      outgoingBps: rate("tx"),
      estimatedDownPps: rate("pr"),
      estimatedUpPps: rate("pt"),
      beltsBps: rate("bytes"),
      maxBeltPacket: stats.largest,
      items: pair(stats.frames.map((x) => x[1])),
      snapshots: stats.frames.length,
      video: stats.video,
      icons: stats.changes.icons,
    })
  );
  assert.equal(stats.video, 0);
  for (let i = 0; i < stats.lag.length; i++)
    assert.equal(stats.lag[i][2], i % 2 ? "steel-chest" : "assembling-machine-2");
  assert.deepEqual((await fixture()).physical, bus.physical);
  assert.deepEqual(errors, []);
  if (!baseline) {
    assert(stats.frames.length > 2);
    assert(stats.largest < 53000);
    const originals = await page.evaluate(
      () => [...view.belts.sprites.values()].filter((s) => s.original).length
    );
    assert(originals >= 2, "expected to render the installed game's item icons");
    console.log("local game icons on belt", originals);
    await page.evaluate(() => focusMap(4, -3, 7));
    await delay(220);
    const stopped = await page.evaluate(() => traffic.items);
    await delay(600);
    assert(
      await page.evaluate((n) => traffic.items === n && !view.belts.cells.size && !view.belts.flight, stopped)
    );
    await page.evaluate(() => focusMap(4, -3, 29));
    await page.waitForFunction(() => view.belts.cells.size > 90);
    console.log("PASS stopped at chart zoom and resumed with live stacks");
  }
} finally {
  await app.stop();
}
