import { MapGestures } from "./gestures.js";
import { PanelView } from "./panel.js";
import { localize, t } from "./locale.js";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

// Chromium can deliver a complete touch after a pan without synthesizing
// the following click. Commit a stationary button tap at touchend and suppress
// only that touch's compatibility click. Scrolling the item list stays native.
let buttonTap = null;
document.addEventListener(
  "touchstart",
  (e) => {
    const b = e.target.closest?.("button");
    const finger = e.touches[0];
    buttonTap =
      b && !b.disabled && e.touches.length === 1
        ? { b, id: finger.identifier, x: finger.clientX, y: finger.clientY }
        : null;
  },
  { passive: true }
);
document.addEventListener(
  "touchmove",
  (e) => {
    const f = e.touches[0];
    if (buttonTap && (!f || Math.hypot(f.clientX - buttonTap.x, f.clientY - buttonTap.y) > 10))
      buttonTap = null;
  },
  { passive: true }
);
document.addEventListener(
  "touchcancel",
  () => {
    buttonTap = null;
  },
  { passive: true }
);
document.addEventListener(
  "touchend",
  (e) => {
    const tap = buttonTap;
    buttonTap = null;
    const f = e.changedTouches[0];
    if (!tap || !e.cancelable || e.defaultPrevented || e.touches.length || !f || f.identifier !== tap.id)
      return;
    if (tap.b.disabled || !tap.b.contains(document.elementFromPoint(f.clientX, f.clientY))) return;
    e.preventDefault();
    tap.b.click();
  },
  { passive: false }
);
const screen = $("#screen"),
  stage = $("#stage"),
  player = $("#player");
const draw = screen.getContext("2d", { alpha: false, desynchronized: true });
const icons = {
  wire: "M7 8a5 5 0 1 1 2 7l-4 4H2l5-6a5 5 0 0 1 0-5ZM15 13h5l2 5h-4l-1-2h-6 M9 10a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
  back: "M10 5l-7 7 7 7M3 12h13q5 0 5-5",
  up: "M5 13l7-7 7 7M5 19l7-7 7 7",
  down: "M5 5l7 7 7-7M5 11l7 7 7-7",
  rightBtn: "M5 10V8a7 7 0 0 1 14 0v8a7 7 0 0 1-14 0ZM5 10h14M12 2v8M15 5v3m2-2v2",
  tick: "M3 13l6 6L21 5",
  mouse: "M5 10v-2a7 7 0 0 1 14 0v8a7 7 0 0 1-14 0Z M5 10h14M12 2v8",
  phone: "M7 2h10q2 0 2 2v16q0 2-2 2H7q-2 0-2-2V4q0-2 2-2ZM11 18h2",
  arrow: "M3 12h17m-6-6 6 6-6 6",
  link: "M10 6l2-2a5.6 5.6 0 0 1 8 8l-3 3a5.5 5.5 0 0 1-8 0M14 18l-2 2a5.6 5.6 0 0 1-8-8l3-3a5.5 5.5 0 0 1 8 0",
  fit: "M3 6h18v12H3zM7 9l-3 3 3 3m10-6 3 3-3 3M4 12h16",
  full: "M9 3H3v6m12-6h6v6M3 15v6h6m6 0h6v-6",
  menu: "M4 6h9m4 0h3M4 12h4m4 0h8M4 18h10m4 0h2M13 4v4M8 10v4m6 2v4",
  plus: "M4 12h16M12 4v16",
  minus: "M4 12h16",
  x: "M5 5l14 14M5 19 19 5",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6",
  map: "M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3ZM9 3v15m6-12v15",
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  build: "M3 7l9-5 9 5-9 5Z M3 7v10l9 5 3-2M12 12v10M21 7v4m-5 5h6m-3-3v6",
  rotate: "M3 9a9 9 0 1 1 1 9M3 3v6h6",
  copy: "M8 8h12v13H8z M5 16H3V3h12v2",
  cut: "M9 6a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0Zm0 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0ZM8 8l13 12M8 16 21 4",
  paste: "M8 5H4v16h16V5h-4M8 3h8v4H8zM8 12h8M8 16h6",
  remove: "M4 6h16M9 3h6m3 3-1 15H7L6 6m4 4v7m4-7v7",
  undo: "M9 4 3 10l6 6M3 10h11q7 0 7 7v2",
  redo: "M15 4l6 6-6 6m6-6H10q-7 0-7 7v2",
  belt: "M3 6h18v12H3z M6 9l3 3-3 3m6-6 3 3-3 3",
  storage: "M3 5h18v15H3zM3 9h18M7 13v4m5-4v4m5-4v4",
  power: "M13 2 4 14h7l-1 8 10-13h-8z",
  arm: "M4 20h13M7 20v-4l5-6-3-5m3 5 6-4m-2-2 4-2 2 4m-8 14v-4l-2-2M6 4h4v4H6z",
  factory: "M3 20V5h4v7l7-5v5l7-5v13ZM7 16h1m4 0h1m4 0h1",
  rail: "M7 2v20M17 2v20M4 5h16M4 12h16M4 19h16",
  pipe: "M3 5v10M21 5v10M3 7h18M3 13h6v7h6v-7h6M7 20h10",
  block: "M3 7l9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5m-9 5v10",
  guard: "M4 5l8-3 8 3v6q0 6-8 11-8-5-8-11ZM12 8v8m-4-4h8",
};
function icon(name) {
  const el = document.createElement("i");
  // Paths are our own fixed UI symbols. Game-provided names use textContent.
  el.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + icons[name] + '"/></svg>';
  return el;
}
$$("[data-icon]").forEach((el) => el.replaceWith(icon(el.dataset.icon)));
const toolbar = [
  ["map", "地图"],
  ["build", "建造"],
  ["rotate", "旋转"],
  ["copy", "复制"],
  ["cut", "剪切"],
  ["paste", "粘贴"],
  ["remove", "拆除"],
  ["undo", "撤销"],
  ["redo", "重做"],
  ["clear", "取消"],
];
for (const [id, name] of toolbar) {
  const b = document.createElement("button");
  b.dataset.do = id;
  const caption = document.createElement("span");
  caption.textContent = t(name);
  b.append(icon(id === "clear" ? "x" : id), caption);
  $("#tools").append(b);
}

