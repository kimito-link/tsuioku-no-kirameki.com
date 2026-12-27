import { knownFlakeRetries } from '../../scripts/lib/e2e-flake-policy.mjs';
// whowatch-recording.spec.js — ふわっちの視聴ページを開くと、配信とコメント(ページ自身が使う API)を記録し、
//   サイドパネル側からコメントを送れるか(council/whowatch-support-PLAN.md・計器で確かめる: りんくに見え方を聞かない)。
//
// 本物のふわっちには出ない(CI もクラウドも出られない):
//   - whowatch.tv のページ・api.whowatch.tv/lives/<番号> の応答 → Playwright の route で差し替え
//   ★応答の形は 2018〜2025 の非公式資料による推定。PC 実測で本物の形が分かったら、ここも本物に合わせる。
import { test as base, chromium, expect } from '@playwright/test';
import { readStreamSummary } from './readStreamSummary.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { captureSupportEvidence } from './supportEvidence.js';
import { expectVenueBasics, expectVenueEventBoard, openInlineVenue } from './venueProbe.js';
import { paintedText } from './paintedText.js';
import { withRecordingDiag } from './recordingDiag.js';
import { readRecordRows, recordRowLine } from './readRecordRows.js';
import { expectInfluenceFacesShown } from './influenceFaces.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extensionPath = path.resolve(__dirname, '../../extension');

const LIVE_ID = '24680';
const HOST_ID = 42;
const KEY = `ww.${LIVE_ID}.${HOST_ID}`;

const PAGE_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>ふわっち</title></head><body>
<form id="f" class="item-form-area"><input type="text" placeholder="コメントを入力"><button type="submit">送信</button></form>
<script>
  window.__sent = [];
  const el = document.querySelector('input');
  let value = ''; // 本物と同じく、input の知らせで受け取った値だけを送る
  el.addEventListener('input', () => { value = el.value; });
  document.getElementById('f').addEventListener('submit', (e) => {
    e.preventDefault();
    window.__sent.push(value);
    value = '';
    el.value = '';
  });
</script></body></html>`;

const test = base.extend({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixture API
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(?:https?|all)_proxy$/i.test(k))),
      args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`, '--no-proxy-server'],
    });
    try {
      await use(context);
    } finally {
      await context.close();
    }
  },
});

/** @param {import('@playwright/test').BrowserContext} context */
async function extWorker(context) {
  const deadline = Date.now() + 60_000;
  for (;;) {
    const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
    if (sw) return sw;
    if (Date.now() > deadline) throw new Error('service worker not found');
    await new Promise((r) => setTimeout(r, 100));
  }
}

const user = (id, name, extra = {}) => ({ id, name, user_path: `w:u${id}`, ...extra });
const LIVE = (status) => ({
  id: Number(LIVE_ID),
  title: 'テストざつだん',
  user: user(HOST_ID, 'テストはいしん', { icon_url: 'https://img.whowatch.tv/u/42.jpg' }),
  started_at: Date.parse('2026-11-08T09:00:00Z'),
  view_count: 33,
  total_view_count: 4567,
  live_status: status,
});
// 新しい順で届く
const FIRST = [
  // アイテムの形は 2026-11-08 の PC 実測(本物)から写した(値は作りもの)
  { id: 106, comment_type: 'BY_PUBLIC', user: user(1, '匿名たぬきB', { is_tanuki: true }), message: 'たぬB', posted_at: Date.parse('2026-11-08T09:00:05Z') },
  { id: 105, comment_type: 'BY_PUBLIC', user: user(1, '匿名たぬきA', { anonymized: true }), message: 'たぬA', posted_at: Date.parse('2026-11-08T09:00:04Z') },
  { id: 107, comment_type: 'BY_SYSTEM', not_escaped: true, user: user(2, 'ふわっち運営'), message: '<b>お知らせ</b>', posted_at: Date.parse('2026-11-08T09:00:06Z') },
  { id: 103, comment_type: 'BY_PLAYITEM', not_escaped: true, user: user(9, 'アイテムさん', { icon_url: 'https://img.whowatch.tv/u/9.jpg' }), message: 'ハートを2個プレゼントしました (50点)', item_count: 2, play_item_pattern: { id: 5, name: 'ハート', image_url: 'https://img.whowatch.tv/items/h.png', quantity: 1 }, posted_at: Date.parse('2026-11-08T09:00:03Z') },
  { id: 102, user: user(8, 'ファンB'), message: 'こんばんは', posted_at: Date.parse('2026-11-08T09:00:02Z'), comment_type: 'BY_PUBLIC' },
  { id: 101, user: user(7, 'ファンA', { icon_url: 'https://img.whowatch.tv/u/7.jpg' }), message: 'わこつ', posted_at: Date.parse('2026-11-08T09:00:01Z') },
  { id: 100, message: '形がちがう' },
];
const LATER = [{ id: 104, user: user(7, 'ファンA', { icon_url: 'https://img.whowatch.tv/u/7.jpg' }), message: 'おかえり', posted_at: Date.parse('2026-11-08T09:00:09Z') }];

