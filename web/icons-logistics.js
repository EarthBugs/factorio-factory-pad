const ink = "#1c1916";
const steel = ["#d1d2bf", "#8a928f", "#414b4c"];
const bronze = ["#eed19a", "#a78049", "#59442e"];
const slate = ["#a8b2b3", "#596467", "#343b3d"];
const gold = ["#ffe399", "#dca638", "#896022"];
const red = ["#ffab90", "#cc5942", "#772d28"];
const blue = ["#a9e5ff", "#548fbe", "#354b73"];
const green = ["#c7ea9f", "#6ca555", "#425c36"];
const violet = ["#ebc8f4", "#a974b9", "#633a74"];
const white = ["#f2edda", "#b7b9ae", "#6e7a7b"];
const wood = ["#d9a76a", "#a06c3c", "#674026"];

function shade(g, x, y, u, v, colors) {
  const fill = g.createLinearGradient(x, y, u, v);
  colors.forEach((color, i) => fill.addColorStop(i / (colors.length - 1), color));
  return fill;
}

function finish(g, fill, edge, width = 2) {
  g.fillStyle = fill;
  g.fill();
  if (edge) {
    g.strokeStyle = edge;
    g.lineWidth = width;
    g.stroke();
  }
}

function box(g, x, y, w, h, fill, edge = ink, radius = 2) {
  g.beginPath();
  g.roundRect(x, y, w, h, radius);
  finish(g, fill, edge);
}

function panel(g, x, y, w, h, palette = steel, radius = 2) {
  box(g, x, y, w, h, shade(g, x, y, x + w * 0.4, y + h, palette), ink, radius);
}

function shape(g, points, fill, edge = ink) {
  g.beginPath();
  g.moveTo(...points[0]);
  for (const point of points.slice(1)) g.lineTo(...point);
  g.closePath();
  finish(g, fill, edge);
}

function line(g, points, color, width) {
  g.beginPath();
  g.moveTo(...points[0]);
  for (const point of points.slice(1)) g.lineTo(...point);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.stroke();
}

function beam(g, points, color, width) {
  line(g, points, ink, width + 3);
  line(g, points, color, width);
}

function ring(g, x, y, rx, ry, fill, edge = ink) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  finish(g, fill, edge);
}

function rivets(g, points) {
  for (const [x, y] of points) ring(g, x, y, 2.1, 2.1, "#e6dcc0");
}

function arrow(g, x, y, direction, fill, size = 1) {
  g.save();
  g.translate(x, y);
  g.rotate(direction);
  g.scale(size, size);
  shape(
    g,
    [
      [-7, 0],
      [0, -7],
      [7, 0],
      [4, 0],
      [4, 8],
      [-4, 8],
      [-4, 0],
    ],
    fill
  );
  g.restore();
}

const chests = new Map([
  ["wooden-chest", [wood]],
  ["iron-chest", [slate]],
  ["steel-chest", [steel]],
  ["passive-provider-chest", [red, "up"]],
  ["active-provider-chest", [violet, "double"]],
  ["storage-chest", [gold, "stock"]],
  ["buffer-chest", [green, "swap"]],
  ["requester-chest", [blue, "down"]],
  ["infinity-chest", [violet, "infinity"]],
  ["linked-chest", [blue, "link"]],
  ["bottomless-chest", [slate, "down"]],
  ["proxy-container", [slate, "link"]],
]);

