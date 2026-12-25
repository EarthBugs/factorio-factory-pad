import { setup, login, assert, delay, shot, waitGame, script } from "./support.mjs";
import { resetScenario } from "./scenario.mjs";
import { touchDriver } from "./touch.mjs";
assert(script);
const command = await resetScenario();
await command("METRICS");
const app = await setup(),
  page = await app.open(true, 390, 844);
const { tool, tap, world, enter, view, pan, pull, drag, pinch, point, dispatch } = await touchDriver(page);
const op = (id) => tap('#station [data-op="' + id + '"]');
const report = (id) => tap('#overview [data-report="' + id + '"]');
let video = 0;
page.on("websocket", (ws) =>
  ws.on("framereceived", ({ payload }) => {
    if (typeof payload !== "string") {
      video++;
      return;
    }
    const v = JSON.parse(payload);
    if (v.data?.error) console.log("GAME", v.type, v.data.error);
  })
);
try {
  await login(page, app.code);
  await enter();
  const build = async (id, x, y) => {
    await tool("build");
    await page.fill("#search", id);
    await tap('[data-item="' + id + '"]');
    await waitGame((v) => v.holding === id, "picked " + id);
    await world(x, y);
    // Machines with fluid ports show a placement preview before committing.
    if (id === "assembling-machine-2") await tap("#placeHint button:enabled");
    await waitGame((v) => Object.values(v.ghosts).some((g) => g.name === id), "ghost " + id);
    await tool("clear");
    await page.waitForFunction(() => document.querySelector("#tool").textContent === "地图");
    await world(x, y, 460);
    await page.waitForSelector("#station .heading");
    assert((await page.innerText("#station .heading")).includes("虚影"));
  };
  await build("requester-chest", 4.5, 2.5);
  await op("addRequest");
  await page.fill("#station .stationSearch", "iron-plate");
  await tap('[data-choice="iron-plate"]');
  const bar = await page.locator(".amountBar").boundingBox();
  assert(bar.y + bar.height <= 844 && bar.y > 680);
  await page.fill('[data-amount="min"]', "18");
  await page.fill('[data-amount="max"]', "55");
  await shot(page, "logistic-quantity");
  await op("confirmAmount");
  await page.waitForSelector('[data-request="iron-plate"]');
  assert.match(await page.innerText(".requestLine"), /18.*55/s);
  if ((await page.getAttribute('[data-op="log-buffers"]', "aria-checked")) === "false")
    await op("log-buffers");
  await shot(page, "ghost-requester");
  await op("close");
  await command("REVIVE");
  await waitGame(
    (s) => s.built?.id === "iron-plate" && s.built.min === 18 && s.built.max === 55 && s.built.buffers,
    "ghost revived with logistic range and buffer setting"
  );
  await world(4.5, 2.5, 360);
  await op("editRequest");
  await op("range");
  await page.fill('[data-amount="min"]', "31");
  await op("confirmAmount");
  await waitGame((s) => s.built?.min === 31 && s.built.max === 31, "exact amount on built requester");
  await op("editRequest");
  await op("clearRequest");
  await waitGame((s) => s.built && !s.built.id, "cleared request");
  await op("close");
  await build("assembling-machine-2", -4.5, 3.5);
  await op("recipe");
  await page.fill("#station .stationSearch", "transport-belt");
  await tap('[data-choice="transport-belt"]');
  await page.waitForSelector(".recipeLine .component");
  await op("close");
  await build("splitter", 0, 6.5);
  await op("settings");
  await page.locator('[data-setting="splitter_input_priority"] select').selectOption("left");
  await delay(250);
  await op("main");
  await op("settings");
  assert.equal(await page.inputValue('[data-setting="splitter_input_priority"] select'), "left");
  await op("close");
  await page.evaluate(() => {
    window.testResize = 0;
    new ResizeObserver(() => window.testResize++).observe(document.querySelector("#stage"));
  });
  await delay(200);
  await pull("#deckGrip", 0, -300);
  assert.equal(await page.getAttribute("#deck", "data-level"), "2");
  assert((await page.evaluate(() => window.testResize)) <= 1, "no map resize while pulling the deck");
  await tool("statistics");
  await page.waitForSelector('[data-stat="iron-plate"]');
  assert((await page.innerText('[data-stat="iron-plate"] .gain')).length > 0);
  assert((await page.innerText('[data-stat="iron-plate"] .loss')).length > 0);
  await shot(page, "production-stats");
  await report("fluid");
  await page.waitForSelector('[data-stat="water"]');
  await report("close");
  await tool("research");
  await page.waitForSelector('[data-tech="automation"]', { state: "attached" });
  await page.fill("#overview input", "automation");
  await tap('[data-tech="automation"]');
  await report("add");
  await waitGame((s) => s.research === "automation", "queue actual research");
  await delay(650);
  await page.fill("#overview input", "");
  await shot(page, "research-queue");
  await tap('[data-tech="automation"]');
  await report("drop");
  await report("drop");
  await waitGame((s) => !s.research, "remove research with confirmation");
  await report("close");
  await tap("#deckGrip", 260);
  await page.setViewportSize({ width: 844, height: 390 });
  await delay(450);
  const left = await page.locator("#player header").boundingBox();
  const grip = await page.locator("#deckGrip").boundingBox();
  assert(left.width < 100 && left.height >= 389 && grip.x > 650 && grip.width <= 42);
  await pull("#deckGrip", -320, 0);
  assert.equal(await page.getAttribute("#deck", "data-level"), "2");
  await shot(page, "deck-side");
  await pull("#deckGrip", 320, 0);
  assert.equal(await page.getAttribute("#deck", "data-level"), "1");
  await pull("#deckGrip", 79, 0);
  assert.equal(await page.getAttribute("#deck", "data-level"), "0");
  await pull("#deckGrip", -70, 0);
  assert.equal(await page.getAttribute("#deck", "data-level"), "1");
  await pinch(0.5);
  const v = await view();
  await drag({ x: v.cx + 90, y: v.cy + 75 }, { x: v.cx - 140, y: v.cy - 84 });
  await delay(500);
  await world(18, 15, 510);
  await page.waitForSelector(".roboCard");
  await shot(page, "roboport-side");
  await page.setViewportSize({ width: 390, height: 844 });
  await delay(450);
  await shot(page, "roboport");
  await op("logistics");
  if (await page.locator('[data-request="construction-robot"]').count()) {
    await op("editRequest");
    await op("clearRequest");
  }
  await op("addRequest");
  await tap('[data-choice="construction-robot"]');
  await page.fill('[data-amount="min"]', "4");
  await op("confirmAmount");
  await page.waitForSelector('[data-request="construction-robot"]');
  await op("network");
  await page.waitForSelector('[data-flag="read_robot_stats"]');
  assert.equal(await page.locator('[data-op="logisticConnection"]').count(), 0);
  if ((await page.getAttribute('[data-flag="read_robot_stats"]', "aria-checked")) === "true")
    await tap('[data-flag="read_robot_stats"]');
  await tap('[data-flag="read_robot_stats"]');
  assert.equal(await page.getAttribute('[data-flag="read_robot_stats"]', "aria-checked"), "true");
  await shot(page, "roboport-signals");
  assert.equal(video, 0);
  console.log("PASS statistics, research, roboport, landscape side tools and no map resizes");
} catch (e) {
  await shot(page, "panels-error");
  console.error((await page.locator("body").innerText()).slice(-600));
  throw e;
} finally {
  await app.stop();
}
