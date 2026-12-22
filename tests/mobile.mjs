// Data-only machine operations. Assertions read from the isolated scenario,
// never from UI success text. The first binary frame is a test failure.
import { setup, login, assert, delay, fixture, shot, waitGame, script } from "./support.mjs";
import { resetScenario } from "./scenario.mjs";
import { touchDriver } from "./touch.mjs";
await resetScenario();
const app = await setup();
const page = await app.open(true, 844, 430);
const inspect = (fn, message) => waitGame((s) => s.machine && fn(s.machine), message);
let binary = 0,
  chart = false,
  land = false,
  updates = 0;
page.on("websocket", (ws) =>
  ws.on("framereceived", ({ payload }) => {
    if (typeof payload !== "string") {
      binary++;
      return;
    }
    const m = JSON.parse(payload);
    if (m.type === "atlas") {
      const chunks = Object.values(m.data?.chunks || {});
      if (!m.data?.near && chunks.some((c) => c.chart)) chart = true;
      if (chunks.some((c) => c.land || c.packed)) land = true;
      updates++;
    }
    if (m.type === "notice" || m.error || m.data?.error)
      console.log("NOTICE", m.text || m.error || m.data?.error);
  })
);
const { tap, tool, world, pinch, enter, view, pull, drag, center, dispatch } = await touchDriver(page);
const op = async (id) => tap('#station [data-op="' + id + '"]');
const checkSlot = async (key) => {
  await tap('[data-slot="' + key + '"]');
  const result = await page.locator("#station .slotEditor").evaluate((editor) => {
    const grid = editor.closest(".slotGrid");
    if (!grid) return { error: "editor detached from slot grid" };
    const chosen = grid.querySelector(".chosen");
    const box = editor.getBoundingClientRect(),
      bounds = grid.getBoundingClientRect(),
      tile = chosen.getBoundingClientRect();
    const offset = box.top - tile.bottom;
    return {
      key: chosen.dataset.slot,
      offset,
      inside: box.left >= bounds.left && box.right <= bounds.right + 0.5 && box.bottom <= bounds.bottom + 0.5,
      clipped: editor.scrollWidth > editor.clientWidth + 1,
      row: [...grid.querySelectorAll(".slot")].filter(
        (b) => Math.abs(b.getBoundingClientRect().top - tile.top) < 1
      ).length,
    };
  });
  assert.equal(result.key, key);
  assert(result.inside && !result.clipped && result.offset >= 0 && result.offset < 8, JSON.stringify(result));
  if (key === "storage-1") assert(result.row >= 5);
};
const settledDrawer = () =>
  page
    .locator("#machineDrawer")
    .evaluate((el) => Promise.allSettled(el.getAnimations().map((a) => a.finished)));