function crate(g, [palette, badge]) {
  shape(
    g,
    [
      [-27, -15],
      [12, -7],
      [29, -22],
      [28, 15],
      [12, 29],
      [-27, 18],
    ],
    palette[2]
  );
  shape(
    g,
    [
      [-27, -18],
      [12, -8],
      [12, 29],
      [-27, 18],
    ],
    shade(g, -28, -16, 8, 27, palette)
  );
  shape(
    g,
    [
      [-29, -19],
      [-12, -31],
      [30, -23],
      [13, -9],
    ],
    palette[0]
  );
  shape(
    g,
    [
      [-29, -19],
      [13, -9],
      [30, -23],
      [29, -15],
      [13, -1],
      [-28, -11],
    ],
    palette[1]
  );
  if (palette === wood) {
    for (const y of [-6, 5, 14])
      line(
        g,
        [
          [-25, y],
          [12, y + 9],
        ],
        palette[2],
        2.5
      );
    line(
      g,
      [
        [-8, -28],
        [24, -21],
      ],
      palette[1],
      2
    );
  } else {
    for (const x of [17, 23])
      line(
        g,
        [
          [x, 1 - (x - 17) * 0.7],
          [x, 18 - (x - 17) * 0.7],
        ],
        "#1c191680",
        3
      );
  }
  shape(
    g,
    [
      [-26, -11],
      [-20, -9],
      [-20, 20],
      [-26, 18],
    ],
    palette === wood ? bronze[0] : steel[1]
  );
  shape(
    g,
    [
      [6, -4],
      [12, -2],
      [12, 29],
      [6, 27],
    ],
    palette === wood ? bronze[0] : steel[1]
  );
  rivets(g, [
    [-23, 14],
    [9, 23],
    [25, -21],
  ]);
  if (!badge) {
    panel(g, -10, -10, 8, 12, bronze);
  } else {
    box(g, -18, -7, 23, 23, "#252928");
    const signal = palette[0];
    if (badge === "up" || badge === "down") {
      arrow(g, -6.5, 4.5, badge === "up" ? 0 : Math.PI, signal, 0.9);
    } else if (badge === "double") {
      line(
        g,
        [
          [-14, 4],
          [-7, -1],
          [1, 4],
        ],
        signal,
        2.7
      );
      line(
        g,
        [
          [-14, 9],
          [-7, 4],
          [1, 9],
        ],
        signal,
        2.7
      );
    } else if (badge === "swap") {
      arrow(g, -11, 4, 0, signal, 0.55);
      arrow(g, -2, 4, Math.PI, signal, 0.55);
    } else if (badge === "stock") {
      for (const [x, y] of [
        [-14, 5],
        [-7, 5],
        [-10.5, -2],
      ])
        box(g, x, y, 7, 7, signal, ink, 0);
    } else {
      ring(g, -10, 3, 4, 4, signal);
      ring(g, -3, 6, 4, 4, signal);
      line(
        g,
        [
          [-10, 3],
          [-3, 6],
        ],
        "#50465d",
        2
      );
    }
  }
}

const beltPalette = { fast: red, express: blue, turbo: green, linked: violet };
const beltNames =
  /^(?:(fast|express|turbo)-(transport-belt|underground-belt|splitter|loader)|(transport-belt|underground-belt|splitter|lane-splitter|loader|linked-belt))$/;

function tread(g, x, y, w, h, palette) {
  panel(g, x, y, w, h, palette, 4);
  box(g, x + 6, y + 1, w - 12, h - 4, "#353a38", ink, 0);
  for (let a = y + 4; a < y + h - 5; a += 6) {
    line(
      g,
      [
        [x + 8, a],
        [x + w - 8, a],
      ],
      "#707671",
      2
    );
    line(
      g,
      [
        [x + 8, a + 2],
        [x + w - 8, a + 2],
      ],
      "#212423",
      1.5
    );
  }
  for (const a of [x + 3, x + w - 3])
    line(
      g,
      [
        [a, y + 4],
        [a, y + h - 5],
      ],
      palette[0],
      1.5
    );
}

function conveyor(g, [, tier, tierType, plainType]) {
  const type = tierType || plainType;
  const palette = beltPalette[type === "linked-belt" ? "linked" : tier] || gold;
  g.rotate(-0.38);
  g.scale(0.94, 0.94);
  if (type === "splitter" || type === "lane-splitter") {
    const width = type === "splitter" ? 28 : 18;
    tread(g, -width, -23, width, 46, palette);
    tread(g, 0, -23, width, 46, palette);
    panel(g, -width, -6, width * 2, 15, palette);
    box(g, -width + 4, -2, width * 2 - 8, 7, "#413c30");
    for (const x of [-width / 2, width / 2]) {
      line(
        g,
        [
          [x - 5, 3],
          [x, 0],
          [x + 5, 3],
        ],
        palette[0],
        2.5
      );
      arrow(g, x, 15, 0, palette[0], 0.62);
    }
  } else {
    tread(g, -19, -27, 38, 54, palette);
    if (type === "underground-belt" || type === "loader") {
      panel(g, -22, -28, 44, 28, palette, 4);
      shape(
        g,
        [
          [-20, -12],
          [-12, -18],
          [13, -18],
          [20, -12],
          [20, 3],
          [-20, 3],
        ],
        "#252826"
      );
      line(
        g,
        [
          [-11, -22],
          [11, -22],
        ],
        palette[0],
        2.5
      );
      if (type === "loader") {
        panel(g, -21, -18, 10, 22, steel);
        panel(g, 11, -18, 10, 22, steel);
        arrow(g, 0, -6, Math.PI, palette[0], 0.82);
      } else {
        for (const x of [-16, -8, 0, 8, 16])
          line(
            g,
            [
              [x - 2, -8],
              [x + 2, -12],
            ],
            palette[1],
            2
          );
      }
      arrow(g, 0, 14, 0, palette[0], 0.75);
    } else {
      const chevrons = tier === "turbo" ? [-18, -7, 4, 15] : tier === "express" ? [-13, 0, 13] : [-9, 11];
      for (const y of chevrons) {
        shape(
          g,
          [
            [-11, y + 4],
            [0, y - 4],
            [11, y + 4],
            [11, y + 8],
            [0, y + 1],
            [-11, y + 8],
          ],
          palette[0]
        );
      }
    }
  }
}

