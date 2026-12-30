/** @vitest-environment happy-dom */
/**
 * /live/?lv= を開いたとき、放送中の一覧(/api/live-ranking)はまだ無い(404)が、貼った配信だけは取れた場合。
 *   直す前は上の行が「放送中 0 配信・貼った配信は放送が終わっています…」となり、いつ集めた値かも出なかった
 *   (何も放送していないように見え、古さも分からない)。
 *   本物の live/index.html と本物の live-ranking-entry.js を、/api/live-ranking と同じ形の応答で動かして確かめる。
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const LV = 'lv350000777';
const CAPTURED_MS_AGO = 3 * 60 * 1000;

/** GET /api/live-ranking?lv= の応答と同じ形(api/live-ranking.js handleSingle: { ok, capturedAt, live, cached })。 */
function singlePayload() {
  const capturedAt = Date.now() - CAPTURED_MS_AGO;
  return {
    ok: true,
    capturedAt,
    cached: true,
    live: {
      liveId: LV,
      title: '終わった配信',
      onAir: false,
      isUserBroadcast: true,
      beginTime: Math.floor(capturedAt / 1000) - 3600,
      endTime: Math.floor(capturedAt / 1000) - 60,
      watchCount: 120,
      commentCount: 40,
      giftTotal: 300,
      adTotal: 0,
      streamer: { id: '1', name: '配信者' },
      watchUrl: `https://live.nicovideo.jp/watch/${LV}`,
      gift: { rankers: [] },
      ad: { ranking: [] }
    }
  };
}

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
  history.replaceState(null, '', `/live/?lv=${LV}`);
  // 本物のページの <body>(script は動かさない)。
  const html = readFileSync('tsuioku-no-kirameki/live/index.html', 'utf8');
  const body = (html.match(/<body[^>]*>([\s\S]*)<\/body>/) || ['', ''])[1].replace(/<script\b[\s\S]*?<\/script>/g, '');
  document.body.innerHTML = body;
  vi.stubGlobal('fetch', vi.fn(async (/** @type {string} */ url) => {
    const u = String(url);
    if (u.startsWith('/api/live-ranking?lv=')) return { ok: true, status: 200, json: async () => singlePayload() };
    // 放送中の一覧はまだ集めていない(api/live-ranking.js: 404 { ok:false, error:'not collected yet' })。
    if (u === '/api/live-ranking' || u.startsWith('/api/live-ranking?refresh=')) {
      return { ok: false, status: 404, json: async () => ({ ok: false, error: 'not collected yet' }) };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  }));
  await import('./live-ranking-entry.js');
  const list = /** @type {HTMLElement} */ (document.getElementById('list'));
  await vi.waitFor(() => expect(list.innerHTML).toContain('終わった配信'), { timeout: 3000 });
});

afterAll(() => {
  stopped = true;
  for (const id of timers) { clearInterval(id); clearTimeout(id); }
  for (const id of frames) cancelAnimationFrame(id);
  globalThis.setInterval = realSetInterval;
  globalThis.setTimeout = realSetTimeout;
  globalThis.requestAnimationFrame = realRaf;
  vi.unstubAllGlobals();
});

describe('/live/?lv=: 一覧が取れず貼った配信だけ取れたとき、上の行が「放送中 0 配信」と言わない', () => {
  it('「放送中 0 配信」と書かず、一覧がまだ集計されていないことを言う', () => {
    const meta = /** @type {HTMLElement} */ (document.getElementById('meta')).textContent || '';
    expect(meta).not.toMatch(/放送中 \d+ 配信/);
    expect(meta).toContain('まだ集計されていません');
    expect(meta).toContain('貼った配信は放送が終わっています');
  });

  it('貼った配信を集めた時刻(3分前)を上の行と自動更新の欄に出す', () => {
    const meta = /** @type {HTMLElement} */ (document.getElementById('meta')).textContent || '';
    expect(meta).toContain('3分前 更新');
    const cd = /** @type {HTMLElement} */ (document.getElementById('refreshCountdown'));
    return vi.waitFor(() => expect(cd.textContent).toContain('3分前の収集'), { timeout: 3000 });
  });
});
