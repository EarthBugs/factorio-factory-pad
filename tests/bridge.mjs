// Real packaged mod + companion code + browser, with the final operating-system
// window replaced by a recording surface. See live.mjs for actual window input.
import { setup, login, delay, fixture, waitGame, assert } from "./support.mjs";
import { touchDriver } from "./touch.mjs";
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
    "350000",
  ],
  { windowsHide: true, stdio: "ignore" }
);
const finished = once(game, "exit");
try {
  const phone = await app.open(true, 844, 430);
  let binary = 0,
    cargo = 0,
    reused = 0;
  phone.on("websocket", (socket) =>
    socket.on("framereceived", ({ payload }) => {
      if (typeof payload !== "string") binary++;
      else {
        const m = JSON.parse(payload);
        if (m.type === "atlas") {
          if (m.data?.belts && m.data.count > 100) cargo++;
          if (Object.values(m.data?.chunks || {}).some((c) => c.keep)) reused++;
        }
        if (m.error || m.data?.error || m.type === "notice") console.log(m.text || m.error || m.data?.error);
      }
    })
  );
  await login(phone, app.code);
  await phone.waitForSelector("#screen[data-map=ready]", { timeout: 12000 });
  const start = await fixture();
  assert.equal(start.scenario, "pad-test");
  const mark = (name) => sock.send("PAD-TEST-" + name + ":" + start.seed, 34878, "127.0.0.1");
  const { enter, tool, tap, point, world, view, pinch, drag } = await touchDriver(phone);
  await enter();
  const entered = await waitGame((s) => s.remote, "real remote-view entry from the browser");
  const pos = await view();
  await drag({ x: pos.cx, y: pos.cy }, { x: pos.cx + 90, y: pos.cy + 18 });
  await pinch(0.76);
  const shifted = await view();
  assert(shifted.x < pos.x - 2 && shifted.px < pos.px);
  assert.deepEqual((await fixture()).camera, entered.camera);
  assert.deepEqual((await fixture()).physical, entered.physical);
  assert.equal((await fixture()).zoom, entered.zoom);
  await tool("fit");
  await tool("build");
  await tap('[data-item="steel-chest"]');
  await waitGame((s) => s.holding === "steel-chest", "localised picker selects the actual ghost");
  assert.deepEqual((await app.probe()).events, [], "panning and picking must not send a mouse click");
  await world(2.5, 1.5);
  await waitGame((s) => s.count === 1, "data click makes a ghost with no mouse messages");
  mark("PLANNER");
  await waitGame((s) => s.stack === "deconstruction-planner", "real native planner in cursor");
  await phone.waitForFunction(() => document.querySelector("#tool").textContent.includes("请先点拆除"));
  await world(2.5, 1.5);
  await waitGame((s) => !s.stack && s.count === 1, "unarmed touch clears the native planner without removal");
  await tool("remove");
  await phone.waitForSelector(".removing");
  await drag(await point(1.5, 0.5), await point(3.5, 2.5), { hold: 490 });
  await phone.waitForSelector("#draftApply:enabled");
  assert.equal((await fixture()).count, 1);
  await tap("#draftApply");
  await waitGame((s) => s.count === 0, "armed touch removes the ghost after confirmation");
  await tool("copy");
  await waitGame((s) => s.stack === "copy-paste-tool", "copy uses a game tool through Lua");
  await tool("clear");
  await tap("#deckGrip");
  await phone.waitForSelector("#quickSlots button:enabled");
  await tap("#pageNext");
  await phone.waitForFunction(() => document.querySelector("#quickPage").textContent === "2 / 10");
  await tap("#deckGrip");
  assert.deepEqual((await app.probe()).events, []);
  assert.equal(binary, 0);
  console.log("PASS data commands through the EXE without sending window input or video");
  mark("BELTS");
  for (let i = 0; i < 50 && (cargo < 2 || !reused); i++) await delay(100);
  assert(cargo >= 2 && reused > 0, "expected both belt samples and unchanged map chunks");
  assert.equal(binary, 0);
  console.log("PASS belt samples and map reuse through the desktop host", cargo, reused);
  await tool("menu");
  await tool("video");
  await phone.waitForSelector("#watchTools");
  await delay(200);
  assert(binary > 0);
  const previousCargo = cargo;
  await delay(220);
  assert.equal(cargo, previousCargo, "stream mode must suspend belt traffic");
  await tool("stopVideo");
  await phone.waitForSelector("#screen[data-map=ready]");
  await delay(260);
  const frames = binary;
  await delay(450);
  assert.equal(binary, frames);
  assert(cargo > previousCargo, "resuming the map must restore belt samples");
  console.log("PASS explicit video starts and stops");
  await phone.close();
  await delay(550);
  const pc = await app.open(false, 1280, 800);
  await login(pc, app.code, "desktop");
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
  console.log("PASS unavailable session releases all keys and buttons");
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
