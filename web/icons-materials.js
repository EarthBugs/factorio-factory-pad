// Item portraits on a 72 px canvas translated to its centre.
const edge = "#17191d";
const steel = ["#e8edf0", "#8b9ca4", "#374551"];
const iron = ["#c0dbed", "#728fa6", "#354657"];
const copper = ["#ffd19b", "#bb6740", "#632d20"];
const brass = ["#ffe5a2", "#b28b48", "#62482f"];
const olive = ["#d8d497", "#827f49", "#3e412d"];
const red = ["#ffb896", "#bc4942", "#682b37"];
const green = ["#d3efa0", "#63914d", "#31523a"];
const blue = ["#a4e4ff", "#4a81b1", "#294568"];
const violet = ["#f3c9ff", "#9b61b4", "#4a355e"];
const coal = ["#9296a9", "#504f60", "#272734"];
const yellow = ["#fff7a5", "#c1a34e", "#78622b"];
const cyan = ["#c8fff4", "#60b6be", "#2a627b"];

function ramp(g, y, h, colors) {
  const paint = g.createLinearGradient(0, y, 0, y + h);
  for (let i = 0; i < colors.length; i++) paint.addColorStop(i / (colors.length - 1), colors[i]);
  return paint;
}

function fill(g, paint, border = edge, width = 2.2) {
  g.fillStyle = paint;
  g.fill();
  if (border) {
    g.strokeStyle = border;
    g.lineWidth = width;
    g.stroke();
  }
}

function poly(g, points, paint, border = edge, width = 2.2) {
  g.beginPath();
  g.moveTo(...points[0]);
  for (const point of points.slice(1)) g.lineTo(...point);
  g.closePath();
  fill(g, paint, border, width);
}

function line(g, points, paint, width = 2) {
  g.beginPath();
  g.moveTo(...points[0]);
  for (const point of points.slice(1)) g.lineTo(...point);
  g.strokeStyle = paint;
  g.lineWidth = width;
  g.stroke();
}

function box(g, x, y, w, h, paint, radius = 3, border = edge) {
  g.beginPath();
  g.roundRect(x, y, w, h, radius);
  fill(g, paint, border);
}

function oval(g, x, y, rx, ry, paint, border = edge, width = 2.2) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  fill(g, paint, border, width);
}

function metal(g, x, y, w, h, colors, radius = 3) {
  box(g, x, y, w, h, ramp(g, y, h, colors), radius);
  if (w > 7 && h > 6)
    line(
      g,
      [
        [x + 3, y + h - 3],
        [x + 3, y + 3],
        [x + w - 3, y + 3],
      ],
      "#fff6",
      1.3
    );
}

function shadow(g, x, y, rx) {
  oval(g, x, y, rx, 4, "#10101581", null);
}

function bolt(g, x, y) {
  oval(g, x, y, 2.3, 2.1, "#c2c7c9", "#303941", 1.2);
  line(
    g,
    [
      [x - 0.9, y + 0.6],
      [x + 0.8, y - 0.7],
    ],
    "#555a5b",
    1
  );
}

function rock(g, x, y, scale, colors, angle) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.scale(scale, scale);
  const [light, mid, dark] = colors;
  poly(
    g,
    [
      [-17, -2],
      [-10, -14],
      [3, -17],
      [14, -8],
      [19, 5],
      [12, 13],
      [-4, 16],
      [-15, 10],
    ],
    dark
  );
  poly(
    g,
    [
      [-17, -2],
      [-10, -14],
      [3, -17],
      [14, -8],
      [5, -2],
      [-6, 2],
    ],
    mid,
    null
  );
  poly(
    g,
    [
      [-10, -14],
      [3, -17],
      [-1, -8],
      [-6, 2],
      [-17, -2],
    ],
    light,
    null
  );
  poly(
    g,
    [
      [5, -2],
      [14, -8],
      [19, 5],
      [7, 9],
      [-4, 16],
    ],
    mid,
    null
  );
  line(
    g,
    [
      [-15, -3],
      [-9, -12],
      [2, -15],
    ],
    "#fff7",
    1.8
  );
  line(
    g,
    [
      [-6, 2],
      [5, -2],
      [7, 9],
    ],
    "#080b124f",
    1.6
  );
  g.restore();
}

function ore(g, colors, veins = false) {
  shadow(g, 0, 24, 27);
  rock(g, 12, -13, 1, colors, 0.22);
  rock(g, -13, -1, 1.08, colors, -0.34);
  rock(g, 10, 12, 1, colors, 0.18);
  if (veins) {
    line(
      g,
      [
        [-24, -4],
        [-18, -7],
        [-16, -12],
      ],
      colors[0],
      2.8
    );
    line(
      g,
      [
        [10, 5],
        [15, 4],
        [18, 8],
        [23, 9],
      ],
      colors[0],
      2.5
    );
    oval(g, 17, -16, 2.8, 1.8, colors[0], null);
  }
}

function slab(g, x, y, w, h, depth, colors) {
  const [light, mid, dark] = colors;
  const corner = 4;
  poly(
    g,
    [
      [x, y + h],
      [x + w, y + h],
      [x + w, y + h + depth],
      [x + corner, y + h + depth],
      [x, y + h + depth - corner],
    ],
    dark
  );
  poly(
    g,
    [
      [x, y + h],
      [x + 8, y],
      [x + w - corner, y],
      [x + w + 5, y + corner],
      [x + w, y + h],
      [x + corner, y + h],
    ],
    ramp(g, y, h, colors)
  );
  line(
    g,
    [
      [x + 3, y + h - 3],
      [x + 9, y + 3],
      [x + w - corner, y + 3],
    ],
    light,
    1.6
  );
  line(
    g,
    [
      [x + 6, y + h + 2],
      [x + w - 4, y + h + 2],
    ],
    mid,
    1.4
  );
}

function plate(g, colors, type = "") {
  g.rotate(-0.19);
  shadow(g, 1, 24, 25);
  slab(g, -27, 0, 47, 15, 6, colors);
  slab(g, -24, -10, 47, 15, 6, colors);
  slab(g, -21, -21, 47, 15, 6, colors);
  if (type === "brick") {
    line(
      g,
      [
        [-6, -17],
        [1, -14],
        [8, -15],
      ],
      colors[2],
      1.5
    );
    line(
      g,
      [
        [10, -11],
        [16, -12],
      ],
      colors[0],
      1.4
    );
  }
}

function chip(g, colors, type = "basic") {
  g.rotate(-0.22);
  g.scale(0.95, 0.95);
  shadow(g, 1, 25, 25);
  metal(g, -30, -22, 60, 44, colors, 5);
  const traces = [
    [
      [-24, -11],
      [-15, -11],
      [-10, -6],
    ],
    [
      [-23, 8],
      [-17, 8],
      [-11, 2],
    ],
    [
      [-22, 15],
      [-10, 15],
      [-5, 10],
    ],
    [
      [11, -7],
      [18, -14],
      [24, -14],
    ],
    [
      [9, 2],
      [15, 2],
      [22, 9],
    ],
    [
      [10, 10],
      [18, 17],
      [24, 17],
    ],
  ];
  for (const path of traces) line(g, path, type === "basic" ? "#f1cf75" : colors[0], 1.7);
  for (const [x, y] of [
    [-24, -11],
    [-23, 8],
    [-22, 15],
    [24, -14],
    [22, 9],
    [24, 17],
  ])
    oval(g, x, y, 2.2, 2.2, "#e8bb63", "#474124", 1);
  for (const x of [-9, -3, 3, 9]) metal(g, x - 1.3, -14, 2.6, 28, brass, 0.6);
  metal(g, -12, -10, 24, 20, type === "quantum" ? violet : coal, 2);
  if (type === "quantum") {
    poly(
      g,
      [
        [0, -8],
        [7, 0],
        [0, 8],
        [-7, 0],
      ],
      "#e8c7ff",
      "#553972",
      1.5
    );
    oval(g, 0, 0, 2.8, 2.8, "#fff8dd", null);
  } else {
    line(
      g,
      [
        [-7, 2],
        [-7, -5],
        [5, -5],
      ],
      "#d8dde477",
      1.3
    );
    oval(g, 6, 4, 1.7, 1.7, colors[0], null);
  }
}

