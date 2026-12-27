/**
 * 詳細設定「場の空気」のチェック(正本の値は moodPrefs.js)。「見守り機能」は詳細設定の上のほうに置く。「はじめに」ページの2択は watchOverUi.js。
 * @module wireMoodPrefsControls
 */
import { KEY_MOOD_LIGHT_NEGATIVE, KEY_MOOD_SHOW_NEGATIVE_COMMENTS, KEY_MOOD_SHOW_NEGATIVE_PEOPLE } from '../../lib/moodPrefs.js';
import { bindMoodPrefsStorage } from '../moodPrefsStorage.js';

const CONTROLS = [
  { id: 'moodWatchOver', key: KEY_MOOD_SHOW_NEGATIVE_COMMENTS, fallback: true, inverted: true }, // 見守り機能 ON = 出さない
  { id: 'moodLightNegative', key: KEY_MOOD_LIGHT_NEGATIVE, fallback: true },
  { id: 'moodShowNegativePeople', key: KEY_MOOD_SHOW_NEGATIVE_PEOPLE, fallback: false }
];

/**
 * 設定を読み込み、ほかの画面で変えたときも追従する。その画面に無いチェックは飛ばす。
 * @param {Document} doc
 */
export function wireMoodPrefsControls(doc) {
  bindMoodPrefsStorage();
  for (const { id, key, fallback, inverted = false } of CONTROLS) {
    const box = /** @type {HTMLInputElement|null} */ (doc.getElementById(id));
    if (!box) continue;
    const show = (/** @type {unknown} */ value) => {
      box.checked = (typeof value === 'boolean' ? value : fallback) !== inverted;
      box.indeterminate = false;
    };
    box.indeterminate = true; // 読み終わるまで、ON とも OFF とも見せない
    chrome.storage.local.get(key).then((bag) => show(bag[key]), () => show(undefined));
    chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && key in ch) show(ch[key].newValue); });
    box.addEventListener('change', () => { void chrome.storage.local.set({ [key]: box.checked !== inverted }).catch(() => {}); });
  }
}
