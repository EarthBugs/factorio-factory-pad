// Reference the paired host's local game art only while connected. A canvas
// always has an immediate, original vector fallback; loading is never modal.
const batchSize = 12;
const beltKey = "belt:";
const pending = new Map(),
  waiting = new Set(),
  background = new Set(),
  active = new Map();
const images = new Map();
import { lod } from "./lod.js";
export const entityPose = (...args) => lod.pose(...args);
const readyListeners = new WeakMap();
export function whenIconReady(canvas, listener) {
  if (canvas.dataset.source === "game") listener();
  else readyListeners.set(canvas, listener);
}
const layers = ["barrel", "fp-barrel-side", "fp-barrel-top"];
let colors;
let interactiveUntil = 0;
let resumeAt = 0;
let pacedQueue = false;
export function paceIcons() {
  const now = performance.now();
  // A single tap can start loading artwork immediately. During a run of
  // inspections leave the connection free for the selected device instead.
  if (now < interactiveUntil) resumeAt = now + 420;
  interactiveUntil = now + 900;
}
// On leaving the close-up map, let a partially loaded icon finish but
// discard queued work that is only needed by belts outside the new view.
export function cancelBeltIcons() {
  for (const id of background) pending.delete(id);
  background.clear();
}
let send,
  flushHandle,
  sequence = 0,
  session = 0;
