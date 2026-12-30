/**
 * 配信ページを開き直した直後に前の記録の読み込みが返ってこなくても、まだ畳み込んでいない前の行も、
 *   その間に届いた行も消えない。
 */
import { testOffline as test, expect } from './fixtures.js';
import { extWorker, openWatch, postIntercept, routeWatchOnly, shownRows } from './nicoWatchMock.js';

test('前のテールの読み込みが時間切れになっても、前の行と新しい行の両方が記録に残る', async ({ context }) => {
  test.setTimeout(90_000);
  const live = 'lv145300077';
  const tailKey = `nls_ctail_${live}`;
  await routeWatchOnly(context);
  const sw = await extWorker(context);
  await sw.evaluate(
    ([key, id]) => chrome.storage.local.set({ [key]: [1, 2, 3].map((n) => ({ liveId: id, commentNo: String(n), text: `前の行${n}`, userId: '12345' })) }),
    [tailKey, live]
  );
  const page = await openWatch(context, live);

  // 拡張の世界の chrome.storage.local.get を、テールの1回目だけ返ってこなくする
  const cdp = await context.newCDPSession(page);
  /** @type {number[]} */
  const worlds = [];
  cdp.on('Runtime.executionContextCreated', ({ context: c }) => {
    if (c.auxData?.type === 'isolated' && c.origin.startsWith('chrome-extension://')) worlds.push(c.id);
  });
  await cdp.send('Runtime.enable');
  expect(worlds.length).toBeGreaterThan(0);
  for (const contextId of worlds) {
    await cdp.send('Runtime.evaluate', {
      contextId,
      expression: `(() => {
        const real = chrome.storage.local.get.bind(chrome.storage.local);
        globalThis.__tailStalls = 0;
        chrome.storage.local.get = (keys, ...rest) => keys === ${JSON.stringify(tailKey)} && globalThis.__tailStalls++ === 0 ? new Promise(() => {}) : real(keys, ...rest);
      })()`
    });
  }

  await postIntercept(page, { type: 'NLS_INTERCEPT_CHAT_ROWS', rows: [{ commentNo: '4', text: '新しい行4', vpos: 100 }] });
  await expect
    .poll(async () => (await shownRows(sw, live)).map((r) => String(r.commentNo)).sort(), { timeout: 40_000 })
    .toEqual(['1', '2', '3', '4']);
  const stalls = await Promise.allSettled(worlds.map((contextId) => cdp.send('Runtime.evaluate', { contextId, expression: 'globalThis.__tailStalls' })));
  // 本当に1回目が止まり、読み直した(途中で消えた枠は数えない)
  expect(stalls.some((r) => r.status === 'fulfilled' && r.value.result.value > 1)).toBe(true);
});
