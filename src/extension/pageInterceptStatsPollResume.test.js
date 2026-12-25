/** @vitest-environment happy-dom */
// page-intercept は番組ページの HTML を約 30 秒ごと(最初は約 8 秒後)に読み直し、来場者数・コメント数
//   (NLS_INTERCEPT_STATISTICS)を content へ送る(mainWorldPollStats)。content-entry.js はそれを公式の数として持ち
//   (updateOfficialStatistics → officialCommentCount)、記録の情報(buildWatchSnapshotOfficialFields)とパネルの
//   公式コメント数・取得率に出す。
//   SPA でトップなど番組ページでない所へ移ると、URL の見回り(10 秒ごと)がこの読み直しを止める。注記には「番組ページへ
//   戻ったら initEmbeddedAndPoll で再起動」とあったが、initEmbeddedAndPoll は読み込んだときに 1 回呼ばれるだけで、
//   同じタブで番組ページへ戻っても(同じ番組でも別の番組でも)読み直しは二度と動かなかった。ページを読み込み直すまで、
//   この経路の数は届かないまま。
//   本物の page-intercept-entry.js を読み込み、時計を進めて再現する。
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pageInterceptHarness } from '../../tests/helpers/pageInterceptHarness.js';
import { chProgramSwitchMessage } from '../lib/ndgrViewBasePick.js';
import { NLS_AUTH_TOKEN_ATTR } from '../lib/nlsInterceptAuth.js';

const ORIGIN = 'https://live.nicovideo.jp';
const LV_A = 'lv345678901';
const LV_B = 'lv345678999';
const CH = 'ch2526361';

/** 番組ページの HTML(embedded-data の data-props に statistics。src/lib/officialStatsSource.js が読む形)。 */
function watchHtml(watchCount, commentCount) {
  const props = JSON.stringify({ program: { statistics: { watchCount, commentCount } } }).replace(/"/g, '&quot;');
  return `<html><body><script id="embedded-data" data-props="${props}"></script></body></html>`;
}
/** ページごとの数(番組ごとに違う数を返し、どの番組の数として届いたかを見分ける)。 */
const STATS_OF = {
  [`/watch/${LV_A}`]: { viewers: 4000, comments: 700 },
  [`/watch/${LV_B}`]: { viewers: 30, comments: 2 },
  [`/watch/${CH}`]: { viewers: 555, comments: 55 }
};

const intercept = pageInterceptHarness();
const tick = (ms) => vi.advanceTimersByTimeAsync(ms);
const realSetTimeout = globalThis.setTimeout;
/** window.postMessage の届け(happy-dom は本物の時計で届ける)を待つ。 */
async function deliver() {
  await tick(20);
  await new Promise((r) => realSetTimeout(r, 20));
}

/** 統計の読み直し(page-intercept が番組ページの URL を same-origin で読む)だけを数える。 */
let pollFetches = /** @type {string[]} */ ([]);
/** @type {null | ((url: string) => Promise<Response>)} 試験が返事を遅らせたいとき */
let respondWith = null;

/**
 * content-entry.js の流れの模型: NLS_SPA_NAVIGATION と ch の番組の替わり目で今の番組を替え、届いた数を
 * 受け取ったときの番組のものとして持つ。
 */
let content = { liveId: '', /** @type {Map<string, number[]>} */ comments: new Map() };
/** @param {MessageEvent} e */
const onMessage = (e) => {
  const d = e.data;
  if (d?.type === 'NLS_SPA_NAVIGATION') {
    const m = String(d.url || '').match(/\/watch\/(lv\d+|ch\d+)/);
    content.liveId = m ? m[1] : '';
    return;
  }
  if (d?.type === 'NLS_INTERCEPT_STATISTICS' && typeof d.comments === 'number') {
    const lv = content.liveId;
    content.comments.set(lv, [...(content.comments.get(lv) || []), d.comments]);
  }
};
const commentsOf = (lv) => content.comments.get(lv) || [];

async function loadInterceptAt(pathname) {
  vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'Date'] });
  intercept.begin();
  window.happyDOM.setURL(`${ORIGIN}${pathname}`);
  delete window.__NLS_PAGE_INTERCEPT__;
  document.body.innerHTML = '';
  pollFetches = [];
  respondWith = null;
  const m = pathname.match(/\/watch\/(lv\d+|ch\d+)/);
  content = { liveId: m ? m[1] : '', comments: new Map() };
  window.fetch = vi.fn(async (input, init) => {
    const url = typeof input === 'string' ? input : String(input?.url || '');
    const u = new URL(url, ORIGIN);
    if (init?.credentials === 'same-origin' && u.origin === ORIGIN && /^\/watch\//.test(u.pathname)) {
      pollFetches.push(u.pathname);
      if (respondWith) return respondWith(u.pathname);
      const s = STATS_OF[u.pathname] || { viewers: 1, comments: 1 };
      return new Response(watchHtml(s.viewers, s.comments), { status: 200, headers: { 'content-type': 'text/html' } });
    }
    return new Response('{}', { status: 200 });
  });
  window.addEventListener('message', onMessage);
  vi.resetModules();
  await intercept.load(() => import('./page-intercept-entry.js'));
  await tick(600); // embedded-data の待ち(0.5 秒ごと)が initEmbeddedAndPoll を呼ぶ
}

/** SPA で移る(プレイヤーが history.pushState を呼ぶ)。URL の見回りは 10 秒ごと。 */
async function spaMoveTo(pathname) {
  history.pushState({}, '', pathname);
  await tick(10_100);
}

