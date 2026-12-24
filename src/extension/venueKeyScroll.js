// venueKeyScroll.js
// 2026-12-16 りんく(タッチパッドのノートPC)「マウスなしでも会場を動かせるように」。
//   2本指スクロールは会場(.nlsb-seats)の overflow-y:auto のまま効く。ここで足すのは2つ:
//   - 会場を押したあと、矢印キー・PageUp/Down・Home/End で動かす(ページ側のショートカット=YouTube の矢印で早送り等へは渡さない)
//   - 下へ進んだら「先頭へ戻る」ボタンを出す
//   - 席が溢れているとき、席の下の数字の行に動かし方の案内を出す(席に重ねない)。一度自分で動かしたら次からは出さない(りんく「操作指示がわかりやすくないと気がつかない」)
//   動かす量の決まりは venueDragScroll.js の venueKeyScrollDelta(ドラッグと同じ正本ファイル)。
import { venueKeyScrollDelta, VENUE_KEY_STEP_PX } from '../lib/venueDragScroll.js';

/** 案内を一度見て自分で動かしたか(chrome.storage.local) */
const HINT_SEEN_KEY = 'nls_venue_scroll_hint_seen';

export const VENUE_KEY_SCROLL_CSS = `
  .nlsb-seats:focus-visible {
    outline: 2px solid #8dc8ff;
    outline-offset: -2px;
  }
  .nlsb-seats-top-btn {
    position: absolute;
    right: 20px; /* 縦のスクロールバーに重ねない */
    bottom: 10px;
    z-index: 3;
  }
  .nlsb-seats-hint {
    display: none;
    flex: none;
    z-index: 2;
    margin: 0 14px 0 0;
    padding: 3px 10px;
    border: 1px solid rgb(255 255 255 / 20%);
    border-radius: 999px;
    background: rgb(9 13 19 / 88%);
    color: #eef4fc;
    font-size: 11px;
    line-height: 1.3;
  }
  /* 低い窓では数字の行に、480〜660px の窓ではそこに並ぶ道具のボタン(venueDockLayout.js)に譲る */
  @media (height >= 700px) and ((width < 480px) or (width > 660px)) {
    .nlsb-seats.nlsb-can-pan ~ .nlsb-seats-hint:not([hidden]) {
      display: block;
    }
    .nlsb-seats.nlsb-can-pan ~ .nlsb-seats-hint:not([hidden]) ~ .nlsb-header > .nlsb-stat-strip {
      margin-right: 336px; /* 案内の幅は字の形しだいで 300〜319px。右の余白 14px もあける */
    }
  }
`;

/**
 * @param {HTMLElement} seatsHost 会場の席(縦にスクロールする箱)
 * @returns {HTMLElement[]} 「先頭へ戻る」ボタンと動かし方の案内(呼び出し側が席の箱のすぐ後ろに置く)
 */
export function wireVenueKeyScroll(seatsHost) {
  seatsHost.tabIndex = 0;
  seatsHost.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const delta = venueKeyScrollDelta(e.key, seatsHost.clientHeight);
    if (delta === null) return;
    e.preventDefault();
    e.stopPropagation();
    const max = Math.max(0, seatsHost.scrollHeight - seatsHost.clientHeight);
    const top = Math.min(max, Math.max(0, seatsHost.scrollTop + delta));
    // 矢印は押しっぱなしで続けて動くので即座に、PageUp/Down だけなめらかに。
    // Home/End も即座に: なめらかだと押した瞬間の端を目指すので、途中で席が増えると端の手前で止まる
    const smooth = Number.isFinite(delta) && Math.abs(delta) > VENUE_KEY_STEP_PX;
    seatsHost.scrollTo({ top, behavior: smooth ? 'smooth' : 'auto' });
  });

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'nlsb-comeview-btn nlsb-seats-top-btn';
  button.textContent = '▲ 上へ';
  button.title = '先頭へ戻る';
  button.hidden = true;
  button.addEventListener('click', () => {
    seatsHost.scrollTo({ top: 0, behavior: 'smooth' });
    seatsHost.focus({ preventScroll: true });
  });
  const hint = document.createElement('p');
  hint.className = 'nlsb-seats-hint';
  hint.textContent = 'ドラッグ・2本指スクロール・↑↓キーで上下に動かせます';
  const storage = globalThis.chrome?.storage?.local;
  // 既読の人に一瞬出さないよう、未読と分かってから出す。拡張の更新直後は get/set が同期で投げるので try で包む
  hint.hidden = true;
  let moved = false;
  try {
    storage?.get(HINT_SEEN_KEY).then((v) => { if (!v?.[HINT_SEEN_KEY] && !moved) hint.hidden = false; }).catch(() => {});
  } catch { /* 案内が出ないだけ */ }

  seatsHost.addEventListener('scroll', () => {
    button.hidden = seatsHost.scrollTop <= 0;
    // 溢れが少なく「先頭へ戻る」が出ない会場でも、少しでも動かしたら消す
    if (seatsHost.scrollTop > 0 && !moved) {
      moved = true;
      hint.hidden = true;
      try { storage?.set({ [HINT_SEEN_KEY]: true }).catch(() => {}); } catch { /* 次も出るだけ */ }
    }
  }, { passive: true });
  return [button, hint];
}
