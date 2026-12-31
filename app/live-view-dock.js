/**
 * 2026-12-05: スマホ WEB版の丸ボタン(🗣 読み上げ・🎪 会場・🔇 音・🚫 非表示・🔔 通知・📤 共有・✍ コメント)を
 *   画面下の1本の棚にまとめる共通部品。
 *
 * ■ なぜ
 *   各部品がそれぞれ `position:fixed; right:12px; bottom:<決め打ちの高さ>` で右下に縦積みしていたため、
 *   本文(話題の札・場の空気・ランキングの説明文など)の右端を常に隠していた。ボタンが増えるたびに
 *   別ファイルの bottom の数字を足し合わせる必要もあった(壊れやすい)。
 * ■ やること
 *   1. ボタンは棚(#lvWebDock)に並べるだけ。並び順は order(小さいほど左)。
 *   2. 棚の高さぶん body の下を空ける=スクロールの枠(.nl-main)が棚の上で終わる。本文は棚の下に潜らない。
 *   3. 棚の高さは ResizeObserver で測って --lv-dock-h に入れる(診断の帯など、下に出す物もこれを使う)。
 *
 * @module live-view-dock
 */

const STYLE = `
#lvWebDock{position:fixed;left:0;right:0;bottom:0;z-index:99995;display:flex;flex-flow:row wrap;justify-content:flex-end;
  align-items:center;gap:8px;padding:6px 12px calc(6px + env(safe-area-inset-bottom,0px));box-sizing:border-box;
  background:var(--nl-bg,#fffaf2);border-top:1px solid rgba(127,127,127,.2);box-shadow:0 -2px 10px rgba(0,0,0,.06)}
#lvWebDock:empty{display:none}
#lvWebDock>*{position:static!important;flex:0 0 auto;margin:0}
#lvWebDock>[hidden]{display:none!important}
#lvWebDock>#lvWebBack{margin-right:auto;min-width:44px;min-height:44px;display:inline-flex;align-items:center;padding:0 8px;
  color:var(--nl-text,#17202c);text-decoration:none;font-weight:700;font-size:15px;white-space:nowrap}
html.lv-has-dock body{padding-bottom:var(--lv-dock-h,0px)!important}
`;

/** @returns {HTMLElement} */
function ensureDock() {
  let dock = document.getElementById('lvWebDock');
  if (dock) return dock;
  if (!document.getElementById('lvWebDockStyle')) {
    const style = document.createElement('style');
    style.id = 'lvWebDockStyle';
    style.textContent = STYLE;
    document.head.appendChild(style);
  }
  dock = document.createElement('div');
  dock.id = 'lvWebDock';
  dock.setAttribute('role', 'toolbar');
  dock.setAttribute('aria-label', '操作ボタン');
  document.body.appendChild(dock);
  document.documentElement.classList.add('lv-has-dock');
  const measure = () => {
    const h = dock && dock.childElementCount ? Math.ceil(dock.getBoundingClientRect().height) : 0;
    document.documentElement.style.setProperty('--lv-dock-h', `${h}px`);
  };
  measure();
  try {
    new ResizeObserver(measure).observe(dock);
  } catch {
    globalThis.addEventListener('resize', measure); // ResizeObserver の無い古い端末
  }
  return dock;
}

/**
 * ボタンを棚に置く。order が小さいほど左(右端=親指に近い所に、よく押す物)。
 * @param {HTMLElement} el @param {number} order
 */
export function addToPhoneDock(el, order) {
  const dock = ensureDock();
  el.dataset.dockOrder = String(order);
  const after = Array.from(dock.children).find((c) => Number(/** @type {HTMLElement} */ (c).dataset.dockOrder) > order);
  dock.insertBefore(el, after || null);
  // 子の数が変わった(空→1つ)ときは ResizeObserver が拾う。念のため1回測る。
  document.documentElement.style.setProperty('--lv-dock-h', `${Math.ceil(dock.getBoundingClientRect().height)}px`);
}

/** 並び順(左→右)。ここ1か所で決める。 */
export const PHONE_DOCK_ORDER = Object.freeze({
  back: 0,
  block: 10,
  share: 20,
  notify: 30,
  voice: 40,
  venue: 50,
  sound: 60,
  post: 70
});

/** 開始画面へ戻るリンク。iPhone のアプリには戻るボタンが無い。change=1 が無いと、開始画面が前の配信を自動で開き直す。 */
export function mountPhoneBackLink() {
  if (document.getElementById('lvWebBack')) return;
  const back = document.createElement('a');
  back.id = 'lvWebBack';
  back.href = '/phone?change=1';
  back.setAttribute('aria-label', '開始画面へ戻る');
  back.textContent = '← 戻る';
  addToPhoneDock(back, PHONE_DOCK_ORDER.back);
}
