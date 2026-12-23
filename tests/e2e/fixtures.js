// fixtures.js — e2e テスト共通の土台(拡張をロードした Chromium 起動・test/expect の再エクスポート)。
import { test as base, chromium, expect } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expectOwnUiKeptFromTranslate } from './pageTranslateGuard.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extensionPath = path.resolve(__dirname, '../../extension');

/**
 * 拡張を読み込んだ persistent context を起動する。
 * `viewport` を渡さない既定では Playwright が 1280×720 を全ページに強制する。
 * 別ウィンドウ popup の外形を測るテストでは、それが窓の幅と争い、
 * chrome.windows 上の幅が 1288（1280+枠）になることがある。
 * そのときは viewport: null で実窓サイズを使う（testWithRealWindow）。
 * `offline` は、拡張の中と手元以外の名前を引けなくする。`context.route` は新しいタブの最初の通信に間に合わないことがあり、
 * その1回だけ本物のサイトに出てしまう(YouTube が自動アクセスの確認ページへ飛ばして赤になった)。
 * @param {{ viewport?: import('@playwright/test').ViewportSize | null, offline?: boolean }} [opts]
 */
async function launchExtensionContext(opts = {}) {
  /** @type {Parameters<typeof chromium.launchPersistentContext>[1]} */
  const launchOpts = {
    channel: 'chromium',
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
      ...(opts.offline ? ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1', '--no-proxy-server'] : [])
    ]
  };
  if (Object.prototype.hasOwnProperty.call(opts, 'viewport')) {
    launchOpts.viewport = opts.viewport;
  }
  return chromium.launchPersistentContext('', launchOpts);
}

export const test = base.extend({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixture API
  context: async ({}, use, testInfo) => {
    const context = await launchExtensionContext();
    try {
      await use(context);
      if (testInfo.status === testInfo.expectedStatus) await expectOwnUiKeptFromTranslate(context);
    } finally {
      await context.close();
    }
  }
});

/** 本物のサイトに絶対に出ないテスト用(リンクの行き先を確かめるもの)。 */
export const testOffline = base.extend({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixture API
  context: async ({}, use) => {
    const context = await launchExtensionContext({ offline: true });
    try {
      await use(context);
    } finally {
      await context.close();
    }
  }
});

/** 別ウィンドウの外形を測るテスト用。Playwright の既定 viewport を掛けない。 */
export const testWithRealWindow = base.extend({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixture API
  context: async ({}, use, testInfo) => {
    const context = await launchExtensionContext({ viewport: null });
    try {
      await use(context);
      if (testInfo.status === testInfo.expectedStatus) await expectOwnUiKeptFromTranslate(context);
    } finally {
      await context.close();
    }
  }
});

/*
 * 0.1.6 以降、視聴ページの自動表示は opt-in（既定 OFF）に変更された
 * （`nls_inline_panel_autoshow_enabled` / 変更コミット 8fc59ce 参照）。
 * 既定 OFF のままだと「ツールバーを押す前はパネルが出ない」挙動になり、
 * 既存 E2E の大多数（inline-panel-align / extension-interaction のモック watch 経由）が
 * そもそも #nls-inline-popup-host を得られなくなる。
 *
 * E2E では「autoshow を ON にしたユーザー」を前提にしたいので、
 * 必要なスペックが呼び出す共通ヘルパとして用意する。
 * （本番既定を OFF に保ったまま、テスト側だけで opt-in する）
 */
const KEY_INLINE_PANEL_AUTOSHOW = 'nls_inline_panel_autoshow_enabled';

/**
 * 拡張の service worker 経由で autoshow フラグを true に書き込む。
 * service worker が起動するまで最大 60 秒待つ（persistentContext 起動直後対策）。
 * @param {import('@playwright/test').BrowserContext} context
 */
export async function enableInlinePanelAutoshow(context) {
  const pickExt = () =>
    context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  const deadline = Date.now() + 60_000;
  let sw = pickExt();
  while (!sw && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 100));
    sw = pickExt();
  }
  if (!sw) throw new Error('extension service worker not found');
  await waitExtensionStorageReady(sw);
  await sw.evaluate(async (key) => {
    await chrome.storage.local.set({ [key]: true });
  }, KEY_INLINE_PANEL_AUTOSHOW);
}

