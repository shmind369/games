// Builds assets/rigs/*.json (rig templates) and every part GLB, then refreshes assets/manifest.json.
// Usage: node tools/build-assets.mjs     (needs Playwright + Chromium)
import { createRequire } from 'module';
import { fileURLToPath, pathToFileURL } from 'url';
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { RIGS } from './rigs.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const assets = path.join(here, '..', 'assets');

fs.mkdirSync(path.join(assets, 'rigs'), { recursive: true });
for (const rig of RIGS) {
  fs.writeFileSync(path.join(assets, 'rigs', rig.id + '.json'), JSON.stringify(rig));
  console.log('rig', rig.id, rig.bones.length + ' bones', rig.slots.length + ' slots');
}
const browser = await chromium.launch({ args: ['--allow-file-access-from-files'] });
const page = await browser.newPage();
page.on('pageerror', e => { console.error(e); process.exitCode = 1; });
await page.goto(pathToFileURL(path.join(here, 'build-assets.html')).href);
const parts = await page.evaluate(() => window.buildAll());
await browser.close();
for (const p of parts) {
  const f = path.join(assets, p.file);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, Buffer.from(p.b64, 'base64'));
}
console.log('wrote', parts.length, 'parts,', Math.round(parts.reduce((s, p) => s + p.b64.length * 0.75, 0) / 1024) + ' KB');
execFileSync(process.execPath, [path.join(here, 'update-manifest.mjs')], { stdio: 'inherit' });
