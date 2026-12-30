/**
 * 横の欄(POP)の補助ボタン列(りんくさん指定 2026-12-17):
 *   TOPへ … いちばん上へすぐ戻る。列は中身と一緒に流れて見えなくなるので、これだけ右下に浮かせ、
 *            下へ進んだときだけ出す(2026-12-22 りんく。「ゆっくり上へ/下へ」は流れて消えるので廃止)。
 *   閉じる … POP を閉じる(サイドパネル・ページ内パネル・別窓)。
 *   会場だけにする … POP を閉じて、ページの会場モードだけを開く。小さなボタンの並びでは気づけないので(2026-12-29 りんく)、
 *                     ページの「🏟 会場モード」と同じ色で、欄のいちばん上に横いっぱいで出す。
 *   大きさ … 小・普通・大 を順に回る。開き直しても残る。
 * TOPへ以外はボタン列(.nl-compose-quick-toolbar)の最後に入れ、列ごと上部へ移るので一緒に上に出る。
 * popup-entry の行数を増やさないため、ここへ出す。
 */
import { KEY_POP_USER_SCALE, POP_VENUE_MESSAGE, nextPopScaleId, popScaleStep, pickVenueTargetTabIds } from '../../lib/popHelpers.js';

const STYLE_ID = 'nl-pop-helpers-style';
export const POP_HELPERS_CSS = `
  .nl-pop-helpers {
    flex: 1 0 100%;
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 4px;
    margin-top: 2px;
  }
  .nl-compose-quick-toolbar .nl-pop-helpers button {
    min-width: 0;
    min-height: 30px;
    padding: 4px;
    font-size: 12px;
    font-weight: 700;
    line-height: 1.2;
    text-wrap: balance;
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
  .nl-compose-quick-toolbar .nl-pop-venue-only {
    order: -1;
    flex: 1 0 100%;
    min-height: 44px;
    padding: 6px 12px;
    border: 0;
    border-radius: 999px;
    background: #d6336c;
    color: #fff;
    font: inherit;
    font-size: 15px;
    font-weight: 700;
    line-height: 1.3;
    cursor: pointer;
    touch-action: manipulation;
    & small {
      display: block;
      font-size: 11px;
    }
    &:hover {
      background: #b82a5b;
    }
    &:focus-visible {
      outline: 2px solid var(--nl-accent, #0a74b4);
      outline-offset: 2px;
    }
  }
  .nl-pop-top {
    position: fixed;
    right: 16px;
    /* スマホ WEB版は下に棚(--lv-dock-h)がある */
    bottom: calc(var(--lv-dock-h, 0px) + 16px);
    z-index: 39;
    min-width: 48px;
    min-height: 40px;
    padding: 4px 8px;
    border: 1px solid var(--nl-border);
    border-radius: 20px;
    background: var(--nl-surface);
    color: var(--nl-text);
    font-size: 12px;
    font-weight: 700;
    box-shadow: 0 4px 12px rgb(15 23 42 / 25%);
    cursor: pointer;
    &:hover {
      border-color: var(--nl-accent);
    }
    &[hidden] {
      display: none;
    }
  }
  /* 右下の鉛筆(48px)がある画面ではその上に置く。書く欄を開いている間は重なるので出さない */
  body:has(.nl-compose-fab) .nl-pop-top {
    bottom: 72px;
  }
  body:has(.nl-compose-sheet[open]) .nl-pop-top {
    display: none;
  }
  /* 右下のボタン用に下の帯を空け、どの位置まで動かしても内容に重ならないようにする */
  body:has(> :where(#micQuickOpenBtn, #composeQuickOpenBtn, .nl-pop-top):not([hidden])) > .nl-main {
    margin-bottom: calc(var(--lv-dock-h, 0px) + 72px);
  }
  /* 会場と分担して書くボタンを隠している間は、TOPへの表示に合わせて帯を空ける */
  html.nl-venue-split.nl-venue-split-compose:not([data-nl-video-watch="1"]) body:has(#commentInput:placeholder-shown) > .nl-main {
    margin-bottom: 0;
  }
  html.nl-venue-split.nl-venue-split-compose:not([data-nl-video-watch="1"]) body:has(#commentInput:placeholder-shown):has(> .nl-pop-top:not([hidden])) > .nl-main {
    margin-bottom: calc(var(--lv-dock-h, 0px) + 64px);
  }
  /* TOPへは今までどおり鉛筆の上。出ている間はその高さまで内容を避ける */
  body:has(> .nl-pop-top:not([hidden])):has(> .nl-compose-fab) > .nl-main {
    margin-bottom: calc(var(--lv-dock-h, 0px) + 120px);
  }
  /* 録画と、書く欄のない動画では書くボタンを隠す */
  html:is([data-nl-timeshift], [data-nl-video-watch="1"]:not([data-nl-video-compose])) body:not(:has(> .nl-pop-top:not([hidden]))) > .nl-main {
    margin-bottom: 0;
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

/** これより下へ進んだら「TOPへ」を出す(px)。 */
export const POP_TOP_SHOW_PX = 200;

/** @param {Document} doc */
export function scrollPopTop(doc) {
  const sc = popScroller(doc);
  if (sc) sc.scrollTop = 0;
}

/**
 * 右下に浮かぶボタンは .nl-main の外にあり、その上でホイールを回しても欄が動かないことがある。代わりに欄を動かす。
 * 欄が窓いっぱいのときは Chrome 自身も動かすので、二重に進まないよう止めてから動かす。
 * @param {HTMLElement} btn @param {HTMLElement} sc
 */
function passWheelTo(btn, sc) {
  btn.addEventListener('wheel', (e) => {
    if (e.ctrlKey) return; // 拡大縮小
    e.preventDefault();
    sc.scrollTop += e.deltaY;
  }, { passive: false });
}

/** 右下に浮かぶ「TOPへ」。 @param {Document} doc */
function mountTopButton(doc) {
  const sc = popScroller(doc);
  const top = doc.createElement('button');
  top.type = 'button';
  top.id = 'nlPopTopBtn';
  top.className = 'nl-pop-top';
  top.textContent = 'TOPへ';
  top.title = '横の欄のいちばん上へ戻る';
  const paint = () => { top.hidden = sc.scrollTop <= POP_TOP_SHOW_PX; };
  paint();
  sc.addEventListener('scroll', paint, { passive: true });
  top.addEventListener('click', () => scrollPopTop(doc));
  doc.body.appendChild(top);
  passWheelTo(top, sc);
  const pencil = doc.getElementById('composeQuickOpenBtn');
  if (pencil) passWheelTo(pencil, sc);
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
  const size = makeButton(toolbar, 'nlPopScaleBtn');
  size.textContent = '大きさ 普通';
  size.title = '横の欄の文字とタイルとコメントの大きさを変える（小→普通→大）';
  const close = makeButton(toolbar, 'nlPopCloseBtn');
  close.textContent = '閉じる';
  close.title = 'この横の欄(POP)を閉じる';
  const venueOnly = makeButton(toolbar, 'nlPopVenueOnlyBtn');
  venueOnly.className = 'nl-pop-venue-only';
  /** @param {string} label @param {string} note */
  const paintVenueOnly = (label, note) => {
    const small = doc.createElement('small');
    small.textContent = note;
    venueOnly.replaceChildren(label, small);
  };
  const venueOnlyReady = () => paintVenueOnly('🏟 会場だけにする', 'この欄を閉じて、ページに会場を開きます');
  venueOnlyReady();
  row.append(size, close);
  toolbar.append(venueOnly, row);

  mountTopButton(doc);
  close.addEventListener('click', () => {
    void closePop(doc).then((ok) => { if (!ok) close.title = 'サイドパネルは右上の × で閉じてください'; });
  });
  venueOnly.addEventListener('click', () => {
    void askWatchTabs({ type: POP_VENUE_MESSAGE, action: 'open' }).then((res) => {
      if (!res) {
        paintVenueOnly('このページには会場がありません', '配信か動画のページを開いてから押してください');
        setTimeout(venueOnlyReady, 4000);
        return;
      }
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
