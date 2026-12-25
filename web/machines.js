// Coherent machine sections are also the units of landscape layout. Nothing
// here depends on how many headings an entity or an installed mod provides.
import { art } from "./atlas.js";
import { tr, values, label, el, btn, fmt } from "./widgets.js";
export function caption(title) {
  const h = el("h3", "panelTitle");
  h.append(el("span", "", title), el("span", "ribs"));
  return h;
}
function titled(node, title) {
  node.title = title;
  node.setAttribute("aria-label", title);
  return node;
}
export function slotState(button, state) {
  if (!state) return;
  const messages = {
    coming: ["运输中", "On the way"],
    waiting: ["等待配送", "Waiting for delivery"],
    take: ["等待取走", "Awaiting pickup"],
    offline: ["不在网络范围内", "Outside network coverage"],
    robots: ["没有物流机器人", "No logistic robots"],
    builders: ["没有建设机器人", "No construction robots"],
    short: ["供应不足", "Insufficient supply"],
    ingredient: ["原料不足", "Not enough ingredients"],
    full: ["产物已满", "Output full"],
  };
  if (!messages[state]) return;
  button.dataset.state = state;
  button.dataset.tone = ["coming", "waiting", "take", "full"].includes(state) ? "yellow" : "red";
  titled(button, button.title + " · " + tr(...messages[state]));
}
function check(ui, text, value, onClick, op, disabled = false) {
  const b = ui.check(text, value, onClick, disabled);
  if (op) b.dataset.op = op;
  return b;
}
function radio(title, on, edit, disabled = false) {
  const b = btn(title, edit, "nativeRadio");
  b.setAttribute("role", "radio");
  b.setAttribute("aria-checked", String(on));
  b.disabled = disabled;
  return b;
}
export function radioOptions(body, c, edit) {
  const line = el("div", "nativeOptions");
  line.setAttribute("role", "radiogroup");
  line.setAttribute("aria-label", c.caption || label(c.key));
  line.dataset.setting = c.key;
  for (const opt of c.key === "circuit_hand_read_mode"
    ? ["pulse", "hold"].filter((s) => c.options.includes(s))
    : c.options) {
    const text =
      c.key === "circuit_hand_read_mode"
        ? opt === "pulse"
          ? tr("脉冲信号", "Pulse")
          : tr("持续信号", "Hold")
        : label(opt);
    line.append(radio(text, opt === c.value, () => edit(opt), c.disabled));
  }
  body.append(line);
}
export function armOptions(ui, body, d) {
  const list = values(d.device.controls),
    filters = list.filter((c) => c.key === "filter");
  const get = (k) => list.find((c) => c.key === k);
  const set = (mode, fields) => ui.cmd("device", { mode, ...fields });
  const hand = el("div", "armHand");
  if (values(d.device.contents).length) ui.currentContents(hand, d.device);
  else {
    const slot = el("span", "emptyHand");
    slot.append(art(d.id, d.kind));
    hand.append(slot, el("span", "", tr("未抓取物品", "Empty hand")));
  }
  body.append(hand);
  const use = get("use_filters"),
    mode = get("inserter_filter_mode");
  const automatic = d.network?.flags?.circuit_set_filters;
  if (use || filters.length) {
    const row = el("div", "armLine filterControls");
    const left = el("div", "filterMode");
    if (use)
      left.append(
        check(
          ui,
          tr("启用筛选器", "Use filters"),
          use.value,
          (down) => set(use.key, { down }),
          "arm-filters",
          automatic
        )
      );
    if (mode) {
      const black = mode.value === "blacklist";
      const b = btn("", () => set(mode.key, { code: black ? "whitelist" : "blacklist" }), "filterRocker");
      b.dataset.setting = mode.key;
      b.setAttribute("role", "switch");
      b.setAttribute("aria-checked", String(black));
      b.setAttribute("aria-label", label(mode.key));
      b.append(
        el("span", !black ? "on" : "", tr("白名单", "Whitelist")),
        el("i", "rocker"),
        el("span", black ? "on" : "", tr("黑名单", "Blacklist"))
      );
      b.disabled = automatic || (!!use && !use.value);
      left.append(b);
    }
    const cells = el("div", "filterSlots");
    for (const f of filters) {
      const select = () => ui.choose("supply", null, (it) => set("filter", { button: f.index, id: it.id }));
      const clear = () => {
        ui.filterIndex = null;
        set("filter", { button: f.index });
      };
      const b = titled(
        btn(
          "",
          () => {
            if (!f.value) return select();
            ui.filterIndex = ui.filterIndex === f.index ? null : f.index;
            ui.render();
          },
          "insetSlot"
        ),
        label("filter") + " " + f.index + " " + (f.value?.name || "")
      );
      b.dataset.filter = f.index;
      b.disabled = !!automatic || (!!use && !use.value);
      if (f.value) b.append(art(f.value.id));
      if (f.value && ui.filterIndex === f.index && !b.disabled) {
        const editor = el("div", "filterChoice");
        editor.append(
          el("b", "", f.value.name || f.value.id),
          btn(tr("更换", "Change"), () => {
            ui.filterIndex = null;
            select();
          }),
          btn(tr("清除", "Clear"), clear, "warn")
        );
        row.append(editor);
      }
      cells.append(b);
    }
    row.prepend(left, cells);
    if (automatic) row.append(el("small", "fine", tr("筛选器由信号控制", "Filters set by circuit")));
    body.append(row);
  }
  const count = get("inserter_stack_size_override");
  if (count) {
    const row = el("div", "armLine stackControl");
    row.dataset.setting = count.key;
    const byWire = d.network?.flags?.circuit_set_stack_size;
    const max = count.max,
      on = count.value > 0;
    const send = (v) => set(count.key, { steps: v });
    const input = el("input"),
      slider = el("input");
    const title = tr("自定义抓取数量", "Override stack size");
    const toggle = check(ui, title, on, (v) => send(v ? max : 0), "arm-count", byWire);
    slider.type = "range";
    input.type = "number";
    input.inputMode = "numeric";
    for (const ctrl of [input, slider]) {
      ctrl.min = 1;
      ctrl.max = max;
      ctrl.step = 1;
      ctrl.value = count.value || max;
      ctrl.disabled = byWire || !on;
      ctrl.setAttribute("aria-label", title + " (1–" + max + ")");
      ctrl.onchange = () => {
        const v = Number(ctrl.value);
        if (Number.isInteger(v) && v >= 1 && v <= max) send(v);
        else {
          ctrl.value = count.value || max;
          ui.notice(tr("有效范围 ", "Valid range ") + "1–" + max);
        }
      };
    }
    slider.oninput = () => (input.value = slider.value);
    input.onkeydown = (e) => {
      if (e.key === "Enter") input.blur();
    };
    row.append(toggle, slider, input);
    if (byWire) row.append(el("small", "fine", tr("抓取数量由信号控制", "Stack size set by circuit")));
    body.append(row);
  }
  const spoil = get("inserter_spoil_priority");
  if (spoil) {
    const row = el("div", "armLine");
    const on = spoil.value !== "none";
    const apply = (code) => set(spoil.key, { code });
    row.append(
      check(
        ui,
        tr("变质优先级", "Spoilage priority"),
        on,
        (v) => apply(v ? "spoiled-first" : "none"),
        "arm-spoil"
      )
    );
    radioOptions(row, { ...spoil, disabled: !on, options: ["spoiled-first", "fresh-first"] }, apply);
    body.append(row);
  }
}
export function armPanel(ui, body, d) {
  const arm = d.device.arm;
  body.append(caption((d.title || d.id) + tr(" 配置", " configuration")));
  const box = el("div", "armLayout");
  const titles = {
    pickup: tr("机械臂抓取位置", "Pickup position"),
    drop: tr("机械臂放置位置", "Drop position"),
    offset: tr("偏移", "Offset"),
  };
  const allowed = new Set(values(arm.cells).map((xy) => xy.join(",")));
  for (const [mode, title] of Object.entries(titles)) {
    const offset = mode === "offset";
    if (offset && !arm.near) continue;
    const group = el("div", "armPart" + (offset ? " offsetPart" : ""));
    const radius = offset ? 1 : arm.radius;
    const grid = el("div", "armGrid");
    grid.style.setProperty("--cells", 2 * radius + 1);
    grid.dataset.mode = mode;
    group.style.setProperty("--reach", 2 * radius + 1);
    group.append(el("b", "", title), grid);
    for (let y = -radius; y <= radius; y++)
      for (let x = -radius; x <= radius; x++) {
        const origin = !x && !y && !offset;
        const selected = arm[mode][0] === x && arm[mode][1] === y;
        const b = btn(
          "",
          () => {
            if (!selected) ui.cmd("device", { mode: "arm", code: mode, x, y, id: arm.stamp });
          },
          "armCell" + (origin ? " origin" : ""),
          "arm-" + mode + "-" + x + "-" + y
        );
        if (origin) b.append(art(d.id, d.kind));
        if (selected) {
          if (offset) b.textContent = "✓";
          else {
            const marker = el("i", "armDirection");
            marker.style.transform =
              "rotate(" + (Math.atan2(y, x) + (mode === "pickup" ? Math.PI : 0)) + "rad)";
            b.append(marker);
          }
        }
        b.dataset.xy = x + "," + y;
        b.disabled = !offset && !allowed.has(b.dataset.xy);
        b.setAttribute("aria-pressed", String(selected));
        titled(b, title + " " + x + ", " + y);
        grid.append(b);
      }
    box.append(group);
  }
  body.append(
    box,
    el(
      "p",
      "fine",
      !arm.custom
        ? tr(
            "上方为北。原版机械臂的抓取和放置位置一起旋转。",
            "North is up. Both ends rotate together on standard inserters."
          )
        : tr(
            "上方为北。暗格受科技和臂长限制，偏移用来调整格内落点。",
            "North is up. Research and reach limit the positions. Offset adjusts the drop inside a tile."
          )
    )
  );
}

