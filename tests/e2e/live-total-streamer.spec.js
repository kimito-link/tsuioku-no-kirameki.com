/**
 * /live/total/ で配信者を選ぶと、その配信者の応援者だけの順位に切り替わる。
 * ?streamer= で開いても同じ人が選ばれ、まだ数えていない配信者は案内が出る。
 * /live/ の配信カードからその配信者の順位へ行ける。
 * 拡張は使わない。順位 API はフィクスチャで返す。
 */
import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const NOW = Date.now();

function board(rows) {
  const r = rows.map(([uid, name, value], i) => ({ rank: i + 1, uid, name, value }));
  return { key: 'all', people: r.length, rows: r };
}

function boards(gift, ad, comment) {
  const one = (rows) => ({ week: { ...board(rows), key: '2026-12-07' }, month: { ...board(rows), key: '2026-12' }, all: board(rows) });
  return { gift: one(gift), ad: one(ad), comment: one(comment) };
}

const TOTAL = {
  ok: true, since: NOW - 3 * 86400000, at: NOW,
  boards: boards([['11', '全体の一番', 9000]], [], [['12', '全体のコメント', 300]])
};
const STREAMERS = {
  ok: true,
  streamers: [
    { id: '91000001', name: '配信者あかね', at: NOW, icon: '' },
    { id: '91000002', name: '配信者そら', at: NOW - 1000, icon: '' }
  ]
};
/** 日本時間の去年。去年の 12/13 20:37 から数えている配信者は、全期間と「から数えています」に年が付く。 */
const LAST_YEAR = new Date(NOW + 9 * 3600000).getUTCFullYear() - 1;
/** 3日前の 21:00(日本時間)。 */
const STALE_DAY = new Date(NOW + 9 * 3600000 - 3 * 86400000);
const STALE_AT = Date.UTC(STALE_DAY.getUTCFullYear(), STALE_DAY.getUTCMonth(), STALE_DAY.getUTCDate(), 12, 0);
const STALE_YEAR_PREFIX = STALE_DAY.getUTCFullYear() === new Date(NOW + 9 * 3600000).getUTCFullYear() ? '' : `${STALE_DAY.getUTCFullYear()}/`;
const STALE_LABEL = `最後の集計 ${STALE_YEAR_PREFIX}${STALE_DAY.getUTCMonth() + 1}/${STALE_DAY.getUTCDate()} 21:00`;
const BY_STREAMER = {
  91000003: {
    ok: true, streamer: { id: '91000003', name: '配信者ゆき', icon: '' }, since: Date.UTC(LAST_YEAR, 11, 13, 11, 37), at: NOW,
    boards: boards([['31', 'ゆき推し', 700]], [], [])
  },
  /** 集計が3日前で止まっている配信者。「最後の集計」に月日が付く。 */
  91000004: {
    ok: true, streamer: { id: '91000004', name: '配信者みお', icon: '' }, since: NOW - 10 * 86400000, at: STALE_AT,
    boards: boards([['41', 'みお推し', 400]], [], [])
  },
  /** 最後の集計そのものが去年(12/25 21:00)で止まっている配信者。数え始め(去年の 12/20)にも年が付く。 */
  91000005: {
    ok: true, streamer: { id: '91000005', name: '配信者りん', icon: '' }, since: Date.UTC(LAST_YEAR, 11, 20, 12, 0), at: Date.UTC(LAST_YEAR, 11, 25, 12, 0),
    boards: boards([['51', 'りん推し', 500]], [], [])
  },
  91000001: {
    ok: true, streamer: { id: '91000001', name: '配信者あかね', icon: '' }, since: NOW - 86400000, at: NOW,
    boards: boards([['21', 'あかね推し', 1200], ['22', 'ふたりめ', 300]], [['23', '広告の人', 500]], [['24', 'よく話す人', 88]])
  }
};

const LIVES = {
  ok: true, capturedAt: NOW, lives: [{
    liveId: 'lv350000001', title: 'テスト配信', watchCount: 10, commentCount: 5, beginTime: Math.floor(NOW / 1000) - 600, endTime: 0,
    watchUrl: 'https://live.nicovideo.jp/watch/lv350000001',
    streamer: { id: '91000001', name: '配信者あかね', pageUrl: 'https://www.nicovideo.jp/user/91000001', icon50: '', icon150: '' },
    thumbnail: { large: '', middle: '', small: '', micro: '' },
    giftTotal: 100, adTotal: 0,
    gift: { rankers: [{ rank: 1, supporterId: '21', supporterName: 'あかね推し', contribution: 100 }] },
    ad: { ranking: [] }
  }]
};

const GIFTS = {
  count: 3, points: 800, officialPoints: 800,
  items: [{ name: 'ツリー', count: 1, points: 600, img: '' }, { name: '花束', count: 2, points: 200, img: '' }]
};

