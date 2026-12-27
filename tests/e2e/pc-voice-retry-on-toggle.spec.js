/**
 * PC の声が続けて鳴らず休んでいる間に、読み上げを OFF にして ON に戻したら、休みの終わりを待たずに読むことを会場で確かめる。
 * VOICEVOX は立てない。PC の声は鳴らさず記録だけし、window.__pcOk が true になるまでは失敗(onerror)を返す。
 */
import { test, expect } from './fixtures.js';

test('ニコ生: PC の声が休んでいる間に OFF・ON すると、すぐ PC の声で読む', async ({ context }) => {
  test.setTimeout(120_000);
  await context.addInitScript(() => {
    const w = /** @type {any} */ (window);
    w.__pcTried = [];
    w.__pcSpoken = [];
    const ss = window.speechSynthesis;
    if (!ss) return;
    const ja = [{ name: 'Test Japanese', lang: 'ja-JP', localService: true, voiceURI: 'test-ja', default: true }];
    ss.getVoices = () => /** @type {any} */ (ja);
    ss.speak = (/** @type {any} */ u) => {
      w.__pcTried.push(u.text);
      setTimeout(() => {
        if (!w.__pcOk) { u.onerror?.({ error: 'synthesis-failed' }); return; }
        w.__pcSpoken.push(u.text);
        u.onstart?.();
        u.onend?.();
      }, 10);
    };
    Object.defineProperty(SpeechSynthesisUtterance.prototype, 'voice', { configurable: true, get() { return ja[0]; }, set() {} });
  });
  let sw = context.serviceWorkers().find((s) => s.url().startsWith('chrome-extension://'));
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  const LV = 'lv348877003';
  /** @type {any[]} */
  const rows = [];
  const say = (/** @type {string} */ text) => {
    const no = rows.length + 1;
    rows.push({ id: `c${no}`, no, commentNo: no, text, userId: String(10000000 + no), nickname: `なまえ${no}`, liveId: LV, capturedAt: Date.now() });
    return sw.evaluate(({ lv, rows }) => chrome.storage.local.set({ [`nls_comments_${lv}`]: rows, [`nls_ctail_${lv}`]: rows }), { lv: LV, rows });
  };
  await say('さいしょのコメント');
  const page = await context.newPage();
  await page.goto(`chrome-extension://${new URL(sw.url()).hostname}/venue.html?lv=${LV}`, { waitUntil: 'domcontentloaded' });
  await page.mouse.click(640, 400);
  const voice = page.locator('.nlsb-voice-btn');
  await expect(voice).toContainText('ON', { timeout: 30_000 });
  const tried = (/** @type {string} */ text) => page.evaluate((t) => /** @type {any} */ (window).__pcTried.some((/** @type {string} */ x) => x.includes(t)), text);
  // 3回鳴らないと10秒、4回目で20秒休む。
  await page.waitForTimeout(5000);
  for (const text of ['ならない声その1', 'ならない声その2', 'ならない声その3']) {
    await say(text);
    await expect.poll(() => tried(text), { timeout: 20_000, message: `${text}: PC の声を試していない` }).toBe(true);
  }
  await page.waitForTimeout(11_000);
  await say('ならない声その4');
  await expect.poll(() => tried('ならない声その4'), { timeout: 5000 }).toBe(true);
  await page.waitForTimeout(1000); // 失敗が数えられて休みに入るまで

  await page.evaluate(() => { /** @type {any} */ (window).__pcOk = true; });
  await voice.click();
  await expect(voice).toContainText('OFF');
  await voice.click();
  await expect(voice).toContainText('ON');
  await page.waitForTimeout(4000);
  await say('入れ直したあとのこえ');
  await expect.poll(() => page.evaluate(() => /** @type {any} */ (window).__pcSpoken.join('|')), { timeout: 5000, message: 'ON に戻しても PC の声で読まない' }).toContain('入れ直したあと');
});
