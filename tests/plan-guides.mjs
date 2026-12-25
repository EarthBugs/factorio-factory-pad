// A station in a blueprint without rails may align the entire plan as one unit.
import { setup, login, assert, delay, waitGame, shot, fixture } from "./support.mjs";
import { resetScenario } from "./scenario.mjs";
import { touchDriver } from "./touch.mjs";
const trigger = await resetScenario({ headless: true });
await trigger("RAIL");
await waitGame((s) => s.yard, "test yard");
const host = await setup();
const p = await host.open(true, 390, 844);
let results = [],
  errors = [];
p.on("websocket", (s) =>
  s.on("framereceived", ({ payload }) => {
    if (typeof payload !== "string") return;
    const m = JSON.parse(payload);
    if (m.type !== "pocket") return;
    if (m.data?.error) errors.push(m.data.error);
    if (m.data?.mode === "blueprint" || m.data?.points) results.push(m.data);
  })
);
const { view, enter, drag, point, tap } = await touchDriver(p);
const bounds = async () => (await p.locator("#ink").getAttribute("data-bounds")).split(",").map(Number);
try {
  await login(p, host.code);
  await enter();
  for (let i = 0; i < 10; i++) {
    const v = await view(),
      dx = (v.x - 5) * v.px,
      dy = (v.y - 25) * v.px;
    if (Math.hypot(dx, dy) < 6) break;
    await drag(
      { x: v.cx, y: v.cy },
      { x: v.cx + Math.min(130, Math.max(-130, dx)), y: v.cy + Math.min(150, Math.max(-150, dy)) },
      { rest: 145 }
    );
  }
  await trigger("GUIDE-PLAN");
  await p.waitForSelector('#draftBar[data-mode="blueprint"] #draftApply:enabled');
  await delay(520);
  const data = results.find((r) => r.types?.length === 3);
  assert(data, JSON.stringify(errors));
  const spec = Object.fromEntries(data.types.map((row) => [row[0], row[4]]));
  assert(spec.inserter.pick && spec["medium-electric-pole"].power && spec["train-stop"].rail === "stop");
  const [x0, y0, x1, y1] = await bounds();
  const x = (x0 + x1) / 2,
    y = (y0 + y1) / 2;
  await drag(await point(x, y), await point(5, 30.4), { hold: 470, after: 640 });
  assert.deepEqual(await bounds(), [2, 30, 8, 33]);
  assert(
    results.some((r) => r.bays?.length >= 1 && r.x === 3 && r.y === 31),
    JSON.stringify(errors)
  );
  assert.equal((await fixture()).count, 0);
  await shot(p, "plan-guides");
  await tap("#draftTurn", 550);
  const rotated = await bounds();
  assert.equal(rotated[2] - rotated[0], 3);
  assert.equal(rotated[3] - rotated[1], 6);
  assert.equal((await fixture()).count, 0);
  for (let i = 0; i < 3; i++) await tap("#draftTurn", 320);
  assert.deepEqual(await bounds(), [2, 30, 8, 33]);
  await tap("#draftApply", 410);
  const state = await waitGame((s) => s.count === 3, "station blueprint built as ghosts");
  for (const [name, x, y] of [
    ["train-stop", 3, 31],
    ["medium-electric-pole", 5.5, 32.5],
    ["inserter", 7.5, 32.5],
  ])
    assert(
      Object.values(state.ghosts).some((g) => g.name === name && g.x === x && g.y === y),
      JSON.stringify(state.ghosts)
    );
  assert.deepEqual(errors, []);
  console.log("PASS blueprint station, coverage, pickup/drop, rotation and matching placement");
} catch (e) {
  console.error(
    "box",
    await bounds().catch(() => null),
    errors,
    results.map((r) => [r.mode, r.dir, r.x, r.y, r.bays?.length])
  );
  await shot(p, "plan-guide-failure");
  throw e;
} finally {
  await host.stop();
}
