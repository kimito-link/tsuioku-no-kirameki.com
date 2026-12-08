// emotionColorOverrideLoad.js — 直した言葉の色を、開いたときに1回だけ読む。
// マーケの保存画面は storage の変化を聞かない（聞くと記録のたびに全文が届く）。
import { KEY_EMOTION_COLOR_OVERRIDE, setActiveEmotionColorOverrides } from '../lib/emotionColorOverride.js';

export function loadEmotionColorOverridesOnce() {
  const store = /** @type {any} */ (globalThis).chrome?.storage?.local;
  if (!store || typeof store.get !== 'function') return;
  store.get(KEY_EMOTION_COLOR_OVERRIDE).then((/** @type {Record<string, unknown>} */ bag) => {
    try { setActiveEmotionColorOverrides(bag?.[KEY_EMOTION_COLOR_OVERRIDE]); } catch { /* 壊れた値は空のまま */ }
  }, () => {});
}