let mode =
  matchMedia("(pointer:coarse)").matches ||
  (navigator.maxTouchPoints > 0 && !matchMedia("(hover:hover)").matches)
    ? "touch"
    : "desktop";
let userFit = false;
let socket,
  secret = "",
  game = null,
  condition = "",
  paired = false,
  crop = false,
  armed = false,
  modal = "";
let quality = "balanced",
  notices = 0,
  beat,
  retry,
  tries = 0,
  connecting = false,
  received = 0,
  rendered = 0;
let lastTime = 0,
  kiloBytes = 0,
  painted = 0,
  fps = 0,
  mbps = 0,
  lastFrame = 0;
let items = [],
  category = "all",
  recent = [],
  catalogPage = -1,
  askTimer,
  catalogDone = false;
let pendingFrame = null,
  decoding = false,
  feedbackTimer;
let lensPoint = null,
  lensTimer;
const lens = $("#lens"),
  detail = lens.getContext("2d", { alpha: false });
let reconnectEnabled = false;
const downKeys = new Set(),
  pointerButtons = new Set();
const modeTouch = () => mode === "touch";
const canPlay = () =>
  paired &&
  condition === "ready" &&
  !modal &&
  rendered > 0 &&
  !document.hidden &&
  performance.now() - lastFrame < 1700;
