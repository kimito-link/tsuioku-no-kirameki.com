// moodPrefsStorage.js — 場の空気の設定(moodPrefs.js)を chrome.storage.local から読み、変更に追従する。各画面が1回だけ呼ぶ。
import { applyStoredMoodPrefs, MOOD_PREFS_KEYS } from '../lib/moodPrefs.js';
import { auditNegativeShown } from '../lib/negativeVisibility.js';

let bound = false;

export function bindMoodPrefsStorage() {
  const chromeRef = /** @type {any} */ (globalThis).chrome;
  const store = chromeRef?.storage?.local;
  if (bound || typeof store?.get !== 'function') return;
  bound = true;
  // 計器の入口: 出さない設定なのに画面へ出ている本文を数える(e2e と実ページの確認で使う)
  /** @type {any} */ (globalThis).__nlsNegativeShownAudit = () => auditNegativeShown(document);
  Promise.resolve(store.get([...MOOD_PREFS_KEYS])).then(applyStoredMoodPrefs, () => {});
  chromeRef.storage.onChanged?.addListener((/** @type {Record<string, { newValue?: unknown }>} */ ch, /** @type {string} */ area) => {
    if (area !== 'local' || !ch) return;
    applyStoredMoodPrefs(Object.fromEntries(MOOD_PREFS_KEYS.filter((k) => k in ch).map((k) => [k, ch[k].newValue])));
  });
}
