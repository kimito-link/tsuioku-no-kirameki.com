/**
 * 場の空気の見せ方の設定(2026-12-08 りんく「ユーザー選択型がいい」)。正本はここ1か所。
 *
 * - lightNegative: 軽い辛口・いじり(sad)をネガティブに数える。既定 ON。
 *   ニコニコのように いじりが文化の配信では OFF にすると、強い言葉(harsh)だけが青になる。
 * - showNegativePeople: 配信中、横の欄の温度計の下にネガティブ寄りの人を出す。既定 OFF。
 *   会場(配信画面に映る)には出さない。
 *
 * 値の読み込みは画面側(横の欄は wireMoodPrefsControls・マーケ保存は開いたとき)。
 * 場の温度は横の欄が鏡(atmosphere.temp)に載せるので、会場などは設定を読まない。
 * @module moodPrefs
 */

export const KEY_MOOD_LIGHT_NEGATIVE = 'nls_mood_light_negative_v1';
export const KEY_MOOD_SHOW_NEGATIVE_PEOPLE = 'nls_mood_show_negative_people_v1';

const prefs = { lightNegative: true, showNegativePeople: false };

/** @returns {{ lightNegative: boolean, showNegativePeople: boolean }} */
export function getMoodPrefs() {
  return { ...prefs };
}

/** @param {Record<string, unknown>} raw chrome.storage の値 */
export function applyStoredMoodPrefs(raw) {
  if (!raw || typeof raw !== 'object') return;
  if (KEY_MOOD_LIGHT_NEGATIVE in raw) prefs.lightNegative = raw[KEY_MOOD_LIGHT_NEGATIVE] !== false;
  if (KEY_MOOD_SHOW_NEGATIVE_PEOPLE in raw) prefs.showNegativePeople = raw[KEY_MOOD_SHOW_NEGATIVE_PEOPLE] === true;
}
