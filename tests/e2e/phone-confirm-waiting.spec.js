/**
 * スマホの「確認待ち」だった動きを、見本のページで確かめる(Issue #1202・#1214・#1230・#1234・#1237)。
 *   開始画面(/phone)と、PC とつないだライブビュー(/live-view?v=…)。サーバーの返事はすべて手元で作る。
 *   iPhone が本当に音を止める・戻すところだけは実機でしか分からないので、ここでは AudioContext を止めて同じ形を作る。
 */
import { test, expect } from '@playwright/test';
import { servePhoneDemo, origin } from './helpers/phoneDemoPage.js';

test.use({ isMobile: true, hasTouch: true, serviceWorkers: 'block', viewport: { width: 390, height: 844 } });

const LV = 'lv900000000001';
const TOKEN = 'phonetoken0123456789';
const POST_KEY = 'k'.repeat(40);
const row = (no, userId, name, text) => ({ kind: 'comment', no: String(no), at: Date.now() - 60_000 + no * 1000, userId, name, text, avatarUrl: '' });

/**
 * PC とつながったライブビューを開く。
 * @param {import('@playwright/test').Page} page
 * @param {{ rows?: object[], postAnswers?: Array<{ status: number, json: object } | 'abort'>, app?: boolean }} [opts]
 */
async function openLiveView(page, { rows = [row(1, '101', 'はなこ', 'こんばんは')], postAnswers = [], app = false } = {}) {
  await servePhoneDemo(page);
  const server = { clips: /** @type {{ no: string, ogg: string }[]} */ ([]), voiceReads: 0, voiceLv: '', posts: /** @type {string[]} */ ([]), postIds: /** @type {string[]} */ ([]) };
  await page.route('**/api/status*', (route) => {
    const q = new URL(route.request().url()).searchParams;
    if (q.get('action') === 'realtime') return route.fulfill({ json: { ok: true, realtime: true, sseUrl: 'https://realtime.example.invalid/sse', expires: 0 } });
    if (q.get('action') === 'voice') {
      server.voiceReads += 1;
      server.voiceLv = q.get('lv') || '';
      return route.fulfill({ json: { clips: server.clips } });
    }
    return route.fulfill({ json: { data: {
      generatedAt: Date.now(),
      phoneVoice: 'ok',
      lives: [{ liveId: LV, lv: LV, title: '合成の放送', commentCount: rows.length }],
      commentTimelineMirror: { liveId: LV, capturedAt: Date.now(), rows }
    } } });
  });
  await page.route('**/api/post*', (route) => {
    if (route.request().method() !== 'POST') return route.fulfill({ json: { now: Date.now(), pcSeenAt: Date.now(), states: {} } });
    const { id, text } = JSON.parse(route.request().postData() || '{}');
    server.postIds.push(id);
    server.posts.push(text);
    const a = postAnswers.shift() || { status: 200, json: { ok: true } };
    return a === 'abort' ? route.abort() : route.fulfill(a);
  });
  await page.addInitScript((inApp) => {
    if (inApp) /** @type {any} */ (window).Capacitor = { isNativePlatform: () => true, isPluginAvailable: () => false, Plugins: {} };
    // 新着の知らせ(SSE)を手元から流す口
    class FakeEventSource extends EventTarget { constructor() { super(); /** @type {any} */ (window).sse = this; } close() {} }
    /** @type {any} */ (window).EventSource = FakeEventSource;
    // 作られた AudioContext と、鳴らし始めた音の長さを覚える(止めて「別アプリへ行った」形を作るため)
    const w = /** @type {any} */ (window);
    w.audio = { list: [], played: [] };
    w.AudioContext = class extends AudioContext {
      constructor() { super(); w.audio.list.push(this); }
      createBufferSource() {
        const src = super.createBufferSource();
        const start = src.start.bind(src);
        src.start = (...x) => { if (src.buffer && src.buffer.duration > 0.01) w.audio.played.push(src.buffer.duration); start(...x); };
        return src;
      }
    };
  }, app);
  await page.goto(`${origin}/live-view?v=${TOKEN}#pk=${POST_KEY}`);
  await expect(page.locator('body')).toContainText('こんばんは', { timeout: 20_000 });
  return server;
}

