// video-recording-off.spec.js — 横の欄で「記録」を OFF にしたら、動画のコメントは会場に出るだけで PC に残らない。ON に戻すと残る。
import { test, expect } from './fixtures.js';

test('記録を OFF にした動画のコメントは、会場に出ても記録の箱に残らない', async ({ context }) => {
  test.setTimeout(90_000);
  const comments = Array.from({ length: 12 }, (_, i) => ({
    id: 100_000_100 - i, secret: false, user_id: 20_000_000 + i, user_name: `見た人${i}`, profile_image_url: '', created: 1_798_000_000 - i * 60, comment: `すてきな歌 ${i}`,
  }));
  await context.route(/^https:\/\/(?!127)/, (r) => {
    const u = new URL(r.request().url());
    if (r.request().resourceType() === 'document') return r.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><meta charset="utf-8"><title>動画</title><main>動画のページ</main>' });
    if (u.pathname === '/api-web/movies/HNnBL3fV') return r.fulfill({ json: { movie: { title: '歌ってみた', userId: 12345678, userName: '歌う人', profileImageUrl: '' } } });
    if (u.pathname !== '/api-web/movies/HNnBL3fV/comments') return r.abort();
    return r.fulfill({ json: { comments, commentsCount: 12, hasNext: false, nextCursor: 0 } });
  });
  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || (await context.waitForEvent('serviceworker'));
  await sw.evaluate(() => chrome.storage.local.set({ nls_recording_consent_v1: 'agreed' }));
  const savedRows = () => sw.evaluate(async () => {
    if (!(await indexedDB.databases()).some((d) => d.name === 'yt_kirameki_db')) return 0;
    const db = await new Promise((ok, ng) => { const q = indexedDB.open('yt_kirameki_db'); q.onsuccess = () => ok(q.result); q.onerror = () => ng(q.error); });
    try {
      let hits = 0;
      for (const name of db.objectStoreNames) {
        const rows = await new Promise((ok, ng) => { const q = db.transaction(name).objectStore(name).getAll(); q.onsuccess = () => ok(q.result); q.onerror = () => ng(q.error); });
        hits += rows.filter((x) => JSON.stringify(x).includes('すてきな歌')).length;
      }
      return hits;
    } finally {
      db.close();
    }
  });
  const panel = await context.newPage();
  await panel.goto(`${sw.url().replace(/\/[^/]*$/, '')}/yt-sidepanel.html`);
  const toggle = panel.locator('#recordToggle');
  await expect(toggle).toBeAttached();
  await toggle.evaluate((el) => el.click());
  await expect.poll(() => sw.evaluate(async () => (await chrome.storage.local.get('ytm:nls_recording_enabled'))['ytm:nls_recording_enabled'])).toBe(false);

  const page = await context.newPage();
  await page.goto('https://mixch.tv/m/HNnBL3fV');
  await page.locator('.nlsb-toggle').click();
  await expect(page.locator('.nlsb-vgrid-unit')).toHaveCount(12, { timeout: 15_000 });
  await page.waitForTimeout(6000); // 書くとしたら書き終わる時間
  expect(await savedRows()).toBe(0);

  await toggle.evaluate((el) => el.click());
  await expect.poll(() => sw.evaluate(async () => (await chrome.storage.local.get('ytm:nls_recording_enabled'))['ytm:nls_recording_enabled'])).toBe(true);
  await page.reload();
  await expect.poll(savedRows, { timeout: 20_000 }).toBeGreaterThan(0);
});