function gear(g) {
  shadow(g, 0, 25, 24);
  const points = [];
  for (let i = 0; i < 9; i++) {
    const angle = (i * Math.PI * 2) / 9;
    for (const [offset, r] of [
      [-0.34, 23],
      [-0.23, 29],
      [0.1, 29],
      [0.22, 23],
    ]) {
      points.push([Math.cos(angle + offset) * r, Math.sin(angle + offset) * r]);
    }
  }
  g.scale(1, 0.9);
  poly(g, points, ramp(g, -28, 56, steel));
  oval(g, 0, 0, 18, 18, ramp(g, -18, 36, [iron[2], steel[1], steel[0]]), "#43545e", 1.4);
  oval(g, 0, 0, 8, 8, "#202933", "#bdccd0", 2.4);
  g.save();
  g.rotate(0.4);
  for (let i = 0; i < 3; i++) {
    oval(g, 13, 0, 2.2, 2.2, "#272f34", "#9eabb1", 1.2);
    g.rotate((Math.PI * 2) / 3);
  }
  g.restore();
}

function coil(g, colors, wires = false) {
  g.rotate(-0.16);
  shadow(g, 0, 24, 24);
  if (wires) {
    line(
      g,
      [
        [-21, 1],
        [-29, -10],
        [-26, -22],
        [-16, -26],
      ],
      edge,
      6
    );
    line(
      g,
      [
        [-21, 1],
        [-29, -10],
        [-26, -22],
        [-16, -26],
      ],
      colors[1],
      3.7
    );
  }
  metal(g, -22, -15, 44, 29, colors, 4);
  for (let x = -15; x <= 16; x += 5) {
    line(
      g,
      [
        [x, -13],
        [x - 2, 11],
      ],
      colors[2],
      2.4
    );
    line(
      g,
      [
        [x + 1.7, -12],
        [x, 7],
      ],
      colors[0],
      1
    );
  }
  oval(g, -22, 0, 7, 20, ramp(g, -20, 40, coal));
  oval(g, 22, 0, 8, 20, ramp(g, -20, 40, coal));
  oval(g, 23, 0, 4, 11, colors[1], colors[2], 1.4);
  oval(g, 23, 0, 2, 6, "#262630", null);
}

function drop(g, colors, mark) {
  shadow(g, 0, 25, 19);
  g.beginPath();
  g.moveTo(0, -29);
  g.bezierCurveTo(-5, -18, -21, -6, -22, 7);
  g.bezierCurveTo(-23, 19, -14, 26, 0, 27);
  g.bezierCurveTo(15, 26, 23, 18, 22, 7);
  g.bezierCurveTo(21, -6, 6, -19, 0, -29);
  fill(g, ramp(g, -28, 54, colors));
  g.beginPath();
  g.moveTo(-16, 10);
  g.quadraticCurveTo(-17, 1, -9, -8);
  g.strokeStyle = "#fffa";
  g.lineWidth = 4;
  g.stroke();
  g.beginPath();
  g.moveTo(-8, 21);
  g.quadraticCurveTo(6, 25, 14, 16);
  g.strokeStyle = colors[0];
  g.lineWidth = 2;
  g.stroke();
  if (mark === "gas") {
    oval(g, 4, 4, 3.6, 3.6, colors[0], colors[2], 1.4);
    oval(g, 10, 11, 2.5, 2.5, colors[0], colors[2], 1.4);
    oval(g, 6, -4, 1.8, 1.8, colors[0], null);
  } else if (mark === "cold") {
    for (const y of [2, 14])
      line(
        g,
        [
          [-1, y],
          [9, 16 - y],
        ],
        "#effeffd9",
        2.2
      );
    line(
      g,
      [
        [4, 0],
        [4, 16],
      ],
      "#effeffd9",
      2.2
    );
  } else if (mark === "hot") {
    line(
      g,
      [
        [-4, 12],
        [0, 5],
        [3, 10],
        [7, 2],
        [11, 9],
      ],
      "#fff2b5e0",
      2.3
    );
  } else if (mark === "plasma") {
    poly(
      g,
      [
        [5, -4],
        [-5, 9],
        [2, 9],
        [-3, 18],
        [13, 5],
        [6, 5],
      ],
      "#effff4",
      colors[2],
      1.1
    );
  } else if (mark === "salt") {
    poly(
      g,
      [
        [4, 1],
        [10, 9],
        [4, 16],
        [-2, 9],
      ],
      "#e3fffad9",
      colors[2],
      1.2
    );
  }
}

function flask(g, colors) {
  shadow(g, 0, 27, 20);
  g.beginPath();
  g.moveTo(-8, -21);
  g.lineTo(8, -21);
  g.lineTo(8, -5);
  g.lineTo(20, 15);
  g.quadraticCurveTo(25, 25, 15, 26);
  g.lineTo(-15, 26);
  g.quadraticCurveTo(-25, 25, -20, 15);
  g.lineTo(-8, -5);
  g.closePath();
  fill(g, ramp(g, -21, 47, ["#cce3e9", "#728895", "#3a5260"]));
  g.beginPath();
  g.moveTo(-13, 7);
  g.quadraticCurveTo(-5, 3, 1, 7);
  g.quadraticCurveTo(8, 10, 13, 7);
  g.lineTo(19, 17);
  g.quadraticCurveTo(23, 23, 14, 23);
  g.lineTo(-14, 23);
  g.quadraticCurveTo(-23, 23, -19, 17);
  g.closePath();
  fill(g, ramp(g, 5, 18, colors), null);
  metal(g, -11, -28, 22, 11, brass, 2);
  for (const x of [-6, -2, 3, 7])
    line(
      g,
      [
        [x, -25],
        [x, -19],
      ],
      "#5b482b",
      1.3
    );
  line(
    g,
    [
      [-5, -13],
      [-5, -4],
      [-14, 12],
    ],
    "#fff8",
    2.2
  );
  oval(g, 5, 14, 2.5, 2.5, colors[0], null);
  oval(g, 10, 19, 1.4, 1.4, colors[0], null);
}

function tube(g, x, y, w, h, colors, cap = steel) {
  metal(g, x, y + 3, w, h - 6, colors, 3);
  oval(g, x + w / 2, y + 4, w / 2, 4.2, cap[1]);
  line(
    g,
    [
      [x + 3, y + 9],
      [x + 3, y + h - 8],
    ],
    colors[0],
    2.2
  );
  box(g, x - 1, y + h - 8, w + 2, 8, ramp(g, y + h - 8, 8, cap), 2);
}

function battery(g, colors, double = false) {
  g.rotate(0.36);
  shadow(g, 4, 26, 20);
  for (const x of double ? [-19, 0] : [-13]) {
    const w = double ? 19 : 26;
    metal(g, x + w / 2 - 4, -27, 8, 7, brass, 2);
    tube(g, x, -22, w, 47, colors);
    poly(
      g,
      [
        [x + w / 2 + 1, -12],
        [x + w / 2 - 6, 1],
        [x + w / 2, 1],
        [x + w / 2 - 2, 12],
        [x + w / 2 + 7, -3],
        [x + w / 2 + 1, -3],
      ],
      "#fff0aa",
      "#55472c",
      1
    );
  }
}