function binButton(click, op, caption) {
  const b = titled(btn("", click, "binButton", op), caption);
  b.append(el("i", "binShape"));
  return b;
}
export function requestsPanel(ui, body, d) {
  const send = (mode, extra = {}) => ui.cmd("logistics", { mode, gesture: d.rev, page: d.page, ...extra });
  const signals = d.kind === "signals";
  const title = signals
    ? tr("输出信号", "Output signals")
    : d.kind === "robots"
      ? tr("机器人请求", "Robot requests")
      : tr("物流请求", "Logistic requests");
  const heading = caption(title);
  if (typeof d.enabled === "boolean") {
    const lamp = titled(
      btn("", () => send("enabled", { down: !d.enabled }), "statusLamp", "log-enabled"),
      tr("启用物流请求", "Enable logistics")
    );
    lamp.setAttribute("role", "switch");
    lamp.setAttribute("aria-checked", String(d.enabled));
    heading.append(lamp);
  }
  body.append(heading);
  for (const [k, title] of [
    ["trash", tr("回收未请求物品", "Trash unrequested items")],
    ["buffers", tr("允许从主动存货箱（绿箱）取货", "Request from buffer chests")],
  ])
    if (typeof d[k] === "boolean")
      body.append(check(ui, title, d[k], (down) => send(k, { down }), "log-" + k));
  const edit = (it) => {
    const kind = signals ? it?.kind || "item" : d.kind === "robots" ? "robots" : "supply";
    ui.choose(
      kind,
      signals ? "output" : null,
      (entry, min, max) => {
        send("set", {
          id: entry.id,
          button: it?.slot || d.free,
          steps: min,
          code: signals ? entry.kind : String(max ?? ""),
        });
      },
      {
        it,
        min: it?.min,
        max: it?.max,
        range: !signals,
        signed: signals,
        edit: !!it,
        clear: it ? () => send("clear", { button: it.slot, id: it.id }) : null,
      }
    );
  };
  const frame = el("div", "requestSection");
  if (d.count > 0) {
    const header = el("div", "groupHead");
    const page = (delta) => send("page", { page: d.page + delta, button: 1 });
    if (d.count > 1) {
      const bar = el("div", "groupPages");
      const prev = btn("‹", () => page(-1), "", "prevSection"),
        next = btn("›", () => page(1), "", "nextSection");
      prev.disabled = d.page <= 1;
      next.disabled = d.page >= d.count;
      bar.append(prev, el("span", "", d.page + " / " + d.count), next);
      frame.append(bar);
    }
    const name = d.group || tr("[未指定编组]", "[Unnamed group]");
    header.append(
      check(
        ui,
        name + (d.scale && d.scale !== 1 ? " × " + d.scale : ""),
        d.active,
        (down) => send("active", { down }),
        "log-active",
        !d.manual
      )
    );
    if (d.manual) {
      const pencil = btn(
        "✎",
        () => {
          ui.groupEdit = ui.groupEdit === d.rev ? null : d.rev;
          ui.render();
        },
        "pencil",
        "editSection"
      );
      header.append(titled(pencil, tr("编辑编组", "Edit group")), el("span", "ribs"));
      header.append(
        binButton(
          () => {
            ui.groupDelete = ui.groupDelete === d.rev ? null : d.rev;
            ui.render();
          },
          "dropSection",
          tr("移除此编组", "Remove group")
        )
      );
    }
    frame.append(header);
    if (ui.groupEdit === d.rev && d.manual) {
      const bar = el("div", "groupEdit");
      const input = el("input");
      input.type = "text";
      input.maxLength = 64;
      input.value = d.group || "";
      input.placeholder = tr("留空可设为独立编组", "Leave empty for a local group");
      input.setAttribute("aria-label", tr("编组名", "Group name"));
      bar.append(
        input,
        btn(
          tr("确定", "Apply"),
          () => {
            ui.groupEdit = null;
            send("group", { id: input.value.trim() });
          },
          "accent",
          "applyGroup"
        ),
        el(
          "small",
          "fine",
          tr(
            "同名编组会改用它已有的请求。共享内容需在游戏里编辑。",
            "Using an existing name links its requests. Edit shared contents in the game."
          )
        )
      );
      frame.append(bar);
    }
    if (ui.groupDelete === d.rev && d.manual) {
      const bar = el("div", "groupEdit");
      bar.append(
        el("span", "", tr("从当前设备移除此编组？", "Remove this section from this device?")),
        btn(tr("取消", "Cancel"), () => {
          ui.groupDelete = null;
          ui.render();
        }),
        btn(
          tr("确认移除", "Remove"),
          () => {
            ui.groupDelete = null;
            send("removeGroup", { code: "confirm" });
          },
          "warn",
          "confirmDropSection"
        )
      );
      frame.append(bar);
    }
    const grid = el("div", "slotGrid requestGrid nativeCells");
    for (const it of values(d.rows)) {
      const text = fmt(it.min) + (signals || it.min === it.max || it.max == null ? "" : "–" + fmt(it.max));
      const b = titled(
        btn("", () => edit(it), "slot requestLine", "editRequest"),
        (it.name || it.id) + " " + text
      );
      b.dataset.request = it.id;
      slotState(b, it.state);
      b.disabled = !d.editable;
      b.append(art(it.id, it.kind), el("b", text.length > 4 ? "rangeCount" : "", text));
      if (it.quality && it.quality !== "normal")
        b.append(el("small", "qualityMark", it.quality[0].toUpperCase()));
      grid.append(b);
    }
    const minCells = Math.max(10, 10 * Math.ceil((grid.childElementCount + 1) / 10));
    let first = true;
    while (grid.childElementCount < minCells) {
      const b = titled(
        btn("", () => edit(), "slot emptyRequest", first ? "addRequest" : ""),
        signals ? tr("添加信号", "Add signal") : tr("请求物品", "Request item")
      );
      b.disabled = !d.editable;
      if (first && d.editable) b.textContent = "＋";
      first = false;
      grid.append(b);
    }
    frame.append(grid);
    if (!d.editable)
      frame.append(
        el(
          "p",
          "fine",
          tr(
            "共享和自动编组仅供查看，添加独立编组可在此设置。",
            "Linked and automatic groups are read-only. Add a local group to edit."
          )
        )
      );
    if (d.pages > 1) {
      const pages = el("div", "groupPages");
      const more = (n) => send("page", { button: n });
      const a = btn("‹", () => more(d.chunk - 1)),
        b = btn("›", () => more(d.chunk + 1));
      a.disabled = d.chunk === 1;
      b.disabled = d.chunk === d.pages;
      pages.append(a, el("span", "", d.chunk + " / " + d.pages), b);
      frame.append(pages);
    }
  }
  frame.append(btn(tr("添加编组", "Add section"), () => send("add"), "wide", "addSection"));
  body.append(frame);
  if (ui.d.ghost)
    body.append(
      el("p", "fine", tr("保存到虚影，建成后生效。", "Saved on the ghost and applied after construction."))
    );
}
export function capacity(ui, row, inv, bar) {
  const lockedAt = inv.bar;
  const stop = () => {
    ui.editBar = null;
    ui.render();
  };
  const cross = titled(
    btn(
      "×",
      () => {
        ui.editBar = ui.editBar === inv.id ? null : inv.id;
        ui.render();
      },
      "slot barButton",
      "bar"
    ),
    tr("限制可用格数", "Limit usable slots")
  );
  cross.setAttribute("aria-expanded", String(ui.editBar === inv.id));
  const locked = lockedAt <= inv.size && row.querySelector('[data-slot="' + inv.role + "-" + lockedAt + '"]');
  if (locked) locked.before(cross);
  else row.append(cross);
  if (ui.editBar !== inv.id) return;
  const editor = el("div", "slotEditor capacityEdit");
  const input = el("input");
  input.type = "number";
  input.min = 0;
  input.max = bar.max;
  input.value = bar.value;
  input.inputMode = "numeric";
  input.setAttribute("aria-label", label("bar"));
  const apply = (steps) => {
    if (!Number.isInteger(steps) || steps < 0 || steps > bar.max)
      return ui.notice(tr("有效范围 0–", "Valid range 0–") + bar.max);
    ui.editBar = null;
    ui.cmd("device", { mode: "bar", steps });
  };
  const slider = el("input");
  slider.type = "range";
  slider.min = 0;
  slider.max = bar.max;
  slider.value = bar.value;
  slider.setAttribute("aria-label", label("bar"));
  slider.oninput = () => (input.value = slider.value);
  input.oninput = () => (slider.value = input.value);
  editor.append(
    el("b", "", label("bar")),
    slider,
    input,
    btn(tr("应用", "Apply"), () => apply(input.valueAsNumber), "accent", "applyBar"),
    btn(tr("全部开放", "Unlock all"), () => apply(bar.max)),
    btn(tr("取消", "Cancel"), stop)
  );
  row.append(editor);
}

