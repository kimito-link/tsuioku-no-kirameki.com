// venueDragScroll.js
// 2026-06-14 会議(星野ロミ・摩擦ゼロUI): 会場を左ドラッグでパン(縦スクロール)する純ロジック。
//
// ユーザー要望「どこか左クリックしながら押すと(ドラッグで)会場内を移動できると便利」。
// DOM/イベント非依存の純関数だけ置く(テスト可能)。venueBar が pointer イベントを配線して呼ぶ。
//
// 設計: 会場(seatsHost)は overflow-y:auto。ドラッグ開始時の scrollTop と pointerY を記録し、
//   移動量ぶん scrollTop を逆向きに動かす(掴んだ点を指に追従させる自然な操作)。クリック(=ほぼ
//   動かさず離す)とドラッグを閾値で区別し、席リンクの誤クリックを防ぐ。

/** ドラッグ開始とみなす最小移動量(px)。これ未満はクリック扱い(リンクを潰さない)。 */
export const VENUE_DRAG_THRESHOLD_PX = 6;
/** タッチ操作でドラッグ開始とみなす最小移動量(px)。短いタップ時の指ブレで詳細タップを潰さない。 */
export const VENUE_TOUCH_DRAG_THRESHOLD_PX = 14;

/**
 * @typedef {{
 *   active: boolean,
 *   moved: boolean,
 *   startY: number,
 *   startScrollTop: number,
 *   thresholdPx?: number
 * }} VenueDragState
 */

/** ドラッグ未開始の初期状態。 */
export function initVenueDragState() {
  return { active: false, moved: false, startY: 0, startScrollTop: 0 };
}

/**
 * pointerdown: ドラッグ開始の基準を記録する純関数(新しい state を返す)。
 * @param {number} pointerY 押した Y 座標(clientY)
 * @param {number} scrollTop その時点の scrollTop
 * @param {string} [pointerType] PointerEvent.pointerType ('mouse' | 'touch' | 'pen')
 * @returns {VenueDragState}
 */
export function beginVenueDrag(pointerY, scrollTop, pointerType = 'mouse') {
  return {
    active: true,
    moved: false,
    startY: Number(pointerY) || 0,
    startScrollTop: Math.max(0, Number(scrollTop) || 0),
    thresholdPx: pointerType === 'touch' ? VENUE_TOUCH_DRAG_THRESHOLD_PX : VENUE_DRAG_THRESHOLD_PX
  };
}

/**
 * pointermove: 現在の Y から目標 scrollTop を計算する純関数。
 * 掴んだ点を指に追従させるため、開始 scrollTop から「下に動いた分だけ上へ戻す」。
 * 閾値を超えたら moved=true(以後リンククリックを抑止)。
 *
 * @param {VenueDragState} state
 * @param {number} pointerY 現在の Y(clientY)
 * @param {number} maxScrollTop スクロール可能な最大値(scrollHeight - clientHeight)
 * @returns {{ state: VenueDragState, scrollTop: number }}
 *   state=更新後 / scrollTop=設定すべき値(0..maxScrollTop にクランプ)
 */
export function updateVenueDrag(state, pointerY, maxScrollTop) {
  if (!state || !state.active) {
    return { state: state || initVenueDragState(), scrollTop: 0 };
  }
  const y = Number(pointerY) || 0;
  const delta = y - state.startY; // 下にドラッグ(delta>0) → 上のコンテンツを見せる(scrollTop 減)
  const max = Math.max(0, Number(maxScrollTop) || 0);
  const raw = state.startScrollTop - delta;
  const scrollTop = Math.min(max, Math.max(0, raw));
  const threshold = Number.isFinite(Number(state.thresholdPx)) && Number(state.thresholdPx) > 0
    ? Number(state.thresholdPx)
    : VENUE_DRAG_THRESHOLD_PX;
  const moved = state.moved || Math.abs(delta) >= threshold;
  return { state: { ...state, moved }, scrollTop };
}

