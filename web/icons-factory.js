const edge = "#181817";
const steel = ["#d1d3c5", "#858e89", "#424b4a"];
const iron = ["#a5a39a", "#656760", "#343735"];
const bronze = ["#e1b27d", "#a36139", "#54382a"];
const brass = ["#eedb94", "#bb9451", "#665034"];
const copper = ["#f0b676", "#b9683c", "#61372a"];
const blue = ["#a3c9d0", "#548498", "#2f495c"];
const green = ["#b7c889", "#728850", "#3b4c37"];
const purple = ["#c7b0e7", "#7e64ad", "#433b66"];
const red = ["#eca18a", "#ad5141", "#633939"];
const cream = ["#e6d0a9", "#aa987e", "#60554e"];
const ember = ["#ffe19d", "#ef9b47", "#b54b26"];
const cyan = ["#e8ffea", "#6be4db", "#297e90"];
const yellow = "#edb85a";

function gradient(g, a, b, colors, horizontal = false) {
  const paint = horizontal ? g.createLinearGradient(a, 0, b, 0) : g.createLinearGradient(0, a, 0, b);
  paint.addColorStop(0, colors[0]);
  paint.addColorStop(0.46, colors[1]);
  paint.addColorStop(1, colors[2]);
  return paint;
}

function outline(g, paint, stroke = edge, width = 2.35) {
  if (paint) {
    g.fillStyle = paint;
    g.fill();
  }
  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = width;
    g.stroke();
  }
}

function poly(g, points, paint, stroke = edge, width = 2.35) {
  g.beginPath();
  g.moveTo(...points[0]);
  for (const p of points.slice(1)) g.lineTo(...p);
  g.closePath();
  outline(g, paint, stroke, width);
}

function line(g, points, color, width) {
  g.beginPath();
  g.moveTo(...points[0]);
  for (const p of points.slice(1)) g.lineTo(...p);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.stroke();
}

function cable(g, points, color, width = 5) {
  line(g, points, edge, width + 3.2);
  line(g, points, color, width);
  line(g, points, "#fff3", width * 0.28);
}

function oval(g, x, y, rx, ry, paint, stroke = edge, width = 2.35) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  outline(g, paint, stroke, width);
}

function panel(g, x, y, w, h, colors, bevel = 3) {
  const r = x + w,
    b = y + h;
  poly(
    g,
    [
      [x + bevel, y],
      [r - bevel, y],
      [r, y + bevel],
      [r, b - bevel],
      [r - bevel, b],
      [x + bevel, b],
      [x, b - bevel],
      [x, y + bevel],
    ],
    gradient(g, y, b, colors)
  );
  line(
    g,
    [
      [x + 1.7, y + bevel + 1],
      [x + bevel + 1, y + 1.7],
      [r - bevel - 1, y + 1.7],
    ],
    "#fff5",
    1.15
  );
}

function base(g, width = 56, y = 23, colors = iron) {
  oval(g, 0, y + 5, width / 2 + 2, 4, "#0c0b0a69", null);
  panel(g, -width / 2, y, width, 7, colors);
  for (const x of [-width / 2 + 6, width / 2 - 6]) oval(g, x, y + 3.5, 1.7, 1.5, "#242522", null);
}

function hatch(g, x, y, w, h, screen = "#293333") {
  panel(g, x, y, w, h, iron);
  poly(
    g,
    [
      [x + 3, y + 3],
      [x + w - 3, y + 3],
      [x + w - 3, y + h - 3],
      [x + 3, y + h - 3],
    ],
    screen,
    edge,
    1.4
  );
}

function rivets(g, points) {
  for (const [x, y] of points) oval(g, x, y, 1.7, 1.7, "#cebfa4", "#3b372e", 1.1);
}

function lamp(g, x, y, color = "#8af698") {
  oval(g, x, y, 3.2, 3.2, color, "#262422", 1.8);
  oval(g, x - 0.8, y - 0.8, 1.1, 1.1, "#fffc", null);
}

function arc(g, x, y, r, a, b, color, width) {
  g.beginPath();
  g.arc(x, y, r, a, b);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.stroke();
}

function gear(g, x, y, r, colors = steel, teeth = 8) {
  const points = [];
  for (let i = 0; i < teeth * 4; i++) {
    const a = (i * Math.PI) / (teeth * 2);
    const radius = i % 4 === 0 || i % 4 === 3 ? r * 0.79 : r;
    points.push([x + Math.cos(a) * radius, y + Math.sin(a) * radius]);
  }
  poly(g, points, gradient(g, y - r, y + r, colors));
  oval(g, x, y, r * 0.43, r * 0.43, "#2c2e2a", edge, 1.6);
  arc(g, x, y, r * 0.59, 3.4, 5.2, "#fff7", 1.45);
}

function rotor(g, x, y, r, colors = steel, hub = "#456d7a") {
  oval(g, x, y, r, r, gradient(g, y - r, y + r, colors));
  oval(g, x, y, r * 0.78, r * 0.78, "#272e2f", "#0d1314", 1.45);
  g.save();
  g.translate(x, y);
  for (let i = 0; i < 6; i++) {
    poly(
      g,
      [
        [0, 0],
        [-r * 0.15, -r * 0.67],
        [r * 0.28, -r * 0.6],
        [r * 0.32, -r * 0.28],
      ],
      colors[1],
      edge,
      1.1
    );
    g.rotate(Math.PI / 3);
  }
  g.restore();
  oval(g, x, y, r * 0.29, r * 0.29, hub, edge, 1.5);
  arc(g, x, y, r * 0.9, 3.5, 5.2, "#fff6", 1.35);
}

