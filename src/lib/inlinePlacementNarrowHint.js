/** 画面が狭くて「横付き」が下に出ているときの説明(詳細設定の「位置」の中に出す)。 */

/** 文に出す目安の幅。実際の判定は inlinePanelLayout.js の INLINE_VIEWPORT_BESIDE_MIN_WIDTH。 */
const BESIDE_MIN_WIDTH_HINT_PX = 1100;

/**
 * @param {string} placement 選んだ位置
 * @param {string} effectivePlacement 実際に出ている位置
 * @returns {string} 出す文。食い違いが無ければ ''
 */
export function placementNarrowHint(placement, effectivePlacement) {
  if (placement !== 'beside' || effectivePlacement !== 'below') return '';
  return `横付きは画面が広いとき（約${BESIDE_MIN_WIDTH_HINT_PX}px〜）に切り替わります。ウィンドウを広げると横に並びます。`;
}
