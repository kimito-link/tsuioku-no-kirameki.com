// share-card.spec.js — 「シェア」のカード(2026-12-26 りんく「みんなにシェアする機能欲しいです」)。
//   全サービスのライブと動画・録画で、横の欄の「シェア」を押し、題・配信者・数字・応援者がカードに載り、
//   画像として保存でき、X の投稿画面へ渡す文とリンクが合っているかを見る。本物のサイトにはつながない。
import fs from 'node:fs/promises';
import { test, testOffline, expect } from './fixtures.js';
import { expectOwnUiKeptFromTranslate } from './pageTranslateGuard.js';
import { pressAndReadOpenedUrl } from './personPages.js';
import { buildNicoVideoWatchCardModel } from '../../src/lib/niconico/nicoVideoWatchCard.js';
import { buildVodVideoWatchCardModel } from '../../src/lib/videoWatch/videoWatchCard.js';
import { buildYtVideoWatchCardModel } from '../../src/lib/youtube/ytVideoWatchCard.js';
import { KEY_NICO_VIDEO_WATCH_CARD, KEY_VOD_VIDEO_WATCH_CARD, KEY_YT_VIDEO_WATCH_CARD } from '../../src/lib/storageKeys.js';

/** 絵が動いている <video> のある、中身の無い配信ページ */
const PAGE = `<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>冬の夜の見本配信</title></head><body style="margin:0">
<video muted autoplay style="width:960px;height:540px"></video><script>
const c = document.createElement('canvas'); c.width = 960; c.height = 540; const g = c.getContext('2d');
setInterval(() => { g.fillStyle = '#207050'; g.fillRect(0, 0, 960, 540); g.fillStyle = '#ffd040'; g.fillRect(400 + (Date.now() / 20) % 100, 200, 160, 160); }, 50);
document.querySelector('video').srcObject = c.captureStream(20);
var ytInitialPlayerResponse = location.search.includes('abcdEFGH123') ? { videoDetails: { videoId: 'abcdEFGH123', isLive: true, isLiveContent: true, title: '冬の夜の見本配信', author: '見本の配信者' } } : undefined;
</script></body></html>`;

/** [札, 配信キー, ページ, 人のキー] */
const LIVES = [
  ['YouTube ライブ', 'abcdEFGH123', 'https://www.youtube.com/watch?v=abcdEFGH123', (n) => `UCtestperson00000000000${n}`],
  ['Twitch ライブ', 'tw.testchan.41234567890', 'https://www.twitch.tv/testchan', (n) => `tw:100${n}`],
  ['Kick ライブ', 'kk.testkick.9001', 'https://kick.com/testkick', (n) => `kk:200${n}`],
  ['TikTok ライブ', 'tt.some.user.7571234567890123456', 'https://www.tiktok.com/@some.user/live', (n) => `tt:300${n}`],
  ['ふわっち ライブ', 'ww.24680.42', 'https://whowatch.tv/viewer/24680', (n) => `ww:400${n}`],
  ['SHOWROOM ライブ', 'sr.test_room.98765', 'https://www.showroom-live.com/r/test_room', (n) => `sr:500${n}`],
  ['ミクチャ ライブ', 'mx.1234567.888001', 'https://mixch.tv/u/1234567/live', (n) => `mx:600${n}`],
  ['ツイキャス ライブ', 'tc.c:hostuser.842841215', 'https://twitcasting.tv/c:hostuser', (n) => `tc:c:fan${n}`],
  ['ABEMA ライブ', 'ab.n-abema-news.slot1', 'https://abema.tv/now-on-air/abema-news', (n) => `ab:700${n}`]
];

