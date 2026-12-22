import { art } from "./atlas.js";
import { language, t } from "./locale.js";
import { problem } from "./station.js";

const $ = (id) => document.getElementById(id);
const tr = (zh, en) => (language === "zh" ? zh : en);
const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
const smallMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export function nearest(value, sizes) {
  let best = 0;
  for (let i = 1; i < sizes.length; i++)
    if (Math.abs(value - sizes[i]) < Math.abs(value - sizes[best])) best = i;
  return best;
}

// All touch drawers follow orientation. Only the tool deck retains a grip
// when fully collapsed. Dimensions and gesture deltas are CSS pixels.
class Sheet {
  constructor(node, grip, bottom) {
    this.node = node;
    this.grip = grip;
    this.bottom = bottom;
    this.level = 1;
    this.value = 0;
    this.enabled = false;
    this.block = false;
    grip.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        this.toggle();
      }
    });
    node.addEventListener("pointerdown", (e) => this.begin(e));
    node.addEventListener("pointermove", (e) => this.move(e));
    node.addEventListener("pointerup", (e) => this.end(e));
    node.addEventListener("pointercancel", (e) => this.end(e, true));
    // Touch starts with implicit capture on the button or grip under the
    // finger. Transferring it to the drawer also fires a bubbling lost event.
    node.addEventListener("lostpointercapture", (e) => {
      if (e.target === node) this.end(e, true);
    });
    node.addEventListener(
      "click",
      (e) => {
        if (this.block) {
          e.stopImmediatePropagation();
          e.preventDefault();
        }
      },
      true
    );
    window.addEventListener("resize", () => this.resize());
    window.visualViewport?.addEventListener("resize", () => this.resize());
  }
  resize() {
    if (!this.enabled || this.node.hidden) return;
    this.drag = null;
    cancelAnimationFrame(this.inertia);
    this.horizontal = innerWidth > innerHeight;
    this.node.classList.toggle("side", this.horizontal);
    const w = innerWidth,
      h = innerHeight;
    if (this.bottom && this.horizontal) {
      const safe = parseFloat(getComputedStyle(this.node).paddingRight) || 0;
      const min = this.grip.offsetWidth + safe;
      const rest = min + $("tools").offsetWidth;
      this.sizes = [min, rest, Math.max(rest, Math.min(w - 120, rest + clamp(w * 0.38, 277, 352)))];
    } else if (this.bottom) {
      const grip = this.grip.offsetHeight;
      const rows = $("tools").offsetHeight;
      const safe = parseFloat(getComputedStyle(this.node).paddingBottom) || 0;
      const min = grip + safe;
      const more = $("moreTools");
      const content =
        more.lastElementChild.getBoundingClientRect().bottom -
        more.getBoundingClientRect().top +
        more.scrollTop;
      this.sizes = [min, min + rows, Math.max(min + rows, Math.min(h - 72, min + rows + Math.ceil(content)))];
    } else {
      const vv = window.visualViewport;
      const stage = $("stage").getBoundingClientRect();
      const right = Math.min(stage.right, vv ? vv.offsetLeft + vv.width : w);
      const left = Math.max(stage.left, vv?.offsetLeft || 0);
      const length = this.horizontal ? w : Math.min(h, vv?.height || h);
      const styles = this.name === "blueprints" && getComputedStyle($("blueprints"));
      const rest =
        this.name === "blueprints"
          ? this.horizontal
            ? this.grip.offsetWidth + 126 + parseFloat(styles.paddingLeft) + parseFloat(styles.paddingRight)
            : $("blueprints").querySelector(".heading").offsetHeight +
              10 +
              $("clipboard").offsetHeight +
              parseFloat(styles.paddingTop) +
              parseFloat(styles.paddingBottom) +
              2
          : this.horizontal
            ? Math.min(550, Math.max(356, length * 0.65))
            : Math.max(this.name === "net" ? 465 : 330, length * 0.64);
      // The map starts after the landscape toolbar and any display cutout.
      // Use the same bounds for dragging and snapping as for the final size.
      const max = Math.max(0, this.horizontal ? right - left : length - 12);
      this.sizes = [0, Math.min(rest, this.name === "net" ? max : length * 0.86, max), max];
      this.node.style.setProperty(
        "--view-right",
        Math.max(0, this.node.parentElement.getBoundingClientRect().right - right) + "px"
      );
      this.node.style.setProperty(
        "--keyboard",
        Math.max(0, h - (vv?.height || h) - (vv?.offsetTop || 0)) + "px"
      );
    }
    this.set(this.sizes[this.level], false);
    this.reserve();
    this.node.classList.remove("pulling");
  }
  reserve() {
    if (!this.bottom) return;
    const n = this.sizes[this.level];
    const stage = $("stage");
    stage.style.setProperty("--tool-x", (this.horizontal ? n : 0) + "px");
    stage.style.setProperty("--tool-y", (this.horizontal ? 0 : n) + "px");
    stage.dataset.coverX = this.horizontal ? n : 0;
    stage.dataset.coverY = this.horizontal ? 0 : n;
    stage.dispatchEvent(new Event("toolsize"));
  }
  set(n, transition = true) {
    const prev = this.value;
    this.value = n;
    if (!this.sizes) return;
    // Keep dimensions stable while the finger moves. Only translate the
    // composited layer. No map resizes or grid reflow per input event.
    const full = this.sizes[2];
    const node = this.node;
    const move = (delta) =>
      this.horizontal ? "translate3d(" + delta + "px,0,0)" : "translate3d(0," + delta + "px,0)";
    if (!this.bottom && (transition || !this.drag?.sliding)) {
      this.slide?.cancel();
      const base = Math.max(n, prev);
      node.style.setProperty("--extent", (transition ? base : n) + "px");
      node.style.transform = move(0);
      if (transition && prev !== n && !smallMotion() && node.animate) {
        this.slide = node.animate([{ transform: move(base - prev) }, { transform: move(base - n) }], {
          duration: 165,
          easing: "ease-out",
        });
        this.slide.onfinish = () => {
          if (this.value === n) node.style.setProperty("--extent", n + "px");
        };
      } else node.style.setProperty("--extent", n + "px");
      return;
    }
    if (!this.bottom) this.slide?.cancel();
    node.classList.toggle("dragging", !transition);
    // A side drawer pulled towards the edge must keep the same column
    // widths until release. Otherwise its horizontal scroll range changes.
    const extent = this.drag?.sideContent && n <= this.drag.origin ? this.drag.origin : full;
    node.style.setProperty("--extent", extent + "px");
    node.style.transform = move(extent - n);
  }
  settle(level) {
    this.level = level;
    this.node.dataset.level = level;
    this.grip.setAttribute("aria-expanded", String(level === 2));
    this.set(this.sizes[level]);
    this.reserve();
    this.changed?.(level);
  }
  toggle() {
    this.settle(this.level === 2 ? 1 : 2);
  }
  begin(e) {
    if (!this.enabled || this.drag || e.button !== 0) return;
    this.block = false;
    const grip =
      this.grip.contains(e.target) ||
      (!!e.target.closest(".heading") && !e.target.closest("button,input,select"));
    if (!grip && e.target.closest("input,select,textarea,output")) return;
    const panel = e.target.closest(
      ".deviceBody,.pickGrid,#moreTools,.itemGroups,#items,.netTable,.netSummary,.reportBody,.worldRows,#breakdown,#planList,.sheet"
    );
    if (!grip && !panel && !e.target.closest("#tools")) return;
    cancelAnimationFrame(this.inertia);
    const main = this.horizontal ? e.clientX : e.clientY;
    const perp = this.horizontal ? e.clientY : e.clientX;
    this.drag = {
      id: e.pointerId,
      grip,
      panel,
      sideContent: !grip && this.horizontal && !this.bottom,
      strip: panel?.classList.contains("itemGroups"),
      origin: this.value,
      main,
      perp,
      last: main,
      lastPerp: perp,
      moved: false,
      time: performance.now(),
      v: 0,
      child: (document.documentElement.classList.contains("withMouse") ? null : e.target.closest(".machinePane")) || panel,
    };
  }
  move(e) {
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return;
    const main = this.horizontal ? e.clientX : e.clientY;
    const perp = this.horizontal ? e.clientY : e.clientX;
    if (!d.moved) {
      const along = Math.abs(main - d.main),
        across = Math.abs(perp - d.perp);
      if (Math.max(along, across) < 6) return;
      d.moved = true;
      this.node.classList.add("pulling");
      d.other = !d.grip && this.horizontal && across > along && !!d.child;
      // A category bar is perpendicular to a portrait drawer. In landscape
      // it scrolls on the same axis and can hand a pull off at its left edge.
      d.swipe = d.strip && !this.horizontal && across > along;
      if (d.strip && !this.horizontal && !d.swipe) d.panel = null;
      this.block = true;
      this.node.setPointerCapture(e.pointerId);
    }
    e.preventDefault();
    const delta = d.other || (d.swipe && !this.horizontal) ? d.lastPerp - perp : d.last - main;
    const now = performance.now();
    d.v = d.v * 0.45 + (delta / Math.max(8, now - d.time)) * 0.55;
    d.time = now;
    d.last = main;
    d.lastPerp = perp;
    if (d.swipe) {
      d.panel.scrollLeft += delta;
      return;
    }
    if (d.other) {
      d.child.scrollTop += delta;
      return;
    }
    let remaining = delta;
    const prop = this.horizontal ? "scrollLeft" : "scrollTop";
    if (!d.grip && d.panel) {
      // Move the content first. Pulling past its start collapses the drawer.
      // Reversing mid-pull first restores its previous size.
      if (remaining > 0 && this.value < d.origin) {
        const restore = Math.min(d.origin - this.value, remaining);
        this.set(this.value + restore, false);
        remaining -= restore;
      }
      // Touch coordinates are fractional, scrollTop/Left can be integers.
      // Retain each rounding remainder so reversing a drag returns exactly.
      const old = d.panel[prop] + (d.fraction || 0);
      const range = this.horizontal
        ? d.panel.scrollWidth - d.panel.clientWidth
        : d.panel.scrollHeight - d.panel.clientHeight;
      const to = clamp(old + remaining, 0, Math.max(0, range));
      d.panel[prop] = to;
      d.fraction = to - d.panel[prop];
      remaining -= to - old;
      if (remaining > 0 && !this.bottom && range > 0) remaining = 0;
    }
    if (Math.abs(remaining) > 0.01) {
      d.sliding = true;
      this.set(clamp(this.value + remaining, this.sizes[0], this.sizes[2]), false);
    }
  }
  end(e, cancel = false) {
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return;
    this.drag = null;
    this.node.classList.remove("pulling");
    if (!d.moved) {
      if (d.grip && !cancel) this.toggle();
      return;
    }
    if (cancel) {
      this.settle(this.level);
      return;
    }
    if (!d.sliding) {
      const elem = d.other ? d.child : d.panel;
      if (elem && !smallMotion() && performance.now() - d.time < 80) {
        const prop = d.swipe || (!d.other && this.horizontal) ? "scrollLeft" : "scrollTop";
        let v = clamp(d.v, -3, 3);
        const run = () => {
          v *= 0.91;
          const old = elem[prop];
          elem[prop] += v * 15;
          if (Math.abs(v) > 0.04 && elem[prop] !== old) this.inertia = requestAnimationFrame(run);
        };
        this.inertia = requestAnimationFrame(run);
      }
      return;
    }
    const v = performance.now() - d.time < 95 ? clamp(d.v, -1.9, 1.9) : 0;
    const projected = this.value + v * 72;
    let level = nearest(projected, this.sizes);
    if (!this.bottom && level === 0 && this.value > this.sizes[1] * 0.78) level = 1;
    // Only the travel left over after scrolling back to column one counts.
    // A thumb starting near the right edge cannot travel half the screen.
    if (d.sideContent && !d.other && this.level > 0) {
      const pull = d.origin - this.value;
      const distance = clamp((innerWidth - d.main) * 0.55, 48, Math.min(96, this.sizes[1] * 0.2));
      if (pull >= distance || (pull >= 44 && v < -0.65)) level = Math.min(level, this.level - 1);
    }
    this.settle(level);
  }
}

