import { setup, login, assert, delay, fixture, shot, waitGame, script } from "./support.mjs";
import { resetScenario } from "./scenario.mjs";
import { touchDriver } from "./touch.mjs";
assert(script);
await resetScenario();
const app = await setup(),
  page = await app.open(true, 390, 844);
const { enter, view, point, drag, dispatch, tap, tool, world } = await touchDriver(page);
let frames = 0;
const errors = [];
page.on("websocket", (ws) =>
  ws.on("framereceived", ({ payload }) => {
    if (typeof payload !== "string") frames++;
    else {
      const m = JSON.parse(payload);
      if (m.data?.error || m.error) errors.push([m.type, m.error || m.data.error]);
    }
  })
);
const hold = async (x, y) => {
  await dispatch("touchStart", await point(x, y));
  await delay(430);
  await dispatch("touchEnd");
  await delay(190);
};
const ready = async (mode, count) => {
  await page.waitForSelector('#draftBar[data-mode="' + mode + '"] #draftInfo:enabled');
  await page.waitForFunction((n) => document.querySelector("#draftInfo").innerText.endsWith(" " + n), count);
};
const toolbar = async (width, height) => {
  await page.setViewportSize({ width, height });
  await delay(250);
  await tool("clipboard");
  await delay(220);
  const layout = await page.evaluate(() => {
    const { width, height } = document.querySelector("#machineDrawer").getBoundingClientRect();
    const buttons = [...document.querySelectorAll("#clipboard button")];
    const visible = buttons.every((b) => {
      const r = b.getBoundingClientRect();
      return (
        b.scrollWidth <= b.clientWidth + 1 &&
        b.scrollHeight <= b.clientHeight + 1 &&
        r.x >= 0 &&
        r.y >= 0 &&
        r.right <= innerWidth + 1 &&
        r.bottom <= innerHeight + 1 &&
        b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      );
    });
    return { width, height, visible, actions: buttons.map((b) => b.dataset.do) };
  });
  await shot(page, "blueprints-" + width);
  assert(layout.visible, JSON.stringify(layout));
  assert(width > height ? layout.width < 210 : layout.height < 205, JSON.stringify(layout));
  assert.deepEqual(layout.actions, ["copy", "cut", "paste", "remove", "upgrade", "plans", "library"]);
  await tap("#blueprints [data-do=close]", 280);
};
const named = (label) => page.locator(".planRow").filter({ hasText: label }).first();
const open = async (label) => {
  await named(label).locator(".planItem").tap();
  await page.waitForFunction(
    (label) => document.querySelector("#planPath strong").textContent.includes(label),
    label
  );
};
const add = async (label) => {
  await tap("#bookAdd", 60);
  await page.fill("#bookName", label);
  await tap("#bookForm button[type=submit]");
  await open(label);
};
const clickTile = (how) => tap('#draftChoices [data-choice="' + how + '"]');
try {
  assert(await page.locator("#login .choice").isVisible());
  await login(page, app.code);
  await enter();
  for (const [w, h] of [
    [320, 568],
    [568, 320],
    [844, 390],
    [390, 844],
  ])
    await toolbar(w, h);
  console.log("PASS compact seven-tool drawer, 320/568/844/390 CSS pixels");
  assert.equal(await page.locator("#tools button").count(), 4);
  await tool("library");
  const loaded = () => page.waitForSelector('#plans[aria-busy="false"] #planSearch:visible');
  await loaded();
  assert(await page.locator("#bookAdd").isHidden());
  assert(await page.locator("#planSave").isHidden());
  console.log("Personal records", await page.locator(".planRow").count());
  if (process.env.FP_TEST_LIBRARY) {
    // An opt-in local copy only. Never print record names or export strings.
    const snapshot = () => page.locator(".planRow").allTextContents();
    const original = await snapshot();
    assert(original.length > 0);
    for (let attempt = 0; attempt < 2; attempt++) {
      assert((await snapshot()).join() === original.join());
      for (let i = 0; i < 16; i++) {
        const book = page.locator(".planRow button.planItem:has(b)").first();
        const leaf = page.locator(".planRow button.planItem:not(:has(b))").first();
        if (await leaf.count()) {
          await leaf.tap();
          break;
        }
        assert(await book.count());
        await book.tap();
        await delay(260);
        await loaded();
      }
      await page.waitForSelector('#draftBar[data-mode="blueprint"] #draftInfo:enabled');
      await tap("#draftCancel", 350);
      await tool("library");
      await loaded();
    }
    console.log("PASS library copy, preview, cancel and re-use");
  }
  await tap('[data-shelf="shared"]');
  await loaded();
  assert.equal(await page.getAttribute('[data-shelf="shared"]', "aria-pressed"), "true");
  await page.fill("#planSearch input", "No match 12345");
  await tap("#planSearch button");
  await page.waitForSelector("#planList p");
  assert((await page.innerText("#planList")).includes("没有匹配"));
  await page.fill("#planSearch input", "");
  await page.waitForFunction(() => document.querySelector("#planList").innerText.includes("还没有蓝图"));
  await page.locator("#planSearch input").blur();
  await page.keyboard.press("b");
  await page.waitForSelector("#plans", {state:"hidden"});
  await page.keyboard.press("b");
  await loaded();
  assert.equal(await page.getAttribute('[data-shelf="personal"]', "aria-pressed"), "true");
  await tap("#plans [data-do=close]", 280);
  console.log("PASS blueprint library, shelves, search, B and read-only controls");
  await tool("remove");
  await page.waitForSelector("#player.removing");
  await tool("clear");
  await page.waitForSelector("#player.removing", {state:"hidden"});
  await hold(-2.5, -5.5);
  await ready("select", 1);
  assert(await page.locator("#draftApply").isHidden());
  await world(-0.5, -5.5);
  await ready("select", 2);
  await world(1.5, -5.5);
  await ready("select", 3);
  await hold(-0.5, -5.5);
  await ready("select", 2);
  await shot(page, "free-selection");
  await clickTile("cut");
  await ready("cut", 2);
  await clickTile("remove");
  await ready("remove", 2);
  await clickTile("copy");
  await ready("copy", 2);
  assert.equal((await fixture()).marked, 0);
  await tap("#draftSave", 320);
  const suffix = process.env.FP_PREVIEW ? "" : " " + Date.now().toString().slice(-5);
  const outer = "主基地" + suffix,
    inner = "仓储与物流" + suffix,
    name = "钢箱 · 间隔四格" + suffix;
  await page.fill("#planName", name);
  await add(outer);
  await add(inner);
  assert.equal(await page.inputValue("#planName"), name);
  await shot(page, "book-destination");
  await tap("#planSave button");
  await page.waitForSelector("#machineDrawer", { state: "hidden" });
  await tool("plans");
  await open(outer);
  await open(inner);
  assert((await named(name).innerText()).includes("2 个物体"));
  await page.waitForSelector("#toast",{state:"hidden"});
  await shot(page, "backpack-plans");
  await named(name).locator(".planUse").tap();
  await ready("blueprint", 2);
  assert.equal((await fixture()).count, 0);
  await tap("#draftCancel", 350);
  await tool("plans");
  await named(outer).locator(".planUse").tap();
  await ready("blueprint", 2);
  await tap("#draftApply", 350);
  const placed = await waitGame((s) => s.count === 2, "nested book paste");
  assert.equal(Math.abs(placed.ghosts[0].x - placed.ghosts[1].x), 4);
  await tool("undo");
  await waitGame((s) => s.count === 0, "backpack paste undone");
  console.log("PASS add/subtract tiles, switch actions, save into nested books, preview, paste, undo");
  await tool("upgrade");
  await drag(await point(6.6, -7.1), await point(9.5, -4.4), { hold: 430 });
  await ready("upgrade", 1);
  await tap("#draftInfo");
  await page.waitForSelector("#breakdown .upgradeTo");
  assert((await page.innerText("#totals")).includes("可升级 1"));
  await shot(page, "upgrade-detail");
  await tap("#details [data-do=close]", 280);
  await tap("#draftCancel", 240);
  await tool("copy");
  await drag(await point(-2.5, -7.5), await point(1.5, -3.5), { hold: 430 });
  await ready("copy", 5);
  await hold(-0.5, -5.5);
  await ready("copy", 4);
  await world(-0.5, -5.5);
  await ready("copy", 5);
  await tap("#draftCancel", 240);
  console.log("PASS upgrade target detail, box hole and restore");
  const eye = await view();
  await drag({ x: eye.cx, y: eye.cy }, { x: eye.cx - 42, y: eye.cy - 151 });
  await world(8.5, -5.5, 450);
  await page.waitForSelector("#station [data-slot=modules-1]");
  const before = await page.locator("#machineDrawer").boundingBox();
  await tap("[data-slot=modules-1]");
  await world(-0.5, -5.5);
  await page.waitForSelector("#station [data-slot=storage-1]");
  assert.equal(await page.locator("#station .slotEditor").count(), 0);
  await world(2.5, -5.5);
  await delay(1850);
  await page.waitForSelector("#station [data-slot=storage-1]");
  await world(8.5, -5.5, 0);
  await world(-0.5, -5.5, 0);
  await world(8.5, -5.5, 0);
  await page.waitForSelector("#station [data-slot=modules-1]");
  assert.deepEqual(await page.locator("#machineDrawer").boundingBox(), before);
  console.log("PASS same open drawer switches machine, empty tap, rapid last-tap wins");
  assert.equal(frames, 0);
  assert.deepEqual(errors, []);
} catch (e) {
  console.error(
    await page
      .locator("body")
      .innerText()
      .then((t) => t.slice(0, 620)),
    errors
  );
  if (!process.env.FP_TEST_LIBRARY) await shot(page, "plans-error");
  throw e;
} finally {
  await app.stop();
}