/** [札, サービス, 動画の鍵, ページ, カードを置く所, カードを作る関数] */
const VIDEOS = [
  ['ニコニコ動画', 'niconico', 'sm12345678', 'https://www.nicovideo.jp/watch/sm12345678', KEY_NICO_VIDEO_WATCH_CARD, buildNicoVideoWatchCardModel],
  ['YouTube 動画', 'youtube', 'vidEFGH1234', 'https://www.youtube.com/watch?v=vidEFGH1234', KEY_YT_VIDEO_WATCH_CARD, buildYtVideoWatchCardModel],
  ['Twitch 動画', 'twitch', 'twvod:2942148710', 'https://www.twitch.tv/videos/2942148710', KEY_VOD_VIDEO_WATCH_CARD, buildVodVideoWatchCardModel],
  ['Kick 動画', 'kick', 'kkvod:someone/01a20f53-1234-4abc-8def-0123456789ab', 'https://kick.com/someone/videos/01a20f53-1234-4abc-8def-0123456789ab', KEY_VOD_VIDEO_WATCH_CARD, buildVodVideoWatchCardModel],
  ['ツイキャス 動画', 'twitcasting', 'tcmov:someone/843584323', 'https://twitcasting.tv/someone/movie/843584323', KEY_VOD_VIDEO_WATCH_CARD, buildVodVideoWatchCardModel],
  ['ABEMA 動画', 'abema', 'abep:90-979_s1_p1', 'https://abema.tv/video/episode/90-979_s1_p1', KEY_VOD_VIDEO_WATCH_CARD, buildVodVideoWatchCardModel],
  ['TikTok 動画', 'tiktok', 'ttvid:someone/7282612548646554922', 'https://www.tiktok.com/@someone/video/7282612548646554922', KEY_VOD_VIDEO_WATCH_CARD, buildVodVideoWatchCardModel],
  ['ふわっち 動画', 'whowatch', 'wwarc:77835643', 'https://whowatch.tv/archives/77835643', KEY_VOD_VIDEO_WATCH_CARD, buildVodVideoWatchCardModel],
  ['ミクチャ 動画', 'mixch', 'mxoff:1234', 'https://mixch.tv/official/archive/1234', KEY_VOD_VIDEO_WATCH_CARD, buildVodVideoWatchCardModel]
];

/** @param {import('@playwright/test').BrowserContext} context */
async function start(context) {
  await context.route(/^https:\/\//, (r) =>
    r.request().resourceType() === 'document' ? r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: PAGE }) : r.abort());
  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'));
  await sw.evaluate(() => chrome.storage.local.set({ nls_recording_consent_v1: 'accepted', nls_recording_enabled: true, nls_extension_usage_terms_ack: true, 'ytm:nls_extension_usage_terms_ack': true, 'ytm:nls_recording_enabled': true }));
  return { sw, base: sw.url().replace(/\/[^/]*$/, '') };
}

/**
 * コメントを記録し、同じ配信のページを開く。
 * @param {import('@playwright/test').Page} seed
 * @param {string} url
 * @param {{ videoId: string, title: string, broadcasterName: string, broadcasterIconUrl?: string, isLive: boolean }} meta
 * @param {object[]} items
 */
async function openLive(seed, url, meta, items) {
  await seed.evaluate(async ({ url, meta, items }) => {
    await chrome.storage.local.set({ yt_last_stream_url: { url, key: meta.videoId, at: Date.now() } });
    await chrome.runtime.sendMessage({ type: 'YT_STREAM_META', payload: meta });
    await chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId: meta.videoId, items } });
  }, { url, meta, items });

  const tab = await seed.context().newPage();
  const twitch = meta.videoId.startsWith('tw.');
  if (twitch) {
    // 配信情報の取得を遮断すると、Twitch の読み取り側は日付から別の配信キーを作り、記録が切り替わる。
    const [, login, id] = meta.videoId.split('.');
    const user = {
      login, stream: { id }, displayName: meta.broadcasterName,
      broadcastSettings: { title: meta.title }, profileImageURL: meta.broadcasterIconUrl || ''
    };
    await tab.route('https://gql.twitch.tv/gql', (route) =>
      /\bstream\s*\{/.test(route.request().postData() || '')
        ? route.fulfill({ json: { data: { user } }, headers: { 'access-control-allow-origin': '*' } })
        : route.abort());
  }
  await tab.goto(url);
  if (twitch) {
    await expect.poll(() => seed.evaluate(async () =>
      (await chrome.storage.local.get('yt_diag_tw_chat')).yt_diag_tw_chat?.streamKey
    )).toBe(meta.videoId);
  }
  return tab;
}

