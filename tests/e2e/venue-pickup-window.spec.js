/**
 * PICK UP だけを別ウィンドウにして、ほかのモニターへ置ける(2026-12-27 りんく「pickupが自由に会場みたいにうごかせるのとかまだですよね」)。
 * 正本: src/extension/venuePickupWindow.js(会場側)・src/extension/pickup-entry.js(窓)
 */
import { testWithRealWindow as test, expect } from './fixtures.js';
import { E2E_MOCK_WATCH_URL } from './constants.js';
import { besidePageX, openInlineVenue, openSidePanel } from './venueProbe.js';
import { computePseudoLvForVideoId } from '../../src/lib/youtube/ytPseudoLv.js';

const LV = 'lv888888888';
const GEOMETRY = 'nls_pickup_window_geometry_v1';
const LONG = 'Dラボ入会するのに料金表がたくさんあって、どれを選べばいいのか分からなくて迷っています';

test.beforeEach(async ({ context }) => {
  test.setTimeout(120_000);
  await context.addInitScript(() => { if (window.speechSynthesis) window.speechSynthesis.speak = () => {}; });
});

const worker = async (context) => context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || context.waitForEvent('serviceworker', { timeout: 60_000 });
const popups = (sw) => sw.evaluate(async () => (await chrome.windows.getAll({ windowTypes: ['popup'] })).map(({ id, left, top, width, height }) => ({ id, left, top, width, height })));

/** 表示倍率150%のモニターで離したあとに、Windows が窓を1.5倍に広げるのをまねる。離した大きさへ戻ること。 */
async function rescaleAfterDrop(sw) {
  const [{ id, width, height }] = await popups(sw);
  const grown = await sw.evaluate(({ id, width, height }) => chrome.windows.update(id, { width, height }).then((w) => w.width), { id, width: Math.round(width * 1.5), height: Math.round(height * 1.5) });
  expect(grown).toBeGreaterThan(width);
  await expect.poll(async () => { const [w] = await popups(sw); return [w.width, w.height]; }).toEqual([width, height]);
}

/** ニコ生の記録に発言を足す係。 */
function nicoTalk(sw, lv) {
  const rows = [];
  return (text) => {
    const no = 500 + rows.length; // 見本のページに初めからあるコメントより新しい番号にする
    rows.push({ id: `c${no}`, no, commentNo: no, text, userId: String(10000001 + rows.length), nickname: `ファン${no}`, liveId: lv, capturedAt: Date.now() });
    return sw.evaluate(({ lv, rows }) => chrome.storage.local.set({ [`nls_comments_${lv}`]: rows, [`nls_ctail_${lv}`]: rows }), { lv, rows });
  };
}

async function openNico(context) {
  const sw = await worker(context);
  // 声を待たずに、届いた発言がそのまま枠に出るようにする
  await sw.evaluate((key) => chrome.storage.local.set({ nls_voice_reading_enabled_v1: false, [key]: { width: 420, height: 260, left: 0, top: 0 } }), GEOMETRY);
  const say = nicoTalk(sw, LV);
  await say('さいしょの発言です');
  const page = await context.newPage();
  await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
  // 左に小さめのブラウザ窓を置き、右の空いた所を「ほかのモニター」に見立てる
  await sw.evaluate(async () => {
    const [w] = await chrome.windows.getAll({ windowTypes: ['normal'] });
    await chrome.windows.update(w.id, { left: 0, top: 0, width: 600, height: 900 });
  });
  await expect.poll(() => page.evaluate(() => window.outerWidth)).toBeLessThan(640);
  await openInlineVenue(page);
  const banner = page.locator('.nlsb-pickup');
  await expect(banner).toBeVisible({ timeout: 30_000 });
  return { sw, say, page, banner };
}

async function openByButton(context, page) {
  const popupP = context.waitForEvent('page', { timeout: 15_000 });
  await page.locator('.nlsb-pickup__size button', { hasText: '↗' }).evaluate((b) => b.click());
  return popupP;
}

