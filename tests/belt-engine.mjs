// Tests only accept a fresh "pad-test" fixture, on a non-live UDP port.
import { createSocket } from "node:dgram";
import { once } from "node:events";
import { inflateSync } from "node:zlib";
import { resetScenario } from "./scenario.mjs";
import { waitGame, assert, fixture } from "./support.mjs";
import { setImmediate as nextTask, setTimeout as delay } from "node:timers/promises";
import { replayBelts } from "./belt-replay.mjs";
const port = +process.env.FP_GAME_PORT;
assert(port && port !== 34871 && process.env.FP_FIXTURE);
const driver = await resetScenario();
await driver("BELTS");
const initial = await waitGame((s) => s.belts > 900, "isolated transport loop");
const socket = createSocket("udp4");
socket.bind(0, "127.0.0.1");
await once(socket, "listening");
const nonce = "track-" + initial.seed + "-" + Date.now();
let seq = 0;
async function request(op, options = {}) {
  const id = ++seq;
  const packet = { nonce, seq: id, op, ...options };
  const work = once(socket, "message", { signal: AbortSignal.timeout(1000) });
  socket.send("FP1:" + JSON.stringify(packet), port, "127.0.0.1");
  const [data] = await work;
  const reply = JSON.parse(data.toString().slice(4));
  assert.equal(reply.nonce, nonce);
  assert.equal(reply.seq, id);
  return reply;
}
function decode(frame) {
  if (!frame.count) return [];
  const buf = inflateSync(Buffer.from(frame.items, "base64"));
  const out = [];
  let at = 0;
  for (let i = 0; i < buf.length;) {
    at = (at + buf.readUInt16LE(i)) & 65535;
    const n = buf[i + 2],
      x = frame.x + (at % frame.width),
      y = frame.y + Math.floor(at / frame.width);
    i += 3;
    for (let t = 0; t < n; t++, i += 5) {
      const [id, count, q] = frame.types[buf[i + 2] - 1];
      out.push({
        id,
        count,
        q,
        x: x + (buf[i] - 96) / 64,
        y: y + (buf[i + 1] - 96) / 64,
        dx: buf[i + 3] - 128,
        dy: buf[i + 4] - 128,
      });
    }
  }
  assert.equal(out.length, frame.count);
  return out;
}
try {
  const state = await request("ping");
  const opts = { world: true, surface: state.surface, mode: "belts", page: 0, ax: -15, ay: -7, x: 15, y: 7 };
  const read = async (opt = {}) => (await request("atlas", { ...opts, gesture: seq + 1, ...opt })).atlas;
  assert(!state.remote);
  assert(!(await read()));
  assert((await request("enter")).remote);
  // Allow the test items to leave the underground section before checking them.
  const deadline = performance.now() + 5200;
  for (let ticks = initial.tick; ticks < initial.tick + 180;) {
    assert(performance.now() < deadline, "game did not advance to the tunnel exit");
    await delay(60);
    ticks = (await request("ping")).tick;
  }
  const land = await read({ mode: "full", action: "delta" });
  const first = land.chunks.map((a) => a.rev).filter(Boolean);
  assert(first.length > 0);
  const small = await read({ mode: "full", action: "delta", id: first.join(",") });
  assert(small.chunks.some((c) => c.keep && !c.land && !c.objects && !c.packed));
  const fresh = await read({ mode: "full", action: "delta" });
  assert(fresh.chunks.filter((c) => c.live).every((c) => c.land && !c.keep));
  const page = await read();
  console.log(
    "first",
    page.count,
    page.tick,
    "bytes",
    JSON.stringify(page).length,
    "kinds",
    page.types?.length || 0
  );
  assert.equal(page.belts, 1);
  assert(page.count > 600);
  const stopped = await read({ ax: 3, ay: -2, x: 4, y: -1 });
  const items = decode(stopped);
  assert.equal(items.length, 6);
  assert(
    items.every((p) => p.count === 1 && p.q === initial.beltQuality),
    "stack quality"
  );
  assert.equal(items.filter((p) => p.id === "copper-plate" && p.y < -1.5).length, 3);
  assert.equal(items.filter((p) => p.id === "iron-plate" && p.y > -1.5).length, 3);
  const still = await read({ ax: 3, ay: -2, x: 4, y: -1, code: String(stopped.seq) });
  assert.deepEqual(decode(still), items);
  if (initial.beltQuality) {
    const mixed = decode(await read({ ax: 5, ay: -2, x: 6, y: -1 }));
    assert.deepEqual(
      mixed
        .filter((t) => t.id === "copper-plate")
        .map((t) => t.q)
        .sort(),
      [0, 1, 2]
    );
    assert.deepEqual(
      mixed
        .filter((t) => t.id === "iron-plate")
        .map((t) => t.count)
        .sort(),
      [1, 2, 4]
    );
    console.log("PASS mixed qualities and stack heights on the same belt");
  }
  const tunnel = decode(await read({ ax: -7, ay: -2, x: 0, y: -1 }));
  assert(tunnel.length && tunnel.every((t) => t.x >= -1.5 && t.id === "stone"), "no items under the ground");
  const split = decode(await read({ ax: 6, ay: -2, x: 9, y: 1 }));
  assert(split.length === 4 && split.every((t) => t.x > 7.7 && t.id === "steel-plate"), "splitter output");
  const next = await read({ ax: 0, ay: 1, x: 12, y: 3 });
  let prev = next,
    travel = 0;
  for (let i = 0; i < 16; i++) {
    const current = await read({ ax: 0, ay: 1, x: 12, y: 3, code: String(prev.seq) });
    if (current.from === prev.seq) {
      const moving = decode(current).filter((v) => v.dx || v.dy);
      assert(moving.every((v) => (v.y < 2 ? v.dx > 0 : v.dx < 0)));
      travel += moving.length;
    }
    prev = current;
  }
  assert(travel > 20, "continuous movement on active loops");
  const huge = await read({ ax: -150, ay: -120, x: 150, y: 120 });
  assert(huge.split && !huge.items);
  const fog = await read({ ax: 5000, ay: 5000, x: 5010, y: 5010 });
  assert.equal(fog.count, 0);
  assert(!fog.items);
  assert(!(await read({ surface: state.surface + "-other" })));
  assert.equal((await read({ code: "stale" })).from, undefined);
  const times = [],
    payloads = [];
  for (let n = 0; n < 30; n++) {
    const t = performance.now();
    const m = await read({ code: String(seq) });
    times.push(performance.now() - t);
    payloads.push(JSON.stringify(m).length);
    assert.equal(m.count, decode(m).length);
  }
  times.sort((a, b) => a - b);
  const check = await fixture();
  assert.deepEqual(check.physical, initial.physical);
  console.log("PASS lanes, motion, stopped stacks, map revisions, visibility, stale ids, split", {
    travel,
    udpMs: [times[15], times[28]].map((v) => +v.toFixed(2)),
    bytes: [Math.min(...payloads), Math.max(...payloads)],
  });
  if (process.env.FP_BELT_COST) {
    // Test multiple densities on the real disposable game. Include request
    // scheduling and the UDP round trip, not just the Lua computation.
    for (const x of [-16, -4, 4, 14, 23]) {
      const samples = [],
        counts = [];
      const bounds = { ax: -24, ay: -14, x, y: -2 };
      for (let i = 0; i < 42; i++) {
        const start = performance.now();
        const d = await read({ ...bounds, code: String(seq) });
        assert(!d.split && d.count);
        samples.push(performance.now() - start);
        counts.push(d.count);
      }
      samples.sort((a, b) => a - b);
      console.log("Belt round trip", {
        x,
        stacks: Math.max(...counts),
        ms: [samples[21], samples[39]].map((v) => +v.toFixed(2)),
      });
    }
  }
  const area = { ax: 0, ay: -7, x: 27, y: 7 };
  const areaMap = await read({ ...area, mode: "full", action: "delta" });
  const frames = [];
  for (let i = 0; i < 32; i++) {
    const d = await read({ ...area, code: String(seq) });
    assert(!d.split && d.count > 500);
    frames.push(d);
    // A timer of 1–2 ms on Windows can sleep for an entire 15.6 ms clock tick.
    // Yield while this fast-forwarded fixture advances about six game ticks.
    const deadline = performance.now() + 2.2;
    while (performance.now() < deadline) await nextTask();
  }
  await replayBelts(areaMap, frames, area);
} finally {
  socket.close();
}
