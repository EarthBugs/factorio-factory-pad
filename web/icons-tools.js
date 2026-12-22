const outline = "#201d18";
const ivory = "#f5e9c8";
const brass = "#a48150";
const steel = ["#cbd0c2", "#77817e", "#3c4443"];
const signalCase = ["#7f8982", "#4c5753", "#303734"];

function gradient(g, x, y, u, v, colors) {
  const fill = g.createLinearGradient(x, y, u, v);
  colors.forEach((color, i) => fill.addColorStop(i / (colors.length - 1), color));
  return fill;
}

function silhouette(g, path, fill, edge = outline, width = 2) {
  const shape = typeof path === "string" ? new Path2D(path) : path;
  g.fillStyle = fill;
  g.fill(shape);
  if (edge) {
    g.strokeStyle = edge;
    g.lineWidth = width;
    g.stroke(shape);
  }
}

function plate(g, x, y, w, h, fill, radius = 3, edge = outline) {
  const shape = new Path2D();
  shape.roundRect(x, y, w, h, radius);
  silhouette(g, shape, fill, edge);
}

function line(g, path, color, width = 3) {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.stroke(new Path2D(path));
}

function disk(g, x, y, radius, fill, edge = outline) {
  const shape = new Path2D();
  shape.arc(x, y, radius, 0, Math.PI * 2);
  silhouette(g, shape, fill, edge);
}

const ground = new Map([
  ["stone-brick", ["#bcb297", "#847967", "#54493d"]],
  ["stone-path", ["#bcb297", "#847967", "#54493d"]],
  ["concrete", ["#c7c9bc", "#9d9e91", "#64685f"]],
  ["refined-concrete", ["#cfdbd5", "#9fabac", "#586361"]],
  ["hazard-concrete", ["#e9bb51", "#b58c35", "#625e4e"]],
  ["hazard-concrete-left", ["#e9bb51", "#b58c35", "#625e4e"]],
  ["hazard-concrete-right", ["#e9bb51", "#b58c35", "#625e4e"]],
  ["refined-hazard-concrete", ["#ffdc70", "#bda057", "#546560"]],
  ["refined-hazard-concrete-left", ["#ffdc70", "#bda057", "#546560"]],
  ["refined-hazard-concrete-right", ["#ffdc70", "#bda057", "#546560"]],
  ["landfill", ["#c59c65", "#9d7748", "#624b35"]],
  ["foundation", ["#bec3b0", "#737d70", "#454d45"]],
  ["artificial-yumako-soil", ["#a3a566", "#818147", "#565840"]],
  ["overgrowth-yumako-soil", ["#adc58c", "#6c9b57", "#405540"]],
  ["artificial-jellynut-soil", ["#ae858c", "#8e5f74", "#563c54"]],
  ["overgrowth-jellynut-soil", ["#c599bf", "#9e608e", "#68435f"]],
]);

