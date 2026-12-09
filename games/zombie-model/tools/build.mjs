// Builds assets/zombie.glb from tools/zombie-lib.js + the NPC GENERATOR part library.
// Usage: node tools/build.mjs     (needs Playwright + Chromium)
import { createRequire } from 'module';
import { fileURLToPath, pathToFileURL } from 'url';
import fs from 'fs';
import path from 'path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const browser = await chromium.launch({ args: ['--allow-file-access-from-files'] });
const page = await browser.newPage();
page.on('pageerror', e => { console.error(e); process.exitCode = 1; });
await page.goto(pathToFileURL(path.join(here, 'build.html')).href);
const b64 = await page.evaluate(() => window.buildAll());
await browser.close();
const out = path.join(here, '..', 'assets', 'zombie.glb');
fs.writeFileSync(out, Buffer.from(b64, 'base64'));
console.log('wrote', out, fs.statSync(out).size, 'bytes');