function cylinder(g, x, y, w, h, colors, cap = 5) {
  poly(
    g,
    [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x + w - 4, y + h + 3],
      [x + 4, y + h + 3],
      [x, y + h],
    ],
    gradient(g, x, x + w, colors, true)
  );
  oval(g, x + w / 2, y, w / 2, cap, colors[1]);
  line(
    g,
    [
      [x + 3, y + cap + 2],
      [x + 3, y + h - 3],
    ],
    "#fff5",
    1.65
  );
}

function flame(g, x, y, scale = 1) {
  g.save();
  g.translate(x, y);
  g.scale(scale, scale);
  g.beginPath();
  g.moveTo(-11, 6);
  g.quadraticCurveTo(-12, 0, -7, -6);
  g.quadraticCurveTo(-8, 0, -3, -2);
  g.quadraticCurveTo(0, -8, -1, -15);
  g.quadraticCurveTo(8, -10, 7, -3);
  g.quadraticCurveTo(12, -4, 11, 5);
  g.quadraticCurveTo(9, 13, 1, 13);
  g.quadraticCurveTo(-9, 13, -11, 6);
  g.closePath();
  outline(g, gradient(g, 13, -14, ember), "#693220", 1.9);
  g.beginPath();
  g.moveTo(-4, 7);
  g.quadraticCurveTo(-6, 3, 1, -3);
  g.quadraticCurveTo(0, 2, 5, 3);
  g.quadraticCurveTo(8, 11, 1, 11);
  g.quadraticCurveTo(-3, 11, -4, 7);
  g.fillStyle = "#ffe497";
  g.fill();
  g.restore();
}

function bolt(g, x, y, scale, color = "#ffe481") {
  g.save();
  g.translate(x, y);
  g.scale(scale, scale);
  poly(
    g,
    [
      [2, -15],
      [-10, 2],
      [-1, 2],
      [-4, 14],
      [10, -4],
      [1, -4],
    ],
    color,
    "#573c28",
    2
  );
  g.restore();
}

function boiler(g, hot) {
  base(g);
  cable(
    g,
    [
      [-28, 12],
      [-28, -4],
      [-19, -12],
    ],
    hot ? "#c67c47" : "#878f89",
    7
  );
  cable(
    g,
    [
      [16, -18],
      [21, -24],
      [28, -24],
      [28, 7],
    ],
    hot ? "#d1965b" : "#9ba5a0",
    7
  );
  panel(g, -22, -17, 44, 43, hot ? bronze : iron, 6);
  panel(g, -19, -25, 38, 11, hot ? brass : steel);
  hatch(g, -15, -12, 30, 31, hot ? "#623423" : "#41332b");
  if (hot) {
    for (const x of [-7, 0, 7]) {
      line(
        g,
        [
          [x - 2, 12],
          [x + 2, -5],
        ],
        "#ecad61",
        3
      );
    }
  } else {
    flame(g, 1, 4, 0.79);
  }
  rivets(g, [
    [-17, 22],
    [17, 22],
  ]);
  for (const x of [-24, 24]) panel(g, x - 3, 14, 6, 10, hot ? brass : steel, 1.5);
}

function steamMachine(g, type) {
  const turbine = type === "steam-turbine";
  const burner = type === "burner-generator";
  const colors = turbine ? green : burner ? bronze : steel;
  base(g, 59);
  panel(g, -28, -12, 50, 37, colors, 6);
  panel(g, -18, -20, 35, 10, colors);
  for (const x of [-12, -3, 6]) panel(g, x, -13, 5, 37, colors, 1.8);
  if (burner) {
    cylinder(g, -26, -23, 9, 17, iron, 3.3);
    hatch(g, -25, -2, 22, 22, "#42312a");
    flame(g, -14, 8, 0.55);
  } else {
    cable(
      g,
      [
        [-28, -7],
        [-28, -7],
        [-28, -23],
        [-22, -23],
      ],
      colors[0],
      5
    );
  }
  rotor(g, 15, 3, turbine ? 17 : 15, colors, turbine ? "#b9d783" : "#ccb483");
  lamp(g, -14, 26, burner ? "#ffad55" : "#a5e1df");
}

function solarPanel(g) {
  base(g, 47, 24, steel);
  panel(g, -10, 10, 20, 16, iron);
  poly(
    g,
    [
      [-20, -25],
      [19, -25],
      [32, 19],
      [-32, 19],
    ],
    gradient(g, -25, 19, steel)
  );
  const pane = gradient(g, -22, 15, ["#648ca9", "#335981", "#283858"]);
  poly(
    g,
    [
      [-17, -21],
      [16, -21],
      [26, 14],
      [-26, 14],
    ],
    pane,
    edge,
    1.8
  );
  for (const t of [0.25, 0.5, 0.75]) {
    line(
      g,
      [
        [-17 + 33 * t, -21],
        [-26 + 52 * t, 14],
      ],
      "#aac5cd",
      1.65
    );
    line(
      g,
      [
        [-17 - 9 * t, -21 + 35 * t],
        [16 + 10 * t, -21 + 35 * t],
      ],
      "#aac5cd",
      1.65
    );
  }
  line(
    g,
    [
      [-16, -19],
      [13, -19],
      [22, 12],
    ],
    "#d5eeff",
    1.25
  );
}

