/**
 * 横の欄を一度も開かず会場だけ開いても、席にコメント数と「+N件」の札が出る。
 * (2026-12-22 会社PC の Kick: 会場だけだと92秒で顔は516出たのに、件数も札も0だった)
 */
import { test, expect } from './fixtures.js';
import { E2E_MOCK_WATCH_URL } from './constants.js';
import { openInlineVenue } from './venueProbe.js';
import { buildChunkIndex, chunkIndexKey, chunkMigratedKey, chunkStorageKey } from '../../src/lib/commentChunkStore.js';
import { computePseudoLvForVideoId } from '../../src/lib/youtube/ytPseudoLv.js';

const LV = 'lv888888888';

test('会場だけでも、席のコメント数と直近の札が出て、札は1分で消える', async ({ context }) => {
  test.setTimeout(180_000);
  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || await context.waitForEvent('serviceworker', { timeout: 60_000 });
  // 10人が3件ずつ、10分前に書いた
  await sw.evaluate((items) => chrome.storage.local.set(items), {
    [`nls_comments_${LV}`]: Array.from({ length: 30 }, (_, i) => ({ id: `c${i}`, commentNo: String(i + 1), text: `こんにちは ${i}`, liveId: LV, userId: String(100000 + (i % 10)), nickname: `ユーザー${i % 10}`, capturedAt: Date.now() - 600_000 + i }))
  });
  const page = await context.newPage();
  await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
  await openInlineVenue(page);

  const seats = () => page.evaluate(() => Array.from(document.querySelectorAll('.nlsb-venue-lane-stack .nl-story-userlane-cell'), (c) => ({
    text: c.textContent.replace(/\s+/g, ' ').trim(),
    stats: c.querySelector('[data-stats]')?.getAttribute('data-stats') || '',
    pulse: c.getAttribute('data-pulse') || ''
  })));
  const old = async () => (await seats()).filter((s) => /10000\d/.test(s.text));
  await expect.poll(async () => (await old()).length, { timeout: 40_000 }).toBe(10);
  await expect.poll(async () => (await old()).every((s) => s.stats === '💬3'), { timeout: 20_000 }).toBe(true);
  expect((await old()).filter((s) => s.pulse), '10分前に書いた人に札は付かない').toEqual([]);

  // 1人だけ新しく2件書く(記録と同じ保存先へ足す)
  const added = Date.now();
  await sw.evaluate(async ({ lv, at }) => {
    const key = `nls_comments_${lv}`;
    const rows = (await chrome.storage.local.get(key))[key];
    const fresh = [31, 32].map((no) => ({ id: `c${no}`, commentNo: String(no), text: `新しい ${no}`, liveId: lv, userId: '100003', nickname: 'ユーザー3', capturedAt: at }));
    await chrome.storage.local.set({ [key]: [...rows, ...fresh], [`nls_ctail_${lv}`]: fresh });
  }, { lv: LV, at: added });
  await expect.poll(async () => (await seats()).filter((s) => s.pulse).map((s) => s.pulse), { timeout: 15_000 }).toEqual(['+2件']);
  expect((await old()).find((s) => s.pulse).text).toContain('100003');
  await expect.poll(async () => (await old()).find((s) => s.text.includes('100003')).stats, { timeout: 15_000 }).toBe('💬5');
  await expect.poll(async () => (await seats()).filter((s) => s.pulse).length, { timeout: 80_000 }).toBe(0);
  expect(Date.now() - added).toBeGreaterThan(55_000);
});

test('会場だけでも、開いたあとに取り込まれた過去のコメントが席の件数に入る', async ({ context }) => {
  test.setTimeout(120_000);
  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || await context.waitForEvent('serviceworker', { timeout: 60_000 });
  const chunk = (from, to) => Array.from({ length: to - from }, (_, k) => from + k).map((i) => ({ id: `c${i}`, commentNo: String(i + 1), text: `こんにちは ${i}`, liveId: LV, userId: String(100000 + (i % 5)), nickname: `ユーザー${i % 5}`, capturedAt: Date.now() - 600_000 + i }));
  const index = (seqs, total) => ({ ...buildChunkIndex(LV, { seqs, total }) });
  await sw.evaluate((items) => chrome.storage.local.set(items), {
    [chunkStorageKey(LV, 0)]: chunk(100, 110), [chunkIndexKey(LV)]: index([0], 10), [chunkMigratedKey(LV)]: true,
    nls_recording_enabled: false // このページの記録が、足したチャンクの目次を書き戻さないように
  });
  const page = await context.newPage();
  await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
  await openInlineVenue(page);
  const counts = () => page.evaluate(() => Array.from(document.querySelectorAll('.nlsb-venue-lane-stack .nl-story-userlane-cell'))
    .filter((c) => /10000\d/.test(c.textContent)).map((c) => c.querySelector('[data-stats]')?.getAttribute('data-stats') || ''));
  await expect.poll(counts, { timeout: 40_000 }).toEqual(Array(5).fill('💬2'));
  await page.waitForTimeout(8_000); // 開いた直後の読み直しが終わってから足す
  // 前のチャンクと同じ番号の、通信から届いた版(印付き)。件数に入れない
  const again = chunk(100, 105).map((r) => ({ ...r, id: `n-${r.id}`, vpos: 60_000, ndgrUpgrade: true }));
  // 過去のコメントの取り込み(直近の控えを通らず、保存へまとめて入る)
  await sw.evaluate((items) => chrome.storage.local.set(items), { [chunkStorageKey(LV, 1)]: [...chunk(0, 50), ...again], [chunkIndexKey(LV)]: index([0, 1], 60) });
  await expect.poll(counts, { timeout: 70_000 }).toEqual(Array(5).fill('💬12'));
});

for (const [service, key] of [['kick', 'kk.testkick.9001'], ['youtube', 'vAbCdEfGh12']]) {
  test(`${service}: 会場だけでも、席のコメント数と直近の札が出る`, async ({ context }) => {
    test.setTimeout(120_000);
    const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || await context.waitForEvent('serviceworker', { timeout: 60_000 });
    const base = sw.url().replace(/\/[^/]*$/, '');
    const helper = await context.newPage();
    await helper.goto(`${base}/status.html`, { waitUntil: 'domcontentloaded' });
    const send = (from, to) => helper.evaluate(({ videoId, items }) => chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId, chatFilterLabel: '', items, claimActive: true } }), {
      videoId: key,
      items: Array.from({ length: to - from }, (_, k) => from + k).map((i) => ({ id: `${service}-${i}`, channelId: `person-${i % 5}`, name: `ファン${i % 5}`, login: `fan${i % 5}`, iconUrl: '', badges: [], ts: '', text: `こんにちは ${i}`, kind: 'text', amount: 0, currency: '', postedAtMs: Date.now() }))
    });
    await send(0, 10);
    const venue = await context.newPage();
    await venue.setViewportSize({ width: 1280, height: 800 });
    await venue.goto(`${base}/yt-venue.html?lv=${computePseudoLvForVideoId(key)}`);
    const cells = venue.locator('.nlsb-venue-lane-stack .nl-story-userlane-cell');
    const read = () => cells.evaluateAll((els) => els.map((c) => `${c.querySelector('[data-stats]')?.getAttribute('data-stats') || ''} ${c.getAttribute('data-pulse') || ''}`));
    await expect.poll(read, { timeout: 40_000 }).toEqual(Array(5).fill('💬2 +2件'));
    await send(10, 15);
    await expect.poll(read, { timeout: 20_000 }).toEqual(Array(5).fill('💬3 +3件'));
  });
}