function cylinder(g, colors, type = "fuel") {
  g.rotate(0.29);
  shadow(g, 1, 27, 21);
  if (type === "rocket") {
    poly(
      g,
      [
        [-16, -11],
        [0, -31],
        [16, -11],
        [14, 16],
        [10, 26],
        [-10, 26],
        [-14, 16],
      ],
      ramp(g, -31, 57, colors)
    );
    poly(
      g,
      [
        [-13, 5],
        [-23, 25],
        [-11, 23],
        [-9, 13],
      ],
      colors[1]
    );
    poly(
      g,
      [
        [13, 5],
        [23, 25],
        [11, 23],
        [9, 13],
      ],
      colors[2]
    );
    metal(g, -12, -3, 24, 13, steel, 3);
    line(
      g,
      [
        [-7, -10],
        [0, -27],
      ],
      "#fff8",
      2
    );
    line(
      g,
      [
        [-6, 14],
        [6, 14],
      ],
      colors[0],
      2
    );
    return;
  }
  const wide = type === "barrel";
  const w = wide ? 38 : 27;
  tube(g, -w / 2, -25, w, 50, colors);
  if (wide) {
    metal(g, -w / 2 - 1, -14, w + 2, 6, steel, 2);
    metal(g, -w / 2 - 1, 9, w + 2, 5, steel, 2);
    oval(g, -5, -21, 3.4, 1.8, "#34414b", "#d1d6d1", 1);
  } else {
    metal(g, -15, -18, 30, 7, coal, 2);
    metal(g, -15, 8, 30, 7, coal, 2);
    poly(
      g,
      [
        [0, -10],
        [7, -2],
        [0, 6],
        [-7, -2],
      ],
      colors[0],
      colors[2],
      1.6
    );
  }
}

function block(g, colors, striped = false) {
  shadow(g, 0, 24, 27);
  poly(
    g,
    [
      [-27, -9],
      [-7, -23],
      [22, -16],
      [28, -5],
      [23, 18],
      [-1, 26],
      [-24, 15],
    ],
    colors[1]
  );
  poly(
    g,
    [
      [-27, -9],
      [-7, -23],
      [22, -16],
      [28, -5],
      [0, 5],
    ],
    ramp(g, -23, 28, colors),
    colors[2],
    1.4
  );
  poly(
    g,
    [
      [0, 5],
      [28, -5],
      [23, 18],
      [-1, 26],
    ],
    colors[2],
    edge,
    1.6
  );
  line(
    g,
    [
      [-24, -9],
      [-7, -20],
      [20, -13],
    ],
    colors[0],
    1.9
  );
  if (striped) {
    for (const x of [-16, -7, 2, 11]) {
      line(
        g,
        [
          [x, -12],
          [x + 13, -6],
        ],
        colors[0],
        2
      );
    }
    line(
      g,
      [
        [-13, 3],
        [-4, 7],
        [-5, 16],
        [-14, 12],
        [-13, 3],
      ],
      colors[0],
      2.3
    );
  } else {
    line(
      g,
      [
        [-18, -2],
        [-11, 3],
        [-12, 12],
      ],
      "#0005",
      1.3
    );
    line(
      g,
      [
        [-15, -15],
        [-9, -12],
        [-2, -15],
        [5, -12],
      ],
      "#17191d77",
      1.6
    );
  }
}

function carbonFiber(g) {
  g.rotate(-0.2);
  shadow(g, 0, 24, 26);
  slab(g, -27, -18, 48, 31, 6, coal);
  for (let i = 0; i < 5; i++) {
    const x = -18 + i * 8;
    line(
      g,
      [
        [x + 4, -14],
        [x, 9],
      ],
      "#212631",
      5.5
    );
    for (let y = -10; y <= 6; y += 8) {
      const phase = (i % 2) * 3;
      line(
        g,
        [
          [x + 1, y + phase],
          [x + 5, y + phase - 1],
        ],
        "#8d929d",
        2.5
      );
    }
  }
}

function logs(g, colors) {
  g.rotate(-0.44);
  shadow(g, 0, 25, 22);
  for (const [x, y] of [
    [-19, -19],
    [3, -13],
    [-7, -3],
  ]) {
    metal(g, x, y, 18, 37, colors, 5);
    line(
      g,
      [
        [x + 6, y + 4],
        [x + 5, y + 13],
        [x + 8, y + 25],
      ],
      colors[2],
      2
    );
    line(
      g,
      [
        [x + 12, y + 6],
        [x + 13, y + 22],
      ],
      colors[2],
      1.5
    );
    oval(g, x + 9, y + 32, 9, 6, ramp(g, y + 26, 11, ["#f5cf9b", "#b67e4f"]));
    oval(g, x + 9, y + 32, 5, 3.4, "#d5a573", colors[2], 1.3);
    oval(g, x + 9, y + 32, 1.4, 1.4, colors[2], null);
  }
}

function rods(g, colors) {
  g.rotate(0.55);
  g.scale(0.94, 0.94);
  shadow(g, 2, 26, 21);
  for (const [x, y] of [
    [-17, -22],
    [3, -25],
    [-7, -13],
  ]) {
    metal(g, x, y, 9, 48, colors, 4);
    oval(g, x + 4.5, y + 44, 4.5, 4, colors[2]);
    oval(g, x + 4.5, y + 3, 4.5, 3.2, colors[1]);
    line(
      g,
      [
        [x + 2.6, y + 9],
        [x + 2.6, y + 36],
      ],
      colors[0],
      1.3
    );
  }
}

function engine(g, colors, isElectric = false) {
  g.rotate(-0.15);
  shadow(g, 0, 22, 28);
  metal(g, -28, 4, 57, 16, coal, 3);
  metal(g, -28, -13, 44, 26, colors, 4);
  if (isElectric) {
    metal(g, -27, -19, 32, 9, copper, 3);
    for (const y of [-7, 1, 9])
      line(
        g,
        [
          [-24, y],
          [6, y],
        ],
        colors[2],
        2.6
      );
  } else {
    for (const x of [-21, -8, 5]) metal(g, x, -19, 7, 24, steel, 3);
    metal(g, -25, -20, 40, 7, brass, 2);
  }
  oval(g, 16, 0, 12, 16, ramp(g, -16, 32, steel));
  oval(g, 18, 0, 6, 9, "#353d43", "#dce6e4", 1.6);
  metal(g, 19, -5, 13, 10, copper, 2);
  bolt(g, -21, 14);
  bolt(g, 9, 14);
}

function frame(g, colors, type = "robot") {
  g.rotate(-0.22);
  shadow(g, 0, 22, 26);
  metal(g, -27, -17, 54, 34, colors, 5);
  box(g, -17, -9, 34, 18, colors[2], 2);
  line(
    g,
    [
      [-16, 7],
      [-6, -7],
      [4, 7],
      [14, -7],
    ],
    colors[0],
    4.5
  );
  line(
    g,
    [
      [-16, 7],
      [-6, -7],
      [4, 7],
      [14, -7],
    ],
    colors[2],
    1.4
  );
  for (const x of [-22, 22]) for (const y of [-12, 12]) bolt(g, x, y);
  if (type === "robot") {
    metal(g, -14, -24, 28, 8, steel, 2);
    metal(g, -14, 16, 28, 8, steel, 2);
    oval(g, 0, 0, 6, 6, "#b8d6de", "#2a3d48", 2);
    oval(g, 1, -1, 2.5, 2.5, "#7ff0eb", null);
  }
}

