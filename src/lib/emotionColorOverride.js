// emotionColorOverride.js — 直した言葉の色を、この画面のメモリだけに持つ（純関数）。
// このPCへの保存は拡張の画面が行い、このファイルは通信しない。
// 一致は空白を除いたその文字列だけ。表記を畳んだ辞書とは別に、隣の言葉へは広がらない。

/** @type {string} */
export const KEY_EMOTION_COLOR_OVERRIDE = 'nls_emotion_color_overrides_v1';

/** このPCが覚える件数の上限。超えたら古い順に捨てる。 */
export const EMOTION_COLOR_OVERRIDE_CAP = 64;

/** 言葉の最大文字数。入力欄と同じ。 */
export const EMOTION_COLOR_OVERRIDE_TEXT_MAX = 80;

const COLOR_KINDS = new Set(['cheer', 'plain', 'harsh']);

/**
 * @param {unknown} raw
 * @returns {{ text: string, kind: string, at: number }[]}
 */
export function normalizeEmotionColorOverrides(raw) {
  const list = Array.isArray(raw) ? raw : [];
  /** @type {{ text: string, kind: string, at: number }[]} */
  const cleaned = [];
  for (const row of list) {
    if (!row || typeof row !== 'object') continue;
    const text = String(/** @type {{ text?: unknown }} */ (row).text ?? '').trim();
    const kind = String(/** @type {{ kind?: unknown }} */ (row).kind ?? '');
    const at = Number(/** @type {{ at?: unknown }} */ (row).at);
    if (!text || text.length > EMOTION_COLOR_OVERRIDE_TEXT_MAX || !COLOR_KINDS.has(kind)) continue;
    const prev = cleaned.findIndex((item) => item.text === text);
    if (prev >= 0) cleaned.splice(prev, 1);
    cleaned.push({ text, kind, at: Number.isFinite(at) ? at : 0 });
  }
  cleaned.sort((a, b) => a.at - b.at);
  return cleaned.slice(-EMOTION_COLOR_OVERRIDE_CAP);
}

/**
 * @param {unknown} list
 * @param {unknown} text
 * @param {unknown} kind
 * @param {number} [now]
 * @returns {{ text: string, kind: string, at: number }[]}
 */
export function rememberEmotionColor(list, text, kind, now = Date.now()) {
  const textTrim = String(text ?? '').trim();
  const kindName = String(kind ?? '');
  if (!textTrim || textTrim.length > EMOTION_COLOR_OVERRIDE_TEXT_MAX || !COLOR_KINDS.has(kindName)) {
    return normalizeEmotionColorOverrides(list);
  }
  const prev = Array.isArray(list) ? list : [];
  return normalizeEmotionColorOverrides([...prev, { text: textTrim, kind: kindName, at: now }]);
}

/**
 * @param {unknown} list
 * @param {unknown} text
 * @returns {{ text: string, kind: string, at: number }[]}
 */
export function forgetEmotionColor(list, text) {
  const textTrim = String(text ?? '').trim();
  const prev = Array.isArray(list) ? list : [];
  return normalizeEmotionColorOverrides(prev.filter((row) => String(row?.text ?? '').trim() !== textTrim));
}

/** @type {{ text: string, kind: string, at: number }[]} */
let active = [];
/** @type {Set<() => void>} */
const hooks = new Set();

/** 判定のキャッシュを消す係を、感情の正本が登録する。 @param {() => void} fn */
export function onEmotionColorOverrideChange(fn) {
  hooks.add(fn);
}

/** @param {unknown} list */
export function setActiveEmotionColorOverrides(list) {
  active = normalizeEmotionColorOverrides(list);
  for (const fn of hooks) fn();
}

/**
 * 空白を除いて完全一致したときだけ種類を返す。無ければ空。
 * @param {unknown} text
 * @returns {string}
 */
export function activeEmotionKindOverride(text) {
  const key = String(text ?? '').trim();
  if (!key) return '';
  for (let i = active.length - 1; i >= 0; i -= 1) {
    if (active[i].text === key) return active[i].kind;
  }
  return '';
}
