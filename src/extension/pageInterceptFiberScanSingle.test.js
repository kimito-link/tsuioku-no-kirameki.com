/** @vitest-environment happy-dom */
// page-intercept はコメント欄(React の fiber)を 3 秒ごとに走査して番号と userId を拾う。コメント欄が見つかるまでは
//   1.5 秒ごとに探し直すが、プレイヤーの通信(fetch)からも探し直していて、予約の数を数えていなかった。
//   見つかるまでの間に fetch のたびに予約の列が 1 本ずつ増え、見つかった瞬間に列の数だけ 3 秒ごとの走査が張られる
//   (同じ走査が何重にも走る)。SPA で番組ページを離れても止まるのは最後に張った 1 本だけで、残りはタブを閉じるまで残る。
//   番組ページとトップを行き来するたびに(会場・コメント欄の付け直し)残りが溜まっていた。
//   本物の page-intercept-entry.js を読み込み、時計を進めて再現する。走査の回数は <html> の診断 data-nls-fiber-scans。
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pageInterceptHarness } from '../../tests/helpers/pageInterceptHarness.js';

const intercept = pageInterceptHarness();
const scans = () => Number(document.documentElement.getAttribute('data-nls-fiber-scans') || 0);
const tick = (ms) => vi.advanceTimersByTimeAsync(ms);

async function loadInterceptAt(pathname) {
  vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'Date'] });
  intercept.begin();
  window.happyDOM.setURL(`https://live.nicovideo.jp${pathname}`);
  delete window.__NLS_PAGE_INTERCEPT__;
  document.body.innerHTML = '';
  window.fetch = vi.fn(async () => new Response('{}', { status: 200, headers: { 'content-type': 'text/html' } }));
  vi.resetModules();
  await intercept.load(() => import('./page-intercept-entry.js'));
}

/** プレイヤーの通信(page-intercept が包んだ fetch を通る)。 */
async function playerFetches() {
  const res = await window.fetch('https://live.nicovideo.jp/front/api/v1/watch/programs');
  await res.text();
}

/** 番組ページを開く: プレイヤーが 3 秒おきに通信し、約 9 秒後にコメント欄が付く。そのあとも通信は続く。 */
async function watchPageMounts() {
  for (let k = 0; k < 3; k += 1) {
    await playerFetches();
    await tick(3100);
  }
  const panel = document.createElement('div');
  panel.className = 'ga-ns-comment-panel';
  document.body.appendChild(panel);
  await tick(1600);
  await playerFetches();
  await tick(3100);
  return panel;
}

/** 30 秒の間に走査した回数。 */
async function scansIn30s() {
  const s0 = scans();
  await tick(30_000);
  return scans() - s0;
}

/** トップへ移ってコメント欄が外れる(URL の見回りは 10 秒ごと)。 */
async function leaveToTop(panel) {
  history.pushState({}, '', '/');
  panel.remove();
  await tick(10_100);
}

afterEach(async () => {
  const done = intercept.end(); // end は 0ms のタイマーを待つので、偽の時計を進めて流す
  await tick(5);
  await done;
  vi.useRealTimers();
  delete window.__NLS_PAGE_INTERCEPT__;
  document.body.innerHTML = '';
});

describe('page-intercept: コメント欄の走査は何度探し直しても 1 本だけ(3 秒に 1 回)', () => {
  it('コメント欄が付くまでの間にプレイヤーが何度通信しても、見つかったあとの走査は 3 秒に 1 回', async () => {
    await loadInterceptAt('/watch/lv345678901');
    await watchPageMounts();
    expect(await scansIn30s()).toBe(10);
  });

  it('番組ページとトップを 100 回行き来しても、走査は 3 秒に 1 回のままで、離れたあとに残るタイマーも増えない', async () => {
    await loadInterceptAt('/watch/lv345678901');
    let panel = await watchPageMounts();
    await leaveToTop(panel);
    const timersAfterFirstLeave = intercept.pendingTimerCount();
    for (let c = 0; c < 100; c += 1) {
      history.pushState({}, '', `/watch/lv${345679000 + c}`); // 別の番組を開く(会場・コメント欄の付け直し)
      panel = await watchPageMounts();
      if (c === 99) expect(await scansIn30s()).toBe(10);
      await leaveToTop(panel);
    }
    expect(intercept.pendingTimerCount()).toBe(timersAfterFirstLeave);
  });
});
