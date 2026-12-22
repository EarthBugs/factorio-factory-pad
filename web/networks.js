import { art } from "./atlas.js";
import { language } from "./locale.js";
import { problem } from "./station.js";
const tr = (zh, en) => (language === "zh" ? zh : en);
const fmt = (n) => Number(n || 0).toLocaleString(language === "zh" ? "zh-CN" : "en-US");
function el(tag, cls, text) {
  const x = document.createElement(tag);
  if (cls) x.className = cls;
  if (text !== undefined) x.textContent = text;
  return x;
}
function button(txt, click, key, cls) {
  const b = el("button", cls, txt);
  b.type = "button";
  b.onclick = click;
  if (key) b.dataset.net = key;
  return b;
}
const labels = { logistics: ["物流库存", "Stock"], supply: ["供应", "Supply"], signal: ["信号", "Signals"] };
export class Networks {
  constructor(root, api, modal, action) {
    this.root = root;
    this.api = api;
    this.modal = modal;
    this.action = action;
    this.version = 0;
    this.seq = 0;
    this.active = false;
    this.target = null;
  }
  close(keep = false) {
    this.active = false;
    this.version++;
    clearTimeout(this.timer);
    if (!keep) this.root.replaceChildren();
  }
  open(pos, tab = "logistics") {
    this.modal("net");
    this.active = true;
    this.pos = pos;
    this.tab = tab;
    this.snapshot = null;
    this.query = "";
    this.color = "all";
    this.render();
    void this.fetch();
  }
  pick() {
    this.target = this.tab;
    this.modal("");
    const hint = document.getElementById("targeting");
    hint.hidden = false;
    hint.querySelector("span").textContent =
      this.tab === "signal"
        ? tr("点选已接线的设备", "Tap a wired entity")
        : tr("点选物流网络覆盖的位置", "Tap a logistics area");
  }
  cancel() {
    this.target = null;
    document.getElementById("targeting").hidden = true;
  }
  tap(pos) {
    const tab = this.target;
    this.cancel();
    this.open(pos, tab);
  }
  mode() {
    return this.tab === "signal" ? "signal" : "logistics";
  }
  async fetch() {
    clearTimeout(this.timer);
    const rev = ++this.version;
    const args = { ...this.pos, mode: this.mode(), gesture: ++this.seq };
    let index = 0,
      tries = 0,
      result = null;
    try {
      do {
        const page = await this.api.ask("network", { ...args, page: index });
        if (!this.active || rev !== this.version) return;
        if (page.waiting && tries++ < 3) {
          await new Promise((r) => setTimeout(r, 75));
          if (!this.active || rev !== this.version) return;
          continue;
        }
        if (!result) result = { ...page, rows: [] };
        result.rows.push(...Object.values(page.rows || {}));
        if (page.last) break;
        tries = 0;
        index++;
      } while (index <= 4096);
      if (!this.active || rev !== this.version) return;
      this.snapshot = result;
      this.list();
    } catch (e) {
      if (this.active && rev === this.version) {
        this.snapshot = null;
        this.summary.textContent = problem(e.message);
        this.table.replaceChildren();
      }
    } finally {
      if (this.active && this.version === rev) this.timer = setTimeout(() => this.fetch(), 3200);
    }
  }
  render() {
    const head = el("div", "heading");
    const close = button("×", () => this.modal(""), "close", "closeStation");
    close.setAttribute("aria-label", tr("关闭", "Close"));
    head.append(el("h2", "", tr("网络和接线", "Networks")), close);
    const loc = el("div", "netLocation");
    loc.append(
      button(tr("地图选点", "Pick location"), () => this.pick(), "pick", "accent"),
      el("span", "coords", Math.floor(this.pos.x) + " , " + Math.floor(this.pos.y))
    );
    for (const col of ["red", "green"])
      loc.append(
        button(
          col === "red" ? tr("红线", "Red wire") : tr("绿线", "Green wire"),
          () => {
            this.modal("");
            this.action(col + "Wire");
          },
          col + "Wire",
          col + "Link"
        )
      );
    const tabs = el("div", "segment");
    for (const key of ["signal", "logistics", "supply"]) {
      tabs.append(
        button(
          tr(...labels[key]),
          () => {
            const old = this.mode();
            this.tab = key;
            this.color = "all";
            this.query = "";
            if (old !== this.mode()) this.snapshot = null;
            this.render();
            if (!this.snapshot) void this.fetch();
          },
          key,
          this.tab === key ? "on" : ""
        )
      );
    }
    this.summary = el("div", "netSummary", tr("正在读取网络…", "Reading network…"));
    const filters = el("div", "netFilters");
    const q = el("input", "stationSearch");
    q.type = "search";
    q.placeholder = tr("搜索名称或 ID", "Search by name or ID");
    q.setAttribute("aria-label", q.placeholder);
    q.value = this.query;
    q.oninput = () => {
      this.query = q.value;
      this.table.scrollTop = 0;
      this.list();
    };
    filters.append(q);
    if (this.tab === "signal") {
      for (const [key, text] of [
        ["all", tr("全部", "All")],
        ["red", tr("红", "Red")],
        ["green", tr("绿", "Green")],
      ]) {
        filters.append(
          button(
            text,
            () => {
              this.color = key;
              this.render();
            },
            key,
            this.color === key ? "accent" : ""
          )
        );
      }
    } else if (this.tab === "supply")
      filters.append(
        button(
          tr("仅缺货", "Gaps"),
          () => {
            this.only = !this.only;
            this.render();
          },
          "gaps",
          this.only ? "accent" : ""
        )
      );
    this.table = el("div", "netTable");
    this.root.replaceChildren(head, loc, tabs, this.summary, filters, this.table);
    if (this.snapshot) this.list();
  }
  list() {
    const s = this.snapshot;
    if (!s) return;
    const n = s.logistic,
      signals = this.tab === "signal",
      supply = this.tab === "supply";
    const top = this.table.scrollTop;
    this.table.replaceChildren();
    this.summary.replaceChildren();
    if (signals) {
      const wires = Object.values(s.networks || {});
      for (const w of wires) {
        const desc = w.color === "red" ? tr("红线", "Red") : tr("绿线", "Green");
        const side = w.side === "in" ? tr("输入", " in") : w.side === "out" ? tr("输出", " out") : "";
        this.summary.append(
          el("b", w.color, desc + side + " #" + w.id + " · " + fmt(w.count) + tr(" 台", " nodes"))
        );
      }
      if (!wires.length)
        this.summary.textContent = tr(
          "这里没有接线。点「地图选点」再选一台已接线的设备。",
          "No circuit here. Pick a wired entity on the map."
        );
    } else if (n) {
      this.summary.append(
        el(
          "strong",
          "",
          (n.title || tr("物流网络", "Network")) + " #" + n.id + " · " + n.ports + tr(" 站", " ports")
        )
      );
      this.summary.append(
        el(
          "span",
          "",
          tr("空闲 / 总数", "Idle / total") +
            "　" +
            tr("物流", "Logistics") +
            " " +
            fmt(n.free) +
            "/" +
            fmt(n.total) +
            "　" +
            tr("建设", "Construction") +
            " " +
            fmt(n.builders) +
            "/" +
            fmt(n.construction)
        )
      );
      if (s.constructionOnly)
        this.summary.append(el("span", "", tr("此点仅有建设范围覆盖", "Construction area only")));
      if (supply)
        this.summary.append(
          el(
            "small",
            "",
            tr(
              "缺口按请求箱和缓冲箱的目标量扣除现货与在途量。",
              "Gaps exclude items already in requesting or buffer chests or en route."
            )
          )
        );
      if (s.truncated || s.qualityFilter)
        this.summary.append(
          el(
            "small",
            "",
            tr(
              "缺口只统计前 4096 个请求点中精确匹配品质的请求。",
              "Gaps cover exact quality requests in the first 4,096 points."
            )
          )
        );
    } else
      this.summary.textContent = tr(
        "此处没有物流网络。点「地图选点」选择机器人指令平台附近。",
        "No network here. Pick a location near a roboport."
      );
    const q = this.query.toLowerCase().trim();
    const rows = s.rows.filter(
      (r) =>
        (r.name + " " + r.id + " " + r.quality).toLowerCase().includes(q) &&
        (signals
          ? this.color === "all" || this.color === r.color
          : supply
            ? !this.only || r.missing > 0
            : r.count !== 0)
    );
    if (supply) rows.sort((a, b) => b.missing - a.missing || b.count - a.count);
    for (const r of rows) {
      const line = el("div", "netRow");
      line.dataset.entry = r.id;
      const title = el(
        "strong",
        "",
        (r.name || r.id) + (r.quality && r.quality !== "normal" ? " · " + r.quality : "")
      );
      const row = el("div", "netItem");
      row.append(art(r.id, r.kind === "item" ? "" : r.kind), title);
      if (signals)
        row.append(
          el("span", r.color, (r.color === "red" ? tr("红", "Red") : tr("绿", "Green")) + " #" + r.network)
        );
      row.append(el("b", "", fmt(r.count)));
      line.append(row);
      if (supply) {
        const d = r.supply;
        const counts = el("div", "netCounts");
        for (const [k, v] of [
          [tr("主动供货", "Active"), d.active],
          [tr("被动供货", "Passive"), d.passive],
          [tr("仓储", "Storage"), d.storage],
          [tr("缓冲", "Buffer"), d.buffer],
        ]) {
          const part = el("span", "", k);
          part.append(el("b", "", fmt(v)));
          counts.append(part);
        }
        line.append(counts);
        if (r.wanted || r.inFlight || r.missing)
          line.append(
            el(
              "div",
              r.missing && !r.satisfied ? "netMissing" : "netNeed",
              tr("目标 ", "Target ") +
                fmt(r.wanted) +
                tr(" · 在途 ", " · En route ") +
                fmt(r.inFlight) +
                tr(" · 缺口 ", " · Gap ") +
                fmt(r.missing) +
                (r.missing
                  ? r.satisfied
                    ? tr(" · 有货", " · In stock")
                    : tr(" · 供货不足", " · Shortage")
                  : "")
            )
          );
      }
      this.table.append(line);
    }
    if (!rows.length) this.table.append(el("p", "fine", tr("暂无匹配的内容", "No matching entries")));
    this.table.scrollTop = top;
  }
}
