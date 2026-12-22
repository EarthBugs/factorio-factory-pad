// Reproduce the busiest detailed zoom levels in isolation. All browser
// requests are fulfilled in memory. No game, sockets, profile or save needed.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const { chromium } = createRequire(import.meta.url)(process.env.FP_PLAYWRIGHT || "playwright-core");
const source = process.env.FP_MAP_WEB || "web";
const browser = await chromium.launch({ headless: true, args: ["--no-proxy-server"] });
try {
  for (const [width, height, dpr] of [
    [844, 390, 2],
    [1440, 900, 1],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", async (route) => {
      const path = new URL(route.request().url()).pathname.slice(1);
      if (!path)
        return route.fulfill({
          contentType: "text/html",
          body: "<!DOCTYPE html><style>body{margin:0;width:100vw;height:100vh;overflow:hidden}</style><canvas></canvas>",
        });
      if (!/^[\w-]+\.js$/.test(path)) return route.abort();
      return route.fulfill({ contentType: "text/javascript", body: await readFile(resolve(source, path)) });
    });
    await page.goto("http://127.0.0.1:34970/");
    const stats = await page.evaluate(async () => {
      const { MapView } = await import("./atlas.js");
      const canvas = document.querySelector("canvas");
      const map = new MapView(
        canvas,
        () => {},
        () => {},
        (message) => {
          throw Error(message);
        }
      );
      map.active = true;
      map.scene = { tick: 500, remote: true, pocket: 2, surface: "test", item: "empty" };
      map.camera = { x: 0, y: 0, px: 10.75 };
      map.resize();
      clearTimeout(map.timer);
      cancelAnimationFrame(map.paintFrame);
      map.paintFrame = 0;
      const types = [
        ["transport-belt", "transport-belt", 1, 1],
        ["assembling-machine-2", "assembling-machine", 3, 3],
        ["fast-inserter", "inserter", 1, 1],
        ["iron-ore", "resource", 1, 1],
        ["steel-chest", "container", 1, 1],
        ["pipe", "pipe", 1, 1],
        ["small-electric-pole", "electric-pole", 1, 1],
        ["express-transport-belt", "transport-belt", 1, 1],
      ];
      const bitmap = document.createElement("canvas");
      bitmap.width = bitmap.height = 512;
      const bg = bitmap.getContext("2d");
      bg.fillStyle = "#75694b";
      bg.fillRect(0, 0, 512, 512);
      // Every 8x8 block has three belt lanes, an ore patch and a workshop.
      function chunk(x, y) {
        const objects = [],
          wires = [];
        const add = (id, dx, dy, dir = 0, flags = 0) => {
          const o = [id, dx * 64 + 32, dy * 64 + 32, dir, flags];
          if (id === 6) o.push({ mask: 10 });
          if (id === 3) o.push({ arm: [0, dir ? 64 : -64] });
          objects.push(o);
        };
        for (let a = 0; a < 32; a += 8)
          for (let b = 0; b < 32; b += 8) {
            for (let i = 0; i < 8; i++) {
              add(1, a + i, b, 4);
              add(8, a + i, b + 1, 12);
              add(1, a + i, b + 7, 4);
              if (i < 4) add(6, a + 3 + i, b + 3);
            }
            for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) add(4, a + 4 + i, b + 4 + j);
            add(2, a + 1, b + 4, 0, 4);
            add(3, a, b + 2, 0, 4);
            add(3, a + 2, b + 2, 0, 4);
            add(3, a + 1, b + 6, 8, 4);
            add(5, a + 3, b + 2, 0, 1);
            add(5, a + 5, b + 2, 0, 2);
            add(7, a + 7, b + 2);
            const wx = x * 32 + a + 7.5,
              wy = y * 32 + b + 2.5;
            wires.push([wx, wy, wx + 8, wy, 1]);
          }
        return { live: true, bitmap, x, y, types: types.map((t) => t.slice()), objects, wires };
      }
      for (let y = -4; y < 4; y++) for (let x = -5; x < 5; x++) map.tiles.set(x + "," + y, chunk(x, y));
      map.ready = true;
      const raf = () => new Promise((ok) => requestAnimationFrame(ok));
      const report = {};
      const measure = (times) => {
        times.sort((a, b) => a - b);
        const pick = (p) => +times[Math.floor(times.length * p)].toFixed(2);
        return [pick(0.5), pick(0.95)];
      };
      for (const mode of ["pan", "pinch", "still"]) {
        const elapsed = [],
          frames = [];
        const n = mode === "still" ? 10 : 24;
        let last;
        for (let i = -3; i <= n; i++) {
          await raf();
          const t = performance.now();
          if (mode === "pan") map.camera.x += 0.24;
          if (mode === "pinch") map.camera.px = 10.05 + (3.4 * (1 - Math.cos((i * Math.PI) / 12))) / 2;
          if (i > 0) frames.push(t - last);
          last = t;
          map.draw();
          if (i >= 0 && i < n) elapsed.push(performance.now() - t);
        }
        report[mode] = { js: measure(elapsed), raf: measure(frames) };
      }
      report.layer = canvas.dataset.layer;
      report.inView = Math.round(
        ((innerWidth * innerHeight) / 10.75 ** 2) * (chunk(0, 0).objects.length / 1024)
      );
      // Keep a hardware-independent regression check as well. Comparing
      // raw milliseconds across different devices would be unreliable.
      const drawImage = map.g.drawImage.bind(map.g);
      report.blits = 0;
      map.g.drawImage = (...args) => {
        report.blits++;
        drawImage(...args);
      };
      map.camera.px = 10.75;
      map.draw();
      map.g.drawImage = drawImage;
      const sample = map.g.getImageData(0, 0, 120, 120);
      report.colors = new Set(new Uint32Array(sample.data.buffer)).size;
      map.clear();
      return report;
    });
    console.log(width + "x" + height + "@" + dpr, "[median, p95] ms", JSON.stringify(stats));
    assert.equal(stats.layer, "detail");
    assert(stats.colors > 100);
    if (!process.env.FP_MAP_WEB) {
      assert(stats.blits < stats.inView * 0.7, "repeated map objects should share short rows");
      if (width === 844) await checkLayers(page);
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
}

