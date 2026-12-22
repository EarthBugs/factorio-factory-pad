// End-to-end test against two in-memory fixtures. Bind the UDP responder first
// so an existing Factorio or host can never become the input target.
import { spawn } from "node:child_process";
import { createSocket } from "node:dgram";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const exe = process.argv.includes("--dotnet");
const jpeg = process.argv.includes("--jpeg");
const cpu = process.argv.includes("--cpu");
const bandwidth = Number(process.env.FP_STREAM_MBPS) || 0;
const requireAvc = cpu || process.argv.includes("--avc");
const game = createSocket("udp4");
game.bind(34961, "127.0.0.1");
await once(game, "listening");
let running = true;
game.on("message", (packet, remote) => {
  if (remote.address !== "127.0.0.1" || !packet.toString().startsWith("FP1:")) return;
  const { nonce, seq } = JSON.parse(packet.toString().slice(4));
  const state = {
    nonce,
    seq,
    tick: Date.now() % 1000000000,
    x: 0,
    y: 0,
    zoom: 1,
    gui: 0,
    surface: "nauvis",
    remote: false,
    w: 1920,
    h: 1080,
    density: 1,
    item: "empty",
    pocket: 2,
    undo: 0,
    redo: 0,
  };
  setTimeout(() => {
    if (running) game.send("FP1:" + JSON.stringify(state), remote.port, remote.address);
  }, 16);
});
const command = exe ? "dotnet" : "powershell.exe";
const args = exe
  ? [
      resolve(process.env.FP_STREAM_CHECKS || "tests/host/bin/Release/net10.0-windows/FactoryPad.Checks.dll"),
      "--stream",
    ]
  : [
      "-NoProfile",
      "-File",
      resolve("tests/stream-fixture.ps1"),
      ...(jpeg ? ["-NoEncoder"] : cpu ? ["-Software"] : []),
    ];