/**
 * 起動直後の service worker は chrome.storage がまだ生えていないことがある
 * (evaluate が "reading 'local'" で落ちる・高負荷時に数%)。生えるまで短く待つ。
 * @param {import('@playwright/test').Worker} sw
 */
export async function waitExtensionStorageReady(sw) {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const ready = await sw.evaluate(() => typeof chrome !== 'undefined' && !!chrome.storage?.local).catch(() => false);
    if (ready) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('extension service worker storage not ready');
}

/**
 * 利用条件ゲート廃止後も、JS で data 属性が付くまで短く待つ（E2E 安定用）
 * @param {import('@playwright/test').Page | import('@playwright/test').FrameLocator} popup
 */
export async function dismissExtensionUsageTermsGate(popup) {
  await expect(popup.locator('html')).toHaveAttribute('data-nl-usage-terms-ack', '1', {
    timeout: 15_000
  });
}

/**
 * 視聴タブの有無にかかわらず、ポップアップ本体の描画を待つ。
 * @param {import('@playwright/test').Page} popup
 */
export async function waitForPopupContentPainted(popup, timeout = 15_000) {
  await expect(popup.locator('html')).toHaveAttribute('data-nl-popup-content-painted', '1', {
    timeout
  });
}

/**
 * standalone で `popup.html` を開くと、そのタブがアクティブになり
 * `pickWatchUrlFromMultipleSources` が拡張 URL 扱い → `nl-empty-state` が付き
 * `.nl-comment-compose` が CSS で隠れる。mock watch タブを前面にしてから
 * popup を reload し、watch を解決したペイントに合わせる（E2E 安定化）。
 * @param {import('@playwright/test').Page} watch
 * @param {import('@playwright/test').Page} popup
 */
export async function focusMockWatchThenReloadPopup(watch, popup) {
  await watch.bringToFront();
  await popup.reload({ waitUntil: 'domcontentloaded', timeout: 60_000 });
}

/**
 * standalone window(別ウィンドウ)文脈を e2e で再現するため、popup.html の
 * `<html>` に `nl-popup-window` クラスを goto/reload の**都度**自動付与する。
 *
 * ★ popup.evaluate() での後付けは使えない: popup-entry.js は
 *   `initPopup()` をモジュールトップレベルで同期的に即時実行するため
 *   （`document.readyState !== 'loading'` なら即呼び出し）、
 *   `reload({ waitUntil: 'domcontentloaded' })` の Promise が resolve した時点で
 *   既に `wireSupportTimelineOpenPersistence()` の `isStandaloneWindow` 判定
 *   （class の有無を見る）が完了しており、後から evaluate で class を足しても
 *   間に合わない（実測で `details.open` が false に固定される事故を確認済み）。
 * ★ `page.addInitScript()` 単体も不可: このコールバックは `document.documentElement`
 *   （`<html>`）が生成される**前**（`document-start` 相当）に走るため、
 *   `document.documentElement` は null で `classList.add` が失敗する（実測確認済み）。
 *   `<html>` の出現を `MutationObserver` で待ってから付与することで、
 *   goto 直後・reload 直後のどちらでも安定して効く。
 * @param {import('@playwright/test').Page} popup
 */
export async function applyStandaloneWindowClass(popup) {
  await popup.addInitScript(() => {
    function tryAdd() {
      if (document.documentElement) {
        document.documentElement.classList.add('nl-popup-window');
        return true;
      }
      return false;
    }
    if (!tryAdd()) {
      new MutationObserver((_, obs) => {
        if (tryAdd()) obs.disconnect();
      }).observe(document, { childList: true, subtree: true });
    }
  });
}

/**
 * 記録 ON/OFF などが `#nlPopupSettings` 内にある場合に、折りたたみを開く。
 * @param {import('@playwright/test').Page | import('@playwright/test').FrameLocator} pageOrFrame
 */
export async function openNlPopupSettings(pageOrFrame) {
  const details = pageOrFrame.locator('#nlPopupSettings');
  await expect(details).toBeAttached();
  if (!(await details.evaluate((el) => el.open))) {
    await details.locator('summary').click();
  }
  await expect(details).toHaveJSProperty('open', true);
}

export { expect };
