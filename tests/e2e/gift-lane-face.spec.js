/**
 * 応援レーンの上の段とギフト列、コメント一覧のギフトのカードに、贈った人の本人の顔が出るか(ニコ生以外の全サービス)。
 * 2026-12-23 りんくの画面(TikTok): 同じ人が、りんく段では本人の顔・ギフト列ではゆっくりの顔になっていた。
 * 原因は、ギフトの記録を画面へ渡すときに顔の画像を落としていたこと。ニコ生は数字IDから顔を引けるので気づけなかった。
 * SHOWROOM とふわっちは逆に、上の段だけ仮の顔だった。画像名の数字(絵の番号)をニコ生の人の番号と読み、
 * 他人の顔として捨てていたため。画像の URL は本物と同じく数字だけの名前にしてある。
 */
import { test, expect } from './fixtures.js';
import { computePseudoLvForVideoId } from '../../src/lib/youtube/ytPseudoLv.js';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');

/** [サービス, 配信キー, 配信ページ, 贈った人のキー, 通貨, 顔の画像] */
const SERVICES = [
  ['youtube', 'abcdEFGH123', 'https://www.youtube.com/watch?v=abcdEFGH123', 'UCtestpersonaaaaaaaaaa7', 'JPY', 'https://yt4.ggpht.com/gifter=s64'],
  ['twitch', 'tw.testchan.41234567890', 'https://www.twitch.tv/testchan', 'tw:7007', 'BITS', 'https://static-cdn.jtvnw.net/jtv_user_pictures/gifter-70x70.png'],
  ['kick', 'kk.testkick.9001', 'https://kick.com/testkick', 'kk:7007', 'KICKS', 'https://files.kick.com/images/user/7007/profile_image/a.webp'],
  ['tiktok', 'tt.some.user.7571234567890123456', 'https://www.tiktok.com/@some.user/live', 'tt:7007', 'TTCOIN', 'https://p16-sign-sg.tiktokcdn.com/gifter.webp'],
  ['whowatch', 'ww.24680.42', 'https://whowatch.tv/viewer/24680', 'ww:7007', 'WWPT', 'https://img.whowatch.tv/user_files/7007/profile_icon/1700000000000.jpg'],
  ['showroom', 'sr.test_room.98765', 'https://www.showroom-live.com/r/test_room', 'sr:7007', 'SRPT', 'https://static.showroom-live.com/image/avatar/1112956.png'],
  ['mixch', 'mx.1234567.888001', 'https://mixch.tv/u/1234567/live', 'mx:7007', 'MXCOIN', 'https://d2jtsb989t238a.cloudfront.net/u/1234567.jpg'],
  ['twitcasting', 'tc.testcaster.842841215', 'https://twitcasting.tv/testcaster', 'tc:gifter', 'TCSCORE', 'https://imagegw02.twitcasting.tv/image3s/a.jpg'],
];

for (const [service, key, url, channelId, currency, iconUrl] of SERVICES) {
  test(`${service}: 上の段とギフト列に、贈った人の本人の顔が出る`, async ({ context }) => {
    test.setTimeout(120_000);
    const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || (await context.waitForEvent('serviceworker', { timeout: 60_000 }));
    const base = sw.url().replace(/\/[^/]*$/, '');
    await context.route(iconUrl, (route) => route.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: PNG }));
    const helper = await context.newPage();
    await helper.goto(`${base}/status.html`, { waitUntil: 'domcontentloaded' });
    const now = Date.now();
    const row = { channelId, name: 'おくりぬし', login: 'gifter', iconUrl };
    const res = await helper.evaluate(([k, u, items]) => chrome.storage.local.set({ yt_last_stream_url: { url: u, key: k, at: Date.now() } }).then(() => chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId: k, items, claimActive: true } })), /** @type {any} */ ([key, url, [
      { ...row, id: `${service}-c`, text: 'こんばんは', kind: 'text', amount: 0, currency: '', postedAtMs: now - 5000 },
      { ...row, id: `${service}-g`, text: 'ギフト', kind: 'superchat', amount: 500, currency, amountText: '500', postedAtMs: now - 4000 },
    ]]));
    expect(res).toMatchObject({ ok: true });

    const faceIn = (/** @type {import('@playwright/test').Page} */ page, /** @type {string} */ lane) => () =>
      page.evaluate((sel) => [...document.querySelectorAll(`${sel} .nl-story-userlane-cell`)].filter((c) => /おくりぬし/.test(c.textContent || '')).map((c) => {
        const img = c.querySelector('img');
        return String(img?.dataset.ytSrc || img?.currentSrc || img?.src || '').slice(0, 90);
      }), lane);

    // 同じ人は上の段とギフト列の2か所に出る。どちらも同じ本人の顔
    const venue = await context.newPage();
    await venue.goto(`${base}/yt-venue.html?lv=${computePseudoLvForVideoId(key)}`);
    await expect.poll(faceIn(venue, '[data-lane-name="gift"]'), { timeout: 40_000, message: `${service}: 会場のギフト列の顔` }).toEqual([iconUrl]);
    await expect.poll(faceIn(venue, '[data-lane-name]:not([data-lane-name="gift"])'), { timeout: 20_000, message: `${service}: 会場の上の段の顔` }).toEqual([iconUrl]);

    const panel = await context.newPage();
    await panel.goto(`${base}/yt-sidepanel.html`);
    await expect.poll(faceIn(panel, '#sceneStoryUserLaneGift'), { timeout: 40_000, message: `${service}: 横の欄のギフト列の顔` }).toEqual([iconUrl]);
    await expect.poll(faceIn(panel, ':is(#sceneStoryUserLaneLink, #sceneStoryUserLaneKonta, #sceneStoryUserLaneTanu)'), { timeout: 20_000, message: `${service}: 横の欄の上の段の顔` }).toEqual([iconUrl]);

    const comeview = await context.newPage();
    await comeview.goto(`${base}/yt-comeview.html?lv=${computePseudoLvForVideoId(key)}`);
    await expect(comeview.locator('img.nl-tl-gift__avatar'), `${service}: コメント一覧のギフトのカードの顔`).toHaveAttribute('src', iconUrl, { timeout: 40_000 });
  });
}
