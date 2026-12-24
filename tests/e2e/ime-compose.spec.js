// ime-compose.spec.js — 日本語入力の変換中のキー(Chrome の IME 入力の口から作った本物の変換状態)で、
//   ポップアップの一覧・フォーカスが動かないこと(#1183)と、視聴ページの記録が止まらないこと(#1185)。
import { test, expect, dismissExtensionUsageTermsGate, focusMockWatchThenReloadPopup } from './fixtures.js';
import { E2E_MOCK_WATCH_URL as MOCK_WATCH } from './constants.js';

const LIVE_ID = 'lv888888888';

/** 変換中にキーを押す。Chrome は変換中のキーを keyCode 229・isComposing=true で配る */
async function pressWhileComposing(cdp, key, code) {
  await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: 229 });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: 229 });
}

/** @param {import('@playwright/test').Page} page @param {string} text */
async function startComposition(page, text) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
  return cdp;
}

/** @param {import('@playwright/test').Page} page */
const watchKeys = (page) => page.evaluate(() => {
  window.__imeKeys = [];
  document.addEventListener('keydown', (e) => window.__imeKeys.push([e.key, e.isComposing, e.keyCode]), true);
});

/** @param {import('@playwright/test').Worker} sw */
const recordedCount = (sw) => sw.evaluate(async (lv) => {
  const bag = await chrome.storage.local.get(null);
  const len = (v) => (Array.isArray(v) ? v.length : 0);
  const seqs = bag[`nls_cchunk_index_${lv}`]?.seqs;
  const body = Array.isArray(seqs) ? seqs.reduce((n, s) => n + len(bag[`nls_cchunk_${lv}_${s}`]), 0) : len(bag[`nls_comments_${lv}`]);
  return body + len(bag[`nls_ctail_${lv}`]);
}, LIVE_ID);

test.describe('日本語入力の変換中', () => {
  test('変換を取り消す Esc では、盛り上げの一覧も入力欄のフォーカスもそのまま', async ({ context }) => {
    const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker', { timeout: 60_000 }));
    await sw.evaluate(() => chrome.storage.local.set({ nls_recording_enabled: true }));
    const watch = await context.newPage();
    await watch.goto(MOCK_WATCH, { waitUntil: 'load' });
    const popup = await context.newPage();
    await popup.goto(sw.url().replace(/\/[^/]*$/, '/popup.html?inline=1&dock=sidepanel'));
    await dismissExtensionUsageTermsGate(popup);
    await focusMockWatchThenReloadPopup(watch, popup);
    await popup.bringToFront();
    const palette = popup.locator('#cheerPalette');
    const input = popup.locator('#commentInput');
    await popup.locator('#cheerToggleBtn').click();
    await expect(palette).toBeVisible();
    await input.focus();
    await watchKeys(popup);
    const cdp = await startComposition(popup, 'わこつ');
    await pressWhileComposing(cdp, 'Escape', 'Escape');
    expect(await popup.evaluate(() => window.__imeKeys)).toEqual([['Escape', true, 229]]);
    await expect(palette).toBeVisible();
    await expect(input).toBeFocused();
    // 変換が終わったあとの Esc では、今までどおり一覧が閉じる
    await cdp.send('Input.imeSetComposition', { text: '', selectionStart: 0, selectionEnd: 0 });
    await popup.keyboard.press('Escape');
    await expect(palette).toBeHidden();
  });

  test('コメント欄で変換キーと候補選びを続けても、流れてくるコメントの記録が増える', async ({ context }) => {
    const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker', { timeout: 60_000 }));
    await sw.evaluate(() => chrome.storage.local.set({ nls_recording_enabled: true }));
    const watch = await context.newPage();
    await watch.goto(MOCK_WATCH, { waitUntil: 'load' });
    await expect.poll(() => recordedCount(sw), { timeout: 60_000 }).toBeGreaterThanOrEqual(25);
    const before = await recordedCount(sw);
    await watch.locator('#e2e-comment-form textarea, #e2e-comment-form input').first().focus();
    const cdp = await startComposition(watch, 'かんじ');
    for (let i = 0; i < 20; i += 1) {
      if (i < 5) {
        await watch.evaluate((n) => {
          const rows = document.querySelectorAll('.table-row');
          const last = rows[rows.length - 1];
          const next = last.cloneNode(true);
          next.querySelector('.comment-number').textContent = String(900 + n);
          next.querySelector('.comment-text').textContent = `変換中に流れたコメント${n}`;
          last.after(next);
        }, i);
      }
      await pressWhileComposing(cdp, i % 2 ? 'ArrowDown' : ' ', i % 2 ? 'ArrowDown' : 'Space');
      await watch.waitForTimeout(250);
    }
    // 変換はまだ続いている(キーの連打をやめる前に数える)
    expect(await recordedCount(sw)).toBeGreaterThanOrEqual(before + 5);
  });
});
