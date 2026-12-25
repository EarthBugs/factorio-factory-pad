import { art } from "./atlas.js";
import { tr, btn, el, problem, values, fmt } from "./widgets.js";

const stateText = {
  arrive_signal: ["接近信号", "Approaching signal"],
  arrive_station: ["正在进站", "Arriving"],
  destination_full: ["目的地已满", "Destination full"],
  manual_control: ["手动", "Manual"],
  manual_control_stop: ["手动停车", "Stopping"],
  no_path: ["无可用路径", "No path"],
  no_schedule: ["没有时刻表", "No schedule"],
  on_the_path: ["行驶中", "En route"],
  wait_signal: ["等待信号", "Waiting at signal"],
  wait_station: ["停靠中", "At station"],
};
const waitTypes = {
  time: ["时间流逝", "Time passed"],
  inactivity: ["无活动", "Inactivity"],
  full: ["装满货物", "Full cargo"],
  empty: ["清空货物", "Empty cargo"],
  not_empty: ["有货物", "Has cargo"],
  item_count: ["物品数量", "Item count"],
  fluid_count: ["流体数量", "Fluid count"],
  circuit: ["电路条件", "Circuit"],
  passenger_present: ["有乘客", "Passenger present"],
  passenger_not_present: ["无乘客", "Passenger absent"],
  robots_inactive: ["机器人未工作", "Robots inactive"],
  fuel_full: ["燃料已满", "Fuel full"],
  fuel_item_count_all: ["所有机车的燃料", "Fuel in all locomotives"],
  fuel_item_count_any: ["任一机车的燃料", "Fuel in any locomotive"],
};
const stationTests = {
  at_station: ["位于车站", "At station"],
  not_at_station: ["不在车站", "Not at station"],
  specific_destination_full: ["指定车站已满", "Station full"],
  specific_destination_not_full: ["指定车站未满", "Station not full"],
};
const triggers = {
  ...waitTypes,
  ...stationTests,
  destination_full_or_no_path: ["目的地已满或无路可达", "Destination full or no path"],
};
const status = (t) => tr(...(stateText[t.state] || [t.state, t.state]));
const plain = (s) =>
  String(s || "")
    .replace(/\[\/?(?:color|font)(?:=[^\]]*)?\]/g, "")
    .replace(/\[(?:item|entity|fluid|virtual-signal|img)=([^\]]+)\]/g, "$1");