/** 別のアプリへ行って戻ったときと同じく、動いていた音を全部止める */
const stopAudio = (/** @type {import('@playwright/test').Page} */ page) =>
  page.evaluate(() => Promise.all(/** @type {any} */ (window).audio.list.map((/** @type {AudioContext} */ c) => c.suspend())));

/** 0.2秒の音(WAV)を base64 で */
function clip() {
  const n = 1600;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i += 1) b.writeInt16LE(Math.round(Math.sin(i / 3) * 8000), 44 + i * 2);
  return b.toString('base64');
}

test('#1202 前回のリンクを覚えていても、入力欄に触れたら前のページへ飛ばない', async ({ page }) => {
  await servePhoneDemo(page);
  await page.addInitScript((path) => localStorage.setItem('nls_phone_start_link_v1', path), `/live-view?v=${TOKEN}`);
  await page.goto(`${origin}/phone`);
  await expect(page.locator('#resumeCard')).toBeVisible();
  await page.locator('#linkInput').tap();
  await page.waitForTimeout(2500); // 自動で開くまでの 1.5 秒を過ぎるまで待つ
  await expect(page).toHaveURL(`${origin}/phone`);

  // 触れなければ、これまでどおり自動で前のページが開く
  await page.reload();
  await expect(page).toHaveURL(new RegExp(`/live-view\\?v=${TOKEN}`), { timeout: 5000 });
});

test('#1202 日本語入力の変換を確定する Enter では「開けません」を出さない', async ({ page }) => {
  await servePhoneDemo(page);
  await page.goto(`${origin}/phone`);
  const input = page.locator('#linkInput');
  await input.tap();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.imeSetComposition', { text: 'こんばんは', selectionStart: 5, selectionEnd: 5 });
  await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 229 });
  await cdp.send('Input.insertText', { text: 'こんばんは' });
  // Safari は変換が終わった後に、番号 229 の Enter を送る
  await input.evaluate((el) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229, bubbles: true })));
  await expect(input).toHaveValue('こんばんは');
  await expect(page.locator('#linkMsg')).not.toContainText('開けません');

  // 確定した後の本物の Enter では、リンクではないと知らせる
  await input.press('Enter');
  await expect(page.locator('#linkMsg')).toContainText('開けません');
});

test('#1230 コメントが送れなかった直後に、3秒待たずに送り直せる', async ({ page }) => {
  const server = await openLiveView(page, { postAnswers: [{ status: 500, json: { error: 'server' } }] });
  const input = page.locator('#commentInput');
  const send = page.locator('#postCommentBtn');
  await expect(page.locator('#lvWebPostBand')).toContainText('PCとつながっています');
  await input.fill('送り直しの試し');
  await send.click();
  await expect(page.locator('body')).toContainText('もう一度送ってね');
  await expect(input).toHaveValue('送り直しの試し');
  await send.click();
  await expect(page.locator('#lvWebMyPosts')).toContainText('送り直しの試し');
  await expect(page.locator('body')).not.toContainText('3秒ほどあけてね');
  expect(server.posts).toEqual(['送り直しの試し', '送り直しの試し']);
});

test('コメントを送っている途中で通信が切れても、同じ番号で送り直して1件だけになる', async ({ page }) => {
  const server = await openLiveView(page, { postAnswers: ['abort'] });
  await expect(page.locator('#lvWebPostBand')).toContainText('PCとつながっています');
  await page.locator('#commentInput').fill('トンネルの中から');
  await page.locator('#postCommentBtn').click();
  await expect(page.locator('#lvWebMyPosts li')).toHaveCount(1, { timeout: 5000 });
  await expect(page.locator('#lvWebMyPosts')).toContainText('トンネルの中から');
  expect(server.posts).toHaveLength(2);
  expect(new Set(server.postIds).size).toBe(1);
});

test('時系列を開いても、出ていたコメントが「まだありません」に変わらない', async ({ page }) => {
  await openLiveView(page);
  await page.evaluate(() => {
    const w = /** @type {any} */ (window);
    const body = /** @type {HTMLElement} */ (document.getElementById('supportTimelineBody'));
    w.timelineTexts = [body.textContent];
    new MutationObserver(() => w.timelineTexts.push(body.textContent)).observe(body, { childList: true, subtree: true });
  });
  await page.locator('#supportTimelineDetails > summary').click();
  await page.waitForTimeout(3000); // 開いたときの読み直し(約1秒)が終わるまで
  const texts = await page.evaluate(() => /** @type {any} */ (window).timelineTexts);
  expect(texts.length).toBeGreaterThan(1);
  for (const t of texts) expect(t).toContain('こんばんは');
});

