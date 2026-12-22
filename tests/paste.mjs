import { setup, login, assert, delay, fixture, shot, waitGame, script } from "./support.mjs";
import { resetScenario } from "./scenario.mjs";
import { touchDriver } from "./touch.mjs";

assert(script);
const trigger = await resetScenario();
const app = await setup();
const page = await app.open(true, 390, 844);
const { enter, tap, view, point, drag, tool } = await touchDriver(page);
const ready = async () => page.waitForSelector('#draftBar[data-mode="blueprint"] #draftApply:enabled');
const at = async () => page.locator("#ink").getAttribute("data-bounds");
try {
  await login(page, app.code);
  await enter();
  const v = await view();
  await drag(await point(2.5, 10.5), { x: v.cx, y: v.cy });
  await trigger("OBSTACLES");
  await ready();
  const original = await at();
  assert.equal(original, "-6,10,11,11");
  await tap("#draftApply");
  await page.waitForFunction(() => document.querySelector("#pasteReason").innerText.includes("铁箱"));
  const text = await page.innerText("#pasteConflict");
  for (const term of ["树木", "岩石", "悬崖", "铁箱", "Shift"]) assert(text.includes(term), text);
  for (const [width, height] of [
    [390, 844],
    [320, 568],
    [568, 320],
    [844, 390],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await delay(250);
    const visible = await page.evaluate(() =>
      [...document.querySelectorAll("#draftBar button:not([hidden])")]
        .filter((b) => b.getClientRects().length)
        .every((b) => {
          const r = b.getBoundingClientRect();
          return (
            b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) &&
            r.left >= 0 &&
            r.right <= innerWidth &&
            r.top >= 0 &&
            r.bottom <= innerHeight
          );
        })
    );
    await shot(page, "paste-conflict-" + width);
    assert(visible, "conflict actions visible at " + width + " x " + height);
    assert.equal(await at(), original);
  }
  const untouched = await fixture();
  assert.equal(untouched.count, 0);
  assert.equal(untouched.stack, "blueprint");
  assert(Object.values(untouched.obstacles).every((v) => !v));
  console.log("PASS collision bubble, translated name, unchanged world and portrait/landscape layout");
  await drag(await point(2.5, 10.5), await point(2.5, 5.5), { hold: 450 });
  assert(await page.isHidden("#pasteConflict"));
  assert.notEqual(await at(), original);
  await drag(await point(2.5, 5.5), await point(2.5, 10.5), { hold: 450 });
  assert.equal(await at(), original);
  await tap("#draftApply");
  await tap("#pasteAdjust");
  assert(await page.isHidden("#pasteForce"));
  assert.equal(await at(), original);
  await tap("#draftApply");
  await tap("#pasteForce");
  const after = await waitGame((s) => s.count === 4, "native Shift placement");
  assert(after.obstacles["tree-01"] && after.obstacles["big-rock"] && after.obstacles.cliff);
  assert.equal(after.obstacles["iron-chest"], false);
  assert(!after.ghosts.some((g) => g.x === 2.5));
  await page.waitForSelector("#draftBar", { state: "hidden" });
  assert.match(await page.innerText("#toast"), /新增虚影 4.*跳过 1/);
  await shot(page, "paste-receipt");
  await tool("undo");
  await waitGame(
    (s) => s.count === 0 && Object.values(s.obstacles).every((v) => !v),
    "one undo cancels ghosts and clearance"
  );
  await trigger("OBSTACLES");
  await ready();
  await tap("#draftApply");
  await page.waitForSelector("#pasteForce");
  await tap("#draftCancel");
  await waitGame(
    (s) => !s.stack && !s.count && Object.values(s.obstacles).every((v) => !v),
    "cancel without clearance"
  );
} catch (e) {
  console.error((await page.locator("body").innerText()).slice(-440), await at());
  await shot(page, "paste-error");
  throw e;
} finally {
  await app.stop();
}
