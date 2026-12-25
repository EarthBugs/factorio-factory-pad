import { object as drawObject } from "./atlas.js";
import { drawPorts, polePin, wireAnchor } from "./transport.js";
import { tr, problem, values } from "./widgets.js";

const amber = "#ffcf42",
  blue = "#50aaff",
  green = "#6cf36a",
  orange = "#ff9f29";
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const limit = (n, min, max) => Math.min(max, Math.max(min, n));
function rotate([a, b], dir) {
  const angle = (dir * Math.PI) / 8;
  return [a * Math.cos(angle) - b * Math.sin(angle), b * Math.cos(angle) + a * Math.sin(angle)];
}
const coord = (v, dim) => Math.floor(v + (dim % 2 ? 0 : 0.5)) + (dim % 2 ? 0.5 : 0);
const ghost = (pos, pr, dir) => ({
  x: coord(pos.x, pr[dir % 8 === 4 ? 3 : 2]),
  y: coord(pos.y, pr[dir % 8 === 4 ? 2 : 3]),
  dir,
  ok: true,
});
// Network coverage is square. A charging-only port may link well beyond
// its own orange area. Index nearby centres once per preview change.
export function portLinks(parts, center, existing) {
  const cells = new Map(), seen = new Set(), lines = new Map();
  let count = 0;
  let size = 1;
  for (const nodes of [parts, existing])
    for (const node of nodes) size = Math.max(size, node[2] * 2);
  collect: for (const nodes of [parts, existing]) {
    const preview = nodes === parts;
    for (const [u, v, reach] of nodes) {
      const x = preview ? center.x + u : u, y = preview ? center.y + v : v;
      const id = x + "/" + y;
      if (seen.has(id)) continue;
      seen.add(id);
      const a = Math.floor(x / size), b = Math.floor(y / size);
      for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) {
        const bucket = cells.get(i + "/" + j);
        if (!bucket) continue;
        for (const [xx, yy, r] of bucket) {
          const dx = x - xx, dy = y - yy;
          if (Math.max(Math.abs(dx), Math.abs(dy)) > reach + r) continue;
          // Merge overlapping collinear segments before stroking. Different
          // dash phases would otherwise fill one another's gaps.
          const vertical = dx === 0, slope = vertical ? 0 : dy / dx;
          const key = vertical ? "v/" + x : slope + "/" + (y - slope * x).toFixed(6);
          if (!lines.has(key)) lines.set(key, []);
          lines.get(key).push((vertical ? dy : dx) > 0 ? [xx, yy, x, y] : [x, y, xx, yy]);
          if (++count >= 8192) break collect;
        }
      }
      if (preview) {
        const key = a + "/" + b;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push([x, y, reach]);
      }
    }
  }
  const result = [];
  for (const spans of lines.values()) {
    const axis = spans[0][0] === spans[0][2] ? 1 : 0;
    spans.sort((a,b) => a[axis] - b[axis]);
    let last;
    for (const span of spans) {
      if (!last || span[axis] > last[axis+2]) {
        last = span;
        result.push(span);
      } else if (span[axis+2] > last[axis+2]) {
        last[2] = span[2];
        last[3] = span[3];
      }
    }
  }
  return result;
}

