// A tile is 32 world units in the map. Building drawings use a 64-unit
// footprint, scaled to the prototype dimensions by drawBuilding.
const edge = "#2a2822";
const shadow = "#262821";
const iron = "#8c9189";
const darkIron = "#535952";
const steel = "#b3b6ab";
const stone = "#8e8877";
const copper = "#ab7750";
const brass = "#b49862";
const pale = "#ded7bc";
const orange = "#f1a34b";
const glow = "#ffc064";

function rect(g, x, y, w, h, color) {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}

function path(g, points, close = false) {
  g.beginPath();
  g.moveTo(...points[0]);
  for (const point of points.slice(1)) g.lineTo(...point);
  if (close) g.closePath();
}

function polygon(g, points, color, stroke = edge) {
  path(g, points, true);
  g.fillStyle = color;
  g.fill();
  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = 1.3;
    g.stroke();
  }
}

function line(g, points, color, width = 1.5) {
  path(g, points);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.stroke();
}

function pipe(g, points, width = 6, color = iron) {
  line(g, points, edge, width + 2);
  line(g, points, color, width);
  line(g, points, "#fff4d133", width * 0.28);
}

function ring(g, x, y, rx, ry, color, stroke = edge) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  g.fillStyle = color;
  g.fill();
  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = 1.4;
    g.stroke();
  }
}

function panel(g, x, y, w, h, color, highlight = "#fff9df4f") {
  rect(g, x - 1, y - 1, w + 2, h + 2, edge);
  rect(g, x, y, w, h, color);
  rect(g, x, y + h - 3, w, 3, "#1f211c65");
  rect(g, x + 1, y, w - 2, 1.8, highlight);
  rect(g, x, y + 2, 1.4, h - 4, highlight);
}

function deck(g, w, h, color = darkIron) {
  const x = w / 2,
    y = h / 2;
  polygon(
    g,
    [
      [-x, -y + 5],
      [-x + 6, -y],
      [x - 6, -y],
      [x, -y + 5],
      [x, y - 5],
      [x - 5, y],
      [-x + 5, y],
      [-x, y - 5],
    ],
    color
  );
  line(
    g,
    [
      [-x + 2, y - 5],
      [-x + 2, -y + 5],
      [-x + 6, -y + 2],
      [x - 6, -y + 2],
    ],
    "#e7debc5b"
  );
  line(
    g,
    [
      [-x + 4, y - 2],
      [x - 4, y - 2],
      [x - 2, y - 5],
      [x - 2, -y + 7],
    ],
    "#1c1d1990",
    2
  );
}

function slots(g, x, y, w, count, gap = 4, color = shadow) {
  for (let i = 0; i < count; i++) rect(g, x, y + i * gap, w, 1.8, color);
}

function lamp(g, x, y, on, size = 2.7) {
  ring(g, x, y, size, size, on ? "#c5e982" : "#9a7843");
}

function hazard(g, x, y, count, direction = 1) {
  for (let i = 0; i < count; i++) {
    const u = x + i * 5;
    line(
      g,
      [
        [u, y],
        [u + direction * 2.4, y - 4],
      ],
      "#d6a24c",
      2.5
    );
  }
}

function rotor(g, x, y, r, color, angle = 0) {
  ring(g, x, y, r, r, shadow);
  ring(g, x, y, r - 2.5, r - 2.5, color);
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  for (let i = 0; i < 4; i++) {
    g.rotate(Math.PI / 2);
    line(
      g,
      [
        [1, 0],
        [r * 0.64, r * 0.3],
      ],
      edge,
      2.3
    );
  }
  g.restore();
  ring(g, x, y, r * 0.24, r * 0.24, pale);
}

function vessel(g, x, y, rx, ry, color, lid = steel) {
  panel(g, x - rx, y - ry * 0.15, rx * 2, ry * 1.28, color);
  ring(g, x, y, rx, ry * 0.63, lid);
  ring(g, x, y, rx * 0.36, ry * 0.25, darkIron);
}

function assembler(g, id, on, clock) {
  const tier = id.endsWith("-3") ? 3 : id.endsWith("-2") ? 2 : 1;
  const paint = ["#878878", "#526d7d", "#688451"][tier - 1];
  const cap = ["#a6a48d", "#87acc2", "#9abb72"][tier - 1];
  deck(g, 59, 58, "#545447");
  panel(g, -25, -24, 50, 43, paint);
  panel(g, -16, -19, 34, 29, "#343c36");
  for (const x of [-25, 19]) {
    panel(g, x, -20, 7, 37, cap);
    for (const y of [-16, 1, 12]) panel(g, x - 1, y, 9, 5, darkIron);
  }
  rotor(g, -5, -7, 10, cap, on ? clock / 14 : 0.3);
  rotor(g, 10, 2, 7.6, steel, on ? -clock / 12 : -0.3);
  pipe(
    g,
    [
      [-23, -18],
      [-12, -24],
      [15, -24],
    ],
    tier === 3 ? 4.5 : 3.5,
    tier === 1 ? copper : iron
  );
  panel(g, -17, 12, 32, 11, darkIron);
  for (const x of [-13, -7, -1, 5]) rect(g, x, 16, 3, 4, "#2c312b");
  if (tier > 1) panel(g, 11, 10, 10, 14, cap);
  lamp(g, 20, 20, on);
}

