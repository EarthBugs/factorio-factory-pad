// World-space drawings use 32 units per tile. The same paths serve the
// detailed map and the unconfirmed blueprint layer.
const rolling = new Set([
  "locomotive",
  "fluid-wagon",
  "cargo-wagon",
  "infinity-cargo-wagon",
  "artillery-wagon",
]);
const rails =
  /^(?:(?:legacy|elevated)-)?(?:straight-rail|half-diagonal-rail|curved-rail(?:-a|-b)?|rail-ramp)$/;
export function transportLayer(kind, meta) {
  if (kind === "resource") return -5;
  if (kind === "tile") return -4;
  if (kind === "fish") return -3;
  if (/belt|splitter|loader/.test(kind)) return -1;
  if (rails.test(kind)) return kind.startsWith("elevated-") || kind === "rail-ramp" ? 4 : -2;
  if (kind === "inserter" || kind === "electric-pole") return 2;
  if (rolling.has(kind)) return meta?.upper ? 5 : 1;
  if (kind === "rail-signal" || kind === "rail-chain-signal") return 6;
  if (kind === "construction-robot" || kind === "logistic-robot") return 7;
  return 0;
}
const anchors = [
  [0, 0],
  [0, -0.9],
  [0, -1.42],
  [0, -1.96],
  [0, -0.95],
  [-0.4, 0],
  [0.4, 0],
];
export function wireAnchor(pin, color) {
  const anchor = anchors[pin] || anchors[0];
  if (!pin || pin > 4 || color === 3) return anchor;
  return [anchor[0] + (color === 1 ? -1 : 1) * (pin === 1 ? 0.31 : 0.47), anchor[1]];
}
// Use the same north-facing coordinates for the live map, a ghost in the
// world, the build cursor and blueprint parts. Offsets are measured in tiles.
export function drawPorts(g, x, y, scale, dir, ports, mirror = false) {
  if (!ports?.length || scale < 4) return;
  const size = Math.max(3.3, Math.min(19, scale * 0.325));
  g.save();
  g.translate(x, y);
  g.rotate(((dir - (dir % 4)) * Math.PI) / 8);
  if (mirror) g.scale(-1, 1);
  g.lineJoin = "round";
  for (const row of ports) {
    const i = dir % 4 === 2 && row.length >= 7 ? 4 : 0;
    const kind = row[3];
    g.save();
    g.translate(row[i] * scale, row[i + 1] * scale);
    g.rotate((row[i + 2] * Math.PI) / 8);
    if (kind) g.translate(0, -0.48 * scale);
    if (kind === 1) g.rotate(Math.PI);
    g.fillStyle = kind ? "#20dafa" : "#ffe821";
    // Two interlocking triangles show a through-pipe. Pointing into the
    // building and out of it must remain distinguishable at small sizes.
    const dual = kind === 3;
    for (let n = 0; n < (dual ? 2 : 1); n++) {
      if (n) g.rotate(Math.PI);
      const tip = dual ? -0.52 : 0;
      g.beginPath();
      g.moveTo(tip * size, -0.58 * size);
      g.lineTo((tip + (dual ? 0.51 : 1)) * size, 0.39 * size);
      g.lineTo((dual ? -1.16 : -1) * size, 0.39 * size);
      g.closePath();
      g.strokeStyle = "#121516ed";
      g.lineWidth = Math.max(2.2, size * 0.31);
      g.stroke();
      g.fill();
      g.strokeStyle = kind ? "#0589ba" : "#ed8a19";
      g.lineWidth = Math.max(0.7, size * 0.12);
      g.stroke();
    }
    g.restore();
  }
  g.restore();
}
function dot(g, x, y, r, fill, border) {
  g.beginPath();
  g.arc(x, y, r, 0, 2 * Math.PI);
  g.fillStyle = fill;
  g.fill();
  if (border) {
    g.lineWidth = 1;
    g.strokeStyle = border;
    g.stroke();
  }
}
export function drawSignal(g, state, chain, chart = false, r = 6) {
  const color =
    { green: "#85ef60", yellow: "#ffcf38", red: "#fc5142", blue: "#50bfff", orange: "#ffad34" }[state] ||
    "#a6a9aa";
  if (!chart) {
    block(g, -8, 9, 16, 6, "#605c4d");
    block(g, -3, -2, 6, 16, "#797669");
    for (const x of [-6, 6]) bolt(g, x, 12, 1.25);
    if (chain) {
      line(g, [0, -14, 13, 0, 0, 14, -13, 0], "#202421", 0, true);
      line(g, [-11, 0, 0, -11, 11, 0], "#adaba0", 2);
    } else {
      dot(g, 0, 0, 10, "#272927", "#141919");
      line(g, [-10, 1, -8, -8, 0, -11, 8, -8, 10, 1], "#87887c", 2.5);
      line(g, [-7, -8, 0, -10, 6, -8], "#dfd8b9", 1);
      dot(g, 0, 0, 8, color + "54");
    }
  }
  if (chain) {
    g.save();
    g.rotate(Math.PI / 4);
    g.fillStyle = "#152022";
    g.fillRect(-r - 1, -r - 1, 2 * r + 2, 2 * r + 2);
    g.fillStyle = color;
    g.fillRect(-r * 0.74, -r * 0.74, r * 1.48, r * 1.48);
    g.restore();
  } else dot(g, 0, 0, r, color, "#191b1c");
  if (!chart) {
    ellipse(g, -1.5, -2, 2.5, 1.45, "#fffbd6c9", -0.32);
    dot(g, 1, -1, 0.8, "#fff");
  }
}
export function drawTransport(g, pr, dir, flags, clock, shade, meta = {}) {
  const [id, kind] = pr;
  if (/belt|splitter|loader/.test(kind)) {
    g.rotate((dir * Math.PI) / 8);
    belt(g, kind, pr[2] || 1, shade, flags & 1 ? 0 : clock, meta);
  } else if (kind === "pipe" || kind === "pipe-to-ground") pipe(g, kind === "pipe-to-ground", dir, meta.mask);
  else if (rails.test(kind)) track(g, kind, dir, meta.ends);
  else if (rolling.has(kind)) carriage(g, kind, meta, dir);
  else if (kind === "electric-pole") pole(g, id, pr[2]);
  else if (kind === "inserter") arm(g, id, dir, shade, meta, clock, flags & 4);
  else if (kind === "radar" || id === "radar") {
    g.scale((pr[2] || 3) / 3, (pr[3] || 3) / 3);
    radar(g, clock, flags & 4);
  } else if (kind === "fish") fish(g, meta.angle ?? dir / 16);
  else if (kind === "logistic-robot" || kind === "construction-robot") bot(g, kind, meta);
  else if (kind === "rail-signal" || kind === "rail-chain-signal") {
    drawSignal(g, meta.signal, kind === "rail-chain-signal");
  } else return false;
  return true;
}

