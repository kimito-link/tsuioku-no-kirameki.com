/**
 * 発言欄のマイク(りんくの顔と「話して入力」): 会場と横の欄で、話した言葉が欄に入り、勝手に送られないこと。
 * 本物のマイクと Google の音声認識は使わない。拡張の世界の webkitSpeechRecognition を偽物に差し替える。
 * MIC_SHOTS=<フォルダ> を付けると見本の画像も撮る。
 */
import { test, expect } from './fixtures.js';
import { E2E_MOCK_WATCH_URL } from './constants.js';
import { openInlineVenue } from './venueProbe.js';

const VID = 'abcdefghijk';
const YT_URL = `https://www.youtube.com/watch?v=${VID}`;
const shots = process.env.MIC_SHOTS;

/** 拡張がページの中で動く世界で式を実行する */
async function extensionWorld(page, extensionId) {
  const cdp = await page.context().newCDPSession(page);
  /** @type {number[]} */
  const ids = [];
  cdp.on('Runtime.executionContextCreated', ({ context }) => {
    if (context.origin === `chrome-extension://${extensionId}` && context.auxData?.type === 'isolated') ids.push(context.id);
  });
  cdp.on('Runtime.executionContextDestroyed', ({ executionContextId }) => {
    if (ids.includes(executionContextId)) ids.splice(ids.indexOf(executionContextId), 1);
  });
  await cdp.send('Runtime.enable');
  await expect.poll(() => ids.length).toBeGreaterThan(0);
  return async (/** @type {string} */ expression) => {
    const values = [];
    for (const contextId of [...ids]) {
      try {
        values.push((await cdp.send('Runtime.evaluate', { expression, contextId, returnByValue: true })).result.value);
      } catch (e) {
        // 枠が入れ替わると、番号を控えてから聞くまでに世界が消えることがある。消えた分だけ飛ばす
        if (!/Cannot find context/.test(String(e))) throw e;
      }
    }
    return values;
  };
}

const FAKE = `window.webkitSpeechRecognition = class {
  start() { globalThis.__rec = this; this.on = true; this.onstart?.(); }
  abort() { this.on = false; }
}; true`;
const say = (/** @type {string} */ text) => `globalThis.__rec?.on && globalThis.__rec.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: ${JSON.stringify(text)} }], { isFinal: true })] })`;
const LISTENING = 'globalThis.__rec?.on === true';

async function setup(context) {
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  await context.route('https://www.youtube.com/**', (route) => route.request().resourceType() === 'document'
    ? route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: `<!doctype html><html><head><meta charset="utf-8"><link rel="canonical" href="${YT_URL}"><title>テスト配信 - YouTube</title></head><body style="background:#20242c"><h1>テスト配信</h1><script>var ytInitialData = ${JSON.stringify({ currentVideoEndpoint: { watchEndpoint: { videoId: VID } }, contents: { twoColumnWatchNextResults: { results: { results: { contents: [{ videoPrimaryInfoRenderer: { viewCount: { videoViewCountRenderer: { originalViewCount: '4321', viewCount: { simpleText: '4,321 人が視聴中' }, isLive: true } } } }] } } } } })};</script></body></html>` })
    : route.fulfill({ status: 204, body: '' }));
  return { sw, id: new URL(sw.url()).hostname };
}