const host = spawn(command, args, { stdio: ["pipe", "pipe", "inherit"], windowsHide: true });
const reader = createInterface({ input: host.stdout, crlfDelay: Infinity });
const line = async () => JSON.parse((await once(reader, "line", { signal: AbortSignal.timeout(16000) }))[0]);
async function probe(value = "status") {
  const reply = line();
  host.stdin.write(value + "\n");
  return await reply;
}
let browser;
const quantile = (values, q) => [...values].sort((a, b) => a - b)[Math.floor(values.length * q)];
const round = (n) => Math.round(n * 10) / 10;
try {
  const { url, code } = await line();
  assert.equal(url, "http://127.0.0.1:34960/");
  browser = await chromium.launch({ headless: true, args: ["--no-proxy-server"] });
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1470, height: 830 } });
  page.setDefaultTimeout(4500);
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  page.on("console", (m) => {
    if (m.type() === "error" || m.text().startsWith("FactoryPad")) console.error(m.text().slice(0, 180));
  });
  await page.addInitScript((mbps) => {
    const samples = (window.samples = []);
    const keys = (window.keys = []);
    window.encoded = 0;
    window.codec = "JPEG";
    window.offer = [];
    window.started = Date.now();
    const patch = document.createElement("canvas");
    patch.width = 29;
    patch.height = 1;
    const test = patch.getContext("2d", { willReadFrequently: true });
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (image, ...rest) {
      draw.call(this, image, ...rest);
      if (this.canvas.id !== "screen" || !(image instanceof ImageBitmap || image instanceof HTMLVideoElement))
        return;
      const now = Date.now();
      draw.call(
        test,
        image,
        0,
        0,
        (image.videoWidth || image.width) * ((29 * 36) / 1920),
        (image.videoHeight || image.height) * (36 / 1080),
        0,
        0,
        29,
        1
      );
      const row = test.getImageData(0, 0, 29, 1).data;
      let bits = 0;
      for (let i = 0; i < 29; i++) if (row[4 * i] > 127) bits |= 1 << i;
      samples.push({
        now,
        lag: (now - bits) & 0x0fffffff,
        key: !!(bits & 0x10000000),
        bytes: window.encoded,
      });
    };
    window.WebSocket = class TracedSocket extends WebSocket {
      constructor(...args) {
        super(...args);
        // Bound the simulated downstream before the application's message
        // handler. Packets remain ordered and frame acknowledgments are real.
        if (mbps > 0) {
          let delivery = 0;
          const queue = [];
          const deliver = () => {
            const now = performance.now();
            while (queue.length && queue[0].at <= now + 0.5) queue.shift().run();
            if (queue.length) setTimeout(deliver, Math.max(1, queue[0].at - now));
          };
          Object.defineProperty(this, "onmessage", {
            set: (handler) =>
              this.addEventListener("message", (e) => {
                const bytes = e.data.byteLength ?? e.data.size ?? e.data.length;
                const now = performance.now();
                delivery = Math.max(now, delivery) + (8 * bytes) / (1000 * mbps);
                queue.push({ at: delivery + 6, run: () => handler.call(this, e) });
                if (queue.length === 1) setTimeout(deliver, delivery - now + 6);
              }),
          });
        }
        this.addEventListener("message", (event) => {
          if (typeof event.data !== "string") window.encoded += event.data.size ?? event.data.byteLength;
          else {
            const m = JSON.parse(event.data);
            if (m.type === "stream") {
              window.codec = m.encoder || "JPEG";
              window.offer.push(window.codec);
            }
          }
        });
      }
      send(value) {
        const m = JSON.parse(value);
        if (m.type === "hello") window.started = Date.now();
        if (m.type === "key" && m.code === "KeyW") keys.push({ now: Date.now(), down: m.down });
        super.send(value);
      }
    };
  }, bandwidth);
  await page.goto(url);
  assert.equal(
    await page.evaluate(() =>
      performance.getEntriesByType("resource").some((r) => r.name.endsWith("/stream.js"))
    ),
    false
  );
  assert.equal((await probe()).captures, 0);
  if (process.argv.includes("--lifecycle")) {
    // A raw icon request cannot replace the pairing handshake. Even after
    // pairing, a fake game with no verified installation must return no pixels.
    for (const paired of [false, true]) {
      const answer = await page.evaluate(
        ({ paired, code }) =>
          new Promise((resolve, reject) => {
            const socket = new WebSocket("ws://" + location.host + "/connect");
            const request = { type: "icons", page: 912, ids: ["iron-plate", "../iron-plate"] };
            const timer = setTimeout(() => reject(new Error("icon handshake timeout")), 4200);
            let result,
              sent = false;
            socket.onopen = () =>
              socket.send(JSON.stringify(paired ? { type: "hello", secret: code, mode: "touch" } : request));
            socket.onmessage = (event) => {
              const message = JSON.parse(event.data);
              if (paired && message.condition === "ready" && !sent) {
                sent = true;
                socket.send(JSON.stringify(request));
              } else if (["denied", "icons"].includes(message.type)) {
                result = message;
                socket.close();
              }
            };
            socket.onclose = () => {
              clearTimeout(timer);
              resolve(result || null);
            };
          }),
        { paired, code }
      );
      if (paired) assert.deepEqual(answer, { type: "icons", page: 912, icons: {} });
      else assert(answer === null || answer.type === "denied");
      await delay(80);
    }
    assert.equal((await probe()).captures, 0);
    console.log("PASS pairing and game ownership required for icon requests, no simple-mode capture");
    if (!exe) {
      // Only the fixture's fake desktop changes state. Leave background mode
      // on for the subsequent native input-release and suspension tests.
      const firstState = async (mode) =>
        page.evaluate(
          ({ mode, code }) =>
            new Promise((ok, fail) => {
              const s = new WebSocket("ws://" + location.host + "/connect");
              const timer = setTimeout(() => fail(Error("state timeout")), 3200);
              s.onopen = () => s.send(JSON.stringify({ type: "hello", secret: code, mode }));
              s.onmessage = ({ data }) => {
                const m = JSON.parse(data);
                if (m.type === "state" || m.type === "denied") {
                  clearTimeout(timer);
                  s.onclose = () => ok(m.condition || m.error);
                  s.close();
                }
              };
            }),
          { mode, code }
        );
      await probe("inactive");
      assert.equal(await firstState("touch"), "ready");
      await probe("foreground");
      assert.equal(await firstState("touch"), "unavailable");
      await probe("background");
      assert.equal(await firstState("touch"), "ready");
      assert.equal(await firstState("touch"), "ready");
      assert.equal(await firstState("desktop"), "unavailable");
      assert.equal((await probe()).captures, 0);
      assert.equal((await probe()).inputs, 0);
      await probe("active");
      console.log("PASS unavailable desktop, data only, reconnect, no input or capture");
    }
  }
  await page.locator('[data-mode="desktop"]').click();
  await page.fill("#code", code);
  await page.click("#join");
  await page.waitForFunction(() => samples.length >= 8);
  await delay(650);
  for (let i = 0; i < 18; i++) {
    if (i % 2 === 0) await page.keyboard.down("KeyW");
    else await page.keyboard.up("KeyW");
    await delay((bandwidth ? 290 : 180) + ((i * 17) % 48));
  }
  if (bandwidth) await delay(380);
  const { codec, offer, samples, keys, started } = await page.evaluate(() => ({
    codec: window.codec,
    offer: window.offer,
    samples: window.samples,
    keys: window.keys,
    started: window.started,
  }));
  const first = samples[0].now;
  const observed = samples.filter((s) => s.now >= first + 600);
  const span = observed.at(-1).now - observed[0].now;
  const fps = round((1000 * (observed.length - 1)) / span);
  const mbps = round(((observed.at(-1).bytes - observed[0].bytes) * 8) / (span * 1000));
  const capture = observed.map((s) => s.lag);
  const action = keys
    .map((k) => samples.find((s) => s.now - s.lag >= k.now && s.key === k.down)?.now - k.now)
    .filter(Number.isFinite);
  const q = (values) => [quantile(values, 0.5), quantile(values, 0.95)];
  console.log(
    JSON.stringify({
      command,
      codec,
      offer,
      bandwidth,
      fps,
      mbps,
      firstMs: first - started,
      captureToDrawMsP50P95: q(capture),
      keyToDrawMsP50P95: q(action),
      observedKeys: action.length,
    })
  );
  assert.equal(keys.length, 18);
  assert.equal(action.length, 18);
  assert.equal((await probe()).inputs, 18);
  if (requireAvc) assert(["NVENC", "x264"].includes(codec), "no AVC stream");
  if (jpeg) assert.equal(codec, "JPEG");
  if (cpu) assert.equal(codec, "x264");
  assert(quantile(capture, 0.95) < 400 && fps > 12);
  assert(quantile(action, 0.95) < 550);
  if (process.argv.includes("--lifecycle")) {
    for (const [preset, width] of [
      ["smooth", 1024],
      ["detail", 1920],
      ["balanced", 1440],
    ]) {
      await page.evaluate((q) => document.querySelector('[data-quality="' + q + '"]').click(), preset);
      await page.waitForFunction((w) => document.querySelector("#screen").width === w, width);
      await delay(200);
      assert.equal(await page.evaluate(() => window.codec), codec);
    }
    const hidden = async (value) =>
      page.evaluate((flag) => {
        Object.defineProperty(document, "hidden", { value: flag, configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
      }, value);
    await hidden(true);
    await delay(350);
    const paused = (await probe()).captures;
    await delay(350);
    assert.equal((await probe()).captures, paused);
    await hidden(false);
    await page.waitForSelector("#cover", { state: "hidden" });
    await delay(200);
    assert((await probe()).captures > paused);
    if (codec !== "JPEG") {
      await page.evaluate(() => {
        MediaSource.prototype.addSourceBuffer = () => {
          throw new DOMException("Test", "NotSupportedError");
        };
        document.querySelector('[data-quality="smooth"]').click();
      });
      await page.waitForFunction(
        () => window.codec === "JPEG" && document.querySelector("#screen").width === 1024
      );
      await delay(250);
      assert.equal(await page.evaluate(() => window.codec), "JPEG");
    }
    console.log(
      "PASS on-demand decoder, three resolution presets, hidden-tab suspension and decoder fallback"
    );
  }
  await page.keyboard.down("KeyW");
  await delay(100);
  assert.equal((await probe()).held, true);
  await probe("inactive");
  await page.waitForSelector("#cover");
  await delay(300);
  assert.equal((await probe()).held, false);
  const before = (await probe()).captures;
  await delay(240);
  assert.equal((await probe()).captures, before);
  await probe("active");
  await page.waitForSelector("#cover", { state: "hidden" });
  await page.keyboard.up("KeyW");
  await page.keyboard.down("KeyW");
  await delay(100);
  assert.equal((await probe()).held, true);
  await page.close();
  await delay(420);
  assert.equal((await probe()).held, false);
  assert.deepEqual(errors, []);
  console.log("PASS unavailable target suspends capture, resume and disconnect release input");
} finally {
  if (browser) await browser.close();
  running = false;
  game.close();
  host.stdin.end("stop\n");
  if (host.exitCode === null) await once(host, "exit", { signal: AbortSignal.timeout(5000) });
}