function fruit(g, colors, type = "seed") {
  shadow(g, 0, 26, 22);
  if (type === "seed") {
    for (const [x, y, angle] of [
      [12, -9, 0.4],
      [-11, 4, -0.4],
      [8, 13, 0.65],
    ]) {
      g.save();
      g.translate(x, y);
      g.rotate(angle);
      oval(g, 0, 0, 10, 14, ramp(g, -14, 28, colors));
      line(
        g,
        [
          [-5, 6],
          [-5, -3],
          [0, -9],
        ],
        colors[0],
        1.6
      );
      line(
        g,
        [
          [0, -9],
          [3, 1],
          [1, 9],
        ],
        colors[2],
        1.6
      );
      g.restore();
    }
    return;
  }
  line(
    g,
    [
      [-6, -11],
      [-2, -24],
      [7, -27],
    ],
    "#56462b",
    5
  );
  poly(
    g,
    [
      [-2, -18],
      [3, -27],
      [14, -30],
      [21, -26],
      [13, -19],
    ],
    ramp(g, -30, 12, green),
    "#263423",
    1.8
  );
  oval(g, 8, 3, 20, 23, ramp(g, -20, 47, colors));
  oval(g, -16, 10, 13, 13, ramp(g, -3, 26, colors), colors[2]);
  line(
    g,
    [
      [-3, -10],
      [3, -16],
      [11, -15],
    ],
    colors[0],
    2.7
  );
  if (type === "flesh") oval(g, -15, 10, 8.5, 8.5, colors[0], colors[2], 1.3);
  for (const [x, y, r] of [
    [-17, 8, 2],
    [-11, 12, 1.6],
    [14, 12, 2.2],
    [19, 4, 1.8],
    [8, 17, 1.6],
  ])
    oval(g, x, y, r, 1.7, colors[2], null);
}

function eggs(g, colors, type = "egg") {
  shadow(g, 0, 26, 23);
  for (const [x, y, scale] of [
    [11, -7, 0.83],
    [-9, 4, 1],
  ]) {
    g.save();
    g.translate(x, y);
    g.scale(scale, scale);
    g.beginPath();
    g.moveTo(0, -26);
    g.bezierCurveTo(10, -25, 19, -7, 18, 5);
    g.bezierCurveTo(18, 16, 11, 22, 0, 22);
    g.bezierCurveTo(-13, 22, -18, 16, -18, 5);
    g.bezierCurveTo(-19, -7, -10, -25, 0, -26);
    fill(g, ramp(g, -26, 48, colors));
    line(
      g,
      [
        [-13, -1],
        [-9, -12],
        [-5, -18],
      ],
      colors[0],
      3.3
    );
    for (const [xx, yy, rx] of [
      [4, -10, 3],
      [10, 5, 4],
      [-4, 11, 4],
    ])
      oval(g, xx, yy, rx, rx * 0.7, type === "bacteria" ? colors[0] : colors[2], colors[2], 1.1);
    g.restore();
  }
}

function fish(g) {
  g.rotate(-0.5);
  g.scale(0.93, 0.93);
  shadow(g, 3, 21, 26);
  poly(
    g,
    [
      [13, 0],
      [30, -15],
      [28, -3],
      [32, 12],
      [13, 5],
    ],
    ramp(g, -15, 27, brass)
  );
  poly(
    g,
    [
      [-10, -8],
      [1, -20],
      [13, -9],
      [14, -1],
    ],
    olive[1]
  );
  oval(g, -6, 0, 22, 13, ramp(g, -13, 26, ["#c9e3c9", "#749580", "#385253"]));
  poly(
    g,
    [
      [-5, 4],
      [1, 16],
      [10, 8],
    ],
    ramp(g, 4, 12, brass)
  );
  oval(g, -18, -3, 3, 3, "#f9ce7d", edge, 1.4);
  oval(g, -18, -3, 1.3, 1.3, edge, null);
  line(
    g,
    [
      [-13, -8],
      [-11, 0],
      [-13, 5],
    ],
    "#3e5552",
    2
  );
  line(
    g,
    [
      [-7, -7],
      [2, -7],
      [10, -4],
    ],
    "#daefd4",
    2
  );
}

function asteroid(g, colors) {
  shadow(g, 1, 24, 24);
  rock(g, 0, 0, 1.57, colors, -0.13);
  for (const [x, y, r] of [
    [-16, 1, 3],
    [-8, -11, 4],
    [10, 9, 5],
    [16, -5, 3],
    [0, 14, 2.5],
  ]) {
    oval(g, x, y, r, r * 0.63, colors[2], colors[1], 1.5);
    line(
      g,
      [
        [x - r * 0.6, y + 0.7],
        [x, y + r * 0.51],
      ],
      colors[0],
      1
    );
  }
}

function cartridge(g, x, y, scale, color, shell = false) {
  g.save();
  g.translate(x, y);
  g.scale(scale, scale);
  poly(
    g,
    [
      [-7, -10],
      [-5, -21],
      [0, -27],
      [5, -21],
      [7, -10],
    ],
    ramp(g, -27, 17, color)
  );
  metal(g, -8, -12, 16, 33, shell ? color : brass, 3);
  metal(g, -9, 16, 18, 6, steel, 2);
  line(
    g,
    [
      [-5, -8],
      [5, -8],
    ],
    color[0],
    2
  );
  g.restore();
}

function ammunition(g, color, type = "magazine") {
  g.rotate(0.27);
  shadow(g, 1, 27, 23);
  if (type === "cartridge") {
    cartridge(g, -16, 5, 0.64, color, true);
    cartridge(g, 16, -2, 0.78, color, true);
    cartridge(g, 0, -1, 1.07, color, true);
    return;
  }
  if (type === "shotgun") {
    tube(g, -23, -14, 15, 36, color, brass);
    tube(g, 7, -18, 15, 38, color, brass);
    tube(g, -9, -23, 17, 49, color, brass);
    return;
  }
  for (const [x, y] of [
    [-14, -4],
    [0, -6],
    [14, -4],
  ])
    cartridge(g, x, y, 0.8, color);
  poly(
    g,
    [
      [-23, -12],
      [23, -12],
      [21, 15],
      [14, 26],
      [-16, 24],
      [-23, 16],
    ],
    ramp(g, -12, 38, color)
  );
  for (const x of [-13, 0, 13])
    line(
      g,
      [
        [x, -7],
        [x, 14],
        [x - 2, 19],
      ],
      color[2],
      3.4
    );
  metal(g, -22, -12, 44, 6, steel, 2);
  line(
    g,
    [
      [-16, 20],
      [14, 22],
    ],
    color[0],
    1.9
  );
}

function capsule(g, colors, type = "capsule") {
  g.rotate(-0.3);
  shadow(g, 1, 24, 24);
  metal(g, -4, -28, 13, 14, brass, 3);
  if (type === "grenade") {
    line(
      g,
      [
        [-6, -12],
        [-10, -24],
        [5, -25],
      ],
      edge,
      6
    );
    line(
      g,
      [
        [-6, -12],
        [-10, -24],
        [5, -25],
      ],
      steel[0],
      3
    );
    oval(g, 11, -23, 5.5, 5.5, "#4a4531", steel[1], 2.2);
    oval(g, 0, 3, 19, 22, ramp(g, -19, 44, colors));
    for (const y of [-11, 0, 11])
      line(
        g,
        [
          [-15, y],
          [0, y + 2],
          [15, y],
        ],
        colors[2],
        3.3
      );
    line(
      g,
      [
        [-6, -16],
        [-8, 3],
        [-5, 20],
      ],
      colors[2],
      2.5
    );
  } else {
    metal(g, -19, -18, 38, 41, colors, 17);
    oval(g, 0, 1, 11, 10, colors[2], colors[0], 2.2);
    oval(g, 1, 0, 6.5, 6.5, ramp(g, -7, 14, colors));
    line(
      g,
      [
        [-4, -2],
        [0, -5],
        [4, -2],
      ],
      "#fff9",
      2
    );
    line(
      g,
      [
        [-12, 14],
        [12, 14],
      ],
      colors[0],
      2
    );
  }
}