const arms = new Map([
  ["burner-inserter", wood],
  ["inserter", gold],
  ["long-handed-inserter", red],
  ["fast-inserter", blue],
  ["bulk-inserter", green],
  ["stack-inserter", white],
  ["filter-inserter", violet],
  ["stack-filter-inserter", white],
]);

function inserter(g, id, palette) {
  const long = id === "long-handed-inserter";
  const elbow = long ? [-16, -18] : [-7, -24];
  const wrist = long ? [20, -22] : [20, -13];
  ring(g, -12, 22, 19, 9, slate[2]);
  ring(g, -12, 18, 18, 8, slate[1]);
  panel(g, -23, 8, 22, 12, palette);
  beam(g, [[-12, 12], elbow, wrist], palette[2], 12);
  beam(g, [[-13, 10], elbow, wrist], palette[1], 9);
  line(
    g,
    [
      [-15, 7],
      [elbow[0] - 3, elbow[1] + 2],
      [wrist[0] - 3, wrist[1] - 2],
    ],
    palette[0],
    3
  );
  beam(
    g,
    [
      [-9, 9],
      [1, 1],
      [5, -14],
    ],
    steel[1],
    4
  );
  for (const [x, y] of [[-12, 11], elbow, wrist]) {
    ring(g, x, y, 6, 6, steel[1]);
    ring(g, x, y, 3, 3, palette[0]);
  }
  beam(g, [wrist, [wrist[0] + 1, wrist[1] + 13]], slate[1], 5);
  beam(
    g,
    [
      [15, wrist[1] + 21],
      [13, wrist[1] + 16],
      [18, wrist[1] + 12],
      [25, wrist[1] + 12],
      [29, wrist[1] + 16],
      [27, wrist[1] + 21],
    ],
    steel[0],
    4
  );
  if (id === "burner-inserter") ring(g, -20, 16, 3, 3, "#ffb758");
  if (id === "bulk-inserter" || id === "stack-inserter") panel(g, 11, wrist[1] + 6, 21, 6, palette);
}

function pipe(g, id) {
  if (id === "storage-tank") {
    panel(g, -19, 13, 7, 18, steel);
    panel(g, 12, 13, 7, 18, steel);
    panel(g, -26, -17, 52, 38, slate, 9);
    ring(g, 0, 19, 24, 6, slate[2]);
    panel(g, -23, -17, 46, 36, steel, 7);
    ring(g, 0, -17, 23, 10, steel[0]);
    ring(g, 1, -18, 9, 4.5, slate[1]);
    box(g, -5, -8, 10, 21, "#27383c");
    box(g, -3, 0, 6, 10, "#87d5d8", null, 0);
    for (const x of [-19, 18])
      line(
        g,
        [
          [x, -10],
          [x, 15],
        ],
        slate[1],
        2
      );
    return;
  }
  g.rotate(-0.39);
  const offshore = id === "offshore-pump";
  const pump = offshore || id === "pump";
  const buried = id === "pipe-to-ground";
  const palette = id === "infinity-pipe" ? violet : steel;
  panel(g, -28, -9, buried ? 33 : 57, 18, palette, 6);
  if (!buried) panel(g, 19, -12, 8, 24, steel, 3);
  if (buried) {
    panel(g, -1, -18, 11, 35, slate, 2);
    shape(
      g,
      [
        [4, -16],
        [22, -12],
        [28, 6],
        [14, 17],
        [4, 16],
      ],
      bronze[1]
    );
    for (const y of [-7, 0, 7])
      line(
        g,
        [
          [9, y - 5],
          [20, y + 1],
        ],
        "#292c28",
        2
      );
  } else if (pump) {
    panel(g, -16, -20, 33, 38, offshore ? blue : bronze, 4);
    panel(g, -12, -22, 26, 10, steel);
    ring(g, 0, -1, 10, 10, slate[1]);
    ring(g, 0, -1, 5, 5, offshore ? "#99dbff" : gold[0]);
    for (const x of [-12, 12]) ring(g, x, 13, 2, 2, steel[0]);
  } else {
    panel(g, -5, -11, 9, 22, palette, 3);
  }
  ring(g, -27, 0, 5, 12, palette[1]);
  ring(g, -27, 0, 3, 7, "#343b39");
}

