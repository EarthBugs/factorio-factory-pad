// The headless game advances as fast as it can. Replay its genuine sampled
// stacks at the normal rate (60 ticks/sec) and inspect intermediate frames.
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
export async function replayBelts(land, frames, area) {
  const browser = await chromium.launch({ headless: true, args: ["--no-proxy-server"] });
  try {
    const page = await browser.newPage({
      viewport: { width: 844, height: 390 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/*", async (route) => {
      const path = new URL(route.request().url()).pathname.slice(1);
      if (!path)
        return route.fulfill({
          contentType: "text/html",
          body: "<!doctype html><meta name=viewport content='width=device-width'><style>body{margin:0;width:100vw;height:100vh;overflow:hidden}</style><canvas></canvas>",
        });
      if (!/^[a-z-]+\.js$/.test(path)) return route.abort();
      return route.fulfill({ contentType: "text/javascript", body: await readFile(resolve("web", path)) });
    });
    await page.goto("http://127.0.0.1:34970/");
    const result = await page.evaluate(
      async ({ land, frames, area, jitter }) => {
        const { MapView } = await import("./atlas.js");
        const stamps = [],
          errors = [],
          requests = [];
        const now = () => performance.now(),
          raf = () => new Promise((ok) => requestAnimationFrame(ok));
        const m = new MapView(
          document.querySelector("canvas"),
          (v) => requests.push(v),
          () => stamps.push(now()),
          (e) => errors.push(e)
        );
        m.camera = { x: 13.5, y: 0, px: 30 };
        m.active = true;
        m.scene = {
          remote: true,
          tick: frames[0].tick,
          pocket: 2,
          surface: frames[0].surface,
          item: "empty",
        };
        m.resize();
        clearTimeout(m.timer);
        await m.accept({ seq: m.seq, data: { ...land, seq: m.seq, beltVersion: 0, last: true } });
        clearTimeout(m.timer);
        m.belts.enabled = true;
        const flow = m.belts;
        const wake = flow.wake;
        flow.wake = () => {};
        flow.parts = [area];
        const send = async (d) => {
          const prior = flow.previous[0];
          flow.flight = { id: d.seq, page: 0, area, surface: d.surface, start: now(), prior };
          await flow.accept({ seq: d.seq, data: d });
        };
        await raf();
        const t = now();
        let stationary = 0,
          bends = 0,
          advanced = 0,
          samples = 0;
        const cadence = [];
        for (const d of frames) {
          const extra = jitter ? [0, 37, 0, 23, 3, 41, 0, 34][samples % 8] : 0;
          const due = t + ((d.tick - frames[0].tick) * 1000) / 60 + extra;
          if (due > t + 9000) break;
          while (now() < due - 6) await raf();
          await send(d);
          samples++;
          if (d.from && samples > 1) cadence.push(d.tick - frames[samples - 2].tick);
          for (const c of flow.cells.values())
            for (const item of c.items) {
              if (item.curve) bends++;
              if (c.x === 3 && c.y === -2 && !item.dx && !item.dy) stationary++;
              if (item.dx || item.dy) advanced++;
            }
        }
        await raf();
        const playing = stamps.filter((v) => v >= t);
        const intervals = playing
          .slice(1)
          .map((v, i) => v - playing[i])
          .sort((a, b) => a - b);
        const mid = (a) => a.sort((a, b) => a - b)[Math.floor(a.length * 0.5)];
        const before = flow.cells.size;
        // Simulate a late reply while a newer sample is in transit. Then
        // revoke all vision, restore it, zoom to chart and hide the map.
        flow.flight = { id: 9999 };
        await flow.accept({ seq: 9998, data: frames[0] });
        if (flow.cells.size !== before || flow.flight.id !== 9999) throw Error("old frame won");
        m.tiles.clear();
        flow.update({ near: true, beltVersion: 1 });
        if (flow.cells.size || flow.hold?.cells.size) throw Error("fog leaked stacks");
        await send(frames[0]);
        if (flow.cells.size) throw Error("stale items on unseen belts");
        flow.wake = wake;
        m.camera.px = 9.9;
        flow.change();
        const stopped = !flow.flight && !flow.enabled && !flow.timer;
        m.suspend();
        if (flow.cells.size || !stopped) throw Error("background timer");
        return {
          stamps: playing.length,
          jitter,
          gaps: intervals.filter((dt) => dt > 35).length,
          excessMs: Math.round(intervals.reduce((s, dt) => s + Math.max(0, dt - 24), 0)),
          frameMs: +mid(intervals).toFixed(1),
          p95: +intervals[Math.floor(0.95 * intervals.length)].toFixed(1),
          ticks: mid(cadence),
          advanced,
          bends,
          stationary,
          samples,
          before,
          errors,
        };
      },
      { land, frames, area, jitter: !!process.env.FP_BELT_JITTER }
    );
    console.log("60 UPS replay", result);
    assert.deepEqual(errors, []);
    assert.deepEqual(result.errors, []);
    assert(result.before > 100 && result.samples > 10);
    assert(result.advanced > 500 && result.bends > 0);
    assert.equal(result.stationary, result.samples * 6);
    assert(result.stamps > result.samples, "animated intermediate frames");
    console.log("PASS genuine animated frames, curved lanes, no drift, late replies, fog, chart, suspend");
  } finally {
    await browser.close();
  }
}
