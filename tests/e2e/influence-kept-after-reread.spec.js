// influence-kept-after-reread.spec.js — 一日たって読み直したら人数が取れなかった人の、前のフォロワー数が消えないか(本物の裏方の書き込みを通す)。
import { test, expect } from './fixtures.js';

const DAY = 24 * 60 * 60 * 1000;

test('読み直しで人数が取れなくても、30日以内の人数は残り、30日を過ぎた人数だけ消える', async ({ context }) => {
  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || (await context.waitForEvent('serviceworker'));
  const page = await context.newPage();
  await page.goto(`${sw.url().replace(/\/[^/]*$/, '')}/yt-comeview.html`);
  const { at, after } = await page.evaluate(async (day) => {
    const now = Date.now();
    await chrome.storage.local.set({
      nls_recording_consent_v1: 'agreed',
      nls_influence_v1: { 'kk:@yesterday': { count: 12000, at: now - day - 1000 }, 'kk:@lastmonth': { count: 34000, at: now - 31 * day } },
      nls_influence_new_v1: {},
    });
    const pairs = ['kk:@yesterday', 'kk:@lastmonth', 'kk:@new'].map((key) => ({ key, count: null }));
    await chrome.runtime.sendMessage({ type: 'NLS_INFLUENCE_CACHE_WRITE', pairs });
    const bag = await chrome.storage.local.get(['nls_influence_v1', 'nls_influence_new_v1']);
    return { at: now - day - 1000, after: { ...bag.nls_influence_v1, ...bag.nls_influence_new_v1 } };
  }, DAY);
  expect(after['kk:@yesterday']).toMatchObject({ count: 12000, at });
  expect(after['kk:@yesterday'].triedAt).toBeGreaterThan(at);
  expect(after['kk:@lastmonth'].count).toBeNull();
  expect(after['kk:@new'].count).toBeNull();
});
