import { art, object as drawObject } from "./atlas.js";
import { language } from "./locale.js";
import { problem } from "./station.js";

const tr = (zh, en) => (language === "zh" ? zh : en);
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const tool = {
  "copy-paste-tool": "copy",
  "cut-paste-tool": "cut",
  "deconstruction-planner": "remove",
  "upgrade-planner": "upgrade",
  blueprint: "blueprint",
};
const dirs = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const labels = {
  copy: ["复制", "Copy"],
  cut: ["剪切", "Cut"],
  remove: ["拆除", "Remove"],
  select: ["选区", "Selection"],
  upgrade: ["升级", "Upgrade"],
  blueprint: ["粘贴", "Paste"],
};
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export function snapped(n, step = 1, phase = 0) {
  return Math.floor((n - phase) / step + 0.5) * step + phase;
}
export function edgeSpeed(at, length) {
  const band = Math.min(70, length * 0.16);
  const t = clamp((band - Math.min(at, length - at)) / band, 0, 1);
  return (at < length / 2 ? -1 : 1) * 660 * t * t;
}
export function resizeBox(orig, dir, dx, dy) {
  const r = { ...orig };
  if (dir.includes("w")) r.x1 = Math.min(r.x2 - 1, orig.x1 + Math.round(dx));
  if (dir.includes("e")) r.x2 = Math.max(r.x1 + 1, orig.x2 + Math.round(dx));
  if (dir.includes("n")) r.y1 = Math.min(r.y2 - 1, orig.y1 + Math.round(dy));
  if (dir.includes("s")) r.y2 = Math.max(r.y1 + 1, orig.y2 + Math.round(dy));
  return r;
}
export class Requests {
  constructor(send) {
    this.send = send;
    this.pending = new Map();
    this.seq = 0;
  }
  ask(action, fields = {}) {
    const frame = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(frame);
        reject(Error("timeout"));
      }, 3600);
      this.pending.set(frame, (data) => {
        clearTimeout(timer);
        if (!data || data.error) reject(Error(data?.error || "timeout"));
        else resolve(data);
      });
      this.send({ type: "pocket", frame, action, ...fields });
    });
  }
  accept(packet) {
    this.pending.get(packet.request)?.(packet.data);
    this.pending.delete(packet.request);
  }
  reset() {
    for (const f of this.pending.values()) f(null);
    this.pending.clear();
  }
}

