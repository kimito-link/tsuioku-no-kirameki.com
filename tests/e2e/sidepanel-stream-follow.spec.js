// sidepanel-stream-follow.spec.js — 0.1.1949: 横の欄の外枠が、YouTube 系どうしでタブを移っても「別の配信」なら中身を読み込み直すか
//   (council/panel-stream-selection-SPEC.md §4-A2)。判断の証拠は外枠の iframe の src(&stream=)。
//   以前は YouTube→Kick→SHOWROOM と移っても src が同じで読み込み直さず、前のサービスの言葉が残っていた(PC 計測 0.1.1946)。
import { test, expect } from './fixtures.js';

const FAKE = '<!doctype html><html><head><title>fake</title></head><body>fake stream page</body></html>';

test('YouTube 系どうしで配信が変わったら外枠が中身を読み込み直し、配信でないページでは保つ', async ({ context }) => {
  // 本物のサービスには繋がない(ページは中身の無い偽物。外枠はタブの URL だけを見る)
  for (const host of ['https://kick.com/**', 'https://www.showroom-live.com/**', 'https://www.youtube.com/**', 'https://example.com/**']) {
    await context.route(host, (r) =>
      r.request().resourceType() === 'document' ? r.fulfill({ status: 200, contentType: 'text/html', body: FAKE }) : r.abort(),
    );
  }
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) sw = await context.waitForEvent('serviceworker');
  const extId = new URL(sw.url()).host;

  const kick = await context.newPage();
  await kick.goto('https://kick.com/alpha');
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extId}/sidepanel.html`);
  const src = () => panel.evaluate(() => String(document.querySelector('iframe[data-nl-src]')?.getAttribute('src') || ''));

  const show = async (/** @type {import('@playwright/test').Page} */ p) => {
    await p.bringToFront();
  };

  await show(kick);
  await expect.poll(src, { timeout: 15_000 }).toContain(`stream=${encodeURIComponent('kick:alpha')}`);

  const sr = await context.newPage();
  await sr.goto('https://www.showroom-live.com/r/beta_room');
  await show(sr);
  await expect.poll(src, { timeout: 15_000 }).toMatch(/yt-sidepanel\.html\?.*stream=showroom%3A/);

  const yt = await context.newPage();
  await yt.goto('https://www.youtube.com/watch?v=abcdefghijk');
  await show(yt);
  await expect.poll(src, { timeout: 15_000 }).toContain(`stream=${encodeURIComponent('yt:abcdefghijk')}`);

  // 配信でないページ(対応外のサイト・YouTube のトップ)では今の配信を保つ(ニコ生版と同じ)
  const other = await context.newPage();
  await other.goto('https://example.com/');
  await show(other);
  await yt.goto('https://www.youtube.com/');
  await show(yt);
  await panel.waitForTimeout(1500);
  expect(await src()).toContain(`stream=${encodeURIComponent('yt:abcdefghijk')}`);

  await show(kick);
  await expect.poll(src, { timeout: 15_000 }).toContain(`stream=${encodeURIComponent('kick:alpha')}`);
});

test('YouTube を見たあとにほかのサービスの配信でないページを開くと、横の欄に YouTube の記録を残さない', async ({ context }) => {
  test.setTimeout(180_000);
  await context.route(/^https:\/\/(?!127)/, (r) =>
    r.request().resourceType() === 'document' ? r.fulfill({ status: 200, contentType: 'text/html', body: FAKE }) : r.abort(),
  );
  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || (await context.waitForEvent('serviceworker'));
  const base = sw.url().replace(/\/[^/]*$/, '');
  const VIDEO = 'abcdefghijk';
  const seed = await context.newPage();
  await seed.goto(`${base}/yt-comeview.html`);
  await seed.evaluate(async (id) => {
    await chrome.storage.local.set({ yt_last_stream_url: { url: `https://www.youtube.com/watch?v=${id}`, key: id, at: Date.now() } });
    await chrome.runtime.sendMessage({ type: 'YT_STREAM_META', payload: { videoId: id, title: '前に見た配信', broadcasterName: '前の配信者', isLive: true } });
    await chrome.runtime.sendMessage({
      type: 'YT_CHAT_ITEMS',
      payload: { videoId: id, items: [{ id: 'y1', channelId: 'UCaaaaaaaaaaaaaaaaaaaaaa', name: '前の応援者', text: 'まえのコメント', kind: 'text', amount: 0, currency: '', postedAtMs: Date.now(), iconUrl: '' }] },
    });
  }, VIDEO);
  await seed.close();

  const tab = await context.newPage();
  await tab.goto(`https://www.youtube.com/watch?v=${VIDEO}`);
  const panel = await context.newPage();
  await panel.goto(`${base}/sidepanel.html`);
  await tab.bringToFront();
  const inner = panel.frameLocator('iframe[data-nl-src]');
  const innerText = () => inner.locator('body').innerText();
  await expect.poll(innerText, { timeout: 40_000 }).toContain('前の配信者');

  // 同じタブで移る・開き直す、のどちらでも
  for (const [site, url] of [['tiktok', 'https://www.tiktok.com/foryou'], ['twitch', 'https://www.twitch.tv/'], ['abema', 'https://abema.tv/']]) {
    for (const reopen of [false, true]) {
      await tab.goto(url);
      if (reopen) await panel.reload();
      await tab.bringToFront();
      const src = () => panel.evaluate(() => String(document.querySelector('iframe[data-nl-src]')?.getAttribute('src') || ''));
      await expect.poll(src, { timeout: 15_000 }).toMatch(new RegExp(`yt-sidepanel[.]html[?].*site=${site}$`));
      await panel.waitForTimeout(5000);
      expect(await innerText(), `${site} ${reopen ? '開き直し' : '移動'}`).not.toMatch(/前の応援者|前に見た配信|前の配信者/);
    }
  }
});

