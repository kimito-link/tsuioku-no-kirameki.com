import { expect } from '@playwright/test';

/**
 * 人を押したときに開くはずのページの正解表(全サービス)。試験はここから入力と正解の両方を取る。
 * 人の行の形は各サービスの読み取り(ytChatParse.js・twIrcParse.js・kickChatParse.js・wwParse.js …)が出すものと同じ。
 * page が '' の人は、開くページが無い(匿名・人のページが無いサービス)=リンクを出してはいけない。
 *
 * @typedef {{ name: string, channelId: string, login?: string, page: string }} Person
 * @typedef {{ service: string, key: string, people: Person[] }} Service
 */

/** @type {Service[]} */
export const PERSON_PAGES = [
  { service: 'youtube', key: 'vAbCdEfGh12', people: [
    { name: '@hana', channelId: 'UCaaaaaaaaaaaaaaaaaaaaaa', page: 'https://www.youtube.com/channel/UCaaaaaaaaaaaaaaaaaaaaaa' },
    { name: '@ぶらっく', channelId: 'handle:@ぶらっく', page: 'https://www.youtube.com/@%E3%81%B6%E3%82%89%E3%81%A3%E3%81%8F' },
    { name: '@12345678', channelId: 'handle:@12345678', page: 'https://www.youtube.com/@12345678' },
  ] },
  { service: 'twitch', key: 'tw.testlogin.4242424242', people: [
    { name: 'はな', channelId: 'tw:5001', login: 'hana_tv', page: 'https://www.twitch.tv/hana_tv' },
    { name: 'たろう', channelId: 'tw:5002', login: 'taro', page: 'https://www.twitch.tv/taro' },
  ] },
  { service: 'kick', key: 'kk.testkick.9001', people: [
    { name: 'はな', channelId: 'kk:1001', login: 'hana-kick', page: 'https://kick.com/hana-kick' },
    { name: 'たろう', channelId: 'kk:1002', login: 'taro', page: 'https://kick.com/taro' },
  ] },
  { service: 'whowatch', key: 'ww.24680.13579', people: [
    { name: 'はな', channelId: 'ww:301', login: 'w:hana', page: 'https://whowatch.tv/profile/w:hana' },
    { name: 'ななし', channelId: 'ww:n:ななし', login: '', page: '' },
  ] },
  { service: 'showroom', key: 'sr.test_room.555666', people: [
    { name: 'はな', channelId: 'sr:701', login: '', page: '' },
    { name: 'たろう', channelId: 'sr:702', login: '', page: '' },
  ] },
  { service: 'mixch', key: 'mx.123456.7777', people: [
    { name: 'はな', channelId: 'mx:801', login: '', page: 'https://mixch.tv/u/801' },
    { name: '匿名', channelId: 'mx:n:匿名', login: '', page: '' },
  ] },
  { service: 'tiktok', key: 'tt.testtok.7300000001', people: [
    { name: 'はな', channelId: 'tt:901', login: 'hana.tt', page: 'https://www.tiktok.com/@hana.tt' },
    { name: 'たろう', channelId: 'tt:902', login: 'taro', page: 'https://www.tiktok.com/@taro' },
  ] },
  { service: 'twitcasting', key: 'tc.testcaster.8888', people: [
    { name: 'はな', channelId: 'tc:c:hana', login: 'c:hana', page: 'https://twitcasting.tv/c:hana' },
    { name: '匿名コメント#3', channelId: 'tc:n:匿名#3', login: '', page: '' },
  ] },
  { service: 'abema', key: 'ab.testabema.sess01', people: [
    { name: 'はな', channelId: 'ab:401', login: '', page: '' },
    { name: 'たろう', channelId: 'ab:402', login: '', page: '' },
  ] },
];

/** ニコ生の人。記録の形が違う(nls_comments_)ので別に持つ。 */
export const NICO_PEOPLE = [
  { name: 'はな', userId: '10000001', page: 'https://www.nicovideo.jp/user/10000001' },
  { name: 'たろう', userId: '10000002', page: 'https://www.nicovideo.jp/user/10000002' },
  { name: '', userId: 'a:AbCdEfGh12345678', page: '' },
];

/** サービスの行 → 記録の口(YT_CHAT_ITEMS)に入れる行。1人につき1件。 @param {Service} s */
export function chatItemsOf(s) {
  const now = Date.now();
  return s.people.map((p, i) => ({
    id: `${s.service}-${i}`, channelId: p.channelId, name: p.name, login: p.login || '', iconUrl: '', badges: [], ts: '',
    text: `こんにちは${i}`, kind: 'text', amount: 0, currency: '', postedAtMs: now - (s.people.length - i) * 1000
  }));
}

/** 外のページは開かず、開こうとした住所だけ見る(本物のサイトには繋がない)。 @param {import('@playwright/test').BrowserContext} context */
export async function blankOutsidePages(context) {
  await context.route(/^https:\/\//, (route) => (
    route.request().resourceType() === 'document' ? route.fulfill({ status: 200, contentType: 'text/html', body: '<title>x</title>' }) : route.abort()
  ));
}

/**
 * 押して開いたタブの住所。Chrome が覚えている「開こうとした住所」を読むので、ページが開けなくても分かる
 *   (Playwright の tab.url() は開けないと chrome-error:// になる)。読んだらタブを閉じる。
 * @param {import('@playwright/test').Page} page 押すボタンがあるページ
 * @param {() => Promise<unknown>} press
 */
export async function pressAndReadOpenedUrl(page, press) {
  const context = page.context();
  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) throw new Error('extension service worker not found');
  const before = await sw.evaluate(async () => (await chrome.tabs.query({})).map((t) => t.id));
  await press();
  /** @type {{ id?: number, url: string } | null} */
  let opened = null;
  await expect.poll(async () => {
    opened = await sw.evaluate(async (ids) => {
      const tab = (await chrome.tabs.query({})).find((t) => !ids.includes(t.id));
      const url = tab ? tab.pendingUrl || tab.url || '' : '';
      return tab && url && url !== 'about:blank' ? { id: tab.id, url } : null;
    }, before);
    return !!opened;
  }, { timeout: 15_000, message: '押すと新しいタブが開く' }).toBe(true);
  const { id, url } = /** @type {{ id: number, url: string }} */ (/** @type {unknown} */ (opened));
  await sw.evaluate((tabId) => chrome.tabs.remove(tabId), id);
  await page.bringToFront();
  return url;
}

/** YouTube の動画のコメント欄にいる人。 */
export const YT_VIDEO_PEOPLE = [
  { name: 'aozora', page: 'https://www.youtube.com/@aozora' },
  { name: '12345678', page: 'https://www.youtube.com/@12345678' },
  { name: 'ぶらっく', page: 'https://www.youtube.com/@%E3%81%B6%E3%82%89%E3%81%A3%E3%81%8F' },
];
