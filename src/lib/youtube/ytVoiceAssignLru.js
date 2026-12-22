// ytVoiceAssignLru.js — YouTube 系の「人ごとの声」を、最近来た人だけ上限つきで覚える(純ロジック)。
// @layer L0 — 純粋計算（副作用・ブラウザ API なし）
//
// ★経緯(2026-12-15 監査): 記録係は、来た人を1人残らず割り当て(IndexedDB yt_split_persist_v1 の voice)に
//   足し続け、新しい人が来るたびに割り当て全体を写していた({...currentMap})。人数に比例して重くなり、終わりが無い。
//   声は userKey のハッシュ(assignVoiceForUser)で決まるので、保存が無くても同じ人は同じ声になる。
//   保存が要るのは「声の候補が変わっても、最近の人の声を変えない」ためだけ。
//   → 最近来た人を上限(YT_VOICE_ASSIGN_CAP)まで覚え、それより前の人はハッシュの声にする。
//   保存済みの声は、今のハッシュと違っても勝つ(前の版から使っている人の声は上げても変わらない)。
//
// 前の版の保存(時刻 seenAt が無い)は消さずに全部引き継ぎ、いちばん古い側に並べる。
//   その人がまた来たら時刻が付いて最近の側へ移る。上限を超えている間は、新しい人が1人来るたびに
//   来ていない古い人を YT_VOICE_EVICT_PER_ADD 人まで忘れ、少しずつ上限まで縮む(一度に大量に消さない)。
//   時刻のある保存が上限を超えていたとき(上限を下げたときなど)は、読み込みで時刻の新しい順に上限まで残す。

import { assignVoiceForUser, resolveVoiceForUser } from '../voiceAssignment.js';
import { buildYtVoiceUserKey, YT_DEFAULT_STYLE_IDS } from './ytVoiceQueue.js';

/** 覚えておく最近の人の上限(1人 100 バイト前後・数百KB に収まる) */
export const YT_VOICE_ASSIGN_CAP = 3000;
/** 最後に来た時刻を書き直す間隔(同じ人のコメントのたびに書かない) */
export const YT_VOICE_SEEN_STEP_MS = 6 * 60 * 60 * 1000;
/** 上限を超えている間、新しい人1人につき忘れる人数の上限 */
export const YT_VOICE_EVICT_PER_ADD = 2;

/**
 * @typedef {{ styleId: number, pitchOffset: number, speedOffset: number, seenAt?: number }} YtVoiceBody
 * @typedef {{
 *   map: Map<string, YtVoiceBody>,
 *   dirty: Set<string>,
 *   removed: Set<string>,
 *   fresh: Set<string>,
 *   cap: number,
 * }} YtVoiceLru
 */

/**
 * 保存なしで決まる声(userKey のハッシュ × 今の声の候補)。
 * @param {string} userKey
 * @param {unknown} styleIds
 */
export function ytHashVoice(userKey, styleIds) {
  return assignVoiceForUser(userKey, styleIds);
}

/**
 * @param {unknown} body
 * @returns {body is YtVoiceBody}
 */
function isBody(body) {
  return Boolean(body && typeof body === 'object' && !Array.isArray(body) && Number.isFinite(Number(/** @type {any} */ (body).styleId)));
}

/**
 * @param {YtVoiceBody} body
 * @returns {number}
 */
function seenAtOf(body) {
  const t = Number(body.seenAt);
  return Number.isFinite(t) && t > 0 ? t : 0;
}

/**
 * 保存してある割り当て(userKey → 声)から控えを作る。
 * @param {unknown} raw
 * @param {{ cap?: number }} [opts]
 * @returns {YtVoiceLru}
 */
export function createYtVoiceAssignLru(raw, opts = {}) {
  const cap = Number.isInteger(opts.cap) && Number(opts.cap) > 0 ? Number(opts.cap) : YT_VOICE_ASSIGN_CAP;
  /** @type {[string, YtVoiceBody][]} */
  const legacy = [];
  /** @type {[string, YtVoiceBody][]} */
  const stamped = [];
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, body] of Object.entries(raw)) {
      if (!k || !isBody(body)) continue;
      (seenAtOf(body) ? stamped : legacy).push([k, body]);
    }
  }
  stamped.sort((a, b) => seenAtOf(a[1]) - seenAtOf(b[1]));
  const dropCount = Math.max(0, stamped.length - cap);
  /** @type {Set<string>} */
  const removed = new Set(stamped.slice(0, dropCount).map(([k]) => k));
  const map = new Map([...legacy, ...stamped.slice(dropCount)]);
  return { map, dirty: new Set(), removed, fresh: new Set(), cap };
}

