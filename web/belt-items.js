// Transport contents are a transient map layer. They never become part of a
// terrain/shape cache key or a selectable object. Coordinates are world tiles.
import { cancelBeltIcons, whenIconReady } from "./game-icons.js";
const index = (x, y) => y * 2000001 + x;
const chunk = (x, y) => Math.floor(x / 32) + "," + Math.floor(y / 32);
const kinds = new Set([
  "transport-belt",
  "underground-belt",
  "linked-belt",
  "splitter",
  "lane-splitter",
  "loader",
  "loader-1x1",
]);
const list = (xs) => (Array.isArray(xs) ? xs : Object.values(xs || {}));
const contains = (r, x, y) => x >= r.ax && x < r.x && y >= r.ay && y < r.y;
const colour = ["", "#5acf4c", "#5cafff", "#c178f7", "#ffaa15"];

// Irregular packet spacing should not cause a burst of motion and then
// a freeze. Finish the preceding interval while the next sample is early.
// Keep at most one old frame, never predict positions beyond actual data.
function playback(now, prior, data) {
  const dt = Math.min(320, Math.max(35, now - prior.when));
  const ticks = ((data.tick - prior.tick) * 1000) / 60;
  const sample = Math.abs(ticks - dt) <= 80 ? ticks : dt;
  const period = prior.period ? 0.74 * prior.period + 0.26 * sample : sample;
  const jitter = 0.6 * (prior.jitter || 0) + 0.4 * Math.abs(dt - period);
  const reserve = Math.min(65, 12 + 1.3 * jitter);
  const start = Math.max(now, Math.min(now + 78, prior.end || 0));
  const end = Math.max(start + 35, now + Math.min(320, period + reserve));
  return { start, end, period, jitter };
}

function locations(tile) {
  if (tile.transport) return tile.transport;
  const points = new Map();
  if (list(tile.types).some((pr) => kinds.has(pr[1])))
    for (const obj of list(tile.objects)) {
      const pr = tile.types[obj[0] - 1];
      if (!pr || obj[4] & 1 || !kinds.has(pr[1])) continue;
      const x = tile.x * 32 + Math.floor(obj[1] / 64),
        y = tile.y * 32 + Math.floor(obj[2] / 64);
      points.set(index(x, y), {
        x,
        y,
        dir: obj[3],
        bend: obj[5]?.bend,
        weight: pr[1].includes("splitter") ? 2 : 1,
      });
    }
  return (tile.transport = points);
}

// Interpolate between two positions of the same stack. The tangents come
// from the actual turn; a straight chord would cut across the inside lane.
function bendMotion(map, t, owner) {
  const x = t.x - t.dx,
    y = t.y - t.dy;
  let turn = owner;
  if (!turn.bend) {
    const a = Math.floor(x),
      b = Math.floor(y);
    const tile = map.tiles.get(chunk(a, b));
    turn = tile?.live && locations(tile).get(index(a, b));
    if (!turn?.bend) return;
  }
  const fx = [0, 1, 0, -1][turn.dir / 4],
    fy = [-1, 0, 1, 0][turn.dir / 4];
  const ix = fy * turn.bend,
    iy = -fx * turn.bend;
  if (!(t.dx * fx + t.dy * fy > 0 && t.dx * ix + t.dy * iy > 0)) return;
  const cx = turn.x + 0.5 + 0.5 * (fx - ix),
    cy = turn.y + 0.5 + 0.5 * (fy - iy);
  function tangent(a, b) {
    const start = Math.max(0, fx * (cx - a) + fy * (cy - b));
    const end = Math.max(0, ix * (a - cx) + iy * (b - cy));
    const scale = Math.hypot(start, end) || 1;
    return [(start * ix + end * fx) / scale, (start * iy + end * fy) / scale];
  }
  const [ax, ay] = tangent(x, y),
    [bx, by] = tangent(t.x, t.y);
  const length = Math.hypot(t.dx, t.dy) * (1 + 0.1 * (1 - ax * bx - ay * by));
  t.curve = [ax * length - t.dx, ay * length - t.dy, t.dx - bx * length, t.dy - by * length];
}

