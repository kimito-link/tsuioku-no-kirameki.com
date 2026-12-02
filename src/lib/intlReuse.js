/**
 * 重い Intl の道具（日時の整形・分かち書き）と拡張内 URL を、同じ設定なら1つだけ作って使い回す。
 * 結果の文字列は毎回作り直したときと同じ。新しい通信・タイマー・監視は使わない。
 *
 * @module intlReuse
 */

/** @type {Map<string, Intl.DateTimeFormat>} */
const dateFormats = new Map();
/** @type {Map<string, any>} */
const segmenters = new Map();
/** @type {Map<string, string>} */
const runtimeUrls = new Map();

export const INTL_REUSE_MAX_KEYS = 64;
export const RUNTIME_URL_MAX_KEYS = 512;

/**
 * @param {string} locale
 * @param {Intl.DateTimeFormatOptions} options
 * @returns {Intl.DateTimeFormat}
 */
export function reusedDateTimeFormat(locale, options) {
  const key = `${locale}|${JSON.stringify(options || {})}`;
  let f = dateFormats.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, options);
    if (dateFormats.size >= INTL_REUSE_MAX_KEYS) dateFormats.clear();
    dateFormats.set(key, f);
  }
  return f;
}

/**
 * Intl.Segmenter が無い環境では null。
 * @param {string | undefined} locale
 * @param {'word' | 'grapheme' | 'sentence'} granularity
 * @returns {any}
 */
export function reusedSegmenter(locale, granularity) {
  const key = `${locale || ''}|${granularity}`;
  if (segmenters.has(key)) return segmenters.get(key);
  let seg = null;
  try {
    const S = typeof Intl !== 'undefined' ? /** @type {any} */ (Intl).Segmenter : undefined;
    seg = typeof S === 'function' ? new S(locale, { granularity }) : null;
  } catch {
    seg = null;
  }
  if (segmenters.size >= INTL_REUSE_MAX_KEYS) segmenters.clear();
  segmenters.set(key, seg);
  return seg;
}

/**
 * chrome.runtime.getURL を相対パスごとに覚える（拡張の URL は読み込み中ずっと同じ）。
 * 拡張の外（テスト・ページ）や失敗時は、相対パスをそのまま返す（覚えない）。
 * @param {string} rel
 * @returns {string}
 */
export function reusedRuntimeUrl(rel) {
  const k = String(rel ?? '');
  const hit = runtimeUrls.get(k);
  if (hit !== undefined) return hit;
  try {
    const rt = typeof chrome !== 'undefined' ? chrome.runtime : undefined;
    if (!rt || typeof rt.getURL !== 'function') return k;
    const url = rt.getURL(k);
    if (runtimeUrls.size >= RUNTIME_URL_MAX_KEYS) runtimeUrls.clear();
    runtimeUrls.set(k, url);
    return url;
  } catch {
    return k;
  }
}

/** テスト用。 */
export function resetIntlReuseForTest() {
  dateFormats.clear();
  segmenters.clear();
  runtimeUrls.clear();
}
