// Runs only a fresh --test-scenario instance. The PowerShell bridge talks to
// this private game through UDP. No window, real input or save game is used.
import { spawn } from "node:child_process";
import { createSocket } from "node:dgram";
import { once } from "node:events";
import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { createInterface } from "node:readline";
import { fixture, delay, assert } from "./support.mjs";
const dir = process.env.FP_ENGINE,
  exe = process.env.FP_GAME,
  file = process.env.FP_FIXTURE;
assert(dir && exe && file && resolve(file) === resolve(dir, "script-output", "fixture.json"));
const config = resolve(dir, "config.ini");
const ini = (await readFile(config, "utf8")).replaceAll("\\", "/");
assert(ini.includes("write-data=" + resolve(dir).replaceAll("\\", "/")));
const before = await stat(file).then(
  (v) => v.mtimeMs,
  () => 0
);
const socket = createSocket("udp4");
socket.bind(0, "127.0.0.1");
await once(socket, "listening");
const args = [
  "--config",
  config,
  "--mod-directory",
  resolve(dir, "mods"),
  "--disable-audio",
  "--test-scenario",
  "pad-test",
  "--test-arg",
  "fp-data",
  "--enable-lua-udp",
  process.env.FP_GAME_PORT || "34871",
  "--test-ticks",
  "12000000",
];
const game = spawn(exe, args, { windowsHide: true, stdio: "ignore" });
const exit = once(game, "exit");
const reader = createInterface({ input: process.stdin, crlfDelay: Infinity });
exit.then(() => reader.close());
let ready;
try {
  for (let i = 0; i < 200 && game.exitCode === null; i++) {
    if (
      await stat(file).then(
        (v) => v.mtimeMs > before,
        () => false
      )
    ) {
      const f = await fixture();
      if (f.pocket && f.scenario === "pad-test" && /^\d+$/.test(f.seed)) {
        ready = f;
        break;
      }
    }
    await delay(90);
  }
  if (!ready) throw Error((await readFile(resolve(dir, "factorio-current.log"), "utf8")).slice(-1200));
  console.log(
    "READY isolated Factorio PID",
    game.pid,
    "resolution",
    ready.width,
    ready.height,
    ". Enter stop to finish."
  );
  for await (const line of reader) {
    if (line.trim() === "stop") break;
  }
} finally {
  reader.close();
  if (ready)
    for (let i = 0; i < 10 && game.exitCode === null; i++) {
      socket.send("PAD-TEST-FINISH:" + ready.seed, Number(process.env.FP_GAME_PORT || 34871), "127.0.0.1");
      await delay(160);
    }
  socket.close();
  if (game.exitCode === null && !ready) game.kill();
  const [code] = await exit;
  const log = await readFile(resolve(dir, "factorio-current.log"), "utf8");
  assert(code === 0 && log.includes("FACTORYPAD POCKET PASS"), log.slice(-1000));
  console.log("PASS disposable data-only scenario exited, character remained in place");
}