export class PanelDrawer extends Sheet {
  constructor(close) {
    super($("machineDrawer"), $("machineGrip"), false);
    this.finish = close;
    this.changed = (level) => {
      if (level === 0) this.finish();
    };
  }
  show(name) {
    const wasOpen = this.enabled;
    this.name = name;
    this.node.dataset.panel = name;
    this.block = false;
    this.enabled = true;
    this.level = wasOpen && name !== "blueprints" ? Math.max(this.level, 1) : 1;
    this.node.hidden = false;
    this.resize();
    if (!wasOpen) this.set(0, false);
    void this.node.offsetHeight;
    this.settle(this.level);
  }
  hide(immediate = false) {
    this.enabled = false;
    this.drag = null;
    cancelAnimationFrame(this.inertia);
    this.set(0);
    if (immediate || smallMotion()) this.node.hidden = true;
  }
}

export class Deck extends Sheet {
  constructor(api, openPicker, notice, clearPreview) {
    super($("deck"), $("deckGrip"), true);
    this.api = api;
    this.openPicker = openPicker;
    this.notice = notice;
    this.clearPreview = clearPreview;
    this.enabled = false;
    this.editing = false;
    this.current = null;
    this.writing = false;
    this.generation = 0;
    this.changed = (level) => {
      $("moreTools").inert = level !== 2;
      $("tools").inert = level === 0;
      if (level === 2) void this.read();
    };
    $("pagePrev").onclick = () => this.page(-1);
    $("pageNext").onclick = () => this.page(1);
    $("quickEdit").onclick = () => {
      this.editing = !this.editing;
      this.render();
    };
    this.timer = setInterval(() => {
      if (
        this.enabled &&
        this.level === 2 &&
        !this.drag &&
        !this.writing &&
        !this.picking &&
        !document.hidden &&
        $("shade").hidden
      )
        void this.read();
    }, 1050);
  }
  sync(visible, pocket) {
    const enable = !!(visible && pocket);
    this.node.hidden = !visible;
    this.node.classList.toggle("plain", !pocket);
    if (enable === this.enabled) return;
    this.enabled = enable;
    this.generation++;
    if (!enable) {
      this.queued = null;
      this.picking = null;
      this.editing = false;
      this.drag = null;
      this.current = null;
      this.value = 0;
      this.node.classList.remove("side");
      this.node.style.removeProperty("--extent");
      this.node.style.removeProperty("transform");
      const stage = $("stage");
      stage.style.removeProperty("--tool-x");
      stage.style.removeProperty("--tool-y");
      stage.dataset.coverX = stage.dataset.coverY = 0;
      this.level = 1;
      $("tools").inert = false;
      return;
    }
    this.render();
    this.resize();
    this.settle(this.level);
  }
  async read(fields = { mode: "read" }) {
    if (!this.enabled) return;
    if (this.writing) {
      // A tap can arrive while a background update is still in flight. Keep
      // its original page and token so a newer game edit wins any race.
      if (fields.mode !== "read" && !this.queued) this.queued = fields;
      return;
    }
    this.writing = true;
    const generation = this.generation;
    try {
      const latest = await this.api.ask("quick", fields);
      if (!this.enabled || generation !== this.generation) return;
      if (JSON.stringify(this.current) !== JSON.stringify(latest)) {
        this.current = latest;
        this.render();
      }
      if (fields.mode === "use") {
        this.clearPreview();
        this.settle(1);
      }
    } catch (e) {
      if (this.enabled && generation === this.generation) {
        this.notice(problem(e.message));
        if (e.message === "changed" && !this.queued) this.queued = { mode: "read" };
      }
    } finally {
      this.writing = false;
      const next = this.queued;
      this.queued = null;
      if (next) void this.read(next);
    }
  }
  page(step) {
    if (!this.current) return;
    void this.read({
      mode: "page",
      page: ((this.current.page + step + 9) % 10) + 1,
      gui: this.current.token,
    });
  }
  pick(i, edit) {
    const current = this.current;
    if (!current) return;
    const slot = current.slots?.[i];
    if (slot?.locked && (!slot.plan || edit || this.editing)) {
      this.notice((slot.name ? slot.name + " · " : "") + problem("special"));
      return;
    }
    const fields = { page: current.page, button: i, gui: current.token };
    if (!slot || edit || this.editing) {
      this.picking = fields;
      this.openPicker(!!slot);
    } else void this.read({ ...fields, mode: "use" });
  }
  assign(id) {
    const current = this.picking;
    this.picking = null;
    if (current) void this.read({ ...current, mode: id ? "set" : "empty", id });
  }
  render() {
    const section = $("quickSlots");
    section.replaceChildren();
    $("quickPage").textContent = (this.current?.page || 1) + " / 10";
    $("quickEdit").textContent = t(this.editing ? "完成" : "编辑");
    $("quickEdit").classList.toggle("accent", this.editing);
    $("quickHelp").textContent = this.editing
      ? tr("点格子更换物品。修改同步到游戏。", "Tap a slot to edit it in Factorio.")
      : tr("轻点取用 · 长按更换 · 与游戏同步", "Tap to use · Hold to edit · Synced with game");
    const width = this.current?.width || 10;
    for (let i = 1; i <= width; i++) {
      const it = this.current?.slots?.[i];
      const b = document.createElement("button");
      b.className = "quickSlot";
      b.dataset.quick = i;
      b.type = "button";
      b.disabled = !this.current;
      const caption = it?.name || tr("空格", "Empty");
      b.title = caption;
      b.setAttribute("aria-label", i + " " + caption);
      if (it) {
        b.dataset.filter = it.id;
        b.append(art(it.id));
        if (it.locked) {
          const link = document.createElement("span");
          link.textContent = it.plan ? caption : tr("绑定", "Linked");
          link.className = "linkedSlot";
          b.append(link);
        }
      } else b.textContent = "+";
      const num = document.createElement("small");
      num.textContent = i === 10 ? 0 : i;
      b.append(num);
      if (it?.quality && it.quality !== "normal") {
        const q = document.createElement("em");
        q.textContent = "◆";
        q.title = it.quality;
        b.append(q);
      }
      let timer, held;
      b.onpointerdown = (e) => {
        if (e.button !== 0) return;
        held = false;
        timer = setTimeout(() => {
          held = true;
          b.classList.add("holding");
        }, 480);
      };
      const cancel = () => {
        clearTimeout(timer);
        b.classList.remove("holding");
      };
      b.onpointercancel = b.onpointerleave = b.onpointerup = cancel;
      b.onpointermove = (e) => {
        if (this.drag?.moved || Math.abs(e.movementX) > 4 || Math.abs(e.movementY) > 4) cancel();
      };
      b.oncontextmenu = (e) => e.preventDefault();
      // Open on the synthesized click. Opening under a held finger lets the
      // browser deliver that click to an arbitrary item in the new picker.
      b.onclick = () => {
        this.pick(i, held);
        held = false;
      };
      section.append(b);
    }
    if (this.enabled)
      requestAnimationFrame(() => {
        if (this.enabled && !this.drag) this.resize();
      });
  }
}
