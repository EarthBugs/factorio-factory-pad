// Render our vector mark for Windows and the Factorio portal.
// Pre-rendered icons are checked in. This is only needed when the SVG changes.
import { createRequire } from "node:module";
import { readFile, writeFile } from "node:fs/promises";
const { chromium } = createRequire(import.meta.url)(process.env.FP_PLAYWRIGHT || "playwright-core");
const browser = await chromium.launch({ headless: true });
const source = await readFile("web/logo.svg", "utf8");
try {
  const page = await browser.newPage();
  await page.setContent("<style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>" + source);
  const sizes = [16, 24, 32, 48, 64, 128, 256];
  const header = Buffer.alloc(6 + 16 * sizes.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(sizes.length, 4);
  let offset = header.length;
  const images = [];
  for (const [i, size] of sizes.entries()) {
    await page.setViewportSize({ width: size, height: size });
    const im = await page.screenshot({ omitBackground: true });
    const start = 6 + i * 16;
    header[start] = header[start + 1] = size & 255;
    header.writeUInt16LE(1, start + 4);
    header.writeUInt16LE(32, start + 6);
    header.writeUInt32LE(im.length, start + 8);
    header.writeUInt32LE(offset, start + 12);
    images.push(im);
    offset += im.length;
  }
  await writeFile("host/FactoryPad.ico", Buffer.concat([header, ...images]));
  await page.setViewportSize({ width: 144, height: 144 });
  await page.screenshot({ path: "mod/thumbnail.png", omitBackground: true });
} finally {
  await browser.close();
}
