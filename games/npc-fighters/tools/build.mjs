// Builds every fighter GLB part (and assets/rig.json) from tools/fighter-lib.js + the NPC GENERATOR part library,
// then writes assets/manifest.json from assets/config.json.
// Usage: node tools/build.mjs     (needs Playwright + Chromium)
import { createRequire } from 'module';
import { fileURLToPath, pathToFileURL } from 'url';
import fs from 'fs';
import path from 'path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const assets = path.join(here, '..', 'assets');
const texDir = path.join(here, '..', '..', 'npc-generator', 'tools', 'eye-tex');

const textures = {};
for (const f of fs.readdirSync(texDir).filter(f => f.endsWith('.png'))) textures[f.replace('.png', '')] = 'data:image/png;base64,' + fs.readFileSync(path.join(texDir, f)).toString('base64');
const texMeta = JSON.parse(fs.readFileSync(path.join(texDir, 'eyes.json'), 'utf8'));

const browser = await chromium.launch({ args: ['--allow-file-access-from-files'] });
const page = await browser.newPage();
page.on('pageerror', e => { console.error(e); process.exitCode = 1; });
await page.goto(pathToFileURL(path.join(here, 'build.html')).href);
const res = await page.evaluate(([t, m]) => window.buildAll(t, m), [textures, texMeta]);
await browser.close();
fs.writeFileSync(path.join(assets, 'rig.json'), JSON.stringify(res.rig, null, 2) + '\n');
const config = JSON.parse(fs.readFileSync(path.join(assets, 'config.json'), 'utf8'));
const parts = {};
for (const cat of config.categories) parts[cat.id] = cat.optional ? [{ id: 'none', name: cat.noneName || 'なし', file: null }] : [];
for (const p of res.parts) {
  const f = path.join(assets, p.file);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, Buffer.from(p.b64, 'base64'));
  const e = { id: p.meta.id, name: p.meta.name, file: p.file };
  for (const k of ['excludes', 'fit', 'weight', 'styles']) if (p.meta[k] != null) e[k] = p.meta[k];
  parts[p.meta.category].push(e);
  console.log('wrote', p.file, fs.statSync(f).size, 'bytes');
}
fs.writeFileSync(path.join(assets, 'manifest.json'), JSON.stringify(Object.assign({}, config, { parts }), null, 2) + '\n');
console.log('manifest.json updated');