/**
 * @param {YtVoiceLru} st
 */
function evictForAdd(st) {
  let n = 0;
  for (const key of st.map.keys()) {
    if (st.map.size <= st.cap || n >= YT_VOICE_EVICT_PER_ADD) break;
    st.map.delete(key);
    st.dirty.delete(key);
    if (st.fresh.has(key)) st.fresh.delete(key);
    else st.removed.add(key);
    n += 1;
  }
}

/**
 * コメントした人の声を決める。覚えている人は保存の声、それ以外はハッシュの声(覚えて書き出し待ちへ)。
 * 控えはその場で書き換える(割り当て全体を写さない)。
 * @param {YtVoiceLru} st
 * @param {string} channelKeySource channelId(無ければ名前)
 * @param {unknown} styleIds 今の声の候補
 * @param {number} now
 * @param {{ remember?: boolean }} [opts] remember: false = 控えを変えずに声だけ決める。
 *   さかのぼって読んだ過去分(skipVoice)の人を「いま来た人」として覚えると、数分で上限まで埋まり、
 *   いま話している人が忘れられる(2026-12-22 Twitch 実測: 33,800件中 32,716件が過去分)。
 * @returns {{ userKey: string, styleId: number, pitchOffset: number, speedOffset: number, added: boolean }}
 */
export function ytVoiceLruResolve(st, channelKeySource, styleIds, now, { remember = true } = {}) {
  const userKey = buildYtVoiceUserKey(channelKeySource);
  // 候補が空なら既定の候補(resolveYtVoiceForChannel と同じ扱い)
  const styles = Array.isArray(styleIds) && styleIds.length > 0 ? styleIds : Array.from(YT_DEFAULT_STYLE_IDS);
  const t = Number(now) || 0;
  const body = st.map.get(userKey);
  if (body) {
    const voice = resolveVoiceForUser(userKey, { [userKey]: body }, styles);
    const seenAt = seenAtOf(body);
    // 前の版の人(時刻なし)は初めて来たときに必ず時刻を付ける
    if (remember && (!seenAt || t - seenAt >= YT_VOICE_SEEN_STEP_MS)) {
      st.map.delete(userKey);
      st.map.set(userKey, { ...body, seenAt: t });
      st.dirty.add(userKey);
    }
    return { userKey, ...voice, added: false };
  }
  const voice = ytHashVoice(userKey, styles);
  if (!remember) return { userKey, ...voice, added: false };
  st.map.set(userKey, { ...voice, seenAt: t });
  st.dirty.add(userKey);
  // 消す予定だった人(保存がある人)が戻ってきたら、消さずに上書きする
  if (st.removed.has(userKey)) st.removed.delete(userKey);
  else st.fresh.add(userKey);
  evictForAdd(st);
  return { userKey, ...voice, added: true };
}

/**
 * @param {YtVoiceLru | null | undefined} st
 * @returns {boolean}
 */
export function ytVoiceLruHasWrites(st) {
  return Boolean(st && (st.dirty.size > 0 || st.removed.size > 0));
}

/**
 * 書き出し待ちを取り出す(変わった人の声と、忘れた人のキー)。取り出した分は書き出し待ちから外れる。
 * @param {YtVoiceLru} st
 * @returns {{ put: Record<string, YtVoiceBody>, remove: string[] }}
 */
export function ytVoiceLruTakeWrites(st) {
  /** @type {Record<string, YtVoiceBody>} */
  const put = {};
  for (const key of st.dirty) {
    const body = st.map.get(key);
    if (body) put[key] = body;
  }
  const remove = [...st.removed];
  st.dirty.clear();
  st.removed.clear();
  st.fresh.clear();
  return { put, remove };
}

/**
 * 書き出しに失敗したとき、取り出した分を書き出し待ちへ戻す(その後に変わった分は今の控えが正)。
 * @param {YtVoiceLru} st
 * @param {{ put: Record<string, unknown>, remove: string[] }} writes
 */
export function ytVoiceLruRestoreWrites(st, writes) {
  for (const key of Object.keys(writes?.put || {})) {
    if (st.map.has(key)) st.dirty.add(key);
    else st.removed.add(key);
  }
  for (const key of writes?.remove || []) {
    if (!st.map.has(key)) st.removed.add(key);
  }
}

/**
 * @param {YtVoiceLru | null | undefined} st
 * @returns {number}
 */
export function ytVoiceLruSize(st) {
  return st ? st.map.size : 0;
}