function furnace(g, id, on) {
  if (id === "stone-furnace") {
    deck(g, 54, 50, "#746757");
    polygon(
      g,
      [
        [-25, 13],
        [-26, -10],
        [-16, -26],
        [14, -26],
        [25, -12],
        [25, 12],
        [17, 23],
        [-15, 23],
      ],
      stone
    );
    polygon(
      g,
      [
        [-19, -14],
        [-13, -22],
        [11, -22],
        [19, -13],
        [15, 3],
        [-15, 3],
      ],
      "#6e5141"
    );
    line(
      g,
      [
        [-24, -3],
        [-17, -6],
        [-10, -5],
        [12, -5],
        [20, -8],
        [24, -6],
      ],
      "#685e4e",
      3
    );
    line(
      g,
      [
        [-16, 18],
        [-20, 10],
        [-19, -5],
        [-15, -16],
      ],
      "#b9a98c",
      2
    );
    panel(g, -12, 4, 24, 15, "#4c3a31");
    rect(g, -8, 8, 16, 8, on ? "#d45f32" : "#312621");
    if (on) rect(g, -5, 11, 10, 4, glow);
  } else if (id === "steel-furnace") {
    deck(g, 57, 53, darkIron);
    panel(g, -20, -24, 40, 45, "#817566");
    panel(g, -24, -15, 8, 36, iron);
    panel(g, 16, -15, 8, 36, iron);
    panel(g, -13, -23, 22, 15, darkIron);
    ring(g, 13, -18, 7, 8, "#4b4940");
    ring(g, 13, -19, 4, 5, "#282823");
    panel(g, -12, -4, 24, 18, "#4e3e32");
    rect(g, -9, 1, 18, 8, on ? "#ec8643" : "#342b25");
    slots(g, -12, 15, 24, 2, 3);
  } else {
    deck(g, 58, 56, darkIron);
    panel(g, -24, -22, 48, 44, "#8a7450");
    panel(g, -17, -22, 35, 31, "#b4a587");
    panel(g, -11, -16, 22, 22, "#4e4c40");
    ring(g, 0, -5, 7, 7, on ? "#e8c66f" : "#302f29");
    for (const x of [-21, 18]) slots(g, x, -17, 5, 6, 5, "#5c513f");
    panel(g, -19, 13, 38, 8, darkIron);
    lamp(g, 17, 16, on);
  }
}

function lab(g, id, on) {
  const large = id === "biolab";
  const shell = large ? "#6d9d8a" : "#6299b5";
  const glass = large ? "#aad1ac" : "#9acbdb";
  deck(g, 58, 55, large ? "#657768" : "#696c65");
  for (const x of [-24, 24]) panel(g, x - 4, -10, 8, 26, iron);
  ring(g, 0, 0, 23, 23, shell);
  polygon(
    g,
    [
      [-16, -14],
      [0, -20],
      [14, -14],
      [21, -2],
      [13, 12],
      [0, 20],
      [-16, 13],
      [-21, 1],
    ],
    glass,
    null
  );
  line(
    g,
    [
      [-16, -14],
      [-8, -2],
      [-16, 13],
      [0, 20],
      [8, 7],
      [21, -2],
      [14, -14],
      [0, -20],
      [-8, -2],
      [8, 7],
      [14, -14],
    ],
    "#466d707e",
    1.7
  );
  polygon(
    g,
    [
      [-15, -13],
      [0, -17],
      [-8, -3],
      [-18, 0],
    ],
    "#e4efdf76",
    null
  );
  if (large) {
    vessel(g, -21, 12, 5, 7, "#547656", "#b8ce94");
    vessel(g, 21, 12, 5, 7, "#547656", "#b8ce94");
  }
  lamp(g, 0, 23, on);
}

function processPlant(g, id, on, clock) {
  if (id === "oil-refinery") {
    deck(g, 59, 56, "#6e6451");
    for (const x of [-17, 0, 17])
      pipe(
        g,
        [
          [x, -31],
          [x, 23],
        ],
        5,
        x === -17 ? copper : iron
      );
    vessel(g, -16, -6, 9, 17, "#8b7455", "#ad9266");
    vessel(g, 1, -12, 9, 14, "#977c58", "#bfa47e");
    vessel(g, 17, 1, 8, 11, iron, steel);
    pipe(
      g,
      [
        [-19, 9],
        [18, 9],
        [18, 23],
      ],
      5,
      copper
    );
    panel(g, -23, 17, 36, 9, darkIron);
    for (const x of [-14, 13])
      pipe(
        g,
        [
          [x, 20],
          [x, 31],
        ],
        6
      );
    lamp(g, 21, 20, on);
  } else if (id === "chemical-plant") {
    deck(g, 60, 55, "#656754");
    for (const x of [-14, 14])
      pipe(
        g,
        [
          [x, -31],
          [x, 31],
        ],
        6,
        copper
      );
    vessel(g, -13, -1, 10, 12, darkIron, "#bdad76");
    vessel(g, 14, -9, 9, 12, "#70735b", "#aeb38d");
    pipe(
      g,
      [
        [-9, -14],
        [2, -14],
        [2, 6],
        [17, 6],
      ],
      5
    );
    panel(g, 6, 11, 19, 10, darkIron);
    slots(g, 9, 14, 12, 2, 3);
    if (on) ring(g, -13, -1, 3, 3, "#d7e28c", null);
  } else {
    deck(g, 58, 55, "#5a6752");
    for (const x of [-21, 21]) panel(g, x - 5, -18, 10, 37, "#819369");
    rotor(g, 0, -2, 20, "#99b977", on ? clock / 12 : 0.4);
    panel(g, -14, 19, 28, 5, darkIron);
    hazard(g, -13, 23, 6);
    if (on) ring(g, 0, -2, 4.5, 4.5, "#c3e68b");
  }
}

function boiler(g, id, on) {
  const exchanger = id === "heat-exchanger";
  deck(g, 60, 55, "#6f6251");
  pipe(
    g,
    [
      [-31, 5],
      [31, 5],
    ],
    11,
    iron
  );
  pipe(
    g,
    [
      [0, 3],
      [0, -31],
    ],
    9,
    exchanger ? brass : iron
  );
  panel(g, -22, -16, 44, 37, exchanger ? "#a18454" : "#817057");
  panel(g, -15, -15, 30, 13, "#514b3b");
  for (const x of [-11, -4, 3, 10]) rect(g, x, -12, 4.1, 8, "#33332b");
  if (exchanger) {
    pipe(
      g,
      [
        [0, 31],
        [0, 8],
        [-10, 8],
      ],
      7,
      copper
    );
    rect(g, -7, 20, 14, 4, on ? orange : "#735644");
    panel(g, -15, 7, 7, 7, pale);
  } else {
    panel(g, -13, 2, 26, 13, "#4f3c2e");
    rect(g, -8, 6, 16, 6, on ? orange : "#302923");
    ring(g, 17, -17, 5, 6, "#444238");
  }
}