function terrain(g, id, colors) {
  const refined = id.startsWith("refined");
  const hazard = id.includes("hazard");
  const dirt = id === "landfill" || id.endsWith("-soil");
  const brick = id.startsWith("stone");
  const top = new Path2D("M-31 0 -4 -21 31 -5 4 17Z");
  if (id === "landfill") {
    silhouette(g, "M-30 12 -9 3 31 13 29 22 9 29 -27 23Z", "#466d70");
    line(g, "M-24 19 -15 21 M20 22 26 19", "#7ca6a2", 2.2);
  }
  silhouette(g, "M-31 0 4 17 31 -5 30 8 4 28 -30 11Z", colors[2]);
  silhouette(g, "M-31 0 4 17 4 28 -30 11Z", gradient(g, -31, 0, 4, 28, colors.slice(1)));
  silhouette(g, top, gradient(g, -11, -19, 13, 15, colors));
  g.save();
  g.clip(top);
  if (hazard) {
    if (id.endsWith("-right")) {
      line(g, "M-31 1 2 -16 M-18 9 16 -9 M-5 16 30 -2 M11 21 44 4", "#2b302d", 6.7);
    } else {
      line(g, "M-25 -7 -11 13 M-14 -17 4 17 M0 -22 20 10 M18 -14 31 6", "#2b302d", 6.7);
    }
    line(g, "M-29 0 -4 -19 29 -5", refined ? "#ffffaf" : "#e6bb65", 1.8);
  } else if (brick) {
    line(g, "M-23 -6 12 11 M-13 -14 22 3 M-13 -2 -5 -8 M-5 5 2 0 M5 0 14 -6 M6 9 15 2", "#554f43", 2.5);
    line(g, "M-27 -1 -5 -17 28 -5", "#e4d4b9", 1.5);
  } else if (dirt) {
    for (const [x, y, radius] of [
      [-22, 0, 2.5],
      [-15, -6, 3],
      [-7, 2, 2],
      [1, 9, 2.5],
      [7, -7, 3],
      [19, -4, 2.8],
      [11, 2, 2.2],
      [-3, -12, 2.8],
    ])
      disk(g, x, y, radius, colors[0], colors[2]);
  } else {
    line(g, "M-17 -10 17 6 M-12 9 14 -12", colors[2], refined ? 2.3 : 1.8);
    const highlight = refined ? "#ebf1e8" : colors[0];
    line(g, "M-28 -1 -5 -18 28 -5 M-13 8 4 16 25 -1", highlight, 2);
    if (id === "foundation") {
      for (const [x, y] of [
        [-20, -2],
        [-3, -13],
        [4, 11],
        [22, -4],
      ])
        disk(g, x, y, 2.9, "#e8b85b");
    }
  }
  g.restore();
  if (id.startsWith("overgrowth")) {
    const leaf = id.includes("jellynut") ? "#f2bad3" : "#c5df8a";
    line(g, "M-3 5 -3 -13 M14 -4 14 -14", "#445f3d", 2.6);
    silhouette(g, "M-3 -4 Q-14 -6 -13 -15 Q-4 -15 -3 -7 Q-2 -17 7 -21 Q10 -10 -3 -4Z", leaf);
    silhouette(g, "M14 -7 Q9 -12 10 -19 Q18 -18 14 -7 Q19 -18 25 -15 Q25 -8 14 -7Z", leaf);
  }
}

const books = new Map([
  ["blueprint", ["#93d2ec", "#4b91bf", "#305c83"]],
  ["blueprint-book", ["#9eceed", "#4e7ca8", "#304c73"]],
  ["deconstruction-planner", ["#f2ae98", "#c16c59", "#823c37"]],
  ["upgrade-planner", ["#c1dd98", "#7fa961", "#466e4a"]],
  ["copy-paste-tool", ["#bae1ec", "#689daf", "#416b79"]],
  ["cut-paste-tool", ["#f2bf93", "#c98759", "#8a573e"]],
  ["selection-tool", ["#ecd395", "#ba9958", "#725a30"]],
]);

function plans(g, id, colors) {
  const book = id === "blueprint-book";
  const paper = id === "blueprint" || book;
  if (book) {
    plate(g, -25, -27, 54, 55, colors[2], 5);
    plate(g, -20, -25, 46, 51, ivory, 4);
    plate(g, -26, -28, 48, 52, gradient(g, -20, -22, 22, 27, colors), 5);
    plate(g, -27, -25, 8, 47, colors[2], 2);
    for (const y of [-17, 0, 16]) plate(g, -29, y - 2, 12, 5, brass, 2);
    silhouette(g, "M22 -19 29 -19 29 -7 22 -7Z", "#edb960");
  } else {
    plate(g, -24, -23, 47, 50, colors[2], 5);
    silhouette(g, "M-26 -27 11 -27 24 -15 24 22 -26 22Z", gradient(g, -26, -27, 22, 22, colors));
    silhouette(g, "M11 -27 24 -15 11 -15Z", colors[0]);
  }
  const face = "#ffffffb5";
  if (paper) {
    for (const x of [-13, -4, 5, 14]) line(g, `M${x} -17 v35`, "#a0d5ee5e", 1.15);
    for (const y of [-13, -4, 5, 14]) line(g, `M-14 ${y} h29`, "#a0d5ee5e", 1.15);
    line(g, "M-12 -12 H0 V-1 H-12Z M0 -6 H10 V3 M4 3 H16 V15 H4Z", face, 2.6);
  } else if (id === "deconstruction-planner") {
    line(g, "M-10 -10 10 10 M10 -10 -10 10", "#723b34", 9);
    line(g, "M-10 -10 10 10 M10 -10 -10 10", ivory, 5.5);
  } else if (id === "upgrade-planner") {
    silhouette(g, "M-14 1 0 -14 14 1 7 1 7 14 -7 14 -7 1Z", "#f3f6ce", "#4d6a3c");
  } else if (id === "selection-tool") {
    line(g, "M-13 -3 V-12 H-4 M4 -12 H13 V-3 M13 4 V13 H4 M-4 13 H-13 V4", ivory, 4);
  } else {
    plate(g, -13, -12, 17, 21, colors[1], 2);
    plate(g, -3, -5, 17, 21, ivory, 2);
    if (id === "cut-paste-tool") line(g, "M-14 13 13 -13", "#9a523c", 4);
  }
}

