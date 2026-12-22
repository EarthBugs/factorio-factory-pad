// Use a real disposable --test-scenario without an SDL window. Disconnection
// of the desktop itself is simulated separately by stream.mjs --lifecycle.
import { resolve } from "node:path";
import { setup, folder, assert, delay, waitGame, script } from "./support.mjs";
import { resetScenario } from "./scenario.mjs";
import { touchDriver } from "./touch.mjs";

const trigger = await resetScenario({ headless: true });
const app = await setup(false, resolve(folder, "background", Date.now() + "-" + process.pid));
try {
  assert.equal((await app.command("status")).allowBackground, true);
  assert.equal((await app.command("P")).required, false);
  for (const w of [390, 844]) {
    const fresh = await app.browser.newPage({
      viewport: { width: w, height: w === 390 ? 844 : 390 },
      isMobile: true,
      hasTouch: true,
      locale: "zh-CN",
    });
    fresh.setDefaultTimeout(7500);
    let frames = 0;
    const states = [];
    fresh.on("websocket", (ws) =>
      ws.on("framereceived", ({ payload }) => {
        if (typeof payload !== "string") return frames++;
        const m = JSON.parse(payload);
        if (m.type === "state") states.push(m);
      })
    );
    await fresh.goto(app.url);
    const { enter, tap, view, point, drag } = await touchDriver(fresh);
    await enter();
    if (w === 390) {
      const v = await view();
      await drag(await point(2.5, 10.5), { x: v.cx, y: v.cy });
      await trigger("OBSTACLES");
      await fresh.waitForSelector('#draftBar[data-mode="blueprint"] #draftApply:enabled');
      assert.equal(await fresh.locator("#ink").getAttribute("data-bounds"), "-6,10,11,11");
      await tap("#draftApply");
      await fresh.waitForSelector("#pasteForce");
      await waitGame((s) => !s.count && s.remote && s.stack === "blueprint", "refused with preview intact");
    } else {
      await fresh.waitForSelector("#draftApply:enabled");
      await tap("#draftCancel");
      await waitGame((s) => !s.stack && !s.count, "reconnected to the same game and cancelled");
    }
    assert.equal(frames, 0);
    assert(states.some((s) => s.condition === "ready" && s.game?.remote));
    assert(states.every((s) => !s.video));
    await fresh.close();
    await delay(350);
  }
  console.log("PASS", script ? "script" : "exe", "headless game, automatic reconnect and no video");
} finally {
  await app.stop();
}
