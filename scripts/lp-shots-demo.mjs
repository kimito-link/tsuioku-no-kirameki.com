// LP「できること」の実物画面(応援ランキング・場の空気・記録の数)を、WEB 版のデモ(/live-view?v=demo)から撮る。
// 使い方: npm run build のあと node scripts/lp-shots-demo.mjs <出力フォルダ>。外へはつながない。
import { chromium } from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve('.');
const out = process.argv[2] || 'build/lp-shots';
fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split('?')[0]);
  if (p === '/live-view') p = '/app/live-view.html';
  const f = path.join(root, p);
  fs.readFile(f, (e, d) => {
    if (e) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' });
    r.end(d);
  });
});
await new Promise((ok) => srv.listen(8766, ok));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 420, height: 900 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
const p = await ctx.newPage();
await p.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
await p.goto('http://127.0.0.1:8766/live-view?v=demo', { waitUntil: 'load' });
await p.waitForTimeout(12000);
await p.screenshot({ path: `${out}/demo-top.png` });
for (const [n, s] of Object.entries({ rank: '#northStarLaneBody-contributionRanking', mood: '#liveStatCards [data-atmosphere-host]' })) {
  const l = p.locator(s).first();
  await l.scrollIntoViewIfNeeded();
  await p.waitForTimeout(400);
  await l.screenshot({ path: `${out}/demo-${n}.png` });
}
await b.close();
srv.close();