const remotes = new Map([
  ["spidertron-remote", ["#c9da9f", "#86a653", "#4d6439"]],
  ["artillery-targeting-remote", ["#eed39a", "#bd9150", "#785734"]],
  ["discharge-defense-remote", ["#cee9f6", "#6c9bb7", "#405c74"]],
]);

function remote(g, id, colors) {
  g.rotate(-0.19);
  plate(g, -10, -32, 7, 16, steel[1], 3);
  plate(g, -18, -23, 36, 51, gradient(g, -12, -23, 12, 28, steel), 6);
  plate(g, -15, -23, 30, 44, gradient(g, -13, -23, 13, 25, colors), 5);
  plate(g, -11, -17, 22, 23, "#2d3c3c");
  const symbol = colors[0];
  if (id === "spidertron-remote") {
    silhouette(g, "M-5 -11 5 -11 7 -6 4 0 -4 0 -7 -6Z", symbol);
    line(g, "M-6 -9 -10 -12 M-7 -4 -10 -2 M6 -9 10 -12 M7 -4 10 -2", symbol, 2.2);
  } else if (id === "artillery-targeting-remote") {
    disk(g, 0, -5, 6.5, "#334140", symbol);
    line(g, "M0 -14 v4 M0 0 v4 M-9 -5 h4 M5 -5 h4", symbol, 1.8);
  } else {
    silhouette(g, "M1 -15 -6 -4 -1 -4 -3 4 7 -8 2 -8Z", symbol, null);
  }
  for (const x of [-6, 6]) disk(g, x, 15, 4.2, x < 0 ? ivory : "#dab865");
}

const valves = new Map([
  ["one-way-valve", ["#d7e3bd", "#859d67", "#465942"]],
  ["overflow-valve", ["#acceea", "#6289a8", "#415d73"]],
  ["top-up-valve", ["#eed6a1", "#b4864d", "#6a5136"]],
]);

function valve(g, id, colors) {
  g.rotate(-0.31);
  plate(g, -29, -8, 58, 16, gradient(g, -29, -8, -29, 8, steel), 5);
  for (const x of [-29, 21]) plate(g, x, -12, 8, 24, steel[1], 3);
  plate(g, -19, -16, 38, 34, gradient(g, -18, -14, 15, 17, colors), 5);
  plate(g, -8, -23, 16, 9, gradient(g, -7, -22, 7, -15, steel), 2);
  plate(g, -12, -27, 24, 6, colors[0], 2);
  plate(g, -14, -7, 28, 18, "#333e3b", 2);
  const symbol = colors[0];
  if (id === "one-way-valve") {
    line(g, "M-8 2 H8 M3 -3 8 2 3 7", symbol, 2.7);
  } else if (id === "overflow-valve") {
    line(g, "M-9 6 H9 M0 3 V-4 M-4 0 0 -4 4 0", symbol, 2.6);
  } else {
    line(g, "M-9 -2 H9 M0 0 V8 M-4 4 0 8 4 4", symbol, 2.6);
  }
}

const colors = new Map([
  ["signal-red", "#e87363"],
  ["signal-green", "#95ca70"],
  ["signal-blue", "#79acd9"],
  ["signal-yellow", "#f6cd6e"],
  ["signal-pink", "#df9abf"],
  ["signal-cyan", "#82d9d6"],
  ["signal-white", "#edeedb"],
  ["signal-grey", "#a5aaa4"],
  ["signal-black", "#272a2a"],
]);

