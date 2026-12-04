// ドールモデルを生成して assets/doll_rigged.glb に書き出す(Playwright + Chromium が必要)。
// ES Moduleを読み込むため、ゲームのフォルダを一時的なローカルHTTPサーバーで配信して実行する
import { createRequire } from "module";
import { fileURLToPath } from "url";
import http from "http";
import fs from "fs";
import path from "path";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const here = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.join(here, "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json" };
const server = http.createServer((req, res) => {
  const p = path.join(appDir, decodeURIComponent(req.url.split("?")[0]));
  if (!p.startsWith(appDir) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "Content-Type": TYPES[path.extname(p)] || "application/octet-stream" });
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const browser = await chromium.launch();
const page = await browser.newPage();
page.on("pageerror", (e) => { console.error(e); process.exitCode = 1; });
await page.goto(`http://127.0.0.1:${port}/tools/build_doll.html`);
await page.waitForFunction(() => window.dollReady);
const out = await page.evaluate(() => window.buildDoll());
await browser.close(); server.close();
const file = path.join(appDir, "assets", "doll_rigged.glb");
fs.writeFileSync(file, Buffer.from(out.b64, "base64"));
console.log(`wrote assets/doll_rigged.glb  ${Math.round(fs.statSync(file).size / 1024)} KB  bones=${out.bones} vertices=${out.vertices} triangles=${out.triangles}`);
