// Rebuilds assets/manifest.json from assets/config.json + the GLB parts and rig templates on disk.
// Adding a part  = drop a GLB into its folder (node extras "monsterPart": {id,name,anchors,prefer,weight}) and run this.
// Adding a rig   = drop a rig JSON into assets/rigs/ and run this.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url));
const assets = path.join(here, '..', 'assets');
const config = JSON.parse(fs.readFileSync(path.join(assets, 'config.json'), 'utf8'));

function readGlbJson(file) {
  const b = fs.readFileSync(file);
  if (b.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB: ' + file);
  return JSON.parse(b.slice(20, 20 + b.readUInt32LE(12)).toString('utf8'));
}
const parts = {};
for (const cat of config.categories) {
  const dir = path.join(assets, cat.dir), list = [];
  if (cat.none) list.push({ id: 'none', name: 'なし', file: null });
  for (const f of (fs.existsSync(dir) ? fs.readdirSync(dir) : []).filter(f => /\.glb$/i.test(f)).sort()) {
    const json = readGlbJson(path.join(dir, f));
    const meta = (json.nodes || []).map(n => n.extras && n.extras.monsterPart).find(Boolean) || {};
    const id = meta.id || path.basename(f, '.glb');
    const e = { id, name: meta.name || id, file: cat.dir + '/' + f };
    for (const k of ['anchors', 'prefer', 'weight', 'bulk', 'eyeColor']) if (meta[k] != null) e[k] = meta[k];
    list.push(e);
  }
  parts[cat.id] = list;
  console.log(cat.id.padEnd(7), list.map(p => p.id).join(', '));
}
const rigs = fs.readdirSync(path.join(assets, 'rigs')).filter(f => f.endsWith('.json'))
  .map(f => ({ r: JSON.parse(fs.readFileSync(path.join(assets, 'rigs', f), 'utf8')), f }))
  .sort((a, b) => (a.r.order || 99) - (b.r.order || 99))
  .map(({ r, f }) => ({ id: r.id, name: r.name, sub: r.sub, file: 'rigs/' + f }));
console.log('rigs   ', rigs.map(r => r.id).join(', '));
fs.writeFileSync(path.join(assets, 'manifest.json'), JSON.stringify(Object.assign({ generated: new Date().toISOString().slice(0, 10) }, config, { rigs, parts }), null, 2) + '\n');
console.log('manifest.json updated');