const fullSide = async (phase) => {
  const edges = await page.evaluate(() => {
    const rect = (q) => document.querySelector(q).getBoundingClientRect();
    const drawer = rect("#machineDrawer");
    const header = rect("#station .heading");
    const close = rect("#station .closeStation");
    return {
      map: rect("#stage").left,
      toolbar: rect("#player header").right,
      left: drawer.left,
      right: drawer.right,
      grip: header.left,
      close: close.left,
      visible: visualViewport.offsetLeft + visualViewport.width,
    };
  });
  assert(
    Math.abs(edges.map - edges.left) < 1 &&
      edges.left >= edges.toolbar - 0.5 &&
      edges.grip >= edges.left - 0.5 &&
      edges.close >= edges.grip &&
      Math.abs(edges.right - edges.visible) < 1,
    phase + " " + JSON.stringify(edges)
  );
};
const machine = async () => {
  await world(8.5, -5.5);
  await page.waitForSelector("#station");
  await settledDrawer();
  assert.equal((await fixture()).gui, 0);
};
const select = async (id) => {
  await page.fill(".stationSearch", id);
  await tap('[data-choice="' + id + '"]', 350);
};
const moveBehindDrawer = async (landscape) => {
  const pane = page.locator("#machineDrawer");
  const before = await pane.boundingBox(),
    eye = await view();
  const from = landscape ? { x: 114, y: 198 } : { x: 92, y: 136 },
    to = { x: from.x + 74, y: from.y + 32 };
  assert.equal(await page.evaluate((p) => document.elementFromPoint(p.x, p.y)?.id, from), "screen");
  await page.touchscreen.tap(from.x, from.y);
  await page.waitForSelector("#feedback.tap");
  await drag(from, to);
  assert(Math.abs(((await view()).x - eye.x) * eye.px + 74) < 1);
  await drag(to, from);
  if (!landscape) {
    await pinch(1.25, 0, 0, -282);
    assert((await view()).px > eye.px * 1.18);
    await pinch(0.8, 0, 0, -282);
  }
  const after = await pane.boundingBox();
  assert.deepEqual(after, before);
  assert.equal(await pane.getAttribute("data-level"), "1");
  assert.equal(await pane.getAttribute("data-panel"), "station");
  assert.equal(await page.getAttribute("#shade", "hidden"), null);
  console.log("PASS map tap and pan preserve open " + (landscape ? "landscape" : "portrait") + " drawer");
};
try {
  await login(page, app.code);
  await enter();
  const initial = await fixture();
  await pinch(0.25);
  await delay(750);
  await shot(page, "data-map");
  assert(chart, "Expected the real chart");
  assert.equal((await view()).layer, "chart");
  await pinch(2.4);
  await delay(700);
  await shot(page, "data-detail");
  assert(land, "Expected terrain, not just a chart");
  assert.equal((await view()).layer, "detail");
  assert.equal((await fixture()).zoom, initial.zoom);
  console.log("PASS chart to detailed world");
  await machine();
  await page.waitForSelector("#machineDrawer.side");
  await moveBehindDrawer(true);
  await shot(page, "data-machine");
  // A right-hand thumb has much less travel than half the drawer width.
  // Scroll back to the first column, then dismiss from inside the content.
  const scroller = page.locator("#station .deviceBody");
  const scrollX = () => scroller.evaluate((el) => el.scrollLeft);
  const startColumn = { x: 650, y: 193 },
    endColumn = { x: 490, y: 190 };
  await drag(startColumn, endColumn);
  assert(Math.abs((await scrollX()) - 160) < 2, "slide the columns without pulling the drawer");
  await drag(endColumn, startColumn);
  assert((await scrollX()) <= 1, "returned to the first column");
  assert.equal(await page.getAttribute("#machineDrawer", "data-level"), "1");
  await drag(startColumn, { x: 681, y: 196 });
  assert.equal(await page.getAttribute("#machineDrawer", "data-level"), "1", "small nudge stays open");
  await drag(startColumn, { x: 786, y: 202 });
  assert(await page.locator("#machineDrawer").isHidden(), "pull right from the first column to dismiss");
  console.log("PASS landscape columns, right-edge nudge and intentional pull to close");
  await machine();
  const grip = await center("#machineGrip");
  await dispatch("touchStart", grip);
  await dispatch("touchMove", { x: grip.x - 150, y: grip.y });
  await dispatch("touchMove", { x: 1, y: grip.y });
  await page.waitForSelector("#machineDrawer.pulling");
  // Chromium can deliver the second touch move on the next display frame.
  await page.waitForFunction(
    () => document.querySelector("#machineDrawer").getBoundingClientRect().right <= innerWidth + 0.5,
    null,
    { timeout: 1500 }
  );
  await fullSide("dragged to screen edge");
  await dispatch("touchEnd");
  await settledDrawer();
  assert.equal(await page.getAttribute("#machineDrawer", "data-level"), "2");
  await fullSide("after release");
  await shot(page, "machine-full-side");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForSelector("#machineDrawer:not(.side)");
  await page.evaluate(() => document.documentElement.style.setProperty("--safe-l", "48px"));
  await page.setViewportSize({ width: 720, height: 360 });
  await page.waitForSelector("#machineDrawer.side");
  await fullSide("rotated with 48px left inset");
  await page.evaluate(() => document.documentElement.style.removeProperty("--safe-l"));
  await page.setViewportSize({ width: 844, height: 430 });
  await page.waitForFunction(
    () => document.querySelector("#machineDrawer").getBoundingClientRect().width > 750
  );
  await fullSide("restored width");
  console.log("PASS drawer at map edge during pull, release, rotation and cutout");
  await pull("#machineGrip", 265, 0);
  assert.equal(await page.getAttribute("#machineDrawer", "data-level"), "1");
  await op("recipe");
  await page.waitForSelector('[data-choice="transport-belt"]');
  await shot(page, "data-recipe");
  await select("transport-belt");
  await inspect((m) => m.recipe === "transport-belt", "change recipe");
  await page.waitForSelector('[data-slot="input-1"]');
  // These buttons are inside nested vertical scrollers. A swipe across
  // them must never open the slot/recipe picker or be lost to the browser.
  const slotPoint = await center('[data-slot="input-1"]');
  assert(slotPoint.x < 790);
  await drag(slotPoint, { x: 825, y: slotPoint.y + 4 });
  assert(
    await page.locator("#machineDrawer").isHidden(),
    "the narrow strip beside an input slot is enough to dismiss"
  );
  await machine();
  const recipePoint = await center('[data-op="recipe"]');
  assert.equal(
    await page.evaluate(
      (p) => document.elementFromPoint(p.x, p.y).closest("button")?.dataset.op,
      recipePoint
    ),
    "recipe"
  );
  await drag(recipePoint, { x: 805, y: recipePoint.y + 3 });
  assert(await page.locator("#machineDrawer").isHidden(), "dismiss over the recipe button");
  console.log("PASS landscape dismissal starting over slot and recipe buttons");
  await machine();
  await op("logisticConnection");
  await page.waitForSelector('[data-flag="connect_to_logistic_network"]');
  assert(await page.locator('[data-op="left"]').isDisabled(), "setup for an unwired machine is neutral");
  await op("main");
  await page.setViewportSize({ width: 390, height: 844 });
  await delay(310);
  await page.waitForSelector("#machineDrawer:not(.side)");
  const handle = await center("#machineGrip");
  await dispatch("touchStart", handle);
  await dispatch("touchMove", { ...handle, y: handle.y - 40 });
  await page.waitForSelector("#machineDrawer.pulling");
  assert.equal(
    await page.locator("#station h2").evaluate((n) => getComputedStyle(n, "::after").outlineStyle),
    "none"
  );
  await shot(page, "drag-strip");
  await delay(120);
  await dispatch("touchEnd");
  await delay(220);
  await pull("#machineGrip", 0, -276);
  assert.equal(await page.getAttribute("#machineDrawer", "data-level"), "2");
  await shot(page, "data-machine-tall");
  await pull("#machineGrip", 0, 250);
  assert.equal(await page.getAttribute("#machineDrawer", "data-level"), "1");
  await checkSlot("output-1");
  await checkSlot("input-1");
  await shot(page, "slot-input");
  await op("choose");
  await page.waitForSelector('[data-category="pad-test-special"]', { state: "attached" });
  for (const [category, item] of [
    ["logistics", "transport-belt"],
    ["production", "assembling-machine-1"],
    ["intermediate-products", "iron-plate"],
    ["combat", "firearm-magazine"],
    ["pad-test-special", "pad-test-chip"],
  ]) {
    const tab = '#station [data-category="' + category + '"]';
    await tap(tab, 80);
    assert.equal(await page.getAttribute(tab, "aria-pressed"), "true");
    assert.equal(await page.locator('[data-choice="' + item + '"]').count(), 1);
  }
  assert.equal(await page.locator('[data-choice="iron-plate"]').count(), 0);
  assert.equal(await page.textContent('#station [data-category="pad-test-special"]'), "测试扩展");
  await shot(page, "data-groups");
  await select("iron-plate");
  await page.fill('[data-amount="min"]', "23");
  await moveBehindDrawer(false);
  assert.equal(await page.inputValue('[data-amount="min"]'), "23");
  assert.equal(await page.inputValue(".stationSearch"), "iron-plate");
  await op("stack");
  await op("confirmAmount");
  await inspect((m) => m.iron === 100, "robot delivery, 100 iron plates");
  await delay(350);
  await shot(page, "data-order");
  await tap('[data-slot="input-1"]');
  await op("cancel");
  await inspect((m) => m.iron === 0, "cancel delivery");
  for (const i of [1, 2]) {
    await checkSlot("modules-" + i);
    if (i === 1) await shot(page, "slot-module");
    await op("choose");
    await page.waitForSelector('[data-choice="speed-module"]');
    assert.equal(await page.locator('[data-choice="iron-plate"]').count(), 0);
    await select("speed-module");
    const qty = page.locator('[data-amount="min"]');
    assert.equal(await qty.inputValue(), "1");
    assert(!(await qty.isEditable()));
    assert.equal(await page.locator('.amountBar [data-op="stack"]').count(), 0);
    if (i === 1) {
      await shot(page, "one-module");
      await qty.evaluate((input) => {
        input.value = "20";
      });
      await op("confirmAmount");
      assert.equal(await qty.inputValue(), "1");
      assert(!(await fixture()).machine.modules[1]);
    }
    await op("confirmAmount");
    await inspect(
      (m) => m.modules?.[i]?.count === 1 && m.modules[i].id === "speed-module",
      "only one module per slot " + i
    );
  }
  await page.waitForSelector("#toast", { state: "hidden" });
  await page.waitForFunction(() => document.querySelectorAll('[data-slot^="modules-"] .order').length === 2);
  const ordered = await page.locator('[data-slot="modules-2"]').boundingBox();
  assert(ordered.y + ordered.height <= 844 && ordered.y > 398, JSON.stringify(ordered));
  await shot(page, "two-module-slots");
  for (const i of [1, 2]) {
    await tap('[data-slot="modules-' + i + '"]');
    await op("cancel");
    await inspect(
      (m) => !m.modules[i] && (i !== 1 || m.modules[2]?.count === 1),
      "cancel one module slot " + i
    );
  }
  await op("close");
  await page.setViewportSize({ width: 844, height: 430 });
  await delay(300);
  for (const wire of ["red", "green"]) {
    await tap("#network");
    await tap('[data-net="' + wire + 'Wire"]');
    await waitGame((s) => s.stack === wire + "-wire", "hold " + wire);
    await world(8.5, -5.5);
    await world(1.5, -5.5);
    await tool("clear");
    await waitGame((s) => !s.stack, "clear wire");
    await inspect((m) => m[wire] === 1, "connect " + wire);
  }
  await delay(500);
  await shot(page, "data-wires");
  await machine();
  await op("network");
  assert.equal(await page.locator('[data-flag="connect_to_logistic_network"]').count(), 0);
  assert.equal(await page.locator('[data-flag="read_fuel"]').count(), 0);
  assert(await page.locator('[data-op="left"]').isDisabled());
  assert(await page.locator('[data-flag="include_in_crafting"]').isDisabled());
  await tap('[data-wire="input-red"]');
  await tap('[data-wire="output-green"]');
  await inspect(
    (m) => !m.wires.input.red && m.wires.input.green && m.wires.output.red && !m.wires.output.green,
    "independent wire colors"
  );
  await tap('[data-wire="input-red"]');
  await tap('[data-wire="output-green"]');
  await tap('[data-flag="circuit_read_contents"]');
  await page.waitForSelector('[data-flag="include_in_crafting"]:enabled');
  assert(await page.locator('[data-flag="include_in_crafting"]').isEnabled());
  await tap('[data-flag="circuit_read_contents"]');
  await tap('[data-flag="circuit_enable_disable"]');
  await inspect((m) => m.enabled, "enable circuit");
  await op("left");
  await select("iron-plate");
  await op("confirmAmount");
  await inspect((m) => m.signal === "iron-plate", "first signal");
  await op("right");
  await page.fill('[data-amount="min"]', "42");
  await op("confirmAmount");
  await inspect((m) => m.comparator === "<" && m.value === 42, "iron plate < 42");
  await delay(300);
  await shot(page, "data-circuit-landscape");
  await page.setViewportSize({ width: 390, height: 844 });
  await delay(350);
  await shot(page, "data-circuit");
  await op("logisticConnection");
  assert.equal(await page.locator(".connectionBox").count(), 1);
  assert.equal(await page.locator("[data-wire]").count(), 0);
  assert(await page.locator('[data-op="left"]').isDisabled());
  await tap('[data-flag="connect_to_logistic_network"]');
  await inspect((m) => m.connection.enabled, "connect to logistics");
  await op("left");
  assert.equal(await page.locator('[data-op="fluid"],[data-op="virtual"]').count(), 0);
  await select("copper-plate");
  await page.fill('[data-amount="min"]', "121");
  await op("confirmAmount");
  await page.locator(".conditionRow select").selectOption("≥");
  await inspect(
    (m) =>
      m.connection.left?.name === "copper-plate" &&
      m.connection.value === 121 &&
      m.connection.op === "≥" &&
      m.signal === "iron-plate" &&
      m.value === 42 &&
      m.comparator === "<",
    "copper >= 121 vs wired iron < 42"
  );
  await shot(page, "data-logistic-condition");
  await op("right");
  await select("steel-plate");
  await op("confirmAmount");
  await inspect(
    (m) => m.connection.right?.name === "steel-plate" && m.value === 42,
    "logistic signal comparison"
  );
  await op("right");
  await op("constant");
  await page.fill('[data-amount="min"]', "-3");
  await op("confirmAmount");
  await inspect(
    (m) => !m.connection.right && m.connection.value === -3 && m.connection.op === "≥",
    "signed logistic constant"
  );
  await tap('[data-flag="connect_to_logistic_network"]');
  await op("network");
  assert.equal(await page.locator('[data-op="right"]').innerText(), "42");
  await inspect((m) => !m.connection.enabled && m.enabled && m.value === 42, "disconnect only logistics");
  await tap('[data-flag="circuit_read_recipe_finished"]');
  await tap('[data-setting="circuit_recipe_finished_signal"] button');
  await op("virtual");
  await select("signal-A");
  await inspect(
    (m) => m.wires.recipe && m.wires.finished?.name === "signal-A",
    "read the recipe finished signal"
  );
  await op("close");
  await page.waitForSelector("#machineDrawer", { state: "hidden" });
  await world(-0.5, -5.5);
  await page.waitForSelector('[data-slot="storage-1"]');
  await settledDrawer();
  const scroll = () => page.locator(".deviceBody").evaluate((el) => el.scrollTop);
  // A ten-column chest can now fit almost entirely in the half-open drawer.
  const room = await page.locator(".deviceBody").evaluate((el) => el.scrollHeight - el.clientHeight);
  assert(room > 24, "test fixture must scroll");
  const travel = Math.min(140, room);
  const start = { x: 183, y: 705 },
    up = { x: 183, y: 705 - travel };
  await page.waitForFunction((pt) => document.elementFromPoint(pt.x, pt.y)?.closest(".deviceBody"), start);
  await drag(start, up);
  const shifted = await scroll();
  assert(Math.abs(shifted - travel) < 3, "content follows finger to its limit " + [shifted, travel]);
  await drag(up, start);
  assert((await scroll()) < 5, "content returns before the drawer collapses");
  await drag({ x: 174, y: 472 }, { x: 174, y: 807 });
  await page.waitForSelector("#machineDrawer", { state: "hidden" });
  await world(-0.5, -5.5);
  await checkSlot("storage-1");
  await shot(page, "slot-storage");
  await op("remove");
  await waitGame(
    (s) => s.chest.removing && s.chest.copper === 25,
    "mark 25 copper plates without creating or destroying stock"
  );
  await delay(250);
  await shot(page, "data-storage");
  await tap('[data-slot="storage-1"]');
  await op("cancel");
  await waitGame((s) => !s.chest.removing && s.chest.copper === 25, "cancel pickup");
  await pull("#machineGrip", 0, 465);
  await page.waitForSelector("#machineDrawer", { state: "hidden" });
  console.log("PASS machine drawer portrait and landscape detents and dismissal");
  if (script) {
    // Keep the right assembler out from under the tool grip on small screens.
    const v = await view();
    await drag({ x: v.cx + 63, y: v.cy - 65 }, { x: v.cx - 64, y: v.cy + 10 });
    for (const [width, height] of [
      [568, 320],
      [667, 375],
      [932, 430],
    ]) {
      await page.setViewportSize({ width, height });
      await delay(310);
      await machine();
      const toggleDrawer = async () => {
        const h = await center("#machineGrip");
        await page.touchscreen.tap(h.x, h.y);
        await settledDrawer();
      };
      await toggleDrawer();
      await fullSide("full drawer at " + width);
      await toggleDrawer();
      const bounds = await scroller.boundingBox();
      const first = { x: bounds.x + 33, y: bounds.y + bounds.height * 0.72 };
      const next = { x: first.x + 124, y: first.y + 2 };
      await drag(next, first);
      const moved = await scrollX();
      assert(Math.abs(moved - 124) < 2, "landscape content should track the finger at " + width);
      if (width === 568) {
        const col = page.locator("#station .machinePane").nth(1);
        const pane = await col.boundingBox();
        const from = { x: pane.x + 31, y: bounds.y + bounds.height - 31 };
        await drag(from, { x: from.x + 3, y: from.y - 80 });
        assert(await col.evaluate((n) => n.scrollTop > 50), "vertical scroll stays inside the column");
        assert.equal(await scrollX(), moved);
      }
      await drag(first, next);
      assert((await scrollX()) <= 1);
      assert.equal(await page.getAttribute("#machineDrawer", "data-level"), "1");
      await drag(first, next);
      assert(await page.locator("#machineDrawer").isHidden(), "second right drag should close at " + width);
      console.log("PASS assembler columns and edge dismissal", width, height);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await delay(310);
  }
  await tool("menu");
  assert.equal(await page.locator('[data-do="video"]').isVisible(), !script);
  assert.equal(await page.locator("#switch").isVisible(), false);
  await shot(page, "data-settings");
  assert.equal(binary, 0);
  assert.equal((await fixture()).gui, 0);
  console.log("PASS no native GUI or video during data controls", updates, "atlas responses");
  if (!script) {
    await tap('#settings [data-do="close"]');
    await page.setViewportSize({ width: 844, height: 430 });
    await delay(300);
    await machine();
    await op("native");
    await waitGame((s) => s.gui === 1, "opt-in native panel");
    assert(binary > 0);
    await tap("[data-panel=back]");
    await waitGame((s) => s.gui === 0, "close native panel");
    await tool("menu");
    await tool("video");
    await page.waitForSelector("#screen[data-map=ready]");
    const b = binary;
    await delay(850);
    assert.equal(binary, b);
    console.log("PASS video stopped after explicit return to data");
  }
  console.log("MOBILE PASS");
} catch (e) {
  await shot(page, "data-error");
  console.error((await page.locator("body").innerText()).slice(0, 550));
  throw e;
} finally {
  await app.stop();
}