const units = (value, type) => {
  let i = 0;
  while (Math.abs(value) >= 1000 && i < 5) {
    value /= 1000;
    i++;
  }
  return Number(value.toPrecision(3)) + " " + ["", "k", "M", "G", "T", "P"][i] + type;
};
function powerList(target, title, data) {
  if (!data) return;
  const rows = values(data.rows);
  target.append(caption(title));
  if (!rows.length) {
    target.append(el("small", "fine", tr("所选时间内没有记录", "No data in this period")));
    return;
  }
  const trend = values(data.trend);
  if (trend.length) {
    const chart = el("canvas", "powerTrend");
    chart.width = 600;
    chart.height = 142;
    const g = chart.getContext("2d");
    g.fillStyle = "#262527";
    g.fillRect(0, 0, 600, 142);
    g.lineWidth = 1;
    g.strokeStyle = "#474545";
    g.beginPath();
    for (let i = 1; i < 10; i++) {
      g.moveTo(i * 60, 0);
      g.lineTo(i * 60, 142);
    }
    for (let i = 1; i < 5; i++) {
      g.moveTo(0, i * 28);
      g.lineTo(600, i * 28);
    }
    g.stroke();
    const max = Math.max(1, ...trend);
    g.beginPath();
    trend.forEach((v, i) => g.lineTo((i * 600) / (trend.length - 1), 136 - (128 * v) / max));
    g.strokeStyle = "#b8d987";
    g.lineWidth = 3.5;
    g.stroke();
    g.lineTo(600, 142);
    g.lineTo(0, 142);
    g.fillStyle = "#9ac45021";
    g.fill();
    target.append(
      chart,
      el(
        "div",
        "powerPeak",
        (rows.length > 5 ? tr("前 5 项合计 · ", "Top five · ") : "") + tr("峰值 ", "Peak ") + units(max, "W")
      )
    );
  }
  for (const r of rows) {
    const line = el("div", "powerEntry");
    const name = el("span", "", r.name || r.id);
    name.style.setProperty("--usage", Math.min(100, (100 * r.watts) / Math.max(1, rows[0].watts)) + "%");
    line.append(art(r.id), name, el("b", "", units(r.watts, "W")));
    target.append(line);
  }
  if (data.total > rows.length)
    target.append(el("small", "fine", tr("显示前 ", "Showing ") + rows.length + " / " + data.total));
}
export function powerPanel(ui, make, d) {
  const p = d.power;
  const head = make("main", "powerPane");
  const tools = el("div", "powerTools");
  const period = el("select");
  period.setAttribute("aria-label", tr("统计时段", "Time window"));
  ["5 s", "1 min", "10 min", "1 h", "10 h", "50 h", "250 h", "1,000 h"].forEach((name, i) => {
    period.append(new Option(name, String(i + 1), false, i + 1 === p.period));
  });
  period.onchange = () => {
    period.blur();
    ui.cmd("read", { mode: "power", button: Number(period.value) });
  };
  tools.append(el("b", "", tr("电网 #", "Grid #") + (p.id ?? "—")), period);
  head.append(tools);
  if (p.offline) {
    head.append(el("p", "fine", tr("没有连接到电网", "No connected network")));
    return;
  }
  const gauge = (body, key, title, value, total, fraction, unit) => {
    const meter = el("div", "electricMeter");
    meter.dataset.gauge = key;
    const pct = Math.max(0, Math.min(1, fraction || 0));
    const info = el("div", "meterHeading");
    info.append(el("strong", "", title), el("b", "", total ? Math.round(pct * 100) + "%" : "—"));
    const graph = el("div", "meterRail");
    graph.setAttribute("role", "meter");
    graph.setAttribute("aria-label", title);
    graph.setAttribute("aria-valuenow", Math.round(100 * pct));
    const bar = el("i", "");
    bar.style.width = 100 * pct + "%";
    if (key === "demand" && total && pct < 0.999) bar.className = pct < 0.5 ? "bad" : "low";
    graph.append(bar);
    meter.append(info, graph, el("div", "meterUnits", units(value, unit) + " / " + units(total, unit)));
    body.append(meter);
  };
  gauge(head, "demand", tr("保障", "Satisfaction"), p.used, p.demand, p.demandRatio, "W");
  powerList(head, tr("用电", "Consumption"), p.consumption);
  const prod = make("production", "powerPane");
  gauge(prod, "generation", tr("发电", "Production"), p.used, p.available, p.outputRatio, "W");
  powerList(prod, tr("供电", "Generation"), p.production);
  const charge = make("reserve", "powerPane");
  gauge(
    charge,
    "storage",
    tr("蓄电", "Accumulator charge"),
    p.stored,
    p.capacity,
    p.capacity ? p.stored / p.capacity : 0,
    "J"
  );
  if (p.capacity)
    charge.append(
      el(
        "div",
        "storageInfo",
        tr("可继续储存 ", "Available capacity ") + units(Math.max(0, p.capacity - p.stored), "J")
      )
    );
  else charge.append(el("p", "fine", tr("此电网没有蓄电设备。", "No accumulators on this network.")));
}