function accumulator(g) {
  base(g, 52);
  for (const x of [-23, 7]) {
    cylinder(g, x, -21, 16, 39, steel, 4.5);
    cable(
      g,
      [
        [x + 8, -21],
        [x + 8, -28],
      ],
      x < 0 ? "#df7460" : "#76c9bd",
      6
    );
  }
  panel(g, -17, -15, 34, 38, blue, 5);
  hatch(g, -13, -11, 26, 30, "#293d3d");
  bolt(g, 0, 4, 0.87);
}

function heatPipe(g) {
  g.rotate(-0.49);
  panel(g, -30, -9, 60, 19, bronze, 4);
  line(
    g,
    [
      [-27, -3],
      [27, -3],
    ],
    "#ed9f55",
    4
  );
  for (const x of [-27, -12, 9, 24]) panel(g, x - 2, -12, 7, 25, brass);
  for (const x of [-15, 13]) {
    panel(g, x - 4, -16, 8, 6, iron, 1.2);
    panel(g, x - 4, 11, 8, 6, iron, 1.2);
  }
}

function reactor(g, type) {
  const fusion = type === "fusion-reactor";
  const heating = type === "heating-tower";
  const colors = fusion ? blue : heating ? bronze : steel;
  const power = fusion ? "#89fff7" : heating ? "#ffab54" : "#bbef82";
  base(g, 58);
  for (const x of [-25, 25]) {
    cable(
      g,
      [
        [x, -18],
        [x, -1],
        [x * 0.67, 7],
      ],
      colors[0],
      8
    );
    panel(g, x - 5, 8, 10, 12, colors);
  }
  cylinder(g, -19, -14, 38, 35, colors, 8);
  panel(g, -15, -23, 30, 12, colors, 3.5);
  if (heating) {
    panel(g, -11, -29, 22, 8, iron);
    hatch(g, -12, -11, 24, 25, "#522e22");
    flame(g, 0, 0.5, 0.66);
  } else {
    oval(g, 0, -1, 15, 16, gradient(g, -17, 13, fusion ? cyan : green));
    oval(g, 0, -1, 10, 11, "#26363a");
    for (const x of [-6, 0, 6])
      line(
        g,
        [
          [x, -7],
          [x, 6],
        ],
        power,
        2.75
      );
    line(
      g,
      [
        [-10, 16],
        [10, 16],
      ],
      power,
      2.3
    );
  }
}

function fusionGenerator(g) {
  base(g, 57);
  for (const x of [-22, 22]) {
    panel(g, x - 7, -19, 14, 44, blue, 4);
    cable(
      g,
      [
        [x, -20],
        [x, -26],
        [x / 2, -26],
        [x / 2, -18],
      ],
      "#9ec4d8",
      5
    );
    for (const y of [-12, -1, 10])
      line(
        g,
        [
          [x - 5, y],
          [x + 5, y],
        ],
        "#7ff8f3",
        2.7
      );
  }
  rotor(g, 0, 3, 21, blue, "#a1fff1");
  lamp(g, 20, 25, "#b5f8e4");
}

function lightning(g, collector) {
  base(g, collector ? 54 : 44);
  panel(g, -11, 2, 22, 22, steel);
  if (collector) {
    cable(
      g,
      [
        [-26, -17],
        [-21, -2],
        [-15, 7],
        [0, 10],
        [15, 7],
        [21, -2],
        [26, -17],
      ],
      "#d9b477",
      6
    );
    for (const x of [-25, 25]) oval(g, x, -17, 6, 6, "#89dad6");
  }
  cable(
    g,
    [
      [0, 12],
      [0, -27],
    ],
    "#ceb47a",
    collector ? 6 : 8
  );
  for (const y of [-15, -6, 3]) panel(g, -7, y, 14, 5, collector ? brass : blue, 1.6);
  bolt(g, 8, -21, 0.69, "#fff0a4");
}

function furnace(g, type) {
  const stone = type === "stone-furnace";
  const electric = type === "electric-furnace";
  const colors = stone ? cream : electric ? red : steel;
  base(g, 53, stone ? 22 : 23, stone ? cream : iron);
  if (stone) {
    poly(
      g,
      [
        [-27, 23],
        [-25, -6],
        [-16, -21],
        [-5, -27],
        [9, -27],
        [21, -16],
        [27, -4],
        [27, 23],
      ],
      gradient(g, -26, 23, cream)
    );
    line(
      g,
      [
        [-24, -7],
        [-17, -2],
        [-11, -4],
        [-5, -16],
        [-7, -24],
      ],
      "#59504a",
      2
    );
    line(
      g,
      [
        [11, -24],
        [9, -14],
        [20, -8],
        [24, -10],
      ],
      "#59504a",
      2
    );
    line(
      g,
      [
        [-25, 10],
        [-19, 9],
        [-17, 2],
        [-20, -5],
      ],
      "#61514c",
      2
    );
    line(
      g,
      [
        [26, 10],
        [20, 8],
        [16, -1],
        [20, -8],
      ],
      "#61514c",
      2
    );
  } else {
    cylinder(g, -21, -25, 12, 18, electric ? red : iron, 3.8);
    panel(g, -26, -19, 52, 44, colors, 5);
    panel(g, -27, -19, 54, 8, electric ? steel : bronze);
    for (const x of [-21, 21]) {
      for (const y of [-4, 3, 10])
        line(
          g,
          [
            [x - 2, y],
            [x + 2, y],
          ],
          "#2e2724",
          2.6
        );
    }
    rivets(g, [
      [-21, 20],
      [21, 20],
    ]);
  }
  g.beginPath();
  g.moveTo(-15, 24);
  g.lineTo(-15, 5);
  g.quadraticCurveTo(-14, -8, 0, -9);
  g.quadraticCurveTo(14, -8, 15, 5);
  g.lineTo(15, 24);
  g.closePath();
  outline(g, "#3f2421", edge, 2.9);
  if (electric) {
    for (const y of [0, 7, 14])
      line(
        g,
        [
          [-10, y],
          [10, y],
        ],
        "#f69b58",
        2.8
      );
    lamp(g, 18, -14, "#98ef90");
  } else {
    flame(g, 0, 10, 0.89);
  }
}