const letters = new Map([
  ["signal-comma", ","],
  ["signal-letter-dot", "."],
  ["signal-exclamation-mark", "!"],
  ["signal-question-mark", "?"],
  ["signal-colon", ":"],
  ["signal-slash", "/"],
  ["signal-apostrophe", "'"],
  ["signal-quotation-mark", '"'],
  ["signal-ampersand", "&"],
  ["signal-circumflex-accent", "^"],
  ["signal-number-sign", "#"],
  ["signal-percent", "%"],
  ["signal-plus", "+"],
  ["signal-minus", "−"],
  ["signal-multiplication", "×"],
  ["signal-division", "÷"],
  ["signal-equal", "="],
  ["signal-not-equal", "≠"],
  ["signal-less-than", "<"],
  ["signal-greater-than", ">"],
  ["signal-less-than-or-equal-to", "≤"],
  ["signal-greater-than-or-equal-to", "≥"],
  ["signal-left-parenthesis", "("],
  ["signal-right-parenthesis", ")"],
  ["signal-left-square-bracket", "["],
  ["signal-right-square-bracket", "]"],
  ["signal-info", "i"],
  ["signal-unknown", "?"],
  ["signal-any-quality", "★?"],
  ["signal-everything", "∀"],
  ["signal-anything", "∃"],
  ["signal-each", "∑"],
]);

const glyphColors = new Map([
  ["signal-info", "#a2cef1"],
  ["signal-any-quality", "#e7afd8"],
  ["signal-everything", "#c1df93"],
  ["signal-anything", "#f0c782"],
  ["signal-each", "#a4dce6"],
  ["signal-unknown", "#dcc0a4"],
]);

const directions = new Map([
  ["up-arrow", 0],
  ["up-right-arrow", 45],
  ["right-arrow", 90],
  ["down-right-arrow", 135],
  ["down-arrow", 180],
  ["down-left-arrow", 225],
  ["left-arrow", 270],
  ["up-left-arrow", 315],
]);

