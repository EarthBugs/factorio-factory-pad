import { createSocket } from "node:dgram";
import { setup, login, assert, delay, fixture, shot, waitGame, script } from "./support.mjs";
import { resetScenario } from "./scenario.mjs";
import { touchDriver } from "./touch.mjs";
assert(script, "Run only in the isolated -Pocket scenario");
await resetScenario();
const initial = await fixture();
assert(initial.pocket);
const game = createSocket("udp4");
game.bind(0, "127.0.0.1");
const mark = (name) =>
  game.send("PAD-TEST-" + name + ":" + initial.seed, Number(process.env.FP_GAME_PORT || 34871), "127.0.0.1");
const app = await setup();
const page = await app.open(true, 390, 844);
const { enter, center, tap, pull, dispatch, world, tool } = await touchDriver(page);
const slot = (i) => '[data-quick="' + i + '"]';
const at = async (level) => {
  await page.waitForSelector('#deck[data-level="' + level + '"]');
  await delay(240);
};
async function assign(i, id) {
  await tap(slot(i));
  await page.waitForSelector("#catalog");
  await page.fill("#search", id);
  await tap('[data-item="' + id + '"]');
}
let frames = 0;
page.on("websocket", (ws) =>
  ws.on("framereceived", ({ payload }) => {
    if (typeof payload !== "string") frames++;
  })
);
try {
  await login(page, app.code);
  await enter();
  await at(1);
  await pull("#deckGrip", 0, 87);
  await at(0);
  const grip = await center("#deckGrip");
  assert(844 - grip.y >= 40 && 844 - grip.y <= 90, "grip clear of the home gesture area");
  await shot(page, "deck-min");
  await pull("#deckGrip", 0, -70);
  await at(1);
  await pull("#deckGrip", 0, -260);
  await at(2);
  assert.equal(await page.locator("#quickSlots button").count(), initial.width_slots);
  await page.waitForSelector(slot(1) + " canvas");
  await shot(page, "deck-portrait");
  for (let attempt = 0; attempt < 2; attempt++) {
    assert.equal(await page.getAttribute(slot(4), "title"), "Pocket test plan");
    await tap(slot(4));
    await page.waitForSelector('#draftBar[data-mode="blueprint"] #draftApply:enabled');
    assert((await page.innerText("#draftInfo")).includes("3"));
    await tap("#draftCancel");
    await waitGame(
      (s) => s.slots[4] === "blueprint" && !s.stack && s.count === 0,
      "linked blueprint survives cancel"
    );
    await tap("#deckGrip");
    await at(2);
  }
  await tap(slot(1));
  await waitGame((s) => s.holding === "transport-belt", "touch a game slot to select its ghost");
  await at(1);
  await world(1.5, 3.5);
  await waitGame(
    (s) => s.count === 1 && s.ghosts[0].name === "transport-belt",
    "build a ghost from the quickbar"
  );
  await tool("clear");
  await tool("undo");
  await waitGame((s) => s.count === 0 && !s.holding, "undo before editing quickbar");
  await tap("#deckGrip");
  await at(2);
  await assign(3, "iron-chest");
  await waitGame((s) => s.page === 1 && s.slots[3] === "iron-chest", "game received a new quickbar filter");
  await tap("#pageNext");
  await waitGame((s) => s.page === 2, "page selection updated in Factorio");
  mark("QUICK");
  await waitGame(
    (s) => s.page === 3 && s.slots[2] === "steel-chest",
    "game independently changed page and filter"
  );
  await page.waitForFunction(() => document.querySelector("#quickPage").textContent === "3 / 10");
  await page.waitForSelector(slot(2) + " canvas");
  await tap(slot(2));
  await waitGame((s) => s.holding === "steel-chest", "phone uses newly selected game page");
  await tool("clear");
  await tap("#deckGrip");
  await at(2);
  const point = await center(slot(2));
  await dispatch("touchStart", point);
  await delay(620);
  await dispatch("touchEnd");
  await page.waitForSelector("#catalog");
  await shot(page, "deck-choose");
  mark("REPLACE");
  await waitGame((s) => s.slots[2] === "stone-furnace", "game changed an open edit target");
  await page.fill("#search", "iron-chest");
  await tap('[data-item="iron-chest"]', 380);
  assert.equal(
    (await fixture()).slots[2],
    "stone-furnace",
    "preserve a game edit made after opening the picker"
  );
  await delay(1250);
  await tap("#quickEdit");
  await tap(slot(2));
  await tap("#unsetSlot");
  await waitGame((s) => !s.slots[2], "clear updates the original game quickbar");
  await tap("#quickEdit");
  await tap("#pagePrev");
  await tap("#pagePrev");
  await waitGame((s) => s.page === 1 && s.slots[3] === "iron-chest", "game keeps edits across page changes");
  await page.setViewportSize({ width: 844, height: 390 });
  await delay(320);
  await shot(page, "deck-landscape");
  await tap(slot(3));
  await waitGame((s) => s.holding === "iron-chest", "landscape quickbar follows same page");
  await tool("clear");
  assert.equal(frames, 0);
  console.log("PASS deck levels and home gesture margin, live two-way quickbar and stale edit protection");
} catch (e) {
  await shot(page, "deck-error");
  console.error((await page.locator("body").innerText()).slice(0, 500));
  throw e;
} finally {
  game.close();
  await app.stop();
}
