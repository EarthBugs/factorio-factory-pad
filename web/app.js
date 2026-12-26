import { Requests, Review } from "./review.js";
import { Plans } from "./plans.js";
import { Networks } from "./networks.js";
import { Overview } from "./overview.js";
import { World } from "./world.js";
import { Guides } from "./guides.js";
import { Trains } from "./trains.js";
import { connectIcons, receiveIcons, barrelColors, paceIcons } from "./game-icons.js";
import { Deck, PanelDrawer } from "./drawers.js";
import { MapGestures } from "./gestures.js";
import { PanelView } from "./panel.js";
import { localize, t } from "./locale.js";
import { art, MapView, unpackJSON } from "./atlas.js";
import { Inspector, problem, itemGroups, updateItemGrid } from "./station.js";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

// Short taps and keyboard clicks spring back without delaying their action.
const taps = new WeakMap();
document.addEventListener(
  "click",
  (event) => {
    const b = event.target.closest?.("button");
    if (
      !b ||
      b.disabled ||
      b.closest(".pulling") ||
      !b.animate ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    taps.get(b)?.cancel();
    taps.set(
      b,
      b.animate(
        [
          { scale: ".94", filter: "brightness(1.26)" },
          { scale: "1.025", offset: 0.6 },
          { scale: "1", filter: "brightness(1)" },
        ],
        { duration: 155, easing: "ease-out" }
      )
    );
  },
  true
);

// Chromium can deliver a complete touch after a pan without synthesizing
// the following click. Commit a stationary button tap at touchend and suppress
// only that touch's compatibility click. A drag never selects an item.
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
const draw = screen.getContext("2d", { alpha: false });
const icons = {
  planet: "M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM4 12c-7 7-1 9 10 3C24 9 25 3 18 6",
  alert: "M12 3 1.8 21h20.4L12 3ZM12 9v5m0 3v.1",
  stats: "M3 3v18h18M7 17v-6m5 6V5m5 12V8",
  science: "M8 3h8m-6 0v7L4 19q-1 2 2 2h12q3 0 2-2l-6-9V3M8 14h8",
  network: "M9 3h6v5H9zM2 16h6v5H2zM16 16h6v5h-6zM12 8v4M5 16v-4h14v4",
  locate: "M12 2v4m0 12v4M2 12h4m12 0h4M12 5a7 7 0 1 0 .01 0M12 10a2 2 0 1 0 .01 0",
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
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  build: "M3 7l9-5 9 5-9 5Z M3 7v10l9 5 3-2M12 12v10M21 7v4m-5 5h6m-3-3v6",
  rotate: "M3 9a9 9 0 1 1 1 9M3 3v6h6",
  copy: "M8 8h12v13H8z M5 16H3V3h12v2",
  upgrade: "M4 12l8-8 8 8M4 20l8-8 8 8",
  plans: "M5 3h15v18H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM8 3v18M11 8h6M11 12h4",
  library: "M3 4h5v16H3zM8 4h5v16H8zM14 5l4-1 4 15-4 1zM3 8h10M3 16h10",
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
const scriptOnly = document.documentElement.hasAttribute("data-script");
const toolbar = [
  ["build", "建造"],
  ["clipboard", "蓝图"],
  ["rotate", "旋转"],
  ["copy", "复制"],
  ["cut", "剪切"],
  ["paste", "粘贴"],
  ["remove", "拆除"],
  ["upgrade", "升级工具"],
  ["plans", "背包蓝图"],
  ["library", "蓝图库"],
  ["undo", "撤销"],
  ["redo", "重做"],
  ["clear", "取消"],
];
for (const [id, name] of toolbar) {
  const b = document.createElement("button");
  b.dataset.do = id;
  const caption = document.createElement("span");
  caption.textContent = t(name);
  b.append(icon(id === "clear" ? "x" : id === "clipboard" ? "grid" : id), caption);
  const slot = ["rotate", "clear"].includes(id)
    ? "#context"
    : ["copy", "cut", "paste", "remove", "upgrade", "plans", "library"].includes(id)
      ? "#clipboard"
      : "#tools";
  $(slot).append(b);
}

// The wire names stay compatible with older hosts. Streaming always needs
// an explicit choice, including on a hybrid laptop with a touch screen.
let mode = "touch";
const fine = matchMedia("(any-pointer: fine)");
const hover = matchMedia("(any-hover: hover)");
const mobileUA =
  navigator.userAgentData?.mobile ||
  /Android|iPhone|iPad|iPod|Mobile|IEMobile/i.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
let keyboardOrMouse = false;
const touchOnly = () =>
  !keyboardOrMouse &&
  !fine.matches &&
  !hover.matches &&
  (mobileUA || navigator.maxTouchPoints > 0 || matchMedia("(pointer: coarse)").matches);
function deviceOptions() {
  const phone = touchOnly();
  document.documentElement.classList.toggle("withMouse", !phone);
  $("#keyHelp").hidden = phone;
}
function revealDesktop() {
  if (keyboardOrMouse) return;
  keyboardOrMouse = true;
  deviceOptions();
}
for (const media of [fine, hover]) media.addEventListener?.("change", deviceOptions);
for (const name of ["pointermove", "pointerdown"])
  window.addEventListener(
    name,
    (e) => {
      if (e.isTrusted && e.pointerType === "mouse") revealDesktop();
    },
    { capture: true, passive: true }
  );
window.addEventListener(
  "keydown",
  (e) => {
    if (
      e.isTrusted &&
      !e.isComposing &&
      !e.target.matches?.("input,textarea,select") &&
      (e.code === "Escape" || e.code === "Tab" || /^Key[A-Z]$/.test(e.code))
    )
      revealDesktop();
  },
  true
);
let userFit = false;
let video = false,
  supportsVideo = !scriptOnly,
  pendingNative = null;
const dataView = () => mode === "touch" && !video && !!game?.pocket;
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
  compactCatalog = typeof DecompressionStream === "function",
  catalogDone = false;
let avcPlayer = null,
  avcModule = null,
  avcReceiving = false,
  videoLabel = "JPEG";
let pendingFrame = null,
  decoding = false,
  feedbackTimer;
let lensPoint = null,
  lensTimer;
const lens = $("#lens"),
  detail = lens.getContext("2d", { alpha: false });
let reconnectEnabled = false;
let codeRequired = true;
let readingPairing = false;
async function refreshPairing() {
  if (paired || connecting || readingPairing || document.hidden) return;
  readingPairing = true;
  try {
    const res = await fetch("/pairing", { cache: "no-store" });
    if (!res.ok) return;
    const { required } = await res.json();
    if (typeof required !== "boolean" || required === codeRequired || paired || connecting) return;
    // A revoked client must not reconnect automatically under a new policy.
    if (reconnectEnabled) disconnect("配对设置已更改，请重新连接。");
    codeRequired = required;
    secret = "";
    const field = $("#code");
    field.value = "";
    field.hidden = field.disabled = !required;
    field.required = required;
    $("#codePrompt").hidden = !required;
    $("#noCodePrompt").hidden = required;
    if ($("#message").textContent) $("#message").textContent = t("配对设置已更改，请重新连接。");
  } catch {
    // An unavailable host cannot authorise a connection. Retry on return.
  } finally {
    readingPairing = false;
  }
}
const downKeys = new Set(),
  pointerButtons = new Set();
const modeTouch = () => mode === "touch";
let nextMapEntry = 0;
function ensureTouchMap() {
  if (!paired || !modeTouch() || document.hidden || condition !== "ready" || !game) return;
  if (game.remote || game.gui) {
    nextMapEntry = 0;
    return;
  }
  // A lost game packet can be retried. This action only enters remote view.
  const now = performance.now();
  if (now < nextMapEntry) return;
  nextMapEntry = now + 1000;
  send({ type: "action", action: "enterMap" });
}
const canPlay = () =>
  paired &&
  condition === "ready" &&
  (!modal || (drawer.enabled && dataView())) &&
  rendered > 0 &&
  !document.hidden &&
  performance.now() - lastFrame < 1700;
const send = (o) => {
  if (socket?.readyState !== WebSocket.OPEN) return;
  if (socket.bufferedAmount > 65536 && ["move", "view"].includes(o.type)) return;
  if (o.type === "world" || (o.type === "station" && o.action !== "read")) map.belts.defer();
  if (o.type === "world" && o.action === "inspect") {
    paceIcons();
    map.inspectionUntil = performance.now() + 420;
  }
  if (["atlas", "pocket", "world"].includes(o.type)) o = { ...o, surface: game?.surface };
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
  const { cx, cy } = lensPoint;
  const plan = dataView() && review.mode === "blueprint" && !review.ink.hidden;
  // The map and the preview are independent canvases. Sample the same CSS
  // rectangle on both, including when device pixel ratio or orientation changes.
  const span = plan ? Math.max(48, Math.min(88, (map.camera?.px || 0) * 1.6)) : 48;
  detail.fillStyle = "#10171d";
  detail.fillRect(0, 0, 224, 224);
  for (const layer of plan ? [screen, review.ink] : [screen]) {
    const rect = layer.getBoundingClientRect();
    if (!rect.width || !rect.height) continue;
    const sx = layer.width / rect.width,
      sy = layer.height / rect.height;
    detail.drawImage(
      layer,
      (cx - rect.left - span / 2) * sx,
      (cy - rect.top - span / 2) * sy,
      span * sx,
      span * sy,
      0,
      0,
      224,
      224
    );
  }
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
let feedbackBox;
function positionFeedback() {
  const el = $("#feedback");
  if (!feedbackBox || el.hidden || !map.camera) return;
  const { x, y, w, h } = feedbackBox;
  const at = map.pixel(x + w / 2, y + h / 2);
  const px = map.camera.px;
  el.style.left = at.x + "px";
  el.style.top = at.y + "px";
  el.style.width = w * px + "px";
  el.style.height = h * px + "px";
  el.style.setProperty("--edge", Math.min(4, Math.max(1, px * 0.12)) + "px");
  el.dataset.bounds = [x, y, w, h].join(",");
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
  feedbackBox = dataView() && map.camera ? map.selection(p.x, p.y) : null;
  if (feedbackBox) positionFeedback();
  else {
    const rect = stage.getBoundingClientRect();
    el.style.width = el.style.height = "40px";
    el.style.left = p.cx - rect.left + "px";
    el.style.top = p.cy - rect.top + "px";
  }
  el.style.setProperty("--delay", (delay || 0) + "ms");
  el.className = state;
  if (state === "tap") feedbackTimer = setTimeout(() => (el.hidden = true), 320);
}
const map = new MapView(
  screen,
  send,
  () => {
    trains.paint();
    guides.paint();
    review.paint();
    positionFeedback();
    if (review.mode !== "blueprint") drawLens();
    if (screen.dataset.map !== "ready") screen.dataset.map = "ready";
  },
  (code) => notice(problem(code))
);
const lodSlider=$("#lodThreshold");
function applyLodSetting() {
  $("#lodValue").value=lodSlider.value+"%";
  map.lod.setThreshold(lodSlider.valueAsNumber);
}
try {
  const saved=Number(localStorage.getItem("factorypad-lod-threshold"));
  if (saved>=50 && saved<=200) lodSlider.value=String(saved);
} catch {}
applyLodSetting();
lodSlider.oninput=applyLodSetting;
lodSlider.onchange=()=>{
  applyLodSetting();
  try {localStorage.setItem("factorypad-lod-threshold",lodSlider.value);} catch {}
};
map.onSlow=()=>notice("地图绘制低于 30 FPS。打开设置，把「地图细节切换时机」向右调，可减轻负担。",6800);
const rpc = new Requests(send);
const review = new Review(map, rpc, modalOpen, notice, action);
const guides = new Guides(map, rpc, notice, action, touchOnly);
review.guides = guides;
const trains = new Trains($("#trains"), map, rpc, modalOpen, notice, (p) =>
  inspector.inspect({type:"world", id:"empty", mode:"left", action:"inspect", x:p.x, y:p.y})
);
review.onPreview = drawLens;
const plans = new Plans(rpc, modalOpen, notice, review);
review.onSave = (token, source) => plans.open(token, source);
stage.addEventListener("toolsize", () => {
  map.coverX = Number(stage.dataset.coverX || 0);
  map.coverY = Number(stage.dataset.coverY || 0);
  if (review.mode) review.paint();
});
const networks = new Networks($("#net"), rpc, modalOpen, action);
const overview = new Overview($("#overview"), rpc, modalOpen, notice);
const world = new World(
  $("#world"),
  rpc,
  modalOpen,
  notice,
  map,
  () => !!review.mode || game?.item !== "empty"
);
function setLayer(key, value, remember = false) {
  map[key] = !!value;
  for (const b of $$('[data-do="' + key + '"]')) {
    b.classList.toggle("on", map[key]);
    b.setAttribute("aria-pressed", String(map[key]));
  }
  if (remember) {
    try {
      localStorage.setItem("factorypad-" + key, value ? "on" : "off");
    } catch {}
    map.invalidate();
    if (map.active) map.refresh(true, 5);
  }
}
for (const key of ["alt", "robots"]) {
  let enabled = false;
  try {
    enabled = localStorage.getItem("factorypad-" + key) === "on";
  } catch {}
  setLayer(key, enabled || (key==="robots" && new URLSearchParams(location.search).get("lod")==="1"));
}
const drawer = new PanelDrawer(() => modalOpen(""));
const deck = new Deck(rpc, showQuickPicker, notice, () => {
  review.reset();
  review.item = null;
  networks.cancel();
});
let drawerClose,
  quickItems = [],
  quickRun = 0,
  quickDone = false;
const inspector = new Inspector($("#station"), send, modalOpen, notice, {
  available: () => supportsVideo,
  network: (pos, tab) => networks.open(pos, tab),
  stock: (fields) => rpc.ask("network", { mode: "slot", ...fields }),
  channel: (fields) => rpc.ask("network", { mode: "attached", ...fields }),
  train: (id) => trains.open(id),
  open: (token) => {
    pendingNative = token;
    toggleVideo(true);
  },
});
function toggleVideo(value) {
  if (!supportsVideo || !modeTouch()) return;
  if (!value && inPanel()) panelCommand("back");
  modalOpen("");
  release();
  send({ type: "video", down: value });
}
function mapCommand(m) {
  if (m.type === "release") {
    review.abort();
    send(m);
    return;
  }
  if (m.type === "view") {
    map.view(m);
    return;
  }
  if (!map.active || !map.ready || game.gui) return;
  const p = map.world(m.x, m.y);
  if (trains.aim) {
    if (m.type === "tap") trains.select(p);
    return;
  }
  if (m.type === "tap" && game.item === "empty" && !review.mode && !networks.target &&
      (!modal || modal === "station" || modal === "trains") && trains.hit(p)) return;
  if (modal) {
    if ((modal === "station" || (modal === "trains" && !trains.dialog)) && m.type === "tap" && game.item === "empty") {
      inspector.inspect({ type: "world", id: "empty", mode: "left", action: "inspect", ...p });
    }
    return;
  }
  if (networks.target) {
    if (m.type === "tap") networks.tap(p);
    return;
  }
  if (!review.mode && guides.gesture(m, p, () => send({type:"world",id:game.item,mode:"left",action:"build",...p}))) return;
  if (review.gesture(m)) return;
  if (m.type !== "tap") return;
  const id = game.item,
    req = { type: "world", id, mode: "left", ...p };
  if (id === "empty") inspector.inspect({ ...req, action: "inspect" });
  else send({ ...req, action: ["red-wire", "green-wire", "copper-wire"].includes(id) ? "wire" : "build" });
}
const panel = new PanelView();
const inPanel = () => Boolean(modeTouch() && !dataView() && game?.remote && game.gui > 0);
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
  if (dataView()) {
    mapCommand(m);
    return;
  }
  if (modeTouch() && video && game?.pocket && !inPanel() && m.type !== "view" && m.type !== "release") {
    if (game.item !== "empty" || m.type !== "tap") return;
  }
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
        button: options.has("right") || m.action === "right" ? 2 : options.has("middle") ? 1 : 0,
        shift: options.has("shift"),
        ctrl: options.has("ctrl"),
      });
    }
    resetOptions();
  } else send(m);
}
const gestures = new MapGestures(gestureMessage, feel);
function release() {
  altKey = null;
  stopMapKeys();
  rightPointer = null;
  gestures.abort();
  review.abort();
  resetOptions();
  downKeys.clear();
  pointerButtons.clear();
  if (paired) send({ type: "release" });
  armed = false;
  player.classList.remove("removing");
}
function selectMode(value) {
  mode = value === "desktop" ? "desktop" : "touch";
  deviceOptions();
  $$("#login [data-mode]").forEach((b) => {
    b.classList.toggle("on", b.dataset.mode === mode);
    b.setAttribute("aria-pressed", String(b.dataset.mode === mode));
  });
  player.classList.toggle("touch", modeTouch());
  $("#touchHelp").hidden = !modeTouch();
  $("#desktopHelp").hidden = modeTouch();
  $("#switch").textContent = t(modeTouch() ? "切到串流模式" : "切到简洁模式");
  userFit = false;
  crop = false;
}
function layout() {
  if (!screen.width || !stage.clientWidth) return;
  if (dataView()) {
    map.resize();
    return;
  }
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
// MapView.resize already refreshes exactly when its pixel bounds change.
// A second refresh here cancels the first page on high-latency links.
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
const sheets = $$("#machineDrawer > .sheet");
function modalOpen(name) {
  if (modal === name && name) return;
  clearTimeout(drawerClose);
  const shade = $("#shade");
  const leaving = !name && drawer.enabled;
  if (modal === "station") inspector.close(leaving);
  if (modal === "net") networks.close(leaving);
  if (modal === "plans") plans.close();
  if (modal === "overview") overview.close();
  if (modal === "world") world.close();
  if (modal === "trains") trains.close();
  if (modal === "catalog") {
    deck.picking = null;
    quickRun++;
  }
  modal = name;
  $('[data-do="clipboard"]').setAttribute("aria-expanded", String(name === "blueprints"));
  shade.classList.toggle("leaving", leaving);
  const conceal = () => {
    shade.hidden = true;
    drawer.node.hidden = true;
    $("#station").replaceChildren();
    $("#net").replaceChildren();
  };
  if (name) {
    stopMapKeys();
    // A completed tap can open a drawer before its grid highlight fades.
    // Cancel ongoing contacts, but let the finished tap keep its timer.
    if (gestures.phase !== "idle") gestures.abort();
    shade.hidden = false;
    shade.classList.toggle("drawerView", modeTouch());
    for (const sheet of sheets) {
      sheet.hidden = sheet.id !== (name === "number" ? "numberPad" : name);
      if (!sheet.hidden) {
        sheet.scrollTop = 0;
        for (const el of sheet.querySelectorAll("#items,.itemGroups,#breakdown")) el.scrollTo(0, 0);
      }
    }
    if (modeTouch()) drawer.show(name);
    else {
      drawer.hide(true);
      drawer.node.hidden = false;
      release();
    }
  } else {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    drawer.hide(!leaving);
    if (leaving) drawerClose = setTimeout(conceal, 200);
    else conceal();
  }
}
function setQuality(q) {
  quality = q;
  $$("[data-quality]").forEach((b) => b.classList.toggle("on", b.dataset.quality === q));
  if (paired && (!scriptOnly || !modeTouch()))
    send({ type: "quality", mode: q, code: avcModule ? "avc" : "jpeg" });
}
// Temporary sharing can open before Factorio has finished loading a save.
// Recheck once on entering the game. A normal mod page needs no extra request.
let checkingWeb = false;
function state(data) {
  const old = game;
  game = data.game || null;
  const before = condition;
  const oldVideo = video;
  video = modeTouch() ? data.video === true : true;
  supportsVideo = !scriptOnly && data.supportsVideo !== false;
  gestures.continuous = dataView();
  if (oldVideo !== video) {
    rendered = 0;
    pendingFrame = null;
    gestures.abort();
    map.clear();
    delete screen.dataset.map;
    $("#performance").textContent = "";
  }
  condition = data.condition;
  if (condition === "ready" && before !== "ready" && !checkingWeb &&
      !document.documentElement.hasAttribute("data-mod-web")) {
    checkingWeb = true;
    fetch("/web-version", { cache: "no-store" })
      .then(async (r) => {
        if (r.status === 503 || (r.ok && (await r.text()).startsWith("mod/"))) location.reload();
      })
      .catch(() => {})
      .finally(() => { checkingWeb = false; });
  }
  if (before === "ready" && condition !== "ready") {
    stopDecoder();
    release();
    rendered = 0;
    modalOpen("");
  }
  if (old?.tick > game?.tick || condition === "waiting") {
    resetCatalog();
    world.reset();
    map.clear();
    if (modal === "station") modalOpen("");
  }
  ensureTouchMap();
  const dataReady = dataView() && condition === "ready" && !document.hidden;
  if (dataReady) {
    lastFrame = performance.now();
    rendered = 1;
    if ($("#performance").textContent !== t("数据")) $("#performance").textContent = t("数据");
  }
  if (old?.surface !== game?.surface || old?.tick > game?.tick) {
    if (old?.surface && game?.surface && !(old.tick > game.tick)) world.remember(old.surface);
    review.reset();
    networks.cancel();
    trains.reset();
    guides.stop();
    if (modal === "trains") modalOpen("");
    if (["details", "plans", "station", "net", "overview", "world"].includes(modal)) modalOpen("");
  }
  map.sync(game, dataReady);
  const live = dataReady && game.remote && !game.gui;
  guides.sync(game,live);
  trains.sync(game,live);
  world.sync(dataReady, old?.surface !== game?.surface);
  if (modal === "station" && (!dataReady || game.gui || game.item !== "empty" || !game.remote)) modalOpen("");
  if (!map.active) delete screen.dataset.map;
  if (old?.gui !== game?.gui || old?.remote !== game?.remote) {
    gestures.abort();
    resetOptions();
    panel.reset();
    if (modal === "number") modalOpen("");
    layout();
  }
  armed = Boolean(data.armed) && condition === "ready";
  review.sync(game, dataReady && game.remote && !game.gui, armed);
  if (!dataReady || !game.remote || game.gui) networks.cancel();
  reflect(true);
}
let lastControls;
function reflect(poll = false) {
  const ok = condition === "ready" && game && rendered > 0;
  const needsMap = ok && modeTouch() && !game.remote;
  const blocked = ok && dataView() && game.remote && game.gui > 0;
  // Polls update the world clock even when all visible controls are the
  // same. Do not rebuild labels or force a layout in the middle of a pan.
  const controls =
    ok && dataView()
      ? [
          game.surface,
          game.gui,
          game.remote,
          game.item,
          armed,
          supportsVideo,
          touchOnly(),
          items.length,
        ].join("|")
      : null;
  if (poll && controls && controls === lastControls && (catalogDone || catalogPage !== -1)) return;
  lastControls = controls;
  player.classList.toggle("pocket", !!dataView());
  const interrupted = condition === "paused" && game;
  const prompts = {
    waiting: ["等待单人游戏", "请在主机启用模组，从 FactoryPad 启动游戏并载入单人存档。"],
    blocked: ["游戏内面板已打开", "点返回游戏关闭面板，继续使用简洁模式。"],
    upgrade: ["请更新模组", "请在游戏中更新模组，载入存档后点「掌上工厂」查看启动器要求。"],
    minimized: ["游戏已最小化", "恢复游戏窗口，或切回简洁模式。"],
    window: ["没有可串流的游戏窗口", "当前游戏没有可见窗口，仍可用简洁模式操作地图。"],
    unavailable: ["桌面暂不可用", "请检查电脑是否锁屏或已断开登录。"],
    paused: [
      "游戏未响应",
      "如果游戏已暂停，请返回游戏或解除暂停。否则请确认已启用模组，且正在运行单人存档。",
    ],
    background: ["游戏已切到后台", "请把主机上的游戏窗口切回前台。"],
    capture: ["无法取得游戏画面", "请检查游戏窗口，建议用窗口模式。"],
    offline: ["正在重新连接", "连接中断时会自动释放按键。"],
    map: game?.gui
      ? ["游戏内面板已打开", "请在电脑上关闭游戏内面板，随后会自动打开地图。"]
      : ["正在打开地图", "拖动平移，双指缩放。长按后拖动可以框选。"],
    starting: ["正在连接游戏", "正在接收实时画面…"],
  };
  const [title, hint] = (prompts[needsMap ? "map" : blocked ? "blocked" : condition] || prompts.starting).map(
    t
  );
  $("#cover").hidden = Boolean(ok && !needsMap && !blocked);
  $("#reason").textContent = title;
  $("#hint").textContent = hint;
  $('[data-do="resume"]').hidden = !interrupted && !blocked;
  $('[data-do="unpause"]').hidden = !interrupted || (scriptOnly && modeTouch());
  $("#returnSimple").hidden = modeTouch() || ok || !paired;
  $("#dot").classList.toggle("live", Boolean(ok));
  const watching = !!(game?.pocket && video && modeTouch());
  $("#zoom").hidden = !ok || needsMap || blocked || dataView();
  $("#network").hidden = !dataView() || !ok || needsMap || blocked;
  for (const id of ["altMode", "surfaceList", "alerts"]) $("#" + id).hidden = $("#network").hidden;
  const fit = $("header [data-do=fit]");
  if (fit.dataset.kind !== (dataView() ? "locate" : "fit")) {
    fit.dataset.kind = dataView() ? "locate" : "fit";
    fit.replaceChildren(icon(fit.dataset.kind));
  }
  fit.title = t(dataView() ? "回到角色位置" : "铺满 / 完整");
  fit.setAttribute("aria-label", fit.title);
  if (dataView()) fit.classList.remove("on");
  $("#tools").hidden = inPanel() || watching;
  deck.sync(modeTouch() && !inPanel() && !watching, !!(ok && dataView() && game.remote && !blocked));
  $("#watchTools").hidden = !watching || inPanel() || !ok || needsMap;
  $("#quality").hidden = dataView() || (scriptOnly && modeTouch());
  $("#picker").hidden = dataView() || scriptOnly;
  const toggle = $('[data-do="video"]');
  toggle.hidden = !supportsVideo || !modeTouch() || !game?.pocket;
  toggle.textContent = t(video ? "关闭串流，回到简洁模式" : "开启原版画面串流");
  $("#panelTools").hidden = !inPanel();
  $("#wires").hidden = !!game?.pocket || !modeTouch() || !ok || needsMap || inPanel() || blocked;
  for (const b of $$("#panelTools button")) b.disabled = !ok;
  player.classList.toggle("removing", armed);
  const held = game?.item || "empty";
  $("#context").hidden =
    watching || !modeTouch() || !ok || needsMap || blocked || inPanel() || (held === "empty" && !armed);
  $('[data-do="rotate"]').hidden = [
    "empty",
    "deconstruction-planner",
    "copy-paste-tool",
    "cut-paste-tool",
    "upgrade-planner",
    "red-wire",
    "green-wire",
    "copper-wire",
  ].includes(held);
  const labels = {
    "copy-paste-tool": touchOnly() ? "复制 · 长按框选" : "复制 · 右键框选",
    "cut-paste-tool": touchOnly() ? "剪切 · 长按框选" : "剪切 · 右键框选",
    "upgrade-planner": touchOnly() ? "升级 · 长按框选" : "升级 · 右键框选",
    blueprint: dataView() ? (touchOnly() ? "长按移动蓝图" : "右键拖动蓝图") : "粘贴 · 轻点放置",
    "deconstruction-planner": "请先点「蓝图 → 拆除」",
    "red-wire": "红线",
    "green-wire": "绿线",
    "copper-wire": "铜线",
    empty: modeTouch() || game?.remote ? "地图" : "角色视图",
  };
  const name = items.find((x) => x.id === held)?.name;
  for (const b of $$("#wires button, #extras [data-do$='Wire']"))
    b.classList.toggle("selected", held === b.dataset.do.replace("Wire", "-wire"));
  $("#tool").textContent =
    ok && !needsMap
      ? armed
        ? t("拆除中 · 点取消退出")
        : inPanel()
          ? (game.gui === 3 ? t("原版建造栏") : t("机器与物品")) +
            (held !== "empty" ? " · " + (name || held) : "")
          : t(labels[held]) || name || held
      : title;
  for (const button of $$("#tools button,#context button,#clipboard button")) {
    const id = button.dataset.do;
    if (id === "plans" || id === "upgrade" || id === "library") button.hidden = !dataView();
    button.disabled = !ok || needsMap || blocked;
    const selected =
      (armed && (id === "remove" || id === "clipboard")) ||
      (id === "clipboard" &&
        ["blueprint", "copy-paste-tool", "cut-paste-tool", "upgrade-planner"].includes(held)) ||
      (id === "copy" && held === "copy-paste-tool") ||
      (id === "cut" && held === "cut-paste-tool") ||
      (id === "upgrade" && held === "upgrade-planner") ||
      (id === "paste" && held === "blueprint");
    button.classList.toggle("selected", selected);
    if (id === "remove") button.setAttribute("aria-pressed", String(armed));
  }
  if (ok && game.remote && modeTouch() && !catalogDone && catalogPage === -1) loadPage(0);
  $("#streamInfo").textContent =
    dataView() || (scriptOnly && modeTouch())
      ? t("简洁模式 · 未启用串流")
      : rendered
        ? `${videoLabel}   /   ${screen.width} × ${screen.height}   /   ${fps} FPS   /   ${mbps} Mbps`
        : "";
}
function stopDecoder() {
  avcPlayer?.close();
  avcPlayer = null;
  pendingFrame = null;
}
function configureStream(ws, config) {
  stopDecoder();
  avcReceiving = config.codec !== "jpeg";
  videoLabel = avcReceiving ? "H.264 " + config.encoder : "JPEG";
  if (!avcReceiving || document.hidden || modeTouch()) return;
  const fallback = () => {
    if (ws !== socket) return;
    stopDecoder();
    avcModule = null;
    release();
    rendered = 0;
    reflect();
    setQuality(quality);
  };
  try {
    avcPlayer = new avcModule.AvcPlayback(
      config,
      (image, seq) => {
        if (ws !== socket || document.hidden || condition !== "ready" || modeTouch()) return;
        drawStream(image, seq);
        send({ type: "ack", frame: seq });
      },
      fallback
    );
  } catch {
    fallback();
  }
}
function drawStream(image, seq) {
  const width = image.videoWidth || image.width;
  const height = image.videoHeight || image.height;
  if (screen.width !== width || screen.height !== height || !rendered) {
    screen.width = width;
    screen.height = height;
    layout();
  }
  draw.drawImage(image, 0, 0);
  drawLens();
  const first = !rendered;
  rendered = seq;
  painted++;
  lastFrame = performance.now();
  if (first) reflect();
  if (pendingNative && video) {
    send({ type: "ack", frame: seq });
    send({ type: "station", gui: pendingNative, action: "native" });
    pendingNative = null;
  }
  if (lastFrame - lastTime >= 1000) {
    fps = Math.round((painted * 1000) / (lastFrame - lastTime));
    mbps = ((kiloBytes * 8) / (lastFrame - lastTime)).toFixed(1);
    $("#performance").textContent = fps + " FPS";
    kiloBytes = painted = 0;
    lastTime = lastFrame;
  }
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
        if (frame.source !== socket || document.hidden || condition !== "ready" || dataView() || avcReceiving)
          continue;
        drawStream(image, frame.seq);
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
  quickItems = [];
  quickRun++;
  quickDone = false;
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
  send({ type: "catalog", page, mode: compactCatalog ? "packed" : undefined });
  askTimer = setTimeout(() => loadPage(page), 1500);
}
async function gotCatalog(r) {
  if (r.page !== catalogPage || catalogDone) return;
  if (r.data?.packed) {
    const pending = askTimer;
    const source = socket;
    const stale = () => pending !== askTimer || source !== socket || r.page !== catalogPage || catalogDone;
    try {
      const rows = await unpackJSON(r.data.packed);
      if (stale()) return;
      if (!Array.isArray(rows)) throw Error("catalog");
      r.data.items = rows;
    } catch {
      if (stale()) return;
      compactCatalog = false;
      return loadPage(r.page);
    }
  }
  clearTimeout(askTimer);
  if (!r.data || r.data.waiting) {
    askTimer = setTimeout(() => loadPage(r.page), 300);
    return;
  }
  if (r.page === 0) {
    items = [];
    barrelColors(r.data.barrels);
  }
  if (Array.isArray(r.data.items)) items.push(...r.data.items);
  catalogDone = r.data.last;
  if (!catalogDone) loadPage(r.page + 1);
  if (modal === "catalog") renderItems();
}
async function showQuickPicker(hasValue) {
  category = "all";
  $("#search").value = "";
  $("#catalogTitle").textContent = t("快捷栏") + " · " + deck.picking.page + " / " + deck.picking.button;
  $("#unsetSlot").hidden = !hasValue;
  modalOpen("catalog");
  renderItems();
  if (quickDone) return;
  const run = ++quickRun;
  quickItems = [];
  try {
    for (let page = 0; page < 4096 && run === quickRun;) {
      const r = await rpc.ask("quick", { mode: "items", page });
      if (run !== quickRun) return;
      if (r.waiting) {
        await new Promise((resolve) => setTimeout(resolve, 110));
        continue;
      }
      quickItems.push(...Object.values(r.items || {}));
      page++;
      quickDone = r.last;
      renderItems();
      if (r.last) return;
    }
  } catch (e) {
    if (run === quickRun) notice(problem(e.message));
  }
}
$("#unsetSlot").onclick = () => {
  deck.assign(null);
  modalOpen("");
};
const catalogButtons = new WeakMap();
function renderItems() {
  const groups = $("#groups"),
    list = $("#items");
  const source = deck.picking ? quickItems : items;
  const categories = new Map([["all", t("全部")]]);
  if (recent.length && !deck.picking) categories.set("recent", t("最近"));
  for (const it of source) categories.set(it.category, it.group);
  if (!categories.has(category)) category = "all";
  const q = $("#search").value.trim().toLowerCase();
  itemGroups(groups, categories, q ? "all" : category, (value) => {
    category = value;
    $("#search").value = "";
    renderItems();
    list.scrollTo(0, 0);
  });
  const nodes = [];
  const ordered =
    category === "recent" && !q
      ? recent.map((id) => items.find((it) => it.id === id)).filter(Boolean)
      : source;
  for (const it of ordered) {
    if (
      q
        ? !(it.id + " " + it.name).toLowerCase().includes(q)
        : category !== "all" && category !== "recent" && category !== it.category
    )
      continue;
    const cached = catalogButtons.get(it);
    if (cached) {
      cached.classList.toggle("on", it.id === game?.item);
      nodes.push(cached);
      continue;
    }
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
    b.append(art(it.id), document.createTextNode(it.name));
    b.onclick = () => {
      if (deck.picking) {
        deck.assign(it.id);
        modalOpen("");
        return;
      }
      recent = [it.id, ...recent.filter((id) => id !== it.id)].slice(0, 12);
      modalOpen("");
      send({ type: "action", action: "pick", id: it.id });
      notice(
        t(dataView() && game?.pocket >= 3 ? "已选 %s · 点地图选择位置" : "已选 %s · 轻点放置").replace("%s", () => it.name),
        1100
      );
    };
    catalogButtons.set(it, b);
    nodes.push(b);
  }
  updateItemGrid(
    list,
    nodes,
    nodes.length
      ? ""
      : t((deck.picking ? quickDone : catalogDone) ? "没有匹配的建筑" : "正在读取游戏中的物品…")
  );
}

let releasing = null;
function retireSocket() {
  stopDecoder();
  const old = socket;
  socket = null;
  if (!old) return;
  if (paired && old.readyState !== WebSocket.CLOSED) {
    // The host grants control to one client. A rapid rejoin must wait for
    // the old connection to finish its close handshake and release input.
    releasing = old;
    const finish = () => {
      if (releasing === old) releasing = null;
    };
    old.addEventListener("close", () => setTimeout(finish, 60), { once: true });
    setTimeout(finish, 2200);
  }
  old.close();
}
function disconnect(message = "") {
  connectIcons(null);
  release();
  trains.reset();
  guides.stop();
  map.clear();
  review.reset();
  rpc.reset();
  inspector.close();
  networks.cancel();
  pendingNative = null;
  reconnectEnabled = false;
  clearTimeout(retry);
  clearInterval(beat);
  retireSocket();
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
  refreshPairing();
  draw.clearRect(0, 0, screen.width, screen.height);
}
function connect() {
  if (paired || connecting || (codeRequired && !secret)) return;
  clearTimeout(retry);
  if (releasing) {
    $("#join").disabled = true;
    $("#message").textContent = t("正在连接…");
    retry = setTimeout(connect, 85);
    return;
  }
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
  ws.onopen = async () => {
    let module = null;
    if (!modeTouch()) {
      try {
        const decoder = await import("./stream.js");
        if (decoder.canPlayAvc()) module = decoder;
      } catch {
        // The JPEG path also works on older browsers and hosts.
      }
    }
    if (socket !== ws) return;
    avcModule = module;
    avcReceiving = false;
    videoLabel = "JPEG";
    if (module) ws.binaryType = "arraybuffer";
    if (socket === ws) send({ type: "hello", secret, mode });
  };
  ws.onmessage = (e) => {
    if (ws !== socket) return;
    if (typeof e.data !== "string") {
      if ((scriptOnly && modeTouch()) || dataView()) {
        // Drain an in-flight frame during a mode switch without decoding it.
        send({ type: "ack", frame: ++received });
        return;
      }
      kiloBytes += (e.data.byteLength ?? e.data.size) / 1000;
      if (avcReceiving) {
        ++received;
        if (avcPlayer) avcPlayer.push(e.data, received);
        else send({ type: "ack", frame: received });
        return;
      }
      const blob = e.data instanceof Blob ? e.data : new Blob([e.data], { type: "image/jpeg" });
      pendingFrame = { source: ws, blob, seq: ++received };
      void paint();
      return;
    }
    const m = JSON.parse(e.data);
    switch (m.type) {
      case "icons":
        receiveIcons(m);
        break;
      case "stream":
        if (!modeTouch()) configureStream(ws, m);
        break;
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
        connectIcons(modeTouch() ? send : null);
        nextMapEntry = 0;
        world.reset();
        trains.reset();
        guides.stop();
        tries = 0;
        $("#pair").hidden = true;
        player.hidden = false;
        $("#code").value = "";
        $("#message").textContent = "";
        received = rendered = painted = kiloBytes = 0;
        $("#performance").textContent = "";
        lastTime = performance.now();
        resetCatalog();
        game = null;
        map.clear();
        review.reset();
        rpc.reset();
        inspector.close();
        networks.cancel();
        pendingNative = null;
        video = !modeTouch();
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
      case "pocket":
        rpc.accept(m);
        break;
      case "atlas":
        void map.accept(m);
        break;
      case "world":
        if (m.error) notice(problem(m.error));
        map.refresh();
        break;
      case "station":
        if (dataView()) inspector.accept(m);
        break;
      case "catalog":
        void gotCatalog(m);
        break;
      case "notice":
        notice(m.text === "要拆除，请先点下方的「拆除」" ? "请先点「蓝图 → 拆除」" : m.text);
        break;
    }
  };
  ws.onclose = () => {
    clearTimeout(limit);
    if (socket !== ws) return;
    connectIcons(null);
    stopDecoder();
    connecting = paired = false;
    release();
    clearInterval(beat);
    if (!reconnectEnabled || tries >= 7) {
      disconnect("无法连接，请检查主机地址、配对码与网络。");
      return;
    }
    map.clear();
    review.reset();
    rpc.reset();
    modalOpen("");
    condition = "offline";
    reflect();
    retry = setTimeout(connect, Math.min(3500, 500 * ++tries));
    refreshPairing();
  };
}
function changeMode() {
  modalOpen("");
  release();
  retireSocket();
  clearInterval(beat);
  paired = connecting = false;
  selectMode(modeTouch() ? "desktop" : "touch");
  reconnectEnabled = true;
  condition = "starting";
  reflect();
  retry = setTimeout(connect, 300);
}
async function action(id) {
  if (id === "saveGame") {
    const button = $('[data-do="saveGame"]');
    if (button.disabled || !dataView()) return;
    button.disabled = true;
    try {
      const result = await rpc.ask("surfaces", { mode: "save-game" });
      if (!result.requested) throw Error("unsupported");
      notice("已请求游戏保存到 _autosave-FactoryPad", 4000);
    } catch (e) {
      notice(e.message === "saving" ? "刚刚已请求保存，请稍后再试" : "未收到保存确认，请检查游戏连接和暂停状态", 4500);
    } finally {
      button.disabled = false;
    }
    return;
  }
  if (id === "trains") {
    if (dataView() && map.active && !review.mode && game.item === "empty") trains.open();
    else notice("请先放下手里的工具");
    return;
  }
  if (trains.aim && !["zoomIn","zoomOut","fullscreen"].includes(id)) trains.reset();
  if (id === "alt" || id === "robots") {
    setLayer(id, !map[id], true);
    return;
  }
  if (id === "surfaces" || id === "alerts") {
    if (dataView() && map.active) world.open(id);
    return;
  }
  if (id === "home") id = "fit";
  if (
    [
      "build",
      "copy",
      "cut",
      "paste",
      "remove",
      "upgrade",
      "plans",
      "library",
      "redWire",
      "greenWire",
      "copperWire",
    ].includes(id) &&
    deck.enabled &&
    deck.level === 2
  )
    deck.settle(1);
  if (id === "cancelTarget") {
    networks.cancel();
    return;
  }
  if (id === "statistics" || id === "research") {
    if (deck.enabled && dataView()) overview.open(id);
    return;
  }
  if (id === "network" && map.camera) {
    networks.open({ x: map.camera.x, y: map.camera.y });
    return;
  }
  if (id === "stopVideo") id = "video";
  if (id === "nativePicker") id = "picker";
  if (
    [
      "clear",
      "pick",
      "build",
      "cut",
      "copy",
      "paste",
      "upgrade",
      "remove",
      "redWire",
      "greenWire",
      "copperWire",
      "undo",
      "redo",
    ].includes(id)
  ) {
    networks.cancel();
    if (review.mode && !review.submitting && id !== "build") {
      review.reset();
      if (id === "paste" || id === "undo" || id === "redo") review.item = null;
    }
  }
  if (!["clipboard", "close", "plans", "library"].includes(id) && modal === "blueprints") modalOpen("");
  if (id === "resume" && dataView() && game?.gui) id = "escape";
  if (id === "clear" || (id === "remove" && armed)) {
    clearTimeout(notices);
    $("#toast").hidden = true;
  }
  switch (id) {
    case "library":
      if (dataView() && map.active) plans.open(null, "personal");
      return;
    case "plans":
      if (dataView()) plans.open();
      return;
    case "clipboard":
      modalOpen(modal === "blueprints" ? "" : "blueprints");
      return;
    case "video":
      toggleVideo(!video);
      return;
    case "fit":
      if (dataView()) {
        if (map.player) map.center({ x: map.player[0], y: map.player[1] });
        else map.center(game);
        return;
      }
      if (inPanel()) {
        panel.reset(!panel.full);
        layout();
        return;
      }
      userFit = true;
      crop = !crop;
      layout();
      map.refresh(true);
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
      $("#catalogTitle").textContent = t("建造虚影");
      $("#unsetSlot").hidden = true;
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
    case "copperWire":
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
    case "upgrade":
      notice(touchOnly() ? "长按拖动框选，点确认后再生效" : "右键拖动框选，点确认后再生效", 1500);
      break;
    case "escape":
      modalOpen("");
      break;
  }
  send({ type: "action", action: id });
  if (dataView()) map.refresh(false, 180);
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
$$("#login [data-mode]").forEach(
  (b) =>
    (b.onclick = () => {
      if (!connecting) selectMode(b.dataset.mode);
    })
);
$$("[data-language]").forEach(
  (b) =>
    (b.onclick = () => {
      localize(true);
      deck.render();
      $("#message").textContent = "";
      for (const [id, label] of toolbar) $('[data-do="' + id + '"] span').textContent = t(label);
      $("#switch").textContent = t(modeTouch() ? "切到串流模式" : "切到简洁模式");
      reflect();
    })
);
$$("[data-quality]").forEach((b) => (b.onclick = () => setQuality(b.dataset.quality)));
// Desktop dialogs dismiss on their backdrop. A touch drawer stays put
// while the user pans or pinches the part of the map that is still visible.
$("#shade").onpointerdown = (e) => {
  if (!modeTouch() && e.target === $("#shade")) {
    e.preventDefault();
    modalOpen("");
  }
};
$("#search").oninput = () => {
  renderItems();
  $("#items").scrollTo(0, 0);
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
  if (codeRequired && !/^\d{8}$/.test(code)) {
    $("#message").textContent = t("请输入完整的 8 位数字");
    return;
  }
  secret = codeRequired ? code : "";
  connect();
};

let rightPointer = null;
const moving = new Set();
let altKey = null;
let moveFrame, moveTime;
function stopMapKeys() {
  moving.clear();
  cancelAnimationFrame(moveFrame);
  moveFrame = 0;
}
function moveCamera(now) {
  moveFrame = 0;
  if (
    !moving.size ||
    !dataView() ||
    !canPlay() ||
    !map.active ||
    !map.ready ||
    document.activeElement?.matches("input,textarea,select,[contenteditable=true]") ||
    game.gui ||
    gestures.phase !== "idle" ||
    review.drag
  ) {
    stopMapKeys();
    return;
  }
  const dx = Number(moving.has("KeyD")) - Number(moving.has("KeyA")),
    dy = Number(moving.has("KeyS")) - Number(moving.has("KeyW"));
  const distance = (Math.min(50, Math.max(0, now - moveTime)) * 0.56) / (Math.hypot(dx, dy) || 1);
  moveTime = now;
  if (dx || dy) map.scroll(dx * distance, dy * distance);
  moveFrame = requestAnimationFrame(moveCamera);
}
function escapeSimple() {
  if (trains.aim) trains.back();
  else if (networks.target) networks.cancel();
  else if (review.mode) review.cancel();
  else if (game?.gui || (game && !dataView())) action("escape");
  else if (game && (game.item !== "empty" || armed)) action("clear");
  else if (deck.enabled && deck.level === 2) deck.settle(1);
  else if (deck.enabled && deck.level === 1) deck.settle(0);
  else if (deck.enabled) deck.settle(1);
}
function mouse(e, type, extra = {}) {
  const p = point(e);
  send({ type, x: p.x, y: p.y, button: e.button, ...extra });
}
screen.addEventListener("contextmenu", (e) => e.preventDefault());
screen.addEventListener("dragstart", (e) => e.preventDefault());
screen.addEventListener("pointerdown", (e) => {
  if (!canPlay()) return;
  e.preventDefault();
  if (review.drag?.kind === "handle") return;
  screen.setPointerCapture(e.pointerId);
  if (modeTouch()) {
    if (!game.remote) return;
    const localMouse = dataView() && e.pointerType === "mouse";
    if (localMouse && e.button===0 && (e.ctrlKey || e.shiftKey) && trains.selected) {
      const at=point(e);
      trains.shortcut(map.world(at.x,at.y),e.ctrlKey);
      return;
    }
    if (localMouse && e.button === 2 && !modal && gestures.phase === "idle") {
      rightPointer = e.pointerId;
      mapCommand({ type: "down", ...point(e) });
    } else if (e.button === 0 && rightPointer == null)
      gestures.begin(e.pointerId, point(e), armed, !localMouse);
  } else {
    pointerButtons.add(e.button);
    mouse(e, "down");
  }
});
screen.addEventListener("pointermove", (e) => {
  if (!canPlay()) return;
  if (modeTouch()) {
    if (dataView() && e.pointerType === "mouse" && !e.buttons && map.camera) {
      const at=point(e), pos=map.world(at.x,at.y);
      if (!modal && !review.mode) guides.hover(pos);
      if (trains.selected && (e.ctrlKey || trains.aim)) trains.hover(pos);
    }
    if (e.pointerId === rightPointer) mapCommand({ type: "move", ...point(e) });
    else gestures.move(e.pointerId, point(e));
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
  if (modeTouch() && e.pointerId === rightPointer) {
    rightPointer = null;
    if (canPlay()) mapCommand({ type: "up", ...point(e) });
    else review.abort();
  } else if (modeTouch()) gestures.end(e.pointerId, point(e));
  else if (pointerButtons.delete(e.button)) mouse(e, "up");
});
screen.addEventListener("pointercancel", release);
screen.addEventListener("lostpointercapture", (e) => {
  if (e.pointerId === rightPointer || gestures.points.has(e.pointerId) || pointerButtons.size) release();
});
screen.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    if (!canPlay() || !e.deltaY) return;
    if (modeTouch()) gestures.zoom(e.deltaY < 0 ? 1.23 : 1 / 1.23, dataView() ? point(e) : undefined);
    else
      mouse(e, "wheel", {
        steps: -Math.sign(e.deltaY) * Math.min(5, Math.max(1, Math.round(Math.abs(e.deltaY) / 100))),
      });
  },
  { passive: false }
);
window.addEventListener("keydown", (e) => {
  if (!paired || e.metaKey || document.hidden) return;
  if (dataView() && e.code === "KeyB" && !e.repeat && !e.ctrlKey && !e.altKey && !e.shiftKey &&
      !e.target.matches?.("input,textarea,select,[contenteditable=true]")) {
    if (modal === "plans" && plans.shelf) {
      e.preventDefault();
      modalOpen("");
    } else if ((!modal || modal === "blueprints") && !$('[data-do="library"]').disabled) {
      e.preventDefault();
      action("library");
    }
    return;
  }
  if (dataView() && !modal && !e.ctrlKey && !e.altKey && !e.repeat &&
      !e.target.matches?.("input,textarea,select,[contenteditable=true]")) {
    if (e.code==="KeyR" && (guides.pr || review.mode==="blueprint")) { e.preventDefault(); action("rotate");return; }
    if (e.code==="Enter" && guides.anchor) {e.preventDefault();void guides.place();return;}
    if (e.code==="KeyO" && !game.gui && game.item==="empty") {e.preventDefault();action("trains");return;}
  }
  if (!e.repeat) altKey = null;
  if (
    dataView() &&
    !modal &&
    !e.ctrlKey &&
    !e.shiftKey &&
    /^Alt(Left|Right)$/.test(e.code) &&
    !e.target.matches?.("input,textarea,select,[contenteditable=true]")
  ) {
    e.preventDefault();
    if (!e.repeat) altKey = e.code;
    return;
  }
  if (modal && (!dataView() || !/^Key[WASD]$/.test(e.code))) {
    if (e.key === "Escape" && !e.isComposing) {
      e.preventDefault();
      if (e.repeat) return;
      if (modal === "station" && inspector.picker) inspector.back();
      else if (modal === "plans" && !$("#bookForm").hidden) plans.edit(false);
      else if (modal === "plans" && plans.folder?.depth) plans.request("up");
      else modalOpen("");
    }
    return;
  }
  if (modeTouch()) {
    if (e.key === "Escape") {
      e.preventDefault();
      if (!e.repeat) escapeSimple();
    } else if (
      dataView() &&
      !e.altKey &&
      !e.ctrlKey &&
      !e.isComposing &&
      !e.target.matches?.("input,textarea,select,[contenteditable=true]") &&
      /^Key[WASD]$/.test(e.code) &&
      canPlay()
    ) {
      e.preventDefault();
      if (e.repeat || moving.has(e.code)) return;
      moving.add(e.code);
      if (!moveFrame) {
        moveTime = performance.now() - 16;
        moveCamera(performance.now());
      }
    }
    return;
  }
  if (!canPlay() && !(condition === "paused" && ["Escape", "Pause"].includes(e.code))) return;
  if ((e.altKey && ["Tab", "F4"].includes(e.code)) || e.code.startsWith("Meta")) return;
  e.preventDefault();
  if (e.repeat || downKeys.has(e.code)) return;
  downKeys.add(e.code);
  send({ type: "key", code: e.code, down: true });
});
window.addEventListener("keyup", (e) => {
  if (/^Control/.test(e.code)) trains.unhover();
  if (altKey && e.code === altKey) {
    altKey = null;
    if (paired && dataView() && !modal && !document.hidden) {
      e.preventDefault();
      setLayer("alt", !map.alt, true);
    }
  }
  if (moving.delete(e.code) && moving.size === 0) stopMapKeys();
  if (downKeys.delete(e.code)) {
    e.preventDefault();
    send({ type: "key", code: e.code, down: false });
  }
});
window.addEventListener("blur", release);
window.addEventListener("pagehide", release);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    stopDecoder();
    release();
    map.suspend();
    rendered = 0;
    reflect();
    if (paired) send({ type: "visibility", mode: "hidden" });
  } else if (paired) send({ type: "visibility", mode: "visible" });
  else if (reconnectEnabled && !connecting) connect();
  else refreshPairing();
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
await refreshPairing();
setInterval(refreshPairing, 3000);
if (/^#[0-9a-fA-F]{40}$/.test(location.hash)) {
  secret = codeRequired ? location.hash.slice(1).toUpperCase() : "";
  history.replaceState(null, "", location.pathname);
  connect();
} else if (!codeRequired && touchOnly() && !document.hidden && !paired) connect();
