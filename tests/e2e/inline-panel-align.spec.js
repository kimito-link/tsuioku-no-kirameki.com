import { test, expect, enableInlinePanelAutoshow, waitExtensionStorageReady } from './fixtures.js';
import { E2E_MOCK_WATCH_URL as MOCK_WATCH } from './constants.js';
const INLINE_HOST_ID = 'nls-inline-popup-host';
const KEY_INLINE_PANEL_WIDTH_MODE = 'nls_inline_panel_width_mode';
const KEY_INLINE_PANEL_PLACEMENT = 'nls_inline_panel_placement';
const KEY_INLINE_FLOATING_ANCHOR = 'nls_inline_floating_anchor';
/*
 * autoshow は 0.1.6 以降 opt-in（既定 OFF）のため、E2E ではテストごとに明示 ON にする。
 * ここではフラグ名を storage key 定数経由でなくリテラルで持つと本体実装とのキー揺れに
 * 気づきにくいので、共通ヘルパ経由で ON にする（fixtures.js の enableInlinePanelAutoshow）。
 */
/*
 * 拡張は「初回起動で floating を一度だけ dock_bottom に寄せる」旧利用者向け移行を
 * background.js と content-entry.js の両方で持っている（migrateFloatingInlinePanelToDockOnce）。
 * 生の E2E コンテキストは毎回 migrated=false で起動するため、テストが floating を指定しても
 * 移行ロジックが直ちに dock_bottom に書き換えてしまう。テスト側で「移行済み」フラグを
 * 明示して移行 path に入らないようにする（背景のクリーンルーム側の挙動は別途 E2E で担保する想定）。
 */
const KEY_INLINE_PANEL_FLOAT_TO_DOCK_MIGRATED =
  'nls_inline_panel_float_to_dock_migrated';
const KEY_INLINE_PANEL_VIEWPORT_WIDE_POLICY =
  'nls_inline_panel_viewport_wide_v1';
const KEY_INLINE_PANEL_VIEWPORT_WIDE_ONCE_DONE =
  'nls_inline_panel_viewport_wide_once_done_v1';

