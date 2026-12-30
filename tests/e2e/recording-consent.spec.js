import { test, expect } from './fixtures.js';
import { VID, routeDemoVideo } from '../../scripts/lib/demo-video-page.mjs';
import { E2E_MOCK_WATCH_URL as MOCK_WATCH } from './constants.js';

/** 保存された記録(ニコ生のコメント)のキーがあるか */
const hasRecord = (sw) => sw.evaluate(async () => {
  const bag = await chrome.storage.local.get(null);
  return Object.entries(bag).some(([k, v]) => /^nls_(comments|cchunk|ctail)_lv/.test(k) && Array.isArray(v) && v.length > 0);
});

test('新しく入れた人は、同意するまで記録されず、同意すると記録が始まる', async ({ context }) => {
  const sw = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  await expect.poll(() => sw.evaluate(() => Boolean(globalThis.__nlsRecordingConsent))).toBe(true);
  await sw.evaluate(() => globalThis.__nlsRecordingConsent.begin());
  const base = new URL('.', sw.url()).href;

  const watch = await context.newPage();
  await watch.goto(MOCK_WATCH);
  await watch.waitForTimeout(8000);
  expect(await hasRecord(sw)).toBe(false);
  // コメントした人の名前・フォロワー数の控えも、同意の前には作らない
  const before = await sw.evaluate(async () => Object.keys(await chrome.storage.local.get(null)));
  expect(before.filter((k) => /influence|user_comment_profile|commenter_follow/.test(k))).toEqual([]);

  for (const name of ['popup.html', 'yt-sidepanel.html']) {
    const panel = await context.newPage();
    await panel.goto(base + name);
    await expect(panel.locator('#recordingConsent button')).toHaveText('同意して始める');
    await panel.close();
  }

  const welcome = await context.newPage();
  await welcome.goto(`${base}welcome.html`);
  await welcome.getByRole('button', { name: '同意して始める' }).click();
  await expect(welcome.locator('#recordingStarted')).toBeVisible();
  await expect(welcome.locator('#recordingConsent')).toBeHidden();
  await expect.poll(() => sw.evaluate(() => chrome.storage.local.get(['nls_recording_enabled', 'ytm:nls_recording_enabled'])))
    .toEqual({ nls_recording_enabled: true, 'ytm:nls_recording_enabled': true });

  await watch.bringToFront();
  await watch.reload();
  await expect.poll(() => hasRecord(sw), { timeout: 40_000 }).toBe(true);
});

test('動画のページでも、同意するまで動画のコメントを控えない', async ({ context }) => {
  await routeDemoVideo(context);
  const sw = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  await expect.poll(() => sw.evaluate(() => Boolean(globalThis.__nlsRecordingConsent))).toBe(true);
  await sw.evaluate(() => globalThis.__nlsRecordingConsent.begin());
  const card = () => sw.evaluate(async () => (await chrome.storage.local.get('yt_video_watch_card_v1')).yt_video_watch_card_v1?.videoId);

  const page = await context.newPage();
  await page.goto(`https://www.youtube.com/watch?v=${VID}`);
  await page.waitForTimeout(10_000);
  expect(await card()).toBeUndefined();

  await sw.evaluate(() => chrome.storage.local.set({ nls_recording_consent_v1: 'agreed', nls_recording_enabled: true, 'ytm:nls_recording_enabled': true }));
  await expect.poll(card, { timeout: 30_000 }).toBe(VID);
});