const position = (v) => Math.floor(v.x) + ", " + Math.floor(v.y);
const name = (r) => (r.name ? plain(r.name) : tr("临时停车", "Temporary stop") + " (" + position(r) + ")");
const rgb = ["#ee5a46", "#6aca4c", "#56a6ed", "#d282db", "#f9c549"];
const row = (...nodes) => {
  const b = el("div", "railRow");
  b.append(...nodes);
  return b;
};
const button = (key, title, fn, cls = "") => btn(title, fn, cls, key);
const select = (label, options, chosen) => {
  const field = el("select");
  field.setAttribute("aria-label", label);
  for (const [v, n] of options) field.append(new Option(n, v));
  if (chosen != null) field.value = String(chosen);
  return field;
};
const textField = (label, value = "") => {
  const input = el("input");
  input.placeholder = label;
  input.value = value;
  input.maxLength = 120;
  input.setAttribute("aria-label", label);
  return input;
};
function waitLabel(w) {
  let text = tr(...(triggers[w.type] || [w.type, w.type]));
  if (w.ticks != null) text += " " + Number((w.ticks / 60).toFixed(2)) + tr(" 秒", " s");
  if (w.condition) {
    const c = w.condition;
    text +=
      " " +
      (w.first_signal_label || c.first_signal?.name || c.name || "") +
      " " +
      (c.comparator || "") +
      " " +
      (w.second_signal_label ?? c.second_signal?.name ?? c.constant ?? "");
  }
  if (w.station) text += " " + plain(w.station);
  if (w.condition?.first_signal?.quality && w.condition.first_signal.quality !== "normal")
    text += " · " + w.condition.first_signal.quality;
  return text;
}
function waitsText(conditions) {
  return values(conditions)
    .map(
      (w, i) => (i ? (w.compare_type === "or" ? tr(" 或 ", " OR ") : tr(" 且 ", " AND ")) : "") + waitLabel(w)
    )
    .join("");
}
export class Trains {
  constructor(root, map, rpc, modal, notice, inspect) {
    Object.assign(this, { root, map, rpc, modal, notice, inspect });
    this.target = document.getElementById("trainTarget");
    this.epoch = this.seq = this.hoverSeq = 0;
    this.reset();
  }
  reset() {
    this.epoch++;
    this.seq++;
    this.hoverSeq++;
    this.aim = this.selected = this.preview = this.view = this.dialog = null;
    this.locked = this.writing = this.follow = false;
    this.live = null;
    delete this.root.dataset.train;
    clearTimeout(this.timer);
    clearTimeout(this.throttle);
    clearTimeout(this.searchTimer);
    this.target.hidden = true;
    if (this.map.active) this.map.invalidate();
  }
  sync(game, live) {
    this.enabled = live && game.pocket >= 3;
    const b = document.querySelector('[data-do="trains"]');
    b.hidden = game?.pocket < 3;
    if ((!this.enabled || game.item !== "empty") && (this.view || this.aim)) {
      if (this.view) this.modal("");
      this.reset();
    }
  }
  close() {
    if (!this.aim) this.reset();
  }
  async api(mode, params = {}) {
    return this.rpc.ask("train", { mode, gesture: this.selected?.id, gui: this.selected?.token, ...params });
  }
  hit(pos) {
    if (!this.enabled || this.aim || this.writing) return false;
    const px = this.map.camera.px;
    const list = (this.map.traffic || []).filter((t) => {
      if (t.kind !== "train" && t.kind !== "locomotive") return false;
      const a = (t.angle || 0) * 2 * Math.PI,
        dx = pos.x - t.x,
        dy = pos.y - t.y;
      return (
        Math.abs(dx * Math.cos(a) + dy * Math.sin(a)) <= Math.max(1, 8 / px) &&
        Math.abs(dx * Math.sin(a) - dy * Math.cos(a)) <= Math.max(2.9, 8 / px)
      );
    });
    if (!list.length) return false;
    const d = (t) => Math.hypot(pos.x - t.x, pos.y - t.y);
    this.open(list.sort((a, b) => d(a) - d(b))[0].id);
    return true;
  }
  open(id = null) {
    if (!this.enabled) return;
    this.reset();
    this.view = id ? "read" : "list";
    this.modal("trains");
    const title = el("div", "heading");
    this.title = el("h2", "", tr("列车", "Trains"));
    title.append(
      art("locomotive"),
      this.title,
      button("railList", "☰", () => this.open()),
      button("railClose", "×", () => this.modal(""), "closeStation")
    );
    title.lastChild.setAttribute("aria-label", tr("关闭", "Close"));
    this.tools = el("div", "railTools");
    this.body = el("div", "worldRows railBody", tr("读取中…", "Loading…"));
    this.root.replaceChildren(title, this.tools, this.body);
    this.page = 0;
    if (id) this.read(id);
    else this.browse("list");
  }
  async read(id, auto = false) {
    const seq = ++this.seq;
    clearTimeout(this.timer);
    try {
      const r = await this.api("read", { gesture: id, page: this.page });
      if (seq !== this.seq || !this.view) return;
      const refresh = !auto || this.selected?.token !== r.token || this.selected?.current !== r.current;
      this.selected = r;
      this.page = r.page;
      if (this.follow && !this.aim) this.locate(r);
      this.map.invalidate();
      if (refresh || !this.live) this.detail();
      else this.liveStatus();
    } catch (e) {
      if (seq !== this.seq) return;
      if (!auto) this.body.textContent = problem(e.message);
      if (e.message === "train-gone") {
        this.notice(problem(e.message));
        this.open();
        return;
      }
    } finally {
      if (seq === this.seq && this.view === "read") this.poll();
    }
  }
  poll() {
    clearTimeout(this.timer);
    this.timer = setTimeout(
      () => {
        if (this.view !== "read" || !this.selected || this.writing || this.aim) return;
        if (
          this.dialog ||
          this.root.matches(":active") ||
          this.root.closest(".pulling") ||
          (this.root.contains(document.activeElement) && document.activeElement.matches("input,select"))
        )
          this.poll();
        else this.read(this.selected.id, true);
      },
      this.follow ? 300 : 850
    );
  }
  locate(v) {
    const c = this.map.camera;
    if (!c) return;
    const panel = this.root.parentElement;
    // Center in the remaining portion of the map when a drawer covers one side.
    const side = panel.classList.contains("side"),
      box = panel.getBoundingClientRect();
    const dx = side ? Math.max(0, innerWidth - box.left) : 0,
      dy = side ? 0 : Math.max(0, innerHeight - box.top);
    const x = v.x + dx / (2 * c.px),
      y = v.y + dy / (2 * c.px);
    if (Math.abs(x - c.x) + Math.abs(y - c.y) > 0.06) this.map.center({ x, y });
  }
  browse(mode, rule = null) {
    clearTimeout(this.searchTimer);
    clearTimeout(this.timer);
    const chooser = !!this.selected;
    this.view = mode;
    this.dialog = null;
    this.title.textContent = mode === "list" ? tr("列车", "Trains") : tr("车站", "Train stops");
    const search = textField(tr("搜索车站、列车或分组", "Search stops, trains or groups"));
    search.type = "search";
    let page = 0;
    const pages = el("div", "railRow");
    const go = async () => {
      const seq = ++this.seq;
      try {
        const r = await this.api(mode, { id: search.value.trim(), page });
        if (seq !== this.seq) return;
        pages.replaceChildren(
          ...this.pages(
            page,
            r.last,
            (n) => {
              page = n;
              go();
            },
            r.total
          )
        );
        this.body.replaceChildren();
        this.body.scrollTop = 0;
        if (!r.total) this.body.append(el("p", "fine", tr("没有匹配的结果", "No matches")));
        for (const t of values(r.rows)) {
          const train = mode === "list";
          const b = button(
            train ? "openTrain" : "chooseStop",
            "",
            () => {
              if (train) {
                this.open(t.id);
                this.locate(t);
              } else if (rule) rule(t);
              else if (chooser) this.write("add", { id: t.name, button: t.id });
              else {
                this.modal("");
                this.map.center(t);
                this.inspect(t);
              }
            },
            "railEntry"
          );
          const info = el("span");
          info.append(
            el(
              "strong",
              "",
              train ? "#" + t.id + "  " + (plain(t.group) || tr("未分组", "Ungrouped")) : plain(t.name)
            ),
            el(
              "small",
              "",
              train
                ? [status(t), plain(t.station || t.destination), t.speed + " km/h"]
                    .filter(Boolean)
                    .join(" · ")
                : position(t) +
                    "  ·  " +
                    (t.connected
                      ? t.count + " / " + (t.limit >= 4294967295 ? "∞" : t.limit)
                      : tr("未连接铁路", "Not connected"))
            )
          );
          b.append(
            art(train ? t.icon : "train-stop"),
            info,
            el("b", "", train ? t.length + tr(" 节", " cars") : chooser ? "+" : "⌖")
          );
          this.body.append(b);
        }
      } catch (e) {
        if (this.seq === seq) this.body.textContent = problem(e.message);
      }
    };
    search.oninput = () => {
      clearTimeout(this.searchTimer);
      page = 0;
      this.seq++;
      this.searchTimer = setTimeout(go, 220);
    };
    const tabs = chooser
      ? button("returnTrain", tr("返回", "Back"), () => this.open(this.selected.id))
      : button("swapList", mode === "list" ? tr("车站", "Stations") : tr("列车", "Trains"), () =>
          this.browse(mode === "list" ? "stops" : "list")
        );
    this.tools.replaceChildren(row(tabs, search), pages);
    void go();
  }
  pages(page, last, go, total) {
    const prev = button("prev", "‹", () => go(page - 1)),
      next = button("next", "›", () => go(page + 1));
    prev.disabled = !page;
    next.disabled = last;
    return [
      prev,
      el("small", "", tr("第 ", "Page ") + (page + 1) + " · " + total + tr(" 项", " results")),
      next,
    ];
  }
  liveStatus() {
    const t = this.selected;
    this.live.textContent = [
      status(t),
      plain(t.station || t.destination),
      t.speed + " km/h",
      t.remaining != null ? t.remaining + " m" : "",
    ]
      .filter(Boolean)
      .join("  ·  ");
    this.live.classList.toggle("warn", t.state === "no_path" || t.state === "destination_full");
    this.cargo.replaceChildren();
    for (const v of values(t.cargo)) {
      const tile = el("div", "railCargo");
      tile.title = v.id + (v.quality && v.quality !== "normal" ? " · " + v.quality : "");
      tile.append(art(v.id, v.fluid ? "fluid" : "item"), el("b", "", fmt(v.count)));
      this.cargo.append(tile);
    }
  }
  detail() {
    const t = this.selected,
      top = this.body.scrollTop;
    this.view = "read";
    this.dialog = null;
    this.title.textContent = tr("列车 #", "Train #") + t.id;
    this.root.dataset.train = t.id;
    this.live = el("div", "railStatus");
    this.cargo = el("div", "railCargoRow");
    this.liveStatus();
    const manual = button(
      "manual",
      tr("手动", "Manual"),
      () => this.write("manual", { steps: 1 }),
      t.manual ? "accent" : ""
    );
    const auto = button(
      "auto",
      tr("自动", "Automatic"),
      () => this.write("manual", { steps: 0 }),
      !t.manual ? "good" : ""
    );
    manual.disabled = t.manual;
    auto.disabled = !t.manual;
    const nav = button(
      "follow",
      tr("跟随", "Follow"),
      () => {
        this.follow = !this.follow;
        if (this.follow) this.locate(this.selected);
        nav.classList.toggle("accent", this.follow);
      },
      this.follow ? "accent" : ""
    );
    this.tools.replaceChildren(
      this.live,
      row(
        manual,
        auto,
        nav,
        button("route", tr("临时停车", "Temporary stop"), () => this.startAim("dispatch"), "railBlue")
      )
    );
    const cars = el("div", "railCars");
    for (const [i, v] of values(t.cars).entries()) {
      const b = button("car", "", () => {
        const car = this.selected.cars[i];
        this.modal("");
        this.inspect(car);
      });
      b.title = tr("打开车厢或燃料", "Open wagon or fuel");
      b.append(art(v.name), el("small", "", v.engine ? (v.reverse ? "◀" : "▶") : String(i + 1)));
      if (v.engine && !v.fuel) b.classList.add("unfuelled");
      cars.append(b);
    }
    const group = button("group", plain(t.group) || tr("未分组", "Ungrouped"), () => this.group());
    const head = el("section", "railSection");
    head.append(row(el("strong", "", tr("列车组", "Train group")), group), cars, this.cargo);
    this.body.replaceChildren(head);
    const schedule = el("section", "railSection");
    schedule.append(el("h3", "", tr("时刻表", "Schedule")));
    if (t.group)
      schedule.append(
        el("p", "fine", tr("修改时刻表会影响同组列车。", "Schedule edits affect all trains in this group."))
      );
    if (t.total > 12)
      schedule.append(
        row(
          ...this.pages(
            t.page,
            (t.page + 1) * 12 >= t.total,
            (n) => {
              this.page = n;
              this.body.scrollTop = 0;
              this.read(t.id);
            },
            t.total
          )
        )
      );
    for (const v of values(t.records)) {
      const b = el("div", "railRecord" + (v.index === t.current ? " current" : ""));
      const move = button("go", "▶", () => this.write("go", { button: v.index }), "good");
      move.title = tr("前往此站", "Go to station");
      const label = el("strong", "railName", name(v));
      label.title = label.textContent;
      b.append(
        row(
          move,
          label,
          button("editRecord", "⋯", () => this.record(v))
        )
      );
      if (v.temp || v.interrupt)
        b.append(
          el("small", "railTemp", v.interrupt ? tr("由中断添加", "Interrupt") : tr("临时", "Temporary"))
        );
      for (const [i, w] of values(v.wait).entries()) {
        const line = button("editWait", "", () => this.wait(v, i, w), "railWait");
        if (i) line.append(el("b", "", w.compare_type === "or" ? tr("或", "OR") : tr("且", "AND")));
        if (w.condition?.first_signal)
          line.append(art(w.condition.first_signal.name, w.condition.first_signal.type));
        line.append(el("span", "", waitLabel(w)));
        b.append(line);
      }
      if (v.waitCount)
        b.append(el("small", "", tr("条件过多，请在游戏内查看", "Too many conditions. View in game.")));
      else
        b.append(
          button(
            "addWait",
            tr("＋ 添加等待条件", "＋ Add wait condition"),
            () => this.wait(v, values(v.wait).length),
            "railAdd"
          )
        );
      schedule.append(b);
    }
    schedule.append(
      row(
        button("addStop", tr("＋ 添加车站", "＋ Add station"), () => this.browse("stops")),
        button("mapStop", tr("地图选站", "Pick on map"), () => this.startAim("append"))
      )
    );
    this.body.append(schedule);
    const rules = el("section", "railSection");
    rules.append(el("h3", "", tr("中断", "Interrupts") + " · " + t.interruptCount));
    for (const [i, v] of values(t.rules).entries()) {
      const r = el("div", "railRecord");
      r.append(
        row(
          el("strong", "railName", plain(v.name)),
          button("editRule", tr("编辑", "Edit"), () => this.editRule(i + 1)),
          button("activate", tr("触发", "Trigger"), () => this.write("activate", { button: i + 1 }))
        ),
        el(
          "p",
          "fine",
          waitsText(v.conditions) +
            " → " +
            values(v.targets)
              .map((a) => plain(a.name) + " " + waitsText(a.wait))
              .join(" → ")
        )
      );
      const actions = row();
      for (const by of [-1, 1])
        if (i + by >= 0 && i + by < t.interruptCount)
          actions.append(
            button("moveRule", by === -1 ? "↑" : "↓", () =>
              this.write("move-rule", { button: i + 1, steps: i + by + 1 })
            )
          );
      actions.append(
        button(
          "dropRule",
          tr("移除", "Remove"),
          () =>
            this.confirm(tr("从列车移除此中断？", "Remove this interrupt?"), () =>
              this.write("drop-rule", { button: i + 1 })
            ),
          "danger"
        )
      );
      r.append(actions);
      rules.append(r);
    }
    if (t.interruptCount > values(t.rules).length)
      rules.append(el("p", "fine", tr("其余中断请在游戏内查看", "Open the game for remaining interrupts.")));
    rules.append(
      button("newRule", tr("＋ 添加中断", "＋ Add interrupt"), () =>
        this.browse("stops", (stop) => this.rule(stop))
      )
    );
    this.body.append(
      rules,
      el(
        "p",
        "fine",
        tr(
          "点车厢查看燃料或货物。Ctrl + 单击铁轨临时停车，Shift + 单击车站加入时刻表。",
          "Select a car for fuel or inventory. Ctrl-click a rail for a temporary stop. Shift-click a station to add it."
        )
      )
    );
    this.body.scrollTop = top;
  }
  form(label) {
    clearTimeout(this.searchTimer);
    clearTimeout(this.timer);
    this.seq++;
    this.dialog = el("section", "railSection railForm");
    this.tools.replaceChildren(
      row(
        button("back", tr("返回", "Back"), () => this.open(this.selected.id)),
        el("strong", "", label)
      )
    );
    this.body.replaceChildren(this.dialog);
    this.body.scrollTop = 0;
    return this.dialog;
  }
  confirm(label, fn) {
    const f = this.form(tr("确认更改", "Review change"));
    f.append(
      el("p", "", label),
      row(
        button("cancel", tr("取消", "Cancel"), () => this.open(this.selected.id)),
        button("commit", tr("确认", "Confirm"), fn, "good")
      )
    );
  }
  group() {
    const f = this.form(tr("列车组", "Train group"));
    const input = textField(tr("输入组名，留空解除分组", "Name, empty to leave"), this.selected.group);
    f.append(
      input,
      el(
        "p",
        "fine",
        tr(
          "加入已有组会用该组时刻表替换本车时刻表。留空退出组。",
          "Joining an existing group replaces this schedule. Clear the name to leave."
        )
      ),
      button(
        "applyGroup",
        tr("确认分组", "Apply group"),
        () => this.write("group", { id: input.value.trim(), down: true }),
        "good"
      )
    );
  }
  record(v) {
    const f = this.form(name(v));
    for (const n of [-1, 1])
      if (v.index + n > 0 && v.index + n <= this.selected.total)
        f.append(
          button(n < 0 ? "up" : "down", n < 0 ? tr("↑ 上移", "↑ Move up") : tr("↓ 下移", "↓ Move down"), () =>
            this.write("move", { button: v.index, steps: v.index + n })
          )
        );
    f.append(
      button(
        "unload",
        v.unload ? tr("允许卸货  ✓", "Allow unloading ✓") : tr("允许卸货  ○", "Allow unloading ○"),
        () => this.write("unload", { button: v.index })
      ),
      button(
        "removeStop",
        tr("移除此站", "Remove stop"),
        () => this.write("remove", { button: v.index }),
        "danger"
      )
    );
  }
  rule(stop) {
    const f = this.form(tr("添加中断", "Add interrupt"));
    const input = textField(tr("新中断名称", "New interrupt name"));
    const type = select(
      tr("条件", "Condition"),
      [
        "empty",
        "full",
        "not_empty",
        "fuel_full",
        "passenger_present",
        "passenger_not_present",
        "robots_inactive",
      ].map((k) => [k, tr(...waitTypes[k])])
    );
    f.append(
      input,
      type,
      el(
        "p",
        "",
        tr("满足条件时前往 ", "When triggered, go to ") +
          plain(stop.name) +
          tr("，无活动 5 秒后离开。", " and wait for 5 s of inactivity.")
      ),
      button(
        "saveRule",
        tr("添加", "Add"),
        () => {
          if (input.value.trim())
            this.write("new-rule", { button: stop.id, id: input.value.trim(), code: type.value });
        },
        "good"
      )
    );
  }
  editRule(index) {
    const rule = values(this.selected.rules)[index - 1];
    if (!rule) return;
    const f = this.form(plain(rule.name));
    const edit = (mode, args = {}) => this.write("rule-" + mode, { button: index, ...args });
    f.append(
      button(
        "inside",
        tr("允许在其他中断内触发", "Allow inside another interrupt") + (rule.inside ? " ✓" : " ○"),
        () => edit("inside"),
        rule.inside ? "accent" : ""
      )
    );
    const section = (title, wait, page) => {
      const block = el("div", "railRecord");
      block.append(el("h3", "", title));
      const v = { index, name: title, wait, rule: true, page };
      for (const [i, w] of values(wait).entries()) {
        const prefix = i ? (w.compare_type === "or" ? tr("或 ", "OR ") : tr("且 ", "AND ")) : "";
        block.append(button("editRuleWait", prefix + waitLabel(w), () => this.wait(v, i, w), "railWait"));
      }
      block.append(
        button(
          "addRuleWait",
          page ? tr("＋ 添加等待条件", "＋ Add wait condition") : tr("＋ 添加触发条件", "＋ Add trigger"),
          () => this.wait(v, values(wait).length),
          "railAdd"
        )
      );
      f.append(block);
      return block;
    };
    section(tr("触发条件", "Triggers"), rule.conditions, 0);
    const stops = values(rule.targets);
    for (const [i, stop] of stops.entries()) {
      const page = i + 1;
      const block = section("→ " + plain(stop.name), stop.wait, page);
      if (stops.length > 1) {
        const controls = row();
        for (const n of [-1, 1])
          if (stops[i + n])
            controls.append(
              button("moveTarget", n < 0 ? "↑" : "↓", () => edit("move-stop", { page, steps: page + n }))
            );
        controls.append(
          button("removeTarget", tr("移除此站", "Remove stop"), () => edit("remove-stop", { page }), "danger")
        );
        block.append(controls);
      }
    }
    f.append(
      button("ruleTarget", tr("＋ 添加目标车站", "＋ Add destination"), () =>
        this.browse("stops", (s) => edit("add-stop", { steps: s.id, id: s.name }))
      )
    );
  }
  wait(v, i, old) {
    const f = this.form(name(v));
    const trigger = v.rule && !v.page,
      types = trigger ? triggers : waitTypes;
    const unsupported =
      old &&
      (!types[old.type] ||
        old.condition?.second_signal ||
        (old.condition?.first_signal?.quality &&
          old.condition.first_signal.quality !== "normal" &&
          old.condition.first_signal.type !== "item"));
    if (!unsupported) {
      const type = select(
        trigger ? tr("触发条件", "Trigger") : tr("等待条件", "Wait condition"),
        Object.entries(types).map(([k, t]) => [k, tr(...t)]),
        old?.type
      );
      const compare = select(
        tr("与上条条件的关系", "Join"),
        [
          [0, tr("且", "AND")],
          [1, tr("或", "OR")],
        ],
        old?.compare_type === "or" ? 1 : 0
      );
      if (i) f.append(compare);
      const inputs = el("div", "railForm");
      const save = button("saveWait", tr("确认", "Apply"), () => {}, "good");
      let editing = 0;
      const change = () => {
        const update = ++editing;
        inputs.replaceChildren();
        const code = type.value,
          timed = ["time", "inactivity"].includes(code);
        const signal = [
          "item_count",
          "fluid_count",
          "circuit",
          "fuel_item_count_all",
          "fuel_item_count_any",
        ].includes(code);
        const fields = { button: v.index, ax: i + 1, code, page: v.page };
        const value = textField(
          timed ? tr("秒", "Seconds") : tr("数量", "Count"),
          timed
            ? old?.ticks != null
              ? old.ticks / 60
              : code === "time"
                ? 30
                : 5
            : (old?.condition?.constant ?? 0)
        );
        value.type = "number";
        value.inputMode = timed ? "decimal" : "numeric";
        let kind, choice, op, quality;
        save.disabled = false;
        if (stationTests[code]) {
          save.disabled = true;
          const choose = button(
            "conditionStation",
            plain(old?.station) || tr("选择车站", "Choose station"),
            () => {}
          );
          if (old?.station) {
            fields.id = old.station;
            save.disabled = false;
          }
          choose.onclick = () => {
            const previousTools = [...this.tools.childNodes];
            this.browse("stops", (s) => {
              this.seq++;
              clearTimeout(this.searchTimer);
              this.view = "read";
              this.dialog = f;
              this.tools.replaceChildren(...previousTools);
              this.body.replaceChildren(f);
              fields.id = s.name;
              choose.textContent = plain(s.name);
              save.disabled = false;
            });
          };
          inputs.append(choose);
        } else if (signal) {
          const orig = old?.condition?.first_signal;
          const kinds =
            code === "circuit" ? ["item", "fluid", "virtual"] : [code === "fluid_count" ? "fluid" : "item"];
          kind = select(
            tr("类型", "Type"),
            kinds.map((k) => [
              k,
              { item: tr("物品", "Items"), fluid: tr("流体", "Fluids"), virtual: tr("虚拟信号", "Signals") }[
                k
              ],
            ]),
            kinds.includes(orig?.type) ? orig.type : kinds[0]
          );
          choice = select(tr("选择信号", "Signal"), []);
          quality = select(tr("品质", "Quality"), []);
          quality.hidden = true;
          op = select(
            tr("比较", "Comparator"),
            ["<", "≤", "=", "≠", "≥", ">"].map((k) => [k, k]),
            old?.condition?.comparator || ">"
          );
          const load = async () => {
            const k = kind.value;
            save.disabled = true;
            choice.replaceChildren();
            quality.replaceChildren();
            quality.hidden = true;
            try {
              for (let page = 0; page <= 512; page++) {
                let data = await this.api("choices", { code: k, page });
                if (data.waiting) data = await this.api("choices", { code: k, page });
                if (k !== kind.value || editing !== update || !f.isConnected || this.dialog !== f) return;
                if (!page && k === "item") {
                  for (const q of values(data.qualities).sort((a, b) => a.level - b.level))
                    quality.append(new Option(q.label, q.id, false, q.id === (orig?.quality || "normal")));
                  quality.hidden = quality.length <= 1;
                }
                for (const a of values(data.rows))
                  choice.append(new Option(a.label, a.id, false, a.id === orig?.name));
                save.disabled = !choice.value;
                if (data.last) break;
              }
            } catch (e) {
              this.notice(problem(e.message));
            }
          };
          kind.onchange = load;
          inputs.append(kind, choice, quality, row(op, value));
          void load();
        } else if (timed) inputs.append(row(value, el("span", "", tr("秒", "seconds"))));
        save.onclick = () => {
          if (timed || signal) {
            const n = timed ? Math.round(value.valueAsNumber * 60) : value.valueAsNumber;
            if (!Number.isInteger(n) || n < (timed ? 1 : -2147483648) || n > 2147483647) {
              this.notice(tr("请检查数量或时间", "Check the count or time"));
              return;
            }
            fields.steps = n;
          }
          if (signal) fields.id = [kind.value, choice.value, op.value, quality.value || "normal"].join("|");
          this.write(v.rule ? "rule-wait" : "wait", { ...fields, ay: Number(compare.value) });
        };
      };
      type.onchange = change;
      f.append(type, inputs, save);
      change();
    } else
      f.append(
        el("p", "", waitLabel(old)),
        el(
          "p",
          "fine",
          tr("此条件保留原值，请在游戏内编辑。", "This condition is preserved. Edit it in game.")
        )
      );
    if (old && !v.rule) {
      const moves = row();
      for (const n of [-1, 1])
        if (values(v.wait)[i + n])
          moves.append(
            button("moveWait", n < 0 ? tr("↑ 上移", "↑ Move up") : tr("↓ 下移", "↓ Move down"), () =>
              this.write("move-wait", { button: v.index, ax: i + 1, steps: i + n + 1 })
            )
          );
      if (moves.children.length) f.append(moves);
    }
    if (old && !(trigger && values(v.wait).length === 1))
      f.append(
        button(
          "deleteWait",
          tr("移除条件", "Remove condition"),
          () =>
            this.write(v.rule ? "rule-remove-wait" : "remove-wait", {
              button: v.index,
              ax: i + 1,
              page: v.page,
            }),
          "danger"
        )
      );
  }
  async write(mode, args = {}) {
    const t = this.selected;
    if (!t || this.writing) return;
    if (mode.startsWith("rule-") && !args.down) {
      const rule = values(t.rules)[args.button - 1];
      this.confirm(
        tr("更改中断「", "Change interrupt “") +
          plain(rule?.name) +
          tr("」？其他使用该中断的列车也会受影响。", "”? This affects all trains using this interrupt."),
        () => this.write(mode, { ...args, down: true })
      );
      return;
    }
    if (t.group && !args.down && !["manual", "dispatch", "go", "activate"].includes(mode)) {
      if (this.aim) this.restore();
      this.confirm(
        tr("也会修改同组所有列车的时刻表。继续？", "Edit the schedule for every train in this group?"),
        () => this.write(mode, { ...args, down: true })
      );
      return;
    }
    this.writing = true;
    const epoch = this.epoch;
    this.seq++;
    clearTimeout(this.timer);
    try {
      await this.api(mode, args);
      if (epoch !== this.epoch) return;
      if (this.aim) this.restore();
      this.view = "read";
      this.preview = null;
      this.dialog = null;
      if (mode === "add" || mode === "append") this.page = Math.floor(t.total / 12);
      if (mode === "dispatch")
        this.notice(tr("已添加临时停车点 · 等待 5 秒", "Temporary stop added · Wait 5 s"));
      await this.read(t.id);
      if (this.epoch === epoch && mode.startsWith("rule-") && this.view === "read")
        this.editRule(args.button);
    } catch (e) {
      if (this.epoch !== epoch) return;
      this.notice(problem(e.message));
      if (["train-stale", "train-gone", "changed", "timeout"].includes(e.message)) this.open(t.id);
      else if (this.aim) this.showTarget();
      else if (this.view === "read") this.poll();
    } finally {
      if (this.epoch === epoch) this.writing = false;
    }
  }
  startAim(mode) {
    if (!this.selected || this.writing) return;
    clearTimeout(this.timer);
    clearTimeout(this.throttle);
    this.seq++;
    this.hoverSeq++;
    this.aim = mode;
    this.follow = this.locked = false;
    this.preview = null;
    this.modal("");
    this.view = null;
    this.showTarget();
  }
  restore() {
    this.aim = null;
    this.target.hidden = true;
    this.view = "read";
    this.modal("trains");
  }
  back() {
    const id = this.selected?.id;
    this.open(id);
  }
  showTarget(message) {
    this.target.hidden = false;
    const temp = this.aim === "dispatch",
      a = this.preview;
    const text =
      message ||
      (!a
        ? temp
          ? tr("点铁轨预览路线", "Tap a rail to preview")
          : tr("点车站加入时刻表", "Select a station")
        : temp && !a.reachable
          ? tr("无可用路径", "No path")
          : name(a));
    const confirm = button(
      "sendTrain",
      temp ? tr("发车", "Go") : tr("添加", "Add"),
      () => this.write(this.aim, { button: a.ticket }),
      "good"
    );
    confirm.disabled = !a || (temp && !a.reachable) || this.writing;
    this.target.replaceChildren(
      el("span", "", text),
      confirm,
      button("cancelRoute", tr("返回", "Back"), () => this.back())
    );
    this.map.invalidate();
  }
  shortcut(pos, temp) {
    if (!this.selected || this.writing || this.dialog) return;
    this.startAim(temp ? "dispatch" : "append");
    void this.select(pos, true);
  }
  hover(pos) {
    if (this.writing || this.dialog || (this.aim && this.locked)) return;
    clearTimeout(this.throttle);
    this.throttle = setTimeout(() => this.select(pos, false, true), 140);
  }
  unhover() {
    if (this.aim || !this.selected) return;
    clearTimeout(this.throttle);
    this.hoverSeq++;
    this.preview = null;
    this.map.invalidate();
  }
  async select(pos, send = false, hover = false) {
    if (!this.selected || this.writing) return;
    clearTimeout(this.throttle);
    const seq = ++this.hoverSeq;
    this.locked = !hover;
    this.preview = null;
    if (this.aim) this.showTarget(tr("正在检查路线…", "Checking route…"));
    try {
      const r = await this.api("path", {
        x: pos.x,
        y: pos.y,
        scale: 10 / this.map.camera.px,
        code: this.aim === "append" ? "stop" : "any",
      });
      if (seq !== this.hoverSeq) return;
      this.preview = r;
      if (this.aim) this.showTarget();
      this.map.invalidate();
      if (send && (this.aim === "append" || r.reachable)) await this.write(this.aim, { button: r.ticket });
    } catch (e) {
      if (seq !== this.hoverSeq) return;
      if (this.aim) this.showTarget(problem(e.message));
      if (e.message === "train-stale") {
        this.notice(problem(e.message));
        this.back();
      }
    }
  }
  paint() {
    const map = this.map,
      g = map.g,
      px = map.camera.px;
    if (!map.near) {
      for (const t of map.traffic || []) {
        if (t.original) continue;
        const a = map.pixel(t.x, t.y);
        g.save();
        g.translate(a.x, a.y);
        g.lineWidth = 1.7;
        g.strokeStyle = "#201911";
        if (t.kind === "stop") {
          g.fillStyle = "#ffa32a";
          g.fillRect(-4, -4, 8, 8);
          g.strokeRect(-4, -4, 8, 8);
        } else {
          g.rotate((t.angle || 0) * 2 * Math.PI);
          const k = Math.max(3.2, px * 0.9);
          g.fillStyle = "#ff5650";
          g.fillRect(-k, -2 * k, k * 2, k * 4);
          g.strokeRect(-k, -2 * k, k * 2, k * 4);
          g.fillStyle = "#fff4a1";
          g.fillRect(-k, -2 * k, k * 2, k * 0.9);
        }
        g.restore();
      }
    }
    const t = this.selected;
    if (!t) return;
    g.save();
    const route = this.preview || t;
    const line = values(route.track);
    if (line.length) {
      g.beginPath();
      for (const [x, y] of line) {
        const a = map.pixel(x, y);
        g.lineTo(a.x, a.y);
      }
      g.strokeStyle = "#1e1c16bb";
      g.lineWidth = 6;
      g.stroke();
      g.strokeStyle = this.preview ? "#70fa8d" : "#ffe279";
      g.lineWidth = 3;
      g.stroke();
    }
    for (const [i, c] of values(t.cars).entries()) {
      const a = map.pixel(c.x, c.y);
      g.save();
      g.translate(a.x, a.y);
      g.rotate(c.dir * 2 * Math.PI);
      const k = Math.max(px, 2);
      g.strokeStyle = i ? "#ffd54b" : "#fff3ac";
      g.lineWidth = 2;
      g.strokeRect(-1.1 * k, -3.1 * k, 2.2 * k, 6.2 * k);
      g.restore();
    }
    if (this.preview) {
      const { x, y } = map.pixel(route.x, route.y);
      g.fillStyle = route.reachable ? rgb[1] : rgb[0];
      g.strokeStyle = "#231d1a";
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x - 10, y - 16);
      g.lineTo(x + 10, y - 16);
      g.closePath();
      g.fill();
      g.stroke();
    }
    g.restore();
  }
}
