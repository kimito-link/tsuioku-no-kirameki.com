/**
 * 2026-12-08 場の空気の設定2つ(りんく「ユーザー選択型がいい」)の実拡張検証。
 *   既定: 軽い辛口もネガティブに数える=ON・ネガティブ寄りの人を出す=OFF。切り替えると storage に保存され、開き直しで戻る。
 */
import { test, expect, dismissExtensionUsageTermsGate, openNlPopupSettings } from './fixtures.js';

const KEYS = ['nls_mood_light_negative_v1', 'nls_mood_show_negative_people_v1'];

async function extensionIdFromContext(context) {
  let sw = context.serviceWorkers()[0];
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  return new URL(sw.url()).hostname;
}

const readPrefs = (context) => context.serviceWorkers()[0].evaluate((keys) => chrome.storage.local.get(keys), KEYS);

async function openSettings(context, id) {
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${id}/popup.html`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await dismissExtensionUsageTermsGate(popup);
  await openNlPopupSettings(popup);
  return popup;
}

test('場の空気の設定: 既定値・保存・開き直しで復元', async ({ context }) => {
  const id = await extensionIdFromContext(context);
  const popup = await openSettings(context, id);
  const light = popup.locator('#moodLightNegative');
  const people = popup.locator('#moodShowNegativePeople');
  await light.scrollIntoViewIfNeeded();
  await expect(light).toBeVisible();
  await expect(light).toBeChecked();
  await expect(people).not.toBeChecked();
  if (process.env.MOOD_PREFS_SHOT) await popup.locator('.nl-mood-prefs').screenshot({ path: process.env.MOOD_PREFS_SHOT });

  await light.uncheck();
  await people.check();
  await expect.poll(() => readPrefs(context), { timeout: 5_000 }).toEqual({ [KEYS[0]]: false, [KEYS[1]]: true });

  const popup2 = await openSettings(context, id);
  await expect(popup2.locator('#moodLightNegative')).not.toBeChecked();
  await expect(popup2.locator('#moodShowNegativePeople')).toBeChecked();
});