function track(g, id) {
  if (id === "rail-support") {
    panel(g, -26, 20, 52, 10, slate);
    for (const x of [-18, 7]) panel(g, x, -11, 11, 34, white);
    beam(
      g,
      [
        [-13, -5],
        [13, 18],
      ],
      bronze[0],
      5
    );
    panel(g, -28, -21, 56, 13, bronze);
    line(
      g,
      [
        [-25, -18],
        [25, -18],
      ],
      gold[0],
      2
    );
    return;
  }
  const ramp = id === "rail-ramp";
  const elevated = id.startsWith("elevated-") || ramp;
  const curve = id.includes("curved");
  const diagonal = id.includes("diagonal");
  const bend = id.endsWith("-b") ? -1 : 1;
  g.rotate(diagonal ? -0.69 : -0.44);
  if (curve) g.scale(0.82, 0.82);
  if (diagonal) g.scale(0.93, 0.93);
  if (ramp) {
    shape(
      g,
      [
        [-22, -24],
        [22, -24],
        [20, 26],
        [-20, 26],
      ],
      bronze[1]
    );
    for (const x of [-20, 20])
      line(
        g,
        [
          [x, -22],
          [x * 0.9, 24],
        ],
        gold[0],
        3
      );
  } else if (elevated) {
    panel(g, -22, -22, 44, 48, bronze);
  }
  for (let y = -22; y <= 22; y += 11) {
    const offset = curve ? (bend * (y + 22) ** 2) / 185 : 0;
    const width = ramp ? 36 : 44;
    panel(g, -width / 2 + offset, y - 4, width, 8, elevated ? slate : wood);
  }
  for (const x of [-13, 13]) {
    const points = curve
      ? [
          [x, -26],
          [x + bend * 2, -8],
          [x + bend * 5, 9],
          [x + bend * 11, 26],
        ]
      : [
          [x, -27],
          [x, 27],
        ];
    beam(g, points, steel[1], 5);
    line(
      g,
      points.map(([a, b]) => [a - 1, b]),
      steel[0],
      1.8
    );
  }
}

function signalPost(g, id) {
  const stop = id === "train-stop";
  const chain = id === "rail-chain-signal";
  if (stop) g.scale(0.91, 0.91);
  panel(g, -20, 22, 40, 8, slate);
  beam(
    g,
    [
      [-7, 23],
      [-7, -23],
    ],
    steel[1],
    8
  );
  if (stop) {
    beam(
      g,
      [
        [-21, -23],
        [-7, -31],
        [19, -24],
      ],
      red[1],
      8
    );
    panel(g, -21, -22, 41, 15, red);
    line(
      g,
      [
        [-17, -14],
        [16, -14],
      ],
      "#ffdbb7",
      3
    );
    panel(g, 10, -8, 8, 27, slate);
    box(g, 1, 1, 17, 8, "#efd579");
  } else {
    panel(g, -19, -29, 32, chain ? 31 : 39, slate, 5);
    panel(g, 10, -24, 6, 16, bronze);
    ring(g, -4, -19, 6, 6, red[1]);
    ring(g, -4, -7, 6, 6, chain ? blue[0] : gold[0]);
    if (!chain) ring(g, -4, 5, 5, 5, green[0]);
  }
}