const marks = new Map([
  ["shape-vertical", ["M0 -18 V18"]],
  ["shape-horizontal", ["M-18 0 H18"]],
  ["shape-diagonal", ["M-15 15 15 -15"]],
  ["shape-diagonal-2", ["M-15 -15 15 15"]],
  ["shape-curve", ["M-18 0 Q0 0 0 -18"]],
  ["shape-curve-2", ["M0 -18 Q0 0 18 0"]],
  ["shape-curve-3", ["M18 0 Q0 0 0 18"]],
  ["shape-curve-4", ["M0 18 Q0 0 -18 0"]],
  ["shape-cross", ["M-18 0 H18 M0 -18 V18"]],
  ["shape-diagonal-cross", ["M-15 -15 15 15 M-15 15 15 -15"]],
  ["shape-corner", ["M-18 0 H0 V-18"]],
  ["shape-corner-2", ["M0 -18 V0 H18"]],
  ["shape-corner-3", ["M18 0 H0 V18"]],
  ["shape-corner-4", ["M0 18 V0 H-18"]],
  ["shape-t", ["M-18 -12 H18 M0 -12 V18"]],
  ["shape-t-2", ["M12 -18 V18 M12 0 H-18"]],
  ["shape-t-3", ["M18 12 H-18 M0 12 V-18"]],
  ["shape-t-4", ["M-12 18 V-18 M-12 0 H18"]],
  ["shape-circle", ["M-16 0 A16 16 0 1 0 16 0 A16 16 0 1 0 -16 0"]],
  ["signal-rightwards-leftwards-arrow", ["M-16 -7 H16 L9 -14 M16 7 H-16 L-9 14", "#a0d6ee"]],
  ["signal-upwards-downwards-arrow", ["M-7 16 V-16 L-14 -9 M7 -16 V16 L14 9", "#a0d6ee"]],
  ["signal-shuffle", ["M-17 -11 H-11 L11 11 H17 L12 6 M-17 11 H-11 L11 -11 H17 L12 -16", "#a0d6ee"]],
  ["signal-left-right-arrow", ["M-17 0 H17 M-9 -8 -17 0 -9 8 M9 -8 17 0 9 8", "#a0d6ee"]],
  ["signal-up-down-arrow", ["M0 -17 V17 M-8 -9 0 -17 8 -9 M-8 9 0 17 8 9", "#a0d6ee"]],
  ["signal-clockwise-circle-arrow", ["M14 -6 A15 15 0 1 0 13 8 M16 -16 15 -5 4 -7", "#a0d6ee"]],
  ["signal-anticlockwise-circle-arrow", ["M-14 -6 A15 15 0 1 1 -13 8 M-16 -16 -15 -5 -4 -7", "#a0d6ee"]],
  ["signal-input", ["M-18 0 H8 M0 -8 8 0 0 8 M12 -15 V15", "#a5d68a"]],
  ["signal-output", ["M-8 0 H18 M10 -8 18 0 10 8 M-12 -15 V15", "#e8bf83"]],
  ["signal-check", ["M-15 1 -5 12 16 -11", "#b3df88"]],
  ["signal-deny", ["M-17 0 A17 17 0 1 0 17 0 A17 17 0 1 0 -17 0 M-11 11 11 -11", "#e98270"]],
  ["signal-no-entry", ["M-17 0 A17 17 0 1 0 17 0 A17 17 0 1 0 -17 0 M-15 0 H15", "#ef9a85"]],
  ["signal-alert", ["M0 -18 20 16 H-20Z M0 -6 V4 M0 10 V11", "#ffda78", 3.8]],
  [
    "signal-snowflake",
    ["M0 -18 V18 M-16 -9 16 9 M-16 9 16 -9 M-5 -14 0 -9 5 -14 M-5 14 0 9 5 14", "#b2e6ff", 3],
  ],
  [
    "signal-trash-bin",
    ["M-13 -9 -10 17 H10 L13 -9 M-16 -10 H16 M-6 -10 V-16 H6 V-10 M-4 -4 V11 M4 -4 V11", "#e3c2a4", 3],
  ],
  [
    "signal-recycle",
    [
      "M-11 -6 -4 -17 H3 L11 -5 M3 -7 11 -4 14 -12 M15 3 19 11 15 16 H1 M6 10 1 16 7 21 M-6 16 H-15 L-18 10 -12 0 M-11 7 -12 0 -20 3",
      "#99ca86",
      3.5,
    ],
  ],
  ["signal-stack-size", ["M-17 6 0 15 17 6 M-17 0 0 9 17 0 M-17 -6 0 -15 17 -6 0 3Z", "#e7c993", 3.5]],
  ["signal-lock", ["M-11 -3 V-8 A11 11 0 0 1 11 -8 V-3 M-14 -3 H14 V16 H-14Z M0 4 V10", "#e4c17a", 4]],
  ["signal-unlock", ["M-11 -3 V-8 A11 11 0 0 1 11 -10 M-14 -3 H14 V16 H-14Z M0 4 V10", "#c4dfa6", 4]],
  ["signal-mining", ["M-12 17 11 -13 M-12 -14 Q7 -22 18 -4", "#ddc397", 5]],
  ["signal-clock", ["M-16 0 A16 16 0 1 0 16 0 A16 16 0 1 0 -16 0 M0 -9 V0 L8 5", "#d2dfb6", 3.6]],
  [
    "signal-hourglass",
    [
      "M-13 -17 H13 M-13 17 H13 M-10 -15 Q-10 -7 0 0 Q10 -7 10 -15 M-10 15 Q-10 8 0 0 Q10 8 10 15",
      "#e2c28e",
      3.6,
    ],
  ],
  [
    "signal-speed",
    ["M-18 11 A18 18 0 0 1 18 11 M0 10 9 -3 M-12 5 -15 1 M0 -3 V-8 M12 5 15 1", "#eadc98", 3.6],
  ],
  ["signal-white-flag", ["M-13 18 V-15 Q-2 -19 6 -13 Q12 -10 17 -13 V0 Q12 5 6 1 Q-2 -4 -13 0", "#f0e8d3"]],
  [
    "signal-thermometer-blue",
    ["M-4 5 V-14 A4 4 0 0 1 4 -14 V5 A7 7 0 1 1 -4 5 M0 12 V0 M9 -11 H13 M9 -4 H13", "#9cddff", 3],
  ],
  [
    "signal-thermometer-red",
    ["M-4 5 V-14 A4 4 0 0 1 4 -14 V5 A7 7 0 1 1 -4 5 M0 12 V-8 M9 -11 H13 M9 -4 H13", "#f69577", 3],
  ],
  [
    "signal-battery-full",
    ["M-18 -10 H13 V-5 H18 V5 H13 V10 H-18Z M-11 -5 V5 M-5 -5 V5 M1 -5 V5 M7 -5 V5", "#b9df91", 3.5],
  ],
  [
    "signal-battery-mid-level",
    ["M-18 -10 H13 V-5 H18 V5 H13 V10 H-18Z M-11 -5 V5 M-5 -5 V5", "#f2d484", 3.5],
  ],
  ["signal-battery-low", ["M-18 -10 H13 V-5 H18 V5 H13 V10 H-18Z M-11 -5 V5", "#ee9e81", 3.5]],
  ["signal-item-parameter", ["M-15 -12 H15 V13 H-15Z M-4 -12 V-3 H4 V-12 M-8 7 H-2", "#dbca9b", 3.5]],
  ["signal-fuel-parameter", ["M-12 -15 H6 V15 H-12Z M6 -5 H11 L15 0 V10 M-7 -9 H1", "#e9aa7e", 3.5]],
  [
    "signal-fluid-parameter",
    ["M0 -17 Q-13 -2 -13 6 A13 13 0 1 0 13 6 Q13 -2 0 -17Z M-6 7 Q-5 12 0 13", "#a0d4e9", 3.5],
  ],
  ["signal-signal-parameter", ["M-18 2 H-11 L-6 -9 0 11 6 -10 11 2 H18", "#c7b7ea", 3.5]],
  ["signal-weapon", ["M-14 13 12 -13 M3 -15 15 -15 15 -3 M-16 2 -4 14", "#e0ae92", 4.5]],
]);

