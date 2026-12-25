// Runs a disposable single-player, with the real packaged mod. No desktop or
// personal saves are used. FP_ENGINE must point at an isolated write-data tree.
import dgram from "node:dgram";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { inflateSync } from "node:zlib";
import assert from "node:assert/strict";
import { checkStation } from "./station.mjs";

const dir = process.env.FP_ENGINE;
const exe = process.env.FP_GAME;
if (!dir || !exe)
  throw Error("Set FP_ENGINE and FP_GAME to the isolated test data and the Factorio executable");
const config = resolve(dir, "config.ini");
const ini = (await readFile(config, "utf8")).replaceAll("\\", "/");
assert(
  ini.includes("write-data=" + resolve(dir).replaceAll("\\", "/")),
  "Refusing to run against non-test user data"
);
const common = [
  "--config",
  config,
  "--mod-directory",
  resolve(dir, "mods"),
  "--disable-audio",
  "--test-scenario",
  "pad-test",
];
const offline = spawn(exe, [...common, "--test-arg", "fp-offline", "--test-ticks", "300"], {
  windowsHide: true,
  stdio: "ignore",
});
const [offlineCode] = await once(offline, "exit");
const log = await readFile(resolve(dir, "factorio-current.log"), "utf8");
assert(offlineCode === 0 && log.includes("FACTORYPAD OFFLINE PASS"), log.slice(-1200));
console.log("PASS ordinary game without the UDP launch flag");
const port = 34879;
const sock = dgram.createSocket("udp4");
sock.bind(0, "127.0.0.1");
await once(sock, "listening");
const args = [
  ...common,
  "--test-arg",
  "fp-engine",
  "--enable-lua-udp",
  String(port),
  "--test-ticks",
  "14000",
];
const game = spawn(exe, args, { windowsHide: true, stdio: "pipe" });
let diag = "";
for (const stream of [game.stderr, game.stdout])
  stream.on("data", (v) => {
    diag = (diag + v).slice(-2000);
  });