test('横の欄を開いたままでも、PICK UP はその裏に隠れて止まらず、別ウィンドウになって横の欄の上へ動かせる', async ({ context }) => {
  const { sw, page, banner } = await openNico(context);
  await openSidePanel(context, page, sw);
  const popupP = context.waitForEvent('page', { timeout: 20_000 });
  await expect(async () => {
    const b = await page.locator('.nlsb-pickup__body').boundingBox();
    await page.mouse.move(b.x + 10, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + 40, b.y + 40, { steps: 5 });
    const held = await banner.getAttribute('data-dragging');
    if (!held) await page.mouse.up();
    expect(held).toBe('1');
  }).toPass({ timeout: 15_000 });
  await page.mouse.move(await besidePageX(page), 150, { steps: 10 });
  expect((await popupP).url()).toContain('/pickup.html');
  await page.mouse.up();
  await expect(banner).toBeHidden();
});

test('PICK UP を窓の外まで引っぱると、別ウィンドウになってついてきて、離した場所に残る。閉じると会場へ戻る', async ({ context }) => {
  const { sw, page, banner } = await openNico(context);
  const popupP = context.waitForEvent('page', { timeout: 20_000 });
  await expect(async () => {
    const b = await page.locator('.nlsb-pickup__body').boundingBox();
    await page.mouse.move(b.x + 10, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + 60, b.y + 60, { steps: 5 });
    const held = await banner.getAttribute('data-dragging');
    if (!held) await page.mouse.up();
    expect(held).toBe('1');
  }).toPass({ timeout: 15_000 });
  await page.evaluate(() => document.addEventListener('pointermove', (e) => { window.__at = { x: e.screenX, y: e.screenY }; }, true));
  await page.mouse.move(800, 250, { steps: 10 }); // まだ離さない
  const popup = await popupP;
  expect(popup.url()).toContain('/pickup.html');
  for (const [x, y] of [[900, 300], [950, 420]]) {
    await page.mouse.move(x, y, { steps: 5 });
    const at = await page.evaluate(() => window.__at);
    await expect.poll(async () => { const [w] = await popups(sw); return [w.left, w.top]; }).toEqual([at.x - 120, at.y - 90]);
  }
  await page.mouse.up();
  await rescaleAfterDrop(sw);
  await expect(popup.locator('.nlsb-pickup__body')).toHaveText('さいしょの発言です');
  await expect(popup.locator('.nlsb-pickup__meta')).toContainText('10000001');
  await expect(banner).toBeHidden();
  await expect(page.locator('.nlsb-root')).toHaveClass(/nlsb-is-open/); // 会場はそのまま
  expect(await popups(sw)).toHaveLength(1);

  await popup.close();
  await expect(banner).toBeVisible();
  expect(await banner.evaluate((el) => el.style.opacity)).toBe('');
});

test('別ウィンドウの PICK UP は次の発言に替わり、会場をしまった間も替わり、配信のタブを閉じると窓も閉じる', async ({ context }) => {
  const { sw, say, page, banner } = await openNico(context);
  const popup = await openByButton(context, page);
  const body = popup.locator('.nlsb-pickup__body');
  await expect(body).toHaveText('さいしょの発言です');
  await expect(banner).toBeHidden();
  await say(LONG);
  await expect(body).toHaveText(LONG, { timeout: 40_000 });
  await popup.screenshot({ path: test.info().outputPath('pickup-window.png') });

  // 最小化した会場でも、窓の PICK UP は替わる
  await page.getByRole('button', { name: '最小化', exact: true }).evaluate((b) => b.click());
  await say('しまっている間の発言です');
  await expect(body).toHaveText('しまっている間の発言です', { timeout: 20_000 });

  const closed = popup.waitForEvent('close');
  await page.close();
  await closed;
  expect(await popups(sw)).toHaveLength(0);
});

