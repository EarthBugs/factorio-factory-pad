// Real packaged mod + companion code + browser, with the final operating-system
// window replaced by a recording surface. See live.mjs for actual window input.
import { setup, login, delay, fixture, waitGame, assert } from "./support.mjs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import dgram from "node:dgram";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
const dir = process.env.FP_ENGINE,
  exe = process.env.FP_GAME;
assert(dir && exe && process.env.FP_FIXTURE);
const config = resolve(dir, "config.ini");
const ini = (await readFile(config, "utf8")).replaceAll("\\", "/");
assert(ini.includes("write-data=" + resolve(dir).replaceAll("\\", "/")));
const app = await setup(true);
const sock = dgram.createSocket("udp4");
sock.bind(0, "127.0.0.1");
const game = spawn(
  exe,
  [
    "--config",
    config,
    "--mod-directory",
    resolve(dir, "mods"),
    "--disable-audio",
    "--test-scenario",
    "pad-test",
    "--test-arg",
    "fp-bridge",
    "--enable-lua-udp",
    "34878",
    "--test-ticks",
    "150000",
  ],
  { windowsHide: true, stdio: "ignore" }
);
const finished = once(game, "exit");
try {
  const phone = await app.open(true, 844, 390);
  await login(phone, app.code);
  await phone.waitForSelector("#enterMap", { timeout: 12000 });
  const start = await fixture();
  assert.equal(start.scenario, "pad-test");
  const mark = (name) => sock.send("PAD-TEST-" + name + ":" + start.seed, 34878, "127.0.0.1");
  const tap = async (id) => {
    await phone.tap('#tools [data-do="' + id + '"]');
    await delay(190);
  };
  await phone.tap("#enterMap");
  await phone.waitForSelector("#cover", { state: "hidden" });
  const entered = await waitGame((s) => s.remote, "real remote-view entry from the browser");
  const screen = await phone.locator("#screen").boundingBox();
  const center = { x: screen.x + screen.width / 2, y: screen.y + screen.height / 2 };
  const cdp = await phone.context().newCDPSession(phone);
  const finger = async (type, p) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: p ? [{ id: 1, ...p }] : [] });
  await finger("touchStart", center);
  await finger("touchMove", { x: center.x + 90, y: center.y });
  await finger("touchEnd");
  const shifted = await waitGame(
    (s) => s.camera.x < entered.camera.x - 1,
    "browser pan changes the actual game camera"
  );
  assert.deepEqual(shifted.physical, entered.physical);
  await phone.tap('[data-do="zoomIn"]');
  await waitGame((s) => s.zoom > entered.zoom, "browser zoom");
  await tap("build");
  await phone.tap('[data-item="steel-chest"]');
  await waitGame((s) => s.holding === "steel-chest", "localised picker selects the actual ghost");
  assert.deepEqual((await app.probe()).events, [], "panning and picking must not send a mouse click");
  await phone.touchscreen.tap(center.x, center.y);
  await delay(350);
  const first = (await app.probe()).events;
  assert.deepEqual(
    first.map((e) => e.msg),
    [0x200, 0x200, 0x201, 0x202]
  );
  assert(Math.abs((first[2].data & 0xffff) - 960) < 3 && Math.abs((first[2].data >>> 16) - 540) < 3);
  console.log("PASS centered click and native left button messages");
  mark("PLANNER");
  await waitGame((s) => s.stack === "deconstruction-planner", "real native planner in cursor");
  await phone.touchscreen.tap(center.x, center.y);
  await waitGame((s) => !s.stack, "unarmed touch clears native planner");
  assert((await app.probe()).events.every((e) => e.msg === 0x200));
  mark("PLANNER");
  await waitGame((s) => s.stack === "deconstruction-planner", "planner reselected");
  await delay(400);
  await tap("remove");
  await phone.waitForSelector(".removing");
  await finger("touchStart", center);
  await delay(470);
  await finger("touchMove", { x: center.x + 70, y: center.y + 25 });
  await finger("touchEnd");
  await delay(250);
  const drag = (await app.probe()).events;
  assert.deepEqual(
    drag.filter((e) => e.msg !== 0x200).map((e) => e.msg),
    [0x201, 0x202]
  );
  console.log("PASS only armed touch holds and releases the left button");
  await tap("clear");
  await tap("copy");
  assert.deepEqual(
    (await app.probe()).events.map((e) => [e.msg, e.key]),
    [
      [256, 17],
      [256, 67],
      [257, 67],
      [257, 17],
    ]
  );
  await phone.close();
  await delay(550);
  const pc = await app.open(false, 1280, 800);
  await login(pc, app.code);
  await pc.waitForSelector("#player");
  await pc.waitForSelector("#cover", { state: "hidden" });
  await pc.keyboard.down("KeyW");
  await pc.mouse.move(500, 330);
  await pc.mouse.down({ button: "right" });
  await delay(200);
  const before = (await app.probe("background")).events;
  assert(before.some((e) => e.msg === 0x204) && before.some((e) => e.msg === 256 && e.key === 87));
  await pc.waitForSelector("#cover");
  await delay(240);
  const after = (await app.probe("foreground")).events;
  assert(after.some((e) => e.msg === 0x205) && after.some((e) => e.msg === 257 && e.key === 87));
  assert(after.every((e) => e.release));
  await pc.waitForSelector("#cover", { state: "hidden" });
  console.log("PASS focus loss releases all keys and buttons");
  await pc.keyboard.up("KeyW");
  await pc.mouse.up({ button: "right" });
  await pc.keyboard.down("KeyD");
  await delay(170);
  await pc.close();
  await delay(500);
  const end = (await app.probe()).events;
  assert(end.some((e) => e.msg === 257 && e.key === 68 && e.release));
  console.log("PASS disconnect sends key-up");
  mark("FINISH");
  const [code] = await finished;
  const log = await readFile(resolve(dir, "factorio-current.log"), "utf8");
  assert(code === 0 && log.includes("FACTORYPAD BRIDGE PASS"), log.slice(-900));
  console.log("BRIDGE PASS");
} catch (e) {
  console.error((await readFile(resolve(dir, "factorio-current.log"), "utf8")).slice(-900));
  throw e;
} finally {
  sock.close();
  if (game.exitCode === null) game.kill();
  await app.stop();
}