/**
 * pointerup/leave: ドラッグ終了。直前まで moved だったかを返してからリセットする。
 * @param {VenueDragState} state
 * @returns {{ state: VenueDragState, wasDrag: boolean }}
 *   wasDrag=true なら直後の click を抑止すべき(リンク誤発火防止)
 */
export function endVenueDrag(state) {
  const wasDrag = !!(state && state.active && state.moved);
  return { state: initVenueDragState(), wasDrag };
}

/** 矢印キー1回で会場を動かす量(px)。席1段より少し大きい。 */
export const VENUE_KEY_STEP_PX = 80;

/**
 * 会場にフォーカスがあるときのキー操作で、縦にどれだけ動かすか(2026-12-16 りんく「マウスなしでも動かせるように」)。
 * 会場を動かすキーでなければ null(ページ側のショートカットに任せる)。
 * @param {string} key KeyboardEvent.key
 * @param {number} viewHeight 会場の見えている高さ(clientHeight)
 * @returns {number | null} 正=下へ・負=上へ。Home/End は ±Infinity(呼び出し側で端に止まる)
 */
export function venueKeyScrollDelta(key, viewHeight) {
  const page = Math.max(VENUE_KEY_STEP_PX, Math.round((Number(viewHeight) || 0) * 0.9));
  switch (key) {
    case 'ArrowDown': return VENUE_KEY_STEP_PX;
    case 'ArrowUp': return -VENUE_KEY_STEP_PX;
    case 'PageDown': return page;
    case 'PageUp': return -page;
    case 'End': return Infinity;
    case 'Home': return -Infinity;
    default: return null;
  }
}

/**
 * 会場の顔タップ時に詳細パネルへ渡す情報(uid が空でも名前・コメントで開く)を解決する。
 * @param {Element | null | undefined} anchorEl
 * @param {Record<string, any> | null | undefined} data
 * @param {{ uid?: string, name?: string } | null | undefined} fromTile
 * @returns {{ uid: string, displayName: string, fallbackTexts: string[], fallbackMetas: any[] | undefined } | null}
 */
export function resolveVenueTapTarget(anchorEl, data, fromTile) {
  const uid = String(data?.uid || fromTile?.uid || '').trim();
  const domName = anchorEl && typeof anchorEl.querySelector === 'function'
    ? String(
        anchorEl.querySelector('.nl-story-userlane-meta__name')?.textContent ||
        anchorEl.getAttribute?.('title')?.split(' | ')[0] ||
        ''
      ).trim()
    : '';
  const displayName = String(data?.displayName || fromTile?.name || domName || '').trim();
  const fromRecent = Array.isArray(data?.recentTexts) && data.recentTexts.length > 0;
  /** @type {string[]} */
  let fallbackTexts = fromRecent
    ? data.recentTexts.map((/** @type {unknown} */ t) => String(t || '').trim()).filter(Boolean)
    : (String(data?.lastText || '').trim() ? [String(data.lastText).trim()] : []);
  if (!fallbackTexts.length && anchorEl && typeof anchorEl.closest === 'function') {
    const bubbleText = String(anchorEl.closest('.nlsb-vgrid-unit')?.querySelector?.('.nlsb-vgrid-text')?.textContent || '').trim();
    if (bubbleText) fallbackTexts = [bubbleText];
  }
  const fallbackMetas = fromRecent && Array.isArray(data?.recentMetas) ? data.recentMetas : undefined;
  if (!uid && !displayName && !fallbackTexts.length) return null;
  return { uid, displayName, fallbackTexts, fallbackMetas };
}

/**
 * 詳細パネルを開いてよいか(uid・名前・コメントのいずれかがあれば開く)。
 * @param {{ uid?: unknown, displayName?: unknown, fallbackTexts?: unknown } | null | undefined} who
 * @returns {boolean}
 */
export function canOpenVenueSpeechPanel(who) {
  if (!who || typeof who !== 'object') return false;
  if (String(who.uid || '').trim()) return true;
  if (String(who.displayName || '').trim()) return true;
  return Array.isArray(who.fallbackTexts) && who.fallbackTexts.some((t) => Boolean(String(t || '').trim()));
}
