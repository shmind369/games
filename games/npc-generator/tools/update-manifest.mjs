// Scans assets/<category dir>/*.glb and rebuilds assets/manifest.json from assets/config.json.
// Adding a part = drop a GLB (built on the common rig) into its folder and run:  node tools/update-manifest.mjs
// Part metadata is read from the GLB itself (node extras "npcPart": {id, name, excludes, fit, weight, morphs});
// without it, the file name becomes the id and the name.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url));
const assets = path.join(here, '..', 'assets');
const config = JSON.parse(fs.readFileSync(path.join(assets, 'config.json'), 'utf8'));

function readGlbJson(file) {
  const b = fs.readFileSync(file);
  if (b.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB: ' + file);
  const len = b.readUInt32LE(12);
  return JSON.parse(b.slice(20, 20 + len).toString('utf8'));
}
const parts = {};
for (const cat of config.categories) {
  const dir = path.join(assets, cat.dir);
  const list = [];
  if (cat.optional) list.push({ id: 'none', name: 'なし', file: null });
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => /\.(glb)$/i.test(f)).sort() : [];
  for (const f of files) {
    const json = readGlbJson(path.join(dir, f));
    const meta = (json.nodes || []).map(n => n.extras && n.extras.npcPart).find(Boolean)
      || (json.scenes || []).map(s => s.extras && s.extras.npcPart).find(Boolean) || {};
    const id = meta.id || path.basename(f, path.extname(f));
    const entry = { id, name: meta.name || id, file: cat.dir + '/' + f };
    for (const k of ['excludes', 'fit', 'weight', 'morphs', 'bone']) if (meta[k] != null) entry[k] = meta[k];
    list.push(entry);
  }
  parts[cat.id] = list;
  console.log(cat.id.padEnd(10), list.map(p => p.id).join(', '));
}
const manifest = Object.assign({ generated: new Date().toISOString().slice(0, 10) }, config, { parts });
fs.writeFileSync(path.join(assets, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log('manifest.json updated');
