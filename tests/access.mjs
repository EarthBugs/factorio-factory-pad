import { setup, login, shot, assert, delay } from "./support.mjs";
import { request } from "node:http";
const { url, code, open, reset, stop } = await setup();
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
  assert.equal(await status("/"), 200);
  for (const file of ["/app.js", "/gestures.js", "/panel.js", "/locale.js", "/app.css", "/logo.svg"])
    assert.equal(await status(file), 200);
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
  assert.equal(await phone.locator("[data-mode=touch]").evaluate((el) => el.classList.contains("on")), true);
  await shot(phone, "pair-portrait");
  await login(phone, code === "00000000" ? "11111111" : "00000000");
  await phone.getByText("配对码不正确或已更换").waitFor();
  assert(await phone.locator("#player").isHidden());
  console.log("PASS invalid pairing blocked");
  await login(phone, code);
  await phone.waitForSelector("#player");
  const guest = await open(false, 1280, 720);
  await login(guest, code);
  await guest.getByText("已有设备在控制游戏", { exact: false }).waitFor();
  console.log("PASS exclusive control");
  const next = await reset();
  await phone.getByText("配对码不正确或已更换").waitFor();
  await delay(300);
  await login(guest, next);
  await guest.waitForSelector("#player");
  assert(await guest.locator("#tools").isHidden());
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