function rollingStock(g, id) {
  g.rotate(-0.56);
  const engine = id === "locomotive";
  const fluid = id === "fluid-wagon";
  const artillery = id === "artillery-wagon";
  if (artillery) g.scale(0.88, 0.88);
  panel(g, -29, 0, 58, 13, slate);
  panel(g, -33, 3, 8, 7, steel);
  panel(g, 25, 3, 8, 7, steel);
  for (const x of [-21, -12, 12, 21]) ring(g, x, 13, 5, 5, slate[1]);
  if (engine) {
    shape(
      g,
      [
        [-28, 0],
        [-21, -15],
        [-5, -20],
        [20, -20],
        [27, -11],
        [28, 7],
        [-26, 7],
      ],
      shade(g, -13, -20, -13, 8, red)
    );
    panel(g, -8, -18, 26, 8, slate);
    shape(
      g,
      [
        [-23, -12],
        [-13, -15],
        [-8, -9],
        [-26, -5],
      ],
      "#a7c6ca"
    );
    for (const x of [0, 6, 12])
      line(
        g,
        [
          [x, -7],
          [x + 1, 2],
        ],
        red[2],
        3
      );
    ring(g, -24, 1, 3, 3, gold[0]);
  } else if (fluid) {
    panel(g, -25, -14, 49, 21, steel, 8);
    ring(g, -25, -3, 5, 8, slate[1]);
    panel(g, -16, -15, 5, 23, bronze);
    panel(g, 11, -15, 5, 23, bronze);
    panel(g, -5, -18, 10, 7, slate);
    line(
      g,
      [
        [-9, -8],
        [9, -8],
      ],
      white[0],
      2.5
    );
  } else {
    const palette = id === "infinity-cargo-wagon" ? violet : bronze;
    panel(g, -29, -13, 58, 21, palette, 3);
    for (const x of [-23, -10, 3, 16]) panel(g, x, -11, 7, 18, slate);
    if (artillery) {
      panel(g, 3, -23, 22, 15, green);
      beam(
        g,
        [
          [15, -20],
          [-22, -24],
        ],
        steel[1],
        6
      );
      panel(g, -25, -29, 11, 9, slate);
    } else {
      line(
        g,
        [
          [-26, -10],
          [26, -10],
        ],
        palette[0],
        2
      );
    }
  }
}

function drone(g, id) {
  const pack = id.startsWith("personal-");
  const construction = id === "construction-robot";
  const palette = construction ? gold : id === "personal-roboport-mk2-equipment" ? blue : steel;
  if (pack) {
    panel(g, -21, -27, 42, 54, slate, 7);
    panel(g, -15, -21, 30, 42, palette, 4);
    for (const x of [-17, 17]) {
      panel(g, x - 6, -12, 12, 28, bronze);
      ring(g, x, 11, 3, 3, gold[0]);
    }
    box(g, -9, -13, 18, 17, "#282f31");
    line(
      g,
      [
        [-6, -6],
        [0, -10],
        [6, -6],
      ],
      "#d5f6df",
      2.8
    );
    return;
  }
  for (const x of [-23, 23]) {
    ring(g, x, -8, 10, 8, steel[2]);
    ring(g, x, -9, 7, 4, "#acc5c3");
    panel(g, x - 5, -6, 10, 15, slate);
    ring(g, x, 9, 4, 2, "#72cbdd");
  }
  shape(
    g,
    [
      [-22, -10],
      [-12, -18],
      [12, -18],
      [22, -10],
      [13, 12],
      [-13, 12],
    ],
    slate[2]
  );
  if (id === "flying-robot-frame") {
    for (const x of [-13, 5]) panel(g, x, -15, 8, 24, bronze);
    panel(g, -9, 1, 18, 7, steel);
  } else {
    shape(
      g,
      [
        [-15, -12],
        [-8, -21],
        [9, -21],
        [16, -12],
        [14, 4],
        [0, 9],
        [-14, 4],
      ],
      shade(g, -7, -22, 8, 7, palette)
    );
    box(g, -11, -11, 22, 8, "#273334");
    line(
      g,
      [
        [-6, -7],
        [6, -7],
      ],
      construction ? green[0] : blue[0],
      3
    );
    if (construction) {
      beam(
        g,
        [
          [-11, 6],
          [-10, 16],
          [-5, 23],
          [0, 20],
          [5, 23],
          [10, 16],
          [11, 6],
        ],
        steel[0],
        4
      );
    } else {
      panel(g, -10, 7, 20, 16, bronze);
      line(
        g,
        [
          [0, 10],
          [0, 20],
        ],
        bronze[0],
        3
      );
    }
  }
}