function assembler(g, level) {
  const colors = [cream, blue, green][level - 1];
  base(g, 57);
  panel(g, -26, -23, 52, 49, colors, 6);
  panel(g, -21, -17, 42, 34, iron, 4);
  panel(g, -16, -14, 32, 26, ["#626a62", "#44483e", "#2a2925"], 3.5);
  gear(g, -7, -4, 11, level === 1 ? brass : steel);
  gear(g, 9, 5, 7.5, level === 3 ? brass : bronze);
  panel(g, 19, -13, 8, 27, colors, 2);
  cable(
    g,
    [
      [-24, 14],
      [-24, -9],
      [-19, -18],
    ],
    level === 3 ? "#cc8e46" : colors[0],
    4.4
  );
  for (let i = 0; i < level; i++) panel(g, -17 + 8 * i, 19, 4, 5, brass, 1);
  lamp(g, 14, 21, level > 1 ? "#9dec9f" : "#e2aa5b");
  rivets(g, [
    [-20, -20],
    [19, -20],
  ]);
}

function drill(g, type) {
  const burner = type === "burner-mining-drill";
  const big = type === "big-mining-drill";
  const colors = burner ? bronze : big ? brass : blue;
  const x = burner ? -2 : 4,
    width = big ? 22 : 17;
  base(g, big ? 59 : 52);
  cable(
    g,
    [
      [-25, 23],
      [-23, -18],
      [-12, -23],
      [18, -23],
      [25, -16],
      [26, 23],
    ],
    colors[1],
    big ? 8 : 5
  );
  if (burner) {
    cylinder(g, -26, -22, 10, 21, iron, 3.5);
    hatch(g, -25, 4, 17, 17, "#47291c");
    flame(g, -17, 12, 0.42);
  } else {
    panel(g, -26, -8, 11, 28, colors);
    panel(g, -27, -6, 12, 7, steel);
  }
  panel(g, x - width / 2, -28, width, 20, colors, 4);
  poly(
    g,
    [
      [x - width / 2 - 1, -8],
      [x + width / 2 + 1, -8],
      [x + width / 2 - 2, 7],
      [x, 23],
      [x - width / 2 + 2, 7],
    ],
    gradient(g, x - 10, x + 10, steel, true)
  );
  for (const [y, inset] of [
    [-5, 0],
    [3, 1.5],
    [11, 4.4],
  ]) {
    line(
      g,
      [
        [x - width / 2 + inset, y + 3],
        [x + width / 2 - inset, y - 1],
      ],
      "#403932",
      2.9
    );
  }
  panel(g, 15, 15, 13, 10, big ? brass : steel, 2);
  lamp(g, 20, -12, burner ? "#f8a45b" : "#cdf6a2");
}

function pumpjack(g) {
  base(g, 55);
  cable(
    g,
    [
      [-15, 24],
      [-5, -13],
      [9, -13],
      [22, 24],
    ],
    "#bd8652",
    6
  );
  line(
    g,
    [
      [-12, 14],
      [18, 14],
    ],
    "#51402f",
    4.5
  );
  cable(
    g,
    [
      [-23, -10],
      [-23, 21],
    ],
    "#aeb7a7",
    3.9
  );
  poly(
    g,
    [
      [-31, -12],
      [-27, -23],
      [-18, -25],
      [-13, -17],
      [24, -24],
      [28, -17],
      [-13, -8],
      [-21, -5],
    ],
    gradient(g, -24, -6, bronze)
  );
  panel(g, 14, -7, 14, 18, brass);
  cable(
    g,
    [
      [20, -4],
      [12, -14],
    ],
    "#c5b08a",
    4.4
  );
  oval(g, 2, -15, 4.4, 4.4, "#d9be8e");
  panel(g, -29, 17, 13, 11, iron);
}

function refinery(g) {
  base(g, 57);
  cable(
    g,
    [
      [-23, -5],
      [-23, -21],
      [18, -21],
      [18, -8],
    ],
    "#bd8e60",
    5
  );
  cylinder(g, -26, -8, 17, 29, bronze, 4.5);
  cylinder(g, -8, -22, 17, 43, steel);
  cylinder(g, 12, -12, 14, 33, bronze, 4);
  for (const y of [-23, -14, -4, 6, 16])
    line(
      g,
      [
        [-10, y],
        [10, y],
      ],
      "#514537",
      3.65
    );
  cable(
    g,
    [
      [-20, 9],
      [-6, 9],
      [1, 15],
      [22, 15],
      [22, 2],
    ],
    "#e0b577",
    4.5
  );
  panel(g, -7, -30, 15, 7, brass);
  lamp(g, -18, 15, "#ee973f");
}

