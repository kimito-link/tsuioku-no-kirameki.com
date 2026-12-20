// タイトルと応援者を席の上、操作と発言欄を箱の下に置く。
// 箱の高さの上限は venueFit.js のまま。しまうボタンは .nlsb-header に残す。

export const VENUE_DOCK_LAYOUT_CSS = `
  .nlsb-toprow {
    grid-area: top;
    display: flex;
    align-items: center;
    min-width: 0;
    box-sizing: border-box;
    border-bottom: 1px solid rgb(255 255 255 / 8%);
    background: rgb(14 19 27 / 55%);
  }
  .nlsb-toprow > .nlsb-title {
    flex: 0 0 auto;
    max-width: min(180px, 28%);
    padding: 4px 8px 4px 14px;
    min-width: 0;
    line-height: 1.3;
  }
  .nlsb-toprow > .nlsb-topbar {
    flex: 1 1 auto;
    min-width: 0;
    border-bottom: 0;
    background: transparent;
  }
  .nlsb-seating > .nlsb-compose {
    grid-area: compose;
    width: 100%;
    box-sizing: border-box;
    padding: 2px 14px 4px;
    border-top: 1px solid rgb(255 255 255 / 8%);
  }
  .nlsb-seating > .nlsb-seats-top-btn { grid-area: seats; }
  /* 2026-12-17: 動画の会場の「会場の空気」は顔の段のすぐ下に細い1行で置く(上に残すのは顔の段とこの帯だけ) */
  .nlsb-seating {
    grid-template-areas:
      "top"
      "mood"
      "seats"
      "meta"
      "dock"
      "compose";
    grid-template-rows: auto auto minmax(0, 1fr) auto auto auto;
  }
  .nlsb-seating > .nlsb-vgrid-mood {
    grid-area: mood;
    flex-direction: row;
    align-items: center;
    gap: 8px;
    margin: 0;
    padding: 2px 14px 3px;
    border-radius: 0;
  }
  .nlsb-seating > .nlsb-vgrid-mood[hidden] { display: none; }
  .nlsb-seating > .nlsb-vgrid-mood .nlsb-vgrid-mood-strip { flex: 1 1 auto; height: 4px; }
  .nlsb-seating > .nlsb-vgrid-mood .nlsb-vgrid-mood-label {
    flex: 0 0 auto;
    gap: 10px;
    font-size: 10px;
    line-height: 1.2;
    white-space: nowrap;
  }
  .nlsb-seating > .nlsb-vgrid-mood .nlsb-topics { margin: 0; }
  /* 案内と読み込みの様子は、コメントの下・操作の列の上に1行でまとめる */
  .nlsb-vgrid-meta {
    grid-area: meta;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px 10px;
    min-width: 0;
    padding: 1px 14px;
    border-top: 1px solid rgb(255 255 255 / 8%);
  }
  .nlsb-vgrid-meta[hidden] { display: none; }
  .nlsb-vgrid-meta .nlsb-vgrid-help {
    flex: 0 0 auto;
    margin: 0;
    padding: 0 6px;
    border: 1px solid rgb(255 216 138 / 60%);
    border-radius: 999px;
    background: transparent;
    color: #ffd88a;
    font: inherit;
    font-size: 11px;
    font-weight: 700;
    line-height: 16px;
    cursor: pointer;
  }
  .nlsb-vgrid-meta .nlsb-vgrid-caption {
    flex: 1 1 100%;
    order: 3;
    padding: 2px 0 3px;
    background: transparent;
  }
  .nlsb-vgrid-meta .nlsb-vgrid-caption[data-guide='legend']:not(.is-open) { display: none; }
  .nlsb-vgrid-meta .nlsb-vgrid-feed {
    flex: 1 1 auto;
    flex-flow: row wrap;
    align-items: center;
    gap: 2px 8px;
    min-width: 0;
    padding: 1px 0;
    background: transparent;
    font-size: 11px;
  }
  .nlsb-vgrid-meta .nlsb-feed-progress__bar { flex: 0 0 72px; height: 4px; }
  .nlsb-vgrid-meta .nlsb-feed-progress__actions { gap: 4px; }
  .nlsb-vgrid-meta .nlsb-vgrid-feed button { min-height: 24px; padding: 2px 10px; font-size: 11px; }
  /* 2026-12-17: どの大きさ(小・普通・大・特大)でも、コメントの所の縦スクロールバーの場所を空けて見えるようにする */
  .nlsb-seats {
    scrollbar-gutter: stable;
  }
  /* 2026-12-17 りんく: 顔の段の下の名前が小さい青の下線付きで読みにくい。白い字・下線なし・暗い札の上に少し大きく */
  .nlsb-toprow .nlsb-topbar-cell .nl-story-userlane-cell,
  .nlsb-toprow .nlsb-topbar-cell .nl-story-userlane-cell:link,
  .nlsb-toprow .nlsb-topbar-cell .nl-story-userlane-cell:visited {
    color: #f2f6fb;
    text-decoration: none;
  }
  .nlsb-toprow .nlsb-topbar-cell .nl-story-userlane-meta {
    box-sizing: border-box;
    width: 100%;
    max-width: 58px;
    padding: 1px 3px;
    border-radius: 4px;
    background: rgb(9 13 19 / 92%);
    color: #f2f6fb;
    font-size: 10px;
    font-weight: 700;
    line-height: 1.3;
  }
  .nlsb-toprow .nlsb-topbar-cell .nl-story-userlane-meta__id,
  .nlsb-toprow .nlsb-topbar-cell .nl-story-userlane-meta__name {
    display: block;
    max-width: 100%;
    overflow: hidden;
    color: #f2f6fb;
    text-decoration: none;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* 「▲ 上へ」は下の操作の列にいつも出す */
  .nlsb-header > .nlsb-seats-top-btn {
    position: static;
    flex: 0 0 auto;
  }
  /* 2026-12-17: 下は既定で発言欄と「ほか」だけ。「ほか」を開いたときだけ、数字などの段と操作の列を出す */
  .nlsb-seating > .nlsb-compose {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .nlsb-seating > .nlsb-compose > :not(.nlsb-header-fold) { flex: 1 1 auto; min-width: 0; }
  .nlsb-seating > .nlsb-compose > .nlsb-header-fold { flex: 0 0 auto; }
  /* 広い窓で送信ボタンが入力欄と同じ幅まで伸びていた */
  .nlsb-seating > .nlsb-compose > .nlsb-compose-send { flex: 0 0 auto; min-width: 96px; }
  .nlsb-seating:not(.is-extras-open) > .nlsb-header,
  .nlsb-seating:not(.is-extras-open) > .nlsb-vgrid-meta { display: none; }
  .nlsb-seating > .nlsb-header { flex-wrap: wrap; }
  .nlsb-seating > .nlsb-header > .nlsb-header-right { display: contents; }
  .nlsb-seating > .nlsb-header > .nlsb-stat-strip,
  .nlsb-seating > .nlsb-header > .nlsb-atm-slim__chips,
  .nlsb-seating > .nlsb-header > .nlsb-topics,
  .nlsb-seating > .nlsb-header > .nlsb-fold-info { order: 1; }
  .nlsb-seating > .nlsb-header > .nlsb-stat-strip { flex: 1 1 auto; min-width: 0; }
  .nlsb-seating > .nlsb-header > .nlsb-header-right > * { flex: 0 0 auto; }
  .nlsb-seating > .nlsb-header::before { content: ''; order: 3; flex: 1 0 100%; height: 0; margin: 0; }
  /* 「ほか」を開いた並び: 1段目 数字・話題・VOICEVOX・別窓化・全コメント集計 → 2段目 操作の列(閉じるは最後) → 発言欄 */
  .nlsb-seating > .nlsb-header > .nlsb-fold-tail { order: 1; }
  .nlsb-seating > .nlsb-header > .nlsb-fold-close { order: 4; }
  .nlsb-seating > .nlsb-header > .nlsb-atm--in-fold { display: none; }
  .nlsb-seating > .nlsb-foldbar {
    grid-row: -2;
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 4px 10px;
  }
  .nlsb-seating > .nlsb-header > .nlsb-header-right > *,
  .nlsb-seating > .nlsb-header > .nlsb-seats-top-btn { order: 3; }
  /* ライブの「場の空気」: 顔の段の下の細い1行 */
  .nlsb-seating > .nlsb-atm {
    grid-area: mood;
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 0;
    margin: 0;
    padding: 2px 14px 3px;
    border: 0;
    border-radius: 0;
    background: transparent;
  }
  .nlsb-seating > .nlsb-atm[hidden] { display: none; }
  .nlsb-seating > .nlsb-atm .nlsb-atm__thermo { flex: 1 1 auto; height: 6px; min-height: 0; }
  .nlsb-seating > .nlsb-atm .nlsb-atm--neutral-bar { display: block; border-radius: 3px; background: #a3acb8; }
  .nlsb-seating > .nlsb-atm .nlsb-atm-slim__tag,
  .nlsb-seating > .nlsb-atm .nlsb-atm-slim__voice { font-size: 10px; }
  .nlsb-seating > .nlsb-seats-hint {
    grid-area: seats;
    align-self: end;
    justify-self: start;
    width: auto;
    pointer-events: none;
  }
`;