/** 顔とマイクが見える → 初回の説明 → 話す → 欄に入る(送らない) → もう一度押して止まる */
async function checkMic(ui, world, sw, name) {
  const mic = ui.locator('.nl-mic-btn');
  await expect(mic).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => mic.locator('img').evaluate((i) => i.naturalWidth)).toBeGreaterThan(0);
  const input = ui.locator('.has-mic').locator('input, textarea');
  await expect(input).toHaveValue('');
  if (shots) await ui.screenshot({ path: `${shots}/${name}-1.png` });
  await mic.click();
  await expect(ui.locator('.nl-mic-intro')).toBeVisible();
  if (shots) await ui.screenshot({ path: `${shots}/${name}-2.png` });
  await ui.keyboard.press('Escape');
  await expect(ui.locator('.nl-mic-intro')).toBeHidden();
  expect(await world(LISTENING)).not.toContain(true);
  await mic.click();
  await ui.locator('.nl-mic-intro button[value=ok]').click();
  await expect.poll(() => world(LISTENING), { timeout: 15_000 }).toContain(true);
  await expect(ui.locator('.nl-mic-note')).toBeVisible();
  expect((await sw.evaluate(() => chrome.storage.local.get('nls_mic_listening_until'))).nls_mic_listening_until).toBeGreaterThan(Date.now());
  if (shots) await ui.screenshot({ path: `${shots}/${name}-3.png` });
  await world(say('きょうもたのしいです'));
  await expect(input).toHaveValue('きょうもたのしいです');
  if (shots) await ui.screenshot({ path: `${shots}/${name}-4.png` });
  await mic.click();
  await expect.poll(() => world(LISTENING)).not.toContain(true);
  await ui.waitForTimeout(500);
  await expect(input, '勝手に送らない').toHaveValue('きょうもたのしいです');
  // 2回目は説明なしで始まり、手で直すと止まる
  await mic.click();
  await expect.poll(() => world(LISTENING), { timeout: 15_000 }).toContain(true);
  await input.press('End');
  await input.pressSequentially('!');
  await expect.poll(() => world(LISTENING)).not.toContain(true);
}

for (const [name, url] of [['nico', E2E_MOCK_WATCH_URL], ['youtube', YT_URL]]) {
  test(`${name}: 会場の発言欄にマイクで話して入力できる`, async ({ context }) => {
    const { sw, id } = await setup(context);
    const page = await context.newPage();
    await page.setViewportSize({ width: 930, height: 760 });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    const world = await extensionWorld(page, id);
    await openInlineVenue(page);
    await world(FAKE);
    await checkMic(page, world, sw, `venue-${name}`);
  });

  test(`${name}: 横の欄の発言欄にマイクで話して入力でき、欄を閉じると止まる`, async ({ context }) => {
    const { sw, id } = await setup(context);
    await sw.evaluate((u) => chrome.storage.local.set({ nls_usage_terms_ack: true, nls_recording_enabled: true, nls_last_watch_url: u, nls_voice_reading_enabled_v1: true, 'ytm:nls_voice_reading_enabled_v1': true }), url);
    const page = await context.newPage();
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    const world = await extensionWorld(page, id);
    await world(FAKE);
    const panel = await context.newPage();
    await panel.setViewportSize({ width: 420, height: 900 });
    await panel.goto(`chrome-extension://${id}/${name === 'youtube' ? 'yt-sidepanel' : 'popup'}.html`);
    await page.bringToFront();
    await panel.reload();
    await expect(panel.locator('#openComeviewVoiceBtn + .nl-mute-btn')).toBeVisible({ timeout: 30_000 });
    // POP を開いたすぐの画面(発言欄は下で見えない)でも、りんくの「話して入力」が見える
    const quick = panel.locator('#micQuickOpenBtn');
    // 試験の配信は中身が少なく発言欄が上に来るので、本物と同じくらい下へ送る
    const push = await panel.locator('.nl-comment-compose--primary').evaluateHandle((el) => {
      const filler = document.createElement('div');
      filler.style.cssText = 'height:900px;flex:none';
      el.before(filler);
      return filler;
    });
    await expect(panel.locator('#nlInitialLoadShade')).toBeHidden({ timeout: 15_000 });
    await expect(quick).toBeInViewport({ ratio: 1 });
    if (shots) await panel.screenshot({ path: `${shots}/pop-${name}-1.png` });
    await quick.click();
    await expect(panel.locator('#composeQuickSheet .nl-mic-intro')).toBeVisible();
    await expect(quick).toBeHidden();
    if (shots) await panel.screenshot({ path: `${shots}/pop-${name}-2.png` });
    await panel.keyboard.press('Escape');
    await panel.locator('#composeQuickCloseBtn').click();
    await expect(quick).toBeVisible();
    await panel.locator('#postCommentBtn').scrollIntoViewIfNeeded();
    await expect(quick, '発言欄が見えているときは、欄の中のマイクだけにする').toBeHidden();
    await push.evaluate((el) => el.remove());
    await panel.locator('#commentInput').scrollIntoViewIfNeeded();
    await checkMic(panel, world, sw, `panel-${name}`);
    await panel.locator('.nl-mic-btn').click();
    await expect.poll(() => world(LISTENING), { timeout: 15_000 }).toContain(true);
    await panel.close();
    await expect.poll(() => world(LISTENING), { message: '横の欄を閉じても聞き続けている' }).not.toContain(true);
  });
}