function chemical(g, cold) {
  const colors = cold ? blue : bronze;
  base(g, 56);
  cable(
    g,
    [
      [-21, 13],
      [-27, 6],
      [-27, -13],
      [-16, -21],
      [12, -21],
      [25, -12],
      [25, 16],
    ],
    cold ? "#98d4d8" : "#b98154",
    5.7
  );
  panel(g, -21, -14, 42, 40, colors, 6);
  for (const x of [-15, 5]) {
    cylinder(g, x, -18, 13, 33, cold ? blue : steel);
    hatch(g, x + 1, -10, 11, 22, cold ? "#84e0ec" : "#e1a358");
    panel(g, x - 2, 11, 17, 6, colors, 2);
  }
  if (cold) {
    rotor(g, 0, 12, 12, steel, "#bcf6f1");
    lamp(g, 19, -20, "#d0fcf8");
  } else {
    panel(g, -10, 16, 20, 9, bronze);
    lamp(g, 0, 20, "#a2efa1");
  }
}

function laboratory(g, bio) {
  base(g, 56, 22, bio ? green : steel);
  const colors = bio ? ["#e0efb3", "#88ad55", "#455d39"] : ["#e2f2fa", "#76bed8", "#37546c"];
  g.beginPath();
  g.moveTo(-26, 19);
  g.bezierCurveTo(-27, -11, -18, -26, 0, -28);
  g.bezierCurveTo(18, -26, 27, -11, 26, 19);
  g.closePath();
  outline(g, gradient(g, -26, 19, colors));
  if (bio) {
    poly(
      g,
      [
        [-16, 13],
        [-19, 3],
        [-10, -1],
        [-5, -15],
        [4, -21],
        [5, -10],
        [14, -10],
        [15, -1],
        [21, 5],
        [18, 14],
      ],
      "#5e864d",
      "#435938",
      1.5
    );
    cable(
      g,
      [
        [-19, 14],
        [-6, 8],
        [-4, -2],
        [9, -9],
        [10, -18],
      ],
      "#bdf0a2",
      3.3
    );
    lamp(g, 10, 3, "#cde98b");
  } else {
    line(
      g,
      [
        [-18, 6],
        [-15, -6],
        [-5, -16],
        [2, -17],
      ],
      "#ecf7f5ad",
      2.2
    );
    line(
      g,
      [
        [3, -22],
        [10, -10],
        [12, 17],
      ],
      "#d6edef",
      1.9
    );
    line(
      g,
      [
        [-24, 1],
        [-12, 6],
        [11, 7],
        [23, 0],
      ],
      "#d6edef",
      1.8
    );
    oval(g, -4, 8, 5, 5, "#e3ad72", "#53504d", 1.55);
  }
  panel(g, -27, 13, 54, 11, bio ? green : blue, 4);
  rivets(g, [
    [-18, 18],
    [18, 18],
  ]);
  lamp(g, 0, 18, bio ? "#f7bd73" : "#c9f8ff");
}

function beacon(g) {
  base(g, 49);
  for (const x of [-18, 18]) {
    cable(
      g,
      [
        [x, 23],
        [x / 2, 4],
        [0, -7],
      ],
      "#a9a092",
      6.2
    );
  }
  panel(g, -8, -10, 16, 33, blue);
  for (const y of [-3, 5, 13])
    line(
      g,
      [
        [-6, y],
        [6, y],
      ],
      "#70dbdb",
      2.6
    );
  oval(g, 0, -13, 8, 7, gradient(g, -19, -6, cyan));
  for (const r of [13, 20]) {
    arc(g, 0, -10, r, 3.55, 5.87, edge, 5.8);
    arc(g, 0, -10, r, 3.55, 5.87, r === 13 ? "#a7f2db" : "#5caead", 3.3);
  }
  lamp(g, 0, 26, "#caffdb");
}

function centrifuge(g) {
  base(g, 58);
  panel(g, -22, -14, 43, 38, green, 6);
  cylinder(g, -15, -18, 30, 34, steel, 8.5);
  oval(g, 0, -18, 13, 6.5, "#b8e887");
  oval(g, 0, -18, 6, 3, "#4a6d38", "#3b5025", 1.65);
  for (const x of [-14, 14]) {
    cable(
      g,
      [
        [x, -13],
        [x * 1.6, -4],
        [x * 1.85, 10],
        [x, 18],
      ],
      "#c9e796",
      4.8
    );
  }
  hatch(g, -11, 8, 22, 13, "#89aa56");
  lamp(g, 18, 23, "#d4f989");
}

function biochamber(g, captive) {
  base(g, 56, 23, green);
  for (const x of [-22, 22]) {
    cable(
      g,
      [
        [x, 21],
        [x * 1.2, 5],
        [x * 0.86, -12],
        [x * 0.63, -12],
      ],
      "#9a9d52",
      6.8
    );
  }
  const colors = captive ? ["#e8be95", "#ac694c", "#583b36"] : ["#d8eaa6", "#9bb765", "#415f42"];
  oval(g, 0, 1, 20, 25, gradient(g, -24, 26, colors));
  panel(g, -8, -28, 16, 9, captive ? bronze : green);
  oval(g, 0, 4, 12, 15, captive ? "#7d493b" : "#46664f");
  if (captive) {
    oval(g, 0, 7, 6.5, 7, "#da9d62");
    for (const x of [-7, 7])
      cable(
        g,
        [
          [x, -10],
          [x * 0.72, 7],
          [x, 16],
        ],
        "#c5b4a2",
        3
      );
  } else {
    poly(
      g,
      [
        [-6, 11],
        [-7, 3],
        [1, -6],
        [7, -8],
        [8, 2],
        [3, 9],
      ],
      "#bde77e",
      "#3d5840",
      1.4
    );
    line(
      g,
      [
        [-6, 12],
        [4, -3],
      ],
      "#406950",
      2
    );
  }
  lamp(g, 0, 24, captive ? "#ffd698" : "#c2ff89");
}