/** その間に読み直した回数。 */
async function pollsIn(ms) {
  const n0 = pollFetches.length;
  await tick(ms);
  return pollFetches.length - n0;
}

afterEach(async () => {
  const done = intercept.end(); // end は 0ms のタイマーを待つので、偽の時計を進めて流す
  await tick(5);
  await done;
  vi.useRealTimers();
  window.removeEventListener('message', onMessage);
  delete window.__NLS_PAGE_INTERCEPT__;
  document.body.innerHTML = '';
});

describe('page-intercept: トップへ離れて番組ページへ戻ったら、統計の読み直しをもう一度始める(1 本だけ)', () => {
  it('番組ページで読み直しが動き、トップでは止まる(今までどおり)', async () => {
    await loadInterceptAt(`/watch/${LV_A}`);
    expect(await pollsIn(59_000)).toBe(2); // 約 8 秒後と 30 秒後
    await deliver();
    expect(commentsOf(LV_A)).toEqual([700, 700]);
    await spaMoveTo('/');
    expect(await pollsIn(120_000)).toBe(0);
  });

  it('同じ番組: 番組ページ → トップ → 同じ番組ページへ戻ると、読み直しがまた動き、数がその番組に届く', async () => {
    await loadInterceptAt(`/watch/${LV_A}`);
    await tick(60_000);
    await spaMoveTo('/');
    await deliver();
    const before = commentsOf(LV_A).length;
    await spaMoveTo(`/watch/${LV_A}`);
    expect(await pollsIn(120_000)).toBeGreaterThanOrEqual(4);
    await deliver();
    expect(commentsOf(LV_A).length).toBeGreaterThan(before);
  });

  it('別の番組: A → トップ → B へ移ると、B のページを読み直し、B の数として届く(A の数は B に入らない)', async () => {
    await loadInterceptAt(`/watch/${LV_A}`);
    await tick(60_000);
    await spaMoveTo('/');
    await spaMoveTo(`/watch/${LV_B}`);
    await tick(120_000);
    await deliver();
    expect(pollFetches.slice(-3)).toEqual([`/watch/${LV_B}`, `/watch/${LV_B}`, `/watch/${LV_B}`]);
    expect(commentsOf(LV_B).length).toBeGreaterThanOrEqual(4);
    expect(new Set(commentsOf(LV_B))).toEqual(new Set([STATS_OF[`/watch/${LV_B}`].comments]));
  });

  it('A で読み始めた読み直しが届く前に B へ移ったら、届いた A の数は B の数にならない', async () => {
    await loadInterceptAt(`/watch/${LV_A}`);
    /** @type {((r: Response) => void) | null} */
    let release = null;
    respondWith = () => new Promise((r) => { release = r; });
    await tick(8_000); // A のページを読み始める(返事はまだ)
    expect(pollFetches).toEqual([`/watch/${LV_A}`]);
    history.pushState({}, '', `/watch/${LV_B}`); // 「次の放送」
    const s = STATS_OF[`/watch/${LV_A}`];
    /** @type {any} */ (release)(new Response(watchHtml(s.viewers, s.comments), { status: 200 }));
    await deliver();
    expect(commentsOf(LV_B)).toEqual([]);
  });

  it('ch のタブ: 読み直しの途中で次の枠へ替わったら、届いた前の枠の数は次の枠の数にならない', async () => {
    await loadInterceptAt(`/watch/${CH}`);
    content.liveId = LV_A;
    const token = document.documentElement.getAttribute(NLS_AUTH_TOKEN_ATTR);
    window.postMessage(chProgramSwitchMessage(CH, LV_A, token), '*');
    await deliver();
    /** @type {((r: Response) => void) | null} */
    let release = null;
    respondWith = () => new Promise((r) => { release = r; });
    await tick(8_000);
    expect(pollFetches).toEqual([`/watch/${CH}`]);
    window.postMessage(chProgramSwitchMessage(CH, LV_B, token), '*'); // content の見回りが次の枠を知らせる
    content.liveId = LV_B;
    await deliver();
    const s = STATS_OF[`/watch/${CH}`];
    /** @type {any} */ (release)(new Response(watchHtml(s.viewers, s.comments), { status: 200 }));
    await deliver();
    expect(commentsOf(LV_B)).toEqual([]);
  });

  it('番組ページ(次の放送へ移るのも含む)とトップを 100 回行き来しても、読み直しは 30 秒に 1 回のままで、離れたあとに残るタイマーも増えない', async () => {
    await loadInterceptAt(`/watch/${LV_A}`);
    await tick(310_000); // コメント欄の探し直し(1.5 秒ごと・最大 200 回)を終わらせ、残るタイマーを読み直しと見回りだけにする
    await spaMoveTo('/');
    const timersAfterFirstLeave = intercept.pendingTimerCount();
    for (let c = 0; c < 100; c += 1) {
      await spaMoveTo(`/watch/lv${345679000 + c}`);
      await spaMoveTo(`/watch/lv${345680000 + c}`); // 番組ページのまま「次の放送」へ(読み直しは張り直さず続ける)
      if (c === 99) {
        await tick(30_000); // 戻ってすぐの 1 回(約 8 秒後)を過ぎてから数える
        expect(await pollsIn(300_000)).toBe(10); // 5 分で 10 回 = 30 秒に 1 回
      }
      await spaMoveTo('/');
    }
    expect(await pollsIn(120_000)).toBe(0);
    expect(intercept.pendingTimerCount()).toBe(timersAfterFirstLeave);
  });
});