const WANT_ROWS = [
  'superchat:ww:9:アイテムさん:ハートを2個プレゼントしました (50点):50:WWPT:face',
  'text:ww:7:ファンA:おかえり:0::face',
  'text:ww:7:ファンA:わこつ:0::face',
  'text:ww:8:ファンB:こんばんは:0::-',
  'text:ww:n:匿名たぬきA:匿名たぬきA:たぬA:0::-',
  'text:ww:n:匿名たぬきB:匿名たぬきB:たぬB:0::-',
].sort();

/**
 * イベントの問い合わせなら答える。
 * @param {import('@playwright/test').Route} route
 * @param {URL} u
 * @param {Record<string, string>} headers
 */
async function answerEvent(route, u, headers) {
  // イベントの順位(ログイン不要・2026-11-11 PC 実測の形・値は作り物)。1つの配信が複数のイベントに出ている
  if (u.pathname === '/events/event_info' && u.searchParams.get('live_id') === LIVE_ID) {
    const ev = [
      { event_key: 'b', event_name: 'テストイベントB', group_name: '', rank: 12 },
      { event_key: 'a', event_name: 'テストイベントA', group_name: '新人部門', rank: 2, buttons: [{ type: 'RANKING', ranking_type: 'TEST_A' }] },
    ];
    await route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify(ev) });
    return true;
  }
  // 部門の順位表(2026-12-27 実ページの形・値は作り物)
  if (u.pathname === '/rankings/test_a' && u.searchParams.get('publisher_id') === String(HOST_ID)) {
    const rankings = [['トップさん', 90000, 31], ['この配信さん', 80000, HOST_ID], ['さんばんさん', 700, 33]].map(([name, point, id], i) => ({ rank: i + 1, point, user: { ...user(Number(id), String(name)) } }));
    const body = [{ title: 'リアルタイム更新中', rankings, publisher_ranking: { rank: 2, point: 80000, next_rank: 1, ranking_up_point: 10001 } }];
    await route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify(body) });
    return true;
  }
  return false;
}

const EVENT_BOARD = {
  label: 'whowatch',
  heading: 'イベント順位・新人部門・テストイベントA',
  self: ['この配信 2位', '80,000pt', '次まであと 10,001pt'],
  rows: ['1. トップさん 90,000pt', '2. この配信さん 80,000pt', '3. さんばんさん 700pt'],
};

/** @param {any} sw */
const readRows = async (sw) => (await readRecordRows(sw, KEY)).map(recordRowLine).sort();

