import { art } from "./atlas.js";
import { language } from "./locale.js";
import { problem } from "./station.js";
const tr = (zh, en) => (language === "zh" ? zh : en);
const list = (x) => Object.values(x || {});
const number = (n) =>
  Number(n).toLocaleString(language === "zh" ? "zh-CN" : "en-US", { maximumFractionDigits: 2 });
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
function el(tag, cls, text) {
  const x = document.createElement(tag);
  if (cls) x.className = cls;
  if (text != null) x.textContent = text;
  return x;
}
function button(caption, id, fn, cls = "") {
  const b = el("button", cls, caption);
  b.type = "button";
  b.dataset.report = id;
  b.onclick = fn;
  return b;
}
const periods = [
  ["累计", "Total"],
  ["5 秒", "5 s"],
  ["1 分钟", "1 min"],
  ["10 分钟", "10 min"],
  ["1 小时", "1 h"],
  ["10 小时", "10 h"],
  ["50 小时", "50 h"],
  ["250 小时", "250 h"],
  ["1,000 小时", "1,000 h"],
];
const categories = {
  item: ["物品", "Items"],
  fluid: ["流体", "Fluids"],
  build: ["建筑", "Built"],
  kill: ["击杀", "Kills"],
};
const labels = {
  queue: ["队列", "Queue"],
  ready: ["可研究", "Available"],
  locked: ["待解锁", "Locked"],
  done: ["已完成", "Done"],
};
const columns = {
  item: ["生产", "消耗", "Produced", "Used"],
  fluid: ["生产", "消耗", "Produced", "Used"],
  build: ["建造", "回收", "Built", "Mined"],
  kill: ["击杀", "损失", "Kills", "Losses"],
};
const triggers = {
  "craft-item": ["制作物品", "Craft item"],
  "craft-fluid": ["制造流体", "Craft fluid"],
  "mine-entity": ["采掘", "Mine"],
  "build-entity": ["建造", "Build"],
  "capture-spawner": ["捕获虫巢", "Capture spawner"],
  "send-item-to-orbit": ["发射到轨道", "Launch to orbit"],
  "create-space-platform": ["建造太空平台", "Build a platform"],
  "research-technology": ["前置科研", "Research"],
  scripted: ["由模组触发", "Mod trigger"],
};

