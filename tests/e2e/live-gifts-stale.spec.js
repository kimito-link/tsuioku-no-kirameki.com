/**
 * /live/gifts/(新しく出たギフト)。集計が止まったら「放送中」と言わず古いことを書き、
 * 記録を始めた日が去年なら年を付ける。新しい集計なら今までどおり「放送中」。
 * 拡張は使わない。API はフィクスチャで返す(/api/live-ranking?newgifts=1 と同じ形)。
 */
import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const NOW = Date.now();
const HOUR = 3600000;
/** 日本時間の去年。 */
const LAST_YEAR = new Date(NOW + 9 * HOUR).getUTCFullYear() - 1;

function payload(since, at) {
  return {
    ok: true, since, at,
    gifts: [{
      key: 'user123_1.png', name: 'きらきらケーキ', img: '', point: 500, madeAt: at - HOUR, makerId: '123', makerName: '配信者あかね',
      liveId: 'lv350000001', liveTitle: 'クリスマス配信', firstAt: at - HOUR, onAir: true
    }]
  };
}

/** 次に返す応答(試験ごとに差し替える)。 */
let current = payload(NOW - 2 * 86400000, NOW);

function mapPath(pathname) {
  if (pathname === '/live/gifts' || pathname === '/live/gifts/') return 'tsuioku-no-kirameki/live/gifts/index.html';
  if (pathname.startsWith('/assets/') || pathname.startsWith('/images/')) return `tsuioku-no-kirameki${pathname}`;
  if (pathname.startsWith('/app/')) return pathname.slice(1);
  return null;
}

function startServer() {
  return new Promise((resolve, reject) => {
    const server = createServer(async (req, res) => {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      if (url.pathname === '/api/live-ranking' && url.searchParams.get('newgifts') === '1') {
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(current));
        return;
      }
      const rel = mapPath(url.pathname);
      if (!rel) {
        res.writeHead(404);
        res.end('no');
        return;
      }
      try {
        const body = await readFile(path.join(repoRoot, rel));
        const type = rel.endsWith('.css') ? 'text/css; charset=utf-8'
          : rel.endsWith('.js') ? 'text/javascript; charset=utf-8'
            : rel.endsWith('.png') ? 'image/png'
              : 'text/html; charset=utf-8';
        res.writeHead(200, { 'content-type': type });
        res.end(body);
      } catch {
        res.writeHead(404);
        res.end('no');
      }
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
    server.on('error', reject);
  });
}

/** @type {import('node:http').Server} */
let server;
let base = '';

test.beforeAll(async () => {
  server = /** @type {any} */ (await startServer());
  base = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;
});

test.afterAll(async () => {
  await new Promise((r) => server.close(r));
});

test('新しい集計なら今までどおり「放送中: 配信名」で、古いという注意は出ない(スマホと PC の幅)', async ({ page }) => {
  current = payload(NOW - 2 * 86400000, NOW - 3 * 60000);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`${base}/live/gifts/`);
    await expect(page.locator('#gifts-root')).toContainText('放送中: クリスマス配信');
    await expect(page.locator('#meta')).toContainText('から記録しています。最後の集計 ');
    await expect(page.locator('#meta .stale')).toHaveCount(0);
  }
});

test('集計が3時間前で止まると「放送中」と言わず「届いた配信」、上の1行に古いという注意(スマホと PC の幅)', async ({ page }) => {
  current = payload(NOW - 2 * 86400000, NOW - 3 * HOUR - 60000);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`${base}/live/gifts/`);
    await expect(page.locator('#gifts-root')).toContainText('届いた配信: クリスマス配信');
    await expect(page.locator('#gifts-root')).not.toContainText('放送中');
    const warn = page.locator('#meta .stale');
    await expect(warn).toHaveText('⚠ 3時間前の情報です（更新が止まっている可能性があります）');
    await expect(warn).toBeVisible();
  }
});

test('去年から記録していると「から記録しています」に年が付く(スマホと PC の幅)', async ({ page }) => {
  current = payload(Date.UTC(LAST_YEAR, 11, 24, 3, 0), NOW - 60000);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`${base}/live/gifts/`);
    await expect(page.locator('#meta')).toContainText(`${LAST_YEAR}/12/24 12:00から記録しています。`);
  }
});
