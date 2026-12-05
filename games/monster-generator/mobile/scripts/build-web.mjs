// Copies the web app (one folder up) into ./www, which Capacitor bundles into the iOS app.
// Only what the app needs: no README, no tools/, no mobile/.
import { cpSync, rmSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, '..', '..'), dst = join(here, '..', 'www');
rmSync(dst, { recursive: true, force: true }); mkdirSync(dst, { recursive: true });
for (const f of ['index.html', 'app.js', 'names.js', 'backgrounds.js', 'native.js']) cpSync(join(src, f), join(dst, f));
for (const d of ['vendor', 'assets']) cpSync(join(src, d), join(dst, d), { recursive: true });
const html = readFileSync(join(dst, 'index.html'), 'utf8');
const missing = [...html.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]).filter(f => !existsSync(join(dst, f)));
if (missing.length) { console.error('missing script files in www:', missing.join(', ')); process.exit(1); }
console.log('www ready:', dst);