const exit = once(game, "exit");
const nonce = randomBytes(14).toString("hex");
let seq = 0;
const waiting = new Map();
sock.on("message", (bytes, r) => {
  if (r.port !== port || bytes.toString("ascii", 0, 4) !== "FP1:") return;
  const data = JSON.parse(bytes.toString("utf8", 4));
  if (data.nonce === nonce) waiting.get(data.seq)?.(data);
});
function request(op, params = {}, ms = 250) {
  return new Promise((resolve) => {
    const id = ++seq;
    const timer = setTimeout(() => {
      waiting.delete(id);
      resolve(null);
    }, ms);
    waiting.set(id, (value) => {
      clearTimeout(timer);
      waiting.delete(id);
      resolve(value);
    });
    sock.send("FP1:" + JSON.stringify({ op, ...params, seq: id, nonce }), port, "127.0.0.1");
  });
}
async function check(op, params = {}) {
  const r = await request(op, params);
  assert(r, "No reply for " + op);
  return r;
}
try {
  let s;
  for (let n = 0; n < 240 && game.exitCode === null; n++) {
    s = await request("ping", {}, 65);
    if (s) break;
  }
  assert(s, "No ping received");
  const start = { x: s.x, y: s.y };
  assert(!s.remote);
  const view = { gesture: 1, ax: 0.5, ay: 0.5, x: 0.6, y: 0.4, scale: 1 };
  s = await check("view", view);
  assert(!s.remote && s.x === start.x && s.y === start.y);
  s = await check("pick", { id: "iron-chest" });
  assert.equal(s.item, "empty");
  console.log("PASS camera and ghost selection blocked outside remote view");
  s = await check("enter");
  assert(s.remote);
  const before = s;
  s = await check("view", view);
  assert(Math.abs(s.x - (before.x - (0.1 * s.w) / (32 * s.density * s.zoom))) < 0.02);
  assert(Math.abs(s.y - (before.y + (0.1 * s.h) / (32 * s.density * s.zoom))) < 0.02);
  const retry = await check("view", view);
  assert.equal(retry.x, s.x);
  assert.equal(retry.y, s.y);
  s = await check("view", { ...view, scale: 2 });
  assert(Math.abs(s.zoom - before.zoom * 2) < 0.001);
  assert(Math.abs(s.x - (before.x - (0.1 * s.w) / (32 * s.density * s.zoom))) < 0.02);
  const bad = await check("view", { ...view, scale: -12 });
  assert.equal(bad.zoom, s.zoom);
  assert.equal(bad.x, s.x);
  console.log("PASS pan, anchored pinch, packet loss tolerance and bounds");
  s = await check("pick", { id: "iron-plate" });
  assert.equal(s.item, "empty");
  const items = [];
  let rawBytes = 0,
    packedBytes = 0;
  for (let page = 0; page < 100;) {
    const { catalog } = await check("catalog", { page });
    if (catalog.waiting) {
      await delay(20);
      continue;
    }
    const { catalog: packed } = await check("catalog", { page, mode: "packed" });
    rawBytes += Buffer.byteLength(JSON.stringify(catalog));
    packedBytes += Buffer.byteLength(JSON.stringify(packed));
    if (packed.packed) {
      packed.items = JSON.parse(inflateSync(Buffer.from(packed.packed, "base64")));
      delete packed.packed;
    }
    assert.deepEqual(packed, catalog);
    if (Array.isArray(catalog.items)) items.push(...catalog.items);
    if (catalog.last) {
      assert.equal(items.length, catalog.total);
      break;
    }
    page++;
  }
  assert(items.length >= 80);
  assert(packedBytes < rawBytes / 2);
  console.log("PASS old and compact catalogues match", { rawBytes, packedBytes });
  for (const name of ["transport-belt", "rail", "steel-chest", "assembling-machine-2", "stone-brick"]) {
    assert(
      items.some((x) => x.id === name),
      name
    );
    s = await check("pick", { id: name });
    assert.equal(s.item, name);
  }
  assert(items.every((it) => it.id && it.name && it.group));
  console.log("PASS", items.length, "localised items, ghost selection including rails and tiles");
  const held = await check("view", { ...view, gesture: 2, scale: 1 });
  assert.equal(held.item, "stone-brick");
  const clear = await check("clear");
  assert.equal(clear.item, "empty");
  console.log("PASS pan with full cursor, clear");
  const fixture = JSON.parse(await readFile(resolve(dir, "script-output", "fixture.json"), "utf8"));
  assert.equal(fixture.scenario, "pad-test");
  sock.send("PAD-TEST-RESET:" + fixture.seed, port, "127.0.0.1");
  for (let i = 0; i < 12 && s.remote; i++) s = await check("ping");
  assert(!s.remote);
  assert((await check("enter")).remote);
  console.log("PASS disposable fixture reset and map re-entry");
  await checkStation(check);
  const { checkDraft } = await import("./draft.mjs");
  const trigger = (key) => () => sock.send("PAD-TEST-" + key + ":" + fixture.seed, port, "127.0.0.1");
  await checkDraft(check, (id) => trigger(typeof id === "number" ? "SHAPE:" + id : id)());
  const { checkWorkshop } = await import("./workshop.mjs");
  const { checkRailway } = await import("./railway.mjs");
  await checkRailway(check, trigger("RAIL"));
  await checkWorkshop(
    check,
    trigger("WORKSHOP"),
    trigger("REACH"),
    resolve(dir, "script-output", "fixture.json"),
    trigger("FETCH")
  );
  sock.send("PAD-TEST-RESET:" + fixture.seed, port, "127.0.0.1");
  for (let i = 0; i < 24; i++) if (!(await check("ping")).remote) break;
  await check("enter");
  await check("pick", { id: "iron-chest" });
  const [code] = await exit;
  assert.equal(code, 0);
  const log = await readFile(resolve(dir, "factorio-current.log"), "utf8");
  assert(log.includes("FACTORYPAD ENGINE PASS"), log.slice(-900));
  console.log("PASS character stayed still, no ghosts placed by camera gestures");
} catch (e) {
  console.error(diag.slice(-900));
  console.error((await readFile(resolve(dir, "factorio-current.log"), "utf8")).slice(-1250));
  if (game.exitCode === null) game.kill();
  throw e;
} finally {
  sock.close();
  if (game.exitCode === null) await exit;
}
