/**
 * ニコ生の画面の裏側: 配信者のフォロワー数と、状態の画面に出る配信。通常の放送とチャンネル放送の両方で見る。
 */
import { testOffline as test, expect } from './fixtures.js';
import { drawComments, extWorker, openWatch, postIntercept, routeWatchOnly, shownRows } from './nicoWatchMock.js';

const POLL = { timeout: 40_000 };

for (const [name, url, lv] of [['通常の放送', 'lv131700001', 'lv131700001'], ['チャンネル放送', 'ch2646441', 'lv131700002']]) {
  test(`${name}だけを開いていても、状態の画面とコメビュにその配信が出て、終わると経過時間が止まる`, async ({ context }) => {
    test.setTimeout(180_000);
    await routeWatchOnly(context, Math.floor(Date.now() / 1000) - 600, () => lv);
    const sw = await extWorker(context);
    const base = `chrome-extension://${new URL(sw.url()).host}`;
    const page = await openWatch(context, url);
    await drawComments(page, [[1, 'わこつ'], [2, 'きたよ']]);
    await expect.poll(async () => (await shownRows(sw, lv)).length, POLL).toBe(2);

    const comeview = await context.newPage();
    await comeview.goto(`${base}/comeview.html`);
    await expect(comeview.locator('#cvList')).toContainText('きたよ', POLL);
    await drawComments(page, [[1, 'わこつ'], [2, 'きたよ'], [3, 'あとから']]);
    await expect(comeview.locator('#cvList')).toContainText('あとから', POLL);

    const status = await context.newPage();
    await status.goto(`${base}/status.html`);
    const card = status.locator('#livesBody');
    await expect(card).toContainText(`[${lv}]`, POLL);
    await expect(card).toContainText('記録 3 /', POLL);
    await expect(card, '開いている視聴タブへ切り替える').toContainText('この放送に切替', POLL);
    // 題名と経過時間は、横の欄を一度開くと残る
    await expect(card).toContainText('「テスト」', POLL);
    await expect(card).toContainText(/経過 1[0-9]:[0-9]{2}/, POLL);

    await page.evaluate(() => {
      const guide = document.createElement('div');
      guide.className = '___program-end-guide___abc12';
      guide.textContent = 'この番組は終了しました';
      document.body.append(guide);
    });
    await expect(card).toContainText('⚠ 終了', POLL);
    const elapsed = async () => (await card.innerText()).match(/経過 [\d:]+/)?.[0];
    const stopped = await elapsed();
    await status.waitForTimeout(65_000); // カードは1分ごとにも描き直す
    expect(await elapsed()).toBe(stopped);
    const keys = await sw.evaluate(async () => Object.keys(await chrome.storage.local.get(null)).filter((k) => /^nls_(csummary|panel_summary|live_ended|watch_snapshot)_/.test(k)).sort());
    expect(keys, '記録・件数・終了の印・題名は番組の番号で書かれる').toEqual(['csummary', 'live_ended', 'panel_summary', 'watch_snapshot'].map((k) => `nls_${k}_${lv}`));
  });
}

test('配信者のフォロワー数は5分ごとに記録され、コメントした人の名前も入る', async ({ context }) => {
  test.setTimeout(120_000);
  const live = 'lv110000001';
  await routeWatchOnly(context, Math.floor(Date.now() / 1000) - 600);
  await context.route('https://nvapi.nicovideo.jp/v1/users/**', (route) => {
    const uid = Number(new URL(route.request().url()).pathname.split('/').pop());
    return route.fulfill({ json: { meta: { status: 200 }, data: { user: { id: uid, nickname: uid === 91009 ? '配信者テスト' : `応援${uid}`, icons: { small: `https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/s/9/${uid}.jpg` }, followerCount: 45, followeeCount: 3 } } } });
  });
  const sw = await extWorker(context);
  const page = await openWatch(context, live);
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<a href="https://www.nicovideo.jp/user/91009/live_programs?ref=watch_user_information">配信者テスト</a>'));
  await drawComments(page, [[1, 'わこつ']]);
  await expect.poll(async () => (await shownRows(sw, live)).length, POLL).toBe(1);
  await postIntercept(page, { type: 'NLS_INTERCEPT_CHAT_ROWS', rows: [1, 2, 3].map((n) => ({ commentNo: String(n), text: 'わこつ', userId: String(51_000 + n), vpos: n * 100 })) });
  const samples = () => sw.evaluate(async (key) => ((await chrome.storage.local.get(key))[key] || []).map((x) => x.count), `nls_follower_samples_${live}`);
  await expect.poll(samples, POLL).toEqual([45]);
  // 視聴ページの時計だけを5分進める(裏方の10分の間引きはまだ続いている)
  await sw.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: 'https://live.nicovideo.jp/watch/*' });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => { const real = Date.now.bind(Date); Date.now = () => real() + 5 * 60_000 + 1000; } });
  });
  await expect.poll(samples, POLL).toEqual([45, 45]);

  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${new URL(sw.url()).host}/comeview.html?lv=${live}`);
  for (const n of [1, 2, 3]) await expect(panel.locator('#cvList')).toContainText(`応援${51_000 + n}`, POLL);
});
