import { test, expect, dismissExtensionUsageTermsGate } from './fixtures.js';

/*
 * 横付きを選んでも、視聴ページの幅が約1100px 未満だと「下」に出る。
 * その理由を詳細設定の「位置」の中に出し、広げたら消えることを確かめる。
 * 文そのものは inlinePlacementNarrowHint.test.js。
 */

const KEY_PLACEMENT = 'nls_inline_panel_placement';

async function swOf(context) {
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  return sw;
}

test('インライン狭ウィンドウで横付き保存時: 降格ヒントが出て、広げると消える', async ({
  context
}) => {
  const sw = await swOf(context);
  const extensionId = new URL(sw.url()).hostname;

  // 保存値を横付きにしておく。
  await sw.evaluate(async (k) => {
    await chrome.storage.local.set({ [k]: 'beside' });
  }, KEY_PLACEMENT);

  const popup = await context.newPage();
  // 狭幅 < 1100px。INLINE_MODE なので window.innerWidth=視聴ページ幅扱い → beside は below に降格。
  await popup.setViewportSize({ width: 1000, height: 720 });
  await popup.goto(`chrome-extension://${extensionId}/popup.html?inline=1`, {
    waitUntil: 'domcontentloaded',
    timeout: 60_000
  });
  await dismissExtensionUsageTermsGate(popup);
  await popup.waitForTimeout(800);

  await popup.evaluate(() => {
    document.getElementById('nlPopupSettings').open = true;
  });
  const hint = popup.locator('#nlPlacementNarrowHint');
  await expect(hint).toBeVisible();
  await expect(hint).toContainText('1100px');

  // 保存値は横付きのまま(選んだものは変えない)。
  await expect(popup.locator('#inlinePanelPlacementBeside')).toBeChecked();

  await popup.setViewportSize({ width: 1300, height: 720 });
  await expect(hint).toBeHidden();
});