test.describe(() => {
  const title = 'ふわっちの配信とコメントを記録し、送信も届く';
  test.describe.configure({ retries: knownFlakeRetries(import.meta.url, title) });
  test(title, async ({ context }) => {
    /** @type {string[]} */
    const asked = [];
    let ended = false;
    await context.route('https://whowatch.tv/**', (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: PAGE_HTML }));
    await context.route('https://img.whowatch.tv/**', (route) => route.fulfill({ status: 404, body: '' }));
    await context.route('https://api.whowatch.tv/**', async (route) => {
      const req = route.request();
      const cors = { 'Access-Control-Allow-Origin': 'https://whowatch.tv' };
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors, body: '' });
      const u = new URL(req.url());
      if (await answerEvent(route, u, cors)) return;
      // 公式のフォロワーランキング(ログイン不要・2026-12-05 PC 実測の形・値は作り物)。今月 → ギフト貢献度の欄、今日 → 2つめの欄
      const fr = /^\/users\/(\d+)\/follower\/rankings\/(daily|monthly)$/.exec(u.pathname);
      if (fr && fr[1] === String(HOST_ID)) {
        const rows = fr[2] === 'monthly'
          ? [{ rank: 1, point: 12345, user: user(7, 'げっかんいちい') }, { rank: 2, point: 678, user: user(8, 'げっかんにい') }]
          : [{ rank: 1, point: 229, user: user(9, 'きょうのいちい') }];
        const body = { label: '2026年12月', previous: '202611', is_displayed_follower: true, followers: rows };
        return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
      }
      if (u.pathname !== `/lives/${LIVE_ID}`) return route.fulfill({ status: 404, headers: cors, body: '' });
      const since = Number(u.searchParams.get('last_updated_at') || 0);
      asked.push(String(since));
      const comments = since === 0 ? FIRST : since === 1000 ? LATER : [];
      const body = { live: LIVE(ended ? 'FINISHED' : 'PUBLISHING'), comments, updated_at: since === 0 ? 1000 : 2000 };
      return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
    });

    const sw = await extWorker(context);
    const page = await context.newPage();
    await page.goto(`https://whowatch.tv/viewer/${LIVE_ID}`);

    // 記録(IndexedDB yt_kirameki_db)に入る。形の違う1件は捨てる。アイテムは本文の「(N点)」の点で数える(個数ぶんの合計)
    await withRecordingDiag({ sw, context }, () => expect.poll(() => readRows(sw), { timeout: 30_000 }).toEqual(WANT_ROWS));
    // 前回の updated_at を渡して続きだけ聞いている
    expect(asked.slice(0, 2)).toEqual(['0', '1000']);

    // 計器: 読めた道・捨てた数・届いた項目の名前・新しい順か
    await expect
      .poll(async () => {
        const d = (await sw.evaluate(async () => chrome.storage.local.get('yt_diag_ww_chat'))).yt_diag_ww_chat || {};
        return { via: d.via, streamKey: d.streamKey, dropped: d.dropped, paid: d.paid, paidItems: d.paidItems, paidPoints: d.paidPoints, newestFirst: d.newestFirst, isLive: d.isLive, hasItemShape: (d.shapes?.['comment.play_item_pattern'] || []).includes('name') };
      }, { timeout: 15_000 })
      .toEqual({ via: 'page', streamKey: KEY, dropped: 2, paid: 1, paidItems: 2, paidPoints: 50, newestFirst: true, isLive: true, hasItemShape: true });

    // 配信のまとめ(配信者・同接・開始時刻)
    const sum = await readStreamSummary(sw, KEY);
    // 0.1.1948: 配信ページが「最後に見た配信」を自分で記録する(pfLastStreamUrl.js・SPEC §4-C1)。キーはこのチャンネルのもの
    await expect
      .poll(async () => String((await sw.evaluate(async () => (await chrome.storage.local.get('yt_last_stream_url')).yt_last_stream_url))?.key || ''), { timeout: 10_000 })
      .toContain(KEY.slice(0, KEY.lastIndexOf('.') + 1));
    expect(sum).toMatchObject({ title: 'テストざつだん', broadcasterName: 'テストはいしん', broadcasterHandle: 'w:u42', concurrentViewers: 33 });
    expect(Number(sum.startedAt)).toBe(Date.parse('2026-11-08T09:00:00Z'));

    // サイドパネル・会場と同じ口(YT_SEND_COMMENT)から送ると、ふわっちの入力欄に書かれて送られる
    const ext = await context.newPage();
    await ext.goto(`${sw.url().replace(/\/[^/]*$/, '')}/yt-sidepanel.html`);
    const res = await ext.evaluate((key) => chrome.runtime.sendMessage({ type: 'YT_SEND_COMMENT', videoId: key, text: 'こんにちは ふわっち' }), KEY);
    expect(res).toMatchObject({ ok: true });
    expect(await page.evaluate(() => /** @type {any} */ (window).__sent)).toEqual(['こんにちは ふわっち']);

    // 未ログイン(本物: 入力欄が disabled・placeholder「コメントを送るにはログインが必要です」)なら、打たずに理由を返す
    await page.evaluate(() => {
      const t = /** @type {HTMLInputElement} */ (document.querySelector('input'));
      t.disabled = true;
      t.placeholder = 'コメントを送るにはログインが必要です';
    });
    const res2 = await ext.evaluate((key) => chrome.runtime.sendMessage({ type: 'YT_SEND_COMMENT', videoId: key, text: 'みえないはず' }), KEY);
    expect(res2).toMatchObject({ ok: false, reason: 'not-signed-in' });
    await page.evaluate(() => {
      const t = /** @type {HTMLInputElement} */ (document.querySelector('input'));
      t.disabled = false;
      t.placeholder = 'コメントを入力';
    });

    // ニコ生版の画面(yt-sidepanel.html)に、ふわっちのコメントと配信者が出る・言葉はふわっちの言葉
    await page.bringToFront();
    await ext.reload();
    await page.bringToFront();
    const bodyText = () => ext.evaluate(() => document.body.innerText);
    const shownText = () => paintedText(ext, { back: page }); // 「出ていない」を確かめる読み(描かれた姿・paintedText.js)
    for (const want of ['ファンA', 'テストはいしん', 'ハート']) {
      await expect.poll(bodyText, { timeout: 30_000 }).toContain(want);
    }
    await expectInfluenceFacesShown(ext, expect, { label: 'ふわっち' });
    const text = await shownText();
    expect(text).not.toMatch(/ww:\d|ww:n:|<b>|&lt;/);
    expect(text).not.toMatch(/スパチャ|スーパーチャット|トップファン|ギフトサブ/);

    // ふわっち特有: イベント順位(いちばん良い順位・ほかは title)と累計視聴を、値のまま
    await expect
      .poll(async () => (await readStreamSummary(sw, KEY))?.platformStats || null, { timeout: 45_000 })
      .toEqual({
        totalViews: 4567,
        eventRank: 2,
        eventName: 'テストイベントA',
        events: [{ name: 'テストイベントA', group: '新人部門', rank: 2 }, { name: 'テストイベントB', group: '', rank: 12 }],
      });
    const chip = (/** @type {string} */ k) => ext.evaluate((key) => {
      const el = document.querySelector(`[data-nl-metric="${key}"]`);
      return el ? `${el.textContent}|${el.getAttribute('title') || ''}` : '';
    }, k);
    await expect.poll(() => chip('eventRank'), { timeout: 30_000 }).toContain('2位');
    expect(await chip('eventRank')).toContain('テストイベントB 12位');
    expect(await chip('totalViews')).toContain('4,567');

    // ふわっち公式のフォロワーランキング: 今月 → ギフト貢献度の欄(見出しもふわっちの名前)、今日 → 2つめの欄。数はページの pt そのまま
    const boards = await sw.evaluate(async (key) => {
      const k = [`yt_leaderboard_${key}`, `yt_board_sub_${key}`];
      const got = await chrome.storage.local.get(k);
      return { main: got[k[0]] || null, sub: got[k[1]] || null };
    }, KEY);
    expect(boards.main).toMatchObject({ period: 'MONTH', rows: [{ rank: 1, name: 'げっかんいちい', xp: 12345 }, { rank: 2, name: 'げっかんにい', xp: 678 }] });
    expect(boards.sub).toMatchObject({ title: '今日のフォロワーランキング', unit: 'pt', period: 'DAY', rows: [{ rank: 1, name: 'きょうのいちい', xp: 229 }] });
    for (const want of ['今月のフォロワーランキング', 'げっかんいちい', '12,345 pt', '今日のフォロワーランキング', 'きょうのいちい', '229 pt']) {
      await expect.poll(bodyText, { timeout: 30_000 }).toContain(want);
    }
    // ふわっちは値段も取り分も非公開なので、数の無い受取の欄は出さない。金額も作らない
    expect(await chip('estimatedStreamerTakeHome')).toBe('');
    expect(await shownText()).not.toMatch(/推定|約¥|広告pt|来場者数/);

    // 配信が終わったと分かったら、終わった時刻を送って読むのをやめる
    ended = true;
    await expect
      .poll(async () => Number((await readStreamSummary(sw, KEY))?.endedAt || 0), { timeout: 20_000 })
      .toBeGreaterThan(0);
    const n = asked.length;
    await page.waitForTimeout(4000);
    expect(asked.length).toBe(n);
    await captureSupportEvidence(ext, 'whowatch');
    // 2026-12-05: 視聴ページの会場も、このサービスの記録で動く(席・気持ちの判定・数字の帯・顔・発言パネル)
    await expectVenueBasics(page, expect, { label: 'whowatch', minSeats: 5 });
    await expectVenueEventBoard(page, expect, EVENT_BOARD);
  });
});