function firearm(g, colors, type) {
  g.rotate(-0.52);
  shadow(g, 0, 18, 27);
  if (type === "pistol") {
    poly(
      g,
      [
        [-16, -2],
        [-3, -2],
        [-7, 17],
        [-11, 24],
        [-23, 24],
        [-21, 18],
      ],
      ramp(g, -2, 26, colors)
    );
    metal(g, -22, -16, 50, 15, steel, 3);
    line(
      g,
      [
        [-16, -12],
        [-16, -5],
        [-8, -5],
        [-8, -12],
      ],
      colors[2],
      2.2
    );
    oval(g, 25, -8, 3.4, 3.4, "#252a34", null);
    metal(g, 18, -20, 4, 5, brass, 1);
    return;
  }
  poly(
    g,
    [
      [-29, -5],
      [-11, -7],
      [-9, 2],
      [-18, 7],
      [-19, 12],
      [-31, 9],
    ],
    ramp(g, -8, 22, colors)
  );
  if (type === "rifle" || type === "railgun") box(g, -9, 1, 13, 18, colors[2], 3);
  if (type === "rocket") {
    metal(g, -16, -13, 46, 20, colors, 5);
    metal(g, -22, -16, 11, 26, coal, 3);
    metal(g, 22, -16, 10, 26, steel, 2);
  } else {
    metal(g, -12, -12, 28, 18, colors, 3);
    metal(g, 13, -10, 20, type === "shotgun" ? 12 : 8, steel, 2);
    if (type === "shotgun") metal(g, 8, -3, 19, 7, copper, 2);
    if (type === "railgun") metal(g, 14, -8, 17, 5, cyan, 2);
    if (type === "flame") metal(g, 9, -12, 17, 13, copper, 3);
  }
  line(
    g,
    [
      [-9, -8],
      [9, -8],
    ],
    colors[0],
    2.4
  );
  for (const x of [-5, 2, 9]) bolt(g, x, -3);
}

function armor(g, colors, type = "armor") {
  shadow(g, 0, 27, 26);
  const wide = type === "mech";
  const rim = wide ? steel : colors;
  poly(
    g,
    [
      [-30, -14],
      [-17, -25],
      [-8, -24],
      [-5, -16],
      [6, -16],
      [9, -24],
      [18, -25],
      [30, -14],
      [24, 3],
      [18, 2],
      [15, 27],
      [-15, 27],
      [-18, 2],
      [-24, 3],
    ],
    ramp(g, -25, 52, rim)
  );
  poly(
    g,
    [
      [-15, -17],
      [-6, -13],
      [6, -13],
      [15, -17],
      [18, -3],
      [14, 13],
      [7, 21],
      [-7, 21],
      [-14, 13],
      [-18, -3],
    ],
    ramp(g, -17, 38, colors)
  );
  poly(
    g,
    [
      [-13, -12],
      [0, -7],
      [13, -12],
      [11, -1],
      [0, 5],
      [-11, -1],
    ],
    colors[2],
    edge,
    1.5
  );
  if (wide) {
    metal(g, -28, -14, 10, 16, colors, 3);
    metal(g, 18, -14, 10, 16, colors, 3);
    oval(g, 0, -4, 5, 4, colors[0], edge, 1.4);
  }
  for (const y of [8, 14, 21])
    line(
      g,
      [
        [-9, y],
        [0, y + 2],
        [9, y],
      ],
      colors[0],
      2
    );
  bolt(g, -20, -15);
  bolt(g, 20, -15);
}

function equipment(g, colors, type) {
  g.rotate(-0.16);
  shadow(g, 0, 24, 27);
  metal(g, -27, -22, 54, 44, steel, 6);
  metal(g, -22, -17, 44, 34, colors, 4);
  for (const x of [-22, 22]) for (const y of [-17, 17]) bolt(g, x, y);
  switch (type) {
    case "shield":
      poly(
        g,
        [
          [-12, -10],
          [0, -14],
          [12, -10],
          [11, 2],
          [7, 10],
          [0, 15],
          [-7, 10],
          [-11, 2],
        ],
        colors[0],
        colors[2],
        2
      );
      poly(
        g,
        [
          [0, -10],
          [8, -7],
          [7, 2],
          [0, 10],
        ],
        colors[1],
        null
      );
      break;
    case "panel":
      box(g, -15, -12, 30, 24, colors[2], 2);
      for (const y of [-7, 0, 7])
        line(
          g,
          [
            [-12, y],
            [12, y],
          ],
          colors[1],
          2
        );
      for (const x of [-7, 0, 7])
        line(
          g,
          [
            [x, -10],
            [x, 10],
          ],
          colors[0],
          1.1
        );
      break;
    case "sensor":
      for (const x of [-9, 9]) {
        oval(g, x, 0, 8, 12, colors[2]);
        oval(g, x, 0, 5, 7, colors[0], colors[1], 2);
      }
      break;
    case "port":
      poly(
        g,
        [
          [0, -14],
          [13, -7],
          [13, 7],
          [0, 14],
          [-13, 7],
          [-13, -7],
        ],
        colors[2]
      );
      poly(
        g,
        [
          [0, -8],
          [8, -4],
          [8, 4],
          [0, 8],
          [-8, 4],
          [-8, -4],
        ],
        colors[0],
        null
      );
      oval(g, 0, 0, 3, 3, colors[2], null);
      break;
    case "frame":
      line(
        g,
        [
          [-10, -10],
          [9, -10],
          [3, 1],
          [11, 11],
          [-11, 11],
          [-4, 0],
          [-10, -10],
        ],
        colors[2],
        6
      );
      line(
        g,
        [
          [-10, -10],
          [9, -10],
          [3, 1],
          [11, 11],
          [-11, 11],
          [-4, 0],
          [-10, -10],
        ],
        colors[0],
        2.5
      );
      break;
    default:
      oval(g, 0, 0, 15, 14, colors[2]);
      poly(
        g,
        [
          [3, -12],
          [-8, 2],
          [-2, 2],
          [-6, 12],
          [9, -4],
          [2, -4],
        ],
        colors[0],
        null
      );
  }
}

function turret(g, colors, type) {
  shadow(g, 0, 26, 28);
  poly(
    g,
    [
      [-28, 9],
      [-17, -1],
      [18, -1],
      [29, 9],
      [26, 25],
      [-26, 25],
    ],
    ramp(g, -1, 26, steel)
  );
  metal(g, -24, 12, 48, 9, colors, 3);
  bolt(g, -20, 17);
  bolt(g, 20, 17);
  oval(g, 0, 6, 17, 10, ramp(g, -4, 20, coal));
  g.rotate(-0.55);
  metal(g, -16, -14, 33, 25, colors, 5);
  if (type === "rocket") {
    metal(g, 8, -17, 19, 11, steel, 4);
    metal(g, 8, -5, 19, 11, steel, 4);
    for (const y of [-12, 0]) oval(g, 26, y, 4, 5, "#2e3339", colors[0], 1.9);
  } else if (type === "tesla") {
    metal(g, 12, -11, 16, 16, colors, 3);
    for (const x of [16, 22, 28]) oval(g, x, -3, 3.4, 9, ramp(g, -12, 18, cyan));
    oval(g, 30, -3, 3, 4, "#b6ffff", "#368bc1", 1.5);
  } else {
    const h = type === "artillery" ? 14 : 9;
    metal(g, 8, -h / 2 - 3, 19, h, steel, 2);
    metal(g, 24, -h / 2 - 3, 9, h, colors, 2);
    line(
      g,
      [
        [12, -4],
        [26, -4],
      ],
      type === "laser" || type === "railgun" ? colors[0] : "#d6dce0",
      2
    );
    if (type === "flame")
      line(
        g,
        [
          [-10, 6],
          [6, 7],
          [17, 2],
          [16, -2],
        ],
        copper[0],
        2.8
      );
  }
  metal(g, -14, -11, 12, 18, steel, 3);
  oval(g, -7, -3, 3.4, 3.4, colors[0], colors[2], 1.7);
}