function rect(g, x, y, w, h, color) {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}
function block(g, x, y, w, h, base, shine = "#ddd7bb", edge = "#25251f") {
  rect(g, x - 1, y - 1, w + 2, h + 2, edge);
  rect(g, x, y, w, h, base);
  rect(g, x, y, w, 1.25, shine);
  rect(g, x, y + 1, 1, h - 1, "#ffffff36");
  rect(g, x + w - 2, y + 1, 2, h - 1, "#090b1055");
  rect(g, x, y + h - 2, w, 2, "#090b1066");
}
function line(g, points, color, width, close = false) {
  g.beginPath();
  g.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) g.lineTo(points[i], points[i + 1]);
  if (close) {
    g.closePath();
    g.fillStyle = color;
    g.fill();
  } else {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.stroke();
  }
}
function ellipse(g, x, y, w, h, c, angle = 0) {
  g.beginPath();
  g.ellipse(x, y, w, h, angle, 0, Math.PI * 2);
  g.fillStyle = c;
  g.fill();
}
function gradient(g, x, y, X, Y, ...colors) {
  const fill = g.createLinearGradient(x, y, X, Y);
  colors.forEach((color, i) => fill.addColorStop(i / (colors.length - 1), color));
  return fill;
}
function bolt(g, x, y, r = 1.5) {
  dot(g, x, y, r, "#26251f");
  dot(g, x - 0.25, y - 0.45, r * 0.58, "#dbceb3");
}
// Cut the corners away and bevel the rim. These plates stay legible even
// when all of the seams and bolts shrink to a single pixel.
function plate(g, x, y, w, h, c, cut = 4) {
  const X = x + w,
    Y = y + h;
  const corners = [
    x,
    y + cut,
    x + cut,
    y,
    X - cut,
    y,
    X,
    y + cut,
    X,
    Y - cut,
    X - cut,
    Y,
    x + cut,
    Y,
    x,
    Y - cut,
  ];
  line(g, corners, c, 0, true);
  g.lineWidth = 1.7;
  g.strokeStyle = "#20211f";
  g.stroke();
  line(g, [x + 1.6, Y - cut, x + 1.6, y + cut, x + cut, y + 1.6, X - cut, y + 1.6], "#ffefce8c", 1.3);
  line(g, [X - 2, y + cut, X - 2, Y - cut, X - cut, Y - 2, x + cut, Y - 2], "#15151174", 2.3);
}
function tread(g, shade, clock, bend = 0) {
  // North is forward. Left and right denote the side feeding the output.
  // Arc length and phase both run from the incoming edge to the outgoing edge.
  const length = bend ? 8 * Math.PI : 32;
  const point = (s, offset = 0) => {
    if (!bend) return [offset, 16 - s];
    const a = s / 16,
      rad = 16 - bend * offset;
    return [bend * (16 - rad * Math.sin(a)), rad * Math.cos(a) - 16];
  };
  const track = (offset, color, width) => {
    g.beginPath();
    if (bend) {
      const r = 16 - bend * offset;
      g.arc(bend * 16, -16, r, Math.PI / 2, bend > 0 ? Math.PI : 0, bend < 0);
    } else {
      g.moveTo(offset, 16);
      g.lineTo(offset, -16);
    }
    g.strokeStyle = color;
    g.lineWidth = width;
    g.stroke();
  };
  track(0, "#272521", 32);
  track(0, "#4e4c45", 25.5);
  for (const side of [-1, 1]) {
    track(side * 14.4, "#56534a", 2.2);
    track(side * 13.85, "#afa48d", 0.92);
    track(side * 7.65, "#59564d", 7.3);
    track(side * 11.7, "#393834", 0.9);
    for (const s of [0.22, 0.73]) {
      const [x, y] = point(length * s, 14.4 * side);
      bolt(g, x, y, 1.35);
    }
  }
  // Motion follows the tread. Only the low-contrast transverse slats
  // move; arrows and the dark grooves between the two lanes stay still.
  const step = length / 4;
  const t = ((clock * 0.48) % 8) / 8;
  g.beginPath();
  for (let j = 0; j < 4; j++) {
    const s = (j + t) * step;
    for (const side of [-1, 1]) {
      g.moveTo(...point(s, side * 3.5));
      g.lineTo(...point(s, side * 11));
    }
  }
  g.lineWidth = 1.8;
  g.strokeStyle = "#69665c";
  g.stroke();
  for (const frac of bend ? [0.3, 0.78] : [0.28, 0.78]) {
    const s = frac * length;
    // Turn a rigid chevron along the tangent. Sampling the two lane
    // radii independently would stretch the outer arm on every bend.
    const [x, y] = point(s);
    g.save();
    g.translate(x, y);
    if (bend) g.rotate(bend * (s / 16 - Math.PI / 2));
    const path = [-5.5, 2.6, 0, -1.55, 5.5, 2.6];
    g.lineJoin = "round";
    line(g, path, "#332f26", 4.5);
    line(g, path, shade, 2.85);
    line(g, [-5.3, 2, 0, -2, 5.3, 2], "#ffeacb70", 0.9);
    g.restore();
  }
}
function belt(g, kind, width, shade, clock, m) {
  const count = Math.max(1, Math.min(width, 4));
  for (let i = 0; i < count; i++) {
    g.save();
    g.translate(32 * (i - (count - 1) / 2), 0);
    tread(g, shade, clock, kind === "transport-belt" ? m.bend : 0);
    g.restore();
  }
  drawBeltCover(g, kind, count, shade, m);
}
export function drawBeltCover(g, kind, count, shade, m = {}) {
  if (kind === "underground-belt" || kind === "linked-belt") {
    // Raised lip on the buried side. At the exit the lip faces forward.
    g.save();
    if (m.out) g.rotate(Math.PI);
    plate(g, -15, -15, 30, 22, "#565348", 3);
    rect(g, -11, -6, 22, 9, gradient(g, 0, -6, 0, 3, "#0c0e0f", "#242523", "#403e36"));
    for (const side of [-1, 1]) {
      const x = side * 12.6;
      block(g, x - 2.7, -10, 5.4, 19, shade);
      rect(g, x - 2, -2, 4, 4, "#514d44");
      bolt(g, x, 5.5, 1.4);
    }
    plate(g, -15, -15, 30, 12, shade, 3);
    for (let x = -10; x <= 9; x += 6) line(g, [x - 1.8, -12.5, x + 1.5, -6], "#36332c", 3);
    rect(g, -10, -4.8, 20, 1, "#eee1bd");
    g.restore();
    const y = m.out ? -8 : 9;
    line(g, [-6, y + 3, 0, y - 3, 6, y + 3], "#171512", 6);
    line(g, [-6, y + 3, 0, y - 3, 6, y + 3], m.out ? "#b6f4bc" : "#ffe49b", 3);
  } else if (kind !== "transport-belt") {
    // A common bridge and motor spans both lanes of a splitter.
    const w = count * 32;
    plate(g, -w / 2 + 1, -10, w - 2, 20, "#585550");
    for (let i = 0; i < count; i++) {
      const cx = 32 * (i - (count - 1) / 2);
      block(g, cx - 12, -7, 24, 14, "#38372e");
      for (let x = cx - 9; x < cx + 12; x += 6)
        rect(g, x - 2.5, -6, 5, 11, gradient(g, x - 2.5, 0, x + 2.5, 0, "#7b776a", "#bbb59f", "#48463e"));
      for (const y of [-10, 8]) block(g, cx - 12, y, 24, 3, shade);
    }
    for (const s of [-1, 1]) {
      const x = (w / 2 - 3) * s;
      block(g, x - 2, -8, 4, 16, shade);
      for (const y of [-5, 5]) bolt(g, x, y, 1.25);
    }
    plate(g, -8, -13, 16, 26, shade, 3);
    dot(g, 0, 0, 6, "#615d50", "#252620");
    dot(g, 0, 0, 4, shade);
    bolt(g, 0, 0, 2);
    for (const y of [-8, 8]) rect(g, -4, y, 8, 1.3, "#524536");
  }
}
function pipe(g, under, dir, mask) {
  if (under) g.rotate((dir * Math.PI) / 8);
  const tops = under ? 1 : (mask ?? 5);
  const tube = () => gradient(g, -8, 0, 8, 0, "#676c62", "#d3d3bc", "#92998e", "#727871", "#3d4442");
  // Draw a continuous section across a straight tile. The small joint at
  // either edge mates to the next tile, including at tees and corners.
  const straight = tops === 5 || tops === 10;
  if (straight) {
    if (tops === 10) g.rotate(Math.PI / 2);
    rect(g, -9, -16, 18, 32, "#252927");
    rect(g, -8, -16, 16, 32, tube());
  } else {
    dot(g, 0, 0, 9.5, "#272829");
  }
  for (let i = 0; i < 4; i++) {
    if (straight ? i % 2 === 0 : tops & (1 << i)) {
      if (!straight) {
        rect(g, -9, -16, 18, 16, "#222623");
        rect(g, -8, -16, 16, 16, tube());
      }
      rect(g, -10, -16, 20, 5, "#282b28");
      rect(g, -9, -15.3, 18, 3.2, tube());
      rect(g, -6, -15.3, 6, 0.95, "#f4eac9");
      for (const x of [-9, 9]) rect(g, x - 1, -14.8, 2, 2.2, "#929586");
    }
    g.rotate(Math.PI / 2);
  }
  if (under) {
    plate(g, -14, -8, 28, 23, "#555b58");
    for (const x of [-11.5, 11.5]) {
      block(g, x - 1.8, -5, 3.6, 16, "#bd9348");
      for (const y of [-1, 5]) line(g, [x - 1.6, y + 1.3, x + 1.6, y - 1.3], "#3d372d", 2);
    }
    ellipse(g, 0, 3, 10, 9, "#222626");
    ellipse(g, 0, 1, 10, 9, tube());
    ellipse(g, 0, 2, 7.6, 6.1, "#d5d3b2");
    ellipse(g, 0, 1, 7.2, 5.6, "#182123");
    ellipse(g, 0, 3.4, 5, 1.7, "#475956");
    line(g, [-4, 9, 0, 12, 4, 9], "#ffdf83", 2);
  } else if (!straight) {
    const c = g.createRadialGradient(-3, -4, 1, -1, -1, 10);
    c.addColorStop(0, "#dedfc6");
    c.addColorStop(0.6, "#858b83");
    c.addColorStop(1, "#444e4a");
    dot(g, 0, 0, 8.7, c);
    if (!tops) {
      dot(g, 0, 0, 6, "#737970", "#373b37");
      bolt(g, 0, 0, 2);
    }
  }
}
// The two shallow diagonal rail headings have slope 1:2, not tan(22.5°).
const tangent = [
  [0, -1],
  [1, -2],
  [1, -1],
  [2, -1],
  [1, 0],
  [2, 1],
  [1, 1],
  [1, 2],
  [0, 1],
  [-1, 2],
  [-1, 1],
  [-2, 1],
  [-1, 0],
  [-2, -1],
  [-1, -1],
  [-1, -2],
].map(([x, y]) => [x / Math.hypot(x, y), y / Math.hypot(x, y)]);
function fallbackEnds(kind, dir) {
  let endpoints;
  const mirror = dir % 4 === 2 ? -1 : 1;
  if (kind.includes("curved-rail-a")) endpoints = [0, 2, 8, -mirror, -3, -mirror];
  else if (kind.includes("curved-rail-b")) endpoints = [mirror, 2, 8 - mirror, -2 * mirror, -2, -2 * mirror];
  else if (kind.includes("legacy-curved")) endpoints = [mirror, 4, 8, -2 * mirror, -3, -2 * mirror];
  else if (kind.includes("half-diagonal")) endpoints = [mirror, 2, 8 - mirror, -mirror, -2, -mirror];
  else if (kind === "rail-ramp") endpoints = [0, 8, 8, 0, -8, 0];
  else endpoints = mirror === -1 ? [-1, 1, 10, 1, -1, 2] : [0, -1, 0, 0, 1, 8];
  const turn = Math.floor(dir / 4);
  for (const i of [0, 3]) {
    for (let j = 0; j < turn; j++) [endpoints[i], endpoints[i + 1]] = [-endpoints[i + 1], endpoints[i]];
    endpoints[i + 2] = (endpoints[i + 2] + 16 + turn * 4) % 16;
  }
  return endpoints;
}
export function railGeometry(kind, dir, ends) {
  const [x, y, a, X, Y, b] = ends || fallbackEnds(kind, dir);
  const A = tangent[a],
    B = tangent[b],
    length = Math.hypot(X - x, Y - y);
  const handle = (length / 3) * (1 - Math.max(0, 1 + A[0] * B[0] + A[1] * B[1]) * 0.06);
  const ax = x - A[0] * handle,
    ay = y - A[1] * handle,
    bx = X - B[0] * handle,
    by = Y - B[1] * handle;
  const sample = (t) => {
    const s = 1 - t,
      p = s * s,
      q = t * t,
      k = 2 * t * s;
    const dx = p * (ax - x) + k * (bx - ax) + q * (X - bx),
      dy = p * (ay - y) + k * (by - ay) + q * (Y - by);
    const n = Math.hypot(dx, dy) || 1;
    return [
      (s * p * x + 3 * t * p * ax + 3 * s * q * bx + t * q * X) * 32,
      (s * p * y + 3 * t * p * ay + 3 * s * q * by + t * q * Y) * 32,
      -dy / n,
      dx / n,
    ];
  };
  return { sample, length };
}
const tracks = new Map();
function track(g, kind, dir, ends) {
  const key = kind + "/" + dir + "/" + (ends || "");
  let paths = tracks.get(key);
  if (!paths) {
    const { sample, length } = railGeometry(kind, dir, ends);
    const rails = new Path2D(),
      ties = new Path2D(),
      bed = new Path2D(),
      spikes = new Path2D(),
      gravel = new Path2D(),
      flanges = new Path2D(),
      hits = Math.max(3, Math.round(length * 2.3));
    for (let j = 0; j < hits; j++) {
      const [x, y, dx, dy] = sample((j + 0.5) / hits);
      ties.moveTo(x - dx * 22, y - dy * 22);
      ties.lineTo(x + dx * 22, y + dy * 22);
      // Make the texture repeat in rail space so it follows a bend and
      // never changes as the camera crosses a chunk boundary.
      for (const side of [-1, 1]) {
        for (const d of [8, 16]) spikes.rect(x + side * dx * d - 1.2, y + side * dy * d - 1.2, 2.4, 2.4);
        for (let k = 0; k < 4; k++) {
          const d = side * (k === 0 ? 23 + (j % 3) : k * 6 - 3),
            t = 4 + ((j + 2 * k) % 4) * 0.7;
          gravel.rect(x + d * dx - dy * t - 1, y + d * dy + dx * t - 1, 2.4, 2);
        }
      }
    }
    for (const distance of [0, -12, 12, -26, 26]) {
      const path = distance === 0 ? bed : Math.abs(distance) === 12 ? rails : flanges;
      for (let i = 0; i <= 20; i++) {
        const [x, y, dx, dy] = sample(i / 20);
        path[i ? "lineTo" : "moveTo"](x + distance * dx, y + distance * dy);
      }
    }
    if (tracks.size >= 256) tracks.clear();
    paths = { rails, ties, bed, gravel, spikes, flanges };
    tracks.set(key, paths);
  }
  const stroke = (p, width, color) => {
    g.lineWidth = width;
    g.strokeStyle = color;
    g.stroke(p);
  };
  g.lineJoin = "round";
  if (kind.startsWith("elevated") || kind === "rail-ramp") {
    g.translate(5, 8);
    stroke(paths.bed, 59, "#17171468");
    g.translate(-5, -8);
    stroke(paths.bed, 59, "#242421");
    stroke(paths.bed, 55, "#858478");
    stroke(paths.bed, 48, "#494e4b");
    g.setLineDash([7, 11]);
    stroke(paths.flanges, 2.4, "#e0a746");
    g.setLineDash([]);
  } else {
    stroke(paths.bed, 49, "#332d256b");
    stroke(paths.bed, 42, "#4a443b9c");
    g.fillStyle = "#b3a38775";
    g.fill(paths.gravel);
  }
  stroke(paths.ties, 8, "#2d2922");
  stroke(paths.ties, 5.9, "#825f43");
  g.translate(-0.7, -1.7);
  stroke(paths.ties, 1, "#b08e68");
  g.translate(0.7, 1.7);
  g.fillStyle = "#37332b";
  g.fill(paths.spikes);
  stroke(paths.rails, 6.9, "#332c25");
  stroke(paths.rails, 4.5, "#786955");
  stroke(paths.rails, 2.45, "#cec5ac");
}

