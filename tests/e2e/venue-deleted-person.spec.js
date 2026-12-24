/**
 * 配信でコメントを消された人は、横の欄の応援レーンと会場の席から数秒で外れる。ほかのコメントが残っている人は残る。
 * (2026-12-24 会社PC の YouTube の配信: 全部消された14人のうち10人の席が、ページを読み直すまで会場に残った)
 */
import { test, expect } from './fixtures.js';
import { computePseudoLvForVideoId } from '../../src/lib/youtube/ytPseudoLv.js';

const KEY = 'vAbCdEfGh12';
const channelOf = (/** @type {number} */ i) => `UC${String(i).padStart(22, 'x')}`;
const peopleIn = (/** @type {import('@playwright/test').Locator} */ cells) => cells.evaluateAll((els) =>
  els.map((c) => `${/ファン\d+番/.exec(c.textContent)?.[0]} ${c.querySelector('[data-stats]')?.getAttribute('data-stats') || ''}`).sort());

for (const panelStays of [true, false]) {
  test(`消された人が席から外れる(横の欄を${panelStays ? '開いたまま' : '閉じたあと'})`, async ({ context }) => {
    test.setTimeout(120_000);
    const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || await context.waitForEvent('serviceworker', { timeout: 60_000 });
    const base = sw.url().replace(/\/[^/]*$/, '');
    const helper = await context.newPage();
    await helper.goto(`${base}/status.html`, { waitUntil: 'domcontentloaded' });
    const tell = (/** @type {any} */ message) => helper.evaluate((m) => chrome.runtime.sendMessage(m), message);
    const send = (/** @type {number} */ from, /** @type {number} */ to) => tell({
      type: 'YT_CHAT_ITEMS',
      payload: {
        videoId: KEY, chatFilterLabel: '', claimActive: true,
        items: Array.from({ length: to - from }, (_, k) => from + k).map((i) => ({ id: `y-${i}`, channelId: channelOf(i % 5), name: `ファン${i % 5}番`, login: '', iconUrl: '', badges: [], ts: '', text: `こんにちは ${i}`, kind: 'text', amount: 0, currency: '', postedAtMs: Date.now() }))
      }
    });
    await sw.evaluate((k) => chrome.storage.local.set({ yt_last_stream_url: { url: `https://www.youtube.com/watch?v=${k}`, key: k, at: Date.now() } }), KEY);
    await send(0, 10);

    const venue = await context.newPage();
    await venue.setViewportSize({ width: 1280, height: 800 });
    await venue.goto(`${base}/yt-venue.html?lv=${computePseudoLvForVideoId(KEY)}`);
    const seats = venue.locator('.nlsb-venue-lane-stack .nl-story-userlane-cell');
    const panel = await context.newPage();
    await panel.goto(`${base}/yt-sidepanel.html`);
    const lane = panel.locator('.nl-story-userlane-cell');
    const everyone = [0, 1, 2, 3, 4].map((i) => `ファン${i}番 💬2`);
    await expect.poll(() => peopleIn(lane), { timeout: 40_000 }).toEqual(everyone);
    if (!panelStays) await panel.close();
    await venue.bringToFront();
    await expect.poll(() => peopleIn(seats), { timeout: 40_000 }).toEqual(everyone);

    // 3番の人は全部、1番の人は1件だけ消される
    await tell({ type: 'YT_CHAT_DELETED', payload: { videoId: KEY, ids: ['y-1'], channelIds: [channelOf(3)] } });
    const left = ['ファン0番 💬2', 'ファン1番 💬1', 'ファン2番 💬2', 'ファン4番 💬2'];
    await expect.poll(() => peopleIn(seats).then((p) => p.map((x) => x.split(' ')[0])), { timeout: 10_000 }).toEqual(left.map((x) => x.split(' ')[0]));
    await expect(venue.locator('.nlsb-title')).toHaveText('会場参加者 4人');
    if (panelStays) {
      await panel.bringToFront();
      await expect.poll(() => peopleIn(lane), { timeout: 10_000 }).toEqual(left);
      await venue.bringToFront();
      await expect.poll(() => peopleIn(seats), { timeout: 10_000 }).toEqual(left);
    }

    // 消された人があとでまた書いたら戻る
    await send(13, 14);
    await expect(venue.locator('.nlsb-title')).toHaveText('会場参加者 5人', { timeout: 20_000 });
    if (panelStays) {
      await panel.bringToFront();
      await expect.poll(() => peopleIn(lane), { timeout: 20_000 }).toEqual([...left, 'ファン3番 💬1'].sort());
      await venue.bringToFront();
      await expect.poll(() => peopleIn(seats).then((p) => p.length), { timeout: 20_000 }).toBe(5);
    }
  });
}