test.describe(() => {
  const title = 'ページから API を読めない(CORS・拒否)ときは、バックグラウンドが代わりに読む';
  test.describe.configure({ retries: knownFlakeRetries(import.meta.url, title) });
  test(title, async ({ context }) => {
    await context.route('https://whowatch.tv/**', (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: PAGE_HTML }));
    await context.route('https://img.whowatch.tv/**', (route) => route.fulfill({ status: 404, body: '' }));
    // ページ(whowatch.tv の出どころ)からの読み取りは断る=バックグラウンド(拡張の出どころ)からだけ読める
    await context.route('https://api.whowatch.tv/**', async (route) => {
      const origin = String(route.request().headers().origin || '');
      if (origin.startsWith('https://whowatch.tv')) return route.fulfill({ status: 403, body: '' });
      const u = new URL(route.request().url());
      const since = Number(u.searchParams.get('last_updated_at') || 0);
      const body = { live: LIVE('PUBLISHING'), comments: since === 0 ? FIRST : [], updated_at: 1000 };
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    });
    const sw = await extWorker(context);
    const page = await context.newPage();
    await page.goto(`https://whowatch.tv/viewer/${LIVE_ID}`);
    await withRecordingDiag({ sw, context }, () => expect.poll(async () => (await readRows(sw)).length, { timeout: 30_000 }).toBe(5));
    await expect
      .poll(async () => {
        const d = (await sw.evaluate(async () => chrome.storage.local.get('yt_diag_ww_chat'))).yt_diag_ww_chat || {};
        return `${d.via}|${d.streamKey}`;
      }, { timeout: 15_000 })
      .toBe(`bg|${KEY}`);
  });
});