function roboport(g) {
  shape(
    g,
    [
      [-31, -18],
      [-20, -29],
      [19, -29],
      [31, -18],
      [31, 19],
      [20, 28],
      [-20, 28],
      [-31, 19],
    ],
    shade(g, -27, -24, 23, 28, bronze)
  );
  panel(g, -23, -22, 46, 42, slate, 8);
  for (const x of [-24, 24]) {
    for (const y of [-17, 17]) {
      ring(g, x, y, 8, 8, "#242625");
      ring(g, x, y, 5.5, 5.5, gold[1]);
      ring(g, x - 1, y - 2, 2, 2, gold[0], null);
    }
  }
  panel(g, -17, -19, 34, 32, steel, 5);
  box(g, -13, -15, 26, 24, "#323938");
  for (const y of [-10, -3, 4])
    line(
      g,
      [
        [-11, y],
        [11, y],
      ],
      slate[1],
      2.6
    );
  panel(g, -11, 14, 22, 8, slate);
  box(g, -6, 16, 12, 4, green[0], null, 1);
}

function utility(g, id) {
  if (id === "small-lamp") {
    panel(g, -25, 1, 50, 20, slate, 7);
    ring(g, 0, -4, 23, 20, steel[1]);
    const light = g.createRadialGradient(-6, -9, 2, 0, -4, 19);
    light.addColorStop(0, "#fffdeb");
    light.addColorStop(0.69, "#eeedba");
    light.addColorStop(1, "#aaa76c");
    ring(g, 0, -4, 17, 14, light);
    line(
      g,
      [
        [-8, -14],
        [-12, 2],
      ],
      "#faf8df",
      2.5
    );
    rivets(g, [
      [-20, 13],
      [20, 13],
    ]);
    return;
  }
  const small = id === "small-electric-pole";
  const station = id === "substation";
  const tall = id === "big-electric-pole";
  const wide = tall || station ? 21 : small ? 11 : 17;
  panel(g, -wide + 4, 21, (wide - 4) * 2, 7, slate);
  if (small) {
    beam(
      g,
      [
        [-3, 23],
        [2, -24],
      ],
      wood[1],
      7
    );
  } else {
    const spread = station ? 19 : tall ? 12 : 7;
    for (const x of [-spread, spread])
      beam(
        g,
        [
          [x, 24],
          [x * 0.45, -23],
        ],
        steel[1],
        5
      );
    beam(
      g,
      [
        [-spread * 0.9, 18],
        [spread * 0.65, 2],
        [-spread * 0.54, -10],
        [spread * 0.45, -23],
      ],
      steel[2],
      3
    );
    if (station) {
      panel(g, -14, -7, 28, 25, slate);
      for (const x of [-10, -3, 4]) panel(g, x, -9, 5, 21, steel);
    }
  }
  panel(g, -wide, -25, wide * 2, 7, small ? wood : steel);
  for (const x of small ? [-8, 8] : [-wide + 3, 0, wide - 3]) {
    panel(g, x - 3, -31, 6, 11, bronze, 2);
    line(
      g,
      [
        [x - 3, -28],
        [x + 3, -28],
      ],
      steel[0],
      1.5
    );
  }
}

const circuits = new Map([
  ["arithmetic-combinator", [blue, "+"]],
  ["constant-combinator", [red, "="]],
  ["decider-combinator", [green, ">"]],
  ["selector-combinator", [violet, "select"]],
  ["power-switch", [bronze, "switch"]],
  ["display-panel", [["#aedcd2", "#6b9d98", "#365a59"], "screen"]],
]);

function circuitDevice(g, [palette, symbol]) {
  const display = symbol === "screen";
  const w = display ? 56 : symbol === "=" ? 40 : 48;
  panel(g, -w / 2, -26, w, 53, bronze, 6);
  panel(g, -w / 2 + 4, -23, w - 8, 42, palette, 4);
  box(g, -w / 2 + 7, -17, w - 14, 31, "#263333", ink, 3);
  const glow = palette[0];
  if (symbol === "+") {
    line(
      g,
      [
        [-9, -1],
        [9, -1],
      ],
      glow,
      4.5
    );
    line(
      g,
      [
        [0, -10],
        [0, 8],
      ],
      glow,
      4.5
    );
  } else if (symbol === ">") {
    line(
      g,
      [
        [-7, -11],
        [7, -1],
        [-7, 9],
      ],
      glow,
      4.5
    );
  } else if (symbol === "=") {
    for (const y of [-6, 4])
      line(
        g,
        [
          [-7, y],
          [7, y],
        ],
        glow,
        3.5
      );
  } else if (symbol === "select") {
    line(
      g,
      [
        [-11, -9],
        [-3, -9],
        [6, 7],
        [11, 7],
      ],
      glow,
      3.5
    );
    line(
      g,
      [
        [-11, 7],
        [-3, 7],
        [6, -9],
        [11, -9],
      ],
      glow,
      3.5
    );
  } else if (symbol === "switch") {
    ring(g, -11, 3, 4, 4, steel[0]);
    ring(g, 11, 3, 4, 4, steel[0]);
    beam(
      g,
      [
        [-11, 3],
        [8, -10],
      ],
      gold[0],
      4
    );
  } else {
    line(
      g,
      [
        [-16, 5],
        [-9, 5],
        [-5, -6],
        [2, 8],
        [8, -3],
        [15, -3],
      ],
      glow,
      2.8
    );
  }
  ring(g, -8, 21, 3, 3, red[0]);
  ring(g, 8, 21, 3, 3, green[0]);
}