export class Overview {
  constructor(root, rpc, modal, notice) {
    this.root = root;
    this.rpc = rpc;
    this.modal = modal;
    this.notice = notice;
    this.seq = 0;
    this.period = 0;
  }
  close() {
    clearTimeout(this.timer);
    this.seq++;
    this.active = false;
    this.selected = null;
    this.pending = false;
  }
  open(mode) {
    this.close();
    this.active = true;
    this.research = mode === "research";
    this.filter = this.research ? "all" : "item";
    this.query = "";
    this.rows = [];
    this.queue = [];
    this.modal("overview");
    this.shell();
    void this.load();
  }
  shell() {
    const head = el("div", "heading");
    const title = this.research ? tr("科研", "Research") : tr("统计", "Statistics");
    const close = button("×", "close", () => this.modal(""), "closeStation");
    close.setAttribute("aria-label", tr("关闭", "Close"));
    head.append(
      el("h2", "", title),
      button("↻", "refresh", () => this.load(), "refreshReport"),
      close
    );
    head.children[1].setAttribute("aria-label", tr("刷新", "Refresh"));
    const tabs = el("div", "segment");
    const filters = this.research ? { all: ["全部", "All"], ...labels } : categories;
    for (const [key, caption] of Object.entries(filters)) {
      const b = button(
        tr(...caption),
        key,
        () => {
          if (this.pending) return;
          this.filter = key;
          this.query = "";
          this.selected = null;
          if (!this.research) this.rows = [];
          this.shell();
          if (this.research) this.render();
          else void this.load();
        },
        this.filter === key ? "on" : ""
      );
      b.setAttribute("aria-pressed", String(this.filter === key));
      tabs.append(b);
    }
    const search = el("div", "reportSearch");
    const input = el("input", "stationSearch");
    input.type = "search";
    input.value = this.query;
    input.placeholder = tr("搜索名称或 ID", "Search name or ID");
    input.setAttribute("aria-label", input.placeholder);
    input.oninput = () => {
      this.query = input.value;
      this.selected = null;
      this.render();
      this.content.scrollTop = 0;
    };
    search.append(input);
    if (!this.research) {
      const period = el("select");
      period.setAttribute("aria-label", tr("统计时段", "Time period"));
      periods.forEach((pair, i) =>
        period.append(new Option(tr(...pair), String(i), false, i === this.period))
      );
      period.onchange = () => {
        this.period = Number(period.value);
        this.load();
      };
      search.append(period);
    }
    this.summary = el("div", "reportSummary");
    this.content = el("div", "reportBody");
    this.root.replaceChildren(head, tabs, search, this.summary, this.content);
  }
  async load() {
    if (!this.active || this.pending) return;
    const run = ++this.seq;
    clearTimeout(this.timer);
    const rows = [];
    this.selected = null;
    this.summary.textContent = tr("读取中…", "Loading…");
    try {
      let total,
        page = 0,
        tries = 0;
      for (; page < 4096;) {
        const r = await this.rpc.ask(this.research ? "research" : "statistics", {
          mode: this.research ? "list" : this.filter,
          button: this.period,
          page,
          gesture: run,
        });
        if (!this.active || run !== this.seq) return;
        if (r.waiting && tries++ < 5) {
          await delay(60);
          if (!this.active || run !== this.seq) return;
          continue;
        }
        rows.push(...list(r.rows));
        this.queue = list(r.queue);
        this.surface = r.surface;
        total = r.total;
        if (r.last) break;
        this.summary.textContent = tr("读取中  ", "Loading  ") + rows.length + " / " + total;
        page++;
        tries = 0;
      }
      this.rows = rows;
      this.render();
      if (!this.research)
        this.timer = setTimeout(() => {
          if (this.active && !document.hidden) this.load();
        }, 8500);
      else this.progress(run);
    } catch (e) {
      if (this.active && run === this.seq) this.summary.textContent = problem(e.message);
    }
  }
  progress(run) {
    if (!this.queue.length) return;
    this.timer = setTimeout(async () => {
      if (!this.active || run !== this.seq) return;
      if (document.hidden || this.selected || this.pending) {
        this.progress(run);
        return;
      }
      try {
        const data = await this.rpc.ask("research", { mode: "detail", id: this.queue[0] });
        if (!this.active || run !== this.seq) return;
        if (data.order !== 1) return this.load();
        const row = this.rows.find((x) => x.order === 1);
        if (row) row.progress = data.progress;
        this.summaryText();
      } catch {}
      if (this.active && run === this.seq) this.progress(run);
    }, 2500);
  }
  summaryText() {
    const q = this.rows.find((x) => x.order === 1);
    this.summary.replaceChildren();
    if (this.research) {
      this.summary.append(
        el("span", "", q ? q.name + " · " + number(q.progress * 100) + "%" : tr("科研空闲", "Research idle")),
        el("b", "", tr("队列 ", "Queue ") + this.queue.length)
      );
    } else {
      const [a, b, c, d] = columns[this.filter];
      this.summary.append(
        el("span", "", this.surface + " · " + this.rows.length + tr(" 项", " entries")),
        el("b", "gain", tr(a, c)),
        el("b", "loss", tr(b, d))
      );
    }
  }
  render() {
    const pos = this.content.scrollTop;
    this.summaryText();
    const q = this.query.trim().toLowerCase();
    const rows = this.rows.filter(
      (v) =>
        (!this.research || this.filter === "all" || v.state === this.filter) &&
        (!q || (v.name + " " + v.id).toLowerCase().includes(q))
    );
    const root = document.createDocumentFragment();
    const max = rows.reduce((m, v) => Math.max(m, v.plus || 0, v.minus || 0), 1);
    for (const v of rows) {
      if (this.research) {
        const b = button("", "tech", () => this.detail(v), "techRow");
        b.dataset.tech = v.id;
        const info = el("div", "");
        info.append(el("strong", "", v.name));
        const packs = el("div", "scienceCost");
        if (v.trigger) packs.textContent = tr(...(triggers[v.trigger] || ["条件触发", "Triggered"]));
        else {
          for (const [id, n] of list(v.packs)) {
            const icon = art(id);
            icon.title = id + " × " + n;
            packs.append(icon);
          }
          packs.append(el("span", "", " × " + number(v.count)));
        }
        info.append(packs);
        b.append(info, el("span", v.state, (v.order ? "#" + v.order + " " : "") + tr(...labels[v.state])));
        root.append(b);
      } else {
        const row = el("div", "statRow");
        row.dataset.stat = v.id;
        const caption = el("span", "");
        caption.append(art(v.id), el("span", "", v.name));
        row.append(caption);
        for (const [key, cls] of [
          ["plus", "gain"],
          ["minus", "loss"],
        ]) {
          const value = el("b", cls, number(v[key]));
          const line = el("i");
          line.style.width = (100 * v[key]) / max + "%";
          value.append(line);
          row.append(value);
        }
        root.append(row);
      }
    }
    if (!rows.length)
      root.append(el("p", "fine", tr("此处还没有符合条件的记录。", "No matching entries yet.")));
    this.content.replaceChildren(root);
    this.content.scrollTop = pos;
  }
  async detail(v) {
    if (this.pending) return;
    const run = this.seq;
    this.selected = v;
    const previous = this.content.scrollTop;
    const back = button(tr("‹ 科技列表", "‹ Technologies"), "back", () => {
      this.selected = null;
      this.render();
      this.content.scrollTop = previous;
    });
    this.content.replaceChildren(back, el("h3", "", v.name));
    this.content.scrollTop = 0;
    try {
      let data = await this.rpc.ask("research", { mode: "detail", id: v.id });
      if (!this.active || this.seq !== run || this.selected !== v) return;
      if (data.state !== v.state || data.order !== v.order) return this.load();
      if (data.prerequisites?.length || data.recipes?.length) {
        await delay(100);
        if (!this.active || this.seq !== run || this.selected !== v) return;
        data = await this.rpc.ask("research", { mode: "detail", id: v.id });
        if (!this.active || this.seq !== run || this.selected !== v) return;
      }
      const area = this.content;
      const explain = (t) => area.append(el("p", "fine", t));
      const action = (caption, mode) => {
        const b = button(
          caption,
          mode,
          async () => {
            if (mode === "drop" && !b.dataset.confirm) {
              b.dataset.confirm = "1";
              b.textContent = tr("确认移出队列", "Confirm removal");
              return;
            }
            if (this.pending || this.selected !== v) return;
            b.disabled = true;
            this.pending = true;
            try {
              await this.rpc.ask("research", { mode, id: v.id, button: this.queue.length });
            } catch (e) {
              if (this.active) this.notice(problem(e.message));
            } finally {
              if (this.active && this.seq === run) {
                this.pending = false;
                void this.load();
              }
            }
          },
          mode === "drop" ? "warn wide" : "good wide"
        );
        area.append(b);
      };
      if (data.state === "ready") action(tr("加入科研队列", "Queue research"), "add");
      else if (data.state === "queue" && data.order === this.queue.length)
        action(tr("从队尾移除", "Remove last"), "drop");
      else if (data.state === "queue")
        explain(tr("此科技后面还有排队的研究，请先从队尾移除。", "Remove later technologies first."));
      else if (data.trigger) explain(tr(...(triggers[data.trigger] || ["条件触发", "Triggered"])));
      else explain(tr(...labels[data.state]));
      if (data.count)
        explain(number(data.count) + " × " + data.seconds + " s · " + number(data.progress * 100) + "%");
      const parts = el("div", "scienceCost");
      for (const [id, n] of list(data.packs)) parts.append(art(id), el("span", "", "×" + n));
      area.append(parts);
      for (const [group, k] of [
        [tr("前置科技", "Prerequisites"), "prerequisites"],
        [tr("解锁配方", "Unlocks"), "recipes"],
      ]) {
        if (!list(data[k]).length) continue;
        area.append(el("h3", "", group));
        for (const r of list(data[k])) {
          const row = el("div", "detailTech");
          if (k === "recipes") row.append(art(r.id));
          else row.append(el("span", r.done ? "gain" : "loss", r.done ? "✓" : "·"));
          row.append(el("span", "", r.name));
          area.append(row);
        }
      }
    } catch (e) {
      if (this.active && this.seq === run) this.notice(problem(e.message));
    }
  }
}
