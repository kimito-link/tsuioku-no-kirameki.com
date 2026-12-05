/**
 * 読み上げの聞き分け(2026-12-05): 会場で席のアイコンを押すと開く発言パネルに「この人の読み上げ ふつう/読まない/先に読む」が出て、
 * 押すと保存される(会場・コメビュ・スマホの声はこの保存値を見る)ことを【実ブラウザで】確かめる。
 */
import { test, expect } from './fixtures.js';

const LV = 'lv348888888';
const KEY = 'nls_voice_person_modes_v1';

test('発言パネル: この人の読み上げを「先に読む」「読まない」に変えると保存され、ボタンの見た目も変わる', async ({ context }) => {
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  const extensionId = new URL(sw.url()).hostname;
  const now = Date.now();
  const people = [['10000001', 'たろう'], ['10000002', 'はなこ'], ['10000003', 'じろう']];
  const rows = Array.from({ length: 9 }, (_, i) => ({
    id: `c${i + 1}`, no: i + 1, commentNo: i + 1, text: `こんにちは${i}`,
    userId: people[i % 3][0], nickname: people[i % 3][1], liveId: LV, capturedAt: now - 60_000 + i * 1000
  }));
  await sw.evaluate(async ({ k, rows }) => { await chrome.storage.local.set({ [k]: rows }); }, { k: `nls_comments_${LV}`, rows });

  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`chrome-extension://${extensionId}/venue.html?lv=${LV}`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.locator('.nl-story-userlane-cell', { hasText: 'たろう' }).first().click({ timeout: 30_000 });
  const control = page.locator('.nlsb-speech-panel .nlsb-voice-person');
  await expect(control).toBeVisible();
  await expect(control.locator('.is-on')).toHaveText('ふつう');

  await control.locator('[data-voice-person-mode="first"]').click();
  await expect(page.locator('.nlsb-speech-panel .nlsb-voice-person .is-on')).toHaveText('先に読む');
  await expect.poll(async () => (await sw.evaluate((k) => chrome.storage.local.get(k), KEY))[KEY]?.['u:10000001']?.mode).toBe('first');

  await page.locator('.nlsb-speech-panel [data-voice-person-mode="mute"]').click();
  await expect.poll(async () => (await sw.evaluate((k) => chrome.storage.local.get(k), KEY))[KEY]?.['u:10000001']?.mode).toBe('mute');

  await page.locator('.nlsb-speech-panel [data-voice-person-mode="normal"]').click();
  await expect.poll(async () => (await sw.evaluate((k) => chrome.storage.local.get(k), KEY))[KEY]).toEqual({});
});
