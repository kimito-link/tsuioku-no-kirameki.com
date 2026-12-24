/**
 * 場の空気の見せ方の設定(2026-12-08 りんく「ユーザー選択型がいい」)。正本はここ1か所。
 *
 * - lightNegative: 軽い辛口・いじり(sad)をネガティブに数える。既定 ON。
 *   ニコニコのように いじりが文化の配信では OFF にすると、強い言葉(harsh)だけが青になる。
 * - showNegativePeople: 配信中、横の欄の温度計の下にネガティブ寄りの人を出す。既定 OFF。
 *   会場(配信画面に映る)には出さない。
 * - showNegativeComments: 画面での名前は「見守り機能」で、向きは逆(見守り機能 ON = false = 出さない)。既定は両方出す(2026-12-24 りんく「基本は両方しりたい」)。
 *   OFF のあいだ何を出さないかは negativeVisibility.js が決める。記録は消さない。
 *
 * 値の読み込みは画面側(moodPrefsStorage.js・マーケ保存は開いたとき)。
 * 場の温度は横の欄が鏡(atmosphere.temp)に載せるので、会場などは温度のために設定を読まない。
 * @module moodPrefs
 */

export const KEY_MOOD_LIGHT_NEGATIVE = 'nls_mood_light_negative_v1';
export const KEY_MOOD_SHOW_NEGATIVE_PEOPLE = 'nls_mood_show_negative_people_v1';
export const KEY_MOOD_SHOW_NEGATIVE_COMMENTS = 'nls_mood_show_negative_comments_v1';
export const MOOD_PREFS_KEYS = Object.freeze([KEY_MOOD_LIGHT_NEGATIVE, KEY_MOOD_SHOW_NEGATIVE_PEOPLE, KEY_MOOD_SHOW_NEGATIVE_COMMENTS]);

const prefs = { lightNegative: true, showNegativePeople: false, showNegativeComments: true };
/** @type {Set<() => void>} */
const visibilityHooks = new Set();

/** 出すコメントが変わる設定が切り替わったときに呼ぶ。 @param {() => void} fn */
export function onNegativeVisibilityChange(fn) {
  visibilityHooks.add(fn);
}

/** 出すコメントを決める設定の印。描き直しの署名に混ぜる(両方出すときは空)。 */
export function negativeVisibilitySig() {
  return prefs.showNegativeComments ? '' : `neg-off:${prefs.lightNegative ? 1 : 0}`;
}

/** @returns {{ lightNegative: boolean, showNegativePeople: boolean, showNegativeComments: boolean }} */
export function getMoodPrefs() {
  return { ...prefs };
}

/** @param {Record<string, unknown>} raw chrome.storage の値 */
export function applyStoredMoodPrefs(raw) {
  if (!raw || typeof raw !== 'object') return;
  const before = negativeVisibilitySig();
  if (KEY_MOOD_LIGHT_NEGATIVE in raw) prefs.lightNegative = raw[KEY_MOOD_LIGHT_NEGATIVE] !== false;
  if (KEY_MOOD_SHOW_NEGATIVE_PEOPLE in raw) prefs.showNegativePeople = raw[KEY_MOOD_SHOW_NEGATIVE_PEOPLE] === true;
  if (KEY_MOOD_SHOW_NEGATIVE_COMMENTS in raw) prefs.showNegativeComments = raw[KEY_MOOD_SHOW_NEGATIVE_COMMENTS] !== false;
  if (negativeVisibilitySig() !== before) for (const fn of visibilityHooks) fn();
}