function mapPath(pathname) {
  if (pathname === '/live' || pathname === '/live/') return 'tsuioku-no-kirameki/live/index.html';
  if (pathname === '/live/total' || pathname === '/live/total/') return 'tsuioku-no-kirameki/live/total/index.html';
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
        const q = url.searchParams;
        if (q.has('gifts')) return json(res, 200, { ok: true, liveId: q.get('gifts'), breakdown: GIFTS });
        if (q.get('total') === '1') {
          if (q.get('streamers') === '1') return json(res, 200, STREAMERS);
          const sid = q.get('streamer');
          if (sid) return BY_STREAMER[sid] ? json(res, 200, BY_STREAMER[sid]) : json(res, 404, { ok: false, error: 'not collected yet' });
          return json(res, 200, TOTAL);
        }
        return json(res, 200, LIVES);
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

test('配信者を選ぶと、その配信者の応援者だけの順位に変わり URL に残る', async ({ page }) => {
  await page.goto(`${base}/live/total/`);
  await expect(page.locator('#total-root')).toContainText('全体の一番');
  const sel = page.locator('#streamer');
  await expect(sel.locator('option')).toHaveText(['全体（集めた配信の合計）', '配信者あかね', '配信者そら']);
  await sel.selectOption('91000001');
  await expect(page.locator('.total-head')).toContainText('配信者あかねの応援者');
  await expect(page.locator('#total-root')).toContainText('あかね推し');
  await expect(page.locator('#total-root')).toContainText('ギフト貢献度');
  await expect(page.locator('#total-root .col').first().locator('.pt').first()).toHaveText('1,200');
  await expect(page.locator('#total-root')).not.toContainText('全体の一番');
  expect(new URL(page.url()).searchParams.get('streamer')).toBe('91000001');
  await page.locator('label:has-text("全期間")').click();
  await expect(page.locator('#total-root')).toContainText('よく話す人');
  await sel.selectOption('');
  await expect(page.locator('#total-root')).toContainText('全体の一番');
  expect(new URL(page.url()).searchParams.get('streamer')).toBeNull();
});

test('?streamer= で開くとその人が選ばれ、まだ数えていない人は案内が出る', async ({ page }) => {
  await page.goto(`${base}/live/total/?streamer=91000001`);
  await expect(page.locator('.total-head')).toContainText('配信者あかねの応援者');
  await expect(page.locator('#streamer')).toHaveValue('91000001');
  await page.locator('#streamer').selectOption('91000002');
  await expect(page.locator('#meta')).toContainText('この配信者はまだ数えていません');
  await expect(page.locator('#total-root')).toBeEmpty();
});

test('/live/ の配信カードから、その配信者の応援者順位へ行ける', async ({ page }) => {
  await page.goto(`${base}/live/`);
  const link = page.locator('.streamer .to-total').first();
  await expect(link).toHaveText('応援者順位');
  await expect(link).toHaveAttribute('href', '/live/total/?streamer=91000001');
});

test('配信者の順位は X でシェアでき、全体の順位には出ない', async ({ page }) => {
  await page.goto(`${base}/live/total/`);
  await expect(page.locator('#total-root')).toContainText('全体の一番');
  await expect(page.locator('#total-share')).toBeHidden();
  await expect(page).toHaveTitle('総合ランキング（ギフト・広告・コメント）― 追憶のきらめき');
  await page.locator('#streamer').selectOption('91000001');
  await expect(page).toHaveTitle('配信者あかねの応援者ランキング（ギフト・広告・コメント）― 追憶のきらめき');
  const share = page.locator('#total-share .share-x');
  await expect(share).toBeVisible();
  await expect(share).toHaveText('この順位を X でシェア');
  await expect(share).toHaveAttribute('href', /streamer%3D91000001/);
  await expect(share).toHaveAttribute('target', '_blank');
  const href = new URL(String(await share.getAttribute('href')));
  expect(href.origin + href.pathname).toBe('https://x.com/intent/post');
  expect(href.searchParams.get('url')).toBe('https://tsuioku-no-kirameki.com/live/total/?streamer=91000001');
  expect(href.searchParams.get('text')).toContain('配信者あかねの応援者（今週）');
  expect(href.searchParams.get('text')).toContain('ギフト1位 あかね推しさん');
  await page.locator('label:has-text("全期間")').click();
  await expect(share).toHaveAttribute('href', /%E5%85%A8%E6%9C%9F%E9%96%93/);
  await page.locator('#streamer').selectOption('91000002');
  await expect(page.locator('#meta')).toContainText('この配信者はまだ数えていません');
  await expect(page.locator('#total-share')).toBeHidden();
});

test('期間は URL に残り、?period= で開くとその期間で出て、シェアの URL にも付く', async ({ page }) => {
  await page.goto(`${base}/live/total/?streamer=91000001&period=all`);
  await expect(page.locator('.total-head')).toContainText('配信者あかねの応援者');
  await expect(page.locator('input[name="period"][value="all"]')).toBeChecked();
  await expect(page.locator('.total-head')).toContainText('全期間');
  await expect(page.locator('#total-root')).toContainText('よく話す人');
  const share = page.locator('#total-share .share-x');
  const href = new URL(String(await share.getAttribute('href')));
  expect(href.searchParams.get('url')).toBe('https://tsuioku-no-kirameki.com/live/total/?streamer=91000001&period=all');
  expect(href.searchParams.get('text')).toContain('（全期間）');
  await page.locator('label:has-text("今月")').click();
  expect(new URL(page.url()).searchParams.get('period')).toBe('month');
  expect(new URL(page.url()).searchParams.get('streamer')).toBe('91000001');
  await page.locator('label:has-text("今週")').click();
  expect(new URL(page.url()).searchParams.get('period')).toBeNull();
});

test('去年から数えている配信者は、全期間の見出しと「から数えています」に年が付く(スマホと PC の幅)', async ({ page }) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`${base}/live/total/?streamer=91000003&period=all`);
    await expect(page.locator('#meta')).toContainText(`${LAST_YEAR}/12/13から数えています`);
    await expect(page.locator('.total-head')).toContainText(`全期間${LAST_YEAR}/12/13から`);
  }
});