test('コメントがまだ1件も無くても、会場にイベントの順位が出る', async ({ context }) => {
  await context.route('https://whowatch.tv/**', (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: PAGE_HTML }));
  await context.route('https://img.whowatch.tv/**', (route) => route.fulfill({ status: 404, body: '' }));
  await context.route('https://api.whowatch.tv/**', async (route) => {
    const headers = { 'Access-Control-Allow-Origin': 'https://whowatch.tv' };
    const u = new URL(route.request().url());
    if (await answerEvent(route, u, headers)) return;
    if (u.pathname !== `/lives/${LIVE_ID}`) return route.fulfill({ status: 404, headers, body: '' });
    return route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify({ live: LIVE('PUBLISHING'), comments: [], updated_at: 1000 }) });
  });
  const sw = await extWorker(context);
  const page = await context.newPage();
  await page.goto(`https://whowatch.tv/viewer/${LIVE_ID}`);
  await expect.poll(async () => (await readStreamSummary(sw, KEY))?.title, { timeout: 30_000 }).toBe('テストざつだん');
  await openInlineVenue(page);
  await expectVenueEventBoard(page, expect, { ...EVENT_BOARD, label: 'whowatch-no-comments' });
  await expect(page.locator('.nlsb-topbar-list')).toHaveText('コメントした人がここに並びます');
});