// Keep a single canvas for each item/stack/quality, shared by all lanes.
// When a local game icon arrives replace the fallback on the same canvas.
function stamp(art, name, count, quality, refresh) {
  const icon = art(name, "item", true);
  const canvas = document.createElement("canvas");
  canvas.width = 48;
  canvas.height = 48;
  const ctx = canvas.getContext("2d");
  let ready;
  const sprite = {
    canvas,
    get original() {
      return ready === true;
    },
    update() {
      const loaded = icon.dataset.source === "game";
      if (ready === loaded) return;
      ready = loaded;
      ctx.clearRect(0, 0, 48, 48);
      ctx.beginPath();
      ctx.ellipse(26, 32, 16, 10, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#11161c85";
      ctx.fill();
      const layers = Math.min(count, 4);
      for (let i = 0; i < layers; i++) ctx.drawImage(icon, 4, 5 - i * 3, 40, 40);
      if (quality > 0) {
        ctx.beginPath();
        ctx.arc(10, 36, 5, 0, Math.PI * 2);
        ctx.strokeStyle = "#171819";
        ctx.lineWidth = 2;
        ctx.fillStyle = colour[quality] || "#ffb72c";
        ctx.fill();
        ctx.stroke();
      }
    },
  };
  sprite.update();
  if (!ready)
    whenIconReady(icon, () => {
      sprite.update();
      refresh(sprite);
    });
  return sprite;
}

export class BeltItems {
  constructor(map, art, inflate) {
    this.map = map;
    this.art = art;
    this.inflate = inflate;
    this.seq = 2000000000;
    this.reset();
  }
  reset() {
    if (this.enabled) cancelBeltIcons();
    clearTimeout(this.timer);
    this.timer = 0;
    this.enabled = false;
    this.flight = null;
    this.cells = new Map();
    this.hold = null;
    this.sprites = new Map();
    this.previous = [];
    this.parts = [];
    this.bounds = null;
    this.pauseUntil = 0;
    this.priorityUntil = 0;
    this.next = 0;
    this.limit = 430;
    this.delay = 0;
  }
  get active() {
    const m = this.map;
    return this.enabled && m.active && m.ready && m.near && !document.hidden;
  }
  change() {
    if (!this.active) {
      if (this.enabled) this.reset();
      return;
    }
    // A jump or a big pinch can put the next slice entirely off screen.
    // Let the single in-flight request finish, then sample the new view.
    const { x, y, px } = this.map.camera;
    if (
      this.bounds &&
      this.parts.length > 1 &&
      (!contains(this.bounds, x, y) || px < this.bounds.px * 0.72 || px > this.bounds.px * 1.4)
    )
      this.parts = [];
    this.wake();
  }
  update(data) {
    if (!this.map.near || !data.near) return;
    if (data.beltVersion === 1) this.enabled = true;
    if (!this.enabled) return;
    // Fog of war, removing a belt, or replacing one with a ghost must
    // immediately discard its contents, even if a sample is in flight.
    for (const cells of this.hold ? [this.cells, this.hold.cells] : [this.cells]) {
      for (const [k, c] of cells) {
        const t = this.map.tiles.get(c.chunk);
        if (!t?.live || !locations(t).has(k)) cells.delete(k);
      }
    }
    this.wake();
  }
  defer() {
    const now = performance.now();
    this.pauseUntil = now + 110;
    this.priorityUntil = now + 900;
  }
  wake() {
    if (!this.active || this.timer || this.flight) return;
    const wait = Math.max(0, this.next - performance.now(), this.pauseUntil - performance.now());
    this.timer = setTimeout(() => {
      this.timer = 0;
      this.ask();
    }, wait);
  }
  plan() {
    const m = this.map;
    const a = m.world(0, 0),
      b = m.world(1, 1);
    const view = {
      ax: Math.floor(a.x - 1),
      ay: Math.floor(a.y - 1),
      x: Math.ceil(b.x + 1),
      y: Math.ceil(b.y + 1),
    };
    const points = [];
    for (let ty = Math.floor(view.ay / 32); ty <= Math.floor(view.y / 32); ty++) {
      for (let tx = Math.floor(view.ax / 32); tx <= Math.floor(view.x / 32); tx++) {
        const t = m.tiles.get(tx + "," + ty);
        if (t?.live)
          for (const point of locations(t).values()) if (contains(view, point.x, point.y)) points.push(point);
      }
    }
    for (const [k, c] of this.cells) if (!contains(view, c.x, c.y)) this.cells.delete(k);
    const result = [];
    const divide = (r, points) => {
      if (!points.length || result.length >= 64) return;
      const w = r.x - r.ax,
        h = r.y - r.ay;
      const size = points.reduce((a, b) => a + b.weight, 0);
      if ((size <= this.limit && w * h <= 65535 && w <= 512 && h <= 512) || (w === 1 && h === 1)) {
        result.push(r);
        return;
      }
      const horizontal = w >= h;
      const n = horizontal ? Math.floor((r.x + r.ax) / 2) : Math.floor((r.y + r.ay) / 2);
      const left = horizontal ? { ...r, x: n } : { ...r, y: n },
        right = horizontal ? { ...r, ax: n } : { ...r, ay: n };
      divide(
        left,
        points.filter((p) => contains(left, p.x, p.y))
      );
      divide(
        right,
        points.filter((p) => contains(right, p.x, p.y))
      );
    };
    divide(view, points);
    this.bounds = { ...view, px: m.camera.px };
    this.parts = result;
    this.page = 0;
  }
  ask() {
    if (!this.active || this.flight) return;
    const now = performance.now();
    if (now + 1 < this.pauseUntil || now + 1 < this.next) {
      this.wake();
      return;
    }
    if (this.page === undefined || this.page >= this.parts.length) this.plan();
    if (!this.parts.length) return;
    const area = this.parts[this.page];
    const prior = this.previous[this.page];
    this.seq = this.seq >= 2147483646 ? 2000000001 : this.seq + 1;
    const id = this.seq;
    this.flight = { id, page: this.page, area, prior, start: now, surface: this.map.scene.surface };
    this.map.send({
      type: "atlas",
      mode: "belts",
      gesture: id,
      page: this.page,
      code: String(prior?.seq || 0),
      ...area,
    });
    // At most one sample can be enqueued at once. A slow VPN never creates
    // a backlog of old positions ahead of a tap or a machine setting.
    this.timer = setTimeout(() => {
      this.timer = 0;
      if (this.flight?.id !== id) return;
      this.flight = null;
      this.parts = [];
      this.previous = [];
      this.cells.clear();
      this.hold = null;
      this.map.invalidate();
      this.next = performance.now() + 200;
      this.wake();
    }, 1500);
  }
  sprite(type) {
    const [name, count, quality] = type,
      key = type.join("/");
    if (!this.sprites.has(key)) {
      if (this.sprites.size >= 196) this.sprites.delete(this.sprites.keys().next().value);
      const sprite = stamp(this.art, name, count, quality, (loaded) => {
        if (this.sprites.get(key) !== loaded || !this.active) return;
        // A cached group may contain the temporary drawing. Invalidate
        // only affected groups rather than waiting for another game packet.
        let changed = false;
        for (const cell of this.cells.values())
          if (cell.items.some((t) => t.icon === loaded.canvas)) {
            cell.run = null;
            changed = true;
          }
        if (changed) this.map.invalidate();
      });
      this.sprites.set(key, sprite);
    }
    return this.sprites.get(key).canvas;
  }
  decode(data, buf, request) {
    const { area } = request;
    const groups = [];
    if (!data.count) return groups;
    if (
      !buf ||
      data.count > 4096 ||
      buf.length > 34000 ||
      data.width !== area.x - area.ax ||
      data.x !== area.ax ||
      data.y !== area.ay ||
      !Array.isArray(data.types)
    )
      throw Error("invalid belt bounds");
    const icons = data.types.map((t) => this.sprite(t));
    const patterns = new Map();
    let pos = 0,
      count = 0;
    const moving = data.from != null && data.from === request.prior?.seq;
    for (let i = 0; i < buf.length;) {
      pos = (pos + (buf[i] | (buf[i + 1] << 8))) & 65535;
      const n = buf[i + 2];
      i += 3;
      const x = area.ax + (pos % data.width),
        y = area.ay + Math.floor(pos / data.width);
      if (!n || i + 5 * n > buf.length || !contains(area, x, y)) throw Error("invalid belt run");
      count += n;
      const k = index(x, y),
        tile = chunk(x, y);
      const live = this.map.tiles.get(tile);
      const owner = live?.live && locations(live).get(k);
      if (!owner) {
        i += 5 * n;
        continue;
      }
      const items = [];
      const x0 = buf[i],
        y0 = buf[i + 1];
      let signature = "",
        same = n >= 2 && n <= 10;
      let motion = false;
      for (let j = 0; j < n; j++, i += 5) {
        const icon = icons[buf[i + 2] - 1];
        if (!icon) throw Error("invalid belt item");
        const dx = moving ? (buf[i + 3] - 128) / 64 : 0,
          dy = moving ? (buf[i + 4] - 128) / 64 : 0;
        if (dx || dy) motion = true;
        if (same) {
          if (j && (items[0].dx !== dx || items[0].dy !== dy)) same = false;
          else signature += String.fromCharCode(256 + buf[i] - x0, 256 + buf[i + 1] - y0, buf[i + 2]);
        }
        const t = { icon, x: x + (buf[i] - 96) / 64, y: y + (buf[i + 1] - 96) / 64, dx, dy };
        if (dx && dy) {
          bendMotion(this.map, t, owner);
          same = false;
        }
        items.push(t);
      }
      const cell = { k, x, y, chunk: tile, motion, items };
      groups.push(cell);
      // Full belts repeat the same few lane patterns. Normalizing to the
      // leading stack allows their motion to share one raster per sample.
      if (same) {
        const match = patterns.get(signature);
        if (!match) patterns.set(signature, cell);
        else {
          if (!match.run) match.run = joinSprites(match.items);
          cell.run = match.run;
        }
      }
    }
    if (count !== data.count) throw Error("incomplete belt frame");
    return groups;
  }
  async accept(packet) {
    const q = this.flight,
      d = packet.data;
    if (!this.active || !q || packet.seq !== q.id) return;
    let now = performance.now(),
      ok = false;
    try {
      if (
        d?.belts === 1 &&
        d.seq === q.id &&
        d.page === q.page &&
        d.surface === q.surface &&
        d.surface === this.map.scene.surface
      ) {
        if (d.split) {
          this.limit = Math.max(16, Math.floor(this.limit / 2));
          this.parts = [];
        } else {
          const buf = d.items ? await this.inflate(d.items) : null;
          if (q !== this.flight || !this.active || d.surface !== this.map.scene.surface) return;
          const groups = this.decode(d, buf, q);
          now = performance.now();
          const whole = this.parts.length === 1 && q.page === 0;
          const timing =
            whole && q.prior?.whole && d.from === q.prior.seq && groups.some((c) => c.motion)
              ? playback(now, q.prior, d)
              : null;
          const start = timing?.start ?? now;
          const duration = timing
            ? timing.end - start
            : Math.min(320, Math.max(35, now - (q.prior?.when || now)));
          this.hold = null;
          if (whole) {
            if (start > now) this.hold = { until: start, cells: this.cells };
            this.cells = new Map();
          } else {
            for (const [k, c] of this.cells)
              if (contains(q.area, c.x, c.y) || now > c.expire) this.cells.delete(k);
          }
          for (const c of groups) {
            c.start = start;
            c.duration = duration;
            c.expire = now + Math.max(1550, 360 * this.parts.length);
            this.cells.set(c.k, c);
          }
          this.previous[q.page] = { seq: q.id, when: now, tick: d.tick, whole, ...timing };
          this.page++;
          this.map.invalidate();
          ok = true;
        }
      }
    } catch (e) {
      console.warn("Belt items: " + e.message);
    }
    if (q !== this.flight) return;
    clearTimeout(this.timer);
    this.flight = null;
    this.timer = 0;
    const rtt = now - q.start;
    this.delay = 0.75 * this.delay + 0.25 * rtt;
    if (!ok) this.parts = [];
    const gap = ok
      ? Math.max(this.parts.length > 1 ? 60 : 95, this.delay * 1.15, now < this.priorityUntil ? 175 : 0)
      : 260;
    this.next = Math.max(q.start + gap, now + 8);
    this.wake();
  }
  draw(g, u, v, px, w, h) {
    if (!this.cells.size) return;
    const now = performance.now();
    const s = px * 0.4375,
      r = s / 2;
    if (this.hold && now >= this.hold.until) this.hold = null;
    const cells = this.hold?.cells || this.cells;
    let moving = !!this.hold;
    for (const [key, c] of cells) {
      if (now > c.expire) {
        cells.delete(key);
        continue;
      }
      const part = c.motion ? Math.max(0, 1 - (now - c.start) / c.duration) : 0;
      if (part > 0) moving = true;
      if (c.run && px * this.map.dpr <= 64) {
        const t = c.items[0],
          run = c.run;
        const x = u + (t.x - t.dx * part + run.x) * px,
          y = v + (t.y - t.dy * part + run.y) * px;
        if (x < w && x + run.w * px > 0 && y < h && y + run.h * px > 0)
          g.drawImage(run.canvas, x, y, run.w * px, run.h * px);
        continue;
      }
      for (const t of c.items) {
        let x = u + (t.x - t.dx * part) * px,
          y = v + (t.y - t.dy * part) * px;
        if (part && t.curve) {
          const [ax, ay, bx, by] = t.curve;
          const blend = px * part * (1 - part);
          x += blend * (ax * part + bx * (1 - part));
          y += blend * (ay * part + by * (1 - part));
        }
        if (x < -r || x > w + r || y < -r || y > h + r) continue;
        g.drawImage(t.icon, x - r, y - r, s, s);
      }
    }
    if (moving) this.map.invalidate();
  }
}

function joinSprites(items) {
  let x = items[0].x,
    y = items[0].y,
    maxX = x,
    maxY = y;
  for (const p of items) {
    x = Math.min(x, p.x);
    y = Math.min(y, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  const canvas = document.createElement("canvas");
  canvas.width = (maxX - x) * 64 + 28;
  canvas.height = (maxY - y) * 64 + 28;
  const g = canvas.getContext("2d");
  for (const p of items) g.drawImage(p.icon, (p.x - x) * 64, (p.y - y) * 64, 28, 28);
  return {
    canvas,
    x: x - items[0].x - 14 / 64,
    y: y - items[0].y - 14 / 64,
    w: canvas.width / 64,
    h: canvas.height / 64,
  };
}