function generator(g, id, on, clock) {
  const turbine = id === "steam-turbine";
  const fusion = id === "fusion-generator";
  deck(g, 54, 59, darkIron);
  pipe(
    g,
    [
      [0, -31],
      [0, 31],
    ],
    fusion ? 13 : 10,
    iron
  );
  for (const x of [-14, 13]) panel(g, x - 4, -22, 9, 45, turbine ? "#8a938b" : "#7c7362");
  const paint = fusion ? "#71878c" : turbine ? "#92968a" : "#917b5e";
  panel(g, -13, -24, 26, 43, paint);
  g.save();
  g.scale(1, 0.73);
  rotor(g, 0, -16, 11, fusion ? "#98c2b4" : steel, on ? clock / 15 : 0.3);
  rotor(g, 0, 10, 10, fusion ? "#82aba1" : iron, on ? clock / 14 : -0.3);
  g.restore();
  if (fusion) {
    for (const x of [-23, 23])
      pipe(
        g,
        [
          [x, -14],
          [x, 20],
        ],
        5,
        "#649ba2"
      );
    rect(g, -7, -4, 14, 3, on ? "#aedbd1" : "#6d9393");
  } else if (!turbine) {
    panel(g, -20, -19, 9, 15, copper);
    pipe(
      g,
      [
        [-14, 13],
        [18, 13],
      ],
      6,
      brass
    );
  }
  lamp(g, 10, 21, on);
}

function reactor(g, id, on) {
  const fusion = id === "fusion-reactor";
  const heating = id === "heating-tower";
  const shell = heating ? "#a47653" : fusion ? "#789493" : "#92987e";
  deck(g, 60, 59, shell);
  for (const x of [-22, 22]) {
    panel(g, x - 5, -21, 10, 42, darkIron);
    slots(g, x - 3, -17, 6, 6, 6, "#303b32");
  }
  for (const direction of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    g.save();
    g.rotate(direction);
    pipe(
      g,
      [
        [0, -20],
        [0, -31],
      ],
      fusion ? 7 : 8,
      heating ? copper : iron
    );
    g.restore();
  }
  ring(g, 0, -2, 22, 22, heating ? "#875b45" : darkIron);
  ring(g, 0, -3, 17, 17, shell);
  ring(g, 0, -4, 10, 10, on ? (fusion ? "#99e7ef" : heating ? "#f39154" : "#c0d887") : "#4f594d");
  ring(g, -2, -7, 5, 5, on ? (fusion ? "#d0f6ee" : glow) : "#777c68", null);
  panel(g, -13, 18, 26, 7, darkIron);
  hazard(g, -10, 23, 5);
}

function power(g, id, on, clock, dir, kind) {
  if (kind === "solar-panel") {
    deck(g, 59, 58, "#8e998a");
    for (let y = -24; y <= 16; y += 10) {
      for (let x = -25; x <= 15; x += 10) {
        const offset = (x + y) % 3 === 0;
        rect(g, x, y, 9, 9, offset ? "#4d6c86" : "#3d5c73");
        line(
          g,
          [
            [x + 0.4, y + 7],
            [x + 0.4, y + 0.4],
            [x + 8, y + 0.4],
          ],
          "#a1cad17d",
          0.9
        );
      }
    }
    line(
      g,
      [
        [-27, 2],
        [25, 2],
      ],
      steel,
      2.5
    );
  } else if (kind === "accumulator") {
    deck(g, 56, 54, "#7d7b6a");
    for (const x of [-13, 13]) {
      vessel(g, x, -6, 9.5, 17, "#7b8277", "#a7afa4");
      pipe(
        g,
        [
          [x, -12],
          [x, -19],
          [0, -19],
        ],
        4,
        brass
      );
    }
    pipe(
      g,
      [
        [-16, 13],
        [-16, 20],
        [16, 20],
        [16, 13],
      ],
      5
    );
    panel(g, -6, 10, 12, 13, darkIron);
    lamp(g, 0, 15, on, 3.4);
  } else {
    deck(g, 56, 54, darkIron);
    panel(g, -20, -21, 39, 40, "#88856f");
    panel(g, -14, -16, 28, 22, "#302b26");
    line(
      g,
      [
        [2, -13],
        [-5, -5],
        [4, -5],
        [-2, 4],
      ],
      on ? glow : brass,
      3.5
    );
    slots(g, -15, 9, 31, 3, 3.6);
  }
}

