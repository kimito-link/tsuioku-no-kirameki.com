/**
 * 横の欄(POP)の補助ボタン列(りんくさん指定 2026-12-17):
 *   ゆっくり上へ / ゆっくり下へ … 押すと画面の半分ずつなめらかに動く。押し続けるとゆっくり流れ続ける。
 *   TOPへ … いちばん上へすぐ戻る。
 *   閉じる … POP を閉じる(サイドパネル・ページ内パネル・別窓)。
 *   会場モードのみにする … POP を閉じて、ページの会場モードだけを開く。
 *   大きさ … 小・普通・大 を順に回る。開き直しても残る。
 * ボタン列(.nl-compose-quick-toolbar)の最後に入れ、列ごと上部へ移るので一緒に上に出る。
 * popup-entry の行数を増やさないため、ここへ出す。
 */
import { KEY_POP_USER_SCALE, POP_VENUE_MESSAGE, nextPopScaleId, popScaleStep, pickVenueTargetTabIds } from '../../lib/popHelpers.js';

const STYLE_ID = 'nl-pop-helpers-style';
export const POP_HELPERS_CSS = `
  .nl-pop-helpers {
    flex: 1 0 100%;
    display: flex;
    flex-wrap: nowrap;
    gap: 3px;
    margin-top: 2px;
    container-type: inline-size;
  }
  .nl-compose-quick-toolbar .nl-pop-helpers button {
    flex: 1 1 auto;
    min-width: 0;
    min-height: 28px;
    padding: 3px 2px;
    font-size: 10px;
    letter-spacing: -0.02em;
    font-weight: 700;
    line-height: 1.2;
    white-space: nowrap;
    border-radius: 8px;
    border: 1px solid var(--nl-border, rgb(255 255 255 / 18%));
    background: var(--nl-bg-soft, rgb(255 255 255 / 6%));
    color: var(--nl-text, inherit);
    cursor: pointer;
    touch-action: manipulation;
    user-select: none;
    &:hover {
      border-color: var(--nl-accent, #0a74b4);
    }
    &:focus-visible {
      outline: 2px solid var(--nl-accent, #0a74b4);
      outline-offset: 1px;
    }
  }
  /* 狭い横の欄(幅 360 前後)でも1行に収める。 */
  @container (width <= 380px) {
    .nl-compose-quick-toolbar .nl-pop-helpers button {
      font-size: 9px;
      letter-spacing: -0.05em;
      padding: 3px 0;
    }
    .nl-pop-helpers { gap: 2px; }
  }
  /* 大きさ: スクロールする .nl-main ではなく中身(.nl-popup-primary)に zoom を掛ける。
     スクロールする箱そのものは等倍のままなので、どの大きさでもホイールとキーが効く。 */
  #nlPopupPrimary {
    zoom: var(--nl-pop-user-zoom, 1);
  }
`;

/** @param {Document} doc */
function ensureStyle(doc) {
  if (doc.getElementById(STYLE_ID)) return;
  const st = doc.createElement('style');
  st.id = STYLE_ID;
  st.textContent = POP_HELPERS_CSS;
  (doc.head || doc.documentElement).appendChild(st);
}

/** @param {Document} doc */
export function popScroller(doc) {
  return /** @type {HTMLElement|null} */ (doc.querySelector('.nl-main')) || /** @type {HTMLElement} */ (doc.scrollingElement || doc.documentElement);
}

/** ゆっくり動かす1回分(見えている高さの半分)。 @param {HTMLElement} sc */
export function popStepPx(sc) {
  return Math.max(40, Math.round((Number(sc.clientHeight) || 0) * 0.5));
}

/** @param {Document} doc @param {-1|1} dir */
export function stepScrollPop(doc, dir) {
  const sc = popScroller(doc);
  if (!sc) return;
  sc.scrollBy({ top: dir * popStepPx(sc), behavior: 'smooth' });
}