/**
 * 「シェア」を押して、できたカードの中身・投稿の文・保存した画像を返す。
 * @param {import('@playwright/test').Page} panel 横の欄
 * @param {string} name 撮った画面の名前
 * @param {(spoken: string) => boolean} ready カードに載せる物が横の欄にそろったか
 */
async function share(panel, name, ready) {
  const card = panel.locator('#shareCardCanvas');
  await expect(async () => {
    if (await panel.locator('#shareCardDialog').evaluate((d) => /** @type {HTMLDialogElement} */ (d).open)) await panel.locator('#shareCardCloseBtn').click();
    await panel.locator('#shareCardBtn').click({ timeout: 3000 });
    await expect(card).toBeVisible({ timeout: 8000 });
    expect(ready((await card.getAttribute('aria-label')) || '')).toBe(true);
  }).toPass({ timeout: 45_000 });
  const spoken = (await card.getAttribute('aria-label')) || '';
  const text = await panel.locator('#shareCardText').inputValue();
  const [saved] = await Promise.all([panel.waitForEvent('download'), panel.locator('#shareCardSaveBtn').click()]);
  const file = await saved.path();
  await expect(panel.locator('#shareCardStatus')).toHaveText('画像をダウンロードに保存しました。');
  const png = await fs.readFile(file);
  expect([png.readUInt32BE(16), png.readUInt32BE(20)], '画像の大きさ').toEqual([1600, 900]);
  if (process.env.SHARE_SHOTS) {
    await fs.writeFile(`${process.env.SHARE_SHOTS}/${name}.png`, png);
    await panel.screenshot({ path: `${process.env.SHARE_SHOTS}/${name}-panel.png` });
  }
  return { spoken, text, link: await panel.locator('#shareCardLink').textContent() };
}

for (const [tag, key, url, person] of LIVES) {
  test(`${tag}: 題・配信者・応援者・配信の画面が載る`, async ({ context }) => {
    const { base } = await start(context);
    const seed = await context.newPage();
    await seed.goto(`${base}/yt-comeview.html`);
    const now = Date.now();
    const meta = { videoId: key, title: '冬の夜の見本配信', broadcasterName: '見本の配信者', isLive: true };
    const tab = await openLive(seed, url, meta, [1, 1, 1, 2, 2, 3].map((n, i) => ({
      id: `c${i}`, channelId: person(n), name: `見本さん${n}`, text: `こんばんは${i}`, kind: 'text',
      amount: 0, currency: '', postedAtMs: now - 9000 + i * 1000, iconUrl: ''
    })));
    await seed.close();
    const panel = await context.newPage();
    await panel.setViewportSize({ width: 420, height: 900 });
    await panel.goto(`${base}/yt-sidepanel.html`);
    await tab.bringToFront();
    const { spoken, text, link } = await share(panel, key.replace(/\W/g, '_'), (s) => s.includes('1位 見本さん1 3件'));
    expect(link).toBe(`${url} #追憶のきらめき`);
    expect(spoken).toContain(tag);
    expect(spoken).toContain('見本の配信者');
    expect(spoken).toContain('冬の夜の見本配信');
    expect(spoken).toContain('2位 見本さん2 2件');
    expect(spoken).not.toMatch(/undefined|NaN|lv9\d{11}/);
    expect(text).toBe('冬の夜の見本配信\n見本の配信者 の配信');
    await expect(panel.locator('#shareCardUseFrame'), '配信の画面が撮れている').toBeVisible();
  });
}