function mine(g, id, on, clock) {
  if (id === "pumpjack") {
    deck(g, 55, 51, "#6b6250");
    pipe(
      g,
      [
        [0, 3],
        [0, 31],
      ],
      7,
      iron
    );
    panel(g, -17, -14, 34, 32, "#69644f");
    line(
      g,
      [
        [-15, 15],
        [-2, -14],
        [14, 14],
      ],
      brass,
      5
    );
    const tilt = on ? Math.cos(clock / 8) * 3 : 2;
    pipe(
      g,
      [
        [-20, -11 + tilt],
        [0, -15],
        [19, -20 - tilt],
      ],
      6,
      copper
    );
    pipe(
      g,
      [
        [19, -20 - tilt],
        [23, -14 - tilt],
        [23, 7],
      ],
      4,
      brass
    );
    rotor(g, -13, 1, 7.5, "#ac9270", on ? clock / 8 : 0);
    return;
  }
  // The north-facing drill delivers onto the tile above its body.
  g.rotate(Math.PI);
  const big = id === "big-mining-drill";
  const burner = id === "burner-mining-drill";
  deck(g, big ? 60 : 55, 55, burner ? "#75644f" : "#6d6b5b");
  for (const x of [-22, 18]) panel(g, x, -22, big ? 7 : 5, 44, "#969b8d");
  panel(g, -18, -18, 35, 33, burner ? "#9a744f" : big ? "#ac9460" : "#898578");
  rotor(g, -5, -4, big ? 13 : 9, "#acaa91", on ? clock / 9 : 0);
  if (big) rotor(g, 11, -9, 9, "#b7ac84", on ? -clock / 12 : 0);
  panel(g, -11, 8, 26, 13, "#464b42");
  polygon(
    g,
    [
      [-9, 16],
      [13, 16],
      [17, 29],
      [-13, 29],
    ],
    darkIron
  );
  hazard(g, -9, 25, 4);
  lamp(g, -17, 19, on);
}

const chestPaint = new Map([
  ["wooden-chest", ["#a6794d", "#cfa16b"]],
  ["iron-chest", ["#7e8b90", "#a9b4b6"]],
  ["steel-chest", ["#939b92", "#bec5b7"]],
  ["passive-provider-chest", ["#b75342", "#e68b72"]],
  ["active-provider-chest", ["#925b9c", "#c38fc7"]],
  ["storage-chest", ["#ba963c", "#eacc65"]],
  ["buffer-chest", ["#66874c", "#9cbd69"]],
  ["requester-chest", ["#517e9c", "#8dbecd"]],
  ["linked-chest", ["#5a827e", "#86bdb1"]],
  ["infinity-chest", ["#8f739f", "#bda3cb"]],
]);

function chest(g, id) {
  const [paint, cap] = chestPaint.get(id) || ["#848b79", "#b1b5a4"];
  deck(g, 57, 51, "#524e42");
  panel(g, -25, -23, 50, 39, paint);
  polygon(
    g,
    [
      [-23, -21],
      [23, -21],
      [24, 7],
      [-23, 7],
    ],
    cap,
    null
  );
  if (id === "wooden-chest") {
    for (const y of [-15, -7, 1])
      line(
        g,
        [
          [-21, y],
          [21, y],
        ],
        "#845b3b",
        2.2
      );
  } else {
    for (const x of [-17, -8, 7, 16])
      line(
        g,
        [
          [x, -17],
          [x, 4],
        ],
        paint,
        2
      );
  }
  for (const x of [-23, 17]) panel(g, x, -23, 6, 41, id === "wooden-chest" ? brass : iron);
  panel(g, -9, 0, 18, 12, "#4b4d41");
  panel(g, -4, 2, 8, 7, id.includes("provider") || /storage|buffer|requester/.test(id) ? cap : brass);
}

function roboport(g, id, on) {
  deck(g, 60, 59, "#827660");
  panel(g, -23, -23, 46, 45, "#777a6b");
  for (const x of [-22, 22]) {
    for (const y of [-21, 20]) {
      ring(g, x, y, 7.7, 7.7, brass);
      ring(g, x, y, 4.9, 4.9, on ? "#e0ad63" : "#6b6653");
      line(
        g,
        [
          [x - 2.2, y],
          [x + 2.2, y],
        ],
        pale,
        1.4
      );
    }
  }
  panel(g, -16, -17, 32, 33, darkIron);
  panel(g, -12, -14, 11, 26, "#5d655f");
  panel(g, 1, -14, 11, 26, "#68706a");
  for (const x of [-10, 3]) slots(g, x, -10, 7, 5, 4, "#3d443e");
  pipe(
    g,
    [
      [-8, 20],
      [-8, 24],
      [9, 24],
      [9, 20],
    ],
    3.5,
    brass
  );
  lamp(g, 0, 21, on);
}

function fluid(g, id, on, clock, dir, kind) {
  if (kind === "storage-tank") {
    deck(g, 57, 54, "#6f6c60");
    for (const x of [-19, 19]) for (const y of [-18, 18]) panel(g, x - 7, y - 6, 14, 12, iron);
    ring(g, 0, 3, 23, 22, darkIron);
    ring(g, 0, -3, 23, 21, "#a19e8b");
    ring(g, 0, -5, 19, 17, "#b5b09b");
    ring(g, 1, -6, 6, 5.5, "#7b8277");
    line(
      g,
      [
        [-19, -4],
        [-16, -13],
        [-10, -17],
      ],
      pale,
      2
    );
    panel(g, -5, 10, 10, 11, darkIron);
    rect(g, -2, 12, 4, 6, "#8dbbb6");
  } else if (kind === "heat-pipe") {
    pipe(
      g,
      [
        [0, -31],
        [0, 31],
      ],
      16,
      "#774e39"
    );
    pipe(
      g,
      [
        [0, -29],
        [0, 29],
      ],
      5,
      on ? "#eb8354" : "#b68463"
    );
    for (const y of [-22, 17]) panel(g, -13, y, 26, 8, "#9d8163");
  } else {
    const offshore = kind === "offshore-pump";
    const valve = kind === "valve";
    const shell = offshore
      ? "#72949c"
      : id === "overflow-valve"
        ? "#7393a2"
        : id === "top-up-valve"
          ? "#a3875d"
          : valve
            ? "#83926e"
            : "#988264";
    pipe(
      g,
      [
        [0, -31],
        [0, 31],
      ],
      valve ? 12 : 16,
      iron
    );
    deck(g, 46, valve ? 42 : 53, "#646758");
    for (const y of [-23, 18]) panel(g, -10, y, 20, 7, steel);
    panel(g, -17, -15, 34, 28, shell);
    if (valve) {
      ring(g, 0, 0, 9, 9, "#383d33");
      line(
        g,
        [
          [0, 5],
          [0, -5],
          [-4, 0],
          [0, -5],
          [4, 0],
        ],
        pale,
        2.6
      );
      if (id !== "one-way-valve")
        line(
          g,
          [
            [-6, id === "top-up-valve" ? 6 : -6],
            [6, id === "top-up-valve" ? 6 : -6],
          ],
          "#b5c9c1",
          1.4
        );
    } else {
      rotor(g, 0, -2, 11, offshore ? "#9bc2c6" : steel, on ? clock / 14 : 0);
      lamp(g, 12, 11, on);
    }
  }
}

