import { setup, login, shot, assert, delay } from "./support.mjs";
import { request } from "node:http";
import { gunzipSync } from "node:zlib";
const { url, code, open, reset, stop } = await setup();
const readAsset = (path, encoding) =>
  new Promise((resolve, reject) => {
    const req = request(new URL(path, url), { headers: { "Accept-Encoding": encoding } }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () =>
        resolve({ data: Buffer.concat(chunks), headers: res.headers, status: res.statusCode })
      );
      res.on("error", reject);
    });
    req.on("error", reject);
    req.end();
  });
const status = (path, headers = {}) =>
  new Promise((resolve, reject) => {
    const req = request(new URL(path, url), { headers }, (res) => {
      res.resume();
      resolve(res.statusCode);
    });
    req.on("error", reject);
    req.end();
  });
try {
  let plain = 0,
    compressed = 0;
  for (const file of [
    "/",
    "/app.js",
    "/atlas.js",
    "/belt-items.js",
    "/world.js",
    "/transport.js",
    "/stream.js",
    "/buildings.js",
    "/widgets.js",
    "/machines.js",
    "/game-icons.js",
    "/lod.js",
    "/review.js",
    "/guides.js",
    "/trains.js",
    "/plans.js",
    "/drawers.js",
    "/networks.js",
    "/overview.js",
    "/icons-tools.js",
    "/icons-logistics.js",
    "/icons-factory.js",
    "/icons-materials.js",
    "/station.js",
    "/gestures.js",
    "/panel.js",
    "/locale.js",
    "/app.css",
    "/logo.svg",
  ]) {
    const raw = await readAsset(file, "gzip;q=0, identity");
    const small = await readAsset(file, "br, GZip, deflate");
    assert.equal(raw.status, 200);
    assert.equal(small.status, 200);
    assert.equal(raw.headers["content-encoding"], undefined);
    assert.equal(small.headers["content-encoding"], "gzip");
    assert.equal(small.headers.vary, "Accept-Encoding");
    assert.equal(small.headers["cache-control"], "no-store");
    assert.equal(+small.headers["content-length"], small.data.length);
    assert.deepEqual(gunzipSync(small.data), raw.data);
    plain += raw.data.length;
    compressed += small.data.length;
  }
  assert(compressed < plain / 2);
  assert.equal((await readAsset("/pairing", "gzip")).headers["content-encoding"], undefined);
  console.log("PASS identical static files with and without gzip", { plain, compressed });
  for (const file of [
    "/.git/config",
    "/mod/info.json",
    "/../README.md",
    "/capture",
    "/video",
    "/api/command",
  ])
    assert.equal(await status(file), 404);
  assert.equal(await status("/", { Host: "fake.lan:34870" }), 403);
  assert.equal(await status("/connect", { Origin: "https://unrelated.invalid" }), 403);
  console.log("PASS static resource allowlist, Host and Origin");
  const english = await open(true, 360, 720, "en-US");
  await english.getByText("Connect to FactoryPad").waitFor();
  await shot(english, "pair-english");
  await english.tap("#pair [data-language]");
  await english.getByText("连接掌上工厂").waitFor();
  await english.reload();
  await english.getByText("连接掌上工厂").waitFor();
  await english.close();
  console.log("PASS English and Chinese language switch");
  const phone = await open(true, 390, 844);
  await phone.tap("#login [data-mode=desktop]");
  assert.equal(await phone.locator("#login [data-mode=desktop]").getAttribute("aria-pressed"), "true");
  await phone.tap("#login [data-mode=touch]");
  assert.equal(await phone.locator("[data-mode=touch]").evaluate((el) => el.classList.contains("on")), true);
  await shot(phone, "pair-portrait");
  await login(phone, code === "00000000" ? "11111111" : "00000000");
  await phone.getByText("配对码不正确或已更换").waitFor();
  assert(await phone.locator("#player").isHidden());
  console.log("PASS invalid pairing blocked");
  await login(phone, code);
  await phone.waitForSelector("#player");
  for (const target of ["#player:not(.touch)", "#player.touch"]) {
    const welcome = phone.waitForEvent("websocket").then((socket) =>
      socket.waitForEvent("framereceived", {
        predicate: ({ payload }) => typeof payload === "string" && JSON.parse(payload).type === "welcome",
        timeout: 6500
      })
    );
    await phone.tap('[data-do="menu"]');
    await phone.tap("#switch");
    await welcome;
    await phone.waitForSelector(target);
  }
  console.log("PASS touch-only browser switched from Simple to Stream and back");
  const guest = await open(false, 1280, 720);
  await guest.waitForSelector('#login [data-mode="touch"][aria-pressed="true"]');
  assert(await guest.locator('#login [data-mode="desktop"]').isVisible());
  await login(guest, code);
  await guest.getByText("已有设备在控制游戏", { exact: false }).waitFor();
  console.log("PASS exclusive control");
  const next = await reset();
  await phone.getByText("配对码不正确或已更换").waitFor();
  await delay(300);
  await login(guest, next, "desktop");
  await guest.waitForSelector("#player:not(.touch)");
  await guest.waitForSelector("#tools", { state: "hidden" });
  console.log("PASS revoke, rotate and re-pair");
  await guest.click("[data-do=menu]");
  await guest.click("[data-do=leave]");
  await guest.waitForSelector("#login");
  const limitCode = await reset();
  for (let i = 0; i < 8; i++) {
    await login(guest, limitCode === "10000000" ? "10000001" : "10000000");
    await guest.getByText("配对码不正确或已更换").waitFor();
  }
  await login(guest, limitCode);
  await guest.getByText("尝试次数过多", { exact: false }).waitFor();
  console.log("PASS short code rate limit");
} finally {
  await stop();
}
