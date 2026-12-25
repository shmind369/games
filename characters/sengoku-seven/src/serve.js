// shared playwright harness: serves web/, three vendor, jsm addons and a model file
const path = require('path');
const NPM = require('path').dirname(require.resolve('three/package.json'))+'/';
module.exports = async function open(chromium, model, opts = {}) {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: opts.vp || { width: 960, height: 720 }, deviceScaleFactor: opts.dsf || 1, acceptDownloads: true });
  p.on('pageerror', e => console.log('PE', e.message)); p.on('console', m => { if (m.type() === 'error') console.log('CE', m.text()); });
  await p.route('http://k.test/**', r => {
    const u = new URL(r.request().url()).pathname; let f;
    if (u === '/' ) f = __dirname + '/web/index.html';
    else if (u === '/model.glb') f = model;
    else if (u === '/ref.png') f = __dirname + '/ref.png';
    
    
    else if (u.startsWith('/vendor/')) f = NPM + 'build/' + u.slice(8);
    else if (u.startsWith('/jsm/')) f = NPM + 'examples/jsm/' + u.slice(5);
    else f = __dirname + '/web' + u;
    r.fulfill({ path: f, contentType: f.endsWith('.js') ? 'text/javascript' : f.endsWith('.html') ? 'text/html' : f.endsWith('.woff2') ? 'font/woff2' : 'application/octet-stream' });
  });
  await p.goto('http://k.test/' + (opts.page || ''));
  await p.waitForFunction(() => window.ready, null, { timeout: 60000 });
  return { b, p };
};
