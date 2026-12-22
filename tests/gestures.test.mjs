import test from "node:test";
import assert from "node:assert/strict";
import { MapGestures } from "../web/gestures.js";
import { PanelView } from "../web/panel.js";

test("machine panel pinch keeps the anchor fixed, including repeated messages", () => {
  const panel = new PanelView();
  const layout = () => panel.layout(844, 332, 1440, 900, { w: 1440, density: 1, gui: 1 });
  layout();
  const anchor = () => [
    panel.cx + (0.12 * panel.w) / panel.width,
    panel.cy - (0.08 * panel.h) / panel.height,
  ];
  const before = anchor();
  const pinch = { gesture: 1, ax: 0.62, ay: 0.42, x: 0.62, y: 0.42, scale: 2 };
  panel.move(pinch);
  const first = layout();
  assert(Math.abs(anchor()[0] - before[0]) < 1e-8 && Math.abs(anchor()[1] - before[1]) < 1e-8);
  panel.move(pinch);
  assert.deepEqual(layout(), first);
  panel.reset(true);
  assert.equal(layout().height, 332);
});

test("portrait panel reaches both edges and clamps without sending a map gesture", () => {
  const panel = new PanelView();
  const layout = () => panel.layout(390, 677, 1440, 900, { w: 1440, density: 1, gui: 1 });
  layout();
  let id = 0;
  for (const edge of [1, 0]) {
    for (let sweep = 0; sweep < 4; sweep++) {
      panel.move({ gesture: ++id, ax: edge, ay: 0.5, x: 1 - edge, y: 0.5, scale: 1 });
      layout();
    }
    assert(Math.abs(panel.cx + ((edge - 0.5) * panel.w) / panel.width - edge) < 1e-8);
  }
  panel.reset(true);
  assert.equal(layout().width, 390);
});

function p(x, y) {
  return { x: x / 400, y: y / 400, cx: x, cy: y };
}
function start() {
  const sent = [];
  let timer;
  const g = new MapGestures(
    (m) => sent.push(m),
    () => {},
    {
      setTimeout(fn, ms) {
        timer = { fn, ms };
        return timer;
      },
      clearTimeout() {
        timer = null;
      },
    }
  );
  return { g, sent, press: () => timer?.fn(), delay: () => timer?.ms };
}

test("single tap, with jitter, never emits a drag", () => {
  const { g, sent, press } = start();
  g.begin(1, p(200, 200));
  g.move(1, p(204, 202));
  g.end(1, p(204, 202));
  press();
  assert.deepEqual(sent, [{ type: "tap", action: "left", x: 0.51, y: 0.505 }]);
});
test("instant drag moves only the view, even with removal armed", () => {
  for (const remove of [true, false]) {
    const { g, sent, press } = start();
    g.begin(1, p(40, 90), remove);
    g.move(1, p(50, 90));
    press();
    g.move(1, p(220, 120));
    g.end(1, p(230, 120));
    assert.equal(sent.length, 3);
    assert(
      sent.every((m) => m.type === "view" && m.ax === 0.1 && m.scale === 1 && m.gesture === sent[0].gesture)
    );
    assert.equal(sent.at(-1).x, 0.575);
  }
});
test("release with a large displacement handles a coalesced move", () => {
  const { g, sent } = start();
  g.begin(1, p(50, 50));
  g.end(1, p(64, 60));
  assert.deepEqual(
    sent.map((x) => x.type),
    ["view"]
  );
});
test("hold before moving uses right down, motion, up", () => {
  const { g, sent, press, delay } = start();
  g.begin(1, p(100, 150), false);
  assert.equal(delay(), 350);
  press();
  g.move(1, p(200, 200));
  g.end(1, p(200, 200));
  assert.deepEqual(
    sent.map((x) => x.type),
    ["down", "move", "up"]
  );
  assert(sent.every((m) => m.action === "right"));
});
test("removal must be explicitly provided by the toolbar at the start of a gesture", () => {
  const { g, sent, press } = start();
  g.begin(1, p(100, 100), true);
  press();
  g.end(1, p(100, 100));
  g.begin(2, p(100, 100), false);
  g.end(2, p(100, 100));
  assert.deepEqual(
    sent.map((x) => x.action),
    ["remove", "remove", "left"]
  );
});
test("pinch zoom keeps a shared anchor, the last finger never taps", () => {
  const { g, sent, press } = start();
  g.begin(1, p(100, 200));
  g.begin(2, p(300, 200));
  press();
  g.move(1, p(50, 200));
  g.move(2, p(350, 200));
  g.end(2, p(350, 200));
  g.move(1, p(100, 200));
  g.end(1, p(100, 200));
  assert(sent.every((m) => m.type === "view" && m.ax === 0.5 && m.ay === 0.5));
  assert.equal(sent.at(-1).scale, 1.5);
  assert.equal(sent.at(-1).x, 0.5);
  assert.equal(g.phase, "idle");
});
test("turn a pan into a pinch without clicking or losing the new anchor", () => {
  const { g, sent } = start();
  g.begin(1, p(100, 200));
  g.move(1, p(125, 200));
  g.begin(2, p(275, 200));
  g.move(2, p(325, 200));
  g.end(1, p(125, 200));
  g.end(2, p(325, 200));
  assert.equal(sent.length, 2);
  assert.notEqual(sent[0].gesture, sent[1].gesture);
  assert.equal(sent[1].ax, 0.5);
});
test("cancel or tab blur releases the left button, cancels a pending tap", () => {
  const { g, sent, press } = start();
  g.begin(1, p(10, 10));
  g.abort();
  press();
  g.begin(2, p(20, 30));
  press();
  g.end(2, p(20, 30), true);
  g.abort();
  assert.deepEqual(
    sent.map((x) => x.type),
    ["down", "release"]
  );
  assert.equal(g.points.size, 0);
});
test("second finger after long press cannot turn selection into a pinch", () => {
  const { g, sent, press } = start();
  g.begin(1, p(40, 50));
  press();
  g.begin(2, p(150, 170));
  g.end(2, p(150, 170));
  g.end(1, p(40, 50));
  assert.deepEqual(
    sent.map((x) => x.type),
    ["down", "up"]
  );
});
