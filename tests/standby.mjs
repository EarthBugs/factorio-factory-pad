// Only the disposable scenario provides the test interface. Never install a
// startup entry, open a LAN listener, or touch an actual save in this test.
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { resolve } from "node:path";
import { createServer } from "node:net";
import { createSocket } from "node:dgram";
import { randomBytes } from "node:crypto";
import { fixture, waitGame, assert, delay, folder, script } from "./support.mjs";
import { resetScenario } from "./scenario.mjs";
import { chromium } from "playwright-core";
const trigger = await resetScenario({ headless: true });
const port = Number(process.env.FP_WEB_PORT);
assert(script && (await fixture()).pairDriver && port === 34946 && process.env.FP_GAME_PORT === "34875");
const url = "http://127.0.0.1:" + port + "/";
const legacyMod = process.env.FP_FIXTURE?.includes("-legacy-web");
const closed = async () => {
  const check = createServer();
  check.listen(port, "127.0.0.1");
  await once(check, "listening");
  check.close();
};
await closed();
if (!legacyMod && !(await fixture()).share) {
  await trigger("SHARE");
  const guide = await waitGame((s) => s.share?.setup, "guide before helper starts");
  assert.equal(guide.share.label[0], "factory-pad.missing");
  assert.equal(guide.share.action[0], "factory-pad.check");
  assert.equal(guide.share.setup.launch, "--enable-lua-udp 34871");
  assert.equal(guide.share.setup.url, "https://github.com/EarthBugs/factorio-factory-pad/releases");
  assert.match(guide.share.setup.asset, /^FactoryPad-Windows_\d+\.\d+\.\d+\.zip$/);
  assert.equal(guide.share.setup.sections, 7);
  console.log("PASS scrollable first-run guide, copyable download URL and Steam launch option");
  // Ask for sharing, then announce an old helper only on the isolated game.
  // The mismatch has to cancel the pending request, even if a URL is sent.
  await trigger("SHARE");
  const legacy = createSocket("udp4");
  try {
    legacy.bind(0, "127.0.0.1");
    await once(legacy, "listening");
    const probe = "FPWEB:" + randomBytes(16).toString("hex") + ":";
    const manifest = once(legacy, "message", { signal: AbortSignal.timeout(3000) });
    legacy.send(probe + "0.0.2", 34875, "127.0.0.1");
    assert((await manifest)[0].toString().startsWith(probe));
    await waitGame(s => s.share?.label?.[1] === "0.0.2", "old manual helper shown in game");
    for (const version of [undefined, "0.0.1", "0.3.0", "bogus"]) {
      const key = "FPUI:" + randomBytes(16).toString("hex") + ":";
      const reply = once(legacy, "message", { signal: AbortSignal.timeout(3000) });
      legacy.send(key + JSON.stringify({ url, code: "", peer: "", version }), 34875, "127.0.0.1");
      assert.equal((await reply)[0].toString(), key + "0");
      const rejected = await waitGame(
        (s) => s.share?.label?.[0] === "factory-pad.mismatch" &&
          s.share.label[1] === (!version || version === "bogus" ? "?" : version),
        "mismatched helper rejected"
      );
      assert.equal(rejected.share.setup.asset, guide.share.setup.asset);
      assert.equal(rejected.share.setup.sections, 3);
      assert.equal(rejected.share.action[0], "factory-pad.select-download");
      assert.equal(rejected.share.label[2], guide.share.setup.asset.slice("FactoryPad-Windows_".length, -4));
      assert(!rejected.share.url);
    }
    const temporary = randomBytes(16).toString("hex");
    const report = async (expected, extra = {}) => {
      const key = "FPUI:" + randomBytes(16).toString("hex") + ":";
      const reply = once(legacy, "message", { signal: AbortSignal.timeout(3000) });
      const version = guide.share.setup.asset.slice("FactoryPad-Windows_".length, -4);
      legacy.send(key + JSON.stringify({ url, code: "12345678", peer: "", version, temporary, ...extra }), 34875, "127.0.0.1");
      assert.equal((await reply)[0].toString(), key + expected);
    };
    await report("1", { version: "0.3.0", helperVersion: "0.10.0" });
    await waitGame(s => s.share?.url === url && s.share.action[0] === "factory-pad.stop", "temporary QR and stop button");
    for (const action of ["ALLOW","DENY"]) {
      const extra={request:randomBytes(16).toString("hex"),ip:action==="ALLOW"?"172.20.10.4":"172.20.10.5"};
      await report("1",extra);
      await waitGame(s => s.share?.request===extra.ip, "pending IP in QR panel");
      await trigger(action);
      await waitGame(s => !s.share?.request, "decision submitted");
      await report(action.toLowerCase()+":"+extra.request,extra);
    }
    await report("1");
    await trigger("SHARE");
    await waitGame(s => s.share?.action[0] === "factory-pad.start", "stop requested");
    await report("stop");
    await report("stop");
    console.log("PASS temporary session reports the URL and respects in-game stop");
  } finally {
    legacy.close();
  }
  console.log("PASS outdated and unversioned helpers cannot start sharing");
}
const host = spawn(
  "powershell.exe",
  [
    "-NoProfile",
    "-File",
    script,
    "-Standby",
    "-Address",
    "127.0.0.1",
    "-Port",
    String(port),
    "-GamePort",
    "34875",
    "-PreferencesDirectory",
    resolve(folder, "standby", String(Date.now())),
  ],
  { windowsHide: true, stdio: ["ignore", "inherit", "inherit"] }
);
const ended = once(host, "exit");
let browser;
try {
  await delay(2600);
  assert.equal(host.exitCode, null);
  await closed();
  await trigger("SHARE");
  const ui = await waitGame((s) => s.share?.url === url, "in-game switch opened the web page", 8000);
  execFileSync(
    "dotnet",
    [resolve("tests/host/bin/Release/net10.0-windows/FactoryPad.Checks.dll"), "--address", url],
    { input: ui.share.matrix.join("/") + "\n", stdio: ["pipe", "inherit", "inherit"] }
  );
  assert.equal((await (await fetch(url + "pairing")).json()).required, true);
  const home = await fetch(url);
  const source = home.headers.get("X-FactoryPad-Web");
  if (legacyMod) {
    assert.match(source, /^embedded\//);
    assert.match(await home.text(), /lodThreshold/);
    console.log("PASS legacy mod can use helper fallback with LOD");
  } else {
    assert.match(source, /^mod\/\d+\.\d+\.\d+\/[A-F0-9]{64}$/);
    assert.match(await home.text(), /<html data-mod-web data-script lang=/);
  }
  if (process.env.FP_FIXTURE?.includes("-next-web")) {
    const extra = await fetch(url + "upgrade-probe.js");
    assert.equal(extra.headers.get("X-FactoryPad-Web"), source);
    assert.equal(await extra.text(), "export default '" + source.split("/")[1] + "';");
    console.log("PASS new asset available from newer mod alone", source.slice(0, 9));
  }
  assert.equal((await fetch(url + "browser.txt")).status, 404);
  assert.equal((await fetch(url + "control.lua")).status, 404);
  assert.equal((await fetch(url + "lod.js")).headers.get("X-FactoryPad-Web"), source);
  await trigger("PAIR");
  await waitGame((s) => s.pairing === false, "changed in-game setting");
  await delay(1150);
  browser = await chromium.launch({ headless: true, args: ["--no-proxy-server"] });
  const page = await browser.newPage({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
  });
  await page.goto(url);
  await page.waitForSelector("#screen[data-map=ready]", { timeout: 10000 });
  await waitGame((s) => s.share?.label?.[0] === "factory-pad.connected", "live phone connection");
  await trigger("SHARE");
  await waitGame((s) => s.share?.label?.[0] === "factory-pad.idle", "stopped through game");
  await closed();
  await browser.close();
  await trigger("SHARE");
  await waitGame((s) => s.share?.url === url, "reopened");
  await trigger("SHARE");
  await waitGame((s) => s.share?.label?.[0] === "factory-pad.idle", "closed again");
  await closed();
} finally {
  if (browser?.isConnected()) await browser.close();
  if (host.exitCode === null) host.kill();
  await ended;
}