function speaker(g) {
  panel(g, -21, -29, 42, 57, bronze, 6);
  panel(g, -17, -25, 34, 46, slate, 5);
  ring(g, 0, -8, 13, 13, steel[0]);
  ring(g, 0, -8, 10, 10, "#595955");
  ring(g, 0, -8, 5, 5, "#292e2d");
  for (const y of [8, 14])
    line(
      g,
      [
        [-9, y],
        [9, y],
      ],
      "#b2a381",
      2.5
    );
  ring(g, 0, 23, 3, 3, green[0]);
}

const wires = new Map([
  ["red-wire", red],
  ["green-wire", green],
  ["copper-wire", bronze],
]);

function wire(g, palette) {
  g.rotate(-0.33);
  g.scale(0.86, 0.86);
  for (const x of [-7, -3, 1, 5]) {
    ring(g, x, 0, 19, 21, "transparent", ink);
    g.strokeStyle = palette[1];
    g.lineWidth = 3;
    g.stroke();
  }
  beam(
    g,
    [
      [-16, 17],
      [-24, 25],
      [-31, 24],
    ],
    palette[0],
    4
  );
  beam(
    g,
    [
      [17, -17],
      [25, -23],
      [30, -22],
    ],
    palette[0],
    4
  );
  line(
    g,
    [
      [-29, 24],
      [-32, 22],
    ],
    steel[0],
    2
  );
  line(
    g,
    [
      [29, -22],
      [32, -20],
    ],
    steel[0],
    2
  );
}

function deck(g, small) {
  const palette = small ? blue : white;
  shape(
    g,
    [
      [-31, 7],
      [-10, -9],
      [31, 3],
      [31, 13],
      [10, 30],
      [-31, 19],
    ],
    palette[2]
  );
  shape(
    g,
    [
      [-31, 7],
      [-10, -9],
      [31, 3],
      [10, 21],
    ],
    palette[1]
  );
  shape(
    g,
    [
      [-27, 6],
      [-11, -6],
      [27, 3],
      [10, 17],
    ],
    palette[0]
  );
  for (const x of [-22, -13, -4, 5, 14, 23]) {
    line(
      g,
      [
        [x, 10 + (x + 22) * 0.28],
        [x + 2, 19 + (x + 22) * 0.24],
      ],
      slate[1],
      2.6
    );
  }
  line(
    g,
    [
      [-26, 10],
      [9, 20],
      [28, 5],
    ],
    palette[0],
    1.5
  );
}