function foundry(g) {
  base(g, 58);
  cylinder(g, -23, -23, 12, 36, bronze, 4.5);
  cylinder(g, 13, -17, 11, 33, iron, 4);
  cable(
    g,
    [
      [-16, 1],
      [-28, 1],
      [-28, 14],
      [-22, 17],
    ],
    "#c58651",
    6
  );
  poly(
    g,
    [
      [-15, -16],
      [14, -16],
      [23, 3],
      [16, 25],
      [-20, 25],
      [-24, 3],
    ],
    gradient(g, -17, 25, bronze)
  );
  oval(g, -1, -15, 16, 6, "#c39168");
  poly(
    g,
    [
      [-15, 5],
      [15, 5],
      [10, 16],
      [1, 16],
      [-4, 26],
      [-12, 26],
      [-6, 15],
      [-12, 14],
    ],
    gradient(g, 5, 26, ember),
    "#512924",
    2
  );
  for (const x of [-19, 19]) panel(g, x - 3, 5, 6, 14, steel, 1.5);
  rivets(g, [
    [-12, -3],
    [11, -3],
  ]);
}

function electromagnetic(g) {
  base(g, 58);
  panel(g, -18, -14, 36, 37, blue, 6);
  for (const x of [-24, 24]) {
    cylinder(g, x - 8, -17, 16, 38, purple, 4.5);
    for (const y of [-11, -3, 5, 13])
      line(
        g,
        [
          [x - 7, y],
          [x + 7, y],
        ],
        "#c896dd",
        2.5
      );
    panel(g, x - 8, -22, 16, 6, steel, 2);
  }
  oval(g, 0, 0, 13, 16, "#38324b");
  bolt(g, 0, -1, 0.78, "#b6ecff");
  cable(
    g,
    [
      [-21, 21],
      [-13, 26],
      [13, 26],
      [21, 21],
    ],
    "#a779c1",
    4
  );
}

function agriculture(g) {
  base(g, 55);
  panel(g, -25, 13, 49, 14, green);
  cable(
    g,
    [
      [-16, 18],
      [-16, -21],
      [-7, -26],
      [15, -26],
      [24, -17],
    ],
    "#a29d62",
    7
  );
  for (const y of [-14, -4, 6])
    line(
      g,
      [
        [-22, y],
        [-11, y],
      ],
      "#c4b476",
      2.7
    );
  cable(
    g,
    [
      [20, -21],
      [20, -7],
    ],
    "#cbc097",
    4
  );
  poly(
    g,
    [
      [10, -8],
      [28, -8],
      [30, 1],
      [24, 8],
      [15, 8],
      [10, 3],
    ],
    gradient(g, -8, 8, brass)
  );
  cable(
    g,
    [
      [6, 24],
      [6, 10],
      [9, 4],
    ],
    "#a4d367",
    3.4
  );
  poly(
    g,
    [
      [7, 14],
      [-2, 12],
      [-9, 2],
      [1, 3],
    ],
    "#81b75a",
    "#384b31",
    1.9
  );
  poly(
    g,
    [
      [7, 18],
      [17, 10],
      [25, 10],
      [20, 18],
      [11, 21],
    ],
    "#a2c970",
    "#384b31",
    1.9
  );
}

function jaws(g, recycler) {
  const colors = recycler ? green : brass;
  base(g, 57);
  panel(g, -28, -14, 56, 39, colors, 6);
  poly(
    g,
    [
      [-27, -16],
      [-21, -25],
      [21, -25],
      [27, -16],
      [19, 14],
      [-19, 14],
    ],
    gradient(g, -25, 14, colors)
  );
  poly(
    g,
    [
      [-20, -17],
      [20, -17],
      [12, 11],
      [-12, 11],
    ],
    "#282927"
  );
  if (recycler) {
    poly(
      g,
      [
        [-20, -11],
        [-5, -7],
        [-4, -1],
        [0, -4],
        [5, 0],
        [1, 7],
        [-13, 9],
      ],
      gradient(g, -11, 9, steel)
    );
    poly(
      g,
      [
        [20, -14],
        [11, 9],
        [5, 9],
        [9, 2],
        [4, 0],
        [6, -5],
      ],
      gradient(g, -14, 9, bronze)
    );
  } else {
    gear(g, -9, -4, 12, steel, 6);
    gear(g, 9, 1, 11, steel, 6);
  }
  panel(g, -22, 13, 44, 10, iron);
  for (const x of [-17, -7, 3, 13])
    line(
      g,
      [
        [x, 20],
        [x + 3, 16],
      ],
      yellow,
      2.7
    );
  lamp(g, 21, -18, recycler ? "#b9f49e" : "#ffae66");
}