const send = (o) => {
  if (socket?.readyState !== WebSocket.OPEN) return;
  if (socket.bufferedAmount > 65536 && ["move", "view"].includes(o.type)) return;
  socket.send(JSON.stringify(o));
};
function notice(text, duration = 2100) {
  const el = $("#toast");
  clearTimeout(notices);
  el.textContent = t(text);
  el.hidden = false;
  notices = setTimeout(() => (el.hidden = true), duration);
}
function drawLens() {
  if (!lensPoint || lens.hidden) return;
  const { x, y } = lensPoint;
  const side = (screen.width * 48) / screen.getBoundingClientRect().width;
  detail.fillStyle = "#10171d";
  detail.fillRect(0, 0, 224, 224);
  detail.drawImage(
    screen,
    screen.width * x - side / 2,
    screen.height * y - side / 2,
    side,
    side,
    0,
    0,
    224,
    224
  );
  detail.beginPath();
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    detail.moveTo(112 + dx * 11, 112 + dy * 11);
    detail.lineTo(112 + dx * 39, 112 + dy * 39);
  }
  detail.strokeStyle = "#0b1218";
  detail.lineWidth = 8;
  detail.stroke();
  detail.strokeStyle = armed ? "#ff8e81" : "#ffd274";
  detail.lineWidth = 4;
  detail.stroke();
}
function feel(state, p, delay) {
  const el = $("#feedback");
  clearTimeout(feedbackTimer);
  clearTimeout(lensTimer);
  if (state === "off" || state === "tap" || !$("#magnify").checked) {
    lensPoint = null;
    lens.hidden = true;
  } else {
    lensPoint = p;
    if (state === "waiting") {
      lens.classList.toggle("left", p.cx > innerWidth / 2);
      lensTimer = setTimeout(() => {
        lens.hidden = false;
        drawLens();
      }, 145);
    } else {
      lens.hidden = false;
      drawLens();
    }
  }
  el.hidden = state === "off";
  if (el.hidden) return;
  const rect = stage.getBoundingClientRect();
  el.style.left = p.cx - rect.left + "px";
  el.style.top = p.cy - rect.top + "px";
  el.style.setProperty("--delay", (delay || 0) + "ms");
  el.className = state;
  if (state === "tap") feedbackTimer = setTimeout(() => (el.hidden = true), 320);
}
const panel = new PanelView();
const inPanel = () => Boolean(modeTouch() && game?.remote && game.gui > 0);
const options = new Set();
function reflectOptions() {
  for (const b of $$("#panelTools [data-panel]")) {
    const active = options.has(b.dataset.panel);
    b.classList.toggle("selected", active);
    if (["right", "middle", "ctrl", "shift", "up", "down"].includes(b.dataset.panel))
      b.setAttribute("aria-pressed", String(active));
  }
}
function resetOptions() {
  options.clear();
  reflectOptions();
}
function panelCommand(action, extra = {}) {
  if (inPanel()) send({ type: "panel", gui: game.gui, action, ...extra });
}
function gestureMessage(m) {
  if (!inPanel() || m.type === "release") {
    send(m);
    return;
  }
  if (m.type === "view") {
    panel.move(m);
    layout();
    return;
  }
  if (m.type === "tap" || m.type === "down") {
    if (options.has("up") || options.has("down")) {
      panelCommand("scroll", { x: m.x, y: m.y, steps: options.has("up") ? 1 : -1 });
    } else {
      send({
        ...m,
        action: "panel",
        gui: game.gui,
        button: options.has("right") ? 2 : options.has("middle") ? 1 : 0,
        shift: options.has("shift"),
        ctrl: options.has("ctrl"),
      });
    }
    resetOptions();
  } else send(m);
}
const gestures = new MapGestures(gestureMessage, feel);
function release() {
  gestures.abort();
  resetOptions();
  downKeys.clear();
  pointerButtons.clear();
  if (paired) send({ type: "release" });
  armed = false;
  player.classList.remove("removing");
}
function selectMode(value) {
  mode = value;
  $$("[data-mode]").forEach((b) => b.classList.toggle("on", b.dataset.mode === mode));
  player.classList.toggle("touch", modeTouch());
  $("#touchHelp").hidden = !modeTouch();
  $("#desktopHelp").hidden = modeTouch();
  $("#switch").textContent = t(modeTouch() ? "切到键鼠" : "切到触屏");
  userFit = false;
  crop = false;
}
function layout() {
  if (!screen.width || !stage.clientWidth) return;
  if (!userFit) crop = Boolean(modeTouch() && game?.remote && !game.gui);
  const w = stage.clientWidth,
    h = stage.clientHeight;
  if (inPanel()) {
    const bounds = panel.layout(w, h, screen.width, screen.height, game);
    for (const [key, value] of Object.entries(bounds)) screen.style[key] = value + "px";
    $('[data-do="fit"]').classList.toggle("on", !panel.full);
    return;
  }
  screen.style.left = screen.style.top = "50%";
  const factor = (crop ? Math.max : Math.min)(w / screen.width, h / screen.height);
  screen.style.width = screen.width * factor + "px";
  screen.style.height = screen.height * factor + "px";
  $('[data-do="fit"]').classList.toggle("on", crop);
}
new ResizeObserver(layout).observe(stage);
function point(e) {
  const r = screen.getBoundingClientRect();
  const view = inPanel() ? stage.getBoundingClientRect() : null;
  const clamp = (v) => Math.max(0, Math.min(1, v));
  return {
    x: clamp((e.clientX - r.left) / r.width),
    y: clamp((e.clientY - r.top) / r.height),
    u: view ? (e.clientX - view.left) / view.width : undefined,
    v: view ? (e.clientY - view.top) / view.height : undefined,
    cx: e.clientX,
    cy: e.clientY,
  };
}
function modalOpen(name) {
  modal = name;
  $("#shade").hidden = !name;
  $("#settings").hidden = name !== "settings";
  $("#catalog").hidden = name !== "catalog";
  $("#numberPad").hidden = name !== "number";
  if (name) {
    gestures.abort();
    if (!modeTouch()) release();
  } else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
}
function setQuality(q) {
  quality = q;
  $$("[data-quality]").forEach((b) => b.classList.toggle("on", b.dataset.quality === q));
  if (paired) send({ type: "quality", mode: q });
}
function state(data) {
  const old = game;
  game = data.game || null;
  const before = condition;
  condition = data.condition;
  if (before === "ready" && condition !== "ready") {
    release();
    rendered = 0;
    modalOpen("");
  }
  if (old?.tick > game?.tick || condition === "waiting") resetCatalog();
  if (old?.gui !== game?.gui || old?.remote !== game?.remote) {
    gestures.abort();
    resetOptions();
    panel.reset();
    if (modal === "number") modalOpen("");
    layout();
  }
  armed = Boolean(data.armed) && condition === "ready";
  reflect();
}
function reflect() {
  const ok = condition === "ready" && game && rendered > 0;
  const needsMap = ok && modeTouch() && !game.remote;
  const interrupted = condition === "paused" && game;
  const prompts = {
    waiting: ["等待单人游戏", "请在主机启用模组，从 FactoryPad 启动游戏并载入单人存档。"],
    paused: [
      "游戏未响应",
      "如果游戏已暂停，请返回游戏或解除暂停。否则请确认已启用模组，且正在运行单人存档。",
    ],
    background: ["游戏已切到后台", "请把主机上的游戏窗口切回前台。"],
    capture: ["无法取得游戏画面", "请检查游戏窗口，建议用窗口模式。"],
    offline: ["正在重新连接", "连接中断时会自动释放按键。"],
    map: ["轻点进入地图", "拖动平移，双指缩放。长按后拖动可以框选。"],
    starting: ["正在连接游戏", "正在接收实时画面…"],
  };
  const [title, hint] = (prompts[needsMap ? "map" : condition] || prompts.starting).map(t);
  $("#cover").hidden = Boolean(ok && !needsMap);
  $("#reason").textContent = title;
  $("#hint").textContent = hint;
  $("#enterMap").hidden = !needsMap;
  $('[data-do="resume"]').hidden = !interrupted;
  $('[data-do="unpause"]').hidden = !interrupted;
  $("#dot").classList.toggle("live", Boolean(ok));
  $("#zoom").hidden = !ok || needsMap;
  $("#tools").hidden = inPanel();
  $("#panelTools").hidden = !inPanel();
  $("#wires").hidden = !modeTouch() || !ok || needsMap || inPanel();
  for (const b of $$("#panelTools button")) b.disabled = !ok;
  player.classList.toggle("removing", armed);
  const held = game?.item || "empty";
  const labels = {
    "copy-paste-tool": "复制 · 长按框选",
    "cut-paste-tool": "剪切 · 长按框选",
    blueprint: "粘贴 · 轻点放置",
    "deconstruction-planner": "请先点拆除",
    "red-wire": "红线",
    "green-wire": "绿线",
    empty: game?.remote ? "地图" : "角色视图",
  };
  const name = items.find((x) => x.id === held)?.name;
  for (const b of $$("#wires button"))
    b.classList.toggle("selected", held === (b.dataset.do === "redWire" ? "red-wire" : "green-wire"));
  $("#tool").textContent = ok
    ? armed
      ? t("拆除中 · 点取消退出")
      : inPanel()
        ? (game.gui === 3 ? t("原版建造栏") : t("机器与物品")) +
          (held !== "empty" ? " · " + (name || held) : "")
        : t(labels[held]) || name || held
    : title;
  for (const button of $$("#tools button")) {
    const id = button.dataset.do;
    button.disabled = !ok || (needsMap && id !== "map");
    const selected =
      (armed && id === "remove") ||
      (id === "copy" && held === "copy-paste-tool") ||
      (id === "cut" && held === "cut-paste-tool") ||
      (id === "paste" && held === "blueprint");
    button.classList.toggle("selected", selected);
    if (id === "remove") button.setAttribute("aria-pressed", String(armed));
  }
  if (ok && game.remote && modeTouch() && !catalogDone && catalogPage === -1) loadPage(0);
  $("#streamInfo").textContent = rendered
    ? screen.width + " × " + screen.height + "   /   " + fps + " FPS   /   " + mbps + " Mbps"
    : "";
}
async function paint() {
  if (decoding) return;
  decoding = true;
  try {
    while (pendingFrame) {
      const frame = pendingFrame;
      pendingFrame = null;
      let image, url;
      try {
        if (typeof createImageBitmap === "function") image = await createImageBitmap(frame.blob);
        else {
          const img = new Image();
          url = URL.createObjectURL(frame.blob);
          img.src = url;
          await img.decode();
          image = img;
        }
        if (frame.source !== socket || document.hidden || condition !== "ready") continue;
        if (screen.width !== image.width || screen.height !== image.height || !rendered) {
          screen.width = image.width;
          screen.height = image.height;
          layout();
        }
        draw.drawImage(image, 0, 0);
        drawLens();
        const first = !rendered;
        rendered = frame.seq;
        painted++;
        lastFrame = performance.now();
        if (first) reflect();
        if (lastFrame - lastTime >= 1000) {
          fps = Math.round((painted * 1000) / (lastFrame - lastTime));
          mbps = ((kiloBytes * 8) / (lastFrame - lastTime)).toFixed(1);
          $("#performance").textContent = fps + " FPS";
          kiloBytes = painted = 0;
          lastTime = lastFrame;
        }
      } catch {
        if (frame.source === socket) {
          release();
          rendered = 0;
          reflect();
          notice("解码失败，请尝试切换浏览器");
        }
      } finally {
        if (frame.source === socket) send({ type: "ack", frame: frame.seq });
        image?.close?.();
        if (url) URL.revokeObjectURL(url);
      }
    }
  } finally {
    decoding = false;
  }
}
function resetCatalog() {
  clearTimeout(askTimer);
  catalogPage = -1;
  catalogDone = false;
  items = [];
  category = "all";
}
function loadPage(page) {
  clearTimeout(askTimer);
  if (catalogDone || !paired || condition !== "ready" || !game?.remote || !rendered) {
    catalogPage = -1;
    return;
  }
  catalogPage = page;
  send({ type: "catalog", page });
  askTimer = setTimeout(() => loadPage(page), 1500);
}
function gotCatalog(r) {
  if (r.page !== catalogPage || catalogDone) return;
  clearTimeout(askTimer);
  if (!r.data || r.data.waiting) {
    askTimer = setTimeout(() => loadPage(r.page), 300);
    return;
  }
  if (r.page === 0) items = [];
  if (Array.isArray(r.data.items)) items.push(...r.data.items);
  catalogDone = r.data.last;
  if (!catalogDone) loadPage(r.page + 1);
  if (modal === "catalog") renderItems();
}
function symbol(it) {
  const id = it.id;
  if (/belt|splitter/.test(id)) return "belt";
  if (/chest|storage-tank/.test(id)) return "storage";
  if (/pole|power|solar|accumulator|substation|electric-energy/.test(id)) return "power";
  if (/inserter/.test(id)) return "arm";
  if (/rail|train|wagon|locomotive/.test(id)) return "rail";
  if (/pipe|pump/.test(id)) return "pipe";
  if (it.category === "production") return "factory";
  if (it.category === "combat") return "guard";
  return "block";
}
function renderItems() {
  const groups = $("#groups"),
    list = $("#items");
  const categories = new Map([["all", t("全部")]]);
  if (recent.length) categories.set("recent", t("最近"));
  for (const it of items) categories.set(it.category, it.group);
  if (!categories.has(category)) category = "all";
  const previous = groups.scrollLeft;
  groups.replaceChildren();
  list.replaceChildren();
  for (const [value, label] of categories) {
    const b = document.createElement("button");
    b.textContent = label;
    b.classList.toggle("on", value === category);
    b.onclick = () => {
      category = value;
      $("#search").value = "";
      renderItems();
      list.scrollTop = 0;
    };
    groups.append(b);
  }
  groups.scrollLeft = previous;
  const q = $("#search").value.trim().toLowerCase();
  const ordered =
    category === "recent" && !q
      ? recent.map((id) => items.find((it) => it.id === id)).filter(Boolean)
      : items;
  for (const it of ordered) {
    if (
      q
        ? !(it.id + " " + it.name).toLowerCase().includes(q)
        : category !== "all" && category !== "recent" && category !== it.category
    )
      continue;
    const b = document.createElement("button");
    b.dataset.item = it.id;
    b.title = it.id;
    b.classList.toggle("on", it.id === game?.item);
    b.style.setProperty(
      "--tone",
      /express|bulk/.test(it.id)
        ? "#6ebaff"
        : /fast|long-handed/.test(it.id)
          ? "#ff8a74"
          : /belt|burner|splitter/.test(it.id)
            ? "#f8c867"
            : "#89cfba"
    );
    b.append(icon(symbol(it)), document.createTextNode(it.name));
    b.onclick = () => {
      recent = [it.id, ...recent.filter((id) => id !== it.id)].slice(0, 12);
      modalOpen("");
      send({ type: "action", action: "pick", id: it.id });
      notice(
        t("已选 %s · 轻点放置，长按连建").replace("%s", () => it.name),
        1600
      );
    };
    list.append(b);
  }
  if (!list.children.length) {
    const p = document.createElement("p");
    p.textContent = t(catalogDone ? "没有匹配的建筑，可试试原版 E。" : "正在读取游戏中的物品…");
    list.append(p);
  }
}