export function wireInfo(ui, port, color, title) {
  const info = btn(
    "i",
    () => {
      ui.channel = ui.channel?.port === port && ui.channel?.color === color ? null : { port, color, page: 0 };
      ui.render();
    },
    "wireInfo " + color,
    "wire-info-" + port + "-" + color
  );
  info.setAttribute("aria-expanded", String(ui.channel?.port === port && ui.channel?.color === color));
  return titled(
    info,
    title +
      " · " +
      (color === "red" ? tr("红线信号", "Red network signals") : tr("绿线信号", "Green network signals"))
  );
}
export function channelBox(ui, body, port) {
  if (ui.channel?.port !== port) return;
  const list = el("div", "channelRows"),
    choice = ui.channel;
  list.dataset.color = choice.color;
  body.append(list);
  queueMicrotask(() => {
    if (list.isConnected) ui.readChannel(list, choice);
  });
}
function logicSignals(ui, pane, port, io) {
  const input = port === "input";
  const title = input ? tr("输入信号", "Input signals") : tr("输出信号", "Output signals");
  const head = el("div", "connectionHead logicSignals");
  head.append(el("b", "", title));
  for (const color of ["red", "green"]) {
    const id = io?.wires?.[port]?.[color];
    if (id != null) head.append(el("span", "wireId " + color, "#" + id), wireInfo(ui, port, color, title));
  }
  pane.append(head);
  channelBox(ui, pane, port);
  const grid = el("div", "signalGrid nativeCells");
  const list = values(io?.[port]);
  const add = (entries) => {
    const start = grid.childElementCount;
    for (const s of entries) {
      const b = titled(el("span", "insetSlot " + (s.color || "")), (s.name || s.id) + " × " + fmt(s.count));
      b.dataset.signal = s.id;
      b.append(art(s.id, s.kind), el("b", "", fmt(s.count)));
      grid.append(b);
    }
    const count = Math.max(10, Math.ceil((grid.childElementCount - start) / 10) * 10);
    while (grid.childElementCount < start + count) grid.append(el("span", "insetSlot dim"));
  };
  if (input) {
    for (const color of ["red", "green"]) add(list.filter((s) => s.color === color));
  } else add(list);
  pane.append(grid);
  if (input && io?.more)
    pane.append(el("small", "fine", tr("点击线路旁的 ⓘ 查看完整网络。", "Use ⓘ for the complete network.")));
}
function logicWireChecks(ui, field, edit) {
  const wires = el("div", "logicWires");
  wires.dataset.setting = field.key;
  for (const color of ["red", "green"]) {
    const on = field.value === "both" || field.value === color;
    const other = color === "red" ? "green" : "red";
    const b = check(ui, color === "red" ? tr("红", "Red") : tr("绿", "Green"), on, (down) => {
      if (!down && field.value === color)
        return ui.notice(tr("至少选择一种线色", "Choose at least one wire color"));
      edit(field, { code: down ? "both" : other });
    });
    b.dataset.color = color;
    wires.append(b);
  }
  return wires;
}
function deciderGrid(ui, head, rows, logic, target) {
  const isInput = head.key === "conditions";
  const isElse = head.key === "else_outputs";
  const title = isInput
    ? tr("条件", "Conditions")
    : isElse
      ? tr("否则输出", "Else output")
      : tr("输出", "Output");
  target.append(caption(title));
  const recessed = el("div", "logicFrame");
  const edit = (c, fields) =>
    ui.cmd("device", { mode: "logic", gesture: logic.rev, button: c.index, ...fields });
  const lines = new Map();
  let add;
  for (const r of rows) {
    if (!r.line) {
      if (r.key.startsWith("add_")) add = r;
      else ui.controls(recessed, [r], false, logic);
    } else {
      if (!lines.has(r.line)) lines.set(r.line, {});
      lines.get(r.line)[r.key] = r;
    }
  }
  for (const [i, fields] of lines) {
    const line = el("div", "logicStrip" + (isInput ? " compareLine" : " resultLine"));
    line.dataset.line = i;
    const choice = (c) => {
      const row = el("div", "logicChoice");
      row.dataset.setting = c.key;
      const select = titled(el("select"), label(c.key));
      for (const value of c.options) select.append(new Option(label(value), value, false, c.value === value));
      select.onchange = () => edit(c, { code: select.value });
      row.append(select);
      return row;
    };
    const icon = (c) => {
      const row = el("div", "logicIcon");
      row.dataset.setting = c.key;
      const title = label(c.key) + " · " + (c.value?.name || c.value?.id || tr("选择信号", "Choose signal"));
      const pick = titled(
        btn(
          "",
          () =>
            ui.choose(c.value?.kind || "item", "logic", (item) => edit(c, { id: item.id, code: item.kind })),
          "insetSlot"
        ),
        title
      );
      if (c.value) pick.append(art(c.value.id, c.value.kind));
      else pick.textContent = "＋";
      row.append(pick);
      if (c.value && !c.fixed) {
        const clear = titled(
          btn("×", () => edit(c, { code: "reset" }), "logicUnset", "unset"),
          tr("清除信号", "Clear signal")
        );
        row.append(clear);
      }
      return row;
    };
    const number = (c) => {
      const row = el("div", "logicNumber");
      row.dataset.setting = c.key;
      const input = titled(el("input"), label(c.key));
      input.type = "text";
      input.inputMode = "decimal";
      input.maxLength = 11;
      input.value = String(c.value);
      const save = () => {
        if (!/^-?\d+$/.test(input.value) || Number(input.value) < c.min || Number(input.value) > c.max)
          return ui.notice(tr("有效范围 ", "Valid range ") + c.min + " – " + c.max);
        edit(c, { steps: Number(input.value) });
      };
      const b = titled(btn("✓", save, "accent"), tr("应用数值", "Apply value"));
      input.onkeydown = (e) => {
        if (e.key === "Enter") save();
      };
      row.append(input, b);
      return row;
    };
    if (isInput) {
      if (fields.compare_type) line.append(choice(fields.compare_type));
      for (const key of ["first_signal", "second_signal"]) {
        if (key === "second_signal") line.append(choice(fields.comparator));
        const group = el("div", "logicOperand");
        if (fields[key + "_networks"]) group.append(logicWireChecks(ui, fields[key + "_networks"], edit));
        group.append(icon(fields[key]));
        if (key === "second_signal" && fields.constant) group.append(number(fields.constant));
        line.append(group);
      }
    } else {
      const copy = fields.copy_count_from_input;
      line.append(icon(fields[isElse ? "else_result" : "output_result"]));
      const right = el("div", "resultOptions");
      right.dataset.setting = copy.key;
      const constant = fields[isElse ? "else_constant" : "output_constant"];
      const one = el("div", "resultMode"),
        current = el("div", "resultMode");
      one.append(
        radio(constant ? tr("固定值", "Value") : "1", !copy.value, () => edit(copy, { down: false }))
      );
      if (constant) one.append(number(constant));
      current.append(radio(tr("输入数值", "Input count"), copy.value, () => edit(copy, { down: true })));
      if (fields.networks) current.append(logicWireChecks(ui, fields.networks, edit));
      right.append(one, current);
      line.append(right);
    }
    const remove = fields["remove_" + head.key];
    if (remove) {
      const b = titled(
        btn(
          "×",
          () => {
            if (!b.dataset.confirm) {
              b.dataset.confirm = "yes";
              b.textContent = "✓";
              setTimeout(() => {
                delete b.dataset.confirm;
                b.textContent = "×";
              }, 2500);
            } else edit(remove, { code: "apply" });
          },
          "lineRemove",
          remove.key
        ),
        label(remove.key)
      );
      line.append(b);
    }
    recessed.append(line);
  }
  if (add)
    recessed.append(
      btn("＋ " + label(add.key), () => edit(add, { code: "apply" }), "wide addLogic", add.key)
    );
  target.append(recessed);
}
export function logicPanel(ui, make, d, status) {
  const first = make("logic", "logicPane"),
    last = make("result", "logicPane");
  const { logic } = d;
  const rows = values(logic.rows);
  first.append(status);
  if (d.kind === "decider-combinator") {
    for (let i = 0; i < rows.length;) {
      const head = rows[i++];
      let end = i;
      while (end < rows.length && rows[end].type !== "heading") end++;
      deciderGrid(ui, head, rows.slice(i, end), logic, head.key === "conditions" ? first : last);
      i = end;
    }
  } else {
    const toOutput = (r) => r.key.includes("output") || r.key === "result";
    first.append(caption(tr("参数", "Parameters")));
    ui.controls(
      first,
      rows.filter((r) => !toOutput(r)),
      false,
      logic
    );
    if (rows.some(toOutput)) {
      last.append(caption(tr("输出", "Output")));
      ui.controls(last, rows.filter(toOutput), false, logic);
    }
  }
  logicSignals(ui, first, "input", logic.io);
  logicSignals(ui, last, "output", logic.io);
}
