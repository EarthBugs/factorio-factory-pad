import { chromium } from "playwright-core";
import { readFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const specs = `
assembling-machine assembling-machine-1,3 assembling-machine-2,3 assembling-machine-3,3 oil-refinery,5 chemical-plant,3 centrifuge,3 foundry,5 biochamber,3 electromagnetic-plant,4 cryogenic-plant,3 crusher,3 captive-biter-spawner,5
furnace stone-furnace,2 steel-furnace,2 electric-furnace,3
lab lab,3 biolab,5
mining-drill burner-mining-drill,2 electric-mining-drill,3 big-mining-drill,5 pumpjack,3
boiler boiler,3,2 heat-exchanger,3,2
generator steam-engine,3,5 steam-turbine,3,5
fusion-generator fusion-generator,3,5
reactor nuclear-reactor,5 heating-tower,3
fusion-reactor fusion-reactor,5
solar-panel solar-panel,3
accumulator accumulator,2
electric-energy-interface electric-energy-interface,2
heat-interface heat-interface,1
heat-pipe heat-pipe,1
container wooden-chest,1 iron-chest,1 steel-chest,1 bottomless-chest,1
logistic-container passive-provider-chest,1 active-provider-chest,1 requester-chest,1 storage-chest,1 buffer-chest,1
infinity-container infinity-chest,1
linked-container linked-chest,1
proxy-container proxy-container,1
roboport roboport,4
storage-tank storage-tank,3
pump pump,1,2
offshore-pump offshore-pump,1,2
valve one-way-valve,1 overflow-valve,1 top-up-valve,1
lamp small-lamp,1
beacon beacon,3
power-switch power-switch,2
programmable-speaker programmable-speaker,1
display-panel display-panel,1
arithmetic-combinator arithmetic-combinator,1,2
decider-combinator decider-combinator,1,2
constant-combinator constant-combinator,1
selector-combinator selector-combinator,1,2
cargo-landing-pad cargo-landing-pad,8
cargo-bay cargo-bay,4 landing-pad-unloading-bay,4
space-platform-hub space-platform-hub,8
rocket-silo rocket-silo,9
thruster thruster,4,5
asteroid-collector asteroid-collector,3
agricultural-tower agricultural-tower,3
lightning-attractor lightning-rod,1 lightning-collector,2
ammo-turret gun-turret,2 rocket-turret,3 railgun-turret,3
electric-turret laser-turret,2 tesla-turret,3
fluid-turret flamethrower-turret,2,3
artillery-turret artillery-turret,3
turret behemoth-worm-turret,3
wall stone-wall,1
gate gate,1
land-mine land-mine,1
train-stop train-stop,2
rail-support rail-support,3
car car,2,3 tank,3,4
spider-vehicle spidertron,4
unit-spawner biter-spawner,5 spitter-spawner,5
`
  .trim()
  .split("\n")
  .flatMap((row) => {
    const [kind, ...entities] = row.split(" ");
    return entities.map((entity) => {
      const [id, w, h = w] = entity.split(",");
      return [id, kind, Number(w), Number(h)];
    });
  });
const output = new URL("../agent/temp/building-art/", import.meta.url);
const browser = await chromium.launch({ args: ["--disable-background-networking"] });
const moduleRoot = new URL("../web/", import.meta.url);
try {
  const page = await browser.newPage({ viewport: { width: 1380, height: 860 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.host !== "factory-pad-atlas.invalid") return route.abort();
    if (url.pathname === "/")
      return route.fulfill({
        contentType: "text/html",
        body: `<style>
      body { background: #242722; color: #efe1c6; font: 12px system-ui; margin: 9px; }
      #board { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 4px }
      figure { margin: 0; padding: 3px; background: #373b2b; text-align: center }
      canvas { background: #555638; display: block }
      figure canvas { margin: auto }
      figcaption { overflow-wrap: anywhere }
      h2 { margin: 12px 0 4px; font-size: 16px }
    </style><section id="board"></section>`,
      });
    if (!/^\/[a-z-]+\.js$/.test(url.pathname)) return route.abort();
    const source = await readFile(new URL(url.pathname.slice(1), moduleRoot), "utf8");
    return route.fulfill({ contentType: "text/javascript", body: source });
  });
  await page.goto("https://factory-pad-atlas.invalid/");
  const result = await page.evaluate(async (specs) => {
    const { drawBuilding } = await import("/buildings.js");
    const { MapView, object } = await import("/atlas.js");
    const board = document.querySelector("#board");
    const warnings = [];
    for (const pr of specs) {
      const [id, , w, h] = pr;
      const label = board.appendChild(document.createElement("figure"));
      const preview = label.appendChild(document.createElement("canvas"));
      preview.width = 106;
      preview.height = 66;
      const g = preview.getContext("2d");
      for (let dir = 0; dir < 16; dir += 4) {
        const direct = document.createElement("canvas");
        direct.width = direct.height = 160;
        const ctx = direct.getContext("2d");
        ctx.translate(80, 80);
        ctx.scale(4 / Math.max(w, h), 4 / Math.max(w, h));
        const before = ctx.getTransform().toString();
        if (!drawBuilding(ctx, pr, dir, 4, 20)) warnings.push(`unhandled ${id}`);
        if (ctx.getTransform().toString() !== before) warnings.push(`state leak ${id}`);
        const data = ctx.getImageData(0, 0, 160, 160).data;
        if (!data.some((amount, i) => i % 4 === 3 && amount !== 0)) warnings.push(`empty ${id}`);
      }
      for (const [x, size] of [
        [31, 9],
        [80, 16],
      ]) {
        g.save();
        g.translate(x, 32);
        const scale = Math.min(size, 56 / Math.max(w, h)) / 32;
        g.scale(scale, scale);
        object(g, pr, 0, 4, 20);
        g.restore();
      }
      label.appendChild(document.createElement("figcaption")).textContent = id;
    }
    const ids = [
      "stone-furnace",
      "steel-furnace",
      "electric-furnace",
      "assembling-machine-1",
      "assembling-machine-2",
      "assembling-machine-3",
      "passive-provider-chest",
      "requester-chest",
      "roboport",
      "small-lamp",
      "lab",
      "electric-mining-drill",
      "oil-refinery",
      "chemical-plant",
      "storage-tank",
      "pump",
      "boiler",
      "steam-engine",
      "laser-turret",
      "solar-panel",
      "nuclear-reactor",
      "accumulator",
      "fast-transport-belt",
      "rail-signal",
    ];
    const transports = [
      ["fast-transport-belt", "transport-belt", 1, 1],
      ["rail-signal", "rail-signal", 1, 1],
    ];
    const types = ids.map((id) => [...specs, ...transports].find((entity) => entity[0] === id));
    const objects = types.map(([id], i) => {
      const pos = [2.5 + (i % 6) * 5.1, 3 + Math.floor(i / 6) * 5.7];
      const flags = i === 5 ? 1 : i === 2 ? 8 : 4;
      return [
        i + 1,
        pos[0] * 64,
        pos[1] * 64,
        i === 14 ? 4 : 0,
        flags,
        id.includes("assembling")
          ? { alt: [["iron-plate", "item", 42]] }
          : id === "rail-signal"
            ? { signal: "green" }
            : undefined,
      ];
    });
    const background = document.createElement("canvas");
    background.width = background.height = 512;
    const dirt = background.getContext("2d");
    dirt.fillStyle = "#675d3f";
    dirt.fillRect(0, 0, 512, 512);
    dirt.fillStyle = "#6c6447";
    for (let i = 0; i < 2000; i++) dirt.fillRect((i * 53) % 512, (i * 37) % 512, 13, 5);
    const paint = (name, px, alt) => {
      document.body.appendChild(document.createElement("h2")).textContent = name;
      const canvas = document.body.appendChild(document.createElement("canvas"));
      canvas.width = Math.round(px * 31);
      canvas.height = Math.round(px * 23);
      const map = new MapView(
        canvas,
        () => {},
        () => {},
        (err) => warnings.push(err)
      );
      Object.assign(map, {
        active: true,
        scene: {},
        dpr: 1,
        width: canvas.width,
        height: canvas.height,
        camera: { x: 15, y: 11.5, px },
        alt,
      });
      map.tiles.set("0,0", {
        x: 0,
        y: 0,
        live: true,
        bitmap: background,
        types,
        objects,
        wires: [
          [2.5, 3, 7.6, 3, 1, 0, 0],
          [7.6, 3, 12.7, 3, 2, 0, 0],
        ],
      });
      map.draw();
      return [map, canvas];
    };
    const [near] = paint("12 px/tile · cached · wires, transport, warning and ghost", 12, false);
    const [normal, clean] = paint("30 px/tile · cached", 30, false);
    const [, alt] = paint("30 px/tile · cached · ALT", 30, true);
    const [vector] = paint("72 px/tile · vector", 72, true);
    if (clean.toDataURL() === alt.toDataURL()) warnings.push("ALT did not paint separately");
    if (near.sprites.images.size === 0 || normal.sprites.images.size === 0) warnings.push("cache unused");
    if (vector.sprites.images.size !== 0) warnings.push("vector path used sprite cache");
    const untouched = document.createElement("canvas").getContext("2d");
    for (const k of ["transport-belt", "rail-signal", "locomotive", "inserter", "electric-pole", "custom"]) {
      if (drawBuilding(untouched, [k, k], 0, 0, 0)) warnings.push(`unexpected ${k}`);
    }
    return { count: specs.length, warnings, nearSprites: near.sprites.images.size };
  }, specs);
  if (process.argv.includes("--preview")) {
    await mkdir(output, { recursive: true });
    await page.locator("#board").screenshot({ path: fileURLToPath(new URL("buildings-board.png", output)) });
    const maps = page.locator("body > canvas");
    for (const [i, name] of [
      [0, "small"],
      [1, "cached"],
      [2, "alt"],
      [3, "detail"],
    ]) {
      await maps.nth(i).screenshot({ path: fileURLToPath(new URL(`buildings-${name}.png`, output)) });
    }
  }
  console.log({ ...result, errors });
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