test('動画の POP: コメントを書けるサービスでは発言欄と鉛筆を出し、書けないサービスでは出さない。ミュートは出さず、読み上げはライブだけと分かる', async ({ context }) => {
  const { sw, id } = await setup(context);
  const video = { videoDetails: { videoId: VID, isLive: false, isLiveContent: false, viewCount: '19390', lengthSeconds: '2691' } };
  await context.route('https://www.youtube.com/watch**', (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: `<!doctype html><html><head><meta charset="utf-8"><link rel="canonical" href="${YT_URL}"><title>テスト動画 - YouTube</title></head><body><h1>テスト動画</h1><ytd-watch-flexy video-id="${VID}"></ytd-watch-flexy><script>var ytInitialData = ${JSON.stringify({ currentVideoEndpoint: { watchEndpoint: { videoId: VID } } })}; var ytInitialPlayerResponse = ${JSON.stringify(video)};</script><div id="comments"></div></body></html>` }));
  await sw.evaluate(() => chrome.storage.local.set({ 'ytm:nls_usage_terms_ack': true, 'ytm:nls_voice_reading_enabled_v1': true }));
  const page = await context.newPage();
  await page.goto(YT_URL, { waitUntil: 'domcontentloaded' });
  const panel = await context.newPage();
  await panel.setViewportSize({ width: 420, height: 900 });
  await panel.goto(`chrome-extension://${id}/yt-sidepanel.html`);
  await page.bringToFront();
  await panel.reload();
  await expect(panel.locator('html')).toHaveAttribute('data-nl-video-watch', '1', { timeout: 30_000 });
  await expect(panel.locator('#openComeviewVoiceBtn')).toHaveText('読み上げはライブで');
  await expect(panel.locator('#nlInitialLoadShade')).toBeHidden({ timeout: 15_000 });
  await expect(panel.locator('#composeQuickOpenBtn')).toBeVisible();
  await expect(panel.locator('.nl-mute-btn')).toBeHidden();
  await panel.locator('#commentInput').scrollIntoViewIfNeeded();
  await expect(panel.locator('#commentInput')).toBeVisible();
  await expect(panel.locator('#postCommentBtn')).toBeVisible();
  if (shots) await panel.screenshot({ path: `${shots}/pop-video.png` });

  // Twitch の録画には、公式の画面にコメント欄が無い
  await context.route('https://www.twitch.tv/**', (route) => route.request().resourceType() === 'document'
    ? route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<!doctype html><meta charset="utf-8"><title>テスト録画 - Twitch</title><h1>テスト録画</h1>' })
    : route.fulfill({ status: 204, body: '' }));
  await page.goto('https://www.twitch.tv/videos/2942148710', { waitUntil: 'domcontentloaded' });
  await page.bringToFront();
  await expect(panel.locator('html')).toHaveAttribute('data-nl-video-watch', '1', { timeout: 30_000 });
  for (const gone of ['.nl-comment-compose__field', '#micQuickOpenBtn', '#composeQuickOpenBtn', '.nl-mute-btn']) await expect(panel.locator(gone), gone).toBeHidden({ timeout: 30_000 });
});
