/**
 * `.nl-live-stat-value` 向け: 数字表示かプレースホルダー文言かを判定（0.1.68 の極太フォント切替と共通）。
 * 数字 (`'1,234'`) と「~」プレフィックス推定値 (`'~250'`) は数値扱い。
 * 「（取得不可）」「計測中…」「—」「-」などはフォールバック扱い（CSS で小サイズへ）。
 *
 * @param {unknown} text
 * @returns {boolean} true ならプレースホルダー（小さめスタイル）
 */
export function isStatValuePlaceholderText(text) {
  const t = String(text ?? '').trim();
  if (!t) return true;
  return !/^~?[\d,，]+$/.test(t);
}

/**
 * 数が取れないので、その欄自体を出さない。
 * 空と「—」、および「—」で始まり数字が無い説明（公式の率が非公開）が対象。
 * 「読み込み中」や「2時間36分」や「約¥1,200」は残す。
 * @param {unknown} text
 */
export function statTextHasNoObtainableNumber(text) {
  const t = String(text ?? '').trim();
  if (!t || t === '—' || t === '-' || t === '–' || t === '−') return true;
  if ((t.startsWith('—') || t.startsWith('-') || t.startsWith('–')) && !/[0-9０-９]/.test(t)) return true;
  return false;
}