function combinator(g, id, on, clock, dir, kind) {
  const paint =
    kind === "arithmetic-combinator"
      ? "#668a9a"
      : kind === "decider-combinator"
        ? "#6d8a59"
        : kind === "constant-combinator"
          ? "#ac6455"
          : "#9a799d";
  deck(g, 54, 59, "#857660");
  panel(g, -20, -24, 40, 47, paint);
  panel(g, -15, -15, 30, 31, "#35423b");
  const mark = "#c6dfa8";
  if (kind === "arithmetic-combinator") {
    line(
      g,
      [
        [-8, 0],
        [8, 0],
      ],
      mark,
      3.8
    );
    line(
      g,
      [
        [0, -8],
        [0, 8],
      ],
      mark,
      3.8
    );
  } else if (kind === "decider-combinator") {
    line(
      g,
      [
        [-6, -9],
        [7, 0],
        [-6, 9],
      ],
      mark,
      4
    );
  } else if (kind === "constant-combinator") {
    for (const y of [-5, 5])
      line(
        g,
        [
          [-7, y],
          [7, y],
        ],
        mark,
        3.6
      );
  } else {
    line(
      g,
      [
        [-9, -7],
        [-3, -7],
        [3, 7],
        [9, 7],
      ],
      mark,
      3.2
    );
    line(
      g,
      [
        [-9, 7],
        [-3, 7],
        [3, -7],
        [9, -7],
      ],
      mark,
      3.2
    );
  }
  for (const y of [-20, 20]) {
    ring(g, -10, y, 3.5, 3.5, "#bd5f4d");
    ring(g, 10, y, 3.5, 3.5, "#8ca965");
  }
}

function circuit(g, id, on, clock, dir, kind) {
  if (kind === "lamp") {
    deck(g, 55, 55, "#696453");
    ring(g, 0, -2, 22, 22, "#9b9e8d");
    ring(g, 0, -2, 17, 17, on ? "#ece4a8" : "#a7a898");
    ring(g, -5, -8, 8, 8, on ? "#faf1c6" : "#c2c6b3", null);
  } else if (kind === "beacon") {
    deck(g, 59, 56, "#84795f");
    ring(g, 0, 2, 21, 21, "#555c55");
    for (const x of [-18, 18]) panel(g, x - 4, -15, 8, 25, brass);
    ring(g, 0, -2, 16, 16, "#929982");
    ring(g, 0, -3, 11, 11, "#4a6968");
    ring(g, 0, -3, 5, 5, on ? "#a4d8de" : "#789c91");
    for (const x of [-21, 17]) hazard(g, x, 22, 2);
  } else if (kind === "power-switch") {
    deck(g, 58, 52, "#82765e");
    for (const x of [-19, 19]) {
      panel(g, x - 6, -15, 12, 31, steel);
      ring(g, x, 0, 6, 6, brass);
    }
    pipe(
      g,
      [
        [-18, 0],
        [on ? 18 : 10, on ? 0 : -12],
      ],
      5,
      copper
    );
  } else {
    deck(g, 55, 55, "#86765f");
    panel(g, -19, -22, 38, 40, darkIron);
    if (kind === "programmable-speaker") {
      for (const [y, r] of [
        [-5, 11],
        [11, 5],
      ]) {
        ring(g, 0, y, r, r, iron);
        ring(g, 0, y, r * 0.55, r * 0.55, shadow);
      }
    } else {
      panel(g, -14, -16, 28, 28, "#31473c");
      line(
        g,
        [
          [-9, 2],
          [-3, 2],
          [0, -5],
          [4, 5],
          [7, -1],
          [10, -1],
        ],
        "#a7c8a2",
        2.6
      );
    }
    lamp(g, 0, 22, on);
  }
}

function spacePlatform(g, id, on) {
  const landing = id === "cargo-landing-pad";
  const bay = id === "cargo-bay" || id === "landing-pad-unloading-bay";
  deck(g, 60, 59, landing ? "#827458" : "#929688");
  if (landing) {
    panel(g, -24, -23, 48, 45, "#626d68");
    ring(g, 0, -1, 20, 19, "#8f917b");
    ring(g, 0, -1, 16, 15, "#525d57");
    line(
      g,
      [
        [-8, -9],
        [-8, 8],
        [-8, 0],
        [8, 0],
        [8, -9],
        [8, 8],
      ],
      "#d4c69b",
      2.5
    );
    for (const x of [-22, 22]) for (const y of [-19, 19]) ring(g, x, y, 3, 3, brass);
  } else if (bay) {
    panel(g, -24, -24, 48, 46, steel);
    panel(g, -18, -18, 36, 32, "#59665f");
    for (const x of [-15, -7, 1, 9]) panel(g, x, -16, 6, 28, iron);
    hazard(g, -13, 20, 6);
  } else {
    for (const x of [-25, 17]) panel(g, x, -18, 8, 33, darkIron);
    polygon(
      g,
      [
        [-18, -23],
        [17, -23],
        [23, -12],
        [20, 14],
        [11, 24],
        [-12, 24],
        [-22, 15],
        [-23, -12],
      ],
      "#b5bbae"
    );
    panel(g, -16, -15, 32, 17, "#364e51");
    for (const x of [-12, -5, 2, 9]) rect(g, x, -11, 4, 9, "#78a5ab");
    panel(g, -11, 8, 22, 12, darkIron);
    lamp(g, 0, 14, on, 3.4);
  }
}

