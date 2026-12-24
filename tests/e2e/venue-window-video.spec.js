/**
 * 別ウィンドウの会場(2026-12-24 りんく「映像もってこれないの？ なら スペースとるのでこの部分じゃまじゃない？」)。
 *   - 映像を出していないときは、映像の場所を取らず席が窓いっぱいに広がる(全サービス)
 *   - 映像を出せるサービスでは「映像を出す」で出せて、選んだことを次も覚える。出した映像には何も重ねない
 *   - 「元のタブへ」は、その配信のタブを前に出す
 */
import { readFileSync } from 'node:fs';
import { testOffline as test, expect } from './fixtures.js';
import { computePseudoLvForVideoId } from '../../src/lib/youtube/ytPseudoLv.js';

const YOUTUBE_KEY = 'vAbCdEfGh12';
const html = (/** @type {string} */ body) => ({ contentType: 'text/html; charset=utf-8', body });

async function openVenue(context, platform, key) {
  const sw = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker', { timeout: 60_000 });
  const base = sw.url().replace(/\/[^/]*$/, '');
  const helper = await context.newPage();
  await helper.goto(`${base}/status.html`, { waitUntil: 'domcontentloaded' });
  if (platform === 'niconico') {
    await sw.evaluate((lv) => chrome.storage.local.set({ [`nls_comments_${lv}`]: Array.from({ length: 80 }, (_, i) => ({ id: `c${i}`, commentNo: String(i + 1), text: `こんにちは ${i}`, liveId: lv, userId: String(100000 + i), nickname: `ユーザー${i}`, capturedAt: Date.now() - 60_000 + i })) }), key);
  } else {
    await helper.evaluate((videoId) => chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId, chatFilterLabel: '', claimActive: true, items: Array.from({ length: 80 }, (_, i) => ({ id: `m${i}`, channelId: `person-${i}`, name: `ファン${i}`, login: `fan${i}`, iconUrl: '', badges: [], ts: '', text: `こんにちは ${i}`, kind: 'text', amount: 0, currency: '', postedAtMs: Date.now() })) } }), key);
  }
  await helper.close();
  const venue = await context.newPage();
  await venue.setViewportSize({ width: 1080, height: 1800 });
  const url = platform === 'niconico' ? `${base}/venue.html?lv=${key}` : `${base}/yt-venue.html?lv=${computePseudoLvForVideoId(key)}&pf=${platform}`;
  await venue.goto(url, { waitUntil: 'domcontentloaded' });
  await expect(venue.locator('.nlsb-venue-lane-stack .nl-story-userlane-cell').first()).toBeVisible({ timeout: 40_000 });
  return venue;
}

const boxOf = (page, selector) => page.locator(selector).evaluate((el) => {
  const r = el.getBoundingClientRect();
  return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height };
});

for (const [platform, key, video] of /** @type {const} */ ([
  ['youtube', YOUTUBE_KEY, true], ['kick', 'kk.testkick.9001', true], ['twitcasting', 'tc.testcas.9001', true],
  ['twitch', 'tw.testch.9001', false], ['niconico', 'lv888888888', false]
])) {
  test(`${platform}: 映像を出していないときは席が窓いっぱいに広がる`, async ({ context }) => {
    test.setTimeout(90_000);
    const venue = await openVenue(context, platform, key);
    for (const [width, height] of [[1080, 1800], [1280, 800], [560, 800]]) {
      await venue.setViewportSize({ width, height });
      await expect.poll(async () => (await boxOf(venue, '.nlsb-seating')).top, { message: `${width}x${height}` }).toBeLessThanOrEqual(200);
      expect(height - (await boxOf(venue, '.nlsb-seating')).bottom).toBeLessThan(20);
      expect(await venue.locator('.nlsb-safe-area').isVisible()).toBe(false);
    }
    await venue.setViewportSize({ width: 1080, height: 1800 });
    await expect(venue.getByRole('button', { name: '元のタブへ' })).toBeVisible();
    const videoButton = venue.getByRole('button', { name: '映像を出す' });
    if (video) await expect(videoButton).toBeVisible({ timeout: 10_000 });
    else await expect(videoButton).toBeHidden();
  });
}