/** @param {Document} doc */
export function scrollPopTop(doc) {
  const sc = popScroller(doc);
  if (sc) sc.scrollTop = 0;
}

/**
 * 押し続けている間、ゆっくり流し続ける。短い押しは click で半分動かす。
 * @param {HTMLButtonElement} btn @param {Document} doc @param {-1|1} dir
 */
function wireHoldScroll(btn, doc, dir) {
  let holdTimer = 0;
  let flowTimer = 0;
  let flowed = false;
  const stop = () => {
    clearTimeout(holdTimer);
    clearInterval(flowTimer);
    holdTimer = 0;
    flowTimer = 0;
  };
  btn.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    // ボタン列は .nl-main の中にあり、流れると指の下から離れる。捕まえておけば押し続けが止まらない。
    try { btn.setPointerCapture(e.pointerId); } catch { /* 捕まえられなくても押した分は動く */ }
    flowed = false;
    stop();
    holdTimer = window.setTimeout(() => {
      flowed = true;
      flowTimer = window.setInterval(() => {
        const sc = popScroller(doc);
        if (!sc) return;
        const before = sc.scrollTop;
        sc.scrollTop = before + dir * 6;
        if (sc.scrollTop === before && dir < 0) stop();
      }, 30);
    }, 350);
  });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) btn.addEventListener(ev, stop);
  btn.ownerDocument.addEventListener('pointerup', stop);
  btn.ownerDocument.addEventListener('pointercancel', stop);
  btn.addEventListener('click', (e) => {
    if (flowed) { flowed = false; e.preventDefault(); return; }
    stepScrollPop(doc, dir);
  });
}

/** @param {Document} doc @param {unknown} id */
export function applyPopScale(doc, id) {
  const step = popScaleStep(id);
  doc.documentElement.style.setProperty('--nl-pop-user-zoom', String(step.zoom));
  return step;
}

/** @param {HTMLElement} toolbar @param {string} id */
function makeButton(toolbar, id) {
  const b = toolbar.ownerDocument.createElement('button');
  b.type = 'button';
  b.id = id;
  return b;
}

/** POP を閉じる。サイドパネル・別窓は自分の窓を閉じ、ページ内パネルはページに閉じてもらう。 */
/** @param {Document} doc */
export async function closePop(doc) {
  const win = doc.defaultView;
  const search = win?.location?.search || '';
  let parentPath = '';
  try { parentPath = win?.parent?.location?.pathname || ''; } catch { parentPath = ''; }
  const selfPath = win?.location?.pathname || '';
  const inSidePanel = /[?&]dock=sidepanel/.test(search) || /sidepanel\.html/.test(parentPath) || /sidepanel\.html/.test(selfPath);
  if (inSidePanel) {
    try {
      const sp = /** @type {any} */ (chrome).sidePanel;
      if (sp && typeof sp.close === 'function') {
        const w = await chrome.windows.getCurrent();
        await sp.close({ windowId: w.id });
        return true;
      }
    } catch { /* sidePanel.close 非対応・失敗時は下の window.close へ */ }
    // Chrome 114+ のサイドパネルはトップ窓(sidepanel.html / yt-sidepanel.html)の window.close() でも閉じられる。
    try {
      const topWin = win?.top && win.top !== win ? win.top : win;
      if (topWin && typeof topWin.close === 'function') {
        topWin.close();
        return true;
      }
    } catch { /* 閉じられない環境だけ案内へ */ }
    return false;
  }
  if (/[?&]inline=1/.test(search) && win !== win?.top) {
    const res = await askWatchTabs({ type: POP_VENUE_MESSAGE, action: 'close-inline' });
    if (res) return true;
  }
  try { win?.close(); return true; } catch { return false; }
}

/** @param {Record<string, unknown>} message */
async function askWatchTabs(message) {
  /** @type {Set<number>} */
  const tried = new Set();
  for (const query of [{ currentWindow: true }, {}]) {
    let tabs = [];
    try { tabs = await chrome.tabs.query(query); } catch { continue; }
    for (const tabId of pickVenueTargetTabIds(tabs)) {
      if (tried.has(tabId)) continue;
      tried.add(tabId);
      try {
        const res = await chrome.tabs.sendMessage(tabId, message);
        if (res && res.ok) return res;
      } catch { /* 会場の無いタブ */ }
    }
  }
  return null;
}

