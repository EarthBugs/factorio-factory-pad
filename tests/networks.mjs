import { setup, login, assert, delay, fixture, shot, script } from "./support.mjs";
import { resetScenario } from "./scenario.mjs";
import { touchDriver } from "./touch.mjs";
assert(script);
await resetScenario();
const app = await setup();
const page = await app.open(true, 844, 430);
const { enter, tap, world, view, drag, pinch } = await touchDriver(page);
const net = (key) => tap('[data-net="' + key + '"]');
const row = (id) => '[data-entry="' + id + '"]';
const has = async (id, num) => {
  await page.waitForFunction(
    ({ id, num }) => [...document.querySelectorAll(id)].some((r) => r.innerText.includes(num)),
    { id: row(id), num }
  );
};
try {
  await login(page, app.code);
  await enter();
  await pinch(0.5);
  const before = await view();
  await drag({ x: before.cx + 90, y: before.cy + 75 }, { x: before.cx - 140, y: before.cy - 84 });
  await delay(620);
  await tap("#network");
  await has("iron-plate", "122");
  await has("copper-plate", "43");
  await shot(page, "logistics-wide");
  await net("supply");
  await has("steel-plate", "18");
  assert((await page.locator(row("iron-plate") + " .netCounts").innerText()).includes("122"));
  assert((await page.locator(row("copper-plate") + " .netCounts").innerText()).includes("43"));
  await net("gaps");
  assert.equal(await page.locator(".netRow").count(), 1);
  assert.equal(await page.locator(row("steel-plate")).count(), 1);
  await net("gaps");
  await page.setViewportSize({ width: 390, height: 844 });
  await delay(260);
  await shot(page, "logistics-stock");
  await net("signal");
  await net("pick");
  await page.waitForSelector("#targeting");
  await world(17.5, 11.5, 430);
  await has("iron-plate", "122");
  await has("copper-plate", "43");
  assert.equal(await page.locator(row("iron-plate")).count(), 2);
  await shot(page, "signals");
  await net("red");
  assert.equal(await page.locator(row("iron-plate")).count(), 1);
  await net("green");
  assert.equal(await page.locator(row("iron-plate")).count(), 1);
  await page.fill("#net .stationSearch", "copper-plate");
  assert.equal(await page.locator(".netRow").count(), 1);
  await net("close");
  await world(17.5, 11.5);
  await page.waitForSelector("#machineDrawer");
  assert.equal(await page.locator('#station [data-op^="net-"]').count(), 0);
  await tap('[data-slot="storage-1"]');
  const stock = page.locator('.slotGrid .slotEditor .slotStock[data-item="iron-plate"]');
  await stock.waitFor();
  assert.equal(await stock.locator(".stockTitle b").textContent(), "122");
  assert.equal(await stock.locator('[data-supply="passive"] b').textContent(), "122");
  assert.equal(await stock.locator('[data-supply="storage"] b').textContent(), "0");
  await page.waitForFunction(
    () => !document.querySelector(".stationTitle")?.textContent.includes("passive-provider-chest")
  );
  await shot(page, "slot-supply");
  await tap('#station [data-op="close"]');
  await world(19.5, 11.5);
  await tap('[data-slot="storage-1"]');
  const stored = page.locator('.slotStock[data-item="copper-plate"]');
  await stored.waitFor();
  assert.equal(await stored.locator('[data-supply="storage"] b').textContent(), "43");
  await tap('[data-slot="storage-2"]');
  assert.equal(await page.locator(".slotStock[data-item]").count(), 0);
  await tap('#station [data-op="close"]');
  const final = await fixture();
  assert.equal(final.gui, 0);
  assert.equal(final.count, 0);
  console.log("PASS logistics, supply breakdown, gaps, wire color, search and stock in the selected slot");
} catch (e) {
  await shot(page, "net-error");
  console.error((await page.locator("body").innerText()).slice(-460));
  throw e;
} finally {
  await app.stop();
}