const emblems = new Map([
  ["signal-dot", ["M-8 0 A8 8 0 1 0 8 0 A8 8 0 1 0 -8 0Z", ivory]],
  ["signal-heart", ["M0 17 -14 4 C-25 -7 -11 -20 0 -10 C11 -20 25 -7 14 4Z", "#ed8c92"]],
  ["signal-star", ["M0 -19 5 -6 19 -5 8 4 12 18 0 10 -12 18 -8 4 -19 -5 -5 -6Z", "#f4d779"]],
  [
    "signal-fuel",
    ["M-12 -16 H5 L11 -10 V16 H-12Z M-7 -11 V-5 H3 V-11Z M11 -8 17 -3 18 12 14 12 13 1 11 -1Z", "#d6ab75"],
  ],
  ["signal-lightning", ["M4 -20 -16 4 -3 4 -6 20 16 -6 2 -6Z", "#ffe182"]],
  [
    "signal-fire",
    [
      "M1 -21 Q9 -11 6 -5 L13 -10 Q25 7 11 15 Q0 23 -12 14 Q-22 6 -13 -8 Q-13 0 -7 2 Q-9 -5 1 -21Z M-2 14 Q9 15 6 5 Q-1 1 -2 14Z",
      "#f29459",
    ],
  ],
  [
    "signal-explosion",
    [
      "M0 -20 4 -9 16 -16 13 -4 21 0 11 6 16 18 4 12 0 22 -5 11 -18 16 -13 4 -21 -1 -10 -6 -14 -17 -4 -11Z",
      "#ffc76c",
    ],
  ],
  [
    "signal-damage",
    [
      "M-4 -19 11 -15 8 -8 20 -6 16 7 8 5 12 17 1 20 -6 9 -17 10 -20 0 -10 -3Z M-9 -3 -3 0 -5 7 4 3 9 7 6 -3 1 -1 0 -11Z",
      "#ec9f89",
    ],
  ],
  [
    "signal-liquid",
    ["M0 -20 Q-15 -3 -15 6 A15 15 0 1 0 15 6 Q15 -3 0 -20Z M-7 5 Q-6 13 2 13 Q-3 9 -4 3Z", "#89cbe8"],
  ],
  [
    "signal-science-pack",
    [
      "M-6 -17 H6 V-11 H3 V-5 L13 14 Q13 17 9 17 H-9 Q-13 17 -13 14 L-3 -5 V-11 H-6Z M-9 12 H9 L5 4 H-5Z",
      "#cbace9",
    ],
  ],
  [
    "signal-map-marker",
    [
      "M0 -19 Q16 -19 16 -5 Q16 3 0 20 Q-16 3 -16 -5 Q-16 -19 0 -19Z M0 -11 A5 5 0 1 0 0 -1 A5 5 0 1 0 0 -11Z",
      "#ed9e8b",
    ],
  ],
  [
    "signal-alarm",
    [
      "M-15 9 Q-11 5 -11 -4 Q-11 -13 -3 -14 V-17 H3 V-14 Q11 -13 11 -4 Q11 5 15 9Z M-6 12 H6 Q5 20 0 20 Q-5 20 -6 12Z",
      "#eac886",
    ],
  ],
  [
    "signal-sun",
    [
      "M-10 0 A10 10 0 1 0 10 0 A10 10 0 1 0 -10 0Z M-2 -20 H2 V-14 H-2Z M-2 14 H2 V20 H-2Z M-20 -2 H-14 V2 H-20Z M14 -2 H20 V2 H14Z M-16 -13 -13 -16 -8 -11 -11 -8Z M16 -13 13 -16 8 -11 11 -8Z M-16 13 -13 16 -8 11 -11 8Z M16 13 13 16 8 11 11 8Z",
      "#f3d378",
    ],
  ],
  ["signal-moon", ["M5 -18 Q-8 -8 -3 2 Q1 12 15 10 Q5 23 -9 14 Q-24 6 -16 -8 Q-9 -20 5 -18Z", "#d4e7ed"]],
  [
    "signal-skull",
    [
      "M-16 0 A16 16 0 1 1 16 0 Q16 7 10 10 V17 H-10 V10 Q-16 7 -16 0Z M-12 -1 A4.5 4.5 0 1 0 -3 -1 A4.5 4.5 0 1 0 -12 -1Z M3 -1 A4.5 4.5 0 1 0 12 -1 A4.5 4.5 0 1 0 3 -1Z M0 4 -3 9 H3Z",
      "#e4d9bd",
    ],
  ],
  [
    "signal-ghost",
    [
      "M-15 15 V-3 A15 15 0 0 1 15 -3 V15 L10 10 4 16 0 11 -5 16 -9 10Z M-8 -4 A3 3 0 1 0 -2 -4 A3 3 0 1 0 -8 -4Z M2 -4 A3 3 0 1 0 8 -4 A3 3 0 1 0 2 -4Z",
      "#bfd6eb",
    ],
  ],
]);

