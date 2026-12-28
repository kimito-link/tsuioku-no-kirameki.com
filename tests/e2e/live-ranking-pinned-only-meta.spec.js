/**
 * /live/?lv= で、放送中の一覧(/api/live-ranking)がまだ無く(404)貼った配信だけ取れたとき、
 * 上の行が「放送中 0 配信」と言わず「放送中の一覧はまだ集計されていません」と出し、
 * 貼った配信をいつ集めたか(「貼った配信 N分前 更新」)を出す。
 * 一覧が取れたときは今までどおり「放送中 N 配信」。
 * 拡張は使わない。ランキング API はフィクスチャで返す。スマホ(390)と PC(1280)の幅で見る。
 */
import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const LV = 'lv350000779';

/** @param {string} lv @param {boolean} onAir */
function live(lv, onAir) {
  const now = Date.now();
  return {
    liveId: lv, title: onAir ? '放送中の歌枠' : '終わった歌枠', watchCount: 1200, commentCount: 340,
    beginTime: Math.floor(now / 1000) - 3600, ...(onAir ? {} : { endTime: Math.floor(now / 1000) - 600 }), onAir,
    watchUrl: `https://live.nicovideo.jp/watch/${lv}`,
    streamer: { id: '91000001', name: '配信者あかね', pageUrl: 'https://www.nicovideo.jp/user/91000001', icon50: '', icon150: '' },
    thumbnail: { large: '', middle: '', small: '', micro: '' },
    giftTotal: 100, adTotal: 0,
    gift: { rankers: [{ rank: 1, supporterId: '21', supporterName: 'あかね推し', contribution: 100 }] },
    ad: { ranking: [] }
  };
}

/** 'missing' = 一覧はまだ無い(404)。'ok' = 一覧に1配信。 */
let listMode = 'missing';

function mapPath(pathname) {
  if (pathname === '/live' || pathname === '/live/') return 'tsuioku-no-kirameki/live/index.html';
  if (pathname.startsWith('/assets/') || pathname.startsWith('/images/')) return `tsuioku-no-kirameki${pathname}`;
  if (pathname.startsWith('/app/') || pathname.startsWith('/extension/')) return pathname.slice(1);
  return null;
}

function json(res, code, body) {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

function startServer() {
  return new Promise((resolve, reject) => {
    const server = createServer(async (req, res) => {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      if (url.pathname === '/api/live-ranking') {
        const lv = url.searchParams.get('lv');
        // 貼った配信は3分前に集めた値(api/live-ranking.js の ?lv= と同じ形: { ok, capturedAt, live, cached })
        if (lv) return lv === LV ? json(res, 200, { ok: true, capturedAt: Date.now() - 3 * 60_000, live: live(LV, false), cached: true }) : json(res, 404, { ok: false });
        if (listMode === 'missing') return json(res, 404, { ok: false, error: 'not collected yet' });
        return json(res, 200, { ok: true, capturedAt: Date.now(), lives: [live('lv350000780', true)] });
      }
      if (url.pathname.startsWith('/api/')) return json(res, 200, { ok: true });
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

for (const width of [390, 1280]) {
  test(`一覧が無く貼った配信だけのとき、上の行が「放送中 0 配信」と言わず収集時刻を出す(幅 ${width})`, async ({ page }) => {
    listMode = 'missing';
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${base}/live/?lv=${LV}`);
    await expect(page.locator(`section.live[data-lv="${LV}"]`)).toBeVisible();
    const meta = page.locator('#meta');
    await expect(meta).toBeVisible();
    await expect(meta).toContainText('放送中の一覧はまだ集計されていません');
    await expect(meta).toContainText(/貼った配信 \d+分前 更新/);
    await expect(meta).toContainText('貼った配信は放送が終わっています');
    await expect(meta).not.toContainText(/放送中 \d+ 配信/);
    await expect(page.locator('#refreshCountdown')).toContainText(/データは \d+分前の収集/);
  });
}

test('一覧が取れたときは今までどおり「放送中 N 配信」', async ({ page }) => {
  listMode = 'ok';
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(`${base}/live/`);
  await expect(page.locator('section.live[data-lv="lv350000780"]')).toBeVisible();
  const meta = page.locator('#meta');
  await expect(meta).toContainText('放送中 1 配信');
  await expect(meta).not.toContainText('まだ集計されていません');
});
