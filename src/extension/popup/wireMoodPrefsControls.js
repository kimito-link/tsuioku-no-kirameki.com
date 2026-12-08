/**
 * 詳細設定「場の空気」の2つのチェック(正本の値は moodPrefs.js)。
 * @module wireMoodPrefsControls
 */
import { applyStoredMoodPrefs, KEY_MOOD_LIGHT_NEGATIVE, KEY_MOOD_SHOW_NEGATIVE_PEOPLE } from '../../lib/moodPrefs.js';

const KEYS = [KEY_MOOD_LIGHT_NEGATIVE, KEY_MOOD_SHOW_NEGATIVE_PEOPLE];

/**
 * 設定を読み込み、ほかの横の欄で変えたときも追従する(この画面はもともと onChanged を聞いている)。
 * @param {Document} doc
 */
export function wireMoodPrefsControls(doc) {
  const light = /** @type {HTMLInputElement|null} */ (doc.getElementById('moodLightNegative'));
  const people = /** @type {HTMLInputElement|null} */ (doc.getElementById('moodShowNegativePeople'));
  const show = (/** @type {Record<string, unknown>} */ bag) => {
    applyStoredMoodPrefs(bag);
    if (light && KEY_MOOD_LIGHT_NEGATIVE in bag) light.checked = bag[KEY_MOOD_LIGHT_NEGATIVE] !== false;
    if (people && KEY_MOOD_SHOW_NEGATIVE_PEOPLE in bag) people.checked = bag[KEY_MOOD_SHOW_NEGATIVE_PEOPLE] === true;
  };
  chrome.storage.local.get(KEYS).then(show, () => {});
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== 'local' || !KEYS.some((k) => k in ch)) return;
    /** @type {Record<string, unknown>} */
    const bag = {};
    for (const k of KEYS) if (k in ch) bag[k] = ch[k].newValue;
    show(bag);
  });
  if (!light || !people) return;
  light.addEventListener('change', () => { void chrome.storage.local.set({ [KEY_MOOD_LIGHT_NEGATIVE]: light.checked }).catch(() => {}); });
  people.addEventListener('change', () => { void chrome.storage.local.set({ [KEY_MOOD_SHOW_NEGATIVE_PEOPLE]: people.checked }).catch(() => {}); });
}