function signalBadge(g) {
  plate(g, -28, -27, 56, 57, gradient(g, -23, -23, 23, 28, signalCase), 7);
  plate(g, -25, -24, 50, 49, gradient(g, -16, -23, 20, 20, ["#424e48", "#252f2d", "#1c2524"]), 5);
  line(g, "M-21 -18 V-20 H20", "#97a0966e", 1.5);
  line(g, "M-20 24 H20", "#151917", 2);
}

function signalIcon(g, id) {
  const color = colors.get(id);
  const text = letters.get(id) ?? /^signal-([0-9A-Z])$/.exec(id)?.[1];
  const direction = directions.get(id);
  const mark = marks.get(id);
  const emblem = emblems.get(id);
  if (!color && !text && direction === undefined && !mark && !emblem && id !== "signal-radioactivity")
    return false;
  signalBadge(g);
  if (color) {
    plate(g, -19, -17, 38, 36, gradient(g, -12, -18, 14, 18, [color, color, "#272d2c"]), 6);
    line(g, "M-14 -9 V-12 H14", "#ffffff73", 2.2);
  } else if (text) {
    g.font = `bold ${text.length > 1 ? 30 : 44}px Arial, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = glyphColors.get(id) || ivory;
    g.fillText(text, 0, 2, 46);
  } else if (direction !== undefined) {
    g.rotate((direction * Math.PI) / 180);
    silhouette(
      g,
      "M0 -19 17 -2 8 -2 8 17 -8 17 -8 -2 -17 -2Z",
      gradient(g, -7, -16, 8, 17, ["#f3f5cf", "#b8d5c1", "#7eb5ae"])
    );
    line(g, "M-8 -6 0 -14 8 -6", "#f8f8dc", 1.6);
  } else if (mark) {
    const [path, glow = "#a9e1dc", width = 5] = mark;
    line(g, path, glow, width);
  } else if (emblem) {
    const [path, fill] = emblem;
    const badge = new Path2D(path);
    g.fillStyle = fill;
    g.fill(badge, "evenodd");
  } else {
    for (let sector = 0; sector < 3; sector++) {
      silhouette(g, "M-3 -5 -9 -16 Q0 -21 9 -16 L3 -5 Q0 -7 -3 -5Z", "#ebd684");
      g.rotate((2 * Math.PI) / 3);
    }
    disk(g, 0, 0, 4, "#ebd684");
  }
  return true;
}

export function toolsIcon(g, id, _kind) {
  const tile = ground.get(id);
  const book = books.get(id);
  const handset = remotes.get(id);
  const controlValve = valves.get(id);
  g.save();
  g.lineJoin = "round";
  g.lineCap = "round";
  let matched = true;
  if (tile) terrain(g, id, tile);
  else if (book) plans(g, id, book);
  else if (handset) remote(g, id, handset);
  else if (controlValve) valve(g, id, controlValve);
  else matched = signalIcon(g, id);
  g.restore();
  return matched;
}