test('トップから配信へページの中で移っても、会場の入口がすぐ出る', async ({ context }) => {
  await context.route(/^https:\/\/(?!127)/, (r) =>
    r.request().resourceType() === 'document' ? r.fulfill({ status: 200, contentType: 'text/html', body: FAKE }) : r.abort(),
  );
  for (const [top, live] of [
    ['https://www.tiktok.com/explore', '/@some.user/live'],
    ['https://www.twitch.tv/', '/some_user'],
    ['https://kick.com/', '/some-user'],
    ['https://www.showroom-live.com/', '/r/some_room'],
    ['https://whowatch.tv/', '/viewer/12345678'],
    ['https://mixch.tv/', '/u/12345678/live'],
    ['https://abema.tv/', '/now-on-air/abema-news'],
    ['https://www.youtube.com/', '/watch?v=abcdefghijk'],
  ]) {
    const page = await context.newPage();
    await page.goto(top);
    await page.waitForTimeout(1500);
    await expect(page.locator('#nlsb-venue-root .nlsb-toggle')).toHaveCount(0);
    await page.evaluate((to) => { history.pushState(null, '', to); }, live);
    await expect(page.locator('#nlsb-venue-root .nlsb-toggle'), `${top} → ${live}`).toBeVisible({ timeout: 8000 });
    await page.close();
  }
});

test('一覧から録画へページの中で移っても、録画の情報が横の欄に届く', async ({ context }) => {
  test.setTimeout(120_000);
  await context.route(/^https:\/\/(?!127)/, (r) =>
    r.request().resourceType() === 'document' ? r.fulfill({ status: 200, contentType: 'text/html', body: FAKE }) : r.abort(),
  );
  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || (await context.waitForEvent('serviceworker'));
  for (const [top, path, key] of [
    ['https://www.twitch.tv/', '/videos/2942148710', 'twvod:2942148710'],
    ['https://kick.com/', '/someone/videos/01a20f53-1234-4abc-8def-0123456789ab', 'kkvod:someone/01a20f53-1234-4abc-8def-0123456789ab'],
    ['https://twitcasting.tv/', '/someone/movie/843584323', 'tcmov:someone/843584323'],
    ['https://abema.tv/', '/video/episode/90-979_s1_p1', 'abep:90-979_s1_p1'],
    ['https://www.tiktok.com/explore', '/@someone/video/7282612548646554922', 'ttvid:someone/7282612548646554922'],
    ['https://whowatch.tv/', '/archives/77835643', 'wwarc:77835643'],
    ['https://mixch.tv/', '/u/17526391/live_archives/987654321', 'mxarc:17526391/987654321'],
    ['https://mixch.tv/', '/official/archive/1234', 'mxoff:1234'],
  ]) {
    const page = await context.newPage();
    await page.goto(top);
    await page.waitForTimeout(1500);
    // Twitch は、移っても og が前のページのまま残る。ABEMA は頭が消え、h1 は話の題と番組名がつながっている。ツイキャスは録画へ移るとページごと読み込み直す(2026-12-24 本物で確認)
    await page.evaluate((p) => {
      if (location.host === 'abema.tv') document.body.insertAdjacentHTML('beforeend', '<h1><span>録画の</span><span>番組名</span></h1>');
      else if (location.host !== 'twitcasting.tv') document.head.insertAdjacentHTML('beforeend', `<meta property="og:url" content="${location.href}"><meta property="og:title" content="前のページの題">`);
      document.title = '録画の題';
      history.pushState({}, '', p);
    }, path);
    await expect.poll(() => sw.evaluate(async () => {
      const wrap = (await chrome.storage.local.get('nls_vod_video_watch_card_v1')).nls_vod_video_watch_card_v1;
      return [wrap?.videoId, wrap?.card?.title];
    }), { timeout: 15_000 }).toEqual([key, '録画の題']);
    await page.close();
  }
});