test('YouTube: 映像を出すと何も重ならずに映り、次に開いたときも出る。断られたら場所を返す', async ({ context }) => {
  test.setTimeout(120_000);
  // 本物の中継ページを読み、その先の YouTube だけを作り物にする
  await context.route('https://app.tsuioku-no-kirameki.com/app/youtube-player.*', (route) => route.fulfill(route.request().url().endsWith('.js')
    ? { contentType: 'text/javascript', body: readFileSync('app/youtube-player.js', 'utf8') }
    : html(readFileSync('app/youtube-player.html', 'utf8'))));
  await context.route('https://www.youtube.com/embed/**', (route) => route.fulfill(html('<body style="background:#234">映像')));
  let refuse = false;
  await context.route('https://www.youtube.com/iframe_api', (route) => route.fulfill({
    contentType: 'text/javascript',
    body: `window.YT = { Player: function (id, o) { setTimeout(() => ${refuse ? 'o.events.onError({ data: 150 })' : 'o.events.onReady({})'}, 300); } }; window.onYouTubeIframeAPIReady();`
  }));
  const venue = await openVenue(context, 'youtube', YOUTUBE_KEY);
  await venue.getByRole('button', { name: '映像を出す' }).click();
  const frame = venue.locator('iframe.nlsb-window-video');
  await expect(frame).toBeVisible();
  await expect(frame.contentFrame().locator('iframe').contentFrame().getByText('映像')).toBeVisible();
  for (const [width, height] of [[1080, 1800], [1280, 800], [560, 800]]) {
    await venue.setViewportSize({ width, height });
    await venue.waitForTimeout(500);
    const at = `${width}x${height}`;
    const player = await boxOf(venue, 'iframe.nlsb-window-video');
    expect(player.width, at).toBeGreaterThanOrEqual(200);
    expect(player.height, at).toBeGreaterThanOrEqual(200);
    expect(Math.abs(player.width / player.height - 16 / 9), at).toBeLessThan(0.02);
    expect((await boxOf(venue, '.nlsb-pickup')).bottom, at).toBeLessThanOrEqual(player.top);
    const seating = await boxOf(venue, '.nlsb-seating');
    expect(seating.top, at).toBeGreaterThanOrEqual(player.bottom);
    expect(height - seating.bottom, at).toBeLessThan(20);
    // 吹き出しと投げ物の層は、映像の所が切り抜いてある
    const hole = await venue.locator('.nlsb-bubble-layer').evaluate((el) => {
      const probe = document.createElement('div');
      el.append(probe);
      const cs = getComputedStyle(el);
      const px = (/** @type {string} */ v) => { probe.style.cssText = `position:absolute;left:${v};top:0`; return probe.getBoundingClientRect().left; };
      const out = ['--x1', '--x2', '--y1', '--y2'].map((n) => px(cs.getPropertyValue(n)));
      probe.remove();
      return out;
    });
    [player.left, player.right, player.top, player.bottom].forEach((v, i) => expect(Math.abs(hole[i] - v), `${at} 切り抜き ${i}`).toBeLessThan(2));
  }
  await venue.setViewportSize({ width: 1080, height: 1800 });
  await venue.reload({ waitUntil: 'domcontentloaded' });
  await expect(frame).toBeVisible({ timeout: 30_000 });

  await venue.getByRole('button', { name: '最大化' }).click();
  await expect(frame).toHaveCount(0);
  await venue.getByRole('button', { name: '元に戻す' }).click();

  refuse = true;
  await venue.getByRole('button', { name: '映像を出す' }).click();
  await expect(venue.getByRole('button', { name: '映像を出せません' })).toBeDisabled();
  await expect(frame).toHaveCount(0);
  expect((await boxOf(venue, '.nlsb-seating')).top).toBeLessThan(200);
});

for (const [platform, key, pageUrl] of /** @type {const} */ ([
  ['youtube', YOUTUBE_KEY, `https://www.youtube.com/watch?v=${YOUTUBE_KEY}`],
  ['twitch', 'tw.testch.9001', 'https://www.twitch.tv/testch'],
  ['niconico', 'lv888888888', 'https://live.nicovideo.jp/watch/lv888888888']
])) {
  test(`${platform}: 「元のタブへ」は開いているタブを前に出し、新しいタブを増やさない`, async ({ context }) => {
    test.setTimeout(90_000);
    await context.route(/^https:\/\/(www\.youtube\.com|www\.twitch\.tv|live\.nicovideo\.jp)\//, (route) => route.fulfill(html('<title>配信</title>')));
    const watch = await context.newPage();
    await watch.goto(pageUrl);
    const venue = await openVenue(context, platform, key);
    const count = context.pages().length;
    await venue.getByRole('button', { name: '元のタブへ' }).click();
    const sw = context.serviceWorkers()[0];
    await expect.poll(() => sw.evaluate(async () => (await chrome.tabs.query({ active: true }))[0]?.url)).toBe(pageUrl);
    expect(context.pages()).toHaveLength(count);
  });
}
