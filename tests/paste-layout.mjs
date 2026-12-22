// Browser-only regression. The live engine and its undo group are tested by paste.mjs.
import { setup, login, assert, delay, shot } from "./support.mjs";
import { touchDriver } from "./touch.mjs";
const app = await setup();
try {
  for (const [w, h, locale, touch = true] of [
    [390, 844, "zh-CN"],
    [320, 568, "zh-CN"],
    [568, 320, "zh-CN"],
    [844, 390, "en-US"],
    [1280, 720, "zh-CN", false],
  ]) {
    const page = await app.open(touch, w, h, locale);
    const { tap, enter, point, drag } = await touchDriver(page);
    const game = {
      surface: "nauvis",
      pocket: 2,
      w: 1440,
      h: 900,
      x: 0.5,
      y: 0.5,
      dir: 0,
      remote: true,
      gui: 0,
      item: "blueprint",
      tick: 100,
      zoom: 1,
      density: 1,
    };
    const sent = [];
    let ticket = 0;
    await page.routeWebSocket("**/connect", (ws) => {
      const send = (m) => ws.send(JSON.stringify(m));
      const status = () => send({ type: "state", condition: "ready", game, video: false });
      ws.onMessage((raw) => {
        const m = JSON.parse(raw);
        const reply = (data) => send({ type: "pocket", request: m.frame, data });
        if (m.type === "hello") {
          send({ type: "welcome", mode: m.mode });
          status();
        } else if (m.type === "heartbeat") status();
        else if (m.type === "atlas")
          send({
            type: "atlas",
            seq: m.gesture,
            data: { seq: m.gesture, chunks: [], near: true, last: true },
          });
        else if (m.type === "catalog")
          send({ type: "catalog", page: 0, data: { page: 0, last: true, items: [] } });
        else if (m.type === "pocket") {
          if (m.action === "preview")
            reply({
              token: 15,
              total: 5,
              snap: [1, 1, 0.5, 0.5],
              types: [["steel-chest", "container", 1, 1]],
              parts: [-8, -4, 0, 4, 8].map((x) => [1, x, 0, 0]),
              rows: [],
              last: true,
            });
          else if (m.action === "confirm") {
            sent.push(m);
            if (!m.down)
              reply({
                blocked: { tree: true, cliff: true, rock: true, object: "iron-chest", marks: [1, 2, 3, 4] },
                retry: ++ticket,
                names: { waiting: true },
              });
            else {
              reply({ done: true, placed: 4, matched: 0, skipped: 1, total: 5 });
              game.item = "empty";
              status();
            }
          } else if (m.action === "more") reply({ entity: locale === "zh-CN" ? "铁箱" : "Iron chest" });
          else reply({ rows: [], last: true });
        }
      });
    });
    try {
      await page.reload();
      await login(page, app.code, touch ? undefined : "touch");
      await enter();
      const shiftClick = () => page.click("#draftApply", { modifiers: ["Shift"] });
      // Holding Shift before seeing the warning must still give a normal first attempt.
      if (touch) await tap("#draftApply", 260);
      else await shiftClick();
      await page.waitForFunction(
        (name) => document.querySelector("#pasteReason").innerText.includes(name),
        locale === "zh-CN" ? "铁箱" : "Iron chest"
      );
      const title = await page.innerText("#pasteReason");
      assert(title.includes(locale === "zh-CN" ? "铁箱" : "Iron chest"), title);
      assert.equal(sent.length, 1);
      assert(!sent[0].down);
      const visible = await page.evaluate(() =>
        [...document.querySelectorAll("#draftBar button")]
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
      await shot(page, "paste-layout-" + w);
      assert(visible, "unreachable controls " + w);
      if (w === 390) {
        await drag(await point(0.5, 0.5), await point(0.5, -4.5), { hold: 460 });
        assert(await page.isHidden("#pasteForce"));
        await tap("#draftApply");
        assert.equal(sent.at(-1).y, -4.5);
      }
      if (touch) await tap("#pasteForce");
      else await shiftClick();
      await page.waitForFunction(() => /4.*1/.test(document.querySelector("#toast").innerText));
      assert(sent.at(-1).down);
      assert.equal(sent.at(-1).gesture, ticket);
      assert.equal(sent.at(-1).gui, 15);
      assert.equal(sent.at(-1).y, sent.at(-2).y);
      assert.match(await page.innerText("#toast"), /4.*1/);
      console.log("PASS conflict, translated name, safe retry, receipt", w, h);
    } catch (e) {
      await shot(page, "paste-layout-error");
      throw e;
    } finally {
      await page.close();
    }
  }
} finally {
  await app.stop();
}