function silo(g, id, on) {
  deck(g, 61, 61, "#797769");
  for (const x of [-27, 22]) {
    panel(g, x, -26, 6, 51, iron);
    slots(g, x, -19, 6, 7, 6, "#55574c");
  }
  ring(g, 0, -3, 24, 25, "#99917b");
  ring(g, 0, -3, 20, 21, "#534c41");
  ring(g, 0, -3, 16, 18, "#2f3029");
  for (const x of [-17, 15])
    pipe(
      g,
      [
        [x, -9],
        [x, 21],
      ],
      4,
      brass
    );
  for (const y of [-14, -8, -2, 4, 10])
    line(
      g,
      [
        [-13, y],
        [13, y],
      ],
      "#4f5247",
      2
    );
  lamp(g, 0, 19, on, 3);
  for (const x of [-10, 13]) hazard(g, x, 27, 3);
}

function spaceMachine(g, id, on, clock) {
  const bio = id === "biochamber";
  const foundry = id === "foundry";
  const electromagnetic = id === "electromagnetic-plant";
  const cryogenic = id === "cryogenic-plant";
  const captive = id === "captive-biter-spawner";
  const shell = foundry
    ? "#866953"
    : bio
      ? "#70835a"
      : electromagnetic
        ? "#898374"
        : cryogenic
          ? "#809798"
          : captive
            ? "#8a7269"
            : "#8c7754";
  deck(g, 59, 58, shell);
  if (foundry) {
    pipe(
      g,
      [
        [0, -31],
        [0, 31],
      ],
      7,
      copper
    );
    panel(g, -22, -22, 43, 41, "#a18a6a");
    for (const x of [-19, 18]) vessel(g, x, -10, 6, 10, "#716452", "#b6a381");
    polygon(
      g,
      [
        [-12, -15],
        [14, -15],
        [17, 4],
        [9, 16],
        [-8, 16],
        [-17, 4],
      ],
      "#57473a"
    );
    ring(g, 0, 0, 10, 10, on ? "#ed884b" : "#362c24");
    pipe(
      g,
      [
        [-20, 17],
        [-11, 17],
        [-5, 11],
      ],
      5,
      brass
    );
  } else if (bio || captive) {
    for (const x of [-19, 19])
      pipe(
        g,
        [
          [x, -22],
          [x, 20],
        ],
        7,
        bio ? "#97a776" : "#ac8472"
      );
    ring(g, 0, -1, 21, 22, "#414940");
    ring(g, 0, -3, 17, 18, bio ? "#a2bd7c" : "#a79079");
    ring(g, 4, 0, 11, 11, bio ? "#7c995a" : "#9b776b", null);
    ring(g, -5, -8, 6, 6, bio ? "#c1cfa2" : "#c5a88d", null);
    for (const x of [-16, 16]) lamp(g, x, 18, on);
  } else if (electromagnetic) {
    panel(g, -22, -23, 44, 44, "#676c64");
    for (const x of [-15, 15]) {
      panel(g, x - 6, -21, 12, 34, "#a58461");
      slots(g, x - 5, -18, 10, 7, 4.2, "#6f553f");
    }
    panel(g, -9, -15, 18, 22, "#393f3b");
    line(
      g,
      [
        [-6, 1],
        [-2, -10],
        [2, -3],
        [6, -12],
      ],
      on ? "#a7d5dc" : "#78959a",
      2.8
    );
    panel(g, -19, 17, 38, 7, brass);
  } else if (cryogenic) {
    pipe(
      g,
      [
        [-20, -25],
        [-20, 24],
        [20, 24],
        [20, -25],
      ],
      5,
      "#6b9fa6"
    );
    for (const x of [-11, 11]) vessel(g, x, -8, 9, 16, "#668589", "#a8c1b9");
    rect(g, -12, 5, 3, 12, "#a7d7d1");
    rect(g, 10, 5, 3, 12, on ? "#c7eff1" : "#819e9d");
  } else {
    panel(g, -21, -21, 42, 41, "#a69672");
    rotor(g, -9, -3, 12, steel, on ? clock / 10 : 0);
    rotor(g, 10, -3, 12, iron, on ? -clock / 10 : 0);
    panel(g, -11, 12, 23, 14, darkIron);
    hazard(g, -8, 23, 4);
  }
}

function spaceUtility(g, id, on, clock) {
  deck(g, 57, 56, "#74796c");
  if (id === "thruster") {
    panel(g, -21, -19, 42, 19, "#949c8d");
    for (const x of [-14, 14])
      pipe(
        g,
        [
          [x, -30],
          [x, 8],
        ],
        6,
        iron
      );
    polygon(
      g,
      [
        [-12, -12],
        [12, -12],
        [15, 4],
        [25, 22],
        [-25, 22],
        [-15, 4],
      ],
      "#6b7d7d"
    );
    polygon(
      g,
      [
        [-10, 7],
        [10, 7],
        [20, 21],
        [-20, 21],
      ],
      "#30494a"
    );
    for (const x of [-12, -4, 4, 12])
      line(
        g,
        [
          [x * 0.55, 7],
          [x, 21],
        ],
        "#90a5a5",
        2
      );
    if (on)
      polygon(
        g,
        [
          [-16, 23],
          [16, 23],
          [3, 32],
          [-3, 32],
        ],
        "#eca869",
        null
      );
  } else if (id === "asteroid-collector") {
    panel(g, -18, -8, 36, 34, "#929f91");
    rotor(g, 0, 7, 12, steel, on ? clock / 15 : 0);
    pipe(
      g,
      [
        [-9, -2],
        [-19, -14],
        [-20, -23],
      ],
      5
    );
    pipe(
      g,
      [
        [9, -2],
        [20, -14],
        [22, -23],
      ],
      5
    );
    panel(g, -24, -25, 9, 8, brass);
    panel(g, 17, -25, 9, 8, brass);
  } else if (id === "agricultural-tower") {
    for (const x of [-20, 20]) vessel(g, x, 1, 6, 14, "#678459", "#a2b987");
    pipe(
      g,
      [
        [-20, 14],
        [-20, 20],
        [20, 20],
        [20, 14],
      ],
      4,
      iron
    );
    panel(g, -8, -12, 16, 29, "#6d7c61");
    pipe(
      g,
      [
        [0, 12],
        [0, -23],
        [20, -23],
        [25, -13],
      ],
      5,
      brass
    );
  } else {
    panel(g, -9, 8, 18, 15, darkIron);
    pipe(
      g,
      [
        [0, 16],
        [0, -24],
      ],
      5,
      steel
    );
    line(
      g,
      [
        [-13, -16],
        [0, -26],
        [13, -16],
      ],
      brass,
      3
    );
    if (id === "lightning-collector") {
      ring(g, 0, -10, 13, 7, "#7b9f9d");
      ring(g, 0, -11, 8, 4.5, "#a5c0b5");
    }
    lamp(g, 0, -25, on, 3.1);
  }
}

