// Measure only the category switch in Chromium after the game has returned
// its catalog. Check both network traffic and reuse of the rendered controls.
import { setup, login, assert, delay } from "./support.mjs";
import { resetScenario } from "./scenario.mjs";
import { touchDriver } from "./touch.mjs";
await resetScenario();
const app = await setup();
const page = await app.open(true, 390, 844);
const debug = { layers: [], barrels: [], errors: [] };
page.on("pageerror", (error) => debug.errors.push(error.message));
page.on("websocket", (socket) =>
  socket.on("framereceived", ({ payload }) => {
    if (typeof payload !== "string") return;
    const m = JSON.parse(payload);
    if (m.type === "catalog" && m.data?.barrels) debug.barrels = Object.keys(m.data.barrels);
    if (m.type === "icons") debug.layers.push(...Object.keys(m.icons).filter((id) => id.includes("barrel")));
  })
);
let requests = 0,
  choices = 0,
  iconBatches = 0;
page.on("request", () => requests++);
page.on("websocket", (ws) =>
  ws.on("framesent", ({ payload }) => {
    if (typeof payload !== "string") return;
    const msg = JSON.parse(payload);
    if (msg.action === "choices") choices++;
    if (msg.type === "icons") iconBatches++;
  })
);
try {
  await login(page, app.code);
  const { enter, world, tap } = await touchDriver(page);
  await enter();
  await world(-0.5, -5.5);
  await tap('[data-slot="storage-2"]');
  await tap('[data-op="choose"]');
  await page.waitForFunction(
    () => document.querySelector(".pickGrid button") && !document.querySelector(".pickGrid p")
  );
  await page
    .waitForFunction(
      () =>
        [...document.querySelectorAll(".pickGrid button")].every(
          (b) => b.dataset.choice === "pad-test-chip" || b.querySelector('canvas[data-source="game"]')
        ),
      null,
      { timeout: 6500 }
    )
    .catch(() => {});
  const census = await page.evaluate(() => {
    const buttons = [...document.querySelectorAll(".pickGrid button")];
    const barrels = buttons.filter((b) => b.dataset.choice.endsWith("-barrel"));
    const missing = buttons
      .filter((b) => !b.querySelector('canvas[data-source="game"]'))
      .map((b) => b.dataset.choice);
    return {
      total: buttons.length,
      missing,
      barrels: barrels.length,
      distinct: new Set(barrels.map((b) => b.querySelector("canvas").toDataURL())).size,
    };
  });
  console.log("Icon coverage", census, debug);
  assert.deepEqual(debug.errors, []);
  assert.deepEqual(
    census.missing.filter((id) => id !== "pad-test-chip"),
    []
  );
  assert(census.barrels >= 7);
  assert.equal(census.distinct, census.barrels);
  requests = choices = iconBatches = 0;
  const trace = await page.evaluate(async () => {
    const root = document.querySelector("#station");
    const group = (key) => root.querySelector('[data-category="' + key + '"]');
    const tiles = () => [...root.querySelectorAll(".pickGrid button")];
    const originals = new Map(tiles().map((b) => [b.dataset.choice, b.querySelector("canvas")]));
    const times = [];
    let recreated = 0,
      seen = 0;
    for (let i = 0; i < 5; i++)
      for (const k of ["logistics", "production", "intermediate-products", "combat", "all"]) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
        const el = group(k),
          start = performance.now();
        el.click();
        const buttons = tiles();
        buttons.at(-1).getBoundingClientRect();
        times.push(performance.now() - start);
        for (const b of buttons) {
          seen++;
          if (b.querySelector("canvas") !== originals.get(b.dataset.choice)) recreated++;
        }
      }
    times.sort((a, b) => a - b);
    return {
      switches: times.length,
      total: originals.size,
      seen,
      recreated,
      medianMs: +times[12].toFixed(2),
      p95Ms: +times[23].toFixed(2),
    };
  });
  await delay(70);
  console.log("Picker switches", JSON.stringify({ ...trace, requests, choices, iconBatches }));
  assert.equal(iconBatches, 0);
  assert.equal(requests, 0);
  assert.equal(choices, 0);
  assert.equal(trace.recreated, 0);
  assert(trace.total > 100);
  await page.fill(".stationSearch", "iron-plate");
  await tap('[data-choice="iron-plate"]');
  await page.fill('[data-amount="min"]', "7");
  await tap('#station [data-category="combat"]');
  await tap('#station [data-category="intermediate-products"]');
  assert.equal(await page.inputValue('[data-amount="min"]'), "7");
  assert(await page.locator('[data-choice="iron-plate"].chosen').isVisible());
  console.log("PASS icon and selection reuse through filtering and category changes");
} finally {
  await app.stop();
}
