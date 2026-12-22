import { art } from "./atlas.js";
import { language } from "./locale.js";
import { problem } from "./station.js";
const tr = (zh, en) => (language === "zh" ? zh : en);
const labels = {
  collector_path_blocked: ["捕获器路径受阻", "Collector path blocked"],
  custom: ["自定义警报", "Custom alert"],
  entity_destroyed: ["建筑被摧毁", "Entity destroyed"],
  entity_under_attack: ["受到攻击", "Under attack"],
  expansion_base_built: ["发现新虫巢", "Enemy expansion"],
  fluid_mixing: ["流体混合", "Fluid mixing"],
  no_material_for_construction: ["缺少建造材料", "Missing construction materials"],
  no_platform_storage: ["平台储存空间不足", "No platform storage"],
  no_roboport_storage: ["机器人指令平台空间不足", "No roboport storage"],
  no_storage: ["物流储存空间不足", "No storage"],
  not_enough_construction_robots: ["建设机器人不足", "Not enough construction robots"],
  not_enough_repair_packs: ["修理包不足", "Not enough repair packs"],
  pipeline_overextended: ["管道过长", "Pipeline overextended"],
  platform_tile_building_blocked: ["平台地板建造受阻", "Platform tile blocked"],
  train_no_path: ["列车无可用路径", "Train has no path"],
  train_out_of_fuel: ["列车燃料耗尽", "Train out of fuel"],
  turret_fire: ["炮塔正在开火", "Turret firing"],
  turret_out_of_ammo: ["炮塔弹药耗尽", "Turret out of ammo"],
  unclaimed_cargo: ["有未领取的货物", "Unclaimed cargo"],
};
const caption = (k) => (labels[k] ? tr(...labels[k]) : k.replaceAll("_", " "));
const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
};
const button = (name, fn, cls) => {
  const b = el("button", cls, name);
  b.onclick = fn;
  return b;
};
const clean = (text) =>
  String(text || "")
    .replace(/\[\/?(?:color|font)(?:=[^\]]*)?\]/g, "")
    .replace(/\[(?:item|entity|fluid|virtual-signal|img|gps)=([^\]]+)\]/g, "$1");

