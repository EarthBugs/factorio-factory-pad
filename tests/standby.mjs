// Only the disposable scenario provides the test interface. Never install a
// startup entry, open a LAN listener, or touch an actual save in this test.
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { resolve } from "node:path";
import { createServer } from "node:net";
import { fixture, waitGame, assert, delay, folder, script } from "./support.mjs";
import { resetScenario } from "./scenario.mjs";
import { chromium } from "playwright-core";
const trigger = await resetScenario({ headless: true });
const port = Number(process.env.FP_WEB_PORT);
assert(script && (await fixture()).pairDriver && port === 34946 && process.env.FP_GAME_PORT === "34875");
const url = "http://127.0.0.1:" + port + "/";
const closed = async () => {
  const check = createServer();
  check.listen(port, "127.0.0.1");
  await once(check, "listening");
  check.close();
};
await closed();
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