/**
 * @param {{
 *   seating: HTMLElement,
 *   title: Node,
 *   topBar: Node,
 *   seatsHost: Node,
 *   scrollBits: Node[],
 *   header: Node,
 *   composeBox: Node | null
 * }} parts
 */
export function placeVenueDock(parts) {
  const toprow = parts.seating.ownerDocument.createElement('div');
  toprow.className = 'nlsb-toprow';
  toprow.append(parts.title, parts.topBar);
  const isTopBtn = (/** @type {Node} */ n) => n instanceof Element && n.classList.contains('nlsb-seats-top-btn');
  const topBtn = parts.scrollBits.find(isTopBtn);
  parts.seating.append(toprow, parts.seatsHost, ...parts.scrollBits.filter((n) => !isTopBtn(n)), parts.header, ...(parts.composeBox ? [parts.composeBox] : []));
  // 「▲ 上へ」は下の操作の列の先頭に置く(席の上に重ねない)
  if (topBtn) {
    if (topBtn instanceof HTMLElement) topBtn.hidden = false;
    if (topBtn instanceof HTMLElement && parts.header instanceof HTMLElement) parts.header.prepend(topBtn);
  }
  arrangeVenueBottomChrome(parts.seating);
}

/**
 * 動画の会場: 「会場の空気」を顔の段の下へ、案内と読み込みの様子を操作の列の上の1行へ移す。
 * 案内(凡例)は「?」で開く。0人のときの案内・読み込み中の一言は開いたまま出す。
 * @param {HTMLElement} host 動画の席の箱(.nlsb-vgrid)
 */
