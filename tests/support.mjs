import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { resolve } from "node:path";
import assert from "node:assert/strict";
export { delay, assert };

export const folder = resolve("agent", "temp", "browser");
export const urlHost = process.env.FP_BIND || "127.0.0.1";
export const executable = process.env.FP_EXE || resolve("dist", "FactoryPad.exe");
export const script = process.env.FP_PS1;
// Isolated Factorio instances run with --mod-directory outside AppData.
if (process.env.FP_FIXTURE && process.env.FP_GAME_PORT && process.env.FP_GAME_PORT !== "34871") {
  process.env.FACTORYPAD_MOD_DIRECTORY = resolve(process.env.FP_FIXTURE, "../../mods");
}
const port = process.env.FP_WEB_PORT || "34870";
export async function setup(bridge = false, preferences = resolve(folder, "defaults")) {
  await mkdir(folder, { recursive: true });
  const { chromium } = createRequire(import.meta.url)(process.env.FP_PLAYWRIGHT || "playwright-core");
  const args = bridge
    ? [resolve("tests/host/bin/Release/net10.0-windows/FactoryPad.Checks.dll"), "--bridge"]
    : script
      ? [
          "-NoProfile",
          "-File",
          resolve(script),
          "-Console",
          "-PreferencesDirectory",
          preferences,
          "-Address",
          urlHost,
          "-Port",
          port,
          "-GamePort",
          process.env.FP_GAME_PORT || "34871",
        ]
      : [
          "--console",
          "--preferences-directory",
          preferences,
          "--bind",
          urlHost,
          "--port",
          port,
          "--game-port",
          process.env.FP_GAME_PORT || "34871",
        ];
  const processHost = spawn(bridge ? "dotnet" : script ? "powershell.exe" : executable, args, {
    stdio: ["pipe", "pipe", "inherit"],
    windowsHide: true,
  });
  processHost.on("error", (e) => console.error(e.message));
  const reader = createInterface({ input: processHost.stdout, crlfDelay: Infinity });
  const line = async () => {
    const [s] = await once(reader, "line", { signal: AbortSignal.timeout(16000) });
    return JSON.parse(s);
  };
  try {
    const { url, code, required } = await line();
    const browser = await chromium.launch({ headless: true, args: ["--no-proxy-server"] });
    const fail = [];
    const open = async (touch = true, width = 844, height = 390, locale = "zh-CN") => {
      const page = await browser.newPage({
        viewport: { width, height },
        hasTouch: touch,
        isMobile: touch,
        locale,
      });
      page.on("pageerror", (err) => {
        fail.push(err.message);
        console.error(err.message);
      });
      page.on("console", (msg) => {
        if (msg.type() === "error" && !msg.text().includes("403")) console.error(msg.text().slice(0, 200));
      });
      page.setDefaultTimeout(6500);
      if (touch) touchPages.add(page);
      await page.goto(url);
      return page;
    };
    return {
      url,
      code,
      required,
      command: async (cmd) => {
        assert(!bridge);
        const v = line();
        processHost.stdin.write(cmd + "\n");
        return v;
      },
      open,
      browser,
      probe: async (cmd = "events") => {
        assert(bridge);
        const response = line();
        processHost.stdin.write(cmd + "\n");
        return await response;
      },
      reset: async () => {
        const v = line();
        processHost.stdin.write("reset\n");
        return (await v).code;
      },
      stop: async () => {
        await browser.close();
        const done = once(processHost, "exit", { signal: AbortSignal.timeout(10000) });
        processHost.stdin.end("stop\n");
        await done;
        assert.deepEqual(fail, []);
      },
    };
  } catch (e) {
    processHost.stdin.end("stop\n");
    throw e;
  }
}
const touchPages = new WeakSet();
export async function login(page, code, mode) {
  if (mode) await page.locator('[data-mode="' + mode + '"]').click();
  await page.fill("#code", code);
  if (touchPages.has(page)) await page.tap("#join");
  else await page.click("#join");
}
export const shot = (page, name) => page.screenshot({ path: resolve(folder, name + ".png") });
export async function frame(page, name) {
  const data = await page.locator("#screen").evaluate((el) => el.toDataURL("image/png").split(",")[1]);
  await writeFile(resolve(folder, name + ".png"), Buffer.from(data, "base64"));
}
export async function fixture() {
  const path = process.env.FP_FIXTURE || resolve("agent", "temp", "engine", "script-output", "fixture.json");
  for (let i = 0; i < 8; i++) {
    try {
      return JSON.parse(await readFile(path, "utf8"));
    } catch (e) {
      if (i === 7) throw e;
      await delay(35);
    }
  }
}
export async function waitGame(fn, title, timeout = 3000) {
  const start = Date.now();
  let s;
  do {
    s = await fixture();
    if (fn(s)) {
      console.log("PASS", title, Date.now() - start + " ms");
      return s;
    }
    await delay(65);
  } while (Date.now() - start < timeout);
  throw Error("Failed: " + title + " " + JSON.stringify(s).slice(0, 1200));
}