test('集計が前の日で止まっていると「最後の集計」に月日が付き、今日の集計は時刻だけ(スマホと PC の幅)', async ({ page }) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`${base}/live/total/?streamer=91000004`);
    await expect(page.locator('#meta')).toContainText(STALE_LABEL);
    await page.goto(`${base}/live/total/`);
    await expect(page.locator('#meta')).toContainText(/最後の集計 \d{2}:\d{2}$/);
  }
});

test('最後の集計が去年のままだと、数え始めにも年が付き今年の日に見えない(スマホと PC の幅)', async ({ page }) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`${base}/live/total/?streamer=91000005&period=all`);
    await expect(page.locator('#meta')).toHaveText(`${LAST_YEAR}/12/20から数えています。最後の集計 ${LAST_YEAR}/12/25 21:00`);
    await expect(page.locator('.total-head')).toContainText(`全期間${LAST_YEAR}/12/20から`);
  }
});

test('一覧に居ない配信者の URL で開いても、選択欄は「ID …」ではなくその人の名前(スマホと PC の幅)', async ({ page }) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`${base}/live/total/?streamer=91000003`);
    await expect(page.locator('.total-head')).toContainText('配信者ゆきの応援者');
    const sel = page.locator('#streamer');
    await expect(sel).toHaveValue('91000003');
    await expect(sel.locator('option:checked')).toHaveText('配信者ゆき');
    await expect(sel.locator('option')).toHaveText(['全体（集めた配信の合計）', '配信者ゆき', '配信者あかね', '配信者そら']);
  }
});

test('配信者を切り替えると、読み込み中も読み込みに失敗しても前の人の表は残らない(スマホと PC の幅)', async ({ page }) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    /** @type {() => void} */
    let release = () => {};
    const held = new Promise((ok) => { release = () => ok(undefined); });
    const sora = (/** @type {URL} */ u) => u.pathname === '/api/live-ranking' && u.searchParams.get('streamer') === '91000002';
    await page.route(sora, async (route) => {
      await held;
      await route.abort('failed');
    });
    await page.goto(`${base}/live/total/?streamer=91000001`);
    await expect(page.locator('.total-head')).toContainText('配信者あかねの応援者');
    await expect(page.locator('#streamer option')).toHaveCount(3);
    await page.locator('#streamer').selectOption('91000002');
    await expect(page.locator('#meta')).toHaveText('読み込み中…');
    await expect(page.locator('#total-root')).toBeEmpty();
    await expect(page.locator('h1')).toContainText('総合ランキング');
    release();
    await expect(page.locator('#meta')).toHaveText('読み込めませんでした。少し待ってから開き直してください。');
    await expect(page.locator('#streamer')).toHaveValue('91000002');
    await expect(page.locator('#total-root')).toBeEmpty();
    await expect(page.locator('#total-root')).not.toContainText('あかね');
    await expect(page.locator('#total-share')).toBeHidden();
    await page.unroute(sora);
  }
});

test('/live/ でギフトの内訳を開くと、種類ごとの個数と pt が出て、一覧を更新しても閉じない', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(`${base}/live/`);
  await page.getByRole('button', { name: '届いたギフトの内訳を見る' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading')).toHaveText('配信者あかね に届いたギフト');
  await expect(dialog).toContainText('800pt 2種類・3個');
  await expect(dialog.locator('li')).toHaveText([/ツリー1個600pt/, /花束2個200pt/]);
  await page.locator('[data-refresh]').first().evaluate((b) => /** @type {HTMLElement} */ (b).click());
  await expect(page.locator('[data-refresh]').first()).toBeEnabled();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: '閉じる' }).click();
  await expect(dialog).toBeHidden();
});