function defense(g, id, on, clock, dir, kind) {
  if (id.includes("worm")) {
    ring(g, 0, 6, 24, 18, "#793f3d");
    ring(g, -3, 0, 16, 15, "#a66755");
    ring(g, -3, -7, 12, 13, "#bd835f");
    ring(g, -3, -9, 7, 5, "#4d311f");
    return;
  }
  const electric = kind === "electric-turret";
  const flame = kind === "fluid-turret";
  const railgun = id === "railgun-turret";
  const heavy = railgun || kind === "artillery-turret";
  const rockets = id === "rocket-turret";
  const tesla = id === "tesla-turret";
  const paint = electric ? "#797c6f" : flame ? "#986d55" : heavy ? "#808673" : "#9a8866";
  deck(g, 57, 55, "#565a4c");
  for (const x of [-23, 17]) panel(g, x, -19, 6, 35, "#74796a");
  ring(g, 0, 1, 19, 18, "#39413b");
  if (flame) {
    vessel(g, -16, 10, 6, 6, copper);
    pipe(
      g,
      [
        [-16, 14],
        [-8, 18],
        [9, 18],
      ],
      4,
      copper
    );
  }
  g.rotate((dir * Math.PI) / 8);
  if (tesla) {
    ring(g, 0, 0, 14, 14, paint);
    for (const x of [-8, 8])
      pipe(
        g,
        [
          [x, 7],
          [x, -12],
          [x * 0.7, -21],
        ],
        4.8,
        "#9ec1ba"
      );
    ring(g, 0, -10, 6, 6, on ? "#ade4eb" : "#678f92");
  } else if (rockets) {
    panel(g, -15, -21, 30, 31, paint);
    for (const x of [-9, 0, 9]) {
      for (const y of [-16, -6, 4]) ring(g, x, y, 3.7, 3.7, "#434941");
    }
  } else {
    panel(g, -12, -11, 24, 24, paint);
    if (railgun) {
      for (const x of [-6, 6])
        pipe(
          g,
          [
            [x, -2],
            [x, -31],
          ],
          5,
          steel
        );
      panel(g, -10, -22, 20, 8, "#676e60");
      for (const x of [-11, 11])
        line(
          g,
          [
            [x, -13],
            [x, -6],
          ],
          on ? "#9fd3d9" : "#73999c",
          3.1
        );
    } else if (heavy) {
      pipe(
        g,
        [
          [0, 5],
          [0, -30],
        ],
        10,
        "#9b9b87"
      );
      panel(g, -6, -30, 12, 7, "#6e7366");
      for (const x of [-12, 8]) panel(g, x, 4, 4, 8, brass);
    } else {
      pipe(
        g,
        [
          [0, 1],
          [0, -25],
        ],
        electric ? 9 : flame ? 7 : 6,
        electric ? steel : iron
      );
      panel(g, -5, -27, 10, 7, electric ? "#a27565" : darkIron);
      if (electric || flame) ring(g, 0, -24, 2.5, 2.5, on ? "#edab73" : "#8c644e");
    }
  }
}

function fortification(g, id, on) {
  if (id === "gate") {
    panel(g, -31, -19, 62, 34, darkIron);
    panel(g, -22, -9, 44, 18, steel);
    hazard(g, -17, 2, 8);
    for (const x of [-29, 22]) panel(g, x, -21, 7, 37, stone);
  } else if (id === "land-mine") {
    ring(g, 0, 3, 17, 15, "#5c5e4c");
    ring(g, 0, 1, 13, 12, "#9b8a63");
    ring(g, -1, 0, 5, 5, on ? "#d59361" : "#655844");
  } else {
    panel(g, -31, -20, 62, 36, "#918d7c");
    panel(g, -31, -18, 62, 23, "#b7b3a0");
    for (const x of [-24, -9, 6, 21]) {
      rect(g, x, -17, 3, 19, "#858674");
      rect(g, x + 3, -15, 2, 11, "#d2cdb3");
    }
    line(
      g,
      [
        [-30, 7],
        [30, 7],
      ],
      "#676757",
      2
    );
  }
}

function railBuilding(g, id, on) {
  if (id === "train-stop") {
    deck(g, 42, 52, "#6c6c5e");
    pipe(
      g,
      [
        [9, 16],
        [9, -23],
        [-23, -23],
      ],
      6,
      iron
    );
    panel(g, -24, -28, 34, 12, "#a65344");
    line(
      g,
      [
        [-19, -22],
        [6, -22],
      ],
      "#dfb891",
      2
    );
    panel(g, -10, 3, 25, 15, darkIron);
    lamp(g, -4, 9, on, 3.2);
  } else {
    deck(g, 51, 56, "#6c6e62");
    panel(g, -14, -17, 28, 39, "#b5b3a5");
    line(
      g,
      [
        [-11, 14],
        [10, -12],
        [-10, -12],
        [10, 14],
      ],
      "#8e8c7d",
      3.4
    );
    panel(g, -28, -24, 56, 13, brass);
    hazard(g, -20, -15, 8);
  }
}