export class World {
  constructor(root, api, modal, notice, map, busy) {
    Object.assign(this, { root, api, modal, notice, map, busy });
    this.cameras = new Map();
    this.seq = 0;
    this.next = 0;
    this.page = 0;
    this.generation = 0;
    this.badge = document.getElementById("alertCount");
  }
  count(n) {
    this.badge.hidden = !n;
    this.badge.textContent = n > 99 ? "99+" : String(n || 0);
    this.badge.parentElement.classList.toggle("alarming", n > 0);
    this.badge.parentElement.setAttribute("aria-label", tr("警报", "Alerts") + " · " + n);
  }
  close() {
    this.seq++;
    this.view = null;
    clearTimeout(this.timer);
  }
  reset() {
    this.close();
    this.pending = null;
    this.generation++;
    this.next = 0;
    this.cameras.clear();
    this.count(0);
  }
  remember(key) {
    const c = this.map.camera;
    if (c && key) this.cameras.set(key, { x: c.x, y: c.y, px: c.px });
  }
  sync(ready, changed) {
    if (!ready || !this.map.active) return;
    const surface = this.map.scene.surface;
    if (this.pending && performance.now() > this.pending.until) this.pending = null;
    const target = this.pending?.key === surface ? this.pending : null;
    if (changed || target) {
      const pos = target?.focus || this.cameras.get(surface) || target;
      if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.y)) {
        if (pos.px) this.map.camera.px = Math.max(this.map.minPx, Math.min(98, pos.px));
        this.map.center(pos);
        this.map.refresh(true, 5);
      }
      if (target) this.pending = null;
    }
    if (this.view !== "alerts" && !this.polling && performance.now() >= this.next) {
      const gen = this.generation;
      this.next = performance.now() + 2700;
      this.polling = true;
      this.api
        .ask("alerts", { mode: "count" })
        .then((r) => {
          if (gen === this.generation && this.view !== "alerts") this.count(r.total);
        })
        .catch(() => {})
        .finally(() => (this.polling = false));
    }
  }
  open(view) {
    this.close();
    this.modal("world");
    this.view = view;
    this.filter = "";
    this.page = 0;
    const header = el("div", "heading");
    const refresh = button("↻", () => this.load(), "refreshReport");
    const close = button("×", () => this.modal(""), "closeStation");
    close.setAttribute("aria-label", tr("关闭", "Close"));
    refresh.setAttribute("aria-label", tr("刷新", "Refresh"));
    header.append(
      el("h2", "", view === "alerts" ? tr("警报", "Alerts") : tr("星球和太空平台", "Planets and platforms")),
      refresh,
      close
    );
    this.controls = el("div", "worldControls");
    this.body = el("div", "worldRows", tr("读取中…", "Loading…"));
    this.root.dataset.view = view;
    this.root.replaceChildren(header, this.controls, this.body);
    void this.load();
  }
  async load(retrying = false) {
    if (!this.view) return;
    clearTimeout(this.timer);
    const seq = ++this.seq;
    try {
      const r = await this.api.ask(this.view, { mode: "list", code: this.filter, page: this.page });
      if (seq !== this.seq || !this.view) return;
      const alerts = this.view === "alerts";
      if (alerts) this.count(r.total);
      if (r.waiting && !retrying) {
        this.timer = setTimeout(() => this.load(true), 110);
        return;
      }
      if (this.page > 0 && !Object.values(r.rows || {}).length) {
        this.page = 0;
        return this.load();
      }
      const prevScroll = this.body.scrollTop;
      if (!this.controls.contains(document.activeElement) || !document.activeElement.matches("select")) {
        this.controls.replaceChildren();
        if (alerts) {
          const select = el("select", "worldFilter");
          select.setAttribute("aria-label", tr("警报类型", "Alert type"));
          select.append(new Option(tr("全部", "All") + " · " + r.total, ""));
          for (const [type, n] of Object.entries(r.counts || {}))
            select.append(new Option(caption(type) + " · " + n, type));
          if (this.filter && !r.counts?.[this.filter]) {
            this.filter = "";
            this.page = 0;
            return this.load();
          }
          select.value = this.filter;
          select.onchange = () => {
            this.filter = select.value;
            this.page = 0;
            this.body.scrollTop = 0;
            void this.load();
          };
          this.controls.append(select);
        }
        if (this.page || !r.last) {
          for (const i of [-1, 0, 1]) {
            if (!i) {
              this.controls.append(el("b", "", this.page + 1));
              continue;
            }
            const b = button(i < 0 ? "‹" : "›", () => {
              this.page += i;
              this.body.scrollTop = 0;
              void this.load();
            });
            b.disabled = i < 0 ? !this.page : !!r.last;
            this.controls.append(b);
          }
        }
      }
      const body = document.createDocumentFragment();
      const rows = Object.values(r.rows || {});
      if (alerts) {
        if (!rows.length) body.append(el("div", "worldNote", tr("目前没有警报", "No active alerts")));
        for (const a of rows) {
          const b = button(null, () => this.go({ id: a.surface, key: a.key }, a), "worldItem");
          b.dataset.kind = a.kind;
          const icon = a.icon || a.id;
          b.append(icon ? art(icon, a.iconType) : el("b", "worldSymbol", "!"));
          const text = el("div");
          text.append(
            el("strong", "", caption(a.kind)),
            el("span", "", [clean(a.message), a.name, a.title].filter(Boolean).join(" · "))
          );
          b.append(text);
          if (Number.isFinite(a.x)) b.append(el("small", "", Math.floor(a.x) + ", " + Math.floor(a.y)));
          else b.disabled = true;
          body.append(b);
        }
      } else {
        for (const platform of [false, true]) {
          const group = rows.filter((r) => !!r.platform === platform);
          if (!group.length) continue;
          body.append(
            el(
              "h3",
              "",
              platform ? tr("太空平台", "Space platforms") : tr("星球和地表", "Planets and surfaces")
            )
          );
          for (const r of group) {
            const b = button(null, () => this.go(r), "worldItem" + (r.active ? " current" : ""));
            b.dataset.key = r.key;
            const emblem = platform
              ? art("space-platform-hub")
              : r.planet
                ? art(r.planet, "space-location")
                : el("b", "worldSymbol planet", "");
            const text = el("div");
            const note = platform
              ? r.orbit
                ? tr("位于 ", "At ") + clean(r.orbit)
                : tr("航行中", "In transit")
              : "";
            text.append(el("strong", "", clean(r.name)));
            if (note || r.home)
              text.append(
                el(
                  "span",
                  "",
                  [r.home ? tr("角色所在位置", "Player here") : "", note].filter(Boolean).join(" · ")
                )
              );
            b.append(emblem, text, el("small", "", r.active ? tr("当前地图", "Current map") : "›"));
            body.append(b);
          }
        }
      }
      this.body.replaceChildren(body);
      this.body.scrollTop = prevScroll;
      if (r.waiting || alerts) this.timer = setTimeout(() => this.load(!!r.waiting), r.waiting ? 400 : 2800);
    } catch (err) {
      if (seq === this.seq) this.body.textContent = problem(err.message);
    }
  }
  async go(row, alert) {
    if (this.changing || !this.map.active) return;
    if (this.busy()) {
      this.notice(tr("请先放下手中的工具并结束选区", "Put down the tool and finish the selection first"));
      return;
    }
    const focus = alert ? { x: alert.x, y: alert.y, px: Math.max(this.map.camera.px, 23) } : null;
    if (row.key === this.map.scene.surface) {
      if (focus) {
        this.map.camera.px = focus.px;
        this.map.center(focus);
      }
      this.modal("");
      return;
    }
    this.changing = true;
    this.remember(this.map.scene.surface);
    this.pending = { key: row.key, x: row.x, y: row.y, focus, until: performance.now() + 5500 };
    clearTimeout(this.timer);
    try {
      const r = await this.api.ask("surfaces", { mode: "switch", id: row.key, button: row.id });
      if (this.pending?.key === row.key) Object.assign(this.pending, { x: r.x, y: r.y });
      if (this.view) this.modal("");
    } catch (err) {
      this.pending = null;
      this.notice(problem(err.message));
    } finally {
      this.changing = false;
    }
  }
}