export function placeVideoGridChrome(host) {
  const seating = host.closest('.nlsb-seating');
  const seats = host.parentElement;
  const root = seating ? seating.closest('.nlsb-root') : null;
  if (!seating || !seats || seats.parentElement !== seating || !root) return;
  const mood = host.querySelector(':scope > .nlsb-vgrid-mood');
  const caption = /** @type {HTMLElement | null} */ (host.querySelector(':scope > .nlsb-vgrid-caption'));
  const feed = host.querySelector(':scope > .nlsb-vgrid-feed');
  if (mood) seating.insertBefore(mood, seats);
  if (!caption || !feed) return;
  const doc = host.ownerDocument;
  const meta = doc.createElement('div');
  meta.className = 'nlsb-vgrid-meta nlsb-vgrid';
  const help = doc.createElement('button');
  help.type = 'button';
  help.className = 'nlsb-vgrid-help';
  help.textContent = '?';
  help.title = '会場の見方';
  help.setAttribute('aria-expanded', 'false');
  help.addEventListener('click', () => {
    const open = !caption.classList.contains('is-open');
    caption.classList.toggle('is-open', open);
    help.setAttribute('aria-expanded', String(open));
  });
  meta.append(help, feed, caption);
  seating.insertBefore(meta, seating.querySelector(':scope > .nlsb-header'));
  const sync = () => {
    meta.hidden = !root.classList.contains('nlsb-vgrid-on');
    help.hidden = caption.dataset.guide !== 'legend';
  };
  sync();
  new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['class'] });
  new MutationObserver(sync).observe(caption, { attributes: true, attributeFilter: ['data-guide'] });
}

/**
 * 2026-12-17 りんく「下にはじめにだすのは、コメントテキストエリアと［ほか］だけでいい」:
 *   下は既定で発言欄と「ほか」だけ。「ほか」を開くと、数字・話題・読み上げの案内・別窓化・全コメント集計・閉じる、
 *   その下に操作の列、いちばん下に発言欄と「ほか」。
 *   ライブの「場の空気」は顔の段の下の細い1行へ（話題のチップは「ほか」の中の数字の所へ）。
 * @param {HTMLElement} seating
 */
