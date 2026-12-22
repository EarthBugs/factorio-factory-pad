// This module does not know about native keys, players or vehicles.
// Points carry both CSS pixels (intent threshold) and game fractions (position).
export class MapGestures {
  constructor(send, feedback, clock = globalThis) {
    this.send = send;
    this.feedback = feedback;
    this.clock = clock;
    this.points = new Map();
    this.delay = 350;
    this.gesture = 0;
    this.phase = "idle";
  }
  next() {
    this.gesture = (this.gesture + 1) % 2147483647;
  }
  clearTimer() {
    this.clock.clearTimeout(this.timer);
    this.timer = null;
  }
  begin(id, p, remove, hold = true) {
    if (this.phase === "blocked" || this.points.has(id) || this.points.size >= 2) return;
    if (this.phase === "hold") return;
    this.points.set(id, p);
    if (this.points.size === 2) {
      this.clearTimer();
      this.feedback("off");
      this.phase = "pinch";
      this.next();
      this.anchor = this.middle();
      return;
    }
    this.phase = "pending";
    this.anchor = p;
    this.action = remove ? "remove" : "left";
    if (!hold) return;
    this.feedback("waiting", p, this.delay);
    this.timer = this.clock.setTimeout(() => {
      if (this.phase !== "pending") return;
      this.phase = "hold";
      if (this.action === "left") this.action = "right";
      this.feedback("hold", this.anchor);
      this.button("down", this.anchor);
    }, this.delay);
  }
  middle() {
    const [a, b] = this.points.values();
    return {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      u: ((a.u ?? a.x) + (b.u ?? b.x)) / 2,
      v: ((a.v ?? a.y) + (b.v ?? b.y)) / 2,
      span: Math.max(5, Math.hypot(a.cx - b.cx, a.cy - b.cy)),
    };
  }
  button(type, p) {
    this.send({ type, action: this.action, x: p.x, y: p.y });
  }
  view(p, scale) {
    this.send({
      type: "view",
      gesture: this.gesture,
      ax: this.anchor.u ?? this.anchor.x,
      ay: this.anchor.v ?? this.anchor.y,
      x: p.u ?? p.x,
      y: p.v ?? p.y,
      scale: Math.min(20, Math.max(0.05, scale)),
    });
  }
  move(id, p) {
    if (!this.points.has(id)) return;
    this.points.set(id, p);
    if (this.phase === "pending" && Math.hypot(p.cx - this.anchor.cx, p.cy - this.anchor.cy) >= 8) {
      this.clearTimer();
      this.phase = "pan";
      this.feedback("off");
      this.next();
    }
    if (this.phase === "pan") this.view(p, 1);
    else if (this.phase === "pinch") {
      const mid = this.middle();
      this.view(mid, mid.span / this.anchor.span);
    } else if (this.phase === "hold") {
      this.feedback("hold", p);
      this.button("move", p);
    }
  }
  end(id, p, cancelled = false) {
    if (!this.points.has(id)) return;
    if (cancelled) {
      this.abort();
      return;
    }
    this.clearTimer();
    const prev = this.points.get(id);
    if (p.cx !== prev.cx || p.cy !== prev.cy) this.move(id, p);
    if (this.phase === "pending") {
      this.feedback("tap", p);
      this.button("tap", p);
    } else {
      if (this.phase === "hold") this.button("up", p);
      this.feedback("off");
    }
    this.points.delete(id);
    if (this.continuous && this.phase === "pinch" && this.points.size === 1) {
      this.phase = "pan";
      this.anchor = this.points.values().next().value;
      this.next();
      return;
    }
    // Lifting the final finger after a pinch must never turn into a click.
    this.phase = this.points.size ? "blocked" : "idle";
  }
  zoom(scale, center = { x: 0.5, y: 0.5 }) {
    if (this.phase !== "idle") return;
    this.next();
    this.anchor = center;
    this.view(this.anchor, scale);
  }
  abort() {
    this.clearTimer();
    if (this.phase === "hold") this.send({ type: "release" });
    this.phase = "idle";
    this.points.clear();
    this.feedback("off");
  }
}