function disconnect(message = "") {
  release();
  reconnectEnabled = false;
  clearTimeout(retry);
  clearInterval(beat);
  const old = socket;
  socket = null;
  old?.close();
  pendingFrame = null;
  paired = connecting = false;
  secret = "";
  tries = 0;
  modalOpen("");
  player.hidden = true;
  $("#pair").hidden = false;
  $("#message").textContent = t(message);
  $("#join").disabled = false;
  $("#code").value = "";
  draw.clearRect(0, 0, screen.width, screen.height);
}
function connect() {
  if (connecting || !secret) return;
  clearTimeout(retry);
  connecting = true;
  const ws = new WebSocket(
    (location.protocol === "https:" ? "wss:" : "ws:") + "//" + location.host + "/connect"
  );
  socket = ws;
  $("#join").disabled = true;
  $("#message").textContent = t("正在连接…");
  const limit = setTimeout(() => {
    if (socket === ws && connecting) ws.close();
  }, 7000);
  ws.onopen = () => {
    if (socket === ws) send({ type: "hello", secret, mode });
  };
  ws.onmessage = (e) => {
    if (ws !== socket) return;
    if (typeof e.data !== "string") {
      kiloBytes += e.data.size / 1000;
      pendingFrame = { source: ws, blob: e.data, seq: ++received };
      void paint();
      return;
    }
    const m = JSON.parse(e.data);
    switch (m.type) {
      case "denied":
        if (m.error === "busy" && reconnectEnabled && tries < 3) {
          ws.close();
          return;
        }
        disconnect(
          {
            code: "配对码不正确或已更换",
            busy: "已有设备在控制游戏，请先断开",
            limit: "尝试次数过多，请稍后再试或重新扫码",
          }[m.error] || "连接被拒绝"
        );
        break;
      case "welcome":
        clearTimeout(limit);
        connecting = false;
        paired = reconnectEnabled = true;
        tries = 0;
        $("#pair").hidden = true;
        player.hidden = false;
        $("#code").value = "";
        $("#message").textContent = "";
        received = rendered = painted = kiloBytes = 0;
        lastTime = performance.now();
        resetCatalog();
        game = null;
        condition = "starting";
        modalOpen("");
        setQuality(quality);
        reflect();
        if (document.hidden) send({ type: "visibility", mode: "hidden" });
        clearInterval(beat);
        beat = setInterval(() => {
          if (socket !== ws) return;
          send({ type: "heartbeat" });
          if (!document.hidden && condition === "ready" && rendered && performance.now() - lastFrame > 4500)
            ws.close();
        }, 650);
        break;
      case "state":
        state(m);
        break;
      case "catalog":
        gotCatalog(m);
        break;
      case "notice":
        notice(m.text);
        break;
    }
  };
  ws.onclose = () => {
    clearTimeout(limit);
    if (socket !== ws) return;
    connecting = paired = false;
    release();
    clearInterval(beat);
    if (!reconnectEnabled || tries >= 7) {
      disconnect("无法连接，请检查主机地址、配对码与网络。");
      return;
    }
    condition = "offline";
    reflect();
    retry = setTimeout(connect, Math.min(3500, 500 * ++tries));
  };
}
function changeMode() {
  modalOpen("");
  release();
  const old = socket;
  socket = null;
  old?.close();
  clearInterval(beat);
  paired = connecting = false;
  selectMode(modeTouch() ? "desktop" : "touch");
  reconnectEnabled = true;
  condition = "starting";
  reflect();
  retry = setTimeout(connect, 300);
}
async function action(id) {
  if (id === "clear" || id === "map" || (id === "remove" && armed)) {
    clearTimeout(notices);
    $("#toast").hidden = true;
  }
  switch (id) {
    case "fit":
      if (inPanel()) {
        panel.reset(!panel.full);
        layout();
        return;
      }
      userFit = true;
      crop = !crop;
      layout();
      notice(crop ? "已铺满屏幕 · 边缘可能裁切" : "显示完整游戏画面");
      return;
    case "fullscreen":
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else if (document.documentElement.requestFullscreen)
          await document.documentElement.requestFullscreen();
        else notice("可添加到主屏幕后打开，获得更大画面。");
      } catch {
        notice("浏览器未允许全屏");
      }
      return;
    case "menu":
      modalOpen("settings");
      return;
    case "close":
      modalOpen("");
      return;
    case "leave":
      disconnect("已断开连接");
      return;
    case "switch":
      changeMode();
      return;
    case "build":
      if (armed) send({ type: "action", action: "clear" });
      $("#search").value = "";
      category = "all";
      modalOpen("catalog");
      renderItems();
      if (!catalogDone && catalogPage === -1) loadPage(0);
      return;
    case "zoomIn":
      gestures.zoom(1.32);
      return;
    case "zoomOut":
      gestures.zoom(1 / 1.32);
      return;
    case "redWire":
    case "greenWire":
      notice("依次点两个端点，再点取消放下电线");
      break;
    case "picker":
      modalOpen("");
      layout();
      break;
    case "remove":
      if (armed) id = "clear";
      else notice("拆除模式 · 轻点或长按框选", 1500);
      break;
    case "cut":
    case "copy":
      notice("长按后拖动框选，再轻点粘贴", 1800);
      break;
    case "escape":
      modalOpen("");
      break;
  }
  send({ type: "action", action: id });
}
const mouseModes = ["right", "middle", "up", "down"];
for (const b of $$("#panelTools button"))
  b.onclick = () => {
    b.blur();
    if (!inPanel() || !canPlay()) return;
    const id = b.dataset.panel;
    if (mouseModes.includes(id) || id === "ctrl" || id === "shift") {
      const on = !options.has(id);
      if (mouseModes.includes(id)) for (const value of mouseModes) options.delete(value);
      else {
        options.delete("up");
        options.delete("down");
      }
      if (id === "up" || id === "down") {
        options.delete("ctrl");
        options.delete("shift");
      }
      if (on) options.add(id);
      else options.delete(id);
      reflectOptions();
      if (on) notice(id === "up" || id === "down" ? "点一下要滚动的区域" : "轻点目标格，仅本次生效", 1000);
      return;
    }
    resetOptions();
    if (id === "number") {
      numberText = "";
      renderNumber();
      modalOpen("number");
      return;
    }
    panelCommand(id);
  };
