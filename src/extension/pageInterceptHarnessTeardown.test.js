/** @vitest-environment happy-dom */
// 本物の page-intercept-entry.js を読み込む試験(pageIntercept*LiveSwitch.test.js・pageInterceptChProgramSwitch.test.js)の
//   後片付けの手順 tests/helpers/pageInterceptHarness.js が、読み込みが張ったタイマーを残さず止め、包まれた口を戻すことを確かめる。
//   止めないと、ファイルが終わって happy-dom が片付いたあとに fiber の探索(2 秒後から 1.5 秒ごと)が鳴り、
//   「ReferenceError: document is not defined」の受け手の無い失敗で CI が落ちることがあった(#2071)。
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pageInterceptHarness } from '../../tests/helpers/pageInterceptHarness.js';

const intercept = pageInterceptHarness();

afterEach(async () => {
  await intercept.end();
  delete window.__NLS_PAGE_INTERCEPT__;
});

async function loadIntercept() {
  intercept.begin();
  window.happyDOM.setURL('https://live.nicovideo.jp/watch/lv345678901');
  document.documentElement.removeAttribute('data-nls-fiber-attempts');
  delete window.__NLS_PAGE_INTERCEPT__;
  window.fetch = vi.fn(async () => new Response('', { status: 200 }));
  vi.resetModules();
  await intercept.load(() => import('./page-intercept-entry.js'));
}

describe('page-intercept を読み込む試験の後片付け', () => {
  it('読み込みが張った見回りのタイマーは end() で全部止まり、1 つも鳴らない', async () => {
    await loadIntercept();
    expect(intercept.pendingTimerCount()).toBeGreaterThan(0); // fiber の探索・URL の見回りなど

    await intercept.end();
    expect(intercept.pendingTimerCount()).toBe(0);

    await new Promise((r) => setTimeout(r, 2300)); // 止めていなければ fiber の探索が 2 秒後に鳴り、回数を <html> に書く
    expect(document.documentElement.getAttribute('data-nls-fiber-attempts')).toBeNull();
  });

  it('包まれた fetch・history.pushState/replaceState・XMLHttpRequest は読み込む前のものに戻る', async () => {
    const before = {
      fetch: window.fetch,
      pushState: history.pushState,
      replaceState: history.replaceState,
      open: XMLHttpRequest.prototype.open,
      send: XMLHttpRequest.prototype.send
    };
    await loadIntercept();
    expect(history.pushState).not.toBe(before.pushState);
    expect(XMLHttpRequest.prototype.open).not.toBe(before.open);

    await intercept.end();
    expect(window.fetch).toBe(before.fetch);
    expect(history.pushState).toBe(before.pushState);
    expect(history.replaceState).toBe(before.replaceState);
    expect(XMLHttpRequest.prototype.open).toBe(before.open);
    expect(XMLHttpRequest.prototype.send).toBe(before.send);
  });

  it('読み込みの中で足された popstate の受け手は外れ、戻るを押しても前の page-intercept は知らせを送らない', async () => {
    await loadIntercept();
    await intercept.end();
    const posted = vi.fn();
    const onMessage = (/** @type {MessageEvent} */ e) => {
      if (e.data?.type === 'NLS_SPA_NAVIGATION') posted(e.data);
    };
    window.addEventListener('message', onMessage);
    window.happyDOM.setURL('https://live.nicovideo.jp/watch/lv345678999');
    window.dispatchEvent(new PopStateEvent('popstate'));
    await new Promise((r) => setTimeout(r, 20));
    window.removeEventListener('message', onMessage);
    expect(posted).not.toHaveBeenCalled();
  });
});