test('品名つきのギフトは、鏡に載る前に新着で出る', async ({ page }) => {
  await openLiveView(page);
  await page.locator('#supportTimelineDetails > summary').click();
  await expect.poll(() => page.evaluate(() => Boolean(/** @type {any} */ (window).sse))).toBe(true);
  await page.evaluate((lv) => {
    const event = { type: 'gift', no: '', at: Date.now(), name: 'たろう', text: '', userId: '102', kind: 'gift', itemName: 'ロケット', point: 5000 };
    /** @type {any} */ (window).sse.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ liveId: lv, events: [event] }) }));
  }, LV);
  await expect(page.locator('#supportTimelineBody')).toContainText('ロケット', { timeout: 1000 });
});

test('#1214 効果音は、別のアプリから戻って止まっても、画面をタップすると戻る', async ({ page }) => {
  await openLiveView(page);
  const btn = page.locator('#lvWebSoundBtn');
  await btn.click();
  await expect(btn).toHaveText('🔊');
  await stopAudio(page);
  await expect(btn).toHaveText('🔊 タップで音');
  await page.touchscreen.tap(195, 5);
  await expect(btn).toHaveText('🔊');
});

test('#1214・#1234 読み上げは、止まっていた間に届いた声が、タップした直後に鳴る', async ({ page }) => {
  const server = await openLiveView(page, { rows: [row(1, '101', 'はなこ', 'こんばんは'), row(2, '102', 'たろう', '戻ったら鳴る声')] });
  const btn = page.locator('#lvWebVoiceBtn');
  await btn.click();
  await expect(btn).toHaveText('🗣 読み上げ中');
  await expect.poll(() => server.voiceReads).toBeGreaterThanOrEqual(1); // 最初の1回は覚えるだけ
  await expect.poll(() => server.voiceLv).toBe(LV); // 映している番組を伝える
  await stopAudio(page);
  await expect(btn).toHaveText('🗣 タップで声');
  const readsBefore = server.voiceReads;
  server.clips = [{ no: '2', ogg: clip() }];
  await expect.poll(() => server.voiceReads, { timeout: 10_000 }).toBeGreaterThan(readsBefore + 1);
  expect(await page.evaluate(() => /** @type {any} */ (window).audio.played.length)).toBe(0);
  // 次の取得を止めてからタップする=たまっていた声が鳴ったと分かる
  await page.route('**/api/status*', (route) => route.abort());
  await page.touchscreen.tap(195, 5);
  await expect.poll(() => page.evaluate(() => /** @type {any} */ (window).audio.played.length), { timeout: 2000 }).toBe(1);
  await expect(btn).toHaveText('🗣 読み上げ中');
});

test('#1237 隠した人は名前で一覧に出て、「戻す」とその人のコメントがまた出る', async ({ page }) => {
  await openLiveView(page, { app: true, rows: [row(1, '101', 'はなこ', 'こんばんは'), row(2, '12345678901', 'かくすひと', '隠したい一言')] });
  await page.locator('#supportTimelineDetails > summary').click();
  const said = page.locator('#supportTimelineBody').getByText('隠したい一言');
  await expect(said.first()).toBeVisible();
  await page.locator('#lvWebBlockBtn').click();
  const sheet = page.locator('#lvWebBlockSheet');
  await sheet.locator('li', { hasText: 'かくすひと' }).getByRole('button', { name: '隠す' }).click();
  const hidden = sheet.locator('li', { hasText: '隠している人: かくすひと' });
  await expect(hidden).toBeVisible();
  await expect(said).toHaveCount(0);

  await hidden.getByRole('button', { name: '戻す' }).click();
  await expect(sheet.getByText('隠している人')).toHaveCount(0);
  await sheet.getByRole('button', { name: '閉じる' }).click();
  await expect(said.first()).toBeVisible();
});