let numberText = "";
function renderNumber() {
  $("#numberValue").textContent = numberText || "0";
  $("#writeValue").disabled = !/^-?\d{1,12}(?:\.\d{1,6})?$/.test(numberText) || numberText.length > 16;
}
for (const key of ["7", "8", "9", "⌫", "4", "5", "6", "±", "1", "2", "3", ".", "0"]) {
  const b = document.createElement("button");
  b.textContent = key;
  b.onclick = () => {
    if (key === "⌫") numberText = numberText.slice(0, -1);
    else if (key === "±") numberText = numberText.startsWith("-") ? numberText.slice(1) : "-" + numberText;
    else if (numberText.length < 16 && (key !== "." || !numberText.includes("."))) numberText += key;
    renderNumber();
  };
  $("#digits").append(b);
}
$("#erase").onclick = () => {
  numberText = "";
  renderNumber();
};
$("#writeValue").onclick = () => {
  if ($("#writeValue").disabled || !inPanel()) return;
  modalOpen("");
  panelCommand("number", { id: numberText });
};
$$("[data-do]").forEach(
  (b) =>
    (b.onclick = () => {
      b.blur();
      void action(b.dataset.do);
    })
);
$$("[data-mode]").forEach((b) => (b.onclick = () => selectMode(b.dataset.mode)));
$$("[data-language]").forEach(
  (b) =>
    (b.onclick = () => {
      localize(true);
      $("#message").textContent = "";
      for (const [id, label] of toolbar) $('#tools [data-do="' + id + '"] span').textContent = t(label);
      $("#switch").textContent = t(modeTouch() ? "切到键鼠" : "切到触屏");
      reflect();
    })
);
$$("[data-quality]").forEach((b) => (b.onclick = () => setQuality(b.dataset.quality)));
$("#shade").onclick = (e) => {
  if (e.target === $("#shade")) modalOpen("");
};
$("#search").oninput = () => {
  renderItems();
  $("#items").scrollTop = 0;
};
function updateHold() {
  gestures.delay = Number($("#hold").value);
  $("#delay").textContent = gestures.delay + " ms";
}
try {
  $("#magnify").checked = localStorage.getItem("factorypad-lens") !== "off";
  const saved = Number(localStorage.getItem("factorypad-hold"));
  if (saved >= 240 && saved <= 650) {
    $("#hold").value = saved;
    updateHold();
  }
} catch {}
$("#magnify").onchange = (e) => {
  try {
    localStorage.setItem("factorypad-lens", e.target.checked ? "on" : "off");
  } catch {}
};
$("#hold").oninput = () => {
  updateHold();
  try {
    localStorage.setItem("factorypad-hold", gestures.delay);
  } catch {}
};
$("#login").onsubmit = (e) => {
  e.preventDefault();
  const code = $("#code").value.replace(/\s/g, "");
  if (!/^\d{8}$/.test(code)) {
    $("#message").textContent = t("请输入完整的 8 位数字");
    return;
  }
  secret = code;
  connect();
};