function vehicle(g, id, on, clock, dir, kind) {
  g.rotate((dir * Math.PI) / 8);
  if (kind === "spider-vehicle") {
    for (const side of [-1, 1]) {
      for (const y of [-14, -6, 4, 13])
        pipe(
          g,
          [
            [8 * side, y],
            [22 * side, y * 1.3],
            [27 * side, y * 1.7],
          ],
          4,
          iron
        );
    }
    ring(g, 0, -2, 16, 20, "#838763");
    ring(g, 0, -7, 10, 11, "#a9a278");
    rect(g, -5, -10, 10, 7, "#496165");
  } else {
    const tank = id === "tank";
    for (const x of [-15, 15]) {
      panel(g, x - 5, -18, 10, 36, "#464941");
      slots(g, x - 4, -15, 8, 6, 5.8, "#73776a");
    }
    panel(g, -13, -22, 26, 44, tank ? "#94916e" : "#ad8452");
    if (tank) {
      ring(g, 0, 0, 11, 12, darkIron);
      pipe(
        g,
        [
          [0, 0],
          [0, -29],
        ],
        5,
        steel
      );
    } else {
      panel(g, -9, -11, 18, 10, "#496167");
      panel(g, -8, 4, 16, 10, "#877655");
    }
  }
}

function nest(g, id) {
  const spit = id.includes("spitter");
  for (const [x, y, r] of [
    [-17, 2, 9],
    [-9, -15, 11],
    [11, -11, 13],
    [16, 12, 10],
    [-5, 13, 14],
  ]) {
    ring(g, x, y, r, r * 0.82, spit ? "#8a6255" : "#94584c");
    ring(g, x - 2, y - 2, r * 0.48, r * 0.37, spit ? "#c4967b" : "#c28168");
  }
  ring(g, 0, 0, 7, 6, "#623b36");
}

const drawings = new Map([
  ["assembling-machine", assembler],
  ["furnace", furnace],
  ["lab", lab],
  ["mining-drill", mine],
  ["boiler", boiler],
  ["generator", generator],
  ["burner-generator", generator],
  ["fusion-generator", generator],
  ["reactor", reactor],
  ["fusion-reactor", reactor],
  ["solar-panel", power],
  ["accumulator", power],
  ["electric-energy-interface", power],
  ["heat-interface", power],
  ["container", chest],
  ["logistic-container", chest],
  ["infinity-container", chest],
  ["linked-container", chest],
  ["proxy-container", chest],
  ["temporary-container", chest],
  ["roboport", roboport],
  ["storage-tank", fluid],
  ["pump", fluid],
  ["offshore-pump", fluid],
  ["valve", fluid],
  ["heat-pipe", fluid],
  ["infinity-pipe", fluid],
  ["lamp", circuit],
  ["beacon", circuit],
  ["power-switch", circuit],
  ["programmable-speaker", circuit],
  ["display-panel", circuit],
  ["arithmetic-combinator", combinator],
  ["decider-combinator", combinator],
  ["constant-combinator", combinator],
  ["selector-combinator", combinator],
  ["cargo-landing-pad", spacePlatform],
  ["cargo-bay", spacePlatform],
  ["space-platform-hub", spacePlatform],
  ["rocket-silo", silo],
  ["thruster", spaceUtility],
  ["asteroid-collector", spaceUtility],
  ["agricultural-tower", spaceUtility],
  ["lightning-attractor", spaceUtility],
  ["ammo-turret", defense],
  ["electric-turret", defense],
  ["fluid-turret", defense],
  ["artillery-turret", defense],
  ["turret", defense],
  ["wall", fortification],
  ["gate", fortification],
  ["land-mine", fortification],
  ["train-stop", railBuilding],
  ["rail-support", railBuilding],
  ["car", vehicle],
  ["spider-vehicle", vehicle],
  ["unit-spawner", nest],
]);

const specific = new Map([
  ["oil-refinery", processPlant],
  ["chemical-plant", processPlant],
  ["centrifuge", processPlant],
  ["biochamber", spaceMachine],
  ["foundry", spaceMachine],
  ["electromagnetic-plant", spaceMachine],
  ["cryogenic-plant", spaceMachine],
  ["crusher", spaceMachine],
  ["captive-biter-spawner", spaceMachine],
]);

const orient = new Set([
  "mining-drill",
  "boiler",
  "generator",
  "fusion-generator",
  "oil-refinery",
  "chemical-plant",
  "pump",
  "offshore-pump",
  "valve",
  "heat-pipe",
  "arithmetic-combinator",
  "decider-combinator",
  "constant-combinator",
  "selector-combinator",
  "thruster",
  "asteroid-collector",
  "gate",
  "train-stop",
  "foundry",
  "cryogenic-plant",
]);

export function drawBuilding(g, pr, dir = 0, flags = 0, clock = 0) {
  const [id, kind, w = 1, h = 1] = pr;
  const draw = specific.get(id) || drawings.get(kind);
  if (!draw) return false;
  const rotated = dir % 8 === 4;
  const directional = orient.has(id) || orient.has(kind);
  g.save();
  g.lineJoin = "round";
  g.lineCap = "round";
  if (directional) g.rotate(Math.round(dir / 4) * (Math.PI / 2));
  g.scale(
    Math.max(10 / 32, !directional && rotated ? h : w) / 2,
    Math.max(10 / 32, !directional && rotated ? w : h) / 2
  );
  draw(g, id, !!(flags & 4), clock, dir, kind);
  g.restore();
  return true;
}
