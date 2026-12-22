// Exercise the real console and browser. All test settings live under agent/temp.
import { resolve } from "node:path";
import { readFile } from "node:fs/promises";
import { createSocket } from "node:dgram";
import { setup, script, folder, assert, delay, fixture, waitGame, shot, login } from "./support.mjs";
const directory = resolve(folder, "pairing", Date.now() + "-" + process.pid);
const pref = async () =>
  JSON.parse(await readFile(resolve(directory, "factory-pad.preferences.json"), "utf8"));
const waitPref = async (key, value) => {
  for (let i = 0; i < 40; i++) {
    try {
      if ((await pref())[key] === value) return;
    } catch (e) {
      // A polling read can race File.Replace on a network share.
      if (e.code !== "ENOENT") throw e;
    }
    await delay(65);
  }
  assert.equal((await pref())[key], value);
};
const native = !!(script && process.env.FP_FIXTURE && (await fixture()).pairDriver);
const gameSetting = async (setting, value) => {
  const info = await fixture();
  assert(info.pocket && info.scenario === "pad-test" && /^\d+$/.test(info.seed));
  const sock = createSocket("udp4");
  try {
    await new Promise((ok, no) =>
      sock.send(
        "PAD-TEST-" + setting + ":" + info.seed + (value === undefined ? "" : ":" + value),
        Number(process.env.FP_GAME_PORT || 34871),
        "127.0.0.1",
        (err) => (err ? no(err) : ok())
      )
    );
  } finally {
    sock.close();
  }
};
const waitForField = async (page, enabled) => {
  await page.waitForSelector(enabled ? "#code" : "#noCodePrompt");
  assert.equal(await page.locator("#code").isDisabled(), !enabled);
  assert.equal(await page.locator("#code").isVisible(), enabled);
};
let host = await setup(false, directory);
try {
  assert.equal(host.required, true);
  assert.equal((await host.command("status")).allowBackground, true);
  const a = await host.open(true, 390, 844);
  if (native) await waitGame((s) => s.pairing === true, "default state reaches the game");
  assert.equal((await fetch(host.url + "factory-pad.preferences.json")).status, 404);
  const state = async () => (await fetch(host.url + "pairing")).json();
  assert.deepEqual(await state(), { required: true });
  const update = await fetch(host.url + "pairing", { method: "POST" });
  assert(!update.ok);
  assert.deepEqual(await state(), { required: true });
  assert.equal((await host.command("P")).required, false);
  assert.deepEqual(await pref(), { requirePairingCode: false, subnetExemptions: "" });
  await waitForField(a, false);
  if (native) await waitGame((s) => s.pairing === false, "script P updates runtime-per-user setting");
  await shot(a, script ? "no-code-ps" : "no-code-exe");
  await a.click("#join");
  await a.waitForSelector("#player");
  if (native) await a.waitForSelector("#screen[data-map=ready]", { timeout: 12000 });
  const guest = await host.open(false, 960, 600);
  await waitForField(guest, false);
  await guest.click("#join");
  await guest.getByText("已有设备在控制游戏", { exact: false }).waitFor();
  console.log("PASS default on, no browser write route, P disables code and keeps exclusive control");
  if (native) {
    await gameSetting("PAIR");
    await waitGame((s) => s.pairing === true, "real Factorio per-player setting switched to require a code");
  } else assert.equal((await host.command("P")).required, true);
  await waitForField(a, true);
  await waitPref("requirePairingCode", true);
  assert.deepEqual(await pref(), { requirePairingCode: true, subnetExemptions: "" });
  assert(await a.locator("#player").isHidden());
  const restored = await host.command("status");
  assert(restored.required && /^\d{8}$/.test(restored.code));
  assert.notEqual(restored.code, host.code);
  await login(a, restored.code);
  await a.waitForSelector("#player");
  if (native) {
    await a.waitForSelector("#screen[data-map=ready]", { timeout: 12000 });
    assert((await fixture()).remote, "reconnecting must stay in remote view");
    console.log("PASS code-free entry and re-pair both open the map without a second tap");
    await gameSetting("PAIR");
    await waitGame((s) => s.pairing === false, "game setting switches back off");
  } else await host.command("P");
  await waitForField(a, false);
  assert.deepEqual(await pref(), { requirePairingCode: false, subnetExemptions: "" });
  console.log("PASS required again, revoke open client, rotate code and sync both directions");
} finally {
  await host.stop();
}
host = await setup(false, directory);
try {
  assert.equal(host.required, false);
  assert.equal(host.code, "");
  const page = await host.open(true, 360, 720, "en-US");
  await page.waitForSelector("#player");
  assert(
    await page.locator("#player.touch").isVisible(),
    "touch-only auto-enters simple mode without a code"
  );
  const code = await host.reset();
  assert.match(code, /^\d{8}$/);
  await waitForField(page, true);
  assert.deepEqual(await pref(), { requirePairingCode: true, subnetExemptions: "" });
  if (native) await waitGame((s) => s.pairing === true, "reset restores game setting too");
  console.log("PASS persisted after restart and local R requires a new code");
  assert.equal((await host.command("status")).allowBackground, true);
  assert.equal((await host.command("B")).allowBackground, false);
  assert.deepEqual(await pref(), { requirePairingCode: true, subnetExemptions: "", allowBackground: false });
  await host.stop();
  host = await setup(false, directory);
  assert.equal((await host.command("status")).allowBackground, false);
  assert.deepEqual(await (await fetch(host.url + "pairing")).json(), { required: true });
  assert.equal((await host.command("B")).allowBackground, true);
  assert.deepEqual(await pref(), { requirePairingCode: true, subnetExemptions: "" });
  console.log("PASS background mode defaults on for old and new profiles, opt-out survives restart");
  if (script) {
    const extra = "172.16.0.0/16, 192.168.50.0/24";
    const response = await host.command("N 172.16.23.4/16; 192.168.50.8/24, 172.16.0.0/16");
    assert.equal(response.subnetExemptions, extra);
    assert.deepEqual(await pref(), { requirePairingCode: true, subnetExemptions: extra });
    assert.deepEqual(await (await fetch(host.url + "pairing")).json(), { required: true });
    if (native) {
      await waitGame((s) => s.subnetExemptions === extra, "script N updates the game text field");
      await gameSetting("SUBNETS", "0.0.0.0/0");
      await waitGame((s) => s.subnetExemptions === "0.0.0.0/0", "invalid input reached the game setting");
      await waitGame((s) => s.subnetExemptions === extra, "invalid game CIDR restores the saved value");
      assert.equal((await pref()).subnetExemptions, extra);
      await gameSetting("SUBNETS", "172.20.3.4/27");
      await waitGame((s) => s.subnetExemptions === "172.20.3.0/27", "game edit is accepted and normalized");
      assert.deepEqual(await pref(), { requirePairingCode: true, subnetExemptions: "172.20.3.0/27" });
    }
  }
} finally {
  await host.stop();
}
if (script) {
  host = await setup(false, directory);
  try {
    assert.equal(
      (await host.command("status")).subnetExemptions,
      native ? "172.20.3.0/27" : "172.16.0.0/16, 192.168.50.0/24"
    );
    if (native) {
      await gameSetting("SUBNETS", "");
      await waitPref("subnetExemptions", "");
    } else {
      assert.equal((await host.command("N ")).subnetExemptions, "");
    }
    assert.deepEqual(await pref(), { requirePairingCode: true, subnetExemptions: "" });
    console.log("PASS subnet preferences survive restart and can be cleared independently of pairing");
  } finally {
    await host.stop();
  }
}