function line(g, x, y, a, b, color, width = 2) {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(a, b);
  g.stroke();
}
function zone(g, x, y, w, h, color, existing = false) {
  g.fillStyle = color + (existing ? "1a" : "35");
  g.strokeStyle = color + (existing ? "90" : "db");
  g.lineWidth = existing ? 1 : 1.6;
  g.fillRect(x - w / 2, y - h / 2, w, h);
  g.strokeRect(x - w / 2, y - h / 2, w, h);
}
function triangle(g, x, y, dir, size, color) {
  g.save();
  g.translate(x, y);
  g.rotate((dir * Math.PI) / 8);
  g.beginPath();
  g.moveTo(0, -size);
  g.lineTo(size, size * 0.65);
  g.lineTo(-size, size * 0.65);
  g.closePath();
  g.fillStyle = color;
  g.fill();
  g.lineWidth = 1.6;
  g.strokeStyle = "#221d11";
  g.stroke();
  g.restore();
}
function range(g, map, at, pr, dir, existing = false) {
  const spec = pr[4];
  if (!spec) return;
  const { x, y } = map.pixel(at.x, at.y),
    k = map.camera.px;
  const w = pr[dir % 8 === 4 ? 3 : 2],
    h = pr[dir % 8 === 4 ? 2 : 3];
  const box = (size, c) => zone(g, x, y, size * k, size * k, c, existing);
  if (spec.power) box(2 * spec.power, blue);
  if (spec.construction) box(2 * spec.construction, green);
  if (spec.logistic) box(2 * spec.logistic, orange);
  if (spec.effect) zone(g, x, y, (w + 2 * spec.effect) * k, (h + 2 * spec.effect) * k, "#54efd8", existing);
  if (spec.mine) box(Math.ceil(2 * spec.mine), "#6dccff");
  if (spec.farm) box((2 * spec.farm + 1) * 3, "#95db4d");
  if (spec.heat) zone(g, x, y, (w + 2 * spec.heat) * k, (h + 2 * spec.heat) * k, "#ff6c38", existing);
  if (spec.radar != null) {
    const midpoint = map.pixel(Math.floor(at.x / 32) * 32 + 16, Math.floor(at.y / 32) * 32 + 16);
    const size = (spec.radar * 2 + 1) * 32 * k;
    zone(g, midpoint.x, midpoint.y, size, size, "#6bafff", existing);
  }
  const radius = spec.radius || spec.support || spec.lightning || spec.area;
  if (radius) {
    const [ox, oy] = rotate(spec.offset || [0, 0], dir);
    const a = x + ox * k,
      b = y + oy * k;
    const angle = (dir * Math.PI) / 8 - Math.PI / 2,
      half = (spec.arc || 1) * Math.PI;
    g.beginPath();
    g.arc(a, b, k * radius, angle - half, angle + half);
    if (spec.min) g.arc(a, b, k * spec.min, angle + half, angle - half, true);
    else if (half < Math.PI) g.lineTo(a, b);
    g.closePath();
    const passive = spec.lightning || spec.area || spec.support;
    g.fillStyle = passive ? "#5eb5ff28" : "#ff5e3826";
    g.strokeStyle = passive ? "#81dfffce" : "#ff9466ca";
    g.lineWidth = 1.6;
    g.fill("evenodd");
    g.stroke();
  }
}
function icons(g, map, at, pr, dir, extra) {
  const spec = pr[4];
  if (!spec) return;
  const k = map.camera.px,
    { x, y } = map.pixel(at.x, at.y);
  if (map.alt && spec.io && (!spec.recipePorts || extra?.fluid))
    drawPorts(g, x, y, k, dir, map.portsAt(at.x, at.y, spec.io, spec), extra?.mirror);
  if (spec.pick && spec.drop) {
    for (const side of ["pick", "drop"]) {
      const pickup = side === "pick";
      const [dx, dy] = rotate(extra?.[side] || spec[side], extra?.[side] ? extra.turn : dir);
      const end = map.pixel(at.x + dx, at.y + dy);
      const tile = map.pixel(Math.floor(at.x + dx) + 0.5, Math.floor(at.y + dy) + 0.5);
      const size = limit(k * 0.21, 3, 11);
      g.strokeStyle = "#ffda5185";
      g.lineWidth = 1;
      g.strokeRect(tile.x - k / 2, tile.y - k / 2, k, k);
      const a = Math.atan2(dx, -dy);
      line(g, x + Math.sin(a) * k * 0.32, y - Math.cos(a) * k * 0.32, end.x, end.y, "#392509", 3.7);
      line(g, x + Math.sin(a) * k * 0.32, y - Math.cos(a) * k * 0.32, end.x, end.y, amber, 1.9);
      if (pickup) {
        g.fillStyle = amber;
        g.fillRect(end.x - size, end.y - size, 2 * size, 2 * size);
        g.strokeStyle = "#372509";
        g.lineWidth = 1.8;
        g.strokeRect(end.x - size, end.y - size, 2 * size, 2 * size);
      } else triangle(g, end.x, end.y, (a * 8) / Math.PI, size * 1.32, amber);
    }
  }
  if (spec.tunnel) {
    const sign = pr[1] === "pipe-to-ground" || extra?.out ? -1 : 1;
    const [dx, dy] = rotate([0, -1], dir);
    const n = Math.min(spec.tunnel, 256);
    for (let i = 1; i <= n; i++) {
      triangle(
        g,
        x + dx * sign * i * k,
        y + dy * sign * i * k,
        (dir + (pr[1] === "pipe-to-ground" ? 8 : 0)) % 16,
        limit(k * 0.21, 2, 10),
        i === n ? green : amber
      );
    }
  }
}
function slots(g, map, bays) {
  let i = 0;
  const k = map.camera.px;
  for (const [u, v, dir] of bays) {
    const { x, y } = map.pixel(u, v);
    g.save();
    g.translate(x, y);
    g.rotate((dir * Math.PI) / 8);
    const half = k * 0.94;
    g.fillStyle = "#fff5b620";
    g.fillRect(-half, -3 * k, 2 * half, 6 * k);
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        for (const [color, width] of [
          ["#30281b", 4],
          ["#ffe677", 2.2],
        ]) {
          g.beginPath();
          g.moveTo(a * half, b * 2.15 * k);
          g.lineTo(a * half, b * 3 * k);
          g.lineTo(a * 0.2 * k, b * 3 * k);
          g.strokeStyle = color;
          g.lineWidth = width;
          g.stroke();
        }
      }
    if (!i) triangle(g, 0, -1.8 * k, 0, limit(k * 0.45, 4, 14), amber);
    g.restore();
    i++;
    if (k >= 4) {
      g.save();
      g.font = "bold 13px sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.strokeStyle = "#1e1b17";
      g.lineWidth = 3;
      g.strokeText(String(i), x, y);
      g.fillStyle = "#ffe999";
      g.fillText(String(i), x, y);
      g.restore();
    }
  }
}
function straightBays(at, dir) {
  const [dx, dy] = rotate([0, -1], dir);
  return Array.from({ length: 8 }, (_, i) => [
    at.x + dy * 2 - dx * (3 + 7 * i),
    at.y - dx * 2 - dy * (3 + 7 * i),
    dir,
  ]);
}
function spots(g, map, hint, kind) {
  const k = map.camera.px;
  if (kind === "stock" || k < 3) return;
  let index = 0;
  for (const [u, v, d, upper] of values(hint?.points)) {
    if (++index > (kind === "stop" ? 12 : 64)) break;
    const a = map.pixel(u, v);
    if (a.x < 0 || a.y < 0 || a.x > map.width || a.y > map.height) continue;
    const size = limit(k * (kind === "stop" ? 0.47 : 0.35), 1.5, 17);
    g.save();
    g.globalAlpha = index <= 4 ? 0.96 : index <= 12 ? 0.73 : 0.55;
    g.translate(a.x, a.y);
    g.lineWidth = 1.7;
    g.strokeStyle = upper ? "#62deff" : "#a4ff76";
    g.fillStyle = "#062b1860";
    g.fillRect(-size, -size, size * 2, size * 2);
    g.strokeRect(-size, -size, size * 2, size * 2);
    if (size >= 4)
      triangle(g, 0, 0, (d + (kind === "signal" ? 8 : 0)) % 16, size * 0.65, upper ? "#62deff" : "#a4ff76");
    g.restore();
  }
}
// The game does not auto-wire two unconnected poles inside the same plan.
// Keep explicit spans and estimates to existing poles separate, including
// the case of a blueprint stamped on top of an existing pole.
const poleKey = (x, y) => x + "," + y;
const cell = (n) => Math.floor(n / 16);
export function wirePlan(parts, center, coverage, existing = []) {
  const nodes = [],
    byIndex = new Map(),
    spans = [],
    used = new Map(),
    buckets = new Map();
  const make = (x, y, pr) => ({
    x,
    y,
    pr,
    remaining: Math.max(0, (pr[4].auto ?? 5) - (pr[4].used || 0)),
    neighbors: new Set(),
  });
  for (const [pr, x, y] of coverage) {
    if (pr[1] !== "electric-pole" || !pr[4]?.wire) continue;
    const item = make(x, y, pr);
    used.set(poleKey(x, y), item);
    const key = poleKey(cell(x), cell(y));
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(item);
  }
  const join = (a, b) => {
    a.neighbors.add(b);
    b.neighbors.add(a);
  };
  for (const [x, y, u, v] of existing) {
    const a = used.get(poleKey(x, y)),
      b = used.get(poleKey(u, v));
    if (a && b) join(a, b);
  }
  for (const [index, pr, u, v, copper] of parts) {
    const x = u + center.x,
      y = v + center.y,
      prior = used.get(poleKey(x, y));
    const node = prior || make(x, y, pr);
    node.onMap = !!prior;
    node.planned = true;
    node.saved = copper;
    nodes.push(node);
    byIndex.set(index, node);
  }
  function connect(a, b, saved) {
    if (!a || !b || a === b || (!saved && a.neighbors.has(b))) return;
    const length = dist(a, b),
      maximum = Math.min(a.pr[4].wire, b.pr[4].wire);
    if (length > maximum + 1e-6) {
      if (saved) spans.push({ a, b, saved, blocked: true });
      return;
    }
    if (!a.neighbors.has(b)) {
      join(a, b);
      a.remaining--;
      b.remaining--;
    }
    spans.push({ a, b, saved });
  }
  for (const node of nodes) for (const i of node.saved || []) connect(node, byIndex.get(i), true);
  const saved = spans.filter((s) => !s.blocked).length;
  let tooFar = null;
  for (const node of nodes) {
    if (node.onMap || node.remaining <= 0) continue;
    const reach = node.pr[4].wire,
      gap = reach + 2;
    const possible = [];
    for (let x = cell(node.x - gap); x <= cell(node.x + gap); x++)
      for (let y = cell(node.y - gap); y <= cell(node.y + gap); y++) {
        const group = buckets.get(poleKey(x, y));
        if (!group) continue;
        for (const other of group) {
          if (other.planned || other.remaining <= 0) continue;
          const d = dist(node, other),
            max = Math.min(reach, other.pr[4].wire);
          // A pole on the same footprint cannot be a new neighbor.
          const separation = (node.pr[2] + other.pr[2]) / 2;
          if (Math.max(Math.abs(node.x - other.x), Math.abs(node.y - other.y)) < separation) continue;
          if (d <= max + 1e-6) possible.push({ d, other });
          else if (nodes.length === 1 && d <= max + 2 && (!tooFar || d - max < tooFar.gap))
            tooFar = { a: node, b: other, gap: d - max };
        }
      }
    possible.sort((a, b) => a.d - b.d || a.other.y - b.other.y || a.other.x - b.other.x);
    for (const { other } of possible) {
      if (node.remaining <= 0) break;
      let redundant = false;
      for (const connected of node.neighbors)
        if (other.neighbors.has(connected)) {
          redundant = true;
          break;
        }
      if (!redundant) connect(node, other, false);
    }
  }
  const loose = nodes.filter((n) => !n.neighbors.size && !n.onMap);
  const matched = nodes.filter((n) => n.onMap).length;
  const external = spans.filter((s) => !s.saved).length;
  const invalid = spans.length - saved - external;
  if (tooFar && loose.length) spans.push({ ...tooFar, blocked: true });
  else tooFar = null;
  return { nodes, spans, loose, matched, saved, external, invalid, tooFar };
}
function wires(g, map, plan) {
  const k = map.camera.px;
  function point(n) {
    const [a, b] = k >= 10 ? wireAnchor(polePin(n.pr[0], n.pr[2]), 3) : [0, 0];
    return map.pixel(n.x + a, n.y + b);
  }
  function cross(x, y) {
    const r = limit(k * 0.26, 4, 8);
    for (const [color, width] of [
      ["#261715", 5],
      ["#ff6c50", 2.6],
    ]) {
      line(g, x - r, y - r, x + r, y + r, color, width);
      line(g, x - r, y + r, x + r, y - r, color, width);
    }
  }
  g.save();
  g.lineCap = "round";
  for (const { a, b, saved, blocked } of plan.spans) {
    const p = point(a),
      q = point(b),
      mx = (p.x + q.x) / 2,
      my = (p.y + q.y) / 2;
    if (
      Math.max(p.x, q.x) < -6 ||
      Math.min(p.x, q.x) > map.width + 6 ||
      Math.max(p.y, q.y) < -k - 6 ||
      Math.min(p.y, q.y) > map.height + 6
    )
      continue;
    const sag = k >= 10 ? k * 0.95 : 0;
    g.beginPath();
    g.moveTo(p.x, p.y);
    g.quadraticCurveTo(mx, my + sag, q.x, q.y);
    g.lineWidth = k >= 10 ? 4.2 : 3;
    g.strokeStyle = "#241607da";
    g.stroke();
    if (!saved || blocked) g.setLineDash([6, 5]);
    g.lineWidth = k >= 10 ? 2.35 : 1.6;
    g.strokeStyle = blocked ? "#fa7451" : saved ? "#ffaa4e" : "#ffe17d";
    g.stroke();
    g.setLineDash([]);
    if (blocked) cross(mx, my + sag / 2);
    else
      for (const end of [p, q]) {
        g.beginPath();
        g.arc(end.x, end.y, limit(k * 0.105, 2, 5), 0, Math.PI * 2);
        g.fillStyle = "#ffce66";
        g.fill();
        g.lineWidth = 1.2;
        g.strokeStyle = "#402008";
        g.stroke();
      }
  }
  if (!plan.tooFar)
    for (const node of plan.loose) {
      const { x, y } = point(node);
      if (x >= -8 && x <= map.width + 8 && y >= -8 && y <= map.height + 8) cross(x, y);
    }
  g.restore();
}
function wireText(plan, single) {
  if (single) {
    if (plan.matched) return tr("此处已有电杆", "Pole already here");
    if (plan.tooFar) return tr("超出接线距离", "Out of wire reach");
    return plan.external
      ? tr("可接 " + plan.external + " 根电杆", plan.external + " possible connections")
      : tr("附近无可接电杆", "No available pole nearby");
  }
  const text = [];
  if (plan.saved) text.push(tr("图内铜线 ", "Saved wires ") + plan.saved);
  if (plan.external) text.push(tr("可接外线 ", "Possible links ") + plan.external);
  else if (!plan.matched) text.push(tr("未找到外接电杆", "No outside link"));
  if (plan.matched) text.push(tr("已有电杆 ", "Existing poles ") + plan.matched);
  if (plan.loose.length) text.push(tr("孤立电杆 ", "Isolated poles ") + plan.loose.length);
  if (plan.invalid) text.push(tr("超距 ", "Out of reach ") + plan.invalid);
  return text.join(" · ");
}
function legend(s) {
  if (s.power) return tr("蓝色 · 供电", "Blue · Power") + " " + 2 * s.power + "×" + 2 * s.power;
  if (s.logistic) return tr("橙 · 物流  绿 · 建造", "Orange · Logistics  Green · Construction");
  if (s.pick) return tr("方块 · 抓取  箭头 · 放下", "Square · Pickup  Arrow · Drop");
  if (s.mine) return tr("采矿范围", "Mining area");
  if (s.effect) return tr("插件效果范围", "Beacon coverage");
  if (s.tunnel) return tr("地下最大距离", "Reach") + " " + s.tunnel;
  if (s.radar != null) return tr("雷达实时视野", "Live radar coverage");
  if (s.farm) return tr("种植范围", "Planting area");
  if (s.rail === "stop") return tr("黄框 · 车厢位置", "Yellow · Carriages");
  if (s.rail === "signal") return tr("绿框 · 信号位置", "Green · Signal slots");
  if (s.rail === "stock") return tr("旋转可调头", "Rotate to reverse");
  if (s.heat) return tr("供热范围", "Heating area");
  if (s.lightning) return tr("避雷范围", "Lightning protection");
  if (s.support) return tr("铁轨支撑范围", "Rail support");
  if (s.io)
    return s.recipePorts
      ? tr("配方决定流体接口", "Fluid ports depend on the recipe")
      : tr("ALT · 输入与输出", "ALT · Inputs and outputs");
  return tr("范围", "Range") + " " + (s.radius || s.area || "");
}
const closeTypes = new Set([
  "empty",
  "blueprint",
  "other",
  "upgrade-planner",
  "deconstruction-planner",
  "copy-paste-tool",
  "cut-paste-tool",
  "red-wire",
  "green-wire",
  "copper-wire",
]);
export class Guides {
  constructor(map, rpc, notice, action, touch) {
    Object.assign(this, { map, rpc, notice, action, touch });
    this.bar = document.getElementById("placeHint");
    this.apply = this.bar.querySelector("button");
    this.apply.onclick = () => this.place();
    this.serial = 0;
    this.layout = new Map();
  }
  stop() {
    this.serial++;
    this.id = this.pr = this.anchor = this.pointer = this.hint = this.pending = this.delayed = null;
    this.moving = this.submitting = false;
    this.bar.hidden = true;
    this.layout.clear();
    this.wireCache = null;
    this.portCache = null;
    clearTimeout(this.timer);
    if (this.map.active) this.map.invalidate();
  }
  sync(game, enabled) {
    const id = enabled && game.pocket >= 3 && !closeTypes.has(game.item) ? game.item : null;
    if (!id && !this.id) return;
    if (id === this.id && game.surface === this.surface) {
      if (this.dir !== game.dir) {
        this.dir = game.dir;
        if (this.pr) this.move(this.pointer || this.map.camera, true);
      }
      return;
    }
    this.stop();
    if (!id) return;
    this.id = id;
    this.dir = game.dir;
    this.surface = game.surface;
    const seq = this.serial;
    this.pending = this.rpc
      .ask("guide", { id, mode: "info" })
      .then((r) => {
        if (this.serial !== seq) return;
        this.pending = null;
        if (!r.pr) {
          if (this.delayed) this.delayed();
          return;
        }
        this.pr = r.pr;
        if (this.pr[4].link != null) {
          this.map.portPreview = true;
          this.map.refresh(true, 5);
        }
        if (this.pr[4].wire) this.watchWires(this.pr[4].wire);
        this.quality = r.quality;
        this.bar.hidden = false;
        this.apply.textContent = tr("确认放置", "Place");
        this.move(this.pointer || this.map.camera, true);
      })
      .catch((e) => {
        if (seq !== this.serial) return;
        this.pending = null;
        this.notice(problem(e.message));
        this.stop();
      });
  }
  move(pos, now = false, commit = false) {
    this.pointer = { x: pos.x, y: pos.y };
    if (!this.pr || this.submitting) return;
    this.hint = null;
    const spec = this.pr[4];
    if (!spec.rail) {
      this.anchor = ghost(pos, this.pr, this.dir);
      this.update();
      if (commit) void this.place();
      return;
    }
    this.anchor = null;
    const seq = ++this.serial;
    this.update();
    clearTimeout(this.timer);
    this.timer = setTimeout(
      async () => {
        try {
          const data = await this.rpc.ask("guide", { id: this.id, mode: "snap", ...this.pointer });
          if (seq !== this.serial) return;
          this.hint = data;
          this.anchor = data.ok ? data : null;
          this.update();
          if (commit && this.anchor) void this.place();
        } catch (e) {
          if (seq === this.serial) {
            this.hint = {};
            this.update();
            this.notice(problem(e.message));
          }
        }
      },
      now ? 0 : 95
    );
  }
  update() {
    this.apply.disabled = !this.anchor || this.submitting;
    this.bar.querySelector("span").textContent = this.anchor
      ? legend(this.pr[4])
      : this.hint?.planned
        ? tr("先建好铁轨，再单独放车", "Build the track before placing a car")
        : this.hint
          ? tr("请靠近有空位的铁轨", "Select a free rail position")
          : tr("正在对齐铁轨…", "Snapping to rail…");
    this.map.invalidate();
  }
  async place() {
    if (!this.anchor || this.submitting) return;
    const { x, y, dir } = this.anchor;
    const seq = this.serial;
    this.submitting = true;
    this.update();
    try {
      await this.rpc.ask("guide", {
        mode: "place",
        id: this.id,
        x,
        y,
        gesture: this.dir,
        steps: dir,
        code: this.quality,
      });
      if (this.serial !== seq) return;
      this.map.refresh(true, 30);
      this.notice(tr("已下达建造指令", "Build order placed"), 900);
      this.anchor = null;
      this.hint = null;
      this.bar.hidden = true;
    } catch (e) {
      if (this.serial === seq) this.notice(problem(e.message));
    } finally {
      if (this.serial === seq) {
        this.submitting = false;
        this.update();
      }
    }
  }
  hover(pos) {
    if (!this.pr || this.submitting || this.touch() || (this.pointer && dist(this.pointer, pos) < 0.12))
      return;
    this.bar.hidden = false;
    this.move(pos);
  }
  watchWires(reach) {
    this.map.wireReach = reach;
    this.wireCache = null;
    if (reach && this.map.active) this.map.refresh(true, 5);
  }
  prepareWires(data) {
    data.poles = [];
    data.ports = [];
    let reach = 0;
    data.parts.forEach(([id, x, y, , extra], n) => {
      const pr = data.types[id - 1];
      if (pr?.[4]?.link != null) data.ports.push([x, y, pr[4].link]);
      if (pr?.[4]?.wire) {
        reach = Math.max(reach, pr[4].wire);
        data.poles.push([n + 1, pr, x, y, extra?.copper]);
      }
    });
    this.map.portPreview = data.ports.length > 0;
    this.watchWires(reach);
    if (!reach && this.map.portPreview) this.map.refresh(true, 5);
  }
  paintPorts(g, center, data) {
    const map = this.map, source = data || this.pr, cache = this.portCache;
    if (cache?.source !== source || cache.x !== center.x || cache.y !== center.y || cache.live !== map.ports) {
      const links = portLinks(data?.ports || [[0, 0, this.pr[4].link]], center, map.ports || []);
      this.portCache = { source, x: center.x, y: center.y, live: map.ports, links };
    }
    g.save();
    g.setLineDash([9, 5]);
    g.beginPath();
    for (const [x, y, u, v] of this.portCache.links) {
      const a = map.pixel(x, y), b = map.pixel(u, v);
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
    }
    g.lineWidth = 4;
    g.strokeStyle = "#37290099";
    g.stroke();
    g.lineWidth = 2;
    g.strokeStyle = "#ffed38";
    g.stroke();
    g.restore();
  }
  paintWires(g, center, data) {
    const map = this.map,
      source = data || this.pr;
    const bar = data ? document.getElementById("wireHint") : this.bar;
    const snapshot = (map.coverage || []).filter(([pr]) => pr[1] === "electric-pole");
    const key = [
      center.x,
      center.y,
      map.near,
      ...snapshot.map(([pr, x, y]) => [pr[0], x, y, pr[4].wire, pr[4].auto, pr[4].used].join(",")),
      ...(map.copper || []),
    ].join("/");
    if (source !== this.wireCache?.source || key !== this.wireCache?.key) {
      const plan = wirePlan(data?.poles || [[1, this.pr, 0, 0]], center, snapshot, map.copper);
      this.wireCache = { source, key, plan };
    }
    const { plan } = this.wireCache;
    wires(g, map, plan);
    const label = bar.querySelector("span");
    const text = (data ? "" : legend(this.pr[4]) + " · ") + wireText(plan, !data);
    if (label.textContent !== text) label.textContent = text;
    if (data) bar.hidden = false;
  }
  gesture(m, pos, fallback) {
    if (this.pending && m.type === "tap") {
      this.pointer = pos;
      this.delayed = fallback;
      return true;
    }
    if (!this.pr) return false;
    if (this.submitting) return true;
    this.bar.hidden = false;
    if (m.type === "tap") {
      if (this.anchor && dist(this.anchor, pos) < 0.48) void this.place();
      else this.move(pos, true, !this.touch());
    } else if (m.type === "down" || m.type === "move" || m.type === "up") this.move(pos, m.type === "up");
    return true;
  }
  paint() {
    if (!this.pr || this.bar.hidden || !this.map.active) return;
    const map = this.map,
      g = map.g,
      k = map.camera.px;
    const s = this.pr[4],
      at = this.anchor || this.pointer;
    if (!at) return;
    const { x, y } = map.pixel(at.x, at.y);
    const dir = this.anchor?.dir ?? this.dir;
    g.save();
    if (s.wire || s.logistic || s.effect) {
      for (const [pr, a, b, angle] of map.coverage || []) {
        if (pr[1] !== this.pr[1]) continue;
        range(g, map, { x: a, y: b }, pr, angle, true);
      }
    }
    range(g, map, at, this.pr, dir);
    if (s.rail) spots(g, map, this.hint, s.rail);
    if (this.hint?.bays) slots(g, map, values(this.hint.bays));
    const color = this.anchor ? "#90ff72" : this.hint ? "#ff6052" : "#ffdb7a";
    const w = this.pr[dir % 8 === 4 ? 3 : 2] * k,
      h = this.pr[dir % 8 === 4 ? 2 : 3] * k;
    g.save();
    g.globalAlpha = 0.82;
    g.translate(x, y);
    g.scale(k / 32, k / 32);
    const heading = this.anchor?.heading ?? dir;
    drawObject(g, this.pr, dir, 0, 0, {preview:true,out:s.out,angle:s.rail === "stock" ? heading/16 : undefined});
    g.restore();
    if (s.rail === "stock") {
      g.save();
      g.translate(x, y);
      g.rotate((heading * Math.PI) / 8);
      zone(g, 0, 0, this.pr[2] * k, this.pr[3] * k, color);
      g.restore();
      triangle(g, x, y, heading, limit(k * 0.55, 6, 22), amber);
    } else zone(g, x, y, w, h, color);
    icons(g, map, at, this.pr, dir);
    if (s.wire) this.paintWires(g, at);
    if (s.link != null) this.paintPorts(g, at);
    g.restore();
  }
  // Move the whole blueprint together. Never move individual parts, override
  // an absolute grid or attract a plan containing its own tracks to older rail.
  alignBlueprint(data, center) {
    if (!this.map.near || !this.map.planRails?.length || data.absolute) return;
    if (data.railPart === undefined) {
      const fixed = data.types.some(
        (pr) => pr[1].endsWith("-rail") || pr[1].includes("curved-rail") || pr[1] === "rail-ramp"
      );
      data.railPart = null;
      if (!fixed)
        for (const kind of ["stop", "stock", "signal"]) {
          const part = data.parts.find(([id]) => data.types[id - 1][4]?.rail === kind);
          if (part) {
            data.railPart = { part, kind };
            break;
          }
        }
    }
    if (!data.railPart) return;
    const {
      part: [, u, v, dir],
      kind,
    } = data.railPart;
    if (dir % 4) return;
    const [gx, gy, phaseX, phaseY] = data.snap;
    const [dx, dy] = rotate([0, -1], dir).map(Math.round);
    const target = { x: center.x + u, y: center.y + v };
    let distance = kind === "signal" ? 1.61 : 2.81,
      best;
    const consider = (x, y) => {
      const gap = Math.hypot(x - target.x, y - target.y);
      if (
        gap >= distance ||
        Math.abs((x - u - phaseX) / gx - Math.round((x - u - phaseX) / gx)) > 0.001 ||
        Math.abs((y - v - phaseY) / gy - Math.round((y - v - phaseY) / gy)) > 0.001
      )
        return;
      distance = gap;
      best = { x: x - u, y: y - v };
    };
    for (const r of this.map.planRails) {
      if ((r.dir - dir) % 8 || dist(target, r) > 5) continue;
      if (kind === "stop") consider(r.x - 2 * dy, r.y + 2 * dx);
      else if (kind === "signal") {
        for (const a of [-0.5, 0.5]) consider(r.x + 1.5 * dy + a * dx, r.y - 1.5 * dx + a * dy);
      } else {
        const t = limit((target.x - r.x) * dx + (target.y - r.y) * dy, -1, 1);
        consider(r.x + dx * t, r.y + dy * t);
      }
    }
    if (best) Object.assign(center, best);
  }
  // One shape per prototype. Coverage on a moving plan never waits for the LAN.
  blueprint(g, data, center, after) {
    if (!data.guided) {
      data.guided = data.parts.filter((v) => data.types[v[0] - 1]?.[4]);
      this.layout.clear();
    }
    const map = this.map;
    if (after && data.poles?.length) this.paintWires(g, center, data);
    if (after && data.ports?.length) this.paintPorts(g, center, data);
    if (!after && data.poles?.length)
      for (const [pr, x, y, dir] of map.coverage || [])
        if (pr[1] === "electric-pole") range(g, map, { x, y }, pr, dir, true);
    let checked = 0;
    for (const [id, u, v, dir, extra] of data.guided) {
      const pr = data.types[id - 1],
        s = pr[4],
        at = { x: u + center.x, y: v + center.y };
      const pix = map.pixel(at.x, at.y),
        pad =
          map.camera.px *
          Math.max(
            12,
            s.construction || s.radius || s.power || s.tunnel || s.area || s.lightning || 0,
            s.rail === "stop" ? 60 : 0,
            s.radar ? 256 : 0
          );
      if (pix.x < -pad || pix.x > map.width + pad || pix.y < -pad || pix.y > map.height + pad) continue;
      if (after) {
        icons(g, map, at, pr, dir, extra);
        if (s.rail === "stock") triangle(g, pix.x, pix.y, dir, limit(map.camera.px * 0.46, 4, 18), amber);
        continue;
      }
      range(g, map, at, pr, dir);
      if (s.rail === "stop" || s.rail === "signal") {
        let hint;
        if (++checked <= 3 && map.scene?.pocket >= 3) {
          const key = [pr[0], at.x, at.y, dir].join("/");
          hint = this.layout.get(key);
          if (!hint) {
            const pending = {};
            this.layout.set(key, pending);
            if (this.layout.size > 12) this.layout.delete(this.layout.keys().next().value);
            setTimeout(() => {
              if (this.layout.get(key) !== pending || map.scene?.item !== "blueprint") return;
              this.rpc
                .ask("guide", { mode: "layout", id: pr[0], steps: dir, ...at })
                .then((r) => {
                  if (this.layout.get(key) !== pending) return;
                  this.layout.set(key, r);
                  map.invalidate();
                })
                .catch(() => {});
            }, 145);
          }
          spots(g, map, hint, s.rail);
        }
        if (s.rail === "stop")
          slots(
            g,
            map,
            hint?.bays && dist(hint, at) < 0.1 && hint.dir === dir ? values(hint.bays) : straightBays(at, dir)
          );
      }
    }
  }
}
