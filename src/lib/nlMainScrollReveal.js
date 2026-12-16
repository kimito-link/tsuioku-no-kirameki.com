/**
 * `.nl-main` のようなスクロール親の getBoundingClientRect と子要素の rect から、
 * scrollTop に加算する delta を求める（popup-entry の挙動と一致させる）。
 *
 * @param {{ top: number, bottom: number }} parentRect
 * @param {{ top: number, bottom: number }} elRect
 * @param {number} [pad=12]
 * @returns {number}
 */
export function computeScrollDeltaToRevealInParent(parentRect, elRect, pad = 12) {
  const deltaTop = elRect.top - parentRect.top;
  const deltaBottom = elRect.bottom - parentRect.bottom;
  if (deltaTop < pad) {
    return deltaTop - pad;
  }
  if (deltaBottom > -pad) {
    return deltaBottom + pad;
  }
  return 0;
}

/** 最下部閲覧中とみなす底面からの許容距離(px)。 */
export const NL_MAIN_BOTTOM_STICK_PX = 24;

/**
 * `.nl-main` が最下部付近にあるか判定する。
 * @param {{ scrollTop: number, scrollHeight: number, clientHeight: number }} metrics
 * @param {number} [thresholdPx=NL_MAIN_BOTTOM_STICK_PX]
 * @returns {boolean}
 */
export function isNlMainNearBottom(metrics, thresholdPx = NL_MAIN_BOTTOM_STICK_PX) {
  const scrollHeight = Number(metrics?.scrollHeight) || 0;
  const clientHeight = Number(metrics?.clientHeight) || 0;
  const scrollTop = Number(metrics?.scrollTop) || 0;
  if (scrollHeight <= clientHeight + 8) return false;
  return Math.max(0, scrollHeight - clientHeight - scrollTop) <= thresholdPx;
}

/**
 * 最下部への貼り付きを次の状態にする。
 * 底に着いたら貼る。利用者が動かして底から離れたら外す。
 * アイコン列などが伸びただけのスクロールでは、見ていた底を離したことにしない。
 * 高さが変わっただけなら貼り付きを保つ。高さはそのままで位置だけ変わったら、読み手が動いたものとして外す。
 * @param {{ wasPinned?: boolean, nearBottom?: boolean, userGesture?: boolean, layoutShift?: boolean }} state
 * @returns {boolean}
 */
export function nextPinnedToBottom(state) {
  if (state?.nearBottom) return true;
  if (state?.userGesture) return false;
  if (state?.layoutShift) return Boolean(state?.wasPinned);
  return false;
}

/**
 * refresh 完了後の `.nl-main` スクロール方針を決める純関数。
 *   - ユーザーが最下部を見ている間(pinnedToBottom)に内容が伸びたら最下部を維持する。
 *   - ユーザーがすでに移動したあと(userMoved)は、初回 refresh でも scrollTop=0 へ戻さない。
 *   - 自動 refresh で上の開いた章へ連れ戻す操作は行わない(inline / standalone 共通)。
 *   - 途中を見ているとき・非同期待ちの間に最下部から離れたときは閲覧位置をそのまま保つ。
 *
 * @param {{
 *   inlineMode: boolean,
 *   wasInitialRefresh: boolean,
 *   userMoved: boolean,
 *   pinnedToBottom: boolean,
 *   scrollTop: number,
 *   scrollHeight: number,
 *   clientHeight: number,
 *   prevScrollHeight: number
 * }} state
 * @returns {{ action: 'none' } | { action: 'top' | 'bottom', scrollTop: number }}
 */
export function decideNlMainScrollAfterRefresh(state) {
  const scrollHeight = Number(state?.scrollHeight) || 0;
  const clientHeight = Number(state?.clientHeight) || 0;
  const scrollTop = Number(state?.scrollTop) || 0;
  const prevScrollHeight = Number(state?.prevScrollHeight) || 0;
  const maxScrollTop = Math.max(0, scrollHeight - clientHeight);

  if (state?.pinnedToBottom && maxScrollTop > 0) {
    if (scrollHeight > prevScrollHeight || maxScrollTop - scrollTop > 1) {
      return { action: 'bottom', scrollTop: maxScrollTop };
    }
    return { action: 'none' };
  }

  if (state?.inlineMode && state?.wasInitialRefresh && !state?.userMoved && scrollTop <= 0) {
    return { action: 'top', scrollTop: 0 };
  }

  return { action: 'none' };
}