function asteroidCollector(g) {
  base(g, 52);
  panel(g, -23, 4, 46, 22, blue, 5);
  oval(g, 0, 7, 15, 11, gradient(g, -4, 19, steel));
  oval(g, 0, 6, 9, 6, "#35404a");
  for (const x of [-1, 1]) {
    cable(
      g,
      [
        [x * 18, 11],
        [x * 25, -4],
        [x * 20, -16],
        [x * 9, -20],
      ],
      "#bcb6a3",
      6
    );
    poly(
      g,
      [
        [x * 17, -22],
        [x * 8, -25],
        [x * 3, -20],
        [x * 7, -13],
        [x * 13, -16],
      ],
      gradient(g, -25, -13, steel)
    );
    oval(g, x * 24, -4, 4.4, 4.4, "#6ba4a8");
  }
  poly(
    g,
    [
      [-5, -12],
      [-5, -5],
      [3, -3],
      [7, -8],
      [3, -14],
    ],
    gradient(g, -14, -3, cream)
  );
  lamp(g, 0, 20, "#a6ebe1");
}

function rocketSilo(g) {
  oval(g, 0, 23, 30.5, 8, "#6c6e66");
  oval(g, 0, 18, 31, 11, gradient(g, 7, 28, iron));
  oval(g, 0, 18, 23, 7.1, "#262927");
  for (const x of [-24, 24]) {
    cable(
      g,
      [
        [x, 20],
        [x, -4],
        [x * 0.7, -10],
      ],
      "#b39b6a",
      6.5
    );
    line(
      g,
      [
        [x - 3, 6],
        [x + 3, 6],
      ],
      "#d9b66e",
      3
    );
  }
  poly(
    g,
    [
      [-10, 1],
      [-18, 11],
      [-18, 19],
      [-7, 16],
      [7, 16],
      [18, 19],
      [18, 11],
      [10, 1],
    ],
    gradient(g, 1, 19, red)
  );
  g.beginPath();
  g.moveTo(0, -31);
  g.quadraticCurveTo(13, -17, 10, 5);
  g.lineTo(7, 19);
  g.lineTo(-7, 19);
  g.lineTo(-10, 5);
  g.quadraticCurveTo(-13, -17, 0, -31);
  g.closePath();
  outline(g, gradient(g, -10, 10, steel, true));
  poly(
    g,
    [
      [0, -30],
      [-6, -21],
      [-9, -14],
      [9, -14],
      [6, -21],
    ],
    gradient(g, -30, -14, red),
    null
  );
  oval(g, 0, -4, 4.3, 5.2, "#5faac1");
  panel(g, -9, 13, 18, 8, iron, 2);
}

function thruster(g) {
  for (const x of [-19, 19]) {
    cylinder(g, x - 7, -18, 14, 25, x < 0 ? red : blue, 4.5);
    cable(
      g,
      [
        [x, 8],
        [x, 11],
        [x / 2, 13],
      ],
      "#aab6b2",
      4.5
    );
  }
  panel(g, -13, -27, 26, 27, blue, 4);
  for (const y of [-20, -12, -4])
    line(
      g,
      [
        [-9, y],
        [9, y],
      ],
      "#546974",
      2.9
    );
  poly(
    g,
    [
      [-9, -1],
      [9, -1],
      [11, 9],
      [21, 22],
      [-21, 22],
      [-11, 9],
    ],
    gradient(g, -1, 22, steel)
  );
  for (const x of [-7, 7])
    line(
      g,
      [
        [x, 6],
        [x * 1.9, 19],
      ],
      "#3f494c",
      3.9
    );
  oval(g, 0, 22, 21, 5.5, "#58392d");
  oval(g, 0, 22, 13, 3.5, "#f4a45f", "#743d28", 1.45);
}

function module(g, type, level) {
  const colors = { speed: blue, efficiency: green, productivity: red, quality: purple }[type];
  g.rotate(-0.13);
  panel(g, -24, -25, 48, 51, colors, 6);
  panel(g, -19, -20, 38, 34, iron, 4);
  hatch(g, -16, -17, 32, 28, colors[2]);
  const accent =
    type === "speed"
      ? "#bbecff"
      : type === "efficiency"
        ? "#d4f4a2"
        : type === "productivity"
          ? "#ffc194"
          : "#e4c8ff";
  if (type === "speed") {
    for (const x of [-5, 6])
      line(
        g,
        [
          [x - 4, -12],
          [x + 3, -5],
          [x - 4, 3],
        ],
        accent,
        3.35
      );
  } else if (type === "quality") {
    poly(
      g,
      [
        [0, -14],
        [9, -5],
        [0, 5],
        [-9, -5],
      ],
      accent,
      colors[0],
      1.25
    );
    line(
      g,
      [
        [-6, -5],
        [6, -5],
      ],
      colors[1],
      1.45
    );
    line(
      g,
      [
        [0, -12],
        [0, 3],
      ],
      colors[1],
      1.45
    );
  } else if (type === "efficiency") {
    poly(
      g,
      [
        [-7, 4],
        [-7, -5],
        [0, -11],
        [9, -12],
        [7, -2],
        [2, 3],
      ],
      accent,
      null
    );
    line(
      g,
      [
        [-9, 5],
        [4, -7],
      ],
      colors[1],
      1.85
    );
  } else {
    for (const x of [-9, 0, 9]) {
      line(
        g,
        [
          [x, 3],
          [x, -5 - (x + 9) / 3],
        ],
        accent,
        3.8
      );
    }
  }
  for (let n = 0; n < 3; n++) {
    const x = (n - 1) * 10;
    oval(g, x, 19, 3.2, 3.2, n < level ? accent : "#282a27", edge, 1.65);
  }
  for (const y of [-13, -4, 5]) {
    line(
      g,
      [
        [-23, y],
        [-21, y],
      ],
      "#f4ca83",
      1.9
    );
    line(
      g,
      [
        [21, y],
        [23, y],
      ],
      "#f4ca83",
      1.9
    );
  }
}