async function checkLayers(page) {
  const timings = await page.evaluate(async () => {
    const { MapView } = await import("./atlas.js");
    const canvas = document.querySelector("canvas");
    const fail = (message) => {
      throw Error(message);
    };
    const map = new MapView(
      canvas,
      () => {},
      () => {},
      fail
    );
    const settled = () => {
      clearTimeout(map.timer);
      cancelAnimationFrame(map.paintFrame);
      map.paintFrame = 0;
    };
    const pack = async (bytes) => {
      const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate"));
      return btoa(String.fromCharCode(...new Uint8Array(await new Response(stream).arrayBuffer())));
    };
    const land = { types: ["grass-1"], cells: await pack(new Uint8Array(1024).fill(1)) };
    const chart = await pack(new Uint8Array(2048).fill(0xab));
    const types = [
      ["transport-belt", "transport-belt", 1, 1],
      ["construction-robot", "construction-robot", 1, 1],
      ["inserter", "inserter", 1, 1],
      ["steel-chest", "container", 1, 1],
      ["pipe", "pipe", 1, 1],
    ];
    const packed = (bend) =>
      pack(
        JSON.stringify({
          types,
          objects: [
            [1, 320, 640, 0, 0, { bend }],
            [2, 640, 640, 0, 0, { angle: 0.125 }],
            [3, 960, 640, 0, 0, { arm: [0, 192] }],
            [4, 1280, 640, 0, 0, { alt: [["iron-plate", "item", 3]] }],
            [5, 1600, 640, 0, 0, { mask: bend < 0 ? 5 : 10 }],
          ],
          wires: [],
        })
      );
    const left = await packed(-1),
      right = await packed(1);
    const digest = (x, y) => {
      const p = map.pixel(x, y);
      const data = map.g.getImageData(
        Math.round(p.x * map.dpr) - 7,
        Math.round(p.y * map.dpr) - 7,
        14,
        14
      ).data;
      let n = 0;
      for (const channel of data) n = (Math.imul(n, 31) + channel) | 0;
      return n;
    };
    const packet = (chunks, near = true, page = 0) => ({
      seq: map.seq,
      data: { seq: map.seq, near, page, last: true, chunks },
    });
    const deliver = async (chunks, near = true, page = 0, expectedPaint = true) => {
      const start = performance.now();
      await map.accept(packet(chunks, near, page));
      const elapsed = performance.now() - start;
      if (!!map.paintFrame !== expectedPaint) fail("incorrect page paint scheduling");
      settled();
      map.draw();
      return +elapsed.toFixed(2);
    };
    map.active = true;
    map.scene = { tick: 500, remote: true, pocket: 2, surface: "test", item: "empty" };
    map.camera = { x: 16, y: 16, px: 11.75 };
    map.resize();
    settled();
    const group = Array.from({ length: 4 }, (_, x) => ({ x, y: 0, live: true, land, packed: left }));
    const cold = await deliver(structuredClone(group));
    const old = map.tiles.get("0,0");
    const warm = await deliver(structuredClone(group), true, 1, false);
    if (old !== map.tiles.get("0,0")) fail("identical compressed page was decoded twice");
    // When comparing two belt shapes hold the tread at the same phase.
    const now = performance.now();
    Object.defineProperty(performance, "now", { value: () => now });
    map.draw();
    const originalPipe = digest(25, 10),
      originalBelt = digest(5, 10),
      empty = digest(10, 10),
      noAlt = digest(20, 10);
    const oldHand = digest(15, 13),
      newHand = digest(18, 10);
    map.robots = map.alt = true;
    map.draw();
    if (empty === digest(10, 10) || noAlt === digest(20, 10)) fail("robot or Alt overlay failed to appear");
    map.robots = map.alt = false;
    map.draw();
    if (empty !== digest(10, 10) || noAlt !== digest(20, 10)) fail("robot or Alt overlay persisted");
    const changed = [{ x: 0, y: 0, live: true, packed: right }];
    const stale = map.accept(packet(structuredClone(changed)));
    map.seq++;
    await stale;
    if (old !== map.tiles.get("0,0")) fail("stale data replaced the current map");
    await deliver(structuredClone(changed));
    if (old.bitmap !== map.tiles.get("0,0").bitmap) fail("unchanged terrain was rebuilt");
    if (originalPipe === digest(25, 10) || originalBelt === digest(5, 10)) fail("incorrect cached shape");
    await deliver([{ x: 0, y: 0, live: true, types, objects: [[3, 960, 640, 0, 0, { arm: [192, 0] }]] }]);
    if (oldHand === digest(15, 13) || newHand === digest(18, 10)) fail("long inserter was clipped or stale");
    map.camera.px = 17.25;
    map.draw();
    const atHighDpi = digest(18, 10);
    const pixelsAtHighDpi = map.sprites.pixels;
    map.camera.px = 34;
    map.draw();
    if (map.sprites.pixels !== pixelsAtHighDpi) fail("high zoom must use original vector paths");
    map.camera.px = 17.25;
    map.draw();
    if (atHighDpi !== digest(18, 10)) fail("incorrect high-DPI sprite after zooming back");
    const detailed = map.tiles.get("0,0");
    map.camera.px = 9.95;
    const coarse = (state) => [{ x: 0, y: 0, chart, marks: [[640, 640, state, false]] }];
    await deliver(coarse("red"), false);
    const red = digest(10, 10);
    await deliver(coarse("green"), false, 1);
    if (red === digest(10, 10)) fail("stale chart signal");
    if (map.tiles.get("0,0") !== detailed) fail("chart data replaced details");
    map.camera.px = 10;
    map.draw();
    if (canvas.dataset.layer !== "detail") fail("detail threshold changed");
    await deliver(coarse("red"), true);
    if (map.tiles.has("0,0")) fail("lost vision still exposes entities");
    await deliver([{ x: 0, y: 0 }]);
    if (map.charts.has("0,0")) fail("uncharted chunk was not removed");
    const unique = Array.from({ length: 240 }, (_, i) => ["mod-chest-" + i, "container", 3, 3]);
    const objects = unique.map((_, i) => [i + 1, (i % 16) * 120, Math.floor(i / 16) * 120, 0, 0]);
    await deliver([{ x: 0, y: 0, live: true, types: unique, objects, land }]);
    const pixels = Array.from(map.sprites.images.values()).reduce(
      (n, v) => n + v.canvas.width * v.canvas.height,
      0
    );
    if (!pixels || pixels > 1024 * 1024 || pixels !== map.sprites.pixels) fail("invalid sprite cache size");
    map.clear();
    if (map.sprites.images.size || map.tiles.size || map.charts.size) fail("surface cache was not cleared");
    return { coldFourChunks: cold, repeatFourChunks: warm };
  });
  console.log("PASS shape, Alt, robots, stale packets, chart, fog, cache limit", timings);
}