export function wirePopHelpers() {
  const doc = document;
  const toolbar = /** @type {HTMLElement|null} */ (doc.querySelector('.nl-compose-quick-toolbar'));
  if (!toolbar || doc.getElementById('nlPopHelpers')) return;
  ensureStyle(doc);
  const row = doc.createElement('div');
  row.id = 'nlPopHelpers';
  row.className = 'nl-pop-helpers';
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', '横の欄の補助');
  const up = makeButton(toolbar, 'nlPopSlowUpBtn');
  up.textContent = 'ゆっくり上へ';
  up.title = '横の欄を画面の半分ずつ上へ。押し続けるとゆっくり流れます';
  const down = makeButton(toolbar, 'nlPopSlowDownBtn');
  down.textContent = 'ゆっくり下へ';
  down.title = '横の欄を画面の半分ずつ下へ。押し続けるとゆっくり流れます';
  const top = makeButton(toolbar, 'nlPopTopBtn');
  top.textContent = 'TOPへ';
  top.title = '横の欄のいちばん上へすぐ戻る';
  const size = makeButton(toolbar, 'nlPopScaleBtn');
  size.textContent = '大きさ 普通';
  size.title = '横の欄の文字とタイルとコメントの大きさを変える（小→普通→大）';
  const close = makeButton(toolbar, 'nlPopCloseBtn');
  close.textContent = '閉じる';
  close.title = 'この横の欄(POP)を閉じる';
  const venueOnly = makeButton(toolbar, 'nlPopVenueOnlyBtn');
  venueOnly.textContent = '会場モードのみにする';
  venueOnly.title = 'この横の欄を閉じて、ページの会場モードだけを開く';
  row.append(up, down, top, size, close, venueOnly);
  toolbar.appendChild(row);

  wireHoldScroll(/** @type {HTMLButtonElement} */ (up), doc, -1);
  wireHoldScroll(/** @type {HTMLButtonElement} */ (down), doc, 1);
  top.addEventListener('click', () => scrollPopTop(doc));
  close.addEventListener('click', () => {
    void closePop(doc).then((ok) => { if (!ok) close.title = 'サイドパネルは右上の × で閉じてください'; });
  });
  venueOnly.addEventListener('click', () => {
    void askWatchTabs({ type: POP_VENUE_MESSAGE, action: 'open' }).then((res) => {
      if (!res) { venueOnly.title = 'ページに会場モードが見つかりません。配信や動画のページを開いてください'; return; }
      void closePop(doc);
    });
  });

  let scaleId = 'm';
  const paintSize = () => { const s = applyPopScale(doc, scaleId); size.textContent = `大きさ ${s.label}`; };
  paintSize();
  try {
    chrome.storage.local.get(KEY_POP_USER_SCALE, (bag) => {
      try { void chrome.runtime.lastError; } catch { /* no-op */ }
      if (bag && typeof bag[KEY_POP_USER_SCALE] === 'string') { scaleId = popScaleStep(bag[KEY_POP_USER_SCALE]).id; paintSize(); }
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area && area !== 'local') return;
      const c = changes && changes[KEY_POP_USER_SCALE];
      if (c && typeof c.newValue === 'string') { scaleId = popScaleStep(c.newValue).id; paintSize(); }
    });
  } catch { /* 拡張の外では既定の大きさ */ }
  size.addEventListener('click', () => {
    scaleId = nextPopScaleId(scaleId);
    paintSize();
    try { chrome.storage.local.set({ [KEY_POP_USER_SCALE]: scaleId }, () => { try { void chrome.runtime.lastError; } catch { /* no-op */ } }); } catch { /* no-op */ }
  });
}