test('別ウィンドウは、つかんで窓ごと動かせ、置いた形を覚え、広げると文字が大きくなり、どの大きさでも全文が入る', async ({ context }) => {
  const { sw, say, page } = await openNico(context);
  await say(LONG);
  let popup = await openByButton(context, page);
  await expect(popup.locator('.nlsb-pickup__body')).toHaveText(LONG, { timeout: 40_000 });
  const [before] = await popups(sw);
  const b = await popup.locator('.nlsb-pickup__body').boundingBox();
  await popup.mouse.move(b.x + 20, b.y + 10);
  await popup.mouse.down();
  await popup.mouse.move(b.x + 170, b.y + 90, { steps: 6 });
  await popup.mouse.up();
  await expect.poll(async () => (await popups(sw))[0].left - before.left).toBeGreaterThan(100);
  await rescaleAfterDrop(sw);

  const font = [];
  for (const [width, height] of [[300, 300], [560, 220], [1000, 500], [1200, 260]]) {
    await sw.evaluate(({ id, width, height }) => chrome.windows.update(id, { width, height }), { id: before.id, width, height });
    await expect.poll(() => popup.evaluate(() => window.outerWidth)).toBe(width);
    await popup.waitForTimeout(200);
    const m = await popup.evaluate(() => {
      const el = document.querySelector('.nlsb-pickup__body');
      return { font: parseFloat(getComputedStyle(el).fontSize), over: document.documentElement.scrollHeight - innerHeight, wide: document.documentElement.scrollWidth - innerWidth, right: el.getBoundingClientRect().right - innerWidth };
    });
    console.log('[pickup-window]', width, height, JSON.stringify(m));
    await popup.screenshot({ path: test.info().outputPath(`pickup-window-${width}.png`) });
    expect(m.wide, `${width}`).toBeLessThanOrEqual(0);
    expect(m.over, `${width}`).toBeLessThanOrEqual(0);
    expect(m.font, `${width}`).toBeGreaterThanOrEqual(18);
    font.push(m.font);
  }
  expect(font[2]).toBeGreaterThan(font[1]);

  // 矢印キーでも、窓ごと大きさが変わる
  await sw.evaluate((id) => chrome.windows.update(id, { width: 400, height: 200, focused: true }), before.id);
  await expect.poll(() => popup.evaluate(() => window.outerWidth)).toBe(400);
  await popup.keyboard.press('ArrowRight');
  await expect.poll(async () => { const [w] = await popups(sw); return [w.width, w.height]; }).toEqual([500, 250]);
  await popup.keyboard.press('ArrowDown');
  await expect.poll(async () => { const [w] = await popups(sw); return [w.width, w.height]; }).toEqual([400, 200]);

  // 画面(1280)に収まる大きさに戻してから、閉じて開き直す
  await sw.evaluate((id) => chrome.windows.update(id, { width: 400, height: 300 }), before.id);
  await expect.poll(async () => (await popups(sw))[0].width).toBe(400);
  const now = (await popups(sw))[0];
  await expect.poll(async () => { const g = (await sw.evaluate((key) => chrome.storage.local.get(key), GEOMETRY))[GEOMETRY]; return [g?.width, g?.left, g?.top]; }).toEqual([400, now.left, now.top]);
  await popup.close();
  popup = await openByButton(context, page);
  await expect.poll(async () => { const [w] = await popups(sw); return w && [w.width, w.left, w.top]; }).toEqual([400, now.left, now.top]);
});

test('窓の顔や名前を押すと、会場にその人の発言が開く', async ({ context }) => {
  const { page } = await openNico(context);
  const popup = await openByButton(context, page);
  await expect(popup.locator('.nlsb-pickup__meta')).toContainText('10000001');
  await popup.locator('.nlsb-pickup__meta').click();
  await expect(page.locator('.nlsb-speech-panel')).toBeVisible();
  await expect(page.locator('.nlsb-speech-panel')).toContainText('さいしょの発言です');
});