function fortification(g, type) {
  shadow(g, 0, 23, 29);
  if (type === "mine") {
    oval(g, 0, 11, 28, 13, ramp(g, -2, 26, coal));
    oval(g, 0, 5, 27, 13, ramp(g, -8, 26, olive));
    oval(g, 0, 2, 16, 8, ramp(g, -6, 16, steel));
    oval(g, 0, 0, 9, 6, ramp(g, -6, 12, red));
    for (const [x, y] of [
      [-18, 3],
      [18, 3],
      [0, 13],
    ])
      bolt(g, x, y);
    return;
  }
  if (type === "gate") {
    metal(g, -28, 8, 56, 13, brass, 3);
    for (const x of [-22, -10, 2, 14])
      poly(
        g,
        [
          [x, 9],
          [x + 5, 9],
          [x + 1, 18],
          [x - 4, 18],
        ],
        coal[2],
        null
      );
    metal(g, -30, -17, 14, 39, steel, 3);
    metal(g, 16, -17, 14, 39, steel, 3);
    for (const x of [-23, 23]) {
      metal(g, x - 4, -10, 8, 12, coal, 2);
      oval(g, x, -4, 2.8, 3, "#e6ca58", null);
    }
    return;
  }
  for (const y of [8, -5, -18]) {
    const offset = y === -5 ? 4 : 0;
    for (const x of [-26, -8, 10]) metal(g, x + offset, y, 17, 14, ["#dbd3bd", "#8d8175", "#524941"], 2);
  }
  for (const x of [-25, -7, 11]) metal(g, x, -25, 15, 10, ["#e0d5bd", "#b09e89", "#676155"], 2);
}

function steam(g) {
  shadow(g, 0, 24, 23);
  for (const [x, y, rx, ry] of [
    [13, 10, 14, 11],
    [-13, 7, 15, 13],
    [9, -12, 16, 13],
    [-6, -13, 14, 15],
    [0, 8, 21, 13],
  ]) {
    oval(g, x, y, rx, ry, ramp(g, y - ry, ry * 2, ["#f4f6f6", "#9ab3be", "#485965"]));
  }
  line(
    g,
    [
      [-13, -15],
      [-11, -21],
      [-4, -25],
    ],
    "#fff9",
    2.3
  );
  line(
    g,
    [
      [-14, 8],
      [-7, 2],
      [3, 0],
    ],
    "#eef3f699",
    2.3
  );
}

function coins(g) {
  shadow(g, 0, 23, 26);
  for (const [x, y] of [
    [-11, -6],
    [-11, -13],
    [10, 9],
    [10, 2],
  ]) {
    oval(g, x, y + 5, 17, 10, brass[2]);
    oval(g, x, y, 17, 10, ramp(g, y - 10, 20, brass));
    oval(g, x, y, 12, 6.8, brass[1], brass[0], 1.3);
    poly(
      g,
      [
        [x, y - 4],
        [x + 4, y],
        [x, y + 4],
        [x - 4, y],
      ],
      brass[0],
      brass[2],
      1.1
    );
  }
}

function satellite(g) {
  g.rotate(-0.29);
  g.scale(0.95, 0.95);
  shadow(g, 0, 23, 25);
  metal(g, -32, -6, 64, 13, steel, 2);
  for (const x of [-31, 15]) {
    metal(g, x, -13, 16, 28, blue, 2);
    for (const y of [-6, 1, 8])
      line(
        g,
        [
          [x + 2, y],
          [x + 14, y],
        ],
        blue[0],
        1.3
      );
  }
  metal(g, -12, -18, 24, 42, brass, 4);
  oval(g, 0, -18, 13, 8, ramp(g, -26, 16, steel));
  line(
    g,
    [
      [0, -18],
      [5, -29],
    ],
    steel[0],
    3
  );
  oval(g, 5, -29, 2.5, 2.5, red[0]);
  metal(g, -7, 3, 14, 12, coal, 2);
  oval(g, 0, 9, 3, 3, blue[0], null);
}

function scrap(g) {
  shadow(g, 0, 24, 28);
  rock(g, -10, 8, 1.08, ["#b1a7a2", "#635956", "#3b2c2e"], -0.33);
  poly(
    g,
    [
      [-19, -16],
      [-11, -26],
      [6, -21],
      [6, -12],
      [-4, -8],
      [-7, 3],
      [-18, -1],
    ],
    ramp(g, -26, 30, copper)
  );
  line(
    g,
    [
      [-15, -15],
      [-11, -21],
      [2, -17],
    ],
    copper[0],
    1.9
  );
  poly(
    g,
    [
      [5, -13],
      [22, -18],
      [29, -3],
      [20, 3],
      [28, 12],
      [11, 25],
      [4, 14],
      [8, 5],
    ],
    ramp(g, -18, 42, steel)
  );
  poly(
    g,
    [
      [13, -6],
      [19, -8],
      [22, -3],
      [16, 1],
    ],
    coal[2],
    null
  );
  line(
    g,
    [
      [10, 14],
      [17, 15],
      [22, 10],
    ],
    steel[0],
    2
  );
  bolt(g, 17, 6);
}

const fluids = new Map([
  ["water", ["#bbedff", "#58acf2", "#205585"]],
  ["crude-oil", ["#8e8282", "#4f4142", "#251d24"]],
  ["light-oil", ["#fff0a5", "#c69441", "#6c512f"]],
  ["heavy-oil", ["#f5ad73", "#a7563b", "#572920"]],
  ["petroleum-gas", ["#f0aceb", "#a866a9", "#553c74"]],
  ["sulfuric-acid", ["#f9ffa0", "#b8c752", "#636a29"]],
  ["lubricant", ["#baf0ac", "#56973f", "#2d5938"]],
  ["lava", ["#ffe47d", "#ef7f39", "#9b3234"]],
  ["ammoniacal-solution", ["#f9e2ff", "#a888dc", "#584e94"]],
  ["lithium-brine", ["#c2f5f0", "#67a8b4", "#365e81"]],
  ["fluorine", ["#fbfc95", "#91cf58", "#4d7732"]],
  ["fluoroketone-cold", ["#baf9ff", "#60c2e9", "#24638e"]],
  ["fluoroketone-hot", ["#ffe3da", "#ee917a", "#7d495c"]],
  ["ammonia", ["#e2e7ff", "#859dd8", "#414f86"]],
  ["molten-copper", ["#ffe5a5", "#d67a47", "#832f24"]],
  ["molten-iron", ["#ffe1bf", "#d45a48", "#842f38"]],
  ["holmium-solution", ["#ffdefa", "#da77c4", "#804579"]],
  ["electrolyte", ["#f4ff9c", "#b2c941", "#526f44"]],
  ["thruster-fuel", ["#ffd6a2", "#e67c36", "#904625"]],
  ["thruster-oxidizer", ["#cff9ff", "#63c8db", "#296b9a"]],
  ["fusion-plasma", ["#bffff1", "#74e6cd", "#3e8d99"]],
]);

