import {
  armOptions,
  armPanel,
  capacity,
  caption,
  channelBox,
  logicPanel,
  powerPanel,
  radioOptions,
  requestsPanel,
  slotState,
  wireInfo,
} from "./machines.js";
import { art } from "./atlas.js";
import { tr, values, label, el, btn, part, fmt, problem } from "./widgets.js";
export { problem };

// Preserve the button under the finger while the game sends more pages.
export function itemGroups(bar, groups, selected, change) {
  let index = 0;
  for (const [key, name] of groups) {
    let b = bar.children[index++];
    if (!b) {
      b = el("button");
      b.type = "button";
      bar.append(b);
    }
    if (b.dataset.category !== key) b.dataset.category = key;
    if (b.textContent !== (name || key)) b.textContent = name || key;
    if (b.getAttribute("aria-pressed") !== String(selected === key))
      b.setAttribute("aria-pressed", String(selected === key));
    b.classList.toggle("on", selected === key);
    b.onclick = () => {
      const left = b.getBoundingClientRect().left - bar.getBoundingClientRect().left;
      bar.scrollLeft += Math.min(0, left) + Math.max(0, left + b.offsetWidth - bar.clientWidth);
      change(key);
    };
  }
  while (bar.children.length > index) bar.lastElementChild.remove();
}

// Keep the rendered buttons, including their canvas backing stores, for the
// lifetime of this list only. Append new pages without detaching old buttons.
export function updateItemGrid(grid, buttons, hint) {
  if (grid.lastElementChild?.tagName === "P") grid.lastElementChild.remove();
  const n = grid.childElementCount;
  if (n <= buttons.length && Array.prototype.every.call(grid.children, (b, i) => b === buttons[i])) {
    if (n < buttons.length) grid.append(...buttons.slice(n));
  } else grid.replaceChildren(...buttons);
  if (hint) grid.append(el("p", "", hint));
}

