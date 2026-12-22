// Standalone Chromium regression for transport geometry and map art.
// --preview also writes full-size, individual map views under agent/temp.
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const { chromium } = createRequire(import.meta.url)(process.env.FP_PLAYWRIGHT || "playwright-core");
const previews = process.argv.includes("--preview");
const dir = resolve("agent", "temp", "transport-art");
const browser = await chromium.launch({ headless: true, args: ["--no-proxy-server"] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 768 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", async (route) => {
    const path = new URL(route.request().url()).pathname.slice(1);
    if (!path)
      return route.fulfill({
        contentType: "text/html",
        body: "<!DOCTYPE html><style>body{margin:0;width:100vw;height:100vh;overflow:hidden}</style><canvas></canvas>",
      });
    if (!/^[\w-]+\.js$/.test(path)) return route.abort();
    return route.fulfill({ contentType: "text/javascript", body: await readFile(resolve("web", path)) });
  });
  await page.goto("http://127.0.0.1:34971/");
  const checks = await page.evaluate(async () => {
    const { MapView, object } = await import("./atlas.js");
    const { railGeometry, transportLayer, wireAnchor } = await import("./transport.js");
    const check = (value, msg) => {
      if (!value) throw Error(msg);
    };
    const canvas = document.querySelector("canvas");
    const map = new MapView(
      canvas,
      () => {},
      () => {},
      (message) => {
        throw Error(message);
      }
    );
    map.active = map.ready = map.robots = true;
    map.scene = { tick: 500, remote: true, surface: "test", item: "empty" };
    map.camera = { x: 0, y: 0, px: 32 };
    map.resize();
    clearTimeout(map.timer);
    cancelAnimationFrame(map.paintFrame);
    map.paintFrame = 0;
    Object.defineProperty(performance, "now", { value: () => 530 });
    async function chunk(x, y) {
      const raw = new Uint8Array(1024);
      for (let i = 0; i < 32; i++)
        for (let j = 0; j < 32; j++) {
          const X = x * 32 + i + 0.5,
            Y = y * 32 + j + 0.5;
          const water = ((X + 13.5) / 4.3) ** 2 + ((Y - 8.5) / 5.6) ** 2 < 1;
          raw[j * 32 + i] = water ? 1 : X >= -9 && X <= 14 && Y >= 0 && Y <= 14 ? 2 : 3;
        }
      const compressed = new Blob([raw]).stream().pipeThrough(new CompressionStream("deflate"));
      const cells = btoa(
        String.fromCharCode(...new Uint8Array(await new Response(compressed).arrayBuffer()))
      );
      return {
        live: true,
        land: { types: ["water", "concrete", "grass-2"], cells },
        x,
        y,
        types: [],
        objects: [],
        wires: [],
      };
    }
    const jobs = [];
    for (let y = -2; y <= 1; y++) for (let x = -2; x <= 1; x++) jobs.push(chunk(x, y));
    const chunks = await Promise.all(jobs);
    await map.accept({ seq: map.seq, data: { seq: map.seq, last: true, near: true, chunks } });
    clearTimeout(map.timer);
    cancelAnimationFrame(map.paintFrame);
    map.paintFrame = 0;
    check(map.tiles.size === chunks.length, "terrain not loaded");
    const at = (x, y) => map.tiles.get(Math.floor(x / 32) + "," + Math.floor(y / 32));
    function add(id, x, y, d = 0, meta = {}, w = 1, h = w, kind = id, flags = 0) {
      const c = at(x, y);
      let i = c.types.findIndex((t) => t[0] === id);
      if (i < 0) i = c.types.push([id, kind, w, h]) - 1;
      c.objects.push([i + 1, (x - c.x * 32) * 64, (y - c.y * 32) * 64, d, flags, meta]);
    }
    // A complete quarter turn using both modern curve types. Each end
    // coordinate and tangent must coincide, with either path direction.
    let end = [-19 * 32, 8 * 32, 1, 0];
    for (const [type, x, y, d, reverse] of [
      ["a", -19, 6, 2, false],
      ["b", -17, 1, 2, false],
      ["b", -13, -3, 12, true],
      ["a", -8, -5, 12, true],
    ]) {
      const kind = "curved-rail-" + type;
      const { sample } = railGeometry(kind, d);
      const point = (t) => {
        const [X, Y, n, m] = sample(reverse ? 1 - t : t);
        return [x * 32 + X, y * 32 + Y, reverse ? -n : n, reverse ? -m : m];
      };
      const start = point(0);
      check(
        start.every((v, i) => Math.abs(v - end[i]) < 0.0001),
        "disconnected curve " + kind + " at " + x
      );
      end = point(1);
      add(kind, x, y, d, {}, 4, 5);
    }
    check(
      Math.abs(end[0] + 6 * 32) < 0.001 && Math.abs(end[1] + 5 * 32) < 0.001 && Math.abs(end[3] - 1) < 0.001,
      "curve exit"
    );
    for (let i = 0; i < 21; i++) {
      add("straight-rail", -5 + i * 2, -5, 4, {}, 2);
      add("straight-rail", -19, 9 + i * 2, 0, {}, 2);
      add("elevated-straight-rail", 25, -23 + i * 2, 0, {}, 2);
    }
    for (const [i, id] of ["artillery-wagon", "cargo-wagon", "fluid-wagon", "locomotive"].entries())
      add(id, -2.5 + i * 7, -5, 4, { angle: 0.25 }, 2, 6);
    add("locomotive", 25, -11.5, 8, { angle: 0.5, color: [77, 138, 106], upper: true }, 2, 6);
    add("cargo-wagon", 25, -18.5, 8, { angle: 0.5, upper: true }, 2, 6);
    add("rail-signal", -17.5, -1, 0, { signal: "green" });
    add("rail-chain-signal", -9, -6.5, 0, { signal: "blue" });
    add("rail-signal", 20, -3.5, 0, { signal: "red" });
    add("rail-chain-signal", 23.5, -1, 0, { signal: "yellow" });
    check(
      transportLayer("locomotive") < transportLayer("elevated-straight-rail") &&
        transportLayer("locomotive", { upper: true }) > transportLayer("elevated-straight-rail"),
      "rail layering"
    );
    const poles = [
      ["small-electric-pole", -7.5, 1.5],
      ["medium-electric-pole", -1.5, 1.5],
      ["big-electric-pole", 5, 1],
      ["substation", 12, 1],
    ];
    for (const [i, [name, x, y]] of poles.entries()) {
      add(name, x, y, 0, {}, i < 2 ? 1 : 2, i < 2 ? 1 : 2, "electric-pole");
      if (!i) continue;
      for (const color of [1, 2, 3]) {
        const [, X, Y] = poles[i - 1];
        at(X, Y).wires.push([X, Y, x, y, color, i, i + 1]);
      }
    }
    add("radar", -12.5, 1.5, 0, {}, 3, 3, "radar", 4);
    add("construction-robot", -9.5, -0.5, 0, { angle: 0.08 });
    add("logistic-robot", -10.5, 2.5, 0, { angle: 0.25 });
    for (let i = 0; i < 5; i++)
      add("fish", -16.5 + i * 1.45, 7.5 + (i % 2) * 2.7, 0, { angle: (i * 0.29) % 1 });
    for (const [i, name] of ["transport-belt", "fast-transport-belt"].entries()) {
      for (let x = -8.5; x < 12.5 - i; x++) {
        add(name, x, 13.5 - i, 12, {}, 1, 1, "transport-belt");
        if (x === -2.5) continue;
        const y = 4.5 + i;
        if (!i && (x === 1.5 || x === 6.5)) add("underground-belt", x, y, 4, { out: x === 1.5 ? 0 : 1 });
        else if (i || x <= 1.5 || x >= 6.5) add(name, x, y, 4, {}, 1, 1, "transport-belt");
      }
      const X = 12.5 - i;
      for (let y = 4.5 + i; y <= 13.5 - i; y++) {
        const last = y === 13.5 - i;
        add(name, X, y, last ? 12 : 8, y === 4.5 + i || last ? { bend: 1 } : {}, 1, 1, "transport-belt");
      }
    }
    add("splitter", -2.5, 5, 4, {}, 2, 1);
    for (let i = 0; i < 4; i++) {
      const name = ["inserter", "fast-inserter", "long-handed-inserter", "bulk-inserter"][i];
      add(name, -5.5 + 4 * i, 6.5, 0, { arm: [i % 2 ? 32 : 0, i === 2 ? -128 : -64] }, 1, 1, "inserter", 4);
      add("assembling-machine-2", -5.5 + 4 * i, 8.5, 0, {}, 3, 3, "assembling-machine", 4);
    }
    for (let x = -7.5; x <= 9.5; x++) {
      if (x === 1.5 || x === 5.5) add("pipe-to-ground", x, 10.5, x === 1.5 ? 12 : 4);
      else if (x < 1.5 || x > 5.5) add("pipe", x, 10.5, 0, { mask: x === -7.5 ? 3 : x === 9.5 ? 9 : 10 });
    }
    for (const x of [-7.5, 9.5])
      for (const y of [9.5, 8.5, 7.5]) add("pipe", x, y, 0, { mask: y === 7.5 ? 4 : 5 });
    window.paint = (x, y, px) => {
      map.camera = { x, y, px };
      map.draw();
    };
    for (const px of [10.75, 32, 64, 96]) {
      window.paint(0, 1, px);
      check(canvas.dataset.layer === "detail", "missing detail layer at " + px);
    }
    const probe = document.createElement("canvas");
    probe.width = probe.height = 256;
    const g = probe.getContext("2d", { willReadFrequently: true });
    const draw = (pr, d = 0, meta = {}, clock = 0, flags = 0) => {
      g.clearRect(0, 0, 256, 256);
      g.save();
      g.translate(128, 128);
      object(g, pr, d, flags, clock, meta);
      g.restore();
    };
    const pixel = (x, y) => g.getImageData(128 + x, 128 + y, 1, 1).data;
    const belt = ["transport-belt", "transport-belt", 1, 1];
    draw(belt, 0, {}, 0);
    const stripe = pixel(7, 7)[0];
    const arrow = pixel(0, 6)[0];
    draw(belt, 0, {}, 4.16);
    const contrast = stripe - pixel(7, 7)[0];
    check(contrast > 0 && contrast < 25 && pixel(7, 5)[0] === stripe, "tread direction or contrast");
    check(pixel(0, 6)[0] === arrow, "moving arrow");
    for (const side of [-1, 1]) {
      draw(belt, 0, { bend: side });
      check(pixel(15 * side, 0)[3] > 230 && pixel(-15 * side, 13)[3] === 0, "wrong incoming side");
    }
    // Pipe bits run clockwise from north. Check open ports as well as
    // empty edges so a stray limb cannot hide at a tee or a terminator.
    for (let mask = 0; mask < 16; mask++) {
      draw(["pipe", "pipe", 1, 1], 0, { mask });
      for (const [i, [x, y]] of [
        [0, -15],
        [15, 0],
        [0, 15],
        [-15, 0],
      ].entries()) {
        check(pixel(x, y)[3] > 240 === !!(mask & (1 << i)), "incorrect pipe port " + mask + "/" + i);
      }
    }
    for (const out of [0, 1]) {
      draw(["underground-belt", "underground-belt", 1, 1], 0, { out });
      const s = out ? 1 : -1;
      check(
        pixel(0, s * 2)[0] < 75 && pixel(0, out ? -11 : 6)[0] > 130,
        "underground arrow and tunnel swapped"
      );
    }
    for (const kind of ["rail-signal", "rail-chain-signal"]) {
      for (const [channel, signal] of ["red", "green", "blue"].entries()) {
        draw([kind, kind, 1, 1], 0, { signal });
        const rgb = pixel(0, 2).slice(0, 3);
        check(rgb[channel] === Math.max(...rgb), "wrong signal lamp " + kind + "/" + signal);
      }
    }
    const radar = ["radar", "radar", 3, 3];
    draw(radar, 0, {}, 25, 4);
    const dish = pixel(0, -37)[0];
    draw(radar, 0, {}, 25, 0);
    check(dish > 160 && pixel(0, -37)[0] < 130, "radar sweep");
    for (const [i, [id]] of poles.entries()) {
      draw([id, "electric-pole", i < 2 ? 1 : 2, i < 2 ? 1 : 2]);
      for (const color of [1, 2, 3]) {
        const [x, y] = wireAnchor(i + 1, color);
        check(pixel(x * 32, y * 32)[3] > 240, "wire endpoint outside " + id);
      }
    }
    for (const turn of [0, 0.125, 0.25, 0.5, 0.75]) {
      draw(["locomotive", "locomotive", 2, 6], 0, { angle: turn });
      const a = turn * Math.PI * 2;
      const [r, g, b] = pixel(16 * Math.cos(a) + 91 * Math.sin(a), 16 * Math.sin(a) - 91 * Math.cos(a));
      check(r > 220 && g > 215 && b > 160, "headlight placement " + turn);
    }
    return { contrast, sprites: map.sprites.images.size };
  });
  if (previews) {
    await mkdir(dir, { recursive: true });
    for (const [name, x, y, px] of [
      ["network", 0, 0, 10.75],
      ["yard", 2, 1, 32],
      ["engine", 16, -5, 95],
      ["wagons", 2, -5, 65],
      ["turn", -14, 1, 42],
      ["conveyors", 3, 7, 77],
      ["pipes", 3, 10, 96],
      ["poles", 2, 0.1, 55],
      ["pond", -13, 5, 69],
      ["bridge", 25, -7, 50],
      ["corners", 11, 6, 128],
    ]) {
      await page.evaluate((args) => window.paint(...args), [x, y, px]);
      await page.screenshot({ path: resolve(dir, name + ".png") });
    }
  }
  assert.deepEqual(errors, []);
  console.log(
    "PASS rail tangents, layering, wire anchors, headlights, tread motion, pipes, signals, radar",
    checks
  );
} finally {
  await browser.close();
}
