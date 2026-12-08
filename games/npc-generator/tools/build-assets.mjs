// Builds every GLB part (and assets/rig.json) from tools/part-lib.js, then refreshes the manifest.
// Usage: node tools/build-assets.mjs     (needs Playwright + Chromium)
import { createRequire } from 'module';
import { fileURLToPath, pathToFileURL } from 'url';
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const assets = path.join(here, '..', 'assets');

const browser = await chromium.launch({ args: ['--allow-file-access-from-files'] });
const page = await browser.newPage();
page.on('pageerror', e => { console.error(e); process.exitCode = 1; });
await page.goto(pathToFileURL(path.join(here, 'build-assets.html')).href);
const texDir = path.join(here, 'eye-tex');
const textures = {};
for (const f of fs.readdirSync(texDir).filter(f => f.endsWith('.png'))) textures[f.replace('.png', '')] = 'data:image/png;base64,' + fs.readFileSync(path.join(texDir, f)).toString('base64');
const texMeta = JSON.parse(fs.readFileSync(path.join(texDir, 'eyes.json'), 'utf8'));
const res = await page.evaluate(([t, m]) => window.buildAll(t, m), [textures, texMeta]);
await browser.close();
fs.writeFileSync(path.join(assets, 'rig.json'), JSON.stringify(res.rig, null, 2) + '\n');
for (const p of res.parts) {
  const f = path.join(assets, p.file);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, Buffer.from(p.b64, 'base64'));
  console.log('wrote', p.file, fs.statSync(f).size, 'bytes');
}
execFileSync(process.execPath, [path.join(here, 'update-manifest.mjs')], { stdio: 'inherit' });
