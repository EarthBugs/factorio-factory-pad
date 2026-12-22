import { setup, login, assert, delay, waitGame, shot, script } from "./support.mjs";
import { touchDriver } from "./touch.mjs";
import { resetScenario } from "./scenario.mjs";
assert(script);
await resetScenario();
const host = await setup(),
  page = await host.open(true, 360, 740);
const { tool, tap, world, enter } = await touchDriver(page);
const op = (id) => tap('#station [data-op="' + id + '"]', 270);
const field = (key) => '#station [data-setting="' + key + '"]';
const select = async (k, v) => {
  await page.selectOption(field(k) + " select", v);
  await delay(250);
  assert.equal(await page.inputValue(field(k) + " select"), v);
};
const number = async (k, v) => {
  const input = field(k) + " input";
  await page.fill(input, String(v));
  await tap(field(k) + " button.accent", 240);
  assert.equal(await page.inputValue(input), String(v));
};
const create = async (id, x, y) => {
  await tool("build");
  await page.fill("#search", id);
  await tap('[data-item="' + id + '"]');
  await waitGame((s) => s.holding === id, "picked " + id);
  await world(x, y);
  await waitGame((s) => Object.values(s.ghosts).some((g) => g.name === id), "placed " + id);
  await tool("clear");
  await page.waitForFunction(() => document.querySelector("#tool").textContent === "地图");
  await world(x, y, 400);
  await page.waitForSelector('#station [data-view="logic"]');
};
const issues = [];
const events = [];
page.on("websocket", (ws) => {
  ws.on("framesent", ({ payload }) => {
    if (typeof payload !== "string") return;
    const v = JSON.parse(payload);
    if (!["heartbeat", "atlas", "icons", "catalog"].includes(v.type))
      events.push([Date.now(), v.type, v.action, v.mode]);
  });
  ws.on("framereceived", ({ payload }) => {
    if (typeof payload !== "string") issues.push("video");
    else {
      const v = JSON.parse(payload);
      if (v.type === "station") events.push([v.request, Object.keys(v.data || {}), v.data?.kind]);
      if (v.type === "panel" || v.type === "pocket" || v.type === "notice")
        events.push([Date.now(), v.type, v.data?.error, v.text]);
      if (v.data?.error) issues.push(v.data.error);
    }
  });
});
try {
  await login(page, host.code);
  await enter();
  await create("arithmetic-combinator", 3.5, 1);
  await tap(field("first_signal") + " button");
  await page.fill(".stationSearch", "iron-plate");
  await tap('[data-choice="iron-plate"]');
  await select("operation", "+");
  await select("first_signal_networks", "red");
  await number("second_constant", -42);
  await tap(field("output_signal") + " button");
  await op("virtual");
  await page.fill(".stationSearch", "signal-A");
  await tap('[data-choice="signal-A"]');
  await op("close");
  await world(3.5, 1, 410);
  assert.equal(await page.inputValue(field("second_constant") + " input"), "-42");
  assert.equal(await page.inputValue(field("operation") + " select"), "+");
  await shot(page, "arithmetic");
  await op("close");
  await create("decider-combinator", -3.5, 2);
  await select("comparator", "≥");
  await number("constant", 88);
  await op("add_conditions");
  await page.waitForSelector(field("compare_type"));
  await op("add_else_outputs");
  await page.waitForSelector(field("else_result"));
  await shot(page, "decider");
  await op("close");
  await create("selector-combinator", 0.5, 4);
  await select("selector_mode", "random");
  await number("random_update_interval", 120);
  await op("close");
  await create("programmable-speaker", -5.5, 3.5);
  await number("volume", 40);
  await select("playback_mode", "surface");
  if (await page.isVisible('[data-op="setup_speaker"]')) await op("setup_speaker");
  await select("instrument_id", "1");
  await select("note_id", "1");
  await page.setViewportSize({ width: 568, height: 320 });
  await delay(400);
  await shot(page, "speaker-side");
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(issues, []);
  console.log(
    "PASS actual touch controls for arithmetic, decider, selector and programmable speaker with zero video"
  );
} catch (err) {
  console.log("issues", issues, events.slice(-18));
  await shot(page, "logic-fail");
  throw err;
} finally {
  await host.stop();
}
