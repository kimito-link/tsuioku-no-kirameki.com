// emotionColorOverrideBind.js — 直した言葉の色を chrome.storage.local から読む。
// 各画面（横の欄・会場・マーケ）が自分の束で1回だけ呼ぶ。通信はしない。
import { KEY_EMOTION_COLOR_OVERRIDE, setActiveEmotionColorOverrides } from '../lib/emotionColorOverride.js';

let bound = false;

export function bindEmotionColorOverrideStorage() {
  if (bound) return;
  const chromeRef = /** @type {any} */ (globalThis).chrome;
  const store = chromeRef?.storage?.local;
  if (!store || typeof store.get !== 'function') return;
  bound = true;
  /** @param {unknown} raw */
  const apply = (raw) => {
    try { setActiveEmotionColorOverrides(raw); } catch { /* 壊れた値は空のまま */ }
  };
  try {
    store.get(KEY_EMOTION_COLOR_OVERRIDE).then((/** @type {Record<string, unknown>} */ bag) => {
      apply(bag?.[KEY_EMOTION_COLOR_OVERRIDE]);
    }, () => {});
    chromeRef.storage.onChanged?.addListener((/** @type {Record<string, { newValue?: unknown }>} */ ch, /** @type {string} */ area) => {
      if (area !== 'local' || !ch || !(KEY_EMOTION_COLOR_OVERRIDE in ch)) return;
      apply(ch[KEY_EMOTION_COLOR_OVERRIDE].newValue);
    });
  } catch {
    bound = false;
  }
}