function spaceLogistics(g, id) {
  const foundation = id === "space-platform-foundation" || id === "ice-platform";
  if (foundation) {
    g.translate(0, -9);
    g.scale(0.93, 1.3);
    deck(g, id === "ice-platform");
    for (const x of [-19, -8, 3, 14])
      line(
        g,
        [
          [x, 10],
          [x + 11, 0],
        ],
        slate[1],
        2
      );
    return;
  }
  if (id === "cargo-bay") {
    deck(g, false);
    shape(
      g,
      [
        [-25, -15],
        [13, -8],
        [24, -21],
        [24, 8],
        [13, 22],
        [-25, 12],
      ],
      shade(g, -25, -10, 13, 21, white)
    );
    shape(
      g,
      [
        [-25, -15],
        [-13, -28],
        [24, -21],
        [13, -8],
      ],
      white[0]
    );
    shape(
      g,
      [
        [13, -8],
        [24, -21],
        [24, 8],
        [13, 22],
      ],
      white[2]
    );
    shape(
      g,
      [
        [-20, -12],
        [9, -6],
        [9, 17],
        [-20, 10],
      ],
      "#454e4e"
    );
    for (const x of [-16, -10, -4, 2])
      line(
        g,
        [
          [x, -8 + x * 0.16],
          [x, 12 + x * 0.2],
        ],
        slate[0],
        2.8
      );
    line(
      g,
      [
        [-22, 9],
        [9, 16],
      ],
      gold[1],
      3
    );
  } else if (id === "cargo-landing-pad") {
    shape(
      g,
      [
        [-30, -15],
        [-20, -24],
        [21, -24],
        [30, -14],
        [30, 14],
        [20, 25],
        [-22, 25],
        [-30, 15],
      ],
      shade(g, -28, -25, 28, 27, bronze)
    );
    panel(g, -24, -20, 48, 39, slate, 8);
    ring(g, 0, -1, 19, 15, "#444b46");
    ring(g, 0, -1, 15, 11, "#394646", gold[1]);
    arrow(g, 0, -3, Math.PI, gold[0], 0.9);
    rivets(g, [
      [-24, 15],
      [24, 15],
      [-23, -16],
      [23, -16],
    ]);
  } else {
    deck(g, false);
    panel(g, -28, -10, 11, 20, steel);
    panel(g, 17, -10, 11, 20, steel);
    shape(
      g,
      [
        [-21, -17],
        [-12, -27],
        [12, -27],
        [21, -17],
        [21, 9],
        [13, 17],
        [-14, 17],
        [-21, 9],
      ],
      shade(g, -15, -26, 16, 18, id === "space-platform-starter-pack" ? blue : white)
    );
    box(g, -14, -16, 28, 20, "#344447");
    if (id === "space-platform-starter-pack") {
      arrow(g, 0, -6, 0, blue[0], 1);
    } else {
      for (const x of [-9, -3, 3, 9])
        line(
          g,
          [
            [x, -12],
            [x, -1],
          ],
          "#86bed0",
          2.4
        );
    }
    box(g, -7, 10, 14, 4, gold[0], ink, 1);
  }
}

const pipes = new Set(["pipe", "pipe-to-ground", "pump", "offshore-pump", "storage-tank", "infinity-pipe"]);
const tracks =
  /^(?:rail|rail-ramp|rail-support|(?:elevated-)?(?:straight-rail|half-diagonal-rail|curved-rail-[ab])|legacy-(?:straight|curved)-rail|curved-rail)$/;
const signals = new Set(["train-stop", "rail-signal", "rail-chain-signal"]);
const trains = new Set([
  "cargo-wagon",
  "fluid-wagon",
  "artillery-wagon",
  "locomotive",
  "infinity-cargo-wagon",
]);
const drones = new Set([
  "construction-robot",
  "logistic-robot",
  "flying-robot-frame",
  "personal-roboport-equipment",
  "personal-roboport-mk2-equipment",
]);
const utilities = new Set([
  "small-lamp",
  "small-electric-pole",
  "medium-electric-pole",
  "big-electric-pole",
  "substation",
]);
const orbital = new Set([
  "cargo-bay",
  "cargo-landing-pad",
  "space-platform-hub",
  "space-platform-foundation",
  "space-platform-starter-pack",
  "ice-platform",
]);

export function logisticsIcon(g, id, _kind) {
  const chest = chests.get(id);
  const belt = beltNames.exec(id);
  const arm = arms.get(id);
  const circuit = circuits.get(id);
  const cable = wires.get(id);
  g.save();
  g.lineJoin = "round";
  g.lineCap = "round";
  let matched = true;
  if (chest) crate(g, chest);
  else if (belt) conveyor(g, belt);
  else if (arm) inserter(g, id, arm);
  else if (pipes.has(id)) pipe(g, id);
  else if (tracks.test(id)) track(g, id);
  else if (signals.has(id)) signalPost(g, id);
  else if (trains.has(id)) rollingStock(g, id);
  else if (drones.has(id)) drone(g, id);
  else if (id === "roboport") roboport(g);
  else if (utilities.has(id)) utility(g, id);
  else if (circuit) circuitDevice(g, circuit);
  else if (id === "programmable-speaker") speaker(g);
  else if (cable) wire(g, cable);
  else if (orbital.has(id)) spaceLogistics(g, id);
  else matched = false;
  g.restore();
  return matched;
}
