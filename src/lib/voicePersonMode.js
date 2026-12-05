/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】人ごとの読み上げ(ふつう/読まない/先に読む)の判定と保存値の作り方
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし(書くのは呼び出し側・キーは voiceKeys.js の KEY_VOICE_PERSON_MODES)
 * 【正本宣言】人ごとの読み上げの決まりはこのファイルのみ
 *
 * voicePersonMode.js — 読み上げの「聞き分け」。
 */
// voicePersonMode.js — 読み上げの「聞き分け」: 人ごとに ふつう / 読まない / 先に読む を決める純部品。
//
// 2026-12-05 りんく「読み上げの聞き分け」: 人ごとに3段階を選べるようにする。
//   - ふつう   : 今までどおり(何も保存しない)
//   - 読まない : その人のコメントは声にしない(吹き出し・一覧・記録はそのまま=コメビュの NG とは別。画面から消さない)
//   - 先に読む : 待ち行列の前に入れ、混んでいても読む(ギフトと同じ扱い)
//   選ぶ場所は会場の席(アイコン)をタップして開く発言パネル。会場・コメビュ・スマホへ送る声のすべてで同じ決まりを使う。
//
// 人の見分け方はコメビュの NG と同じ comeviewUserKeyForRow(uid 優先・「匿名」等の汎用名はキーにしない)。
//   =匿名の1人を「読まない」にしても、ほかの匿名さんまで黙らない。
//
// DOM/chrome.* 非依存(テスト対象)。保存の形: { [userKey]: { mode: 'mute'|'first', name: string, at: number } }

import { comeviewUserKeyForRow } from './comeviewActions.js';
import { KEY_VOICE_PERSON_MODES } from './voiceKeys.js';

export { KEY_VOICE_PERSON_MODES };

/** @typedef {'normal'|'mute'|'first'} VoicePersonMode */

/** 画面に出す順番と言葉(ふつう → 読まない → 先に読む)。 */
export const VOICE_PERSON_MODES = Object.freeze(/** @type {const} */ (['normal', 'mute', 'first']));

/** @type {Readonly<Record<VoicePersonMode, string>>} */
export const VOICE_PERSON_MODE_LABELS = Object.freeze({
  normal: 'ふつう',
  mute: '読まない',
  first: '先に読む'
});

/** 覚えておく人数の上限(古い順に忘れる)。 */
export const VOICE_PERSON_MODES_MAX = 2000;

/**
 * @param {unknown} mode
 * @returns {VoicePersonMode}
 */
export function normalizeVoicePersonMode(mode) {
  return mode === 'mute' || mode === 'first' ? mode : 'normal';
}

/**
 * storage の生値を Map(userKey → mode) にする。壊れた値は空(=全員ふつう)。
 * @param {unknown} raw
 * @returns {Map<string, 'mute'|'first'>}
 */
export function voicePersonModeMap(raw) {
  /** @type {Map<string, 'mute'|'first'>} */
  const out = new Map();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [key, v] of Object.entries(/** @type {Record<string, unknown>} */ (raw))) {
    const k = String(key || '').trim();
    if (!k) continue;
    const mode = normalizeVoicePersonMode(v && typeof v === 'object' ? /** @type {any} */ (v).mode : v);
    if (mode !== 'normal') out.set(k, mode);
  }
  return out;
}

/**
 * 読み上げの1件(会場・コメビュの item)から人のキーを作る。
 * @param {{ userId?: unknown, nickname?: unknown, name?: unknown }|null|undefined} item
 * @returns {string}
 */
export function voicePersonKeyForItem(item) {
  if (!item || typeof item !== 'object') return '';
  return comeviewUserKeyForRow({
    userId: String(item.userId ?? '').trim(),
    name: String(item.nickname ?? item.name ?? '').trim()
  });
}

/**
 * この1件の人の聞き分け。
 * @param {{ userId?: unknown, nickname?: unknown, name?: unknown }|null|undefined} item
 * @param {Map<string, 'mute'|'first'>|null|undefined} modes
 * @returns {VoicePersonMode}
 */
export function voicePersonModeForItem(item, modes) {
  if (!(modes instanceof Map) || modes.size === 0) return 'normal';
  const key = voicePersonKeyForItem(item);
  return (key && modes.get(key)) || 'normal';
}

/**
 * 1人の聞き分けを変えた新しい保存値を返す(元の値は変えない)。ふつうに戻すと消す。上限を超えたら古い順に忘れる。
 * @param {unknown} raw 今の保存値
 * @param {{ userId?: unknown, name?: unknown }} who
 * @param {unknown} mode
 * @param {number} [nowMs]
 * @returns {{ value: Record<string, { mode: 'mute'|'first', name: string, at: number }>, key: string, changed: boolean }}
 */
export function setVoicePersonMode(raw, who, mode, nowMs = Date.now()) {
  /** @type {Record<string, { mode: 'mute'|'first', name: string, at: number }>} */
  const value = {};
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(/** @type {Record<string, any>} */ (raw))) {
      const m = normalizeVoicePersonMode(v && typeof v === 'object' ? v.mode : v);
      if (!k || m === 'normal') continue;
      value[k] = { mode: m, name: String(v?.name || '').trim(), at: Number(v?.at) || 0 };
    }
  }
  const key = comeviewUserKeyForRow({ userId: String(who?.userId ?? '').trim(), name: String(who?.name ?? '').trim() });
  if (!key) return { value, key: '', changed: false };
  const next = normalizeVoicePersonMode(mode);
  const before = value[key]?.mode || 'normal';
  if (next === 'normal') delete value[key];
  else value[key] = { mode: next, name: String(who?.name ?? '').trim(), at: Number(nowMs) || 0 };
  const keys = Object.keys(value);
  if (keys.length > VOICE_PERSON_MODES_MAX) {
    const others = keys.filter((k) => k !== key).sort((a, b) => value[a].at - value[b].at);
    for (const k of others.slice(0, keys.length - VOICE_PERSON_MODES_MAX)) delete value[k];
  }
  return { value, key, changed: before !== next };
}

/**
 * 発言パネルに出す3つのボタンの HTML(押した値は data-voice-person-mode)。
 * @param {VoicePersonMode} current
 * @param {(s: string) => string} escapeHtml
 * @returns {string}
 */
export function voicePersonModeControlHtml(current, escapeHtml) {
  const cur = normalizeVoicePersonMode(current);
  const buttons = VOICE_PERSON_MODES.map((m) =>
    `<button type="button" class="nlsb-voice-person__btn${m === cur ? ' is-on' : ''}" data-voice-person-mode="${m}" aria-pressed="${m === cur ? 'true' : 'false'}">${escapeHtml(VOICE_PERSON_MODE_LABELS[m])}</button>`
  ).join('');
  return `<div class="nlsb-voice-person" role="group" aria-label="この人の読み上げ"><span class="nlsb-voice-person__label">🔊 この人の読み上げ</span>${buttons}</div>`;
}