for (const early of [true, false]) test(`YouTube のチャンネルの /live: 横の欄を${early ? '記録の前' : '記録の後'}に開いても、記録とシェアが出る`, async ({ context }) => {
  const { sw, base } = await start(context);
  const key = 'chanLIVE123';
  const url = 'https://www.youtube.com/@testchan/live';
  const tab = await context.newPage();
  await tab.goto(url);
  const seed = await context.newPage();
  await seed.goto(`${base}/yt-comeview.html`);
  const record = () => seed.evaluate(async ([k, u, items]) => {
    await chrome.runtime.sendMessage({ type: 'YT_STREAM_META', payload: { videoId: k, title: '冬の夜の見本配信', broadcasterName: '見本の配信者', isLive: true, sourceUrl: u } });
    await chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId: k, items } });
  }, /** @type {const} */ ([key, url, [1, 1, 1, 2].map((n, i) => ({ id: `c${i}`, channelId: `UCtestperson00000000000${n}`, name: `見本さん${n}`, text: `こんばんは${i}`, kind: 'text', amount: 0, currency: '', postedAtMs: Date.now() - 9000 + i * 1000, iconUrl: '' }))]));
  if (!early) await record();
  await sw.evaluate((u) => chrome.storage.local.set({ yt_last_stream_url: { url: u, key: 'ytlive:@testchan', at: Date.now() } }), url);
  const panel = await context.newPage();
  await panel.setViewportSize({ width: 420, height: 900 });
  await panel.goto(`${base}/yt-sidepanel.html?inline=1&dock=sidepanel&stream=${encodeURIComponent('yt:ytlive:@testchan')}&site=youtube`);
  await tab.bringToFront();
  if (early) {
    await panel.waitForTimeout(3000);
    await record();
  }
  const { spoken, link } = await share(panel, `yt-channel-live-${early}`, (s) => s.includes('1位 見本さん1 3件'));
  expect(spoken).toContain('冬の夜の見本配信');
  expect(link).toBe(`${url} #追憶のきらめき`);
});

for (const [tag, platform, key, url, storageKey, build] of VIDEOS) {
  test(`${tag}: 題・数字・コメントした人が載る`, async ({ context }) => {
    const { sw, base } = await start(context);
    const people = [3, 2, 1].map((n, i) => ({ id: `p${i}`, channelId: `p${i}`, userId: `p${i}`, name: `見本さん${i + 1}`, avatarUrl: '', commentCount: n }));
    const card = /** @type {any} */ (build)({ platform, videoId: key, pageKey: key, title: '見本の動画の題', ownerName: '見本の投稿者', ownerId: 'someone', viewCount: 12345, videoAuthors: people, head: { pageTitle: '見本の動画の題', name: '見本の投稿者' } });
    const tab = await context.newPage();
    await tab.goto(url);
    const panel = await context.newPage();
    await panel.setViewportSize({ width: 420, height: 900 });
    await panel.goto(`${base}/yt-sidepanel.html`);
    await tab.bringToFront();
    const put = () => sw.evaluate(([k, w]) => chrome.storage.local.set({ [k]: { ...w, updatedAt: Date.now(), at: Date.now() } }), /** @type {const} */ ([storageKey, { videoId: key, card }]));
    const timer = setInterval(() => void put().catch(() => {}), 1000);
    try {
      const { spoken, text, link } = await share(panel, key.replace(/\W/g, '_'), (s) => s.includes('1位 見本さん1'));
      expect(link).toBe(`${url} #追憶のきらめき`);
      expect(spoken).toContain(tag);
      expect(spoken).toContain('見本の動画の題');
      expect(spoken).toContain('再生数 12,345回');
      expect(text).toContain('見本の動画の題');
    } finally {
      clearInterval(timer);
    }
  });
}