function repairPack(g) {
  panel(g, -11, -27, 22, 12, steel, 4);
  panel(g, -26, -18, 52, 44, cream, 7);
  panel(g, -25, -17, 50, 12, red, 4);
  rivets(g, [
    [-19, -12],
    [19, -12],
    [-19, 19],
    [19, 19],
  ]);
  g.save();
  g.translate(0, 7);
  g.rotate(0.66);
  poly(
    g,
    [
      [-10, -16],
      [-4, -11],
      [4, -11],
      [10, -16],
      [10, -8],
      [5, -3],
      [5, 14],
      [2, 17],
      [-2, 17],
      [-5, 14],
      [-5, -3],
      [-10, -8],
    ],
    gradient(g, -16, 17, steel)
  );
  oval(g, 0, 11, 1.9, 2.05, "#4a4841", null);
  g.restore();
}

function pick(g, kind) {
  const colors = kind === "iron-axe" ? iron : steel;
  cable(
    g,
    [
      [-20, 25],
      [-13, 19],
      [4, -15],
    ],
    "#b7804d",
    7.8
  );
  g.beginPath();
  g.moveTo(-22, -13);
  g.quadraticCurveTo(-11, -23, 2, -22);
  g.quadraticCurveTo(21, -21, 30, -1);
  g.quadraticCurveTo(18, -11, 5, -10);
  g.quadraticCurveTo(-8, -13, -22, -13);
  g.closePath();
  outline(g, gradient(g, -22, -1, colors));
  panel(g, 0, -22, 8, 13, bronze, 2);
}

function energyInterface(g, heat) {
  base(g, 46);
  panel(g, -22, -20, 44, 44, heat ? copper : blue, 6);
  hatch(g, -16, -14, 32, 29, heat ? "#613d33" : "#3b595d");
  if (heat) flame(g, 0, -1, 0.8);
  else bolt(g, 0, 1, 0.8, "#b6f0e9");
  lamp(g, 15, 19, heat ? "#f5b760" : "#94dfc8");
}

const factoryIcons = new Map([
  ["boiler", (g) => boiler(g, false)],
  ["heat-exchanger", (g) => boiler(g, true)],
  ["steam-engine", steamMachine],
  ["steam-turbine", steamMachine],
  ["burner-generator", steamMachine],
  ["solar-panel", solarPanel],
  ["accumulator", accumulator],
  ["heat-pipe", heatPipe],
  ["heating-tower", reactor],
  ["nuclear-reactor", reactor],
  ["fusion-reactor", reactor],
  ["fusion-generator", fusionGenerator],
  ["electric-energy-interface", (g) => energyInterface(g, false)],
  ["heat-interface", (g) => energyInterface(g, true)],
  ["lightning-rod", (g) => lightning(g, false)],
  ["lightning-collector", (g) => lightning(g, true)],
  ["fulgoran-ruin-attractor", (g) => lightning(g, true)],
  ["stone-furnace", furnace],
  ["steel-furnace", furnace],
  ["electric-furnace", furnace],
  ["assembling-machine-1", (g) => assembler(g, 1)],
  ["assembling-machine-2", (g) => assembler(g, 2)],
  ["assembling-machine-3", (g) => assembler(g, 3)],
  ["burner-mining-drill", drill],
  ["electric-mining-drill", drill],
  ["big-mining-drill", drill],
  ["pumpjack", pumpjack],
  ["oil-refinery", refinery],
  ["chemical-plant", (g) => chemical(g, false)],
  ["lab", (g) => laboratory(g, false)],
  ["biolab", (g) => laboratory(g, true)],
  ["beacon", beacon],
  ["centrifuge", centrifuge],
  ["biochamber", (g) => biochamber(g, false)],
  ["captive-biter-spawner", (g) => biochamber(g, true)],
  ["foundry", foundry],
  ["electromagnetic-plant", electromagnetic],
  ["cryogenic-plant", (g) => chemical(g, true)],
  ["agricultural-tower", agriculture],
  ["crusher", (g) => jaws(g, false)],
  ["recycler", (g) => jaws(g, true)],
  ["asteroid-collector", asteroidCollector],
  ["rocket-silo", rocketSilo],
  ["thruster", thruster],
  ["repair-pack", repairPack],
  ["iron-axe", pick],
  ["steel-axe", pick],
]);

// The item and its placeable entity share a prototype name. A modded
// prototype without a matching name will use the atlas's type fallback.
export function factoryIcon(g, id, _kind = "") {
  const paint = factoryIcons.get(id);
  const plugin = paint ? null : /^(speed|efficiency|productivity|quality)-module(?:-([23]))?$/.exec(id);
  if (!paint && !plugin) return false;
  g.save();
  try {
    g.lineJoin = "round";
    g.lineCap = "round";
    if (paint) paint(g, id);
    else module(g, plugin[1], Number(plugin[2] || 1));
  } finally {
    g.restore();
  }
  return true;
}