const fluidMarks = new Map([
  ["petroleum-gas", "gas"],
  ["lava", "hot"],
  ["lithium-brine", "salt"],
  ["fluorine", "gas"],
  ["fluoroketone-cold", "cold"],
  ["fluoroketone-hot", "hot"],
  ["ammonia", "gas"],
  ["molten-copper", "hot"],
  ["molten-iron", "hot"],
  ["electrolyte", "plasma"],
  ["thruster-fuel", "plasma"],
  ["thruster-oxidizer", "gas"],
  ["fusion-plasma", "plasma"],
]);

const products = new Map([
  ["iron-ore", [ore, iron]],
  ["copper-ore", [ore, copper]],
  ["uranium-ore", [ore, ["#a4ed5f", "#5c9044", "#404a34"], true]],
  ["stone", [ore, ["#d1c7b7", "#9e8e7b", "#62554c"]]],
  ["coal", [ore, coal]],
  ["tungsten-ore", [ore, ["#9fabb5", "#4d617d", "#282f49"], true]],
  ["holmium-ore", [ore, ["#efbded", "#9e5c9c", "#533255"], true]],
  ["calcite", [ore, ["#ffffde", "#bdc4b8", "#717c7b"]]],
  ["ice", [ore, ["#d5fdff", "#86c8ea", "#407696"], true]],
  ["carbon", [ore, ["#bfc4c8", "#666d73", "#2e3438"], true]],
  ["scrap", [scrap]],
  ["sulfur", [ore, yellow]],
  ["wood", [logs, ["#c59262", "#925335", "#4c3227"]]],
  ["iron-plate", [plate, iron]],
  ["copper-plate", [plate, copper]],
  ["steel-plate", [plate, steel]],
  ["stone-brick", [plate, ["#e3d7be", "#a89272", "#625548"], "brick"]],
  ["holmium-plate", [plate, violet]],
  ["lithium-plate", [plate, cyan]],
  ["tungsten-plate", [plate, ["#9dadc3", "#5f6988", "#30334e"]]],
  ["lithium", [ore, ["#e3f9fb", "#7d9fc2", "#49597c"], true]],
  ["tungsten-carbide", [block, ["#b9b3c3", "#777087", "#4d435c"], true]],
  ["plastic-bar", [plate, ["#fffef0", "#dbded3", "#939e9d"]]],
  ["iron-stick", [rods, iron]],
  ["iron-gear-wheel", [gear]],
  ["copper-cable", [coil, copper, true]],
  ["electronic-circuit", [chip, green]],
  ["advanced-circuit", [chip, red, "advanced"]],
  ["processing-unit", [chip, blue, "advanced"]],
  ["quantum-processor", [chip, violet, "quantum"]],
  ["superconductor", [coil, cyan]],
  ["supercapacitor", [battery, violet, true]],
  ["carbon-fiber", [carbonFiber]],
  ["engine-unit", [engine, brass]],
  ["electric-engine-unit", [engine, red, true]],
  ["flying-robot-frame", [frame, steel]],
  ["low-density-structure", [frame, brass, "truss"]],
  ["rocket-part", [frame, red, "truss"]],
  ["satellite", [satellite]],
  ["battery", [battery, brass]],
  ["barrel", [cylinder, steel, "barrel"]],
  ["filled-barrel", [cylinder, blue, "barrel"]],
  ["solid-fuel", [block, coal]],
  ["rocket-fuel", [cylinder, copper, "rocket"]],
  ["nuclear-fuel", [cylinder, green, "rocket"]],
  ["explosives", [block, copper, true]],
  ["uranium-235", [ore, ["#d6fc89", "#7fcb40", "#448033"], true]],
  ["uranium-238", [ore, ["#a4bd72", "#557b59", "#344a3e"]]],
  ["uranium-fuel-cell", [cylinder, green]],
  ["depleted-uranium-fuel-cell", [cylinder, olive]],
  ["fusion-power-cell", [cylinder, cyan]],
  ["metallic-asteroid-chunk", [asteroid, iron]],
  ["carbonic-asteroid-chunk", [asteroid, coal]],
  ["oxide-asteroid-chunk", [asteroid, ["#d0eaff", "#7babbc", "#43577a"]]],
  ["promethium-asteroid-chunk", [asteroid, violet]],
  ["yumako", [fruit, ["#ffda9e", "#db7850", "#953b3a"], "flesh"]],
  ["yumako-mash", [fruit, copper, "flesh"]],
  ["jellynut", [fruit, violet, "flesh"]],
  ["jelly", [fruit, violet, "fruit"]],
  ["yumako-seed", [fruit, copper]],
  ["jellynut-seed", [fruit, violet]],
  ["tree-seed", [fruit, olive]],
  ["iron-bacteria", [eggs, iron, "bacteria"]],
  ["copper-bacteria", [eggs, copper, "bacteria"]],
  ["biter-egg", [eggs, olive]],
  ["pentapod-egg", [eggs, violet]],
  ["bioflux", [eggs, green, "bacteria"]],
  ["nutrients", [ore, ["#edf1c6", "#b4b57c", "#747650"]]],
  ["spoilage", [ore, ["#a09067", "#695942", "#3e332a"]]],
  ["raw-fish", [fish]],
  ["coin", [coins]],
  ["steam", [steam]],
  ["science", [flask, steel]],
  ["automation-science-pack", [flask, ["#ffba9d", "#eb5652", "#8f3345"]]],
  ["logistic-science-pack", [flask, ["#d9fea9", "#8fd14e", "#417d39"]]],
  ["military-science-pack", [flask, ["#b8baca", "#72778b", "#333649"]]],
  ["chemical-science-pack", [flask, ["#c5f8ff", "#54c9f8", "#3077b1"]]],
  ["production-science-pack", [flask, ["#e8c3ff", "#aa6ee0", "#654097"]]],
  ["utility-science-pack", [flask, ["#fffac7", "#f3ce5a", "#ad7e34"]]],
  ["space-science-pack", [flask, ["#ffffff", "#ebf3ea", "#a1b8bb"]]],
  ["metallurgic-science-pack", [flask, ["#ffca9a", "#fd7740", "#a7442b"]]],
  ["agricultural-science-pack", [flask, ["#efffa8", "#9eae4d", "#586537"]]],
  ["electromagnetic-science-pack", [flask, ["#ffbfee", "#e773c5", "#944389"]]],
  ["cryogenic-science-pack", [flask, ["#cafffb", "#72ecda", "#388f9a"]]],
  ["promethium-science-pack", [flask, ["#ac9ee1", "#6952a6", "#352854"]]],
  ["firearm-magazine", [ammunition, brass]],
  ["piercing-rounds-magazine", [ammunition, red]],
  ["uranium-rounds-magazine", [ammunition, green]],
  ["shotgun-shell", [ammunition, red, "shotgun"]],
  ["piercing-shotgun-shell", [ammunition, brass, "shotgun"]],
  ["cannon-shell", [ammunition, steel, "cartridge"]],
  ["explosive-cannon-shell", [ammunition, red, "cartridge"]],
  ["uranium-cannon-shell", [ammunition, green, "cartridge"]],
  ["explosive-uranium-cannon-shell", [ammunition, olive, "cartridge"]],
  ["artillery-shell", [ammunition, brass, "cartridge"]],
  ["railgun-ammo", [ammunition, cyan, "cartridge"]],
  ["tesla-ammo", [battery, blue, true]],
  ["rocket", [cylinder, steel, "rocket"]],
  ["explosive-rocket", [cylinder, red, "rocket"]],
  ["atomic-bomb", [cylinder, ["#aee88a", "#647c3f", "#343a2c"], "rocket"]],
  ["capture-robot-rocket", [cylinder, violet, "rocket"]],
  ["flamethrower-ammo", [cylinder, copper]],
  ["cliff-explosives", [capsule, copper, "grenade"]],
  ["grenade", [capsule, olive, "grenade"]],
  ["cluster-grenade", [capsule, red, "grenade"]],
  ["defender-capsule", [capsule, steel]],
  ["distractor-capsule", [capsule, violet]],
  ["destroyer-capsule", [capsule, copper]],
  ["poison-capsule", [capsule, green]],
  ["slowdown-capsule", [capsule, blue]],
  ["pistol", [firearm, iron, "pistol"]],
  ["submachine-gun", [firearm, steel, "rifle"]],
  ["vehicle-machine-gun", [firearm, coal, "rifle"]],
  ["tank-machine-gun", [firearm, olive, "rifle"]],
  ["tank-cannon", [firearm, olive, "rocket"]],
  ["artillery-wagon-cannon", [firearm, steel, "rocket"]],
  ["rocket-launcher", [firearm, olive, "rocket"]],
  ["spidertron-rocket-launcher", [firearm, coal, "rocket"]],
  ["shotgun", [firearm, brass, "shotgun"]],
  ["combat-shotgun", [firearm, olive, "shotgun"]],
  ["flamethrower", [firearm, copper, "flame"]],
  ["tank-flamethrower", [firearm, olive, "flame"]],
  ["railgun", [firearm, blue, "railgun"]],
  ["teslagun", [firearm, cyan, "railgun"]],
  ["light-armor", [armor, ["#e0be8d", "#9a734e", "#5d4734"]]],
  ["heavy-armor", [armor, steel]],
  ["modular-armor", [armor, olive]],
  ["power-armor", [armor, blue]],
  ["power-armor-mk2", [armor, red]],
  ["mech-armor", [armor, cyan, "mech"]],
  ["energy-shield-equipment", [equipment, blue, "shield"]],
  ["energy-shield-mk2-equipment", [equipment, violet, "shield"]],
  ["battery-equipment", [equipment, brass]],
  ["battery-mk2-equipment", [equipment, blue]],
  ["battery-mk3-equipment", [equipment, violet]],
  ["solar-panel-equipment", [equipment, blue, "panel"]],
  ["fission-reactor-equipment", [equipment, green]],
  ["fusion-reactor-equipment", [equipment, cyan]],
  ["electric-energy-interface-equipment", [equipment, brass]],
  ["personal-laser-defense-equipment", [equipment, red, "sensor"]],
  ["discharge-defense-equipment", [equipment, copper]],
  ["discharge-defense-remote", [equipment, copper, "sensor"]],
  ["artillery-targeting-remote", [equipment, red, "sensor"]],
  ["toolbelt-equipment", [equipment, brass, "frame"]],
  ["exoskeleton-equipment", [equipment, steel, "frame"]],
  ["night-vision-equipment", [equipment, green, "sensor"]],
  ["belt-immunity-equipment", [equipment, brass, "port"]],
  ["personal-roboport-equipment", [equipment, brass, "port"]],
  ["personal-roboport-mk2-equipment", [equipment, blue, "port"]],
  ["equipment-ghost", [equipment, iron, "frame"]],
  ["gun-turret", [turret, brass, "gun"]],
  ["laser-turret", [turret, red, "laser"]],
  ["flamethrower-turret", [turret, copper, "flame"]],
  ["artillery-turret", [turret, steel, "artillery"]],
  ["rocket-turret", [turret, green, "rocket"]],
  ["tesla-turret", [turret, blue, "tesla"]],
  ["railgun-turret", [turret, cyan, "railgun"]],
  ["stone-wall", [fortification, "wall"]],
  ["gate", [fortification, "gate"]],
  ["land-mine", [fortification, "mine"]],
]);