export class Inspector {
  constructor(root, send, open, notice, native) {
    this.root = root;
    this.send = send;
    this.open = open;
    this.notice = notice;
    this.native = native;
    this.seq = 0;
    this.close();
  }
  close(keep = false) {
    clearTimeout(this.timer);
    clearTimeout(this.stockTimer);
    clearTimeout(this.channelTimer);
    this.channel = null;
    this.flagQueue = [];
    this.collecting = null;
    this.editBar = this.filterIndex = this.groupDelete = this.groupEdit = null;
    this.showFacts = false;
    this.focusPane = null;
    this.pending = null;
    this.nextInspection = null;
    this.d = null;
    this.seq++;
    this.picker = null;
    this.slot = null;
    this.pickerPosition = null;
    this.view = "main";
    if (!keep) this.root.replaceChildren();
  }
  inspect(message) {
    // Serialize inspections with writes. A late response cannot replace the
    // last machine tapped, even when a miss follows a successful selection.
    if (this.pending && !["read", "choices"].includes(this.pending)) {
      this.nextInspection = message;
      return;
    }
    this.pending = "inspect";
    this.send({ ...message, gui: this.d?.token, frame: ++this.seq });
    this.timeout();
  }
  inspectNext() {
    if (!this.nextInspection) return;
    const message = this.nextInspection;
    this.nextInspection = null;
    this.inspect(message);
  }
  timeout() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.seq++;
      this.pending = null;
      this.flagQueue = [];
      this.notice(problem("timeout"));
      if (this.d) {
        this.picker = null;
        this.render();
      }
      this.inspectNext();
    }, 2500);
  }
  cmd(action, extra = {}) {
    if (!this.d) return;
    if (this.pending && !["read", "choices"].includes(this.pending)) {
      // Adjacent wire and behaviour checkboxes can be tapped faster than a
      // round trip. Preserve their order and bind the queue to this entity.
      if (action === "flag" && this.pending === "flag" && !this.nextInspection && this.flagQueue.length < 16)
        this.flagQueue.push({ token: this.d.token, fields: extra });
      return;
    }
    this.pending = action;
    this.send({ type: "station", gui: this.d.token, action, frame: ++this.seq, ...extra });
    this.timeout();
  }
  refresh() {
    clearTimeout(this.timer);
    this.timer = setTimeout(
      () => {
        if (!this.d || this.picker || (this.slot && !this.needsLabels()) || this.pending) return;
        if (this.root.contains(document.activeElement) && document.activeElement.matches("input,select"))
          this.refresh();
        else this.cmd("read");
      },
      this.needsLabels() ? 130 : this.d?.power || this.d?.logic?.io ? 960 : 1700
    );
  }
  needsLabels() {
    return !!this.d && (this.d.labelsPending || this.d.title === this.d.id) && !this.translatedOnce;
  }
  title(d) {
    if (d.power) return tr("电网统计", "Electric network info");
    return (d.title || d.id) + (d.ghost ? tr(" · 虚影", " · Ghost") : "");
  }
  accept(packet) {
    if (packet.request !== this.seq || !this.pending) return;
    try {
      this.applyReply(packet);
    } finally {
      if (!packet.data?.token || packet.data.error || packet.data.token !== this.d?.token)
        this.flagQueue = [];
      const flag = this.flagQueue.shift();
      if (flag && flag.token === this.d?.token && !this.pending) this.cmd("flag", flag.fields);
      this.inspectNext();
    }
  }
  applyReply(packet) {
    clearTimeout(this.timer);
    const op = this.pending;
    this.pending = null;
    const d = packet.data;
    if (d?.miss) {
      if (this.picker && !this.picker.done) this.requestPage();
      else if (this.d && !this.slot) this.refresh();
      return;
    }
    if (!d || d.error) {
      this.notice(problem(d?.error));
      if (!d?.token) {
        if (this.d) this.open("");
        return;
      }
    }
    if (d.native) {
      this.open("");
      return;
    }
    if (d.choices) {
      this.receivePage(d);
      return;
    }
    if (!d.token) return;
    if (op === "inspect") {
      this.editBar = this.filterIndex = this.groupDelete = this.groupEdit = null;
      this.showFacts = false;
      this.focusPane = null;
      this.channel = null;
      this.collecting = null;
      this.pickerPosition = { top: 0, left: 0, tops: [] };
      this.root.scrollTop = 0;
      this.translatedOnce = false;
      this.view = d.logic ? "logic" : d.logistics && d.kind === "constant-combinator" ? "logistics" : "main";
      this.focusPane = this.view;
      this.open("station");
    } else if (!this.d || this.d.token !== d.token) return;
    // A translation or a periodic inventory update must not detach the
    // element being scrolled. Wait for the next snapshot after the drag.
    if (op === "read" && (this.root.closest(".pulling") || this.root.matches(":active"))) {
      this.refresh();
      return;
    }
    const equal = op === "read" && JSON.stringify(this.d) === JSON.stringify(d);
    this.d = d;
    if (d.collected > 0)
      this.notice(
        tr("已标记 ", "Marked ") +
          fmt(d.collected) +
          tr(" 件，等待建设机器人取走", " for construction robots")
      );
    if (op === "read") {
      this.translatedOnce = true;
      // An early tap on a slot must not freeze the prototype id in the
      // title bar. Leave the editor and its validation snapshot intact.
      if (this.slot && !this.picker) {
        const label = this.root.querySelector(".stationTitle");
        if (label) label.textContent = label.parentElement.title = this.title(d);
      }
    }
    if (op !== "read") {
      this.picker = null;
      if (!d.error || d.error === "changed") this.slot = null;
    }
    if (
      equal ||
      (op === "read" && (this.picker || this.slot || this.root.querySelector("input:focus,select:focus")))
    )
      this.refresh();
    else this.render();
  }
  choose(kind, side, accept, amount) {
    if (!this.picker) this.pickerPosition = this.scrollPosition();
    this.picker = {
      kind,
      side,
      accept,
      amount,
      rows: [],
      buttons: new WeakMap(),
      next: 0,
      done: false,
      group: "all",
    };
    this.renderPicker();
    this.requestPage();
  }
  requestPage() {
    if (this.picker && !this.picker.done)
      this.cmd("choices", {
        mode: this.picker.kind,
        page: this.picker.next,
        code: this.picker.side === "logic" ? "logic" : undefined,
        ...(this.picker.amount?.stack && this.slot ? { button: this.slot.box, steps: this.slot.i } : {}),
      });
  }
  receivePage(d) {
    const c = this.picker;
    if (!c || d.token !== this.d?.token || d.choices !== c.kind || c.next !== d.page) return;
    if (!d.waiting) {
      c.rows.push(...values(d.items));
      c.next++;
      c.done = d.last;
      this.results();
    }
    if (!c.done) this.timer = setTimeout(() => this.requestPage(), d.waiting ? 120 : 25);
  }
  back() {
    clearTimeout(this.timer);
    this.seq++;
    this.pending = null;
    this.picker = null;
    this.render();
  }
  heading(title, back = false) {
    const h = el("div", "heading");
    if (back) h.append(btn("‹", () => this.back(), "backChoice", "back"));
    const name = el("h2");
    name.append(el("span", "stationTitle", title));
    name.title = title;
    h.append(name);
    const close = btn("×", () => this.open(""), "closeStation", "close");
    close.setAttribute("aria-label", tr("关闭", "Close"));
    h.append(close);
    return h;
  }
  renderPicker() {
    clearTimeout(this.stockTimer);
    const { kind, side } = this.picker;
    const input = el("input", "stationSearch");
    input.placeholder = tr("搜索名称或 ID", "Search by name or ID");
    input.type = "search";
    input.autocomplete = "off";
    input.setAttribute("aria-label", input.placeholder);
    input.oninput = () => {
      this.results();
      this.rows.scrollTo(0, 0);
    };
    this.input = input;
    this.rows = el("div", "pickGrid");
    this.root.replaceChildren(this.heading(side ? tr("选择信号", "Select signal") : label(kind), true));
    if (side) {
      const row = el("div", "segment");
      for (const k of ["item", "fluid", "virtual"])
        row.append(
          btn(
            label(k),
            () => this.choose(k, side, this.picker.accept, this.picker.amount),
            k === kind ? "on" : "",
            k
          )
        );
      this.root.append(row);
    }
    this.root.append(input);
    this.groups = null;
    if (kind === "supply" || kind === "item") {
      this.groups = el("div", "itemGroups");
      this.groups.setAttribute("aria-label", tr("物品分类", "Item groups"));
      this.root.append(this.groups);
    }
    this.root.append(this.rows);
    if (this.picker.amount) this.quantityBar(this.picker);
    this.results();
  }
  quantityBar(picker) {
    const a = picker.amount;
    const bar = el("div", "amountBar");
    const current = el("div", "currentSelection");
    const row = el("div", "amountRow");
    const field = (key, caption) => {
      const input = el("input");
      input.type = "text";
      input.inputMode = a.signed ? "decimal" : "numeric";
      input.maxLength = 11;
      input.setAttribute("aria-label", caption);
      input.placeholder = caption;
      input.dataset.amount = key;
      return input;
    };
    const min = field("min", tr("数量", "Count")),
      max = field("max", tr("无上限", "No limit"));
    if (a.single) min.readOnly = true;
    let range = !!a.range && (a.max !== a.min || a.min == null);
    const toggle = btn(
      "",
      () => {
        range = !range;
        sync();
      },
      "",
      "range"
    );
    const sep = el("span", "", "—");
    const go = btn(
      tr("确定", "Apply"),
      () => {
        if (!a.it && !a.operand) return;
        if (a.operand && a.it) return picker.accept(a.it);
        const lo = min.value.trim(),
          hi = max.value.trim();
        if (a.single && lo !== "1") {
          min.value = "1";
          this.notice(problem("moduleLimit"));
          return;
        }
        if (
          !/^-?\d+$/.test(lo) ||
          Number(lo) < (a.signed ? -2147483648 : a.stack ? 1 : 0) ||
          Number(lo) > (a.stack ? a.it.stack : 2147483647) ||
          (range && hi && (!/^\d+$/.test(hi) || Number(hi) < Number(lo) || Number(hi) > 2147483647))
        ) {
          this.notice(
            a.stack
              ? tr("单格可请求 1 至 ", "Request 1 to ") + a.it.stack
              : tr("请核对数量和上下限", "Check the quantity and limits")
          );
          return;
        }
        picker.accept(a.it, Number(lo), a.range ? (range ? (hi ? Number(hi) : null) : Number(lo)) : null);
      },
      "good",
      "confirmAmount"
    );
    const sync = () => {
      max.hidden = sep.hidden = !range;
      toggle.textContent = range ? tr("范围", "Range") : tr("精确", "Exact");
      toggle.setAttribute("aria-pressed", String(range));
      min.placeholder = range ? tr("下限", "Min") : a.operand ? label("constant") : tr("数量", "Count");
      min.setAttribute("aria-label", min.placeholder);
      current.replaceChildren(
        a.it ? part(a.it) : el("span", "", a.operand ? label("constant") : tr("请先选择", "Select an entry"))
      );
      if (a.clear) current.append(btn(tr("清除", "Clear"), a.clear, "warn clearAmount", "clearRequest"));
      go.disabled = !a.it && !a.operand;
      if (a.operand) {
        toggle.textContent = label("constant");
        toggle.setAttribute("aria-pressed", String(!a.it));
        toggle.classList.toggle("accent", !a.it);
      }
      if (a.single) current.append(el("small", "", tr("每槽 1 个", "1 per slot")));
      else if (a.it && a.stack) current.append(el("small", "", tr("上限 ", "Limit ") + a.it.stack));
      if (a.op) current.append(el("b", "", a.op + tr(" 常数", " Constant")));
      if (a.stack && a.it && this.slot) {
        const stock = el("small", "pickerStock");
        current.append(stock);
        this.readStock(stock, a.it.id);
      }
    };
    min.value = String(a.min ?? a.it?.stack ?? (a.signed ? 0 : 1));
    max.value = String(a.max ?? "");
    const save = () => {
      a.min = min.value;
      a.max = max.value;
      a.dirty = true;
      if (a.operand && a.it) picker.select(null);
    };
    min.oninput = max.oninput = save;
    picker.select = (it) => {
      a.it = it;
      if (a.single) min.value = "1";
      else if (!a.dirty && !a.op && !a.edit && !a.operand) min.value = String(a.signed ? 1 : it.stack || 1);
      this.rows
        .querySelectorAll("[data-choice]")
        .forEach((b) => b.classList.toggle("chosen", b.dataset.choice === it?.id));
      sync();
    };
    if (a.range) row.append(toggle);
    if (a.operand) {
      toggle.dataset.op = "constant";
      toggle.onclick = () => {
        picker.select(null);
        min.focus();
        min.select();
      };
      row.append(toggle);
    }
    if (a.signed)
      row.append(
        btn(
          "±",
          () => {
            min.value = String(-Number(min.value || 0));
            save();
          },
          "",
          "negative"
        )
      );
    if (a.stack && !a.single)
      row.append(
        btn(
          "1",
          () => {
            min.value = "1";
            save();
          },
          "",
          "one"
        ),
        btn(
          tr("一组", "Stack"),
          () => {
            if (a.it) {
              min.value = String(a.it.stack);
              save();
            }
          },
          "",
          "stack"
        )
      );
    row.append(min, sep, max, go);
    bar.append(current, row);
    this.root.append(bar);
    sync();
  }
  parts(items) {
    const list = el("div", "recipeParts");
    for (const it of values(items))
      list.append(
        part({
          ...it,
          count:
            it.count != null
              ? fmt(Math.round(it.count * 100) / 100) +
                (it.temp != null ? " · " + Math.round(it.temp) + "°" : "")
              : null,
        })
      );
    return list;
  }
  port(body, x) {
    const card = el("div", "roboCard");
    const line = (title, text, cls = "") => {
      const r = el("div", cls);
      r.append(el("span", "", title), el("b", "", text));
      card.append(r);
    };
    if (x.id != null)
      line(
        tr("物流网络", "Logistic network"),
        (x.name || "#" + x.id) + " · " + x.ports + tr(" 座", " ports")
      );
    if (x.total != null) {
      line(tr("空闲物流 / 总数", "Free logistics / total"), x.free + " / " + x.total);
      line(tr("空闲建设 / 总数", "Free builders / total"), x.builders + " / " + x.bots);
    }
    if (x.charging != null) {
      line(tr("充电中 / 排队", "Charging / waiting"), x.charging + " / " + x.waiting);
      line(tr("停靠物流 / 建设", "Docked logistic / builder"), x.localLogistic + " / " + x.localConstruction);
    }
    line(tr("物流范围", "Logistics area"), 2 * x.logistic + " × " + 2 * x.logistic, "orange");
    line(tr("建设范围", "Construction area"), 2 * x.construction + " × " + 2 * x.construction, "green");
    body.append(card);
  }
  currentContents(body, dev) {
    const items = values(dev.contents);
    if (!items.length) {
      this.collecting = null;
      return;
    }
    body.append(el("h3", "", tr("当前内容", "Contents")));
    const content = el("div", "machineContents");
    let match = false;
    for (const it of items) {
      const row = el("div", "collectRow");
      row.append(this.parts([it]));
      if (it.quality && it.quality !== "normal") row.append(el("small", "orange", label(it.quality)));
      if (it.collect) {
        const key = [it.id, it.quality, it.count].join("/");
        if (this.collecting === key) {
          match = true;
          const choice = el("div", "collectChoice");
          choice.append(
            el(
              "small",
              "",
              tr(
                "物品会落在附近地面，并标记给建设机器人取走。没有可用机器人时会留在原地。",
                "Items are placed nearby for construction robots and stay on the ground until collected."
              )
            )
          );
          choice.append(
            btn(
              tr("取消", "Cancel"),
              () => {
                this.collecting = null;
                this.render();
              },
              "",
              "cancel-collect"
            ),
            btn(
              tr("确认取走", "Mark collection"),
              () => {
                this.collecting = null;
                this.cmd("device", {
                  mode: "collect",
                  id: it.id,
                  code: it.quality || "normal",
                  steps: it.count,
                });
              },
              "accent",
              "confirm-collect"
            )
          );
          row.append(choice);
        } else
          row.append(
            btn(
              tr("标记取走", "Collect"),
              () => {
                this.collecting = key;
                this.render();
              },
              "collect",
              "collect-" + it.id
            )
          );
      }
      content.append(row);
    }
    if (!match) this.collecting = null;
    if (items.some((it) => it.kind === "fluid"))
      content.append(
        el(
          "small",
          "fine",
          tr("建设机器人无法直接搬运流体。", "Construction robots cannot carry loose fluids.")
        )
      );
    body.append(content);
  }
  metrics(body, dev, d) {
    if (!dev.arm) this.currentContents(body, dev);
    if (dev.tech) body.append(el("p", "fine", dev.tech));
    const grid = el("div", "machineMetrics");
    const metric = (key, v) => {
      const out = el("span");
      out.append(document.createTextNode(key), el("b", "", v));
      grid.append(out);
    };
    for (const [key, n] of Object.entries(dev.metrics || {})) {
      const pct = ["scan", "research"].includes(key);
      const units = {
        kmh: " km/h",
        temp: " °C",
        watts: " W",
        energy: " J",
        capacity: " J",
        throughput: " /s",
      };
      metric(label(key), fmt(Math.round(n * (pct ? 10000 : 100)) / 100) + (pct ? "%" : units[key] || ""));
    }
    if (dev.quality) metric(tr("品质", "Quality"), label(dev.quality));
    if (dev.dir != null)
      metric(tr("方向", "Direction"), ["↑", "↗", "→", "↘", "↓", "↙", "←", "↖"][Math.round(dev.dir / 2) % 8]);
    body.append(grid);
  }
  controls(body, controls, circuit = false, logic = null) {
    for (const c of values(controls)) {
      const row = el("div", "controlField");
      const title = c.caption || label(c.key) + (c.key === "filter" ? " " + c.index : "");
      row.dataset.setting = c.key;
      const edit = (fields = {}) =>
        this.cmd(
          "device",
          logic
            ? { mode: "logic", gesture: logic.rev, button: c.index, ...fields }
            : { mode: c.type === "output" ? "output" : c.key, button: c.index, ...fields }
        );
      if (c.type === "heading") {
        body.append(el("h3", "", title + (c.total ? " · " + c.position + " / " + c.total : "")));
        continue;
      }
      if (c.type === "action") {
        const b = btn(
          title,
          () => {
            if (c.danger && b.dataset.confirm !== "yes") {
              b.dataset.confirm = "yes";
              b.textContent = tr("确认移除", "Confirm removal");
              setTimeout(() => {
                delete b.dataset.confirm;
                b.textContent = title;
              }, 3000);
            } else edit({ code: "apply" });
          },
          c.danger ? "warn" : "accent",
          c.key
        );
        row.append(b);
        body.append(row);
        continue;
      }
      if (circuit && c.key === "circuit_hand_read_mode") {
        radioOptions(body, c, (code) => edit({ mode: "circuit", id: c.key, code }));
        continue;
      }
      row.append(el("span", "", title));
      if (c.type === "switch") {
        const sw = btn(
          c.value ? tr("开", "On") : tr("关", "Off"),
          () => edit({ down: !c.value }),
          c.value ? "accent" : ""
        );
        sw.setAttribute("role", "switch");
        sw.setAttribute("aria-checked", String(c.value));
        sw.setAttribute("aria-label", title);
        row.append(sw);
      } else if (c.type === "choice") {
        const choices = el("select");
        choices.setAttribute("aria-label", title);
        for (const v of c.options)
          choices.append(new Option(c.labels?.[v] || label(v), v, false, c.value === v));
        choices.onchange = () =>
          edit(circuit ? { mode: "circuit", id: c.key, code: choices.value } : { code: choices.value });
        row.append(choices);
      } else if (["number", "text", "limit", "percent"].includes(c.type)) {
        const input = el("input");
        input.type = "text";
        input.setAttribute("aria-label", title);
        input.value = c.value ?? "";
        input.maxLength = c.type === "text" ? 80 : 11;
        if (c.type !== "text") input.inputMode = c.min < 0 ? "decimal" : "numeric";
        input.placeholder = tr("默认", "Default");
        const apply = btn(
          tr("应用", "Apply"),
          () => {
            if (c.type === "text") return edit({ id: input.value });
            if (!input.value && c.type !== "number") return edit({ code: "reset" });
            const steps = Number(input.value);
            if (!/^-?\d+$/.test(input.value) || steps < c.min || steps > Math.min(c.max, 2147483647))
              return this.notice(
                tr("有效范围 ", "Valid range ") + c.min + " – " + Math.min(c.max, 2147483647)
              );
            edit({ steps });
          },
          "accent"
        );
        input.onkeydown = (e) => {
          if (e.key === "Enter") apply.click();
        };
        row.append(input);
        if (c.min < 0)
          row.append(
            btn(
              "±",
              () => {
                input.value = String(-Number(input.value || 0));
              },
              "",
              "negative"
            )
          );
        row.append(apply);
      } else {
        const signal = c.type === "output" || c.type === "signal";
        const pick = btn("", () =>
          this.choose(
            signal ? c.value?.kind || "item" : c.type,
            c.special ? "logic" : signal ? "setting" : null,
            (it) => edit({ id: it.id, code: it.kind })
          )
        );
        if (c.value) pick.append(part(c.value));
        else if (!circuit) pick.textContent = tr("选择…", "Choose…");
        if (circuit) {
          const titleText = title + " · " + (c.value?.name || c.value?.id || tr("选择信号", "Select signal"));
          pick.title = titleText;
          pick.setAttribute("aria-label", titleText);
        }
        row.append(pick);
        if (c.value && c.type !== "output" && !c.fixed)
          row.append(btn("×", () => edit(logic ? { code: "reset" } : {}), "", "unset"));
      }
      if (c.disabled) for (const input of row.querySelectorAll("button,select,input")) input.disabled = true;
      body.append(row);
    }
  }
  results() {
    const q = this.input.value.toLowerCase().trim();
    const { rows, kind, side, done, group, buttons } = this.picker;
    if (this.groups) {
      const groups = new Map([["all", tr("全部", "All")]]);
      for (const it of rows) if (it.category) groups.set(it.category, it.group);
      itemGroups(this.groups, groups, q ? "all" : group, (key) => {
        this.picker.group = key;
        this.input.value = "";
        this.results();
        this.rows.scrollTo(0, 0);
      });
    }
    const list = rows.filter((it) =>
      q ? (it.id + " " + it.name).toLowerCase().includes(q) : group === "all" || group === it.category
    );
    const scroll = this.rows.scrollTop;
    const left = this.rows.scrollLeft;
    const nodes = list.map((it) => {
      let b = buttons.get(it);
      if (!b) {
        b = btn("", () => {
          if (this.picker.amount) this.picker.select({ ...it, kind });
          else if (this.picker.accept) this.picker.accept({ ...it, kind });
          else if (side) this.cmd("signal", { mode: side, code: kind, id: it.id });
          else if (kind === "recipe") this.cmd("recipe", { id: it.id });
        });
        b.title = it.id;
        b.dataset.choice = it.id;
        b.append(art(it.id), el("span", "", it.name || it.id));
        buttons.set(it, b);
      }
      b.classList.toggle("chosen", this.picker.amount?.it?.id === it.id);
      return b;
    });
    updateItemGrid(
      this.rows,
      nodes,
      !done ? tr("正在读取…", "Loading…") : !list.length ? tr("没有匹配项", "No matches") : ""
    );
    if (scroll) this.rows.scrollTop = scroll;
    if (left) this.rows.scrollLeft = left;
  }
  scrollPosition() {
    const prev = this.root.querySelector(".deviceBody");
    if (prev?.dataset.view !== this.view) return { top: 0, left: 0, tops: [] };
    return {
      top: prev.scrollTop,
      left: prev.scrollLeft,
      tops: [...prev.querySelectorAll(".machinePane")].map((el) => el.scrollTop),
    };
  }
  render() {
    if (!this.d || this.picker) return;
    clearTimeout(this.stockTimer);
    clearTimeout(this.channelTimer);
    const d = this.d,
      dev = d.device;
    const { top, left, tops } = this.pickerPosition || this.scrollPosition();
    this.pickerPosition = null;
    const heading = this.heading(this.title(d));
    heading.prepend(art(d.id, d.kind));
    const body = el("div", "deviceBody"),
      tabs = el("div", "segment stationTabs");
    const arm = dev?.arm,
      combinator = d.logic && d.kind !== "programmable-speaker";
    const boxes = values(d.inventories);
    const hasBar = boxes.some((b) => b.bar);
    const controls = values(dev?.controls).filter((r) => r.key !== "bar" || !hasBar);
    const inlineSettings = d.kind === "logistic-container" || arm;
    const views = [];
    const circuit = d.network?.circuit && !combinator && !d.power;
    if (d.power) {
      views.push(["main", tr("保障", "Satisfaction")]);
      if (!d.power.offline)
        views.push(["production", tr("发电", "Production")], ["reserve", tr("蓄电", "Storage")]);
    } else if (combinator) {
      views.push(
        [
          "logic",
          d.kind === "decider-combinator"
            ? tr("条件与输入", "Conditions & input")
            : tr("运算设置", "Parameters"),
        ],
        ["result", tr("输出", "Output")]
      );
    } else {
      views.push([
        "main",
        d.kind === "roboport"
          ? tr("指令平台", "Roboport")
          : d.editable
            ? tr("生产与物品", "Items & recipe")
            : d.kind === "logistic-container"
              ? tr("库存", "Storage")
              : arm
                ? tr("机械臂", "Inserter")
                : tr("设备", "Device"),
      ]);
      if (d.logistics)
        views.push([
          "logistics",
          d.logistics.kind === "signals"
            ? tr("输出信号", "Output")
            : d.logistics.kind === "robots"
              ? tr("机器人请求", "Robots")
              : tr("物流请求", "Requests"),
        ]);
      if (controls.length && !inlineSettings) views.push(["settings", tr("设置", "Settings")]);
      if (d.logic) views.push(["logic", tr("声音和警报", "Sound & alert")]);
      if (circuit) views.push(["network", tr("信号连接", "Circuit connection")]);
      if (arm) views.push(["reach", tr("抓取与放置", "Pickup & drop")]);
      if (d.network?.logistic) views.push(["logisticConnection", tr("物流连接", "Logistic connection")]);
    }
    if (!views.some(([key]) => this.view === key)) this.view = views[0][0];
    body.dataset.view = this.view;
    body.dataset.kind = d.kind;
    for (const [key, title] of views) {
      const b = btn(
        title,
        () => {
          this.slot = null;
          this.editBar = null;
          this.channel = null;
          this.view = key;
          this.focusPane = key;
          if (d.network?.setup && (key === "network" || key === "logisticConnection"))
            this.cmd("device", { mode: "wire" });
          this.render();
        },
        this.view === key ? "on" : "",
        key
      );
      b.setAttribute("aria-pressed", String(this.view === key));
      tabs.append(b);
    }
    if (views.length === 1) tabs.hidden = true;
    const make = (key, cls = "") => {
      const pane = el("section", "machinePane " + cls);
      pane.dataset.panel = key;
      const name = views.find(([id]) => id === key);
      if (name) pane.setAttribute("aria-label", name[1]);
      body.append(pane);
      return pane;
    };
    const status = el("div", "machineStatus");
    status.append(
      el(
        "span",
        "",
        d.ghost
          ? tr("等待建造", "Awaiting construction")
          : d.statusLabel || label(d.status) || d.title || d.id
      ),
      el("small", "", Math.floor(d.x) + ", " + Math.floor(d.y))
    );
    status.dataset.status = d.ghost ? "ghost" : d.status || "";
    if (d.power) powerPanel(this, make, d);
    else if (combinator) logicPanel(this, make, d, status);
    else if (this.view === "logisticConnection") {
      this.connections(make("logisticConnection", "signalSection"), d.network);
    } else {
      const primary = make(
        "main",
        arm ? "armControls" : d.kind === "logistic-container" ? "chestContents" : ""
      );
      primary.append(status);
      const trainId=d.trainId || d.stoppedTrain;
      if (trainId && this.native.train)
        primary.append(btn(tr("列车时刻表","Train schedule")+"  #"+trainId,()=>this.native.train(trainId),"accent","train"));
      const isCrafter = (d.recipe || d.editable) && boxes.length;
      const inventories = isCrafter ? make("items", "productionSlots") : primary;
      const separateTrash = d.logistics && boxes.some((x) => x.role === "trash");
      if (arm) armOptions(this, primary, d);
      this.machine(primary, d);
      this.inventories(
        inventories,
        boxes.filter((x) => !separateTrash || x.role !== "trash")
      );
      if (inlineSettings && !arm && controls.length) this.controls(primary, controls);
      if (dev) {
        if ((arm || d.logistics || d.kind === "logistic-container") && !dev.port) {
          const facts = el("details", "detailsRow");
          facts.append(el("summary", "", tr("设备详情", "Entity details")));
          facts.open = this.showFacts || false;
          facts.ontoggle = () => {
            if (facts.isConnected) this.showFacts = facts.open;
          };
          this.metrics(facts, dev, d);
          primary.append(facts);
        } else this.metrics(inventories, dev, d);
      }
      if (d.logistics) {
        const requests = make("logistics", "requestControls");
        requestsPanel(this, requests, d.logistics);
        if (separateTrash)
          this.inventories(
            requests,
            boxes.filter((x) => x.role === "trash")
          );
      }
      if (controls.length && !inlineSettings) {
        const pane = make("settings", "controlSection");
        pane.append(caption(tr("设置", "Settings")));
        this.controls(pane, controls);
      }
      if (d.logic) {
        const logic = make("logic", "controlSection");
        logic.append(caption(tr("声音和警报", "Sound & alerts")));
        this.controls(logic, d.logic.rows, false, d.logic);
      }
      if (circuit) {
        const pane = make("network", "signalSection");
        pane.append(caption(tr("信号连接", "Circuit connection")));
        this.connections(pane, d.network);
      }
      if (arm) armPanel(this, make("reach", "armPanel"), d);
    }
    if (this.native.available())
      body.lastElementChild?.append(
        btn(
          tr("在原版画面中打开", "Open in game video"),
          () => this.native.open(d.token),
          "nativeButton",
          "native"
        )
      );
    this.root.replaceChildren(heading, tabs, body);
    body.scrollTop = top;
    body.scrollLeft = left;
    body.querySelectorAll(".machinePane").forEach((col, i) => (col.scrollTop = tops[i] || 0));
    if (this.focusPane) {
      const target = body.querySelector('[data-panel="' + this.focusPane + '"]');
      if (target) {
        const offset = target.getBoundingClientRect(),
          anchor = body.firstElementChild.getBoundingClientRect();
        body.scrollLeft = offset.left - anchor.left;
        body.scrollTop = offset.top - anchor.top;
        target.scrollTop = 0;
      }
      if (!this.pending) this.focusPane = null;
    }
    if (this.slot || this.editBar)
      body.querySelector(".slotEditor")?.scrollIntoView({ block: "nearest", inline: "nearest" });
    // Keep navigation in sync when a finger, scroll wheel or keyboard
    // advances to the next section without pressing a tab.
    // Restoring a saved position and jumping to a short pane near the
    // end can both fire scroll. Keep the explicit choice until the user moves.
    let restored = { x: body.scrollLeft, y: body.scrollTop };
    const updateActive = () => {
      if (restored && body.scrollLeft === restored.x && body.scrollTop === restored.y) return;
      restored = null;
      const side = getComputedStyle(body).display === "flex";
      const axis = side ? "left" : "top";
      const origin = body.getBoundingClientRect()[axis];
      const distance = side ? body.scrollLeft : body.scrollTop;
      const end = side ? body.scrollWidth - body.clientWidth : body.scrollHeight - body.clientHeight;
      if (end < 2) return;
      let key = body.firstElementChild?.dataset.panel;
      for (const pane of body.children) {
        if (
          distance < end - 2 &&
          pane.getBoundingClientRect()[axis] > origin + (side ? body.clientWidth : body.clientHeight) * 0.36
        )
          break;
        key = pane.dataset.panel;
      }
      if (key === "items") key = "main";
      this.view = key;
      body.dataset.view = key;
      for (const b of tabs.children) {
        const active = b.dataset.op === key;
        b.classList.toggle("on", active);
        b.setAttribute("aria-pressed", String(active));
      }
    };
    body.onscroll = updateActive;
    if ((!this.slot || this.needsLabels()) && !this.pending) this.refresh();
  }
  machine(body, d) {
    const dev = d.device;
    if (dev?.port) this.port(body, dev.port);
    if (d.ghost && dev) {
      if (dev.build?.length)
        body.append(el("h3", "", tr("建造需要", "Construction cost")), this.parts(dev.build));
      if (dev.orders?.length)
        body.append(el("h3", "", tr("建成后送入", "Deliver after construction")), this.parts(dev.orders));
    }
    const r = d.recipe;
    if (r || d.editable) {
      const row = el("div", "recipeLine");
      if (r) row.append(part(r));
      else row.append(el("strong", "", tr("未设置配方", "No recipe")));
      if (d.editable)
        row.append(
          btn(
            r ? tr("更换配方", "Change recipe") : tr("选择配方", "Set recipe"),
            () => this.choose("recipe"),
            "accent",
            "recipe"
          )
        );
      body.append(row);
      if (r) {
        const recipe = el("div", "recipeParts");
        for (const it of values(r.inputs)) recipe.append(part(it));
        recipe.append(el("b", "arrow", r.time + " s →"));
        for (const it of values(r.outputs)) recipe.append(part(it));
        const progress = el("progress");
        progress.value = d.progress || 0;
        progress.max = 1;
        body.append(recipe);
        if (!d.ghost) body.append(progress);
      }
    }
  }
  inventories(body, boxes) {
    for (const inv of boxes) {
      const storage = inv.role === "storage",
        trash = inv.role === "trash";
      const row = el(
        "div",
        "slotGrid" + (storage || trash ? " nativeCells" : "") + (trash ? " trashSlots" : "")
      );
      row.dataset.inventory = inv.role;
      body.append(
        el(
          "h3",
          "",
          (trash ? tr("物流回收区", "Logistic trash slots") : label(inv.role)) +
            (inv.total > inv.size ? " · " + inv.size + "/" + inv.total : "")
        ),
        row
      );
      for (let i = 1; i <= inv.size; i++) {
        const it = inv.slots?.[i], hint = inv.hints?.[i];
        const b = btn(
          "",
          () => {
            this.editBar = null;
            this.slot = this.slot?.box === inv.id && this.slot.i === i ? null : { box: inv.id, i };
            this.render();
          },
          "slot"
        );
        b.dataset.slot = inv.role + "-" + i;
        const name = label(inv.role) + " " + i + " " + (it?.name || it?.id || hint?.name || tr("空", "Empty"));
        b.title = name;
        b.setAttribute("aria-label", name);
        const selected = this.slot?.box === inv.id && this.slot.i === i;
        b.setAttribute("aria-expanded", String(selected));
        if (selected) b.classList.add("chosen");
        slotState(b, it?.state || hint?.state);
        if (it?.id) b.append(art(it.id));
        else if (hint) {
          const icon = art(hint.id);
          icon.classList.add("expectedItem");
          b.append(icon);
        }
        else if (trash) b.append(el("i", "binShape"));
        if (it?.count) b.append(el("b", "", String(it.count)));
        if (it?.order || it?.remove)
          b.append(el("em", it.order ? "order" : "take", it.order ? "+" + it.order : "−" + it.remove));
        if (inv.bar && i >= inv.bar) b.classList.add("locked");
        row.append(b);
        if (selected) this.slotControls(row, inv, it);
      }
      const bar = values(this.d.device?.controls).find((c) => c.key === "bar");
      if (storage && inv.bar && bar) capacity(this, row, inv, bar);
    }
    if (boxes.length && this.d.kind !== "logistic-container")
      body.append(
        el(
          "p",
          "fine",
          tr("轻点格子安排机器人送来或取走物品。", "Tap a slot to request a robot delivery or removal.")
        )
      );
  }
  slotControls(grid, inv, it) {
    const { box, i } = this.slot;
    const role = inv.role,
      locked = inv.bar && i >= inv.bar;
    const editor = el("div", "slotEditor");
    const line = el("div", "slotLabel");
    line.append(el("b", "", label(role) + " " + i));
    if (it) line.append(part(it));
    const close = btn(
      "×",
      () => {
        this.slot = null;
        this.render();
      },
      "",
      "closeSlot"
    );
    close.setAttribute("aria-label", tr("收起格子操作", "Close slot controls"));
    const row = el("div", "slotActions");
    const use = (mode) => this.cmd("slot", { mode, id: it?.id, button: box, page: i });
    if (it?.order || it?.remove)
      row.append(btn(tr("取消任务", "Cancel job"), () => use("cancel"), "", "cancel"));
    else if (it?.count)
      row.append(btn(tr("标记取走", "Request removal"), () => use("remove"), "warn", "remove"));
    else if (["output", "waste", "trash"].includes(role))
      row.append(el("span", "", tr("此格只可取出", "Output only")));
    else if (locked) row.append(el("span", "", problem("lockedSlot")));
    else {
      row.append(
        btn(
          tr("选择物品", "Select item"),
          () =>
            this.choose(
              role === "robots" ? "robots" : "supply",
              null,
              (it, min) =>
                this.cmd("slot", {
                  mode: role === "modules" ? "one" : "amount",
                  button: box,
                  page: i,
                  id: it.id,
                  steps: min,
                }),
              { stack: true, single: role === "modules" }
            ),
          "",
          "choose"
        )
      );
    }
    const stock = el("div", "slotStock", tr("正在读取物流库存…", "Reading logistic stock…"));
    editor.append(line, row, close, stock);
    grid.append(editor);
    this.readStock(stock);
  }
  async readStock(node, choice) {
    clearTimeout(this.stockTimer);
    const slot = this.slot;
    const token = this.d.token;
    const active = () => this.d?.token === token && this.slot === slot && node.isConnected;
    try {
      const data = await this.native.stock({ gui: token, button: slot.box, page: slot.i, id: choice });
      if (!active()) return;
      if (data.empty) {
        node.textContent = tr("选定物品后可查看物流库存和供应。", "Choose an item to see stock and supply.");
        return;
      }
      if (data.offline) node.textContent = tr("此处没有物流网络", "No logistic network here");
      else if (choice) {
        node.textContent =
          tr("库存 ", "Stock ") + fmt(data.count) + tr(" · 缺口 ", " · Gap ") + fmt(data.missing);
      } else {
        const title = el("div", "stockTitle");
        title.append(
          el("strong", "", tr("物流库存", "Stock")),
          el(
            "span",
            "",
            (data.name || data.id) +
              (data.quality && data.quality !== "normal" ? " · " + label(data.quality) : "")
          ),
          el("b", "", fmt(data.count))
        );
        const counts = el("div", "stockCounts");
        for (const [key, zh, en] of [
          ["active", "主动供货", "Active"],
          ["passive", "被动供货", "Passive"],
          ["storage", "仓储", "Storage"],
          ["buffer", "缓冲", "Buffer"],
          ["inFlight", "在途", "In transit"],
          ["missing", "缺口", "Gap"],
        ]) {
          const entry = el("span", "", tr(zh, en));
          entry.dataset.supply = key;
          entry.append(
            el("b", key === "missing" && data.missing ? "shortage" : "", fmt(data.supply[key] ?? data[key]))
          );
          counts.append(entry);
        }
        node.dataset.item = data.id;
        node.replaceChildren(title, counts);
        if (data.constructionOnly)
          node.append(el("small", "", tr("仅建设范围覆盖", "Construction area only")));
        if (data.partial)
          node.append(
            el("small", "", tr("缺口仅统计部分精确品质请求", "Partial gap for exact-quality requests"))
          );
      }
      if (!choice && !node.dataset.loaded) {
        node.dataset.loaded = "true";
        if (!this.root.closest(".pulling"))
          node.closest(".slotEditor").scrollIntoView({ block: "nearest", inline: "nearest" });
      }
    } catch (e) {
      if (!active()) return;
      node.textContent = problem(e.message);
      if (e.message === "changed") return;
    }
    if (active()) this.stockTimer = setTimeout(() => this.readStock(node, choice), 3200);
  }
  check(caption, on, edit, disabled = false) {
    const b = btn(caption, () => edit(!on), "connectionCheck");
    b.setAttribute("role", "checkbox");
    b.setAttribute("aria-checked", String(!!on));
    b.disabled = disabled;
    return b;
  }
  condition(parent, test, disabled) {
    if (!test) return;
    const button = test.index,
      logistic = button === 1;
    const row = el("div", "conditionRow");
    row.dataset.condition = String(button);
    const compare = (mode, value, right) =>
      this.cmd("condition", {
        button,
        mode,
        code: right ? "signal" : "constant",
        steps: right ? 0 : value,
      });
    const select = (mode, it, steps) =>
      this.cmd("signal", {
        button,
        mode,
        code: it.kind,
        id: it.id,
        ...(steps == null ? {} : { steps, down: true }),
      });
    const operand = (side) => {
      const entry = test[side],
        right = side === "right";
      const edit = () => {
        const accept = (it, value) =>
          it ? select(side, it, right ? undefined : value) : compare(test.op, value, false);
        const amount = right
          ? { signed: true, operand: true, min: test.value, it: entry }
          : test.right
            ? null
            : { signed: true, op: test.op, min: test.value, it: entry };
        // Logistics uses items exclusively, including on the right-hand side.
        this.choose(logistic ? "item" : entry?.kind || "item", logistic ? null : side, accept, amount);
      };
      const b = btn("", edit, "signalBtn", side);
      const name = entry?.name || entry?.id || (right ? String(test.value) : tr("选择信号", "Select signal"));
      b.title = name;
      b.setAttribute("aria-label", (right ? tr("右侧 ", "Right ") : tr("左侧 ", "Left ")) + name);
      b.disabled = disabled;
      if (entry) {
        b.dataset.signal = entry.id;
        b.append(art(entry.id));
      } else if (right) b.textContent = name;
      else b.append(el("span", "emptySignal", "+"));
      return b;
    };
    const comp = el("select");
    comp.setAttribute("aria-label", label("comparator"));
    for (const op of ["<", ">", "=", "≥", "≤", "≠"]) comp.append(new Option(op, op, false, op === test.op));
    comp.disabled = disabled;
    comp.onchange = () => compare(comp.value, test.value, test.right);
    row.append(operand("left"), comp, operand("right"));
    parent.append(row);
  }
  async readChannel(node, choice) {
    if (!choice || !this.d || !node.isConnected) return;
    const token = this.d.token;
    const active = () =>
      node.isConnected &&
      this.channel === choice &&
      this.d?.token === token &&
      this.view !== "logisticConnection";
    if (!active()) return;
    if (!node.childNodes.length) node.textContent = tr("正在读取…", "Loading…");
    try {
      if (!choice.page) choice.seq = (choice.seq || 0) + 1;
      const r = await this.native.channel({
        gui: token,
        code: choice.port,
        id: choice.color,
        gesture: choice.seq,
        page: choice.page,
      });
      if (!active()) return;
      const network = values(r.networks)[0];
      const rows = values(r.rows);
      const title = choice.color === "red" ? tr("红线", "Red") : tr("绿线", "Green");
      const caption = network
        ? title + " #" + network.id + " · " + r.total + tr(" 个信号", " signals")
        : title + tr("未接入网络", " is not connected");
      const head = el("div", "channelHead");
      head.append(el("b", choice.color, caption));
      const page = (delta) => {
        this.channel = { ...choice, page: Math.max(0, choice.page + delta) };
        clearTimeout(this.channelTimer);
        void this.readChannel(node, this.channel);
      };
      if (choice.page) head.append(btn("‹", () => page(-1), "", "signal-prev"));
      if (!r.last) head.append(btn("›", () => page(1), "", "signal-next"));
      node.replaceChildren(head);
      if (!rows.length && network) node.append(el("p", "fine", tr("当前没有信号", "No signals")));
      for (const s of rows) {
        const row = el("div", "channelSignal");
        const q = s.quality && s.quality !== "normal" ? " · " + label(s.quality) : "";
        row.append(art(s.id, s.kind), el("span", "", (s.name || s.id) + q), el("b", "", fmt(s.count)));
        row.dataset.id = s.id;
        node.append(row);
      }
      if (choice.page === 0 || r.waiting)
        this.channelTimer = setTimeout(() => this.readChannel(node, choice), r.waiting ? 250 : 1600);
    } catch (err) {
      if (active()) {
        node.textContent = problem(err.message);
        choice.page = 0;
        this.channelTimer = setTimeout(() => this.readChannel(node, choice), 2100);
      }
    }
  }
  connections(body, n) {
    if (n.setup) {
      if (this.pending) body.append(el("p", "fine", tr("正在读取…", "Loading…")));
      else
        body.append(
          btn(
            tr("设置信号连接", "Configure connection"),
            () => this.cmd("device", { mode: "wire" }),
            "accent",
            "wire"
          )
        );
      return;
    }
    const panel = (key, title) => {
      const pane = el("div", "connectionBox");
      pane.dataset.connection = key;
      const header = el("div", "connectionHead");
      header.append(el("b", "", title));
      if (key !== "logistic" && n[key])
        for (const color of ["red", "green"]) {
          const wire = this.check(
            color === "red" ? tr("红", "Red") : tr("绿", "Green"),
            n[key][color],
            (down) => this.cmd("flag", { mode: key + "_networks", id: color, down })
          );
          wire.dataset.wire = key + "-" + color;
          wire.setAttribute("aria-label", title + " " + wire.textContent);
          header.append(wire, wireInfo(this, key, color, title));
        }
      pane.append(header);
      if (n[key]) channelBox(this, pane, key);
      return pane;
    };
    const flag = (pane, id, on, disabled = false, title = label(id)) => {
      const b = this.check(title, on, (down) => this.cmd("flag", { id, down }), disabled);
      b.dataset.flag = id;
      pane.append(b);
    };
    if (this.view === "logisticConnection") {
      const pane = panel("logistic", tr("物流网络", "Logistic network"));
      const net = n.logistic;
      flag(pane, "connect_to_logistic_network", net.enabled);
      const name = net.platform || net.title || (net.id != null ? "#" + net.id : "");
      const status = net.enabled
        ? name
          ? tr("连接至 ", "Connected to ") + name
          : tr("有效范围内没有网络", "No network in range")
        : tr("未连接", "Not connected");
      const info = el("div", "logisticStatus");
      info.append(el("span", "", status));
      if (net.enabled && net.id != null) {
        const link = btn(
          "↗",
          () => this.native.network({ x: this.d.x, y: this.d.y }, "logistics"),
          "",
          "net-logistics"
        );
        link.setAttribute("aria-label", tr("打开已连接的网络", "Open connected network"));
        info.append(link);
      }
      pane.append(info);
      if (net.test) {
        pane.append(el("div", "conditionLabel", tr("启用条件", "Enable if")));
        this.condition(pane, net.test, !net.enabled);
      }
      body.append(pane);
      return;
    }
    const input = panel("input", tr("输入", "Input"));
    const output = panel("output", tr("输出", "Output"));
    const flags = new Map(Object.entries(n.flags || {}));
    const settings = new Map(values(n.settings).map((c) => [c.key, c]));
    const field = (pane, key, disabled = false, caption) => {
      if (!settings.has(key)) return;
      this.controls(pane, [{ ...settings.get(key), disabled, caption }], true);
      settings.delete(key);
    };
    // Keep child signals visible when their parent is off, like the in-game
    // panel. Unsupported flags and outputs are absent from this snapshot.
    const option = (pane, id, children = [], caption) => {
      if (!flags.has(id)) return;
      const on = flags.get(id);
      flags.delete(id);
      flag(pane, id, on, false, caption);
      for (const key of children) {
        if (flags.has(key)) {
          const sub = el("div", "connectionSub");
          flag(sub, key, flags.get(key), !on);
          flags.delete(key);
          pane.append(sub);
        } else field(pane, key, !on);
      }
    };
    const active = ["circuit_enable_disable", "circuit_condition_enabled", "close_signal", "open_gate"].find(
      (k) => flags.has(k)
    );
    if (active) option(input, active);
    else if (n.test) input.append(el("div", "conditionLabel", tr("启用条件", "Enable if")));
    this.condition(input, n.test, !!active && !n.flags[active]);
    for (const [id, conditions] of [
      ["enable_harvesting_condition", ["harvesting_condition"]],
      ["enable_planting_condition", ["planting_condition"]],
      ["set_input_side", ["input_left_condition", "input_right_condition"]],
      ["set_output_side", ["output_left_condition", "output_right_condition"]],
      ["set_ignore_unlisted_targets", ["ignore_unlisted_targets_condition"]],
    ]) {
      option(input, id);
      for (const key of conditions)
        if (n.extra?.[key]) {
          if (conditions.length > 1)
            input.append(el("div", "conditionLabel", label(key.includes("left") ? "left" : "right")));
          this.condition(input, n.extra[key], n.flags[id] === false);
        }
    }
    for (const id of [
      "circuit_set_recipe",
      "circuit_set_filters",
      "set_filter",
      "set_requests",
      "set_research",
      "set_priority_list",
      "send_to_train",
      "send_to_platform",
    ])
      option(input, id);
    option(input, "circuit_set_stack_size", ["circuit_stack_control_signal"]);
    option(input, "set_trains_limit", ["trains_limit_signal"]);
    option(input, "set_priority", ["priority_signal"]);
    if (flags.has("use_colors")) {
      const mode = settings.get("color_mode")?.value;
      option(input, "use_colors", ["color_mode"]);
      if (mode === "components")
        for (const [key, caption] of [
          ["red_signal", tr("红", "Red")],
          ["green_signal", tr("绿", "Green")],
          ["blue_signal", tr("蓝", "Blue")],
        ])
          field(input, key, !n.flags.use_colors, caption);
      if (mode === "packed_rgb") field(input, "rgb_signal", !n.flags.use_colors, "RGB");
      for (const key of ["red_signal", "green_signal", "blue_signal", "rgb_signal"]) settings.delete(key);
    }
    option(output, "circuit_read_contents", ["include_in_crafting"]);
    option(output, "circuit_read_ingredients");
    option(output, "circuit_read_recipe_finished", ["circuit_recipe_finished_signal"]);
    option(output, "circuit_read_working", ["circuit_working_signal"]);
    option(
      output,
      "read_contents",
      ["read_contents_mode", "include_hands"],
      this.d.kind === "transport-belt" ? tr("读取传送带运载物", "Read belt contents") : undefined
    );
    option(output, "read_content", ["include_hands"]);
    option(output, "read_empty_slots", ["empty_slots_signal"]);
    option(output, "circuit_read_hand_contents", ["circuit_hand_read_mode"]);
    option(output, "circuit_read_resources", ["resource_read_mode"]);
    option(output, "read_logistics", ["read_items_mode"]);
    option(output, "read_robot_stats", [
      "available_logistic_output_signal",
      "total_logistic_output_signal",
      "available_construction_output_signal",
      "total_construction_output_signal",
      "roboport_count_output_signal",
    ]);
    option(output, "read_from_train");
    option(output, "read_stopped_train", ["stopped_train_signal"]);
    option(output, "read_trains_count", ["trains_count_signal"]);
    option(output, "read_signal", ["red_signal", "orange_signal", "green_signal", "blue_signal"]);
    option(output, "read_sensor", ["output_signal"]);
    option(output, "read_charge", ["output_signal"]);
    option(output, "read_temperature", ["temperature_signal"]);
    option(output, "read_technology_level", ["technology_level_signal"]);
    option(output, "read_launched", ["launched_signal"]);
    option(output, "read_damage_taken", ["damage_taken_signal"]);
    option(output, "read_speed", ["speed_signal"]);
    for (const id of flags.keys()) option(output, id);
    for (const key of settings.keys()) field(output, key);
    for (const pane of [input, output])
      if (pane.childElementCount > 1 || n[pane.dataset.connection]) body.append(pane);
  }
}