export function connectIcons(sender) {
  lod.connect(sender);
  session++;
  clearTimeout(flushHandle);
  flushHandle = null;
  send = sender;
  interactiveUntil = 0;
  resumeAt = 0;
  pacedQueue = false;
  for (const batch of active.values()) clearTimeout(batch.timer);
  active.clear();
  pending.clear();
  waiting.clear();
  background.clear();
  images.clear();
  colors = null;
}
export function barrelColors(palette) {
  colors = palette || {};
  for (const id of pending.keys()) if (id.endsWith("-barrel")) prepareBarrel(id);
}
function request(id, onBelt = false) {
  if (images.has(id) || pending.has(id)) return;
  pending.set(id, []);
  (onBelt ? background : waiting).add(id);
  if (!onBelt && performance.now() < interactiveUntil) pacedQueue = true;
  flushHandle ??= setTimeout(flush, 0);
}
// Use the game's base and flow colours and composite only in session memory.
// The two masks are shared by every fluid. No file is needed per variant.
function prepareBarrel(id) {
  if (!colors) return;
  const tint = Object.hasOwn(colors, id) && colors[id];
  if (!Array.isArray(tint) || tint.length !== 6 || !tint.every(Number.isFinite)) return finish(id, null);
  for (const key of layers) request(key);
  if (!layers.every((key) => images.has(key))) return;
  if (!layers.every((key) => images.get(key))) return finish(id, null);
  const icon = document.createElement("canvas"),
    overlay = document.createElement("canvas");
  icon.width = icon.height = overlay.width = overlay.height = 64;
  const g = icon.getContext("2d"),
    mask = overlay.getContext("2d", { willReadFrequently: true });
  g.drawImage(images.get(layers[0]), 0, 0);
  g.globalAlpha = 0.75;
  for (let i = 0; i < 2; i++) {
    mask.clearRect(0, 0, 64, 64);
    mask.drawImage(images.get(layers[i + 1]), 0, 0);
    const data = mask.getImageData(0, 0, 64, 64),
      pixels = data.data;
    for (let j = 0; j < pixels.length; j += 4) {
      pixels[j] *= tint[3 * i];
      pixels[j + 1] *= tint[3 * i + 1];
      pixels[j + 2] *= tint[3 * i + 2];
    }
    mask.putImageData(data, 0, 0);
    g.drawImage(overlay, 0, 0);
  }
  finish(id, icon);
}
function draw(canvas, img) {
  const g = canvas.getContext("2d");
  g.save();
  g.resetTransform();
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.imageSmoothingQuality = "high";
  g.drawImage(img, 0, 0, canvas.width, canvas.height);
  g.restore();
  canvas.dataset.source = "game";
  const notify = readyListeners.get(canvas);
  if (notify) {
    readyListeners.delete(canvas);
    notify();
  }
}
function finish(id, img) {
  if (images.size >= 1100) images.delete(images.keys().next().value);
  images.set(id, img);
  if (img) for (const c of pending.get(id) || []) draw(c, img);
  pending.delete(id);
  if (layers.includes(id)) for (const key of pending.keys()) if (key.endsWith("-barrel")) prepareBarrel(key);
}
function flush() {
  flushHandle = null;
  if (!send) return;
  while ((waiting.size || background.size) && active.size < 2) {
    const ids = [];
    // A newly visible bus may introduce dozens of different ingredients.
    // Stagger its PNGs so the first tap doesn't wait for all of them.
    const onBelt = !waiting.size;
    const queue = onBelt ? background : waiting;
    // A long first transfer must not turn all remaining device icons into
    // one large batch. Large picker grids still use their normal batches.
    if (waiting.size > batchSize) pacedQueue = false;
    const interactive = onBelt || pacedQueue;
    if (interactive && active.size) break;
    const delay = resumeAt - performance.now();
    if (interactive && delay > 0) {
      flushHandle = setTimeout(flush, delay);
      break;
    }
    for (const id of queue) {
      queue.delete(id);
      ids.push(onBelt ? id.slice(beltKey.length) : id);
      if (interactive || ids.length === batchSize) break;
    }
    if (!waiting.size) pacedQueue = false;
    const page = (sequence = (sequence + 1) & 0x7fffffff);
    active.set(page, {
      ids,
      onBelt,
      data: "",
      sent: performance.now(),
      timer: setTimeout(() => receiveIcons({ page }), 4800),
    });
    send({ type: "icons", page, ids, ...(interactive ? { mode: onBelt ? "belt" : "part", steps: 0 } : {}) });
  }
}
export function receiveIcons({ page, icons, offset, next, frame, retry, more }) {
  if (page >= 1500000000) return lod.receive(page, frame, retry, more);
  const batch = active.get(page);
  if (!batch) return;
  clearTimeout(batch.timer);
  if (offset !== undefined) {
    const id = batch.ids[0],
      part = icons && Object.hasOwn(icons, id) && icons[id];
    if (
      batch.ids.length === 1 &&
      batch.data.length === offset &&
      typeof part === "string" &&
      part.length <= 2048 &&
      part.length > 0 &&
      offset + part.length <= 24000
    ) {
      batch.data += part;
      if (next && next === batch.data.length) {
        const now = performance.now(),
          rtt = now - batch.sent;
        // When one small piece already took several frames, leave space for
        // the next inspection and the game's state before asking for more.
        const pause =
          rtt <= 38
            ? 0
            : now < interactiveUntil
              ? Math.min(210, 2 * rtt)
              : batch.onBelt
                ? Math.min(80, rtt / 2)
                : 0;
        const continueIcon = () => {
          if (active.get(page) !== batch || !send) return;
          const delay = resumeAt - performance.now();
          if (delay > 0 && waiting.size <= batchSize) {
            batch.timer = setTimeout(continueIcon, delay);
            return;
          }
          batch.sent = performance.now();
          batch.timer = setTimeout(() => receiveIcons({ page }), 4800);
          send({ type: "icons", page, ids: batch.ids, mode: batch.onBelt ? "belt" : "part", steps: next });
        };
        batch.timer = setTimeout(continueIcon, pause);
        return;
      }
      icons = next ? null : { [id]: batch.data };
    } else icons = null;
  }
  active.delete(page);
  const current = session;
  for (const id of batch.ids) {
    const key = batch.onBelt ? beltKey + id : id;
    const data = icons && Object.hasOwn(icons, id) && icons[id];
    if (typeof data !== "string" || !data.startsWith("iVBORw0KGgo") || data.length > 130000) {
      finish(key, null);
      continue;
    }
    const img = new Image();
    img.onload = () => {
      if (current === session) finish(key, img);
    };
    img.onerror = () => {
      if (current === session) finish(key, null);
    };
    img.src = "data:image/png;base64," + data;
  }
  flush();
}
export function localIcon(id, canvas, onBelt = false) {
  if (!send || !id || !/^[A-Za-z0-9_.-]{1,96}$/.test(id)) return false;
  // A belt can reuse a loaded 64 px icon, but a 32 px belt mipmap must
  // never be mistaken for the full inventory image. Barrels use masks.
  const small = onBelt && !id.endsWith("-barrel") && !images.has(id) && !pending.has(id);
  if (small) id = beltKey + id;
  if (images.has(id)) {
    const img = images.get(id);
    if (img) draw(canvas, img);
    return !!img;
  }
  if (!pending.has(id)) {
    if (pending.size >= 1100) return false;
    if (id.endsWith("-barrel")) {
      pending.set(id, [canvas]);
      prepareBarrel(id);
      return canvas.dataset.source === "game";
    }
    request(id, small);
  }
  // Reuse a belt thumbnail during transfer. Keep the full-size request
  // pending so an inventory slot still receives the original 64 px icon.
  const thumbnail = !small && images.get(beltKey + id);
  if (thumbnail) draw(canvas, thumbnail);
  const list = pending.get(id);
  if (list.length < 192) list.push(canvas);
  return !!thumbnail;
}
