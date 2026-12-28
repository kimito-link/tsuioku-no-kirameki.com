/**
 * /live/?lv= で前の日に終わった配信を開くと、開始・終了の時刻と「〜に終わっています」に月日が付く。
 * 月日が無いと、8日前の配信の「22:30 に終わっています」が今日の 22:30 に読めた。
 * 今日終わった配信は今までどおり時刻だけ。
 * 拡張は使わない。ランキング API はフィクスチャで返す。スマホ(390)と PC(1280)の幅で見る。
 */
import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const NOW = Date.now();
const DAY = 86_400_000;
const JST = 9 * 3600_000;

/** @param {number} ms */
function jstParts(ms) {
  const t = new Date(ms + JST);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), hh: String(t.getUTCHours()).padStart(2, '0'), mm: String(t.getUTCMinutes()).padStart(2, '0') };
}

/** 画面に出るはずの書き方(今日=HH:MM・ほかの日=M/D HH:MM・年が違えば YYYY/M/D HH:MM)。 @param {number} ms */
function shown(ms) {
  const p = jstParts(ms);
  const n = jstParts(NOW);
  const clock = `${p.hh}:${p.mm}`;
  if (p.y === n.y && p.m === n.m && p.d === n.d) return clock;
  return p.y === n.y ? `${p.m}/${p.d} ${clock}` : `${p.y}/${p.m}/${p.d} ${clock}`;
}

/** 分の切れ目にそろえた ms(秒の端数で表示がずれないように)。 @param {number} ms */
const atMinute = (ms) => Math.floor(ms / 60_000) * 60_000;

const PAST_BEGIN = atMinute(NOW - 8 * DAY);
const PAST_END = PAST_BEGIN + 150 * 60_000;
// 今日の配信は、今の分の切れ目に始まって終わったことにする(0時直後に開いても前の日にならない)
const TODAY_END = atMinute(NOW);
const TODAY_BEGIN = TODAY_END;

/** @param {string} lv @param {number} beginMs @param {number} endMs */
function endedLive(lv, beginMs, endMs) {
  return {
    liveId: lv, title: '終わった歌枠', watchCount: 1200, commentCount: 340,
    beginTime: Math.floor(beginMs / 1000), endTime: Math.floor(endMs / 1000), onAir: false,
    watchUrl: `https://live.nicovideo.jp/watch/${lv}`,
    streamer: { id: '91000001', name: '配信者あかね', pageUrl: 'https://www.nicovideo.jp/user/91000001', icon50: '', icon150: '' },
    thumbnail: { large: '', middle: '', small: '', micro: '' },
    giftTotal: 100, adTotal: 0,
    gift: { rankers: [{ rank: 1, supporterId: '21', supporterName: 'あかね推し', contribution: 100 }] },
    ad: { ranking: [] }
  };
}

const PINNED = {
  lv350000777: endedLive('lv350000777', PAST_BEGIN, PAST_END),
  lv350000778: endedLive('lv350000778', TODAY_BEGIN, TODAY_END)
};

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
        if (lv) return PINNED[lv] ? json(res, 200, { ok: true, capturedAt: NOW, live: PINNED[lv] }) : json(res, 404, { ok: false });
        // 放送中の一覧には居ない(貼った配信だけを取りに行く道)
        return json(res, 200, { ok: true, capturedAt: NOW, lives: [] });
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
  test(`前の日に終わった配信を貼って開くと、開始・終了と「終わっています」に月日が付く(幅 ${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${base}/live/?lv=lv350000777`);
    const card = page.locator('section.live[data-lv="lv350000777"]');
    await expect(card).toBeVisible();
    const times = card.locator('.times');
    await expect(times).toContainText(`▶ ${shown(PAST_BEGIN)} 開始`);
    await expect(times).toContainText(`■ ${shown(PAST_END)} 終了`);
    await expect(times).toContainText(/\d+\/\d+ \d{2}:\d{2} 終了/);
    await expect(times).toContainText('配信 2時間30分');
    const note = card.locator('.ended-note');
    await expect(note).toBeVisible();
    await expect(note).toContainText(`この配信は ${shown(PAST_END)} に終わっています。`);
    await expect(note).toContainText(/\d+\/\d+ \d{2}:\d{2} に終わっています/);
  });
}

test('今日終わった配信は、今までどおり時刻だけ(月日を付けない)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(`${base}/live/?lv=lv350000778`);
  const card = page.locator('section.live[data-lv="lv350000778"]');
  await expect(card).toBeVisible();
  const p = jstParts(TODAY_END);
  await expect(card.locator('.times')).toContainText(`■ ${p.hh}:${p.mm} 終了`);
  await expect(card.locator('.ended-note')).toContainText(`この配信は ${p.hh}:${p.mm} に終わっています。`);
  await expect(card.locator('.times')).not.toContainText('/');
});
