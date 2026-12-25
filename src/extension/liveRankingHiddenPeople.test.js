/** @vitest-environment happy-dom */
/**
 * 🚩「見たくない人を隠す」で隠した人は、アプリの /live?lv=(PC 無しの会場)の数字の箱に入る
 *   応援ランキングのページ(live-ranking-entry.js が描く)にも出ない。
 *   会場の応援者の欄(app/live-view-venue.js)は隠した人を抜いていたが、同じ人がすぐ下の
 *   「ギフトで支えた人」「広告で支えた人」「コメントで応援した人」・レーンの顔に名前と顔で残っていた。
 *   本物の live-ranking-entry.js を読み込み、/api/live-ranking と同じ形の応答で描かせて確かめる。
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PHONE_BLOCKLIST_KEY, applyPhoneBlocklistToLiveRanking } from '../lib/phoneBlocklist.js';

const LV = 'lv350000001';
const HIDDEN_ID = '12345';
const HIDDEN_ANON = 'a:hiddenAnon01';
const KEEP_ID = '67890';
const KEEP_ANON = 'a:keepAnon0001';
/** 隠したあとに名前と顔を変えた(隠したときの名前は「イヤな人」) */
const HIDDEN_NEW_NAME = '改名したイヤな人';
const HIDDEN_NEW_FACE = 'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/s/1/12345-new.jpg';
const KEEP_NAME = 'いい人';
const userPage = (/** @type {string} */ id) => `https://www.nicovideo.jp/user/${id}`;

/** /api/live-ranking の応答と同じ形(gift=koken の rankers・ad=nicoad の ranking・comment=集計の rankers/recent)。 */
function rankingPayload() {
  const capturedAt = Date.now();
  return {
    capturedAt,
    commentsCapturedAt: capturedAt,
    lives: [{
      liveId: LV,
      title: 'テスト配信',
      onAir: true,
      beginTime: Math.floor(capturedAt / 1000) - 600,
      watchCount: 100,
      commentCount: 50,
      giftTotal: 1500,
      adTotal: 700,
      streamer: { id: '1', name: '配信者' },
      gift: { rankers: [
        { rank: 1, supporterId: Number(HIDDEN_ID), supporterName: HIDDEN_NEW_NAME, supporterThumbnailUrl: HIDDEN_NEW_FACE, contribution: 1000, userPageUrl: userPage(HIDDEN_ID) },
        { rank: 2, supporterId: Number(KEEP_ID), supporterName: KEEP_NAME, supporterThumbnailUrl: 'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/s/6/67890.jpg', contribution: 500, userPageUrl: userPage(KEEP_ID) }
      ] },
      ad: { ranking: [
        { rank: 1, userId: Number(HIDDEN_ID), advertiserName: HIDDEN_NEW_NAME, totalContribution: 600, userPageUrl: userPage(HIDDEN_ID), thumbnailUrl: HIDDEN_NEW_FACE },
        { rank: 2, userId: Number(KEEP_ID), advertiserName: KEEP_NAME, totalContribution: 100, userPageUrl: userPage(KEEP_ID), thumbnailUrl: 'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/s/6/67890.jpg' }
      ] },
      comment: {
        commenters: 4,
        anonCommenters: 2,
        rankers: [
          { rank: 1, uid: HIDDEN_ID, name: HIDDEN_NEW_NAME, count: 20 },
          { rank: 2, uid: HIDDEN_ANON, name: '', count: 9, anon: true },
          { rank: 3, uid: KEEP_ID, name: KEEP_NAME, count: 5 },
          { rank: 4, uid: KEEP_ANON, name: '', count: 3, anon: true }
        ],
        recent: [
          { uid: HIDDEN_ID, name: HIDDEN_NEW_NAME, count: 4 },
          { uid: KEEP_ID, name: KEEP_NAME, count: 1 }
        ],
        recentComments: 5,
        recentAt: capturedAt
      }
    }]
  };
}