export class Review {
  constructor(map, api, modal, notice, action) {
    this.map = map;
    this.api = api;
    this.modal = modal;
    this.notice = notice;
    this.action = action;
    this.ink = $("ink");
    this.g = this.ink.getContext("2d");
    this.box = $("selection");
    this.bar = $("draftBar");
    this.rev = 0;
    this.item = null;
    this.handles = dirs.map((dir, i) => {
      const h = document.createElement("span");
      h.className = "knob";
      h.dataset.handle = dir;
      h.setAttribute("role", "button");
      h.setAttribute("aria-label", tr("选区控制点 ", "Selection handle ") + (i + 1));
      h.onpointerdown = (e) => this.handleStart(e, h, dir);
      h.onpointermove = (e) => this.handleMove(e);
      h.onpointerup = (e) => this.handleEnd(e);
      h.onpointercancel = (e) => this.handleEnd(e, true);
      h.onlostpointercapture = (e) => this.handleEnd(e, true);
      this.box.append(h);
      return h;
    });
    this.choices = [...$("draftChoices").querySelectorAll("button")];
    for (const b of this.choices)
      b.onclick = () => {
        if (!this.mode || this.mode === "blueprint" || this.submitting || this.drag) return;
        this.mode = b.dataset.choice;
        this.region();
      };
    $("draftSave").onclick = () => {
      if (!this.busy && this.mode === "copy" && this.data?.total) this.onSave?.(this.data.token, this.source);
    };
    $("draftCancel").onclick = () => this.cancel();
    $("draftApply").onclick = (e) => void this.confirm(!!(e.shiftKey && this.conflict?.retry));
    $("pasteAdjust").textContent = tr("调整位置", "Adjust");
    $("pasteAdjust").onclick = () => {
      if (this.submitting) return;
      this.clearConflict();
      this.paint();
    };
    $("pasteForce").onclick = () => void this.confirm(true);
    $("draftInfo").onclick = () => this.details();
    $("draftTurn").onclick = () => {
      if (this.mode !== "blueprint" || this.busy) return;
      this.clearConflict();
      this.busy = true;
      this.paint();
      this.action("rotate");
      clearTimeout(this.turnTimer);
      this.turnTimer = setTimeout(() => {
        this.busy = false;
        this.paint();
      }, 1300);
    };
  }
  reset() {
    this.clearConflict();
    this.rev++;
    this.stopEdge();
    clearTimeout(this.turnTimer);
    this.mode = this.source = null;
    this.data = null;
    this.drag = null;
    this.rect = null;
    this.anchorCell = null;
    this.center = null;
    this.busy = false;
    this.path = null;
    this.box.hidden = this.ink.hidden = this.bar.hidden = true;
    $("wireHint").hidden = true;
    if (this.guides) this.guides.wireCache=null;
    this.map.grid = false;
    $("player").classList.remove("reviewing");
  }
  cancel() {
    if (this.submitting) return;
    const mode = this.source;
    if (this.data?.token) void this.api.ask("discard", { gui: this.data.token, mode }).catch(() => {});
    this.reset();
    if (mode !== "right") this.action("clear");
    this.map.invalidate();
  }
  sync(s, enabled, armed) {
    if (!enabled) {
      if (this.mode) this.reset();
      this.item = null;
      return;
    }
    this.armed = armed;
    const changed = this.item !== s.item;
    const rotated = this.dir !== s.dir;
    this.item = s.item;
    this.dir = s.dir;
    if (this.item === "blueprint" && (changed || rotated)) {
      const target = !changed && this.center ? this.center : { x: this.map.camera.x, y: this.map.camera.y };
      this.reset();
      this.start("blueprint");
      this.center = target;
      void this.load("preview", { mode: "blueprint" }, target);
    } else if (this.mode && (changed || (this.source === "remove" && !armed))) this.reset();
  }
  start(mode) {
    this.mode = mode;
    this.source = mode === "select" ? "right" : mode;
    this.path = new Map();
    this.map.grid = true;
    $("player").classList.add("reviewing");
    this.map.invalidate();
  }
  async load(action, extra, target = null) {
    this.clearConflict();
    const rev = ++this.rev;
    const mode = this.mode;
    this.busy = true;
    this.data = null;
    this.paint();
    try {
      let page = await this.api.ask(action, extra);
      const result = { ...page, types: [], rows: [], parts: [] };
      let retries = 0;
      for (;;) {
        if (this.rev !== rev) return;
        if (page.waiting && retries++ < 3) {
          await pause(65);
          if (this.rev !== rev) return;
          page = await this.api.ask("more", { gui: page.token, mode: this.source, page: page.page });
          continue;
        }
        retries = 0;
        for (const key of ["types", "rows", "parts"]) result[key].push(...Object.values(page[key] || {}));
        if (page.last) break;
        page = await this.api.ask("more", { gui: page.token, mode: this.source, page: page.page + 1 });
      }
      if (this.rev !== rev) return;
      this.data = result;
      if (mode === "blueprint") {
        this.guides?.prepareWires(result);
        this.setCenter(target);
        this.bounds();
      }
    } catch (e) {
      if (this.rev !== rev) return;
      if (e.message !== "empty-area") this.notice(problem(e.message));

      this.data = { total: 0, rows: [], types: [], parts: [] };
    } finally {
      if (this.rev === rev) {
        this.busy = false;
        this.paint();
      }
    }
  }
  bounds() {
    const { types, parts } = this.data;
    let x1 = Infinity,
      y1 = Infinity,
      x2 = -Infinity,
      y2 = -Infinity;
    for (const [id, x, y, dir] of parts) {
      const pr = types[id - 1];
      if (!pr) continue;
      const w = (dir % 8 === 4 ? pr[3] : pr[2]) || 1,
        h = (dir % 8 === 4 ? pr[2] : pr[3]) || 1;
      x1 = Math.min(x1, x - w / 2);
      x2 = Math.max(x2, x + w / 2);
      y1 = Math.min(y1, y - h / 2);
      y2 = Math.max(y2, y + h / 2);
    }
    this.rect = Number.isFinite(x1) ? { x1, y1, x2, y2 } : null;
  }
  setCenter(point) {
    const [gx, gy, x, y] = this.data.snap;
    this.center = { x: snapped(point.x, gx, x), y: snapped(point.y, gy, y) };
    this.guides?.alignBlueprint(this.data, this.center);
    if (this.conflict && (this.center.x !== this.conflict.x || this.center.y !== this.conflict.y))
      this.clearConflict();
  }
  region() {
    const fields = { mode: this.source, code: this.mode };
    if (this.rect) {
      const { x1, y1, x2, y2 } = this.rect;
      Object.assign(fields, { ax: x1, ay: y1, x: x2, y: y2 });
    }
    if (this.path.size) void this.sweep(fields);
    else if (this.rect) void this.load("region", fields);
    else {
      // Keep the tile tool active after subtracting its final square.
      // A subsequent left click must not accidentally build on the map.
      this.rev++;
      this.busy = false;
      if (this.data?.token)
        void this.api.ask("discard", { gui: this.data.token, mode: this.source }).catch(() => {});
      this.data = { total: 0, rows: [], types: [], parts: [] };
      this.paint();
    }
  }
  async sweep(base) {
    const chunks = [];
    let buf = "";
    for (const key of this.path.keys()) {
      if (buf.length + key.length > 218) {
        chunks.push(buf);
        buf = "";
      }
      buf += key + ";";
    }
    if (buf) chunks.push(buf);
    const rev = ++this.rev;
    this.busy = true;
    this.data = null;
    this.paint();
    try {
      for (let i = 0; i < chunks.length; i++) {
        if (rev !== this.rev) return;
        const last = i === chunks.length - 1;
        const fields = { ...base, gesture: rev, page: i, id: chunks[i], down: last };
        if (last) {
          await this.load("sweep", fields);
          return;
        }
        await this.api.ask("sweep", fields);
      }
    } catch (e) {
      if (rev === this.rev) {
        this.notice(problem(e.message));
        this.reset();
      }
    }
  }
  clearConflict() {
    this.conflict = null;
    $("pasteConflict").hidden = true;
  }
  explain(result) {
    const b = result.blocked;
    const objects = [];
    if (b.tree) objects.push(tr("树木", "trees"));
    if (b.rock) objects.push(tr("岩石", "rocks"));
    if (b.cliff)
      objects.push(
        b.lockedCliff ? tr("悬崖（未解锁爆破）", "cliffs (explosives locked)") : tr("悬崖", "cliffs")
      );
    const nature = objects.length > 0;
    if (b.object) objects.push((result.names?.entity || b.object) + (b.ghost ? tr("虚影", " ghost") : ""));
    const reasons = [];
    if (objects.length)
      reasons.push(tr("与" + objects.join("、") + "重叠", "Overlaps " + objects.join(", ")));
    if (b.terrain) {
      const name = result.names?.tile || b.terrain;
      reasons.push(tr(name + "上无法放置", "Cannot build on " + name));
    }
    if (b.fog) reasons.push(tr("部分区域没有实时视野", "Part of the area is out of sight"));
    if (b.unexplored) reasons.push(tr("落点尚未探索", "Uncharted location"));
    if (b.stale) reasons.push(tr("上次确认已失效", "Confirmation expired"));
    if (b.refused) reasons.push(tr("游戏未能完成放置，请核对地图", "Placement interrupted. Check the map."));
    const reason =
      reasons.join(tr("，", ". ")) ||
      tr("游戏拒绝了这个落点，请检查地形和放置条件", "Check terrain and placement rules");
    $("pasteReason").textContent = tr("未放置 · ", "Not placed · ") + reason;
    $("pasteAdvice").textContent = result.retry
      ? tr(
          "标记清除树木、岩石和可爆破的悬崖，跳过已有建筑，只放能放的部分？",
          "Mark trees, rocks and removable cliffs for clearance and skip blocked positions?"
        )
      : result.attempted
        ? tr(
            "没有可新增的虚影。请长按拖动蓝图换个位置。",
            "No new ghosts. Hold and drag the blueprint to move it."
          )
        : tr("请调整落点或重新确认。", "Move the blueprint or confirm again.");
    const button = $("pasteForce");
    button.hidden = !result.retry;
    button.textContent =
      tr(
        nature ? (b.object ? "清障并跳过建筑" : "标记清障并粘贴") : "跳过重叠并粘贴",
        nature ? "Clear and skip" : "Skip blocked"
      ) + " · Shift";
    $("pasteConflict").hidden = false;
  }
  async showConflict(result) {
    const offer = (this.conflict = {
      ...this.center,
      retry: result.retry,
      marks: new Set(Object.values(result.blocked.marks || {})),
    });
    this.explain(result);
    // Translation can take another game tick. Only ask for the names, never
    // repeat the original paste, and ignore replies after a drag or rotation.
    for (let i = 0; result.retry && result.names?.waiting && i < 3; i++) {
      await pause(95);
      if (this.conflict !== offer || this.submitting) return;
      try {
        result.names = await this.api.ask("more", {
          mode: "blueprint",
          gui: this.data.token,
          gesture: result.retry,
          page: 0,
        });
      } catch {
        return;
      }
      if (this.conflict !== offer || this.submitting) return;
      this.explain(result);
      this.paint();
    }
  }
  async confirm(force = false) {
    if (this.busy || this.submitting || this.mode === "select" || !this.data?.total || this.drag) return;
    const mode = this.mode,
      rev = this.rev;
    if (force && (mode !== "blueprint" || !this.conflict?.retry)) return;
    this.submitting = true;
    this.busy = true;
    this.paint();
    try {
      const result = await this.api.ask("confirm", {
        gui: this.data.token,
        mode: this.source,
        code: mode,
        ...this.center,
        ...(force ? { down: true, gesture: this.conflict.retry } : {}),
      });
      if (result.blocked) {
        if (this.rev === rev) void this.showConflict(result);
        return;
      }
      if (mode === "blueprint" && result.placed != null) {
        const summary = [tr("新增虚影 ", "New ghosts ") + result.placed];
        if (result.matched) summary.push(tr("已有 ", "Matched ") + result.matched);
        if (result.skipped) summary.push(tr("跳过 ", "Skipped ") + result.skipped);
        this.notice(summary.join(" · "), 3100);
      } else if (result.applied != null && result.applied !== result.total)
        this.notice(tr("实际处理了 ", "Applied to ") + result.applied + " / " + result.total);
      if (this.rev === rev) this.reset();
      this.map.refresh(true, 30);
    } catch (e) {
      this.notice(problem(e.message), 3400);
      if (this.rev === rev) {
        if (mode === "blueprint" && this.item === "blueprint")
          await this.load("preview", { mode }, this.center);
        else this.reset();
      }
    } finally {
      this.submitting = false;
      this.busy = false;
      this.paint();
    }
  }
  details() {
    if (this.busy || !this.data) return;
    const pane = $("details"),
      list = $("breakdown");
    pane.querySelector("h2").textContent = tr(...labels[this.mode]) + tr("详情", " details");
    $("totals").textContent = tr(
      "共 " + this.data.total + " 个 · " + this.data.rows.length + " 种",
      this.data.total + " objects · " + this.data.rows.length + " types"
    );
    if (["upgrade", "select"].includes(this.mode)) {
      const count = this.data.rows.reduce((sum, r) => sum + (r.upgrades || 0), 0);
      $("totals").textContent += tr(" · 可升级 " + count, " · " + count + " upgrades");
    }
    list.replaceChildren();
    for (const r of [...this.data.rows].sort((a, b) => b.count - a.count)) {
      const line = document.createElement("div");
      const name = document.createElement("span"),
        num = document.createElement("b");
      name.textContent = (r.name || r.id) + (r.quality && r.quality !== "normal" ? " · " + r.quality : "");
      if (r.ghosts) name.textContent += tr(" · 虚影 " + r.ghosts, " · " + r.ghosts + " ghosts");
      num.textContent = "× " + r.count;
      if (r.to) {
        const after = document.createElement("span");
        after.className = "upgradeTo";
        after.append("→ ", art(r.to, "entity"), r.toName || r.to);
        if (r.upgrades !== r.count) after.append(" × " + r.upgrades);
        name.append(after);
      }
      line.append(art(r.id, r.kind), name, num);
      list.append(line);
    }
    this.modal("details");
  }
  stopEdge() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }
  edge() {
    if (!this.drag || !this.drag.moved || this.frame) return;
    let before = performance.now();
    const tick = (t) => {
      this.frame = 0;
      if (!this.drag || !this.map.active) return;
      const dt = clamp((t - before) / 1000, 0, 0.05);
      before = t;
      const { u, v } = this.drag;
      const sx = edgeSpeed(u * this.map.width, this.map.width - (this.map.coverX || 0)),
        sy = edgeSpeed(v * this.map.height, this.map.height - (this.map.coverY || 0));
      if (!sx && !sy) return;
      this.map.scroll(sx * dt, sy * dt);
      this.update(u, v);
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }
  pointer(e) {
    const r = this.map.canvas.getBoundingClientRect();
    return [clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)];
  }
  handleStart(e, node, dir) {
    if (this.drag || this.submitting || !this.rect || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    node.setPointerCapture(e.pointerId);
    const [u, v] = this.pointer(e);
    this.rev++;
    this.busy = false;
    this.drag = {
      kind: "handle",
      id: e.pointerId,
      dir,
      origin: { ...this.rect },
      initial: this.path,
      at: this.map.world(u, v),
      u,
      v,
    };
    this.paint();
  }
  handleMove(e) {
    if (this.drag?.id !== e.pointerId) return;
    e.preventDefault();
    this.drag.moved = true;
    this.update(...this.pointer(e));
    this.edge();
  }
  handleEnd(e, cancel = false) {
    if (this.drag?.id !== e.pointerId) return;
    if (cancel) {
      this.rect = this.drag.origin;
      this.path = this.drag.initial;
    } else this.update(...this.pointer(e));
    this.stopEdge();
    this.drag = null;
    this.region();
  }
  inside(x, y, rect = this.rect) {
    return !!rect && x >= rect.x1 && x < rect.x2 && y >= rect.y1 && y < rect.y2;
  }
  record(p) {
    this.anchorCell = { x: Math.floor(p.x), y: Math.floor(p.y) };
    const last = this.drag.last || p;
    const steps = Math.min(
      768,
      Math.max(1, Math.ceil(Math.max(Math.abs(p.x - last.x), Math.abs(p.y - last.y)) * 2))
    );
    for (let i = 1; i <= steps; i++) {
      const x = Math.floor(last.x + ((p.x - last.x) * i) / steps),
        y = Math.floor(last.y + ((p.y - last.y) * i) / steps);
      const key = x + "," + y;
      // A point only needs sending if it differs from the underlying box.
      if (this.inside(x, y) === this.drag.add) this.path.delete(key);
      else if (this.path.size < 768) this.path.set(key, { x, y });
      else if (!this.drag.warned && !this.path.has(key)) {
        this.drag.warned = true;
        this.notice(tr("一次最多可单独调整 768 格", "Up to 768 individual tile edits"));
      }
    }
    this.drag.last = p;
  }
  update(u, v) {
    const d = this.drag,
      p = this.map.world(u, v);
    d.u = u;
    d.v = v;
    if (d.kind === "handle") {
      this.rect = resizeBox(d.origin, d.dir, p.x - d.at.x, p.y - d.at.y);
      // Resizing across an added square absorbs it. Holes outside the
      // resized box must never become extra selected squares.
      this.path = new Map(
        [...d.initial].filter(([, { x, y }]) => this.inside(x, y, d.origin) === this.inside(x, y))
      );
    } else if (d.kind === "box") {
      this.rect = {
        x1: Math.floor(Math.min(p.x, d.at.x)),
        x2: Math.floor(Math.max(p.x, d.at.x)) + 1,
        y1: Math.floor(Math.min(p.y, d.at.y)),
        y2: Math.floor(Math.max(p.y, d.at.y)) + 1,
      };
    } else if (d.kind === "move")
      this.setCenter({ x: d.origin.x + p.x - d.at.x, y: d.origin.y + p.y - d.at.y });
    else this.record(p);
    this.paint();
  }
  abort() {
    if (!this.drag) return;
    this.stopEdge();
    if (this.drag.kind === "move") this.center = this.drag.origin;
    else if (this.drag.kind === "handle") {
      this.rect = this.drag.origin;
      this.path = this.drag.initial;
    } else if (this.drag.initial) {
      this.path = this.drag.initial;
    } else this.reset();
    this.drag = null;
    if (this.mode && this.mode !== "blueprint") this.region();
    this.paint();
  }
  gesture(m) {
    const kind = tool[this.item];
    if (!kind && !this.mode && m.type === "tap") return false;
    if (this.submitting || this.drag?.kind === "handle") return true;
    const p = this.map.world(m.x, m.y);
    if (m.type === "tap" || m.type === "down") {
      if (kind === "blueprint") {
        if (m.type === "tap" || !this.rect || !this.data?.total) return true;
        const r = this.rect,
          c = this.center,
          pad = 15 / this.map.camera.px;
        if (
          p.x < c.x + r.x1 - pad ||
          p.x > c.x + r.x2 + pad ||
          p.y < c.y + r.y1 - pad ||
          p.y > c.y + r.y2 + pad
        )
          return true;
        this.drag = { kind: "move", at: p, origin: { ...c } };
      } else if (this.mode) {
        this.drag = { kind: "edit", at: p, add: m.type === "tap", initial: new Map(this.path) };
      } else if (kind) {
        if (kind === "remove" && !this.armed) return false;
        this.reset();
        this.start(kind);
        this.drag = { kind: "box", at: p };
      } else {
        if (m.type === "tap") return true;
        this.reset();
        this.start("select");
        this.drag = { kind: "edit", add: true, at: p };
      }
    }
    if (!this.drag) return true;
    this.update(m.x, m.y);
    if (m.type === "move") {
      this.drag.moved = true;
      this.edge();
    }
    if (m.type === "up" || m.type === "tap") {
      const d = this.drag;
      this.drag = null;
      this.stopEdge();
      if (d.kind !== "move") this.region();
      this.paint();
    }
    return true;
  }
  paint() {
    if (!this.mode || !this.map.camera) return;
    const { width: w, height: h, dpr: k } = this.map,
      px = this.map.camera.px;
    const ink = this.ink,
      g = this.g;
    ink.hidden = false;
    if (ink.width !== Math.round(w * k) || ink.height !== Math.round(h * k)) {
      ink.width = Math.round(w * k);
      ink.height = Math.round(h * k);
    }
    g.setTransform(k, 0, 0, k, 0, 0);
    g.clearRect(0, 0, w, h);
    const plan = this.mode === "blueprint",
      sweep = !plan && !this.rect;
    const hue = plan ? "#9df17d" : "#e2e7e7";
    let extent = this.rect && { ...this.rect };
    if (!plan) {
      g.fillStyle = "#dde2e35e";
      if (this.rect) {
        const r = this.rect,
          a = this.map.pixel(r.x1, r.y1);
        g.fillRect(a.x, a.y, (r.x2 - r.x1) * px, (r.y2 - r.y1) * px);
      }
      for (const { x, y } of this.path.values()) {
        const a = this.map.pixel(x, y);
        if (this.inside(x, y)) {
          g.clearRect(a.x, a.y, px, px);
          continue;
        }
        if (!extent) extent = { x1: x, y1: y, x2: x + 1, y2: y + 1 };
        extent.x1 = Math.min(extent.x1, x);
        extent.y1 = Math.min(extent.y1, y);
        extent.x2 = Math.max(extent.x2, x + 1);
        extent.y2 = Math.max(extent.y2, y + 1);
        g.fillRect(a.x, a.y, px, px);
        if (px >= 5) {
          g.strokeStyle = "#eef1f0cb";
          g.lineWidth = 1;
          g.strokeRect(a.x + 0.5, a.y + 0.5, px - 1, px - 1);
        }
      }
    }
    if (!extent) {
      this.box.hidden = true;
      this.bar.hidden = !!this.drag;
      if (this.anchorCell) {
        const p = this.map.pixel(this.anchorCell.x + 1, this.anchorCell.y + 1);
        this.controls(p.x, p.y, p.y - px);
      } else this.controls(w * 0.5, h * 0.55, h * 0.45);
      return;
    }
    const { x1, y1, x2, y2 } = this.rect || extent;
    const center = this.center || { x: 0, y: 0 };
    const a = this.map.pixel(center.x + x1, center.y + y1),
      b = this.map.pixel(center.x + x2, center.y + y2);
    this.box.hidden = plan || sweep;
    if (!plan && !sweep) {
      const midX = (a.x + b.x) / 2,
        midY = (a.y + b.y) / 2;
      const spanX = Math.max(38, (b.x - a.x) / 2),
        spanY = Math.max(38, (b.y - a.y) / 2);
      this.box.style.setProperty("--guide", hue);
      for (let i = 0; i < 8; i++) {
        const dir = dirs[i],
          dx = dir.includes("e") ? 1 : dir.includes("w") ? -1 : 0,
          dy = dir.includes("s") ? 1 : dir.includes("n") ? -1 : 0;
        const x = midX + spanX * dx,
          y = midY + spanY * dy,
          handle = this.handles[i];
        handle.style.transform = "translate(" + (x - 20) + "px," + (y - 20) + "px)";
        g.beginPath();
        g.moveTo(midX + (dx * (b.x - a.x)) / 2, midY + (dy * (b.y - a.y)) / 2);
        g.lineTo(x, y);
        g.strokeStyle = hue;
        g.lineWidth = 1.3;
        g.stroke();
      }
    }
    if (plan && this.data?.parts) {
      this.guides?.blueprint(g, this.data, center, false);
      let index = 0;
      for (const [id, u, v, dir, extra] of this.data.parts) {
        index++;
        const blocked = this.conflict?.marks.has(index);
        const pr = this.data.types[id - 1];
        const p = this.map.pixel(u + center.x, v + center.y);
        const W = (dir % 8 === 4 ? pr[3] : pr[2]) * px,
          H = (dir % 8 === 4 ? pr[2] : pr[3]) * px;
        if (p.x + W < 0 || p.x - W > w || p.y + H < 0 || p.y - H > h) continue;
        // Only the objects in the preview cover existing buildings.
        g.fillStyle = "#274431";
        g.fillRect(p.x - W / 2, p.y - H / 2, W, H);
        if (px >= 3) {
          g.save();
          g.translate(p.x, p.y);
          g.scale(px / 32, px / 32);
          drawObject(g, pr, dir, 0, 0, {preview:true,out:extra?.out});
          g.restore();
        }
        g.fillStyle = blocked ? "#ff552482" : "#81fd7047";
        g.strokeStyle = blocked ? "#ff9e52" : hue;
        g.lineWidth = 1.4;
        g.fillRect(p.x - W / 2, p.y - H / 2, W, H);
        g.strokeRect(p.x - W / 2, p.y - H / 2, W, H);
      }
    }
    if (!sweep) {
      g.strokeStyle = "#14191c";
      g.lineWidth = 3;
      g.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
      g.setLineDash([7, 4]);
      g.strokeStyle = hue;
      g.lineWidth = 2;
      g.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
      g.setLineDash([]);
    }
    // Ports sit right on the boundary of the outermost machines. The
    // selection outline must not strike through a directional marker.
    if (plan && this.data?.parts) this.guides?.blueprint(g, this.data, center, true);
    this.bar.hidden = !!this.drag;
    if (!this.bar.hidden) {
      const end = this.map.pixel(center.x + extent.x2, center.y + extent.y2);
      const top = this.map.pixel(center.x + extent.x1, center.y + extent.y1);
      this.controls(end.x, plan || sweep ? end.y : Math.max(end.y, (a.y + b.y) / 2 + 38), top.y);
    }
    ink.dataset.bounds = [center.x + x1, center.y + y1, center.x + x2, center.y + y2].join(",");
    if (plan) this.onPreview?.();
  }
  controls(x, y, top) {
    const bar = this.bar,
      mode = this.mode;
    if (bar.hidden || !mode) return;
    const apply = $("draftApply"),
      info = $("draftInfo");
    $("draftChoices").hidden = mode === "blueprint";
    for (const b of this.choices) {
      b.setAttribute("aria-pressed", String(b.dataset.choice === mode));
      b.disabled = !!this.submitting;
    }
    $("draftSave").hidden = mode !== "copy";
    $("draftSave").disabled = this.busy || !this.data?.total;
    $("draftTurn").hidden = mode !== "blueprint";
    $("draftTurn").disabled = this.busy;
    $("pasteForce").disabled = $("pasteAdjust").disabled = this.busy;
    apply.textContent = this.conflict ? tr("重试", "Retry") : tr("确认" + labels[mode][0], labels[mode][1]);
    apply.hidden = mode === "select";
    apply.classList.toggle("danger", mode === "remove");
    apply.disabled = this.busy || !this.data?.total || mode === "select";
    info.textContent = this.busy
      ? tr("读取中", "Loading")
      : tr("详情…", "Details…") + (this.data ? " " + this.data.total : "");
    info.disabled = this.busy || !this.data;
    bar.dataset.mode = mode;
    if (this.conflict) bar.style.maxWidth = Math.max(0, this.map.width - (this.map.coverX || 0) - 12) + "px";
    else if (bar.style.maxWidth) bar.style.removeProperty("max-width");
    const bw = bar.offsetWidth,
      bh = bar.offsetHeight,
      w = this.map.width - (this.map.coverX || 0),
      h = this.map.height - (this.map.coverY || 0);
    const left = clamp(x - bw + 12, 6, Math.max(6, w - bw - 6));
    const below = y + (!this.rect ? Math.max(14, this.map.camera.px * 0.65) : mode === "blueprint" ? 14 : 26);
    const above = top - bh - 26;
    const py = below + bh + 6 <= h ? below : above >= 6 ? above : h - bh - 6;
    bar.style.transform = "translate(" + left + "px," + clamp(py, 6, Math.max(6, h - bh - 6)) + "px)";
  }
}
