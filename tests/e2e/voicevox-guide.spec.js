/**
 * VOICEVOX の入手案内(voicevoxGuide.js・voicevoxGuideMount.js・文言は voiceLagNotice.js)を実ブラウザで確かめる e2e(2026-12-16)。
 *
 * VOICEVOX は立てない(127.0.0.1:50021 は誰も聞いていない=「VOICEVOX が無い」)。
 * PC の声(speechSynthesis)は init script で日本語の声がある扱いにし、鳴らさず記録だけする。
 * コメビュで読み上げを ON にして PC の声で3件読んだら、読み上げボタンの横に案内が出る。
 * リンクは公式サイト。隣の一言と同じ話を繰り返さない。閉じたら消え、開き直しても出ない。
 */
import { test, expect } from './fixtures.js';

test('コメビュ: VOICEVOX が無く PC の声で3件読んだら案内が出て、閉じたら二度と出ない', async ({ context }) => {
  await context.addInitScript(() => {
    /** @type {any} */ (window).__pcSpoken = [];
    const ss = window.speechSynthesis;
    if (!ss) return;
    const ja = [{ name: 'Test Japanese', lang: 'ja-JP', localService: true, voiceURI: 'test-ja', default: true }];
    ss.getVoices = () => /** @type {any} */ (ja);
    ss.speak = (/** @type {any} */ u) => {
      /** @type {any} */ (window).__pcSpoken.push(String(u?.text || ''));
      setTimeout(() => { try { u.onstart?.(); u.onend?.(); } catch { /* no-op */ } }, 10);
    };
    try {
      const desc = Object.getOwnPropertyDescriptor(SpeechSynthesisUtterance.prototype, 'voice');
      Object.defineProperty(SpeechSynthesisUtterance.prototype, 'voice', {
        configurable: true,
        get() { return this.__v ?? null; },
        set(v) { this.__v = v; try { if (v instanceof SpeechSynthesisVoice) desc?.set?.call(this, v); } catch { /* no-op */ } }
      });
    } catch { /* no-op */ }
  });
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  const base = sw.url().replace(/\/[^/]*$/, '');
  const LV = 'lv348899001';
  const now = Date.now();
  const row = (/** @type {number} */ i, /** @type {string} */ text) => ({ id: `c${i}`, commentNo: i, no: i, text, userId: String(10000000 + i), nickname: `ひと${i}`, liveId: LV, capturedAt: now + i });
  await sw.evaluate(async ({ LV, rows }) => chrome.storage.local.set({ [`nls_comments_${LV}`]: rows, nls_last_watch_url: `https://live.nicovideo.jp/watch/${LV}` }), { LV, rows: [row(1, 'むかしのコメント')] });

  const page = await context.newPage();
  await page.setViewportSize({ width: 1000, height: 700 });
  await page.goto(`${base}/comeview.html?lv=${LV}`);
  await page.mouse.click(500, 350).catch(() => {});
  await page.locator('#cvBtnVoice').click();
  await expect(page.locator('#cvBtnVoice')).toContainText('ON', { timeout: 30_000 });
  await page.waitForTimeout(2000);

  const guide = page.locator('#cvVoicevoxGuide');
  for (let i = 2; i <= 6; i += 1) {
    await sw.evaluate(async ({ LV, r }) => {
      const k = `nls_ctail_${LV}`;
      const cur = (await chrome.storage.local.get(k))[k] || [];
      await chrome.storage.local.set({ [k]: [...cur, r] });
    }, { LV, r: row(i, `新しいコメント${i}`) });
    await page.waitForTimeout(1200);
  }
  const spoken = await page.evaluate(() => /** @type {any} */ (window).__pcSpoken);
  expect(spoken.length, `PC の声で読んだ数: ${JSON.stringify(spoken)}`).toBeGreaterThanOrEqual(3);
  await expect(guide).toBeVisible({ timeout: 15_000 });
  const link = guide.getByRole('link', { name: '公式サイトから入手' });
  await expect(link).toBeHidden();
  await guide.getByText('VOICEVOX の声も使えます').click();
  await expect(guide).toContainText('ずんだもんなど声の種類が増えます');
  await expect(link).toHaveAttribute('href', 'https://voicevox.hiroshiba.jp/');
  await expect(link).toHaveAttribute('target', '_blank');
  await page.screenshot({ path: '.artifacts/voicevox-guide-comeview.png' });

  await guide.getByRole('button', { name: '閉じる' }).click();
  await expect(guide).toBeHidden();
  await page.reload();
  await page.waitForTimeout(3000);
  await expect(page.locator('#cvVoicevoxGuide:visible')).toHaveCount(0);
  const seen = await sw.evaluate(async () => (await chrome.storage.local.get('nls_voicevox_guide_seen_v1')).nls_voicevox_guide_seen_v1);
  expect(seen).toBe(true);
});