for (const width of [390, 1280]) testOffline(`ニコニコ生放送(幅${width}): X へは画像をコピーして渡し、名前は外せて、その選び方を覚える`, async ({ context }) => {
  const { sw, base } = await start(context);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await sw.evaluate((rows) => chrome.storage.local.set({ nls_comments_lv888888888: rows, nls_last_watch_url: 'https://live.nicovideo.jp/watch/lv888888888' }),
    [1, 1, 1, 2, 2, 3].map((n, i) => ({ id: `c${i}`, no: i + 1, commentNo: i + 1, liveId: 'lv888888888', userId: String(20000000 + n), nickname: `見本さん${n}`, text: `こんばんは${i}`, capturedAt: Date.now() - 9000 + i * 1000 })));
  const tab = await context.newPage();
  await tab.goto('https://live.nicovideo.jp/watch/lv888888888?ref=top');
  const panel = await context.newPage();
  await panel.setViewportSize({ width, height: 900 });
  await panel.goto(`${base}/popup.html`);
  await tab.bringToFront();
  const { spoken, link } = await share(panel, `nico-${width}`, (s) => s.includes('1位 見本さん1 3件'));
  expect(link).toBe('https://live.nicovideo.jp/watch/lv888888888 #追憶のきらめき');
  expect(spoken).toContain('記録したコメント 6件');
  await expect(panel.locator('#shareCardTitle')).toBeVisible();

  await panel.locator('#shareCardUseNames').uncheck();
  await expect(panel.locator('#shareCardCanvas')).not.toHaveAttribute('aria-label', /見本さん/);
  await panel.locator('#shareCardCloseBtn').click();
  // 作っている間に別の配信へ替わったら(1回目の撮影の間に題が変わる)、混ぜずに読み直して作る
  await panel.evaluate(() => {
    const send = chrome.tabs.sendMessage.bind(chrome.tabs);
    let shots = 0;
    chrome.tabs.sendMessage = async (id, msg, ...rest) => {
      const res = await send(id, msg, ...rest);
      if (msg?.type !== 'NLS_CAPTURE_SCREENSHOT') return res;
      shots += 1;
      document.body.dataset.shots = String(shots);
      const title = document.getElementById('watchTitle');
      if (shots === 1) {
        // 横の欄は2秒以内に題を描き直す。戻されると替わったことにならないので、2回目の撮影まで別の題のままにする
        const keep = () => { if (shots === 1 && title.textContent !== '別の配信') title.textContent = '別の配信'; };
        new MutationObserver(keep).observe(title, { childList: true, characterData: true, subtree: true });
        keep();
      }
      return res;
    };
  });
  await panel.locator('#shareCardBtn').click();
  await expect(panel.locator('#shareCardCanvas')).toBeVisible();
  await expect(panel.locator('#shareCardUseNames')).not.toBeChecked();
  expect(Number(await panel.evaluate(() => document.body.dataset.shots))).toBeGreaterThanOrEqual(2);

  await panel.bringToFront();
  // 新しいタブの最初の通信は route より先に出ることがある。外へはつながず、Chrome が開いたタブの行き先を読む。
  const intent = await pressAndReadOpenedUrl(panel, () => panel.locator('#shareCardXBtn').click());
  expect(intent).toMatch(/^https:\/\/x\.com\/intent\/post\?/);
  const params = new URL(intent).searchParams;
  expect(params.get('hashtags')).toBe('追憶のきらめき');
  expect(params.get('url')).toBe('https://live.nicovideo.jp/watch/lv888888888');
  expect(await panel.evaluate(async () => (await navigator.clipboard.read())[0].types)).toEqual(['image/png']);
  await expectOwnUiKeptFromTranslate(context);
});

