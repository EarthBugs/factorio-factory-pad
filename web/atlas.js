import { logisticsIcon } from "./icons-logistics.js";
import { factoryIcon } from "./icons-factory.js";
import { materialsIcon } from "./icons-materials.js";
import { toolsIcon } from "./icons-tools.js";
import { drawTransport, drawSignal, transportLayer, wireAnchor, drawBeltCover, drawPorts } from "./transport.js";
import { drawBuilding } from "./buildings.js";
import { localIcon, entityPose, whenIconReady } from "./game-icons.js";
import { lod, artDirection } from "./lod.js";
import { BeltItems } from "./belt-items.js";
// The mobile map consumes chunk coordinates, RGB565 survey colours and entity
// records. This renderer never reads or decodes a captured game window.
const list = (xs) => (Array.isArray(xs) ? xs : Object.values(xs || {}));
const key = (x, y) => x + "," + y;
const off = (size) => Object.assign(document.createElement("canvas"), { width: size, height: size });
async function bytes(s) {
  const encoded = Uint8Array.fromBase64
    ? Uint8Array.fromBase64(s)
    : Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0));
  const decoded = new Blob([encoded]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(decoded).arrayBuffer());
}
export async function unpackJSON(encoded) {
  return JSON.parse(new TextDecoder().decode(await bytes(encoded)));
}
async function chart(data) {
  const raw = await bytes(data);
  if (raw.length !== 2048) throw new Error("chart");
  const c = off(32),
    g = c.getContext("2d"),
    pixels = g.createImageData(32, 32);
  for (let i = 0; i < 1024; ++i) {
    const n = raw[2 * i] | (raw[2 * i + 1] << 8);
    pixels.data.set(
      [((n >> 11) * 255) / 31, (((n >> 5) & 63) * 255) / 63, ((n & 31) * 255) / 31, 255],
      i * 4
    );
  }
  g.putImageData(pixels, 0, 0);
  return c;
}
function groundColor(name) {
  if (/water|ocean|lake/.test(name)) return /deep/.test(name) ? "#214451" : "#346570";
  if (/concrete|refined/.test(name)) return "#77736d";
  if (/stone-path|foundation/.test(name)) return "#83786a";
  if (/nuclear|ash|volcanic/.test(name)) return "#464140";
  if (/sand|desert/.test(name)) return "#ad8a57";
  if (/dirt|red|soil/.test(name)) return "#80603e";
  if (/snow|ice|frozen/.test(name)) return "#9cbbbf";
  if (/oil/.test(name)) return "#37303c";
  if (/lava/.test(name)) return "#b6421b";
  if (/space|out-of-map/.test(name)) return "#151620";
  if (/marsh|wetland/.test(name)) return "#404d34";
  return ["#59602a", "#595a29", "#66612b", "#757039"][Number(name?.slice(-1)) % 4 || 0];
}
let texture;
function grain() {
  if (texture) return texture;
  // This texture repeats every 512 pixels. Use a single sine table and
  // expand sin(x + phase) once per row to keep the first pan responsive.
  const result = new Int8Array(512 * 512);
  let seed = 235347;
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const a = (Math.PI * 2) / 512;
  const sin = Float64Array.from({ length: 512 }, (_, i) => Math.sin(a * i));
  for (let y = 0; y < 512; y++) {
    const row = Math.cos(y * a * 5),
      s = Math.sin(row),
      c = Math.cos(row);
    for (let x = 0; x < 512; x++)
      result[y * 512 + x] =
        (rnd() + rnd() - 1) * 23 +
        6 * (sin[(x * 2) & 511] * c + sin[(x * 2 + 128) & 511] * s) +
        5 * sin[(y * 3 + x * 4 + 128) & 511] +
        3 * sin[(x * 12 + y * 9) & 511];
  }
  texture = result;
  return result;
}
async function ground(land, cx, cy) {
  const raw = await bytes(land.cells),
    c = off(512),
    g = c.getContext("2d");
  let seed = Math.imul(cx, 1341301) ^ Math.imul(cy, 9248177) ^ 235347;
  function rnd() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  // Blend the palette with the grain directly. Reading back a freshly
  // painted GPU canvas used to stall the UI for every newly visible chunk.
  const palette = list(land.types).map((name) => parseInt(groundColor(name).slice(1), 16));
  const im = g.createImageData(512, 512),
    arr = im.data,
    noise = grain();
  for (let y = 0; y < 512; y++) {
    const row = (y >> 4) * 32;
    for (let x = 0; x < 512; x++) {
      const rgb = palette[raw[row + (x >> 4)] - 1] ?? 0x59602a,
        i = y * 512 + x,
        n = noise[i],
        v = i * 4;
      arr[v] = (rgb >> 16) + n;
      arr[v + 1] = ((rgb >> 8) & 255) + n;
      arr[v + 2] = (rgb & 255) + n * 0.72;
      arr[v + 3] = 255;
    }
  }
  g.putImageData(im, 0, 0);
  for (let i = 0; i < 1024; i++) {
    const x = (i % 32) * 16,
      y = (i >> 5) * 16,
      name = land.types[raw[i] - 1] || "";
    if (/concrete|stone-path|foundation/.test(name)) {
      g.fillStyle = "#0003";
      g.fillRect(x, y, 16, 1);
      g.fillRect(x, y, 1, 16);
      g.fillStyle = "#fff2";
      g.fillRect(x + 1, y + 1, 14, 1);
      if (/hazard/.test(name)) {
        g.fillStyle = "#edb72c96";
        g.fillRect(x + 4, y + 2, 6, 13);
      }
    } else if (/water|ocean/.test(name)) {
      g.fillStyle = "#b4e0ed41";
      g.fillRect(x + rnd() * 10, y + rnd() * 16, 5, 1);
    } else if (/grass|dirt|sand|mud/.test(name)) {
      for (let k = 0; k < 3; k++) {
        const xx = x + rnd() * 15,
          yy = y + rnd() * 15;
        g.fillStyle = "#21170b52";
        g.fillRect(xx + 1, yy, 2.5, 1.2);
        g.fillStyle = rnd() > 0.4 ? "#cacf6b70" : "#95713f98";
        g.fillRect(xx, yy - 1, 1.2, 2);
      }
    }
  }
  return c;
}
function part(g, x, y, w, h, col, line = "#171916", n = 0.9) {
  if (w <= 0 || h <= 0) return;
  g.fillStyle = col;
  g.fillRect(x, y, w, h);
  g.lineWidth = n;
  g.strokeStyle = line;
  g.strokeRect(x, y, w, h);
}
function metal(g, x, y, w, h, col = "#888376") {
  part(g, x, y, w, h, col);
  g.fillStyle = "#fff6";
  g.fillRect(x + 0.7, y + 0.6, w - 1.5, 1.5);
  g.fillRect(x + 0.7, y + 1, 1, h - 2);
  g.fillStyle = "#0007";
  g.fillRect(x + 1, y + h - 2, w - 2, 1.5);
  g.fillRect(x + w - 2, y + 1, 1.4, h - 2);
}
function dot(g, x, y, r, c, edge) {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = c;
  g.fill();
  if (edge) {
    g.strokeStyle = edge;
    g.lineWidth = 1;
    g.stroke();
  }
}
function gear(g, x, y, r, a) {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  dot(g, 0, 0, r * 0.84, "#888882", "#262927");
  for (let i = 0; i < 8; i++) {
    g.rotate(Math.PI / 4);
    part(g, -r * 0.16, -r, r * 0.32, r * 0.24, "#c4c4b8", "#353638", 0.5);
  }
  dot(g, 0, 0, r * 0.59, "#484a49", "#ebdfb6");
  dot(g, 0, 0, r * 0.27, "#b5ad93", "#343431");
  g.restore();
}
const tint = (id) =>
  /express|assembling-machine-2|blue/.test(id)
    ? "#4c99c8"
    : /fast|long-handed|red/.test(id)
      ? "#d95e45"
      : /turbo|assembling-machine-3|green/.test(id)
        ? "#80b44d"
        : "#e6a738";