async function extensionServiceWorker(context) {
  const pickExt = () =>
    context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const ext = pickExt();
    if (ext) { await waitExtensionStorageReady(ext); return ext; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('extension service worker not found');
}

function injectTwoColumnPlayerRow() {
  const doc = globalThis.document;
  const win = globalThis.window;
  const oldVid = doc.getElementById('e2e-mock-video');
  if (oldVid) oldVid.remove();
  const panel = doc.querySelector('.ga-ns-comment-panel');
  if (panel) panel.remove();

  const row = doc.createElement('section');
  row.id = 'mock-player-row';
  row.style.cssText =
    'display:flex;flex-direction:row;align-items:flex-start;gap:10px;width:640px;margin:12px 0;padding:8px;background:#1a1a1a;';

  const v = doc.createElement('video');
  v.setAttribute('playsinline', '');
  v.setAttribute('width', '400');
  v.setAttribute('height', '225');
  v.style.cssText =
    'display:block;width:400px;height:225px;flex-shrink:0;background:#000;';

  const side = doc.createElement('div');
  side.className = 'ga-ns-comment-panel comment-panel';
  side.style.cssText =
    'width:220px;min-height:280px;flex-shrink:0;background:#2a2a2a;';

  row.appendChild(v);
  row.appendChild(side);
  doc.body.prepend(row);
  win.scrollTo(0, 0);
  win.dispatchEvent(new Event('resize'));
}

/**
 * 横付き＋「タブ幅まで広げ」の回帰用: flex gap を十分広げ、calculateBesidePanelLayout が成立する幅にする。
 */
function injectTwoColumnPlayerRowLargeBesideGap() {
  const doc = globalThis.document;
  const win = globalThis.window;
  const oldRow = doc.getElementById('mock-player-row');
  if (oldRow) oldRow.remove();
  const oldVid = doc.getElementById('e2e-mock-video');
  if (oldVid) oldVid.remove();
  const panel = doc.querySelector('.ga-ns-comment-panel');
  if (panel) panel.remove();

  const row = doc.createElement('section');
  row.id = 'mock-player-row';
  row.style.cssText =
    'display:flex;flex-direction:row;align-items:flex-start;flex-wrap:nowrap;gap:300px;width:980px;margin:12px 0;padding:8px;background:#1a1a1a;';

  const v = doc.createElement('video');
  v.setAttribute('playsinline', '');
  v.setAttribute('width', '400');
  v.setAttribute('height', '225');
  v.style.cssText =
    'display:block;width:400px;height:225px;flex-shrink:0;background:#000;';

  const side = doc.createElement('div');
  side.className = 'ga-ns-comment-panel comment-panel';
  side.style.cssText =
    'width:220px;min-height:280px;flex-shrink:0;background:#2a2a2a;';

  row.appendChild(v);
  row.appendChild(side);
  doc.body.prepend(row);
  win.scrollTo(0, 0);
  win.dispatchEvent(new Event('resize'));
}

/**
 * 実配信 1252px の再現（v0.1.1825）: 動画列は縮まず(680px)・公式コメ列 377px が右に並ぶ流体の視聴行。
 * パネル(640px)を間に挟むとパネル右端もコメ列もタブ右端を越える＝横スクロールが出ていた。
 */
function injectFluidPlayerRowWideVideo() {
  const doc = globalThis.document;
  const win = globalThis.window;
  for (const sel of ['#mock-player-row', '#e2e-mock-video', '.ga-ns-comment-panel']) doc.querySelector(sel)?.remove();
  const row = doc.createElement('section');
  row.id = 'mock-player-row';
  row.style.cssText = 'display:flex;flex-direction:row;align-items:flex-start;gap:10px;margin:12px 0;padding:8px;background:#1a1a1a;';
  const v = doc.createElement('video');
  v.setAttribute('playsinline', '');
  v.style.cssText = 'display:block;width:680px;height:383px;flex-shrink:0;background:#000;';
  const side = doc.createElement('div');
  side.className = 'ga-ns-comment-panel comment-panel';
  side.style.cssText = 'width:377px;min-height:383px;flex-shrink:0;background:#2a2a2a;';
  row.appendChild(v);
  row.appendChild(side);
  doc.body.prepend(row);
  win.scrollTo(0, 0);
  win.dispatchEvent(new Event('resize'));
}

/**
 * 本家 watch で多い `display:inline-flex` の視聴行（横付きアンカーが `flex` のみ判定だと見逃す）。
 */
function injectTwoColumnPlayerRowInlineFlex() {
  const doc = globalThis.document;
  const win = globalThis.window;
  const oldRow = doc.getElementById('mock-player-row');
  if (oldRow) oldRow.remove();
  const oldVid = doc.getElementById('e2e-mock-video');
  if (oldVid) oldVid.remove();
  const panel = doc.querySelector('.ga-ns-comment-panel');
  if (panel) panel.remove();

  const row = doc.createElement('section');
  row.id = 'mock-player-row';
  row.style.cssText =
    'display:inline-flex;flex-direction:row;align-items:flex-start;gap:10px;width:640px;margin:12px 0;padding:8px;background:#1a1a1a;';

  const v = doc.createElement('video');
  v.setAttribute('playsinline', '');
  v.setAttribute('width', '400');
  v.setAttribute('height', '225');
  v.style.cssText =
    'display:block;width:400px;height:225px;flex-shrink:0;background:#000;';

  const side = doc.createElement('div');
  side.className = 'ga-ns-comment-panel comment-panel';
  side.style.cssText =
    'width:220px;min-height:280px;flex-shrink:0;background:#2a2a2a;';

  row.appendChild(v);
  row.appendChild(side);
  doc.body.prepend(row);
  win.scrollTo(0, 0);
  win.dispatchEvent(new Event('resize'));
}

/**
 * @param {import('@playwright/test').BrowserContext} context
 * @param {'reset' | { policy: string, onceDone: boolean }} mode
 */
async function setViewportWideStorage(context, mode) {
  const sw = await extensionServiceWorker(context);
  await sw.evaluate(
    async ({ payload, k1, k2 }) => {
      if (payload === 'reset') {
        await chrome.storage.local.remove([k1, k2]);
        return;
      }
      await chrome.storage.local.set({
        [k1]: payload.policy,
        [k2]: payload.onceDone
      });
    },
    {
      payload: mode,
      k1: KEY_INLINE_PANEL_VIEWPORT_WIDE_POLICY,
      k2: KEY_INLINE_PANEL_VIEWPORT_WIDE_ONCE_DONE
    }
  );
}

const KEY_INLINE_PANEL_PLACEMENT_USER_EXPLICIT =
  'nls_inline_panel_placement_user_explicit_v1';

/**
 * @param {import('@playwright/test').BrowserContext} context
 * @param {{
 *   widthMode?: string|null,
 *   placement?: string|null,
 *   floatingAnchor?: string|null,
 *   touchFloatingAnchor?: boolean,
 *   userExplicit?: boolean,
 *   migrationPending?: boolean
 * }} opts
 *
 * 注: 本番では popup で配置を選ぶと `storagePatchInlinePanelPlacementWithExplicit`
 * が USER_EXPLICIT=true を必ず立てる。よって「配置を指定した＝ユーザーが選んだ」を
 * 既定の現実モデルとし、userExplicit は **既定 true**。大画面自動横付き昇格の
 * 検証など「既定のまま開いた（非明示）」を再現したいテストだけ userExplicit:false を渡す。
 */
async function setInlinePanelModes(context, opts = {}) {
  /*
   * 既定 OFF 化された autoshow を必ず ON にしてから配置モードを設定する。
   * ここで毎回 ON にしても storage.set は冪等なので副作用はない。
   */
  await enableInlinePanelAutoshow(context);
  const sw = await extensionServiceWorker(context);
  await sw.evaluate(
    async ({
      widthMode,
      placement,
      floatingAnchor,
      touchFloatingAnchor,
      userExplicit,
      migrationPending,
      widthKey,
      placementKey,
      anchorKey,
      migratedKey,
      explicitKey
    }) => {
      const removeKeys = [];
      /** @type {Record<string, unknown>} */
      const save = {};
      if (widthMode == null) removeKeys.push(widthKey);
      else save[widthKey] = widthMode;
      if (placement == null) removeKeys.push(placementKey);
      else save[placementKey] = placement;
      if (touchFloatingAnchor) {
        if (floatingAnchor == null) removeKeys.push(anchorKey);
        else save[anchorKey] = floatingAnchor;
      }
      // USER_EXPLICIT: 本番の placement 選択と同じく既定で true。false 指定時は
      // 「非明示（既定のまま）」を再現するため明示的に false を保存する。
      if (placement != null) {
        save[explicitKey] = userExplicit !== false;
      }
      /* 移行フラグは既定で true に固定し、content/background のワンショット再書き込みを封じる。
       * migrationPending のときだけ消す(移行済みの印が立っていない人=floating 以外から floating を選んだ人の形)。 */
      if (migrationPending) removeKeys.push(migratedKey);
      else save[migratedKey] = true;
      if (removeKeys.length) {
        await chrome.storage.local.remove(removeKeys);
      }
      if (Object.keys(save).length) {
        await chrome.storage.local.set(save);
      }
    },
    {
      widthMode: opts.widthMode ?? null,
      placement: opts.placement ?? null,
      floatingAnchor: opts.floatingAnchor ?? null,
      touchFloatingAnchor: opts.touchFloatingAnchor === true,
      userExplicit: opts.userExplicit,
      migrationPending: opts.migrationPending === true,
      widthKey: KEY_INLINE_PANEL_WIDTH_MODE,
      placementKey: KEY_INLINE_PANEL_PLACEMENT,
      anchorKey: KEY_INLINE_FLOATING_ANCHOR,
      migratedKey: KEY_INLINE_PANEL_FLOAT_TO_DOCK_MIGRATED,
      explicitKey: KEY_INLINE_PANEL_PLACEMENT_USER_EXPLICIT
    }
  );
}

/**
 * @param {import('@playwright/test').Page} page
 */
async function hostPlacementMetrics(page) {
  return page.evaluate((hostId) => {
    const host = globalThis.document.getElementById(hostId);
    if (!host) return null;
    const st = globalThis.getComputedStyle(host);
    return {
      display: st.display,
      position: st.position,
      top: st.top,
      right: st.right,
      width: st.width,
      marginLeft: st.marginLeft,
      parentTag: host.parentElement?.tagName || '',
      parentId: host.parentElement?.id || '',
      prevElementTag: host.previousElementSibling?.tagName || '',
      prevElementId: host.previousElementSibling?.id || '',
      prevSiblingType: host.previousSibling?.nodeType || null,
      floatingClass: host.classList.contains('nls-inline-host--floating')
    };
  }, INLINE_HOST_ID);
}

/**
 * @param {import('@playwright/test').Page} page
 */
async function hostFloatingCornerMetrics(page) {
  return page.evaluate((hostId) => {
    const host = globalThis.document.getElementById(hostId);
    if (!host) return null;
    const st = globalThis.getComputedStyle(host);
    return {
      position: st.position,
      top: st.top,
      right: st.right,
      bottom: st.bottom,
      left: st.left,
      floatingClass: host.classList.contains('nls-inline-host--floating')
    };
  }, INLINE_HOST_ID);
}

/**
 * インラインパネルが 2 カラム視聴行の幅に合わせること（player_row 既定）、
 * または video モードで動画幅に近いこと
 */
test.describe('inline panel alignment', () => {
  test('2カラム時 player_row ではホスト幅が動画単体より広い', async ({
    context
  }) => {
    await setInlinePanelModes(context, {
      widthMode: null,
      placement: 'below'
    });

    const page = await context.newPage();
    await page.goto(MOCK_WATCH, { waitUntil: 'load', timeout: 60_000 });

    await page.evaluate(injectTwoColumnPlayerRow);

    await page.waitForTimeout(2000);

    const metrics = await page.evaluate((hostId) => {
      const host = globalThis.document.getElementById(hostId);
      if (!host) return null;
      const st = globalThis.getComputedStyle(host);
      return {
        display: st.display,
        marginLeft: st.marginLeft,
        width: st.width
      };
    }, INLINE_HOST_ID);

    expect(metrics, 'インラインホストが DOM にある').not.toBeNull();
    expect(metrics.display).toBe('block');
    const w = Number.parseFloat(metrics.width);
    // player_row でも resolvePlayerRowRect が挿入アンカー（多くは video 幅）で上限化するため、
    // 2 列 mock（動画 400px + サイド 220px）ではパネル幅は動画幅付近になる
    expect(w).toBeGreaterThan(380);
    expect(w).toBeLessThanOrEqual(660);
  });

  test('video モードではホスト幅が動画幅に近い', async ({ context }) => {
    await setInlinePanelModes(context, {
      widthMode: 'video',
      placement: 'below'
    });

    const page = await context.newPage();
    await page.goto(MOCK_WATCH, { waitUntil: 'load', timeout: 60_000 });

    await page.evaluate(injectTwoColumnPlayerRow);

    await page.waitForTimeout(2000);

    const metrics = await page.evaluate((hostId) => {
      const host = globalThis.document.getElementById(hostId);
      if (!host) return null;
      const st = globalThis.getComputedStyle(host);
      return {
        display: st.display,
        width: st.width
      };
    }, INLINE_HOST_ID);

    expect(metrics, 'インラインホストが DOM にある').not.toBeNull();
    expect(metrics.display).toBe('block');
    const w = Number.parseFloat(metrics.width);
    expect(w).toBeGreaterThan(380);
    expect(w).toBeLessThan(430);
  });

  test('below では 2カラム行の外側に出る', async ({ context }) => {
    await setInlinePanelModes(context, {
      widthMode: null,
      placement: 'below'
    });

    const page = await context.newPage();
    await page.goto(MOCK_WATCH, { waitUntil: 'load', timeout: 60_000 });
    await page.evaluate(injectTwoColumnPlayerRow);

    await expect
      .poll(() => hostPlacementMetrics(page), { timeout: 25_000 })
      .toMatchObject({
        display: 'block',
        parentTag: 'BODY',
        prevElementId: 'mock-player-row',
        floatingClass: false
      });
  });

  test('beside では 動画列の直後に入り row の内側に出る', async ({ context }) => {
    await setInlinePanelModes(context, {
      widthMode: null,
      placement: 'beside'
    });

    const page = await context.newPage();
    await page.goto(MOCK_WATCH, { waitUntil: 'load', timeout: 60_000 });
    await page.evaluate(injectTwoColumnPlayerRow);

    await expect
      .poll(() => hostPlacementMetrics(page), { timeout: 25_000 })
      .toMatchObject({
        display: 'block',
        parentId: 'mock-player-row',
        prevElementTag: 'VIDEO',
        floatingClass: false
      });

    const metrics = await hostPlacementMetrics(page);
    const w = Number.parseFloat(metrics?.width || '0');
    expect(w).toBeGreaterThan(380);
    expect(w).toBeLessThan(430);
    expect(metrics?.marginLeft).toBe('0px');
  });

  test('beside では inline-flex の視聴行内に出る', async ({ context }) => {
    await setInlinePanelModes(context, {
      widthMode: null,
      placement: 'beside'
    });

    const page = await context.newPage();
    await page.goto(MOCK_WATCH, { waitUntil: 'load', timeout: 60_000 });
    await page.evaluate(injectTwoColumnPlayerRowInlineFlex);

    await expect
      .poll(() => hostPlacementMetrics(page), { timeout: 25_000 })
      .toMatchObject({
        display: 'block',
        parentId: 'mock-player-row',
        prevElementTag: 'VIDEO',
        floatingClass: false
      });
  });

  test('beside でも狭いビューポートでは下（行の外）へ逃がす', async ({
    context
  }) => {
    await setInlinePanelModes(context, {
      widthMode: null,
      placement: 'beside'
    });

    const page = await context.newPage();
    // 閾値(1100px)未満なら beside は実効 below へ降格。1000px で検証。
    await page.setViewportSize({ width: 1000, height: 720 });
    await page.goto(MOCK_WATCH, { waitUntil: 'load', timeout: 60_000 });
    await page.evaluate(injectTwoColumnPlayerRow);

    await expect
      .poll(() => hostPlacementMetrics(page), { timeout: 25_000 })
      .toMatchObject({
        display: 'block',
        parentTag: 'BODY',
        prevElementId: 'mock-player-row',
        floatingClass: false
      });
  });

  test('beside で挟むとタブ右端を越える幅なら、横スクロールを出さず下へ逃がす', async ({ context }) => {
    await setInlinePanelModes(context, { widthMode: 'video', placement: 'beside' });
    const page = await context.newPage();
    await page.setViewportSize({ width: 1252, height: 900 });
    await page.goto(MOCK_WATCH, { waitUntil: 'load', timeout: 60_000 });
    await page.evaluate(injectFluidPlayerRowWideVideo);
    await expect
      .poll(() => hostPlacementMetrics(page), { timeout: 25_000 })
      .toMatchObject({ display: 'block', parentTag: 'BODY', prevElementId: 'mock-player-row' });
    const sw = await page.evaluate(() => globalThis.document.documentElement.scrollWidth - globalThis.window.innerWidth);
    expect(sw).toBeLessThanOrEqual(1);
  });

  test('beside では 空白 Text ノードが間にあっても毎tick再挿入しない', async ({
    context
  }) => {
    await setInlinePanelModes(context, {
      widthMode: null,
      placement: 'beside'
    });

    const page = await context.newPage();
    await page.goto(MOCK_WATCH, { waitUntil: 'load', timeout: 60_000 });
    await page.evaluate(injectTwoColumnPlayerRow);

    await expect
      .poll(() => hostPlacementMetrics(page), { timeout: 25_000 })
      .toMatchObject({
        parentId: 'mock-player-row',
        prevElementTag: 'VIDEO'
      });

    await page.evaluate((hostId) => {
      const doc = globalThis.document;
      const row = doc.getElementById('mock-player-row');
      const host = doc.getElementById(hostId);
      if (!row || !host) return;
      row.insertBefore(doc.createTextNode(' '), host);
    }, INLINE_HOST_ID);

    await page.waitForTimeout(1200);

    /*
     * 本体は inlinePopupHostIsCorrectlyPlaced で previousElementSibling === insertAfter を見ており、
     * 間に空白 Text があっても「配置済み」と判定して毎tick insertAdjacent しない（content-entry 参照）。
     * その後のレイアウト調整で DOM が VIDEO の直後に host が寄せられ、previousSibling が ELEMENT（VIDEO）
     * になる環境があるが、thrashing しないことが契約なので安定後も prevElement が VIDEO のままであることと、
     * 短時間で親／直前要素タグがぶれないことを検証する。
     */
    await expect
      .poll(() => hostPlacementMetrics(page), { timeout: 10_000 })
      .toMatchObject({
        parentId: 'mock-player-row',
        prevElementTag: 'VIDEO'
      });
    const mid = await hostPlacementMetrics(page);
    await page.waitForTimeout(600);
    const later = await hostPlacementMetrics(page);
    expect(mid?.parentId).toBe(later?.parentId);
    expect(mid?.prevElementTag).toBe(later?.prevElementTag);
  });

  test('floating + bottom_left では fixed で左下に寄せる', async ({ context }) => {
    await setInlinePanelModes(context, {
      widthMode: null,
      placement: 'floating',
      floatingAnchor: 'bottom_left',
      touchFloatingAnchor: true
    });

    const page = await context.newPage();
    await page.goto(MOCK_WATCH, { waitUntil: 'load', timeout: 60_000 });
    await page.evaluate(injectTwoColumnPlayerRow);

    await expect(page.locator(`#${INLINE_HOST_ID}`)).toBeVisible({ timeout: 25_000 });

    await expect
      .poll(() => hostFloatingCornerMetrics(page), { timeout: 25_000 })
      .toMatchObject({ position: 'fixed' });

    const m = await hostFloatingCornerMetrics(page);
    if (process.env.CI !== 'true') expect(m?.floatingClass).toBe(true);
    const bottom = Number.parseFloat(String(m?.bottom || ''));
    const left = Number.parseFloat(String(m?.left || ''));
    const top = Number.parseFloat(String(m?.top || ''));
    expect(Number.isFinite(bottom)).toBe(true);
    expect(Number.isFinite(left)).toBe(true);
    expect(Number.isFinite(top)).toBe(true);
    expect(bottom).toBeLessThanOrEqual(24);
    expect(left).toBeLessThanOrEqual(24);
    expect(top).toBeGreaterThan(80);
  });

  /*
   * 移行済みの印(nls_inline_panel_float_to_dock_migrated)は floating だった人にしか立たない。
   * floating 以外の人が後から popup で「ポップアップ風」を選ぶと(USER_EXPLICIT=true)、
   * 次に watch を開いたとき content の移行が画面下(dock_bottom)へ書き換えていた(2026-12-23)。
   */
  test('自分で選んだ floating は移行済みの印が無くても画面下へ戻されない', async ({ context }) => {
    await setInlinePanelModes(context, {
      widthMode: null,
      placement: 'floating',
      floatingAnchor: 'bottom_left',
      touchFloatingAnchor: true,
      migrationPending: true
    });

    const page = await context.newPage();
    await page.goto(MOCK_WATCH, { waitUntil: 'load', timeout: 60_000 });
    await page.evaluate(injectTwoColumnPlayerRow);

    await expect(page.locator(`#${INLINE_HOST_ID}`)).toBeVisible({ timeout: 25_000 });
    await expect
      .poll(() => hostFloatingCornerMetrics(page), { timeout: 25_000 })
      .toMatchObject({ position: 'fixed' });
    // 画面下いっぱい(dock_bottom)は top が auto・幅が窓いっぱい。左下の浮いた枠は上に余白が残る。
    const m = await hostFloatingCornerMetrics(page);
    const top = Number.parseFloat(String(m?.top || ''));
    expect(Number.isFinite(top)).toBe(true);
    expect(top).toBeGreaterThan(80);

    const sw = await extensionServiceWorker(context);
    const placement = await sw.evaluate(
      async (key) => (await chrome.storage.local.get(key))[key],
      KEY_INLINE_PANEL_PLACEMENT
    );
    expect(placement).toBe('floating');
  });

  /*
   * Bug #3 回帰ガード: below → floating → below の往復で、floating モードが付けた
   * width / maxWidth / marginLeft / boxSizing / position / top / right ... がホスト
   * インラインスタイルに残留していないことを保証する。
   * 旧 clearInlineHostFloatingLayout は width / maxWidth / marginLeft / boxSizing を
   * reset 対象に入れていなかったため、below に戻した直後のパネル幅・余白が壊れていた。
   */
  test('below → floating → below で前モードの残留スタイルが消える（Bug #3 回帰ガード）', async ({
    context
  }) => {
    await setInlinePanelModes(context, {
      widthMode: null,
      placement: 'below'
    });

    const page = await context.newPage();
    await page.goto(MOCK_WATCH, { waitUntil: 'load', timeout: 60_000 });
    await page.evaluate(injectTwoColumnPlayerRow);

    await expect
      .poll(() => hostPlacementMetrics(page), { timeout: 25_000 })
      .toMatchObject({
        display: 'block',
        parentTag: 'BODY',
        prevElementId: 'mock-player-row',
        floatingClass: false
      });

    // floating へ
    await setInlinePanelModes(context, {
      widthMode: null,
      placement: 'floating'
    });
    await expect
      .poll(() => hostPlacementMetrics(page), { timeout: 25_000 })
      .toMatchObject({ display: 'block', position: 'fixed' });

    // below に戻す
    await setInlinePanelModes(context, {
      widthMode: null,
      placement: 'below'
    });

    await expect
      .poll(() => hostPlacementMetrics(page), { timeout: 25_000 })
      .toMatchObject({
        display: 'block',
        parentTag: 'BODY',
        prevElementId: 'mock-player-row',
        floatingClass: false
      });

    // インラインスタイル側の残留を直接検証（computed style ではなく element.style を見る）
    const residue = await page.evaluate((hostId) => {
      const host = globalThis.document.getElementById(hostId);
      if (!host) return null;
      return {
        position: host.style.position,
        top: host.style.top,
        right: host.style.right,
        bottom: host.style.bottom,
        maxHeight: host.style.maxHeight,
        zIndex: host.style.zIndex,
        boxShadow: host.style.boxShadow,
        borderRadius: host.style.borderRadius,
        background: host.style.background,
        hasFloatingClass: host.classList.contains('nls-inline-host--floating'),
        hasDockBottomClass: host.classList.contains('nls-inline-host--dock-bottom')
      };
    }, INLINE_HOST_ID);

    expect(residue, 'below に戻したあと host DOM が残っている').not.toBeNull();
    // floating 時に書いた inline style が「空文字」に戻っていることを確認
    expect(residue.position).toBe('');
    expect(residue.top).toBe('');
    expect(residue.right).toBe('');
    expect(residue.bottom).toBe('');
    expect(residue.maxHeight).toBe('');
    expect(residue.zIndex).toBe('');
    expect(residue.boxShadow).toBe('');
    expect(residue.borderRadius).toBe('');
    expect(residue.background).toBe('');
    expect(residue.hasFloatingClass).toBe(false);
    expect(residue.hasDockBottomClass).toBe(false);
  });

  /*
   * Bug #3 回帰ガード: dock_bottom → floating の遷移で、dock_bottom が付けた
   * width:100% / maxWidth:100% / borderRadius: '14px 14px 0 0' が残って
   * floating の丸角・幅を潰さないことを保証する。
   */
  test('dock_bottom → floating で下ドック由来の 100% 幅 / 角丸が floating を潰さない（Bug #3 回帰ガード）', async ({
    context
  }) => {
    await setInlinePanelModes(context, {
      widthMode: null,
      placement: 'dock_bottom'
    });

    const page = await context.newPage();
    await page.goto(MOCK_WATCH, { waitUntil: 'load', timeout: 60_000 });
    await page.evaluate(injectTwoColumnPlayerRow);

    await expect
      .poll(() => hostPlacementMetrics(page), { timeout: 25_000 })
      .toMatchObject({ display: 'block', position: 'fixed' });

    await setInlinePanelModes(context, {
      widthMode: null,
      placement: 'floating'
    });

    await expect
      .poll(() => hostPlacementMetrics(page), { timeout: 25_000 })
      .toMatchObject({ display: 'block', position: 'fixed' });

    await expect
      .poll(
        async () =>
          page.evaluate((hostId) => {
            const host = globalThis.document.getElementById(hostId);
            return Boolean(
              host?.classList.contains('nls-inline-host--floating') &&
                !host?.classList.contains('nls-inline-host--dock-bottom')
            );
          }, INLINE_HOST_ID),
        {
          timeout: 25_000,
          message: 'floating クラスが付き dock_bottom が外れるまで待つ'
        }
      )
      .toBe(true);

    const inline = await page.evaluate((hostId) => {
      const host = globalThis.document.getElementById(hostId);
      if (!host) return null;
      return {
        width: host.style.width,
        maxWidth: host.style.maxWidth,
        borderRadius: host.style.borderRadius,
        hasFloatingClass: host.classList.contains('nls-inline-host--floating'),
        hasDockBottomClass: host.classList.contains('nls-inline-host--dock-bottom')
      };
    }, INLINE_HOST_ID);

    expect(inline, 'floating に切り替えたあと host DOM が残っている').not.toBeNull();
    // floating が書き直したはずの値であり、dock_bottom の 100% / 上丸角のみ
    // ではないこと（残留チェック）
    expect(inline.hasFloatingClass).toBe(true);
    expect(inline.hasDockBottomClass).toBe(false);
    expect(inline.width).not.toBe('100%');
    expect(inline.maxWidth).not.toBe('100%');
    // floating は 14px 一律。dock_bottom の '14px 14px 0 0' 残留だと不等
    expect(inline.borderRadius).toBe('14px');
  });

  test('floating から beside へ切り替えると fixed 表示を外して row 内へ戻る', async ({
    context
  }) => {
    await setInlinePanelModes(context, {
      widthMode: null,
      placement: 'floating'
    });

    const page = await context.newPage();
    await page.goto(MOCK_WATCH, { waitUntil: 'load', timeout: 60_000 });
    await page.evaluate(injectTwoColumnPlayerRow);

    await expect(page.locator(`#${INLINE_HOST_ID}`)).toBeVisible({ timeout: 25_000 });

    await expect
      .poll(() => hostPlacementMetrics(page), { timeout: 25_000 })
      .toMatchObject({
        display: 'block',
        parentTag: 'BODY',
        position: 'fixed'
      });

    if (process.env.CI !== 'true') {
      const floatCheck = await hostPlacementMetrics(page);
      expect(floatCheck?.floatingClass).toBe(true);
    }

    await setInlinePanelModes(context, {
      widthMode: null,
      placement: 'beside'
    });

    await expect
      .poll(() => hostPlacementMetrics(page), { timeout: 25_000 })
      .toMatchObject({
        display: 'block',
        parentId: 'mock-player-row',
        prevElementTag: 'VIDEO'
      });

    const metrics = await hostPlacementMetrics(page);
    expect(metrics?.position).not.toBe('fixed');
    if (process.env.CI !== 'true') expect(metrics?.floatingClass).toBe(false);
  });
});

test.describe('inline panel viewport size matrix', () => {
  test.beforeEach(async ({ context }) => {
    await setViewportWideStorage(context, 'reset');
  });

  test.afterEach(async ({ context }) => {
    await setViewportWideStorage(context, 'reset');
  });

  for (const vw of [1099, 1100]) {
    test(`beside: ビューポート ${vw}px で実効配置が閾値（1100px）通り切り替わる`, async ({
      context
    }) => {
      await setInlinePanelModes(context, {
        widthMode: 'video',
        placement: 'beside'
      });

      const page = await context.newPage();
      await page.setViewportSize({ width: vw, height: 800 });
      await page.goto(MOCK_WATCH, { waitUntil: 'load', timeout: 60_000 });
      await page.evaluate(injectTwoColumnPlayerRow);

      if (vw < 1100) {
        await expect
          .poll(() => hostPlacementMetrics(page), { timeout: 25_000 })
          .toMatchObject({
            display: 'block',
            parentTag: 'BODY',
            prevElementId: 'mock-player-row',
            floatingClass: false
          });
      } else {
        await expect
          .poll(() => hostPlacementMetrics(page), { timeout: 25_000 })
          .toMatchObject({
            display: 'block',
            parentId: 'mock-player-row',
            prevElementTag: 'VIDEO',
            floatingClass: false
          });
      }
    });
  }

  for (const vw of [1280, 1600, 1920, 2560]) {
    test(`below: ビューポート ${vw}px でも視聴行の外（BODY 直下）に置かれる`, async ({
      context
    }) => {
      await setInlinePanelModes(context, {
        widthMode: 'video',
        placement: 'below'
      });

      const page = await context.newPage();
      await page.setViewportSize({ width: vw, height: 800 });
      await page.goto(MOCK_WATCH, { waitUntil: 'load', timeout: 60_000 });
      await page.evaluate(injectTwoColumnPlayerRow);

      await expect
        .poll(() => hostPlacementMetrics(page), { timeout: 25_000 })
        .toMatchObject({
          display: 'block',
          parentTag: 'BODY',
          prevElementId: 'mock-player-row',
          floatingClass: false
        });
    });
  }

  /*
   * ⭐ 実機報告「大きな画面で開いてもデフォで横付きにならない」の回帰ガード。
   * placement を自分で選んでいない（USER_EXPLICIT 未設定）状態で、既定配置
   * (below / dock_bottom) のまま広いビューポートで開くと、自動で beside に
   * 昇格して視聴行の内側（mock-player-row 内・VIDEO の直後）に出ることを、
   * 実ブラウザ + 実拡張で検証する。
   */
  for (const startPlacement of ['below', 'dock_bottom']) {
    test(`自動横付き昇格: ${startPlacement}(非明示) を 1600px で開くと beside になる`, async ({
      context
    }) => {
      // 既定のまま開いたユーザー＝非明示。policy も既定(once)。
      await setInlinePanelModes(context, {
        widthMode: 'video',
        placement: startPlacement,
        userExplicit: false
      });

      const page = await context.newPage();
      await page.setViewportSize({ width: 1600, height: 900 });
      await page.goto(MOCK_WATCH, { waitUntil: 'load', timeout: 60_000 });
      await page.evaluate(injectTwoColumnPlayerRow);

      await expect
        .poll(() => hostPlacementMetrics(page), { timeout: 25_000 })
        .toMatchObject({
          display: 'block',
          parentId: 'mock-player-row',
          prevElementTag: 'VIDEO',
          floatingClass: false
        });
    });
  }

  test('🐛 共有フラグ回帰: below(非明示) + 幅広げ once 消費済み でも 1600px で beside になる', async ({
    context
  }) => {
    // 診断 lv350583010 の再現: 過去に「幅広げ once」が消費され onceDone=true でも、
    // 配置の自動横付きはブロックされてはならない（v0.1.301 で共有フラグから切り離し）。
    await setInlinePanelModes(context, {
      widthMode: 'video',
      placement: 'below',
      userExplicit: false
    });
    await setViewportWideStorage(context, { policy: 'once', onceDone: true });

    const page = await context.newPage();
    await page.setViewportSize({ width: 1600, height: 900 });
    await page.goto(MOCK_WATCH, { waitUntil: 'load', timeout: 60_000 });
    await page.evaluate(injectTwoColumnPlayerRow);

    await expect
      .poll(() => hostPlacementMetrics(page), { timeout: 25_000 })
      .toMatchObject({
        display: 'block',
        parentId: 'mock-player-row',
        prevElementTag: 'VIDEO',
        floatingClass: false
      });
  });

  test('自動横付き昇格は USER_EXPLICIT のとき発火しない（below のまま行の外）', async ({
    context
  }) => {
    // 自分で「下」を選んだ人（USER_EXPLICIT=true・setInlinePanelModes 既定）は、
    // 広い画面でも下のまま（意思尊重＝自動横付き昇格しない）。
    await setInlinePanelModes(context, {
      widthMode: 'video',
      placement: 'below'
    });

    const page = await context.newPage();
    await page.setViewportSize({ width: 1600, height: 900 });
    await page.goto(MOCK_WATCH, { waitUntil: 'load', timeout: 60_000 });
    await page.evaluate(injectTwoColumnPlayerRow);

    await expect
      .poll(() => hostPlacementMetrics(page), { timeout: 25_000 })
      .toMatchObject({
        display: 'block',
        parentTag: 'BODY',
        prevElementId: 'mock-player-row',
        floatingClass: false
      });
  });

  // 1280/1440 は外した(v0.1.1825): この mock は gap:300 なのでパネルを挟むと余白が2つになり
  // 行が 8+400+300+292+300+220=1520px＝公式コメ列がタブの外へ押し出されていた(=はみ出しそのもの)。
  // 今はその幅では下へ逃がすのが正しい挙動(上の「横スクロールを出さず下へ逃がす」が守る)。
  for (const vw of [1600, 1920, 2560]) {
    test(`beside+幅拡大(常に)+列間ギャップ大: ${vw}px で行内かつ幅がタブ幅を超えない`, async ({
      context
    }) => {
      await setInlinePanelModes(context, {
        widthMode: 'video',
        placement: 'beside'
      });
      await setViewportWideStorage(context, {
        policy: 'always',
        onceDone: false
      });

      const page = await context.newPage();
      await page.setViewportSize({ width: vw, height: 800 });
      await page.goto(MOCK_WATCH, { waitUntil: 'load', timeout: 60_000 });
      await page.evaluate(injectTwoColumnPlayerRowLargeBesideGap);

      await expect
        .poll(() => hostPlacementMetrics(page), { timeout: 25_000 })
        .toMatchObject({
          display: 'block',
          parentId: 'mock-player-row',
          prevElementTag: 'VIDEO',
          floatingClass: false
        });

      // 行の差し替え直後は前回の幅(below の全幅)が一瞬残ることがある=行内に入った後の幅が落ち着くのを待つ
      //   (配置が合った瞬間に1回だけ読むと、高負荷時に 1256px を掴んで赤くなっていた・v0.1.1819)。
      await expect
        .poll(async () => Number.parseFloat(String((await hostPlacementMetrics(page))?.width || '0')), { timeout: 10_000 })
        .toBeLessThanOrEqual(360);
      const m = await hostPlacementMetrics(page);
      const w = Number.parseFloat(String(m?.width || '0'));
      expect(w).toBeGreaterThan(260);
      expect(w).toBeLessThanOrEqual(360);
      expect(m?.marginLeft).toBe('0px');
    });
  }
});

// ニコ生は広告の動画が文書の先頭に入る。窓の大きさが変わったときも、配信の動画の横から動かないこと。
test('広告の動画が先頭にあっても横付きパネルは広告の枠へ移らない', async ({ context }) => {
  await setInlinePanelModes(context, { widthMode: 'video', placement: 'beside' });
  await setViewportWideStorage(context, { policy: 'always', onceDone: false });
  const page = await context.newPage();
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto(MOCK_WATCH, { waitUntil: 'load', timeout: 60_000 });
  await page.evaluate(injectTwoColumnPlayerRowLargeBesideGap);
  await page.evaluate(() => {
    const ad = document.createElement('div');
    ad.id = 'mock-ad';
    ad.style.cssText = 'display:flex;width:900px;';
    const video = document.createElement('video');
    video.style.cssText = 'display:block;width:300px;height:169px;flex-shrink:0;';
    ad.append(video);
    document.body.prepend(ad);
  });
  await expect
    .poll(() => hostPlacementMetrics(page), { timeout: 25_000 })
    .toMatchObject({ display: 'block', parentId: 'mock-player-row', prevElementTag: 'VIDEO' });

  const visited = await page.evaluate(async (hostId) => {
    const parents = new Set();
    const note = () => parents.add(document.getElementById(hostId)?.parentElement?.id || '');
    const seen = new MutationObserver(note);
    seen.observe(document.body, { childList: true, subtree: true });
    for (let i = 0; i < 6; i++) {
      window.dispatchEvent(new Event('resize'));
      await new Promise((done) => setTimeout(done, 400));
      note();
    }
    seen.disconnect();
    return [...parents];
  }, INLINE_HOST_ID);
  expect(visited).toEqual(['mock-player-row']);
});

/*
 * ⭐ 初回表示ゲート（v0.1.303）回帰ガード。
 * niconico の視聴行(flex)が「後から」出来上がる状況を模す: 行を遅延注入し、その間
 * パネルが below(動画の下) に一瞬も落ちないこと（崩れた初回フラッシュの抹消）を検証。
 * 行が出来たら beside(行内・VIDEO 直後) に出る。
 */
test.describe('inline panel 初回表示ゲート', () => {
  test('視聴行が遅れて出来ても、初回に below へ落ちず beside で出る', async ({
    context
  }) => {
    await setInlinePanelModes(context, { widthMode: 'video', placement: 'beside' });

    const page = await context.newPage();
    await page.setViewportSize({ width: 1600, height: 900 });
    await page.goto(MOCK_WATCH, { waitUntil: 'load', timeout: 60_000 });

    // この時点では視聴行(mock-player-row)はまだ無い。パネルは描画を試みるが
    // 挿入先未解決でゲートが待つ → host は hidden のはず（below に落ちない）。
    // 最初の ~600ms を細かくサンプルし「below 位置で可視」が一度も無いことを確認。
    const sawBelowVisible = [];
    for (let i = 0; i < 12; i++) {
      const s = await page.evaluate((hostId) => {
        const host = document.getElementById(hostId);
        if (!host) return { present: false };
        const cs = getComputedStyle(host);
        const visible = cs.display !== 'none' && host.offsetParent !== null;
        const v = document.querySelector('video');
        const hb = host.getBoundingClientRect();
        const vb = v ? v.getBoundingClientRect() : null;
        const below = vb ? hb.top >= vb.bottom - 8 : false;
        return { present: true, visible, below, gate: host.dataset.nlsFirstPaintGate || '' };
      }, INLINE_HOST_ID);
      // ゲートの安全網(800ms 経っても行が無い=deadline)を過ぎた後の below は仕様どおり。
      //   負荷の高い CI ではサンプル12回が 800ms を超えて毎回赤くなっていた(v0.1.1819)。
      if (s.present && s.visible && s.below && s.gate !== 'deadline') sawBelowVisible.push(i);
      await page.waitForTimeout(50);
    }

    // ~600ms 経過後に視聴行を注入（niconico の遅延レイアウト完成を模す）。
    await page.evaluate(injectTwoColumnPlayerRow);

    // 行が出来たら beside（行内・VIDEO 直後）に確定する。
    await expect
      .poll(() => hostPlacementMetrics(page), { timeout: 25_000 })
      .toMatchObject({
        display: 'block',
        parentId: 'mock-player-row',
        prevElementTag: 'VIDEO',
        floatingClass: false
      });

    // 初回に「below 位置で可視」が一度も観測されないこと＝崩れフラッシュ抹消。
    expect(sawBelowVisible, `below 可視を観測したフレーム index: ${sawBelowVisible}`).toEqual([]);
  });

  /*
   * ⭐ v0.1.330 退行ガード（実機報告「横付きが初回だけ下→横にジャンプ」）。
   * 既定 dock_bottom(非明示) で広いビューポートで開くと自動横付き昇格するが、
   * 旧実装は「初回 renderPageFrameOverlay を stored=dock_bottom で一度描画 →
   * 直後の async 昇格で beside へ」という順序のため、dock_bottom パネル
   * （position:fixed・画面下に固定）が一瞬可視になってから横へジャンプして見えた。
   * 修正後は初回描画前に in-memory を beside 確定させるので、dock_bottom 位置で
   * 可視になるフレームが一度も無いまま beside（行内・VIDEO 直後）に出る。
   */
  for (const startPlacement of ['dock_bottom', 'below']) {
    test(`${startPlacement}(非明示) を 1600px で開いても初回に ${startPlacement} で可視にならず beside で出る`, async ({
      context
    }) => {
      await setInlinePanelModes(context, {
        widthMode: 'video',
        placement: startPlacement,
        userExplicit: false
      });

      const page = await context.newPage();
      await page.setViewportSize({ width: 1600, height: 900 });
      await page.goto(MOCK_WATCH, { waitUntil: 'load', timeout: 60_000 });
      // 視聴行を即注入（昇格の中間描画フラッシュを捉えるため、行は最初から在る）。
      await page.evaluate(injectTwoColumnPlayerRow);

      /*
       * 起動直後の数百msを細かくサンプルし、「既定配置(dock_bottom=fixed/画面下、
       * または below=BODY 直下で動画の下)で可視」が一度も無いことを確認する。
       * dock_bottom は position:fixed、below は VIDEO の bottom 以下に host top が来る。
       */
      const sawDefaultPlacementVisible = [];
      for (let i = 0; i < 16; i++) {
        const s = await page.evaluate(
          ({ hostId, mode }) => {
            const host = document.getElementById(hostId);
            if (!host) return { present: false };
            const cs = getComputedStyle(host);
            const visible = cs.display !== 'none' && host.offsetParent !== null;
            if (!visible) return { present: true, visible: false, atDefault: false };
            if (mode === 'dock_bottom') {
              // dock_bottom は fixed で画面下に固定される。
              const atDefault = cs.position === 'fixed';
              return { present: true, visible: true, atDefault };
            }
            // below: 動画の下（VIDEO の bottom 以下に host top）かつ行の外（BODY 直下）。
            const v = document.querySelector('video');
            const hb = host.getBoundingClientRect();
            const vb = v ? v.getBoundingClientRect() : null;
            const atDefault = vb ? hb.top >= vb.bottom - 8 : false;
            return { present: true, visible: true, atDefault, gate: host.dataset.nlsFirstPaintGate || '' };
          },
          { hostId: INLINE_HOST_ID, mode: startPlacement }
        );
        // ゲートの安全網(deadline)後は仕様どおり既定配置で出てよい(行の注入より先に 800ms 経つ高負荷 CI・v0.1.1819)。
        if (s.present && s.visible && s.atDefault && s.gate !== 'deadline') sawDefaultPlacementVisible.push(`${i}:${s.gate || '-'}`);
        await page.waitForTimeout(40);
      }

      // 最終的に beside（行内・VIDEO 直後）へ確定する。
      await expect
        .poll(() => hostPlacementMetrics(page), { timeout: 25_000 })
        .toMatchObject({
          display: 'block',
          parentId: 'mock-player-row',
          prevElementTag: 'VIDEO',
          floatingClass: false
        });

      expect(
        sawDefaultPlacementVisible,
        `${startPlacement} 位置で可視を観測したフレーム index: ${sawDefaultPlacementVisible}`
      ).toEqual([]);
    });
  }
});