export function arrangeVenueBottomChrome(seating) {
  const header = /** @type {HTMLElement | null} */ (seating.querySelector(':scope > .nlsb-header'));
  if (!header || header.dataset.bottomChrome === '1') return;
  header.dataset.bottomChrome = '1';
  const seats = seating.querySelector(':scope > .nlsb-seats');
  const compose = seating.querySelector(':scope > .nlsb-compose');
  const fold = header.querySelector(':scope > .nlsb-header-fold');
  // 発言欄の無いページ(ニコ動の動画など)でも、下の端に「ほか」だけの帯を置いて開け閉めできるようにする
  const placeFold = () => {
    const f = seating.querySelector('.nlsb-header-fold');
    if (!f) return;
    const comp = seating.querySelector(':scope > .nlsb-compose');
    let bar = seating.querySelector(':scope > .nlsb-foldbar');
    if (comp) {
      if (f.parentElement !== comp) comp.prepend(f);
      if (bar) bar.remove();
      return;
    }
    if (!bar) {
      bar = seating.ownerDocument.createElement('div');
      bar.className = 'nlsb-foldbar';
      seating.append(bar);
    }
    if (f.parentElement !== bar) bar.prepend(f);
  };
  if (fold && compose) compose.prepend(fold);
  else placeFold();
  const right = header.querySelector(':scope > .nlsb-header-right');
  if (right) {
    for (const sel of ['.nlsb-voice-status', '.nlsb-voice-lag', '.nlsb-voice-gpu-tip']) {
      const el = right.querySelector(':scope > ' + sel);
      if (el) { el.classList.add('nlsb-fold-info'); header.append(el); }
    }
    const note = right.querySelector(':scope > .nlsb-note');
    if (note) { note.classList.add('nlsb-fold-tail'); header.append(note); }
    const win = Array.from(right.children).find((c) => /別窓化/.test(c.textContent || ''));
    if (win) { win.classList.add('nlsb-fold-tail'); header.append(win); }
    const close = right.querySelector(':scope > .nlsb-close-btn');
    if (close) { close.classList.add('nlsb-fold-close'); header.append(close); }
  }
  const syncLiveMood = () => {
    const videoHost = /** @type {HTMLElement | null} */ (seating.querySelector(':scope > .nlsb-vgrid-mood'));
    const video = !!videoHost && !videoHost.hidden;
    let atm = /** @type {HTMLElement | null} */ (header.querySelector(':scope > .nlsb-atm') || seating.querySelector(':scope > .nlsb-atm'));
    const real = /** @type {HTMLElement | null} */ (header.querySelector(':scope > .nlsb-atm:not(.nlsb-atm--neutral)') || seating.querySelector(':scope > .nlsb-atm:not(.nlsb-atm--neutral)'));
    const neutral = /** @type {HTMLElement | null} */ (seating.querySelector(':scope > .nlsb-atm--neutral') || header.querySelector(':scope > .nlsb-atm--neutral'));
    if (real && neutral) neutral.remove();
    if (real) atm = real;
    else if (neutral) atm = neutral;
    if (!atm) {
      if (video || !seats) return;
      atm = seating.ownerDocument.createElement('div');
      atm.className = 'nlsb-atm nlsb-atm--slim nlsb-atm--neutral';
      atm.setAttribute('role', 'group');
      atm.setAttribute('aria-label', '場の空気バランス');
      atm.innerHTML = '<span class="nlsb-atm-slim__tag">場の空気</span><span class="nlsb-atm__thermo nlsb-atm--neutral-bar"></span><span class="nlsb-atm-slim__voice">まだコメントなし</span>';
    }
    if (video) {
      if (atm.parentElement !== header) header.append(atm);
      atm.classList.add('nlsb-atm--in-fold');
      return;
    }
    atm.classList.remove('nlsb-atm--in-fold');
    if (atm.parentElement !== seating && seats) seating.insertBefore(atm, seats);
    if (atm.hidden) atm.hidden = false;
    // 場の空気は話題が変わるたびに中身を作り直すので、前に「ほか」へ移したチップは捨ててから新しいものを移す
    //   (残すと話題が変わるたびに増え、会場の下に話題の語が何十行も並んだ・2026-12-19)
    const fresh = Array.from(atm.querySelectorAll(':scope > .nlsb-atm-slim__chips, :scope > .nlsb-topics'));
    if (fresh.length) {
      for (const old of Array.from(header.querySelectorAll(':scope > .nlsb-atm-slim__chips, :scope > .nlsb-topics'))) old.remove();
    }
    for (const chips of fresh) {
      chips.classList.add('nlsb-fold-info');
      const strip = header.querySelector(':scope > .nlsb-stat-strip');
      if (strip) strip.after(chips); else header.append(chips);
    }
  };
  syncLiveMood();
  new MutationObserver(placeFold).observe(seating, { childList: true });
  new MutationObserver(syncLiveMood).observe(header, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  new MutationObserver(syncLiveMood).observe(seating, { childList: true, attributes: true, attributeFilter: ['hidden'] });
}
