// Rebuilds assets/manifest.json from assets/config.json + the GLB parts on disk.
// Adding a part = drop a GLB skinned to assets/rig.json into its folder and run: node tools/update-manifest.mjs
// Metadata comes from the node extras "fighterPart": {id, name, fit, styles, weight, morphs}.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url));
const assets = path.join(here, '..', 'assets');
const config = JSON.parse(fs.readFileSync(path.join(assets, 'config.json'), 'utf8'));
const readGlbJson = f => { const b = fs.readFileSync(f); if (b.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB: ' + f); return JSON.parse(b.slice(20, 20 + b.readUInt32LE(12)).toString('utf8')); };
const parts = {};
for (const cat of config.categories) {
  const dir = path.join(assets, cat.dir), list = [];
  for (const f of (fs.existsSync(dir) ? fs.readdirSync(dir) : []).filter(f => /\.glb$/i.test(f)).sort()) {
    const json = readGlbJson(path.join(dir, f));
    const meta = (json.nodes || []).map(n => n.extras && n.extras.fighterPart).find(Boolean) || {};
    const id = meta.id || path.basename(f, '.glb'), e = { id, name: meta.name || id, file: cat.dir + '/' + f };
    for (const k of ['fit', 'styles', 'weight', 'morphs', 'bone']) if (meta[k] != null) e[k] = meta[k];
    list.push(e);
  }
  parts[cat.id] = list;
  console.log(cat.id.padEnd(7), list.map(p => p.id).join(', '));
}
fs.writeFileSync(path.join(assets, 'manifest.json'), JSON.stringify(Object.assign({ generated: new Date().toISOString().slice(0, 10) }, config, { parts }), null, 2) + '\n');
console.log('manifest.json updated');