// Variant recipes share the portrait of their principal output.
const recipeOutputs = new Map([
  ["basic-oil-processing", "petroleum-gas"],
  ["advanced-oil-processing", "crude-oil"],
  ["coal-liquefaction", "heavy-oil"],
  ["simple-coal-liquefaction", "heavy-oil"],
  ["heavy-oil-cracking", "light-oil"],
  ["light-oil-cracking", "petroleum-gas"],
  ["uranium-processing", "uranium-ore"],
  ["kovarex-enrichment-process", "uranium-235"],
  ["nuclear-fuel-reprocessing", "uranium-238"],
  ["molten-iron-from-lava", "molten-iron"],
  ["molten-copper-from-lava", "molten-copper"],
  ["iron-ore-melting", "molten-iron"],
  ["copper-ore-melting", "molten-copper"],
  ["casting-iron", "iron-plate"],
  ["casting-copper", "copper-plate"],
  ["casting-steel", "steel-plate"],
  ["casting-low-density-structure", "low-density-structure"],
  ["casting-iron-gear-wheel", "iron-gear-wheel"],
  ["casting-iron-stick", "iron-stick"],
  ["casting-copper-cable", "copper-cable"],
  ["yumako-processing", "yumako-mash"],
  ["jellynut-processing", "jelly"],
  ["rocket-fuel-from-jelly", "rocket-fuel"],
  ["ammonia-rocket-fuel", "rocket-fuel"],
  ["iron-bacteria-cultivation", "iron-bacteria"],
  ["copper-bacteria-cultivation", "copper-bacteria"],
  ["burnt-spoilage", "spoilage"],
  ["biosulfur", "sulfur"],
  ["biolubricant", "lubricant"],
  ["bioplastic", "plastic-bar"],
  ["fish-breeding", "raw-fish"],
  ["coal-synthesis", "coal"],
  ["ice-melting", "water"],
  ["steam-condensation", "water"],
  ["fluoroketone", "fluoroketone-hot"],
  ["fluoroketone-cooling", "fluoroketone-cold"],
  ["acid-neutralisation", "steam"],
  ["ammoniacal-solution-separation", "ammonia"],
  ["advanced-thruster-fuel", "thruster-fuel"],
  ["advanced-thruster-oxidizer", "thruster-oxidizer"],
  ["scrap-recycling", "scrap"],
]);

export function materialsIcon(g, id, _kind = "") {
  let name = recipeOutputs.get(id) ?? id;
  if (/^solid-fuel-from-(light-oil|heavy-oil|petroleum-gas|ammonia)$/.test(id)) name = "solid-fuel";
  if (/^nutrients-from-(spoilage|yumako-mash|bioflux|fish|biter-egg)$/.test(id)) name = "nutrients";
  const asteroidRecipe = /^(?:advanced-)?(metallic|carbonic|oxide)-asteroid-(?:crushing|reprocessing)$/.exec(
    id
  );
  if (asteroidRecipe) name = `${asteroidRecipe[1]}-asteroid-chunk`;
  const barrelRecipe = /^(?:fill-|empty-)?([a-z-]+)-barrel$/.exec(id);
  const barrelColors = barrelRecipe && fluids.get(barrelRecipe[1]);
  const fluidColors = fluids.get(name);
  const drawing = products.get(name);
  if (!drawing && !fluidColors && !barrelColors) return false;

  g.save();
  try {
    g.lineJoin = "round";
    g.lineCap = "round";
    if (drawing) {
      const [draw, ...args] = drawing;
      draw(g, ...args);
    } else if (fluidColors) {
      drop(g, fluidColors, fluidMarks.get(name));
    } else {
      cylinder(g, barrelColors, "barrel");
    }
  } finally {
    g.restore();
  }
  return true;
}