test('本人のアイコンは、ボタンで許可したときだけ読みに行く', async ({ context }) => {
  const { base } = await start(context);
  let asked = 0;
  const face = await fs.readFile('extension/images/logo/konta-yukkuri-icon-128.png');
  await context.route('https://static-cdn.jtvnw.net/share/**', (r) => {
    if (r.request().resourceType() === 'fetch') asked += 1;
    return r.fulfill({ contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: face });
  });
  const panel = await context.newPage();
  await panel.setViewportSize({ width: 420, height: 900 });
  await panel.goto(`${base}/yt-comeview.html`);
  const key = 'tw.testchan.41234567890';
  const url = 'https://www.twitch.tv/testchan';
  const meta = { videoId: key, title: '見本', broadcasterName: '見本の配信者', broadcasterIconUrl: 'https://static-cdn.jtvnw.net/share/c.png', isLive: true };
  const tab = await openLive(panel, url, meta, [{
    id: 'c1', channelId: 'tw:1001', name: '見本さん1', text: 'こんばんは', kind: 'text',
    amount: 0, currency: '', postedAtMs: Date.now() - 5000, iconUrl: 'https://static-cdn.jtvnw.net/share/p.png'
  }]);
  await panel.goto(`${base}/yt-sidepanel.html`);
  await tab.bringToFront();
  await share(panel, 'faces-before', (s) => s.includes('1位 見本さん1'));
  await expect(panel.locator('#shareCardFacesBtn')).toBeVisible();
  expect(asked, '許可の前は読みに行かない').toBe(0);
  // Chrome の確認の窓は試験から押せないので、「許可した」返事だけを代わりに返す
  await panel.evaluate(() => {
    chrome.permissions.request = async ({ origins }) => {
      document.body.dataset.asked = origins.join(' ');
      return true;
    };
    chrome.permissions.contains = async () => true;
  });
  await panel.locator('#shareCardFacesBtn').click();
  await expect(panel.locator('#shareCardStatus')).toHaveText('本人のアイコンに変えました。');
  expect(await panel.evaluate(() => document.body.dataset.asked), '頼むのは Twitch の画像置き場だけ').toBe('https://static-cdn.jtvnw.net/*');
  await expect(panel.locator('#shareCardFacesBtn')).toBeHidden();
  expect(asked).toBeGreaterThanOrEqual(1);
  if (process.env.SHARE_SHOTS) await panel.screenshot({ path: `${process.env.SHARE_SHOTS}/faces-after-panel.png` });

  // 許可があっても画像が読めなかったら、変えたとは言わない
  await context.route('https://static-cdn.jtvnw.net/share/p.png', (r) => r.fulfill({ status: 404 }));
  await panel.evaluate(() => { chrome.permissions.contains = async () => false; });
  await panel.locator('#shareCardCloseBtn').click();
  await panel.locator('#shareCardBtn').click();
  await expect(panel.locator('#shareCardFacesBtn')).toBeVisible();
  await panel.evaluate(() => { chrome.permissions.contains = async () => true; });
  await panel.locator('#shareCardFacesBtn').click();
  await expect(panel.locator('#shareCardStatus')).toHaveText('1人分のアイコンは読めなかったため、名前の1文字目の丸のままです。');

  // 名前を外したら、画像の読み直しを待たずに絵から消える。読み直しが終わるまでは保存・投稿を押せない
  await panel.evaluate(() => {
    const real = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = async function slow() { await new Promise((done) => { setTimeout(done, 2500); }); return real.call(this); };
  });
  await panel.locator('#shareCardUseNames').uncheck();
  await expect(panel.locator('#shareCardCanvas')).not.toHaveAttribute('aria-label', /見本さん/, { timeout: 1000 });
  await expect(panel.locator('#shareCardSaveBtn')).toBeDisabled({ timeout: 1000 });
  await expect(panel.locator('#shareCardSaveBtn')).toBeEnabled({ timeout: 10_000 });
  // 名前を載せない設定なら、応援者の画像は読みに行かない(配信者の1枚だけ)
  await panel.locator('#shareCardCloseBtn').click();
  asked = 0;
  await panel.locator('#shareCardBtn').click();
  await expect(panel.locator('#shareCardCanvas')).toBeVisible();
  expect(asked).toBeLessThanOrEqual(1);
});

test('配信も動画も開いていないときは、使い方を言う', async ({ context }) => {
  const { base } = await start(context);
  const panel = await context.newPage();
  await panel.goto(`${base}/yt-sidepanel.html`);
  await panel.locator('#shareCardBtn').click();
  await expect(panel.locator('#shareCardStatus')).toContainText('配信か動画のページを開いてから');
  await expect(panel.locator('#shareCardForm')).toBeHidden();
});