function mouse(e, type, extra = {}) {
  const p = point(e);
  send({ type, x: p.x, y: p.y, button: e.button, ...extra });
}
screen.addEventListener("contextmenu", (e) => e.preventDefault());
screen.addEventListener("dragstart", (e) => e.preventDefault());
screen.addEventListener("pointerdown", (e) => {
  if (!canPlay()) return;
  e.preventDefault();
  screen.setPointerCapture(e.pointerId);
  if (modeTouch()) {
    if (game.remote && e.button === 0) gestures.begin(e.pointerId, point(e), armed);
  } else {
    pointerButtons.add(e.button);
    mouse(e, "down");
  }
});
screen.addEventListener("pointermove", (e) => {
  if (!canPlay()) return;
  if (modeTouch()) {
    gestures.move(e.pointerId, point(e));
    return;
  }
  // Chorded mouse presses only generate pointermove on the second button.
  if (e.button >= 0) {
    const pressed = !!(e.buttons & [1, 4, 2, 8, 16][e.button]);
    if (pressed !== pointerButtons.has(e.button)) {
      if (pressed) pointerButtons.add(e.button);
      else pointerButtons.delete(e.button);
      mouse(e, pressed ? "down" : "up");
      return;
    }
  }
  mouse(e, "move");
});
screen.addEventListener("pointerup", (e) => {
  if (modeTouch()) gestures.end(e.pointerId, point(e));
  else if (pointerButtons.delete(e.button)) mouse(e, "up");
});
screen.addEventListener("pointercancel", release);
screen.addEventListener("lostpointercapture", (e) => {
  if (gestures.points.has(e.pointerId) || pointerButtons.size) release();
});
screen.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    if (!canPlay() || !e.deltaY) return;
    if (modeTouch()) gestures.zoom(e.deltaY < 0 ? 1.23 : 1 / 1.23);
    else
      mouse(e, "wheel", {
        steps: -Math.sign(e.deltaY) * Math.min(5, Math.max(1, Math.round(Math.abs(e.deltaY) / 100))),
      });
  },
  { passive: false }
);
window.addEventListener("keydown", (e) => {
  if (!paired || e.metaKey || document.hidden) return;
  if (modal) {
    if (e.key === "Escape") {
      e.preventDefault();
      modalOpen("");
    }
    return;
  }
  if (modeTouch()) return;
  if (!canPlay() && !(condition === "paused" && ["Escape", "Pause"].includes(e.code))) return;
  if ((e.altKey && ["Tab", "F4"].includes(e.code)) || e.code.startsWith("Meta")) return;
  e.preventDefault();
  if (e.repeat || downKeys.has(e.code)) return;
  downKeys.add(e.code);
  send({ type: "key", code: e.code, down: true });
});
window.addEventListener("keyup", (e) => {
  if (downKeys.delete(e.code)) {
    e.preventDefault();
    send({ type: "key", code: e.code, down: false });
  }
});
window.addEventListener("blur", release);
window.addEventListener("pagehide", release);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    release();
    rendered = 0;
    reflect();
    if (paired) send({ type: "visibility", mode: "hidden" });
  } else if (paired) send({ type: "visibility", mode: "visible" });
  else if (reconnectEnabled && !connecting) connect();
});
window.addEventListener("orientationchange", () => {
  release();
  setTimeout(layout, 220);
});
document.addEventListener("fullscreenchange", () => {
  release();
  layout();
});

selectMode(mode);
if (/^#[0-9a-fA-F]{40}$/.test(location.hash)) {
  secret = location.hash.slice(1).toUpperCase();
  history.replaceState(null, "", location.pathname);
  connect();
}