/** 読み込みで張られるタイマーと描画の繰り返しを覚えて、最後に止める(片付いた後に鳴らさない)。 */
const timers = new Set();
const frames = new Set();
let stopped = false;
const realSetInterval = globalThis.setInterval;
const realSetTimeout = globalThis.setTimeout;
const realRaf = globalThis.requestAnimationFrame;

beforeAll(async () => {
  globalThis.setInterval = /** @type {any} */ ((/** @type {any[]} */ ...a) => { const id = realSetInterval(...a); timers.add(id); return id; });
  globalThis.setTimeout = /** @type {any} */ ((/** @type {any[]} */ ...a) => { const id = realSetTimeout(...a); timers.add(id); return id; });
  globalThis.requestAnimationFrame = (fn) => { if (stopped) return 0; const id = realRaf(fn); frames.add(id); return id; };
  history.replaceState(null, '', `/live?lv=${LV}`);
  document.body.innerHTML = '<div id="meta"></div><div id="list"></div>';
  // 隠したのは、コメントの行の userId(数字の人と 184 の人)。
  localStorage.setItem(PHONE_BLOCKLIST_KEY, JSON.stringify([HIDDEN_ID, HIDDEN_ANON]));
  vi.stubGlobal('fetch', vi.fn(async (/** @type {string} */ url) => {
    const body = String(url).startsWith('/api/live-ranking') ? rankingPayload() : {};
    return { ok: true, status: 200, json: async () => body };
  }));
  await import('./live-ranking-entry.js');
  const list = /** @type {HTMLElement} */ (document.getElementById('list'));
  await vi.waitFor(() => expect(list.innerHTML).toContain(KEEP_NAME), { timeout: 3000 });
});

afterAll(() => {
  stopped = true;
  for (const id of timers) { clearInterval(id); clearTimeout(id); }
  for (const id of frames) cancelAnimationFrame(id);
  globalThis.setInterval = realSetInterval;
  globalThis.setTimeout = realSetTimeout;
  globalThis.requestAnimationFrame = realRaf;
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('🚩 隠した人は、アプリの /live の応援ランキングにも出ない(この端末の画面だけ)', () => {
  it('名前と顔を変えたあとでも、ギフト・広告・コメントの欄とレーンに出ない(数字の ID で隠す)', () => {
    const html = /** @type {HTMLElement} */ (document.getElementById('list')).innerHTML;
    expect(html).not.toContain(HIDDEN_NEW_NAME);
    expect(html).not.toContain(HIDDEN_NEW_FACE);
    expect(html).not.toContain(userPage(HIDDEN_ID));
    expect(html).not.toContain(`data-uid="${HIDDEN_ID}"`);
  });

  it('184 の人(匿名の ID)も、コメントの欄とたぬ姉のレーンに出ない', () => {
    const html = /** @type {HTMLElement} */ (document.getElementById('list')).innerHTML;
    expect(html).not.toContain(`data-uid="${HIDDEN_ANON}"`);
    expect(html).toContain(`data-uid="${KEEP_ANON}"`);
  });

  it('隠していない人は今までどおり出る', () => {
    const html = /** @type {HTMLElement} */ (document.getElementById('list')).innerHTML;
    expect(html).toContain(KEEP_NAME);
    expect(html).toContain(userPage(KEEP_ID));
    expect(html).toContain(`data-uid="${KEEP_ID}"`);
  });

  it('届いた応答は書き換えない。隠す人がいなければ同じものを返す', () => {
    const original = rankingPayload();
    const before = JSON.stringify(original);
    const out = applyPhoneBlocklistToLiveRanking(original, [HIDDEN_ID]);
    expect(JSON.stringify(original)).toBe(before);
    expect(out.lives[0].gift.rankers.map((/** @type {any} */ r) => String(r.supporterId))).toEqual([KEEP_ID]);
    expect(applyPhoneBlocklistToLiveRanking(original, [])).toBe(original);
    expect(applyPhoneBlocklistToLiveRanking(null, [HIDDEN_ID])).toBe(null);
  });
});