// 会場の別ウィンドウ(ニコ生・ほか全サービス)からも、PICK UP だけを出せる
for (const [name, html, lv] of [['ニコ生', 'venue.html', 'lv348877004'], ['ニコ生以外', 'yt-venue.html', computePseudoLvForVideoId('kk.testkick.9002')]]) {
  test(`別ウィンドウの会場からも PICK UP だけを出せ、会場を閉じると窓も閉じる(${name})`, async ({ context }) => {
    const sw = await worker(context);
    const origin = `chrome-extension://${new URL(sw.url()).hostname}`;
    if (html === 'venue.html') await nicoTalk(sw, lv)('別窓の会場の発言');
    else {
      const helper = await context.newPage();
      await helper.goto(`${origin}/status.html`, { waitUntil: 'domcontentloaded' });
      await helper.evaluate(() => chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId: 'kk.testkick.9002', chatFilterLabel: '', claimActive: false, items: [{ id: 'k1', channelId: 'kk:1001', name: 'ファン1', login: 'fan1', iconUrl: '', badges: [], ts: '', text: '別窓の会場の発言', kind: 'text', amount: 0, currency: '', postedAtMs: Date.now() }] } }));
      await helper.waitForTimeout(2500);
    }
    const page = await context.newPage();
    await page.goto(`${origin}/${html}?lv=${lv}`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.nlsb-pickup')).toBeVisible({ timeout: 30_000 });
    const popup = await openByButton(context, page);
    await expect(popup.locator('.nlsb-pickup__body')).toHaveText('別窓の会場の発言');
    await expect(page.locator('.nlsb-pickup')).toBeHidden();
    const closed = popup.waitForEvent('close');
    await page.close();
    await closed;
  });
}

test('ほかのサービス(ABEMA)の配信ページからも、PICK UP の窓が開いてつながる', async ({ context }) => {
  await context.route(/^https:\/\/([^/]+\.)?abema\.tv\//, (route) => route.fulfill({
    contentType: 'text/html; charset=utf-8',
    body: '<!doctype html><meta charset="utf-8"><title>ABEMA</title><body><video style="width:100%;height:300px"></video></body>'
  }));
  const page = await context.newPage();
  await page.goto('https://abema.tv/now-on-air/abema-news');
  await openInlineVenue(page);
  const popup = await openByButton(context, page);
  expect(popup.url()).toContain('/pickup.html');
  await expect(page.locator('.nlsb-pickup')).toHaveAttribute('data-out', '1');
  // 会場を閉じると窓も閉じる
  const closed = popup.waitForEvent('close');
  await page.locator('.nlsb-toggle').evaluate((b) => b.click());
  await closed;
});

test('PICK UP を別ウィンドウで見ている間は、元のタブを隠しても読み上げが続く。閉じれば隠れたタブは黙る', async ({ context }) => {
  const lv = 'lv348877005';
  /** @type {string[]} */
  const asked = [];
  await context.route('http://127.0.0.1:50021/**', (route) => {
    const url = new URL(route.request().url());
    const headers = { 'Access-Control-Allow-Origin': '*' };
    if (url.pathname === '/audio_query') asked.push(url.searchParams.get('text') || '');
    if (url.pathname === '/synthesis') {
      const wav = Buffer.alloc(1644);
      wav.write('RIFF', 0); wav.writeUInt32LE(1636, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
      wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28);
      wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(1600, 40);
      return route.fulfill({ headers, contentType: 'audio/wav', body: wav });
    }
    const json = { '/version': '0.25.0', '/speakers': [{ name: 'あ', speaker_uuid: 's', styles: [{ name: 'あ', id: 3 }] }], '/audio_query': {} }[url.pathname];
    return json === undefined ? route.fulfill({ status: 404, headers, body: '' }) : route.fulfill({ headers, json });
  });
  const sw = await worker(context);
  const say = nicoTalk(sw, lv);
  await say('さいしょの発言です');
  const page = await context.newPage();
  await page.goto(`chrome-extension://${new URL(sw.url()).hostname}/venue.html?lv=${lv}`, { waitUntil: 'domcontentloaded' });
  await page.mouse.click(300, 300);
  await expect(page.locator('.nlsb-pickup')).toBeVisible({ timeout: 30_000 });
  await expect(async () => {
    await say('見えている間');
    await expect.poll(() => asked.join(), { timeout: 4000 }).toContain('見えている間');
  }).toPass({ timeout: 30_000 });
  const popup = await openByButton(context, page);
  await expect(page.locator('.nlsb-pickup')).toHaveAttribute('data-out', '1');
  await page.evaluate(() => {
    Object.defineProperty(Document.prototype, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await say('隠している間');
  await expect.poll(() => asked.join(), { timeout: 20_000 }).toContain('隠している間');

  await popup.close();
  await expect(page.locator('.nlsb-pickup')).not.toHaveAttribute('data-out', '1');
  await say('窓を閉じたあと');
  await page.waitForTimeout(5000);
  expect(asked.join()).not.toContain('窓を閉じたあと');
});
