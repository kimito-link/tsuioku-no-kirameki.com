/**
 * Twitch の配信を途中から開くと、過去のコメントをさかのぼって読み足す。そのあいだも、いま来たコメントが
 * コメビュの一番下に見え続ける(2026-12-23・前は過去分が一番下に足され、新しいコメントを押し出していた)。
 */
import { test, expect } from './fixtures.js';

const KEY = 'tw.testchan.41234567890';

test('コメビュ: 過去分を読み足しているあいだも、いま来たコメントが一番下に見える', async ({ context }) => {
  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker', { timeout: 60_000 }));
  const page = await context.newPage();
  await page.goto(`${sw.url().replace(/\/[^/]*$/, '')}/yt-comeview.html`);
  const start = Date.now();
  const row = (/** @type {string} */ id, /** @type {number} */ at, extra = {}) => ({
    id, channelId: `tw:@${id}`, name: id, text: id, kind: 'text', amount: 0, currency: '', postedAtMs: at, iconUrl: '', ...extra,
  });
  const send = (/** @type {any[]} */ items) =>
    page.evaluate(([videoId, its]) => chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId, items: its } }), /** @type {const} */ ([KEY, items]));
  const texts = () => page.locator('#cvList .nl-tl-row__text').allTextContents();

  await page.evaluate((key) => chrome.storage.local.set({ yt_last_stream_url: { url: 'https://www.twitch.tv/testchan', key, at: Date.now() } }), KEY);
  await send(Array.from({ length: 5 }, (_, i) => row(`live${i}`, start - 5000 + i)));
  await page.reload();
  await expect.poll(async () => (await texts()).length, { timeout: 30_000 }).toBe(5);

  for (let page_ = 0; page_ < 3; page_ += 1) {
    await send(Array.from({ length: 100 }, (_, i) => row(`past${page_}-${i}`, start - 7_200_000 + page_ * 100_000 + i * 1000, { skipVoice: true })));
    await expect(page.locator('#cvCount')).toHaveText(`${5 + page_ + (page_ + 1) * 100} 件`, { timeout: 20_000 });
    await send([row(`live${5 + page_}`, Date.now())]);
    await expect.poll(async () => (await texts()).at(-1), { timeout: 20_000 }).toBe(`live${5 + page_}`);
  }

  const list = await texts();
  expect(list.length).toBe(120);
  expect(list.slice(-8), 'いま来たコメントが下にまとまる').toEqual(Array.from({ length: 8 }, (_, i) => `live${i}`));
  expect(list.slice(0, 112).every((t) => t.startsWith('past')), '過去分は上').toBe(true);
  expect(list[111], '過去分は新しい方が残る').toContain('past2-99');
});

test('コメビュ: 過去のギフトも書かれた時刻の場所に入り、読んでいる行は動かない', async ({ context }) => {
  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker', { timeout: 60_000 }));
  const page = await context.newPage();
  await page.goto(`${sw.url().replace(/\/[^/]*$/, '')}/yt-comeview.html`);
  const start = Date.now();
  const row = (/** @type {string} */ id, /** @type {number} */ at, extra = {}) => ({
    id, channelId: `tw:@${id}`, name: id, text: id, kind: 'text', amount: 0, currency: '', postedAtMs: at, iconUrl: '', ...extra,
  });
  const send = (/** @type {any[]} */ items) =>
    page.evaluate(([videoId, its]) => chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId, items: its } }), /** @type {const} */ ([KEY, items]));
  const list = page.locator('#cvList');
  const names = () => list.evaluate((el) => [...el.querySelectorAll('[data-cv-key]')].map((r) => (r.textContent || '').match(/live\d+|past\d+|bits\d+x/)?.[0] || ''));

  await page.evaluate((key) => chrome.storage.local.set({ yt_last_stream_url: { url: 'https://www.twitch.tv/testchan', key, at: Date.now() } }), KEY);
  await send(Array.from({ length: 40 }, (_, i) => row(`live${i}`, start - 40_000 + i * 1000)));
  await page.reload();
  await expect.poll(async () => (await names()).length, { timeout: 30_000 }).toBe(40);

  // 上へ巻いて live10 のあたりを読んでいる
  const topOf = () => list.evaluate((el) => {
    const r = [...el.querySelectorAll('[data-cv-key]')].find((x) => /live10(?!\d)/.test(x.textContent || ''));
    return Math.round((r?.getBoundingClientRect().top || 0) - el.getBoundingClientRect().top);
  });
  await list.evaluate((el) => {
    const r = [...el.querySelectorAll('[data-cv-key]')].find((x) => /live10(?!\d)/.test(x.textContent || ''));
    el.scrollTop += (r?.getBoundingClientRect().top || 0) - el.getBoundingClientRect().top;
  });
  await page.waitForTimeout(500);
  const before = await topOf();

  // 新しい側から古い側へさかのぼる(Kick の読み方)。ギフトも混ざる
  for (const page_ of [1, 0]) {
    const at = start - 7_200_000 + page_ * 100_000;
    await send([
      ...Array.from({ length: 20 }, (_, i) => row(`past${page_ * 100 + i}`, at + i * 1000, { skipVoice: true })),
      row(`bits${page_}x`, at + 30_000, { kind: 'superchat', amount: 100, currency: 'BITS', amountText: '100', skipVoice: true }),
    ]);
    await expect.poll(async () => (await names()).filter((n) => n === `bits${page_}x`).length, { timeout: 20_000 }).toBeGreaterThan(0);
  }
  const got = await names();
  expect(got.slice(-40).every((n) => n.startsWith('live')), 'いま来たコメントは下にまとまったまま').toBe(true);
  expect(got.indexOf('bits0x'), '過去のギフトは時刻の順').toBeLessThan(got.indexOf('past100'));
  expect(Math.abs((await topOf()) - before), '読んでいた行の位置(px)').toBeLessThan(4);

  // 非表示を変えると、手元の控えからその場で描き直す。届いた順の控えだと、過去分が一番下に並ぶ
  const lasts = await list.evaluate(async (el) => {
    /** @type {string[]} */
    const seen = [];
    const mo = new MutationObserver(() => seen.push([...el.querySelectorAll('[data-cv-key]')].at(-1)?.textContent || ''));
    mo.observe(el, { childList: true });
    await chrome.storage.local.set({ nls_comeview_ng_v1: [{ key: 'tw:@nobody', name: 'nobody', addedAt: Date.now() }] });
    await new Promise((r) => setTimeout(r, 3000));
    mo.disconnect();
    return seen;
  });
  expect(lasts.filter((t) => !t.includes('live')), '描き直した直後も一番下はいまのコメント').toEqual([]);
});