const layeredRail=/^(?:elevated-)?(?:straight-rail|half-diagonal-rail|curved-rail-[ab])$/;
export function object(g, pr, dir, flags, clock, meta, icon = false, railPass=null) {
  const [id, kind, w = 1, h = 1] = pr,
    shade = tint(id);
  const on = flags & 4,
    ghost = flags & 1;
  const aspect = dir % 8 === 4;
  const W = Math.max(10, (aspect ? h : w) * 32),
    H = Math.max(10, (aspect ? w : h) * 32);
  const original = !icon && pr[4]?.still;
  const direction = original ? artDirection(kind,dir,meta) : 0;
  const rolling = kind==="locomotive" || kind.endsWith("-wagon");
  // Rolling stock can rotate its last decoded pose. Buildings cannot:
  // borrowing a north-facing image would spill onto neighbouring tiles.
  let pose = original && entityPose(id,dir,flags,kind,meta,g,w*h,direction,w!==h && !rolling);
  const steel=original && layeredRail.test(kind) && entityPose(id,dir,flags,kind,meta,g,w*h,direction|1);
  if (pose && layeredRail.test(kind) && !steel) pose=null;
  const cover = original && (kind==="splitter" || kind==="underground-belt" || kind==="linked-belt");
  const bed = cover && entityPose(id,(dir&12)+2,flags,"belt-bed",meta,g,w*h);
  if (
    !pose &&
    !ghost &&
    !kind.includes("rail") &&
    !kind.includes("belt") &&
    !/^(?:pipe|fish|logistic-robot|construction-robot|locomotive)$/.test(kind) &&
    !kind.endsWith("-wagon")
  ) {
    g.fillStyle = "#1a130856";
    g.beginPath();
    g.ellipse(W * 0.13, H * 0.14, W * 0.52, H * 0.42, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.save();
  if (ghost) g.globalAlpha = 0.62;
  if (bed && !bed.icon) g.drawImage(bed.image,bed.x,bed.y,bed.w,bed.h);
  if (pose) {
    if (pose.icon) {
      const edge = Math.max(28, Math.min(w,h) * 28);
      g.drawImage(pose.image,-edge/2,-edge/2,edge,edge);
    } else if (rolling) {
      // The image already includes its sampled heading. Rotate only the
      // remaining fraction, even while a new sheet is still being decoded.
      const turn=((meta?.angle ?? dir/16)-pose.dir/16)*2*Math.PI;
      g.save();
      g.translate(0,-16);
      g.rotate(turn);
      g.drawImage(pose.image,pose.x,pose.y+16,pose.w,pose.h);
      g.restore();
    } else if (direction&16) {
      g.save();
      g.scale(-1,1);
      g.drawImage(pose.image,pose.x,pose.y,pose.w,pose.h);
      g.restore();
    } else g.drawImage(pose.image,pose.x,pose.y,pose.w,pose.h);
    if (steel && !steel.icon && steel.dir!==pose.dir) {
      if (railPass) railPass.push([steel,g.getTransform(),g.globalAlpha]);
      else g.drawImage(steel.image,steel.x,steel.y,steel.w,steel.h);
    }
    if (kind==="roboport") {
      const rotor=entityPose(id,1,flags|4,"part",meta);
      if (rotor?.dir===1 && !rotor.icon)
        g.drawImage(rotor.image,rotor.x,rotor.y,rotor.w,rotor.h);
    }
    if (kind==="rail-signal" || kind==="rail-chain-signal")
      drawSignal(g,meta?.signal,kind==="rail-chain-signal",true,4);
    if (kind === "inserter") {
      // Articulated parts share the platform's LOD but follow the real hand,
      // including modded pickup distances. The platform stays at tile centre.
      const base=entityPose(id,1,0,"part"), open=entityPose(id,2,0,"part");
      const closed=meta?.held && entityPose(id,3,0,"part");
      const hand=closed?.dir===3 ? closed : open;
      if (base?.dir===1 && (hand?.dir===2 || hand?.dir===3)) {
        const [dx,dy]=meta?.arm || [Math.sin(dir*Math.PI/8)*52,-Math.cos(dir*Math.PI/8)*52];
        const reach=Math.max(10,Math.min(330,Math.hypot(dx,dy)*.5));
        const angle=Math.atan2(dx,-dy);
        g.rotate(angle);
        const joint=reach*.52;
        g.drawImage(base.image,-base.w/2,-joint-2,base.w,joint+5);
        // The wrist extends, but the claw and its cargo keep their size.
        const cut=Math.max(1,Math.floor(hand.image.height*.29)),tip=Math.min(hand.w*.55,reach*.6+3);
        g.drawImage(hand.image,0,cut,hand.image.width,hand.image.height-cut,
          -hand.w/2,-reach+tip/2-1,hand.w,reach-joint-tip/2+3);
        g.drawImage(hand.image,0,0,hand.image.width,cut,-hand.w/2,-reach-tip/2,hand.w,tip);
        if (meta?.held) {
          g.translate(0,-reach);
          g.rotate(-angle);
          g.drawImage(sharedIcon(meta.held,"item"),-6,-6,12,12);
        }
      }
    }
  } else if (original && rolling) {
    // Do not flash a schematic train while the first real pose is in flight.
  } else if (drawTransport(g, pr, dir, flags, clock, shade, meta)) {
    // Directional geometry is shared with previews and the build picker.
  } else if (!icon && drawBuilding(g, pr, dir, flags, clock)) {
    // Map buildings keep their world footprint, including in a blueprint preview.
  } else if (kind === "resource") {
    const color = /coal/.test(id)
      ? "#272627"
      : /copper/.test(id)
        ? "#c8744a"
        : /uranium/.test(id)
          ? "#94bf36"
          : /iron/.test(id)
            ? "#7a9bb1"
            : "#c5b490";
    for (let j = 0; j < 10; j++)
      dot(g, ((j * 13) % 25) - 11, ((j * 7) % 28) - 13, 3 + (j % 3), color, "#29221788");
  } else if (kind === "tree" || kind === "plant") {
    g.fillStyle = "#45311f";
    g.fillRect(-4, -12, 6, 32);
    for (let j = 0; j < 12; j++)
      dot(
        g,
        Math.cos(j * 4.3) * 12,
        Math.sin(j * 4.3) * 13 - 7,
        7 + (j % 5),
        ["#2c411d", "#435425", "#5a752b", "#7b883d"][j % 4],
        "#24301061"
      );
  } else if (kind === "simple-entity" || kind === "cliff") {
    for (let j = 0; j < 8; j++)
      dot(
        g,
        Math.cos(j * 3.9) * 13,
        Math.sin(j * 3.9) * 10,
        5 + (j % 6),
        j % 2 ? "#8c7357" : "#5b5041",
        "#342e21"
      );
  } else if (/container|chest/.test(kind)) {
    const c = /passive-provider/.test(id)
      ? "#c24839"
      : /active-provider/.test(id)
        ? "#9f6ab4"
        : /requester/.test(id)
          ? "#4d95c6"
          : /storage/.test(id)
            ? "#d4a533"
            : /buffer/.test(id)
              ? "#62ac4e"
              : /steel/.test(id)
                ? "#90939b"
                : /wood/.test(id)
                  ? "#986033"
                  : "#768188";
    metal(g, -13, -11, 26, 24, "#3a3834");
    metal(g, -14, -14, 28, 19, c);
    for (let x = -11; x <= 11; x += 5) {
      g.fillStyle = "#0707036e";
      g.fillRect(x, -12, 1.6, 15);
    }
    for (let x of [-10, 7]) metal(g, x, -13, 3, 23, "#babaae");
    metal(g, -3, 2, 6, 7, "#c6a556");
    if (/provider|requester|storage|buffer/.test(id)) {
      metal(g, -8, -9, 16, 6, c);
      dot(g, 0, -6, 1.6, "#e9f3da");
    }
  } else if (kind === "roboport") {
    g.scale(W / 120, H / 120);
    metal(g, -55, -54, 110, 108, "#544b3a");
    metal(g, -50, -49, 100, 97, "#7e7e75");
    for (let k = 0; k < 4; k++) {
      g.rotate(Math.PI / 2);
      metal(g, -26, -54, 52, 14, "#b48849");
      for (let x = -22; x < 22; x += 9) metal(g, x, -53, 4, 10, "#272a2b");
      dot(g, -40, -39, 14, "#302e27", "#b09a74");
      dot(g, -40, -39, 10, "#858989", "#221f1b");
      dot(g, -40, -39, 6, "#f8bb4f", "#634515");
    }
    dot(g, 0, -2, 35, "#313131", "#171716");
    dot(g, 0, -2, 30, "#747674", "#b5b29d");
    for (const x of [-23, 1]) metal(g, x, -23, 22, 43, "#525654");
    for (const y of [-16, -9, -2, 5, 12]) part(g, -17, y, 34, 3, "#ac9b78");
    dot(g, 0, 33, 4, "#9dfd74", "#283826");
  } else if (kind.includes("combinator")) {
    g.scale(W / 32, H / 48);
    metal(g, -15, -22, 30, 44, "#847b65");
    metal(g, -12, -18, 24, 36, "#474842");
    for (const y of [-19, 19]) {
      dot(g, -8, y, 3, "#e54c37", "#1a1714");
      dot(g, 8, y, 3, "#8fca54", "#1a1714");
    }
    part(g, -10, -12, 20, 24, "#2c3e3a");
    g.fillStyle = "#c5e5ad";
    g.font = "bold 18px monospace";
    g.textAlign = "center";
    g.fillText(
      kind === "arithmetic-combinator"
        ? "+"
        : kind === "decider-combinator"
          ? ">"
          : kind === "selector-combinator"
            ? "?"
            : "=",
      0,
      6
    );
  } else if (kind === "lamp") {
    metal(g, -13, -12, 26, 24, "#5d5749");
    dot(g, 0, -2, 12, on ? "#fff5bd" : "#a9ac9d", "#3c3932");
    dot(g, -4, -6, 4, "#fffadb99");
  } else if (kind === "tile") {
    part(g, -15, -15, 30, 30, "#808687");
  } else if (kind === "character") {
    metal(g, -9, -7, 18, 18, "#795132");
    dot(g, 0, -6, 7, "#dba052", "#2d2116");
    part(g, -5, -7, 10, 3, "#33281e");
  } else if (customIcon(g, id, kind, W, H)) {
    // Use the same drawing for a building on the map and under the finger.
  } else {
    g.scale(W / 92, H / 92);
    metal(g, -42, -38, 84, 79, "#564c39");
    metal(g, -39, -41, 78, 66, "#756d5e");
    for (const x of [-37, 23]) {
      metal(g, x, -39, 14, 74, shade);
      for (const y of [-36, 5, 23]) metal(g, x - 1, y, 16, 7, "#564f41");
    }
    part(g, -23, -36, 46, 57, "#302f29");
    metal(g, -32, 21, 64, 14, "#6d6961");
    if (kind === "solar-panel") {
      for (let x = -35; x < 29; x += 14)
        for (let y = -35; y < 29; y += 14) part(g, x, y, 13, 13, "#1f4262", "#6d8ba3");
    } else if (kind === "storage-tank" || kind === "lab") {
      dot(g, 0, -6, 31, kind === "lab" ? "#78a7aa" : "#817977", "#232220");
      dot(g, -5, -12, 22, "#c6ccc981", "#564e3c");
    } else if (kind === "furnace" || kind === "boiler") {
      metal(g, -23, -29, 46, 40, "#554b43");
      part(g, -17, -20, 34, 21, on ? "#ee7824" : "#251e19");
      for (let x = -12; x < 16; x += 7) metal(g, x, -21, 3, 24, "#503528");
    } else {
      gear(g, -7, -16, 19, on ? clock / 21 : 0.32);
      gear(g, 12, 1, 13, on ? -clock / 16 : 0.11);
      metal(g, -25, -36, 12, 34, "#504639");
      metal(g, -28, -36, 18, 6, "#b7a26b");
      metal(g, 14, -33, 7, 19, "#c29549");
    }
    for (const x of [-25, -19, -13, -7, -1, 5, 11]) part(g, x, 23, 3, 8, "#373530");
    dot(g, 23, 27, 3, on ? "#c9ff7a" : "#a97426", "#252523");
  }
  g.restore();
  if (ghost) {
    g.save();
    const car = (kind === "locomotive" || kind.endsWith("-wagon")) && meta?.angle != null;
    if (car) g.rotate(meta.angle * Math.PI * 2);
    const width = car ? w * 32 : W, height = car ? h * 32 : H;
    part(g, -width / 2, -height / 2, width, height, "#49bdee5e", "#8beaff", 1.4);
    g.fillStyle = "#b1ebff88";
    for (let y = -height / 2 + 2; y < height / 2; y += 5) g.fillRect(-width / 2, y, width, 1);
    g.restore();
  }
  if (flags & 2) {
    g.beginPath();
    g.moveTo(-11, -11);
    g.lineTo(11, 11);
    g.moveTo(-11, 11);
    g.lineTo(11, -11);
    g.lineWidth = 8;
    g.strokeStyle = "#4f1519";
    g.stroke();
    g.lineWidth = 5;
    g.strokeStyle = "#ff6048";
    g.stroke();
  }
}

// Same order as warning_codes in mod/atlas.lua. Only request named assets
// from the host's fixed allowlist. The fallback is also used while loading.
const warnings = [null,"plug","power","fuel","circuit","low","ammo","fluid","frozen","pipe",
  "depleted","network","path","recharge","link","off","low-fluid","cold","nutrients"];
function warningIcon(map,code) {
  let badge=map.warningIcons.get(code);
  if (badge) return badge;
  const name=warnings[code];
  badge=off(64);
  map.warningIcons.set(code,badge);
  const g=badge.getContext("2d");
  g.fillStyle=code===8 || code===17 ? "#00cfff" :
    [1,4,5,11,12,15,16].includes(code) ? "#ffd027" : "#ff4230";
  g.lineJoin="round";
  g.lineWidth=4;
  g.strokeStyle=g.fillStyle;
  const triangle=new Path2D("M32 4 L61 59 H3 Z");
  g.fill(triangle);
  g.stroke(triangle);
  g.fillStyle="#201f20";
  if (code===5 || code===2) g.fill(new Path2D("M31 18 H43 L34 33 H40 L25 55 L29 39 H23 Z"));
  else if (code===1) g.fill(new Path2D("M23 27 H27 V18 H30 V27 H34 V18 H37 V27 H41 V41 H35 V54 H29 V41 H23 Z"));
  else if (code===4) {
    g.fill(new Path2D("M17 43 H24 V28 H39 V33 H29 V48 H17 Z"));
    g.fillRect(34,25,10,11);
    g.fillRect(14,40,10,11);
    g.fillRect(35,40,10,11);
  } else if (code===15) {
    g.fillRect(22,26,7,24);
    g.fillRect(35,26,7,24);
  } else if (code===16 || code===7) g.fill(new Path2D("M32 20 Q43 35 43 42 A11 11 0 1 1 21 42 Q21 35 32 20"));
  else if (code===17) g.fill(new Path2D("M28 41 V21 H36 V41 A8 8 0 1 1 28 41"));
  else {
    g.fillRect(29,21,6,20);
    g.fillRect(29,46,6,6);
  }
  if (name && ![4,5,15,16,17].includes(code) && !localIcon("fp-alert-"+name,badge))
    whenIconReady(badge,()=>{if (map.active) map.invalidate()});
  return badge;
}

function drawWarnings(map,g,rows,px) {
  for (const [code,x,y,span,alt] of rows) {
    // On small entities the recipe fills the footprint. Put the warning
    // at its upper-right edge so both remain legible without a new hit box.
    const side=alt ? Math.min(42,Math.max(10,px*Math.min(.88,span*.36))) :
      Math.min(54,Math.max(10,px*Math.min(1,span*.83)));
    const shift=alt ? Math.min(48,span*px*.33) : 0;
    g.drawImage(warningIcon(map,code),Math.round(x+shift-side/2),Math.round(y-shift-side/2),side,side);
  }
}

const altIcons = new Map();
function sharedIcon(id,kind) {
  const key=kind+"/"+id;
  if (!altIcons.has(key)) {
    if (altIcons.size>=384) altIcons.delete(altIcons.keys().next().value);
    altIcons.set(key,art(id,kind));
  }
  return altIcons.get(key);
}
function drawAlt(g, pr, x, y, px, rows) {
  if (!rows?.length) return;
  const cols = rows.length > 1 ? 2 : 1,
    lines = Math.ceil(rows.length / cols);
  const side = Math.min(
    46,
    Math.max(9, (px * Math.min(1.3, Math.max(0.74, (pr[2] || 1) * 0.65))) / (cols === 2 ? 1.28 : 1))
  );
  const w = side * cols,
    h = side * lines;
  g.save();
  g.translate(Math.round(x - w / 2), Math.round(y - h / 2));
  g.fillStyle = "#131615c6";
  g.fillRect(-1, -1, w + 2, h + 2);
  for (let n = 0; n < rows.length; ++n) {
    const [id, kind, amount] = rows[n];
    const left = (n % cols) * side,
      top = Math.floor(n / cols) * side;
    g.drawImage(sharedIcon(id,kind), left, top, side, side);
    if (amount > 1 && side >= 18) {
      const text =
        amount >= 1000000
          ? Math.floor(amount / 100000) / 10 + "M"
          : amount >= 1000
            ? Math.floor(amount / 100) / 10 + "k"
            : String(amount);
      g.font = "bold " + Math.min(14, Math.max(9, side * 0.36)) + "px sans-serif";
      g.textAlign = "right";
      g.lineWidth = 2.5;
      g.strokeStyle = "#0c0c0c";
      g.fillStyle = "#fff";
      g.strokeText(text, left + side, top + side - 1, side);
      g.fillText(text, left + side, top + side - 1, side);
    }
  }
  g.restore();
}
const renderedIcons = new Map();
function customIcon(g, id, kind, w = 72, h = 72) {
  const key = kind + "/" + id;
  let icon = renderedIcons.get(key);
  if (icon === undefined) {
    const temp = off(72),
      ctx = temp.getContext("2d");
    ctx.translate(36, 36);
    icon = [logisticsIcon, factoryIcon, materialsIcon, toolsIcon].some((fn) => fn(ctx, id, kind))
      ? temp
      : null;
    if (renderedIcons.size >= 768) renderedIcons.delete(renderedIcons.keys().next().value);
    renderedIcons.set(key, icon);
  }
  if (!icon) return false;
  g.drawImage(icon, -w / 2, -h / 2, w, h);
  return true;
}
export function art(id, kind = "", onBelt = false) {
  const c = off(72),
    g = c.getContext("2d");
  c.setAttribute("aria-hidden", "true");
  c.className = "partIcon";
  if (localIcon(id, c, onBelt)) return c;
  g.translate(36, 36);
  if (id === "radar") {
    g.scale(0.78, 0.78);
    drawTransport(g, ["radar", "radar", 3, 3], 0, 0, 0, "");
    return c;
  }
  if (id === "fish" || id === "raw-fish") {
    g.scale(2.4, 2.4);
    drawTransport(g, [id, "fish"], 2, 0, 0, "");
    return c;
  }
  if (customIcon(g, id, kind)) return c;
  if (/^blueprint(-book)?$/.test(id)) {
    if (id.endsWith("-book")) metal(g, -28, -24, 49, 52, "#2b3a52");
    metal(g, -21, -28, 46, 52, "#27699f");
    g.strokeStyle = "#c9edff";
    g.lineWidth = 2;
    g.strokeRect(-14, -19, 12, 12);
    g.strokeRect(7, 5, 11, 11);
    g.beginPath();
    g.moveTo(-8, -7);
    g.lineTo(-8, 10);
    g.lineTo(7, 10);
    g.stroke();
    dot(g, 12, -13, 4, "#e0f3fc", "#214462");
  } else if (/plate|steel-bar/.test(id)) {
    g.rotate(-0.35);
    for (const y of [5, 0, -5]) metal(g, -22, y - 12, 44, 24, /copper/.test(id) ? "#cb7851" : "#a1b0b7");
  } else if (id.includes("gear")) gear(g, 0, 0, 26, 0.3);
  else if (/circuit/.test(id)) {
    metal(g, -25, -20, 50, 40, /advanced/.test(id) ? "#aa423c" : "#439164");
    for (let x = -16; x <= 16; x += 8) metal(g, x, -13, 4, 26, "#d9b776");
    metal(g, -12, -9, 24, 18, "#44494b");
  } else if (/ore|coal|stone$/.test(id)) {
    g.scale(1.65, 1.65);
    object(g, [id, "resource", 1, 1], 0, 0, 0, undefined, true);
  } else {
    const k =
      kind ||
      (/chest/.test(id)
        ? "container"
        : /belt|splitter|loader/.test(id)
          ? "transport-belt"
          : /inserter/.test(id)
            ? "inserter"
            : /pipe/.test(id)
              ? "pipe"
              : /pole/.test(id)
                ? "electric-pole"
                : /rail/.test(id)
                  ? "rail"
                  : /furnace/.test(id)
                    ? "furnace"
                    : id);
    g.scale(
      k === "inserter" || k === "electric-pole" ? 1.08 : 1.65,
      k === "inserter" || k === "electric-pole" ? 1.08 : 1.65
    );
    object(g, [id, k, 1, 1], 0, 0, 0, undefined, true);
  }
  return c;
}

// Keep one small raster per visual variant, never a screenshot of the viewport.
// At most 4 MiB of RGBA pixels per map. Large buildings and continuous angles
// stay on the vector path. Both paths share the same z and wire ordering.
const spritePixels = 1024 * 1024;
function geometryKey(meta) {
  // Alt icons are a separate layer. Changing a count in a chest must not
  // rebuild the chest itself, or evict every other cached building.
  if (!meta) return "";
  if (!meta.alt && !meta.io && !meta.cover) return JSON.stringify(meta);
  const { alt, io, mirror, cover, drill, ...geometry } = meta;
  return Object.keys(geometry).length ? JSON.stringify(geometry) : "";
}
class MapSprites {
  images = new Map();
  pixels = 0;
  // A straight belt completely fills one 32 x 32 cell. Reuse this scratch
  // cell rather than tracing the same strokes up to eight times per row.
  unit = off(128);
  draw(g, entry, clock, px, count, scale, variant) {
    const [pr, x, y, dir, flags, meta, , radius] = entry;
    const name = scale + "|" + pr.join("|") + "|" + dir + "|" + flags + "|" + count + "|" + variant;
    let image = this.images.get(name);
    if (!image) {
      const height = radius * 2 * scale,
        width = height + (count - 1) * 32 * scale,
        area = width * height;
      while (this.pixels + area > spritePixels) {
        const oldest = this.images.keys().next().value;
        const previous = this.images.get(oldest);
        // Lots of unique moving hands can exceed the per-map budget. Avoid
        // repeatedly replacing the same canvases in the middle of one frame.
        if (previous.used === clock) return false;
        this.pixels -= previous.canvas.width * previous.canvas.height;
        this.images.delete(oldest);
      }
      image = { canvas: Object.assign(document.createElement("canvas"), { width, height }) };
      this.images.set(name, image);
      this.pixels += area;
    } else if (image.used !== clock) {
      this.images.delete(name);
      this.images.set(name, image);
    }
    image.used = clock;
    // Belts and running machines change every frame, but thousands of belts
    // of the same type, direction and shape share that frame.
    // The subtle tread moves about nine source pixels a second. Regenerate
    // it only as it crosses half a physical pixel. Cargo moves independently.
    const belt = /belt|loader|splitter/.test(pr[1]);
    const frame = belt ? Math.floor(clock * 0.96 * scale) : flags & 4 && !meta?.arm ? clock : 0;
    if (image.frame !== frame) {
      const ctx = image.canvas.getContext("2d");
      ctx.clearRect(0, 0, image.canvas.width, image.canvas.height);
      if (count > 1 && pr[1] === "transport-belt" && !meta && !(flags & ~4)) {
        const tile = this.unit.getContext("2d");
        tile.clearRect(0, 0, this.unit.width, this.unit.height);
        tile.save();
        tile.scale(scale, scale);
        tile.translate(16, 16);
        object(tile, pr, dir, flags, clock, meta);
        tile.restore();
        const d = 32 * scale,
          pad = (radius - 16) * scale;
        for (let i = 0; i < count; i++) ctx.drawImage(this.unit, 0, 0, d, d, pad + i * d, pad, d, d);
      } else {
        ctx.save();
        ctx.scale(scale, scale);
        ctx.translate(radius, radius);
        for (let i = 0; i < count; i++) {
          object(ctx, pr, dir, flags, clock, meta);
          ctx.translate(32, 0);
        }
        ctx.restore();
      }
      image.frame = frame;
    }
    const r = radius * (px / 32);
    g.drawImage(image.canvas, x - r, y - r, r * 2 + (count - 1) * px, r * 2);
    return true;
  }
}

function objectRadius(pr, meta) {
  if (pr[4]?.still) return 0;
  const kind = pr[1];
  if (kind.includes("wagon") || kind === "locomotive" || (kind.includes("rail") && !kind.endsWith("signal")))
    return 0;
  const extent = Math.max(pr[2] || 1, pr[3] || 1);
  let r = extent * 22 + 3;
  if (kind === "electric-pole") r = Math.max(r, pr[0] === "small-electric-pole" ? 40 : 76);
  if (kind === "inserter") {
    r = Math.max(r, 42);
    if (meta?.arm) r = Math.max(r, Math.max(Math.abs(meta.arm[0]), Math.abs(meta.arm[1])) / 2 + 16);
  }
  return Math.ceil(r);
}

// Only real, unmarked straight belts can be grouped without changing the
// draw order, shape or ALT overlay. Compile them once per immutable chunk,
// never per pointer event. Selection still uses the original entities.
function mapEntries(tile) {
  if (tile.entries) return tile.entries;
  const entries = [],
    straight = [];
  for (const obj of list(tile.objects)) {
    const pr = tile.types[obj[0] - 1];
    if (!pr) continue;
    const [, x, y, dir, flags, meta] = obj;
    const entry = {
      pr,
      x: x / 64,
      y: y / 64,
      dir,
      flags,
      meta,
      layer: transportLayer(pr[1], meta),
      radius: objectRadius(pr, meta),
      count: 1,
    };
    if (!pr[4]?.still && pr[1] === "transport-belt" && !(flags & ~4) && !meta && pr[2] === 1 && pr[3] === 1) {
      entry.radius = 16;
      straight.push(entry);
    } else entries.push(entry);
  }
  straight.sort((a, b) => a.y - b.y || a.x - b.x);
  let last;
  for (const e of straight) {
    if (
      last &&
      last.count < 8 &&
      last.y === e.y &&
      last.x + last.count === e.x &&
      last.pr === e.pr &&
      last.dir === e.dir &&
      last.flags === e.flags
    )
      last.count++;
    else entries.push((last = e));
  }
  return (tile.entries = entries);
}

// Position updates travel separately from terrain, belts and static buildings.
class Swarm {
  seq = 1900000000;
  constructor(map) { this.map = map; this.stop(); }
  stop() {
    clearTimeout(this.timer);
    clearTimeout(this.tween);
    this.due = this.time = 0;
    this.tween = 0;
    this.flight = null;
    this.rows = [];
    this.arms = new Map();
    this.ports = new Map();
    this.bots = [];
    this.cars=null;
    this.liveBots = false;
  }
  schedule(ms) {
    const due = performance.now() + ms;
    if (this.due && this.due <= due) return;
    this.due = due;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.ask(), ms);
  }
  ask() {
    this.due = 0;
    const m=this.map;
    if (!m.active || !m.camera || document.hidden) return;
    if (this.flight && performance.now()-this.flight.time<1500) return;
    const a=m.world(0,0), b=m.world(1,1);
    this.seq=this.seq>=1999999999?1900000001:this.seq+1;
    this.flight={seq:this.seq,time:performance.now(),surface:m.scene.surface,a,b};
    m.send({ type:"atlas",mode:"units",page:0,gesture:this.seq,down:!!m.alt,steps:m.near ? (m.robots?3:2) : 0,
      ax:Math.max(-999999,a.x-2),ay:Math.max(-999999,a.y-2),
      x:Math.min(999999,b.x+2),y:Math.min(999999,b.y+2) });
    this.schedule(1600);
  }
  async accept(packet) {
    const job=this.flight,m=this.map,d=packet.data;
    if (!job || job.seq!==packet.seq) return;
    let rows=[];
    try {
      if (d && d.surface===job.surface && d.seq===job.seq)
        rows=d.packed ? await unpackJSON(d.packed) : list(d.units);
    } catch { rows=[]; }
    if (job!==this.flight || !m.active || job.surface!==m.scene.surface) return;
    this.flight=null;
    this.due=0;
    if (!d || d.surface!==job.surface || d.seq!==job.seq) return this.schedule(400);
    const previous=new Map(this.rows.map(r=>[r.id,r]));
    const now=performance.now();
    this.period=Math.min(260,Math.max(55,now-(this.time||now)));
    this.time=now;
    this.moving=false;
    const previousCars=this.cars;
    this.cars=m.near && d.cars!=null ? new Map() : null;
    this.bounds=job;
    if (this.cars) for (const [qx,qy,dir,flags,meta,pr] of list(d.cars)) {
      const x=qx/64,y=qy/64,old=previousCars?.get(meta.car);
      const follow=old && Math.hypot(old.x-x,old.y-y)<10;
      const dx=follow ? old.x-x : 0,dy=follow ? old.y-y : 0;
      const da=follow ? (old.meta.angle-meta.angle+1.5)%1-.5 : 0;
      if (!old || dx || dy || da || flags!==old.flags) this.moving=true;
      this.cars.set(meta.car,{x,y,dx,dy,da,dir,flags,meta,pr});
    }
    this.rows=rows.map(([type,id,a,b])=>{
      const name=d.types[type-1], x=a/64, y=b/64, old=id && previous.get(id);
      const follow=old && old.name===name && Math.hypot(old.x-x,old.y-y)<6;
      if (follow && (old.x!==x || old.y!==y)) this.moving=true;
      return {name,id,x,y,dx:follow?old.x-x:0,dy:follow?old.y-y:0};
    });
    const last=this.arms;
    const ports=this.ports;
    this.ports=new Map();
    if (m.near) for (const [x,y,count] of list(d.ports)) {
      const key=x+","+y,old=ports.get(key);
      const changed=old && old.count!==count;
      const opened=changed ? now-Math.round(this.hatch(x,y,ports,now)*265) : old?.opened;
      this.ports.set(key,{count,opened});
      if (changed) this.moving=true;
    }
    this.arms=new Map();
    if (m.near) for (const [x,y,dx,dy,held] of list(d.arms)) {
      const key=x+","+y, old=last.get(key);
      const length=Math.hypot(dx,dy), angle=Math.atan2(dy,dx);
      const delta=old ? old.angle-angle : 0;
      const turn=Math.atan2(Math.sin(delta),Math.cos(delta));
      const stretch=old ? old.length-length : 0;
      if (!old || stretch || turn || old.held!==held) this.moving=true;
      this.arms.set(key,{angle,length,turn,stretch,held,wasHeld:old?.held});
    }
    const bots=new Map(this.bots.map(r=>[r.id,r]));
    const live=m.near && m.robots && d.robots!=null;
    this.bots=live ? list(d.robots).map(([name,id,a,b,face,build,still])=>{
      const x=a/64,y=b/64,old=id && bots.get(id);
      const follow=old && old.name===name && Math.hypot(old.x-x,old.y-y)<6;
      if (follow && (old.x!==x || old.y!==y)) this.moving=true;
      return {id,name,x,y,dx:follow?old.x-x:0,dy:follow?old.y-y:0,face,
        pr:[name,build?"construction-robot":"logistic-robot",1,1,still?{still:true}:null]};
    }) : [];
    if (this.moving || this.settling || previousCars?.size!==this.cars?.size ||
        previous.size!==this.rows.length || last.size!==this.arms.size ||
        bots.size!==this.bots.length || live!==this.liveBots ||
        this.rows.some(r=>previous.get(r.id)?.name!==r.name) ||
        this.bots.some(r=>bots.get(r.id)?.face!==r.face)) m.invalidate();
    this.liveBots=live;
    this.settling=this.moving;
    const busy=rows.length+this.bots.length+this.arms.size+(this.cars?.size||0);
    this.schedule(!busy ? (this.ports.size ? 180 : 640) : !m.near ? 400 : busy>180 || m.camera.px<18 || m.lod.blocked>now ? 240 :
      this.moving || this.bots.length ? 75 : 175);
  }
  hatch(x,y,ports=this.ports,time=lod.time) {
    const opened=ports.get(x+","+y)?.opened;
    if (opened==null) return 0;
    const elapsed=time-opened;
    if (elapsed>=780) return 0;
    return Math.max(0,Math.min(1,elapsed/265,(780-elapsed)/265));
  }
  blend() {
    // No intermediate paints at far zoom or under pressure. In that case
    // show the newest position immediately instead of stalling one behind.
    if (this.map.camera.px<18 || this.rows.length>350 || lod.blocked>lod.time) return 0;
    return Math.min(1,Math.max(0,1-(lod.time-this.time)/this.period));
  }
  // Interpolate reach and the shortest angular arc independently. A straight
  // line between hand positions would pull the claw through the pivot.
  armAt(x,y) {
    const a=this.arms.get(Math.round(x*64)+","+Math.round(y*64));
    if (!a || lod.time-this.time>1500) return;
    const k=this.blend();
    const length=a.length+a.stretch*k,angle=a.angle+a.turn*k;
    return {arm:[length*Math.cos(angle),length*Math.sin(angle)],held:k>.5 ? a.wasHeld : a.held};
  }
  draw(g,u,v,px) {
    if (!this.rows.length && !this.bots.length && !this.arms.size && !this.cars?.size) return;
    const k=this.blend();
    if (this.map.robots && this.map.near) for (const r of this.bots) {
      const x=u+(r.x+k*r.dx)*px,y=v+(r.y+k*r.dy)*px;
      if (x<-px || y<-px || x>this.map.width+px || y>this.map.height+px) continue;
      g.save();
      g.translate(x,y);
      g.scale(px/32,px/32);
      object(g,r.pr,r.face,0,0,{angle:r.face/16});
      g.restore();
    }
    const radius=Math.max(4,Math.min(42,px*.45));
    for (const r of this.rows) {
      const x=u+(r.x+k*r.dx)*px,y=v+(r.y+k*r.dy)*px;
      if (x < -radius || y < -radius || x>this.map.width+radius || y>this.map.height+radius) continue;
      g.beginPath();
      g.arc(x,y,radius,0,Math.PI*2);
      g.fillStyle="#5e1c18";
      g.fill();
      g.lineWidth=Math.min(2,radius*.22);
      g.strokeStyle="#ff6650";
      g.stroke();
      const pose=entityPose(r.name);
      if (pose) g.drawImage(pose.image,x-radius*.84,y-radius*.84,radius*1.68,radius*1.68);
    }
    // A patrol should not make a still factory repaint at the screen's full refresh rate.
    if (this.moving && k>0 && !this.tween) {
      this.tween=setTimeout(()=>{
        this.tween=0;
        if (this.map.active) this.map.invalidate();
      },lod.speed>=3 ? 25 : 55);
    }
  }
}

export class MapView {
  constructor(canvas, send, onPaint, error) {
    this.canvas = canvas;
    this.g = canvas.getContext("2d");
    this.send = send;
    this.onPaint = onPaint;
    this.error = error;
    this.tiles = new Map();
    this.charts = new Map();
    this.belts = new BeltItems(this, art, bytes);
    this.swarm = new Swarm(this);
    this.lod = lod;
    this.rate = 0;
    this.seq = 0;
    this.timer = null;
    this.animation = 0;
    this.clear();
  }
  clear() {
    if (lod.map===this) lod.stop();
    altIcons.clear();
    this.warningIcons=new Map();
    this.swarm.stop();
    this.belts.reset();
    this.seq++;
    this.tiles.clear();
    this.charts.clear();
    this.sprites = new MapSprites();
    this.scene = null;
    this.wireReach=0;
    this.player = null;
    this.active = false;
    this.ready = false;
    clearTimeout(this.timer);
    clearInterval(this.animation);
    cancelAnimationFrame(this.paintFrame);
    this.paintFrame = 0;
    this.animation = 0;
    this.camera = null;
    this.anchor = null;
    this.stamp = null;
    this.forceLand = false;
    this.layer = null;
    this.inspectionUntil = 0;
    clearTimeout(this.rest);
  }
  suspend() {
    lod.stop();
    this.swarm.stop();
    this.belts.reset();
    clearTimeout(this.timer);
    clearInterval(this.animation);
    this.animation = 0;
    this.active = false;
    this.seq++;
    clearTimeout(this.rest);
  }
  // All viewport math uses CSS pixels. The PC camera only supplies the initial center.
  sync(s, enabled) {
    if (!enabled || !s?.remote || s.gui || !s.pocket || document.hidden) {
      if (this.active) this.suspend();
      if (!s?.remote) this.clear();
      return;
    }
    if (s.surface !== this.scene?.surface || this.scene?.tick > s.tick) this.clear();
    const changed = !this.active;
    const itemChanged = this.held !== s.item;
    if (itemChanged) {
      this.portPreview = false;
      this.ports = [];
      this.wireReach = 0;
      this.held = s.item;
    }
    this.active = true;
    this.scene = s;
    if (!this.camera)
      this.camera = {
        x: s.x,
        y: s.y,
        px: Math.min(29, Math.max(13, this.canvas.parentElement.clientWidth / 21)),
      };
    this.resize();
    if (!this.animation)
      this.animation = setInterval(() => {
        if (this.ready && this.active && this.near && this.motion) this.invalidate();
      }, 150);
    if (changed) {
      this.swarm.schedule(80);
      this.draw();
      this.refresh(true, 8);
    } else if (itemChanged) {
      this.invalidate();
    }
  }
  get near() {
    return this.camera?.px >= 10;
  }
  get minPx() {
    return Math.max(0.7, this.width / 1120, this.height / 1120);
  }
  resize() {
    if (!this.active || !this.camera) return;
    const c = this.canvas,
      w = c.parentElement.clientWidth,
      h = c.parentElement.clientHeight;
    if (!w || !h) return;
    const k = Math.min(2, devicePixelRatio || 1, 2350 / w, 2350 / h);
    if (
      this.width === w &&
      this.height === h &&
      this.dpr === k &&
      c.width === Math.round(w * k) &&
      c.height === Math.round(h * k)
    )
      return;
    this.dpr = k;
    this.width = w;
    this.height = h;
    c.width = Math.round(w * k);
    c.height = Math.round(h * k);
    c.style.width = w + "px";
    c.style.height = h + "px";
    c.style.left = c.style.top = "50%";
    this.camera.px = Math.max(this.minPx, this.camera.px);
    this.anchor = null;
    this.invalidate();
    this.refresh(true, 30);
  }
  world(x, y) {
    const c = this.camera;
    return { x: c.x + ((x - 0.5) * this.width) / c.px, y: c.y + ((y - 0.5) * this.height) / c.px };
  }
  pixel(x, y) {
    const c = this.camera;
    return { x: (x - c.x) * c.px + this.width / 2, y: (y - c.y) * c.px + this.height / 2 };
  }
  selection(x, y) {
    const p = this.world(x, y);
    const base = { x: Math.floor(p.x), y: Math.floor(p.y), w: 1, h: 1 };
    if (!this.near) return base;
    for (let j = Math.floor(p.y / 32) - 1; j <= Math.floor(p.y / 32) + 1; j++)
      for (let i = Math.floor(p.x / 32) - 1; i <= Math.floor(p.x / 32) + 1; i++) {
        const chunk = this.tiles.get(key(i, j));
        if (!chunk?.objects) continue;
        for (const [index, u, v, dir] of list(chunk.objects)) {
          const pr = chunk.types[index - 1];
          if (!pr || ["tile", "resource", "character"].includes(pr[1])) continue;
          const w = pr[dir % 8 === 4 ? 3 : 2] || 1,
            h = pr[dir % 8 === 4 ? 2 : 3] || 1;
          const left = Math.round(i * 32 + u / 64 - w / 2),
            top = Math.round(j * 32 + v / 64 - h / 2);
          if (base.x >= left && base.x < left + w && base.y >= top && base.y < top + h)
            return { x: left, y: top, w, h };
        }
      }
    return base;
  }
  view(m) {
    if (!this.camera || !this.active) return;
    if (m.gesture !== this.anchor?.id)
      this.anchor = { id: m.gesture, ...this.world(m.ax, m.ay), scale: this.camera.px };
    this.camera.px = Math.max(this.minPx, Math.min(122, this.anchor.scale * m.scale));
    this.camera.x = this.anchor.x - ((m.x - 0.5) * this.width) / this.camera.px;
    this.camera.y = this.anchor.y - ((m.y - 0.5) * this.height) / this.camera.px;
    this.moved();
  }
  scroll(dx, dy) {
    this.camera.x += dx / this.camera.px;
    this.camera.y += dy / this.camera.px;
    this.moved();
  }
  center(pos) {
    if (!this.camera) return;
    this.camera.x = pos.x;
    this.camera.y = pos.y;
    this.moved();
  }
  coversCamera() {
    const c = this.camera;
    // A near request already covers a gutter wider than most gestures. Let
    // its normal refresh finish while the viewport fits inside that margin.
    const pad = 2;
    const dx = this.width / (2 * c.px),
      dy = this.height / (2 * c.px);
    return (
      this.near &&
      this.layer &&
      this.stamp &&
      c.x - dx >= this.stamp.ax + pad &&
      c.x + dx <= this.stamp.x - pad &&
      c.y - dy >= this.stamp.ay + pad &&
      c.y + dy <= this.stamp.y - pad
    );
  }
  moved() {
    lod.move();
    const c = this.camera;
    c.x = Math.max(-999300, Math.min(999300, c.x));
    c.y = Math.max(-999300, Math.min(999300, c.y));
    this.belts.change();
    if (!this.swarm.flight) this.swarm.schedule(85);
    this.invalidate();
    const t = performance.now();
    const covered = this.coversCamera();
    if (this.near !== this.layer || (!covered && t - (this.lastAsk || 0) > 160 && !this.receiving)) {
      this.lastAsk = t;
      this.refresh(true, 8);
    }
    clearTimeout(this.rest);
    if (!covered)
      this.rest = setTimeout(() => {
        if (this.active && !this.coversCamera()) this.refresh(true, 18);
      }, 135);
  }
  invalidate() {
    if (!this.paintFrame)
      this.paintFrame = requestAnimationFrame(stamp => {
        this.paintStamp = stamp;
        this.paintFrame = 0;
        this.draw();
      });
  }
  refresh(full = false, wait = 40) {
    if (!this.active) return;
    this.receiving = false;
    clearTimeout(this.timer);
    this.seq = (this.seq + 1) % 1900000000;
    this.full = full;
    this.timer = setTimeout(() => this.ask(0), wait);
  }
  refreshWhenIdle(deadline) {
    // Only the periodic re-read of already visible terrain may wait.
    // New views, action results and missing chunks keep their own timers.
    const wait = Math.min(this.inspectionUntil, deadline) - performance.now();
    if (wait > 0 && this.coversCamera()) this.timer = setTimeout(() => this.refreshWhenIdle(deadline), wait);
    else this.refresh(false, 0);
  }
  ask(page) {
    if (!this.active || document.hidden) return;
    if (page === 0) {
      // Give the map a gutter so panning does not immediately expose tiles
      // that are still in flight. Include centres of large off-screen entities.
      const gutter = this.near ? Math.max(12, Math.min(32, 340 / this.camera.px), Math.min(this.wireReach || 0, 64)) : 32;
      const a = this.world(0, 0),
        b = this.world(1, 1);
      this.layer = this.near;
      this.stamp = {
        ax: Math.max(-999999, a.x - gutter),
        ay: Math.max(-999999, a.y - gutter),
        x: Math.min(999999, b.x + gutter),
        y: Math.min(999999, b.y + gutter),
        mode: this.near ? (this.full ? "full" : "update") : "chart",
        ...(this.portPreview ? { code: "ports" } : {}),
      };
      if (this.near) {
        let known = "";
        for (const tile of this.forceLand ? [] : Array.from(this.tiles.values()).reverse()) {
          if (!tile.rev || !tile.bitmap) continue;
          const next = known ? known + "," + tile.rev : String(tile.rev);
          if (next.length > 250) break;
          known = next;
        }
        this.stamp.action = "delta";
        this.stamp.id = known;
        this.forceLand = false;
      }
    }
    this.receiving = true;
    this.send({
      type: "atlas",
      gesture: this.seq,
      page,
      down: !!this.alt,
      steps: this.robots && !this.swarm.liveBots ? 1 : 0,
      ...this.stamp,
    });
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.refresh(true, 90), 1600);
  }
  async accept(packet) {
    if (packet.seq >= 2000000000) return this.belts.accept(packet);
    if (packet.seq >= 1900000000) return this.swarm.accept(packet);
    if (!this.active || this.seq !== packet.seq) return;
    const data = packet.data;
    if (!data || data.restart) {
      this.refresh(true, 220);
      return;
    }
    if (data.error) {
      this.error(data.error);
      this.refresh(true, 1500);
      return;
    }
    const turn = this.seq;
    if (turn !== data.seq) return;
    if (this.portPreview && data.ports) this.ports = list(data.ports);
    clearTimeout(this.timer);
    try {
      const chunks = await Promise.all(
        list(data.chunks).map(async (c) => {
          const old = (c.live ? this.tiles : this.charts).get(key(c.x, c.y));
          if (c.live) {
            if (c.keep) {
              if (!old?.bitmap || old.rev !== c.rev) return null;
              return old;
            }
            // A page can be requested repeatedly while the camera is moving.
            // Reuse the decoded entities only for an exact packet match.
            c.signature = c.packed || JSON.stringify([c.types, c.objects, c.wires]);
            const unchanged = c.signature === old?.signature;
            if (c.packed) {
              if (unchanged) {
                c.types = old.types;
                c.objects = old.objects;
                c.wires = old.wires;
              } else Object.assign(c, await unpackJSON(c.packed));
            }
            // A new entity update often contains exactly the same ground.
            // Reusing the raster avoids generating 262,144 pixels per chunk.
            const land = c.land || old?.land;
            if (
              old?.live &&
              old.bitmap &&
              land &&
              old.land?.cells === land.cells &&
              JSON.stringify(old.land.types) === JSON.stringify(land.types)
            ) {
              if (unchanged && old.rev === c.rev) return old;
              c.bitmap = old.bitmap;
            } else if (land) c.bitmap = await ground(land, c.x, c.y);
            c.land = land;
          } else if (c.chart) {
            if (c.chart === old?.chart) {
              if (JSON.stringify(c.marks) === JSON.stringify(old.marks)) return old;
              c.bitmap = old.bitmap;
            } else c.bitmap = await chart(c.chart);
          }
          return c;
        })
      );
      if (!this.active || this.seq !== turn) return;
      if (chunks.includes(null)) {
        this.forceLand = true;
        this.refresh(true, 80);
        return;
      }
      let repaint =
        !this.ready ||
        (data.last && !lod.ready) ||
        this.player?.[0] !== data.player?.[0] || this.player?.[1] !== data.player?.[1];
      this.player = data.player;
      for (const c of chunks) {
        const k = key(c.x, c.y);
        if (data.near && !c.live && this.tiles.delete(k)) repaint = true;
        if (!c.live && !c.chart) {
          if (this.charts.delete(k)) repaint = true;
          if (this.tiles.delete(k)) repaint = true;
          continue;
        }
        const store = c.live ? this.tiles : this.charts;
        if (store.get(k) !== c) repaint = true;
        store.delete(k);
        store.set(k, c);
      }
      while (this.charts.size > 1600) this.charts.delete(this.charts.keys().next().value);
      while (this.tiles.size > 100) this.tiles.delete(this.tiles.keys().next().value);
      this.ready = true;
      this.belts.update(data);
      this.receiving = !data.last;
      if (repaint) this.invalidate();
      if (!data.last) this.timer = setTimeout(() => this.ask(data.next), 15);
      else if (data.near) {
        const deadline = performance.now() + 1500;
        this.timer = setTimeout(() => this.refreshWhenIdle(deadline), 510);
      } else this.timer = setTimeout(() => this.refresh(false, 0), 3500);
    } catch (e) {
      if (!this.active || this.seq !== turn) return;
      this.error("map");
      this.refresh(true, 2200);
      console.warn("Map data: " + e.message);
    }
  }
  // Resource tiles are already in the visible map. Moving a mining blueprint
  // must not issue a separate game request for every drill.
  portsAt(x,y,ports,spec) {
    if (!spec?.needsOre) return ports;
    const radius=spec.mine;
    for(const [u,v,category] of this.fluidOre)
      if(Math.abs(x-u)<=radius && Math.abs(y-v)<=radius && spec.needsOre[category])return ports;
    return ports.slice(0,1);
  }
  draw() {
    if (!this.active) return;
    lod.begin(this);
    const s = this.scene,
      c = this.canvas,
      g = this.g;
    const w = this.width,
      h = this.height;
    const px = this.camera.px;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const u = w / 2 - this.camera.x * px,
      v = h / 2 - this.camera.y * px;
    g.fillStyle = "#12191d";
    g.fillRect(0, 0, w, h);
    const all = [],
      badges = [],
      wires = [],
      signals = [];
    this.coverage = [];
    this.fluidOre = [];
    this.copper = [];
    this.planRails = [];
    this.traffic = [];
    const near = this.near;
    const cars=near && lod.time-this.swarm.time<1500 && this.swarm.cars;
    if (cars?.size) {
      const k=this.swarm.blend();
      for (const r of cars.values()) {
        const {pr,flags,dir}=r;
        const x=r.x+k*r.dx,y=r.y+k*r.dy,xx=u+x*px,yy=v+y*px;
        if (xx<-5*px || xx>w+5*px || yy<-5*px || yy>h+5*px) continue;
        const meta={...r.meta,angle:(r.meta.angle+k*r.da+1)%1};
        this.traffic.push({x,y,kind:pr[1],id:meta.train,angle:meta.angle});
        all.push([pr,xx,yy,dir,flags,meta,transportLayer(pr[1],meta),0,1]);
        if (flags>>>5) badges.push([flags>>>5,xx,yy,Math.min(pr[2],pr[3]),this.alt && meta.alt?.length]);
      }
    }
    this.motion = false;
    const dim = 32 * px;
    const edge = (n) => Math.round(n * this.dpr) / this.dpr;
    for (let ty = Math.floor(-v / dim) - 1; ty <= Math.floor((h - v) / dim) + 1; ty++)
      for (let tx = Math.floor(-u / dim) - 1; tx <= Math.floor((w - u) / dim) + 1; tx++) {
        const id = key(tx, ty);
        const detailed = this.tiles.get(id),
          coarse = this.charts.get(id);
        const tile = near && detailed?.bitmap ? detailed : coarse || detailed;
        if (!tile) continue;
        const x = tile.x * 32 * px + u,
          y = tile.y * 32 * px + v;

        if (tile.bitmap) {
          g.imageSmoothingEnabled = !!tile.live;
          g.drawImage(tile.bitmap, edge(x), edge(y), edge(x + dim) - edge(x), edge(y + dim) - edge(y));
        }
        if (!tile.live) {
          for (const mark of list(tile.marks)) {
            if (mark[2] === "pole") {
              if (s.item !== "empty")
                this.coverage.push([[mark[3], "electric-pole", mark[4], mark[4], mark[5]],tx*32+mark[0]/64,ty*32+mark[1]/64,0]);
              continue;
            }
            if (mark[2] === "train" || mark[2] === "stop") {
              const wx=tx*32+mark[0]/64,wy=ty*32+mark[1]/64;
              if (mark[2]==="train" && mark[7]) {
                if (cars && wx>=this.swarm.bounds.a.x-6 && wx<=this.swarm.bounds.b.x+6 &&
                    wy>=this.swarm.bounds.a.y-6 && wy<=this.swarm.bounds.b.y+6) continue;
                const pr=[mark[5],mark[6],2,6,{still:true}];
                all.push([pr,u+wx*px,v+wy*px,0,0,{angle:mark[4]},1,0,1]);
              }
              this.traffic.push({x:wx,y:wy,kind:mark[2],id:mark[3],angle:mark[4],original:!!mark[7]});
              continue;
            }
            signals.push([x + (mark[0] * px) / 64, y + (mark[1] * px) / 64, mark[2], mark[3]]);
          }
          continue;
        }
        for (const e of mapEntries(tile)) {
          const { pr, dir, flags, meta, layer, radius, count } = e;
          if (cars && meta?.car) {
            const {a,b}=this.swarm.bounds;
            const wx=tx*32+e.x,wy=ty*32+e.y;
            if (cars.has(meta.car) || (wx>=a.x-6 && wx<=b.x+6 && wy>=a.y-6 && wy<=b.y+6)) continue;
          }
          if(this.alt && pr[1]==="resource" && pr[4])this.fluidOre.push([tx*32+e.x,ty*32+e.y,pr[4]]);
          if (s.item === "blueprint" && !(flags & 2) && !(dir % 4) &&
              (pr[1] === "straight-rail" || pr[1] === "legacy-straight-rail"))
            this.planRails.push({x:tx*32+e.x,y:ty*32+e.y,dir});
          if (meta?.cover && !(flags & 2) && s.item !== "empty")
            this.coverage.push([[...pr.slice(0,4), meta.cover],tx*32+e.x,ty*32+e.y,dir]);
          if (meta?.train || (pr[1] === "train-stop" && !(flags&1)))
            this.traffic.push({x:tx*32+e.x,y:ty*32+e.y,kind:meta?.train?pr[1]:"stop",id:meta?.train,angle:meta?.angle,original:!!(meta?.train && pr[4]?.still)});
          const xx = x + e.x * px,
            yy = y + e.y * px;
          if ((!this.robots || this.swarm.liveBots) && (pr[1] === "construction-robot" || pr[1] === "logistic-robot")) continue;
          // Long inserters, wagons and ramps can reach in from well outside
          // the canvas. Keep their full extent even on the vector path.
          const extra = radius
            ? radius * (px / 32) + 2
            : pr[1] === "rail-ramp"
              ? 9 * px
              : Math.max(5, (pr[2] + pr[3]) * 0.55) * px;
          if (xx + (count - 1) * px < -extra || xx > w + extra || yy < -extra || yy > h + extra) continue;
          if (near && !(flags&3) && (flags&~7) && xx>=-60 && xx<w+60 && yy>=-60 && yy<h+60) {
            const code=flags>>>5 || (flags&8 ? 2 : 4);
            badges.push([code,xx,yy,Math.min(pr[2],pr[3]),this.alt && meta?.alt?.length]);
          }
          if (!near && (pr[1] === "rail-signal" || pr[1] === "rail-chain-signal")) {
            signals.push([xx, yy, meta?.signal, pr[1] === "rail-chain-signal"]);
            continue;
          }
          const arm=near && pr[1]==="inserter" && !(flags&1) && this.swarm.armAt(tx*32+e.x,ty*32+e.y);
          const hatch=near && pr[1]==="roboport" && !(flags&1) &&
            this.swarm.hatch(Math.round((tx*32+e.x)*64),Math.round((ty*32+e.y)*64));
          const state=arm ? {...meta,...arm} : hatch ? {...meta,hatch} : meta;
          all.push([pr, xx, yy, dir, flags, state, layer, arm?0:radius, count]);
        }
        wires.push(...list(tile.wires));
      }
    const clock = performance.now() / 53;
    // Always sample at native resolution or above. At high zoom keep the
    // original vector drawing instead of enlarging a low-resolution sprite.
    const pixelSize = px * this.dpr;
    const spriteScale = pixelSize <= 32 ? 1 : pixelSize <= 64 ? 2 : 0;
    g.imageSmoothingEnabled = true;
    all.sort((a, b) => a[6] - b[6] || a[2] - b[2] || a[1] - b[1]);
    let cargo = near && this.belts.cells.size > 0;
    const contents = () => {
      this.belts.draw(g, u, v, px, w, h);
      // Draw the metal lids over the items at a tunnel or splitter mouth.
      for (const [pr, x, y, dir, flags, meta, layer] of all) {
        if (layer >= 0) break;
        if (layer !== -1 || pr[1] === "transport-belt" || flags & 1) continue;
        const lid=pr[4]?.still && entityPose(pr[0],dir,flags,pr[1],meta,undefined,pr[2]*pr[3],undefined,pr[2]!==pr[3]);
        g.save();
        g.translate(x, y);
        g.scale(px / 32, px / 32);
        if (lid && !lid.icon) g.drawImage(lid.image,lid.x,lid.y,lid.w,lid.h);
        else {
          g.rotate((dir * Math.PI) / 8);
          drawBeltCover(g, pr[1], Math.max(1, Math.min(4, pr[2] || 1)), tint(pr[0]), meta);
        }
        g.restore();
      }
    };
    // Complete the entire track bed before laying steel. Ground and
    // elevated tracks have separate passes, each below its own traffic.
    const rails=[];
    const flushRails=()=>{
      g.save();
      for (const [p,transform,alpha] of rails) {
        g.setTransform(transform);
        g.globalAlpha=alpha;
        g.drawImage(p.image,p.x,p.y,p.w,p.h);
      }
      g.restore();
      rails.length=0;
    };
    for (let i = 0; i < all.length; i++) {
      if (rails.length && all[i][6]!==all[i-1][6]) flushRails();
      if (cargo && all[i][6] >= 0) {
        contents();
        cargo = false;
      }
      const [pr, x, y, dir, flags, meta, , radius, row] = all[i];
      if (!pr[4]?.still && (/belt|loader|splitter/.test(pr[1]) || flags & 4)) this.motion = true;
      // A pinch commonly crosses the 2x boundary. Keep long straight belts
      // at native resolution a little farther in, within the same pixel cap.
      const scale = spriteScale || (row > 1 && pixelSize <= 128 ? Math.ceil(pixelSize / 32) : 0);
      if (scale && radius && radius <= 96) {
        // Collapse contiguous identical one-tile sprites into a short row.
        // Corners, gaps and state changes still split the run.
        const variant = geometryKey(meta);
        let count = 1;
        if (row === 1 && radius <= 32 && pr[2] === 1 && pr[3] === 1) {
          while (count < 8 && i + count < all.length) {
            const next = all[i + count];
            if (
              next[0] !== pr ||
              next[8] !== 1 ||
              next[3] !== dir ||
              next[4] !== flags ||
              next[2] !== y ||
              Math.abs(next[1] - x - px * count) > 0.001 ||
              geometryKey(next[5]) !== variant
            )
              break;
            count++;
          }
        }
        if (this.sprites.draw(g, all[i], clock, px, row > 1 ? row : count, scale, variant)) {
          i += count - 1;
          continue;
        }
      }
      g.save();
      g.translate(x, y);
      g.scale(px / 32, px / 32);
      for (let step = 0; step < row; step++) {
        if ((x + step * px >= -px && x + step * px <= w + px) || row === 1)
          object(g, pr, dir, flags, clock, meta, false, rails);
        g.translate(32, 0);
      }
      g.restore();
    }
    if (rails.length) flushRails();
    if (cargo) contents();
    for (const [sx, sy, ex, ey, col, start, end, planned] of wires) {
      if(col===3 && this.wireReach) this.copper.push([sx,sy,ex,ey]);
      const [a, b] = wireAnchor(start, col),
        [d, e] = wireAnchor(end, col),
        x = u + (sx + a) * px,
        y = v + (sy + b) * px,
        X = u + (ex + d) * px,
        Y = v + (ey + e) * px;
      if (
        (x < -2 && X < -2) ||
        (x > w + 2 && X > w + 2) ||
        (y < -px - 2 && Y < -px - 2) ||
        (y > h + 2 && Y > h + 2)
      )
        continue;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo((x + X) / 2, (y + Y) / 2 + px * (col === 1 ? 0.4 : col === 2 ? 0.65 : 0.95), X, Y);
      if (planned) g.setLineDash([4,3]);
      g.lineWidth = col === 3 ? 2.7 : 3.6;
      g.strokeStyle = "#151714ab";
      g.stroke();
      g.lineWidth = col === 3 ? 1.35 : 2;
      g.strokeStyle = col === 1 ? "#f05a42" : col === 2 ? "#75d360" : "#e59a54";
      g.stroke();
      if (planned) g.setLineDash([]);
    }
    if (near && this.alt) {
      for (const [pr, x, y, , , meta] of all) if (meta?.alt) drawAlt(g, pr, x, y, px, meta.alt);
      for (const [, x, y, dir, , meta] of all)
        if (meta?.io) drawPorts(g,x,y,px,dir,this.portsAt((x-u)/px,(y-v)/px,meta.io,meta.drill),meta.mirror);
    }
    for (const [x, y, state, chain] of signals) {
      g.save();
      g.translate(x, y);
      drawSignal(g, state, !!chain, true, Math.min(5.5, Math.max(2.2, px * 0.85)));
      g.restore();
    }
    this.swarm.draw(g,u,v,px);
    if (badges.length) drawWarnings(this,g,badges,px);
    if (this.player && !near) {
      const x = u + this.player[0] * px,
        y = v + this.player[1] * px;
      dot(g, x, y, 12, "#ffa32d", "#201e1a");
      dot(g, x, y, 4, "#fff4d1");
    }
    if ((this.grid || (s.item && s.item !== "empty")) && near) {
      g.strokeStyle = "#dfecf821";
      g.lineWidth = 1;
      g.beginPath();
      for (let x = u % px; x < w; x += px) {
        g.moveTo(x, 0);
        g.lineTo(x, h);
      }
      for (let y = v % px; y < h; y += px) {
        g.moveTo(0, y);
        g.lineTo(w, y);
      }
      g.stroke();
    }
    c.dataset.eye = [this.camera.x, this.camera.y, px].join(",");
    c.dataset.layer = near ? "detail" : "chart";
    if (this.ready) this.onPaint();
    lod.end(this.paintStamp);
    this.paintStamp = 0;
  }
}