// Roll around the centre of the car. Adjacent couplers meet halfway
// between centres (3.5 tiles). A reversed engine keeps its nose.
function carriage(g, kind, m, dir) {
  const rotation = (m.angle ?? dir / 16) * 2 * Math.PI;
  // Cast down and right in world space, even as the train turns.
  g.save();
  g.translate(6, 8);
  g.rotate(rotation);
  line(g, [-26, -85, -16, -98, 16, -98, 26, -85, 26, 86, 18, 98, -18, 98, -26, 86], "#1b191769", 0, true);
  g.restore();
  g.rotate(rotation);
  const paint = m.color ? "rgb(" + m.color.join(",") + ")" : null;
  rect(g, -5, -112, 10, 224, "#262827");
  for (const side of [-1, 1]) {
    block(g, -9, side * 105 - 3, 18, 6, "#52514a");
    rect(g, -2, side * 108 - 4, 4, 8, "#88877b");
    for (const x of [-28, 20]) {
      rect(g, x, side * 68 - 23, 8, 46, "#23241f");
      for (const y of [58, 78]) block(g, x, y * side - 7, 8, 14, "#41433d", "#8e8875");
    }
  }
  plate(g, -25, -98, 50, 196, "#404340", 6);
  for (const x of [-24, 21]) for (let y = -89; y < 90; y += 10) rect(g, x, y, 3, 6, "#a19782");
  for (const y of [-96, 90]) {
    block(g, -21, y, 42, 6, "#695846");
    for (let x = -16; x <= 16; x += 8) line(g, [x - 2, y + 5, x + 2, y + 1], "#e0b567", 3);
  }
  if (kind === "locomotive") locomotive(g, paint || "#ae4837");
  else if (kind === "fluid-wagon") tanker(g, paint || "#535b5c");
  else if (kind === "artillery-wagon") artillery(g, paint || "#837954");
  else boxcar(g, paint || (kind === "infinity-cargo-wagon" ? "#947eb4" : "#956345"));
}
function locomotive(g, paint) {
  // Pilot, twin headlights and projecting metal brow at the front.
  line(g, [-26, -85, -17, -98, 0, -102, 17, -98, 26, -85, 26, -47, -26, -47], paint, 0, true);
  g.strokeStyle = "#232324";
  g.lineWidth = 2;
  g.stroke();
  line(g, [-24, -85, -16, -96, 0, -100, 16, -96, 24, -85], "#fff1cd78", 1.8);
  for (const x of [-16, 16]) {
    dot(g, x, -91, 5.5, "#534736", "#272420");
    dot(g, x, -91, 3.8, "#fff3c3");
    dot(g, x - 1, -92, 1.75, "#fff");
    block(g, x - 6, -83, 12, 49, paint);
    rect(g, x - 4, -78, 8, 37, gradient(g, x - 4, 0, x + 4, 0, "#704027", "#d49960", "#604532"));
    for (let y = -74; y <= -42; y += 15) block(g, x - 5, y, 10, 3, "#726657");
  }
  const hood = gradient(g, -12, 0, 12, 0, "#423f39", "#948575", "#685c50", "#36342f");
  plate(g, -12, -90, 24, 60, hood);
  for (let y = -86; y < -68; y += 4) rect(g, -8, y, 16, 2.5, "#292a26");
  plate(g, -10, -66, 20, 26, "#494740", 3);
  for (const y of [-59, -46]) {
    dot(g, 0, y, 6.9, "#928678", "#292a28");
    dot(g, 0, y, 4.8, "#1e2120");
    ellipse(g, -1, y - 2, 3, 1, "#4e4742");
  }
  plate(g, -27, -32, 54, 56, paint, 7);
  for (const x of [-22, 2]) {
    block(g, x, -30, 20, 13, gradient(g, 0, -29, 0, -17, "#162528", "#5b797d", "#293836"), "#beb9a8");
    line(g, [x + 4, -19, x + 10, -28], "#a4cad577", 2.8);
  }
  for (const x of [-27, 23]) block(g, x, -21, 4, 23, "#48443b");
  plate(g, -25, -16, 50, 34, paint, 5);
  rect(g, -22, -13, 44, 28, gradient(g, -22, 0, 22, 0, "#ffeed433", "#fff1c817", "#281f1a50"));
  for (const x of [-19, 19]) for (const y of [-10, 12]) bolt(g, x, y, 2);
  block(g, -12, -9, 24, 19, paint);
  for (const y of [-4, 0, 4]) rect(g, -9, y, 18, 1.8, "#402f2bb5");
  plate(g, -20, 22, 40, 66, paint);
  for (const x of [-17, 13]) {
    block(g, x, 27, 4, 55, "#877561");
    for (const y of [31, 46, 60, 75]) rect(g, x, y, 4, 2, "#342e29");
  }
  for (const y of [41, 69]) {
    dot(g, 0, y, 14, "#70675a", "#201d1b");
    dot(g, 0, y, 11.6, "#252825");
    g.save();
    g.translate(0, y);
    for (let i = 0; i < 7; i++) {
      line(g, [-2, -2, -5, -8, -2, -10, 2, -9, 1, -3], "#8c8a7e", 0, true);
      g.rotate((2 * Math.PI) / 7);
    }
    g.restore();
    bolt(g, 0, y, 3.6);
  }
  for (const x of [-17, 17]) dot(g, x, 93, 2.7, "#ff704d", "#282521");
}
function boxcar(g, paint) {
  plate(g, -23, -89, 46, 178, paint, 4);
  for (const offset of [-84, -26, 32]) {
    plate(g, -20, offset, 40, 52, "#524337", 3);
    const roof = gradient(g, -18, 0, 18, 0, "#15131044", "#c7a57754", "#42352a00", "#1916106b");
    for (let y = offset + 4; y < offset + 50; y += 7) {
      rect(g, -17, y, 34, 5, paint);
      rect(g, -17, y + 4, 34, 1.6, "#251e17cc");
    }
    rect(g, -18, offset + 2, 36, 48, roof);
    for (const x of [-17, 14]) block(g, x, offset + 2, 3, 48, "#7d7061");
    for (const x of [-10, 8]) rect(g, x, offset + 3, 2, 46, "#2a26234d");
  }
  for (const y of [-89, -32, 26, 83]) {
    block(g, -24, y, 48, 6, "#8e7a5d");
    for (const x of [-20, -13, 13, 20]) bolt(g, x, y + 3);
    block(g, -5, y - 1, 10, 8, "#b99c6d");
  }
  rect(g, 13, 45, 12, 33, "#2c2b29");
  for (let y = 46; y < 79; y += 6) block(g, 13, y, 12, 2.5, "#b7ac97");
}
function tanker(g, paint) {
  const steel = gradient(
    g,
    -23,
    0,
    23,
    0,
    "#5b5c53",
    "#adac99",
    "#ece9d5",
    "#cfcdb8",
    "#b3b09c",
    "#858576",
    "#4b4e45"
  );
  for (const y of [-65, 65]) {
    ellipse(g, 0, y, 23.5, 25, "#272a28");
    ellipse(g, 0, y, 22.5, 24, steel);
    const sheen = g.createRadialGradient(-4, y, 4, 0, y, 24);
    sheen.addColorStop(0, "#e6dcc400");
    sheen.addColorStop(1, "#392f2170");
    ellipse(g, 0, y, 22.5, 24, sheen);
  }
  rect(g, -22.5, -65, 45, 130, steel);
  for (const y of [-65, -28, 28, 65]) {
    block(g, -23, y - 3, 46, 6, paint);
    rect(g, -22, y - 2, 44, 4, "#10171356");
    rect(g, -18, y - 2, 15, 4, "#e9e8d830");
    for (const x of [-19, 19]) bolt(g, x, y);
  }
  for (const y of [-47, 47]) {
    ellipse(g, 0, y, 8, 8, "#58564e");
    dot(g, 0, y, 6.6, "#a7a592", "#302f2b");
    bolt(g, 0, y, 3);
  }
  plate(g, -20, -18, 40, 36, "#5a625b");
  for (const x of [-17, 14]) for (let y = -13; y <= 13; y += 4) rect(g, x, y, 3, 2, "#262c2a");
  dot(g, 0, 0, 13, steel, "#2f3432");
  dot(g, 0, 0, 9, "#575955");
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    line(g, [0, 0, 8 * Math.cos(a), 8 * Math.sin(a)], paint, 3);
    bolt(g, 11 * Math.cos(a), 11 * Math.sin(a), 1.35);
  }
  bolt(g, 0, 0, 3);
}
function artillery(g, paint) {
  plate(g, -21, -86, 42, 172, "#686950");
  for (let i = 0; i < 6; i++) {
    block(g, -19, 37 + i * 8, 38, 6, "#aa9064");
    rect(g, -15, 38 + i * 8, 22, 1, "#ffcc7b");
  }
  for (const x of [-17, 10]) block(g, x, -79, 7, 51, "#494d40");
  dot(g, 0, 5, 24, paint, "#292f27");
  dot(g, 0, 5, 21, "#41463d");
  const barrel = gradient(g, -8, 0, 8, 0, "#43483c", "#bfb597", "#787c64", "#393c33");
  block(g, -7, -96, 14, 90, barrel);
  for (const y of [-77, -61, -43]) block(g, -8, y, 16, 4, "#626a54");
  block(g, -10, -99, 20, 16, "#3f443b");
  for (const y of [-95, -91, -87]) rect(g, -8, y, 16, 2, "#23261e");
  plate(g, -17, -25, 34, 52, paint, 7);
  block(g, -11, -18, 22, 24, "#787b62");
  dot(g, 0, 15, 7, "#6b6a58", "#373a32");
  for (const x of [-12, 12]) for (const y of [-19, 21]) bolt(g, x, y, 2.2);
}
export function polePin(id, w) {
  return id === "small-electric-pole"
    ? 1
    : id === "medium-electric-pole"
      ? 2
      : id === "big-electric-pole"
        ? 3
        : id === "substation" || w > 1
          ? 4
          : 2;
}
function pole(g, id, w) {
  g.lineJoin = "round";
  const cls = polePin(id, w);
  const h = -anchors[cls][1] * 32;
  if (cls === 4) {
    // Oil-filled transformer between two banks of ribbed radiators.
    plate(g, -29, -26, 58, 54, "#6e736b", 6);
    plate(g, -25, -22, 50, 46, "#373d39", 4);
    for (const x of [-16, 16]) {
      block(g, x - 6, -17, 12, 35, "#83887b");
      for (let y = -14; y < 17; y += 4) {
        rect(g, x - 5, y, 10, 2, "#353b35");
        rect(g, x - 5, y + 2, 10, 1, "#bfc1ae");
      }
    }
    block(g, -8, -19, 16, 39, "#835339");
    for (let y = -15; y <= 15; y += 3)
      rect(g, -7, y, 14, 2, gradient(g, -7, 0, 7, 0, "#bd743d", "#e5a866", "#784226"));
    for (const y of [-14, 13]) {
      block(g, -9, y - 2, 18, 4, "#9b9c85");
      for (const x of [-6, 6]) bolt(g, x, y);
    }
    for (const x of [-19, 19]) block(g, x - 2, -h, 4, 11, "#989f94");
  } else if (cls === 1) {
    plate(g, -6, -6, 12, 14, "#62442d", 3);
    block(g, -3, -h, 6, h + 3, gradient(g, -3, 0, 3, 0, "#754b30", "#b88551", "#673b26"));
    line(g, [-11, -h, 0, -h + 11, 11, -h], "#30251d", 4);
    line(g, [-11, -h, 0, -h + 11, 11, -h], "#ad7848", 2.5);
    for (const y of [-10, -5]) block(g, -4, y, 8, 2, "#888272");
  } else {
    const width = cls === 3 ? 16 : 8;
    plate(g, -width - 5, -7, width * 2 + 10, 15, "#555a4e", 3);
    for (let i = 0; i < 4; i++) {
      const y = (-h * i) / 4,
        y2 = (-h * (i + 1)) / 4,
        w0 = width * (1 - 0.15 * i),
        w1 = w0 - width * 0.15;
      line(g, [-w0, y, w1, y2, -w1, y2, w0, y], "#282d2a", 4);
      line(g, [-w0, y, w1, y2, -w1, y2, w0, y], "#a5a69b", 2);
    }
    for (const s of [-1, 1]) {
      line(g, [width * s, 0, width * 0.4 * s, -h], "#3e423c", 6);
      line(g, [width * s, 0, width * 0.4 * s, -h], "#b0afa4", 3);
      line(g, [width * s, -h * 0.56, (cls === 3 ? 27 : 18) * s, -h + 2], "#494c44", 5);
      line(g, [width * s, -h * 0.56, (cls === 3 ? 27 : 18) * s, -h + 2], "#acaca2", 2);
      block(g, width * s - 5, -5, 10, 9, "#787c6e");
      bolt(g, width * s, 0, 2);
    }
    if (cls === 3) {
      block(g, -27, -h + 13, 54, 5, "#777c73");
      for (const x of [-22, 22]) insulator(g, x, -h + 14, false);
      block(g, -13, -h * 0.53, 26, 5, "#777d74");
    }
  }
  const span = cls === 1 ? 13 : cls === 3 ? 30 : 22;
  block(g, -span, -h, 2 * span, 4, cls === 1 ? "#9c754e" : "#858c85");
  // Use exactly the same contact points as the overlay wire endpoints.
  for (const color of [1, 2, 3]) {
    const [x, y] = wireAnchor(cls, color);
    insulator(g, x * 32, y * 32, color === 3);
  }
}
function insulator(g, x, y, copper) {
  block(g, x - 2.3, y - 5, 4.6, 8, "#77695a");
  for (const dy of [-4, -2, 0]) ellipse(g, x, y + dy, 3.6, 1.3, "#c9c8b7");
  dot(g, x, y, 2.2, copper ? "#ea924a" : "#7c807c", "#413831");
  dot(g, x - 0.6, y - 0.6, 0.8, "#fff3ca");
}
function radar(g, clock, working) {
  // Four footings, a triangular stand and a rotating, canted mesh dish.
  plate(g, -35, -30, 70, 65, "#454743", 8);
  for (const x of [-32, 20])
    for (const y of [-28, 18]) {
      block(g, x, y, 12, 13, "#928a72");
      bolt(g, x + 6, y + 6, 2.8);
    }
  plate(g, -26, -24, 52, 54, "#817964", 6);
  dot(g, 0, 2, 22, "#333834", "#c0b798");
  dot(g, 0, 2, 17, "#837a65", "#22211d");
  for (let y = 20; y <= 28; y += 3) rect(g, -13, y, 26, 1.8, "#312f29");
  for (const x of [-16, 16]) {
    line(g, [x, 15, 0, -12], "#242520", 11);
    line(g, [x, 15, 0, -12], "#a7a38f", 7);
    bolt(g, x, 15, 3.3);
  }
  g.translate(0, -6);
  g.rotate(working ? clock * 0.018 - 0.45 : -0.45);
  ellipse(g, 2, 5, 37, 18, "#252924");
  ellipse(g, 0, 3, 38, 17, gradient(g, -38, 0, 38, 0, "#595c53", "#acaa98", "#625f51", "#34392f"));
  ellipse(g, 0, -2, 39, 18, "#252b26");
  ellipse(g, 0, -3, 38, 17, "#d1cdb4");
  ellipse(g, 0, -3, 35, 14.5, gradient(g, 0, -17, 0, 11, "#484e4b", "#75827a", "#a1a797"));
  for (const x of [-31, -23, -15, -7, 0, 7, 15, 23, 31]) {
    const h = 14 * Math.sqrt(1 - (x / 35) ** 2);
    g.beginPath();
    g.moveTo(x, -3 - h);
    g.quadraticCurveTo(x * 0.65, -2, x, -3 + h);
    g.strokeStyle = "#cccbb6";
    g.lineWidth = 1.2;
    g.stroke();
  }
  for (const y of [-13, -8, -3, 2, 7]) {
    const w = 35 * Math.sqrt(1 - ((y + 3) / 14) ** 2);
    g.beginPath();
    g.moveTo(-w, y);
    g.quadraticCurveTo(0, y + 4, w, y);
    g.strokeStyle = "#d1d2bc";
    g.lineWidth = 1.2;
    g.stroke();
  }
  for (const x of [-31, 0, 31]) {
    const y = x ? -3 : 11;
    line(g, [x, y, 0, -29], "#414942", 4);
    line(g, [x, y - 1, 0, -30], "#ded4ac", 1.8);
  }
  block(g, -4.5, -32, 9, 8, "#9f653b");
  dot(g, 0, -31, 3.5, "#eb9c4c", "#403323");
  dot(g, -1, -32, 1.3, "#fff3d0");
}
function fish(g, angle) {
  g.rotate(angle * 2 * Math.PI);
  ellipse(g, 1.8, 1.7, 5.2, 11.8, "#12323873", -0.14);
  // A narrow tail root and forked fin keep the silhouette readable in
  // water and in the small raw-fish icon.
  line(g, [0.4, 5, -3.8, 13, 1.7, 11, 7.1, 12, 2, 5], "#455e54", 0, true);
  line(g, [1, 6, -2.3, 12, 1.5, 10, 5.8, 11], "#9eaa83", 0, true);
  for (const s of [-1, 1]) line(g, [s * 3, -4, s * 7.4, 2, s * 3, 0.9], "#96af94", 0, true);
  g.beginPath();
  g.moveTo(-0.6, -12.4);
  g.bezierCurveTo(-6.5, -9, -5.6, -2, -2.4, 2);
  g.quadraticCurveTo(-0.2, 5, 0.8, 8);
  g.lineTo(2.6, 8);
  g.bezierCurveTo(1.5, 2, 7.4, -7, -0.6, -12.4);
  g.fillStyle = gradient(g, -5, 0, 5, 0, "#506f6a", "#afcbbb", "#7ab0a4", "#417973", "#b7c9ac");
  g.fill();
  g.strokeStyle = "#264b4b";
  g.lineWidth = 0.9;
  g.stroke();
  g.beginPath();
  g.moveTo(-0.7, -8);
  g.quadraticCurveTo(-2, -1, 1.5, 5);
  g.lineWidth = 1.7;
  g.strokeStyle = "#34655c";
  g.stroke();
  for (const x of [-2.55, 1.75]) {
    dot(g, x, -8.15, 1.15, "#162424");
    dot(g, x - 0.2, -8.55, 0.45, "#f2f8d7");
  }
  line(g, [-4, -5, -1, -3.7, 3.5, -5], "#254e4bc4", 0.85);
  ellipse(g, -3.2, -3, 1, 2, "#e5ecc872");
}
function arm(g, id, dir, shade, m, clock, working) {
  const paint =
    id === "fast-inserter"
      ? "#4b9fce"
      : id === "bulk-inserter"
        ? "#81ad46"
        : id === "stack-inserter"
          ? "#dddcc1"
          : id === "burner-inserter"
            ? "#69675f"
            : shade;
  plate(g, -11, -10, 22, 21, "#5c584d", 4);
  for (const x of [-8, 8]) {
    block(g, x - 2.3, -7, 4.6, 15, paint);
    bolt(g, x, 5, 1.5);
  }
  dot(g, 0, 0, 8.5, "#646054", "#25241f");
  dot(g, 0, 0, 6.6, paint, "#2c2c26");
  const [dx, dy] = m.arm || [];
  const a = m.arm ? Math.atan2(dx, -dy) : (dir * Math.PI) / 8 + (working ? Math.sin(clock / 15) * 1.5 : 0);
  const reach = m.arm ? Math.min(330, Math.max(8, Math.hypot(dx, dy) * 0.5)) : 25;
  g.rotate(a);
  const joint = -reach * 0.51,
    elbow = Math.min(4.5, reach * 0.12);
  // The elbow can bend, but the tool always follows the hand coordinate.
  g.lineJoin = "round";
  line(g, [0, 0, elbow, joint, 0, -reach], "#27261f", 8);
  line(g, [0, 0, elbow, joint, 0, -reach], "#b5b8a9", 5.4);
  line(g, [0, 0, elbow, joint], paint, 6);
  line(g, [-1, 0, elbow - 1, joint], "#fff0be8c", 1.2);
  line(g, [elbow - 2, joint, -1, -reach], "#6f7065", 1.6);
  line(g, [-5, 0, elbow - 4, joint], "#36352e", 2.4);
  line(g, [-5, 0, elbow - 4, joint], "#c4b599", 1.1);
  dot(g, elbow, joint, 4.2, paint, "#262722");
  bolt(g, elbow, joint, 2.45);
  bolt(g, 0, 0, 3.5);
  g.translate(0, -reach);
  block(g, -6.5, 0, 13, 4.5, "#7a7061");
  for (const s of [-1, 1]) {
    const claw = [s * 4, 1, s * 7, -1, s * 7, -5, s * 4, -7];
    line(g, claw, "#262822", 4.5);
    line(g, claw, paint, 2.5);
  }
  bolt(g, 0, 2, 1.8);
}
function bot(g, kind, m) {
  ellipse(g, 4, 9, 9, 5, "#0a0a085c");
  g.rotate((m.angle || 0) * 2 * Math.PI);
  const construction = kind === "construction-robot",
    paint = construction ? "#d89c46" : "#9bb1b4";
  for (const x of [-8, 8]) {
    block(g, x - 3, -5, 6, 12, "#696963");
    dot(g, x, -2, 4.6, "#606660", "#2a2e2a");
    dot(g, x, -2, 3.4, "#20292b");
    dot(g, x, -2, 2, paint);
    rect(g, x - 1.3, 5, 2.6, 2, "#e5a457");
  }
  plate(g, -6, -9, 12, 17, paint, 3);
  rect(g, -4, -6, 8, 4, "#2f4247");
  rect(g, -3, -6, 4, 1.5, "#b9ddde");
  if (construction) {
    for (const s of [-1, 1]) {
      line(g, [s * 3, 3, s * 4, 9, s, 11], "#242822", 4);
      line(g, [s * 3, 3, s * 4, 9, s, 11], paint, 2.3);
    }
  } else {
    block(g, -4, 0, 8, 8, "#896d4b");
    rect(g, -1, 0, 2, 7, "#cdbc94");
  }
}
