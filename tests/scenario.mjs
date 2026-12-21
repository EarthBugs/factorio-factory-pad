import { assert, fixture, waitGame } from "./support.mjs";
import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import { createSocket } from "node:dgram";
export async function resetScenario() {
  const path = process.env.FP_FIXTURE || resolve("agent", "temp", "engine", "script-output", "fixture.json");
  assert(Date.now() - (await stat(path)).mtimeMs < 4000, "Start the disposable pad-test scenario first");
  const first = await fixture();
  assert.equal(first.scenario, "pad-test", "Only use the pad-test scenario");
  assert(/^\d+$/.test(first.seed));
  assert(first.ghosts && first.physical && first.width === 1440 && first.height === 900);
  // Only the disposable scenario listens for this marker. Wait for a fresh
  // response before the first keyboard or mouse operation on the game.
  const sock = createSocket("udp4");
  sock.bind(0, "127.0.0.1");
  try {
    sock.send("PAD-TEST-RESET:" + first.seed, 34871, "127.0.0.1");
    await waitGame(
      (s) =>
        s.seed === first.seed &&
        s.resets === first.resets + 1 &&
        s.count === 0 &&
        !s.remote &&
        s.marked === 0 &&
        s.gui === 0,
      "handshake with the disposable scenario"
    );
  } finally {
    sock.close();
  }
}
