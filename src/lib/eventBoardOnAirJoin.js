/**
 * 「参加者全員の順位を見る」の行に「配信中」と放送を開くリンクを付けるための突き合わせ（純関数・2026-12-14・#1358）。
 *
 * 2つのデータ:
 *   - 順位表の行（auditionEventRankingApi.js の normalizeAuditionFullRankingPages）: id = audition の item_id。
 *     type（item_type）が 'user' のとき id はニコニコの数値 user id。
 *   - 参加番組の名簿（content が nls_event_participation_<lv> に保存。eventParticipationProgramsApi.js の
 *     pickEventParticipationOnAir）: onAir = [{ uid, programId }]。uid は programProvider.programProviderId
 *     （数値 user id）。順位は持たない。
 *
 * 突き合わせの鍵 = 数値 user id。行の type が 'user' 以外（channel など）と分かっているときは付けない
 * （数字がたまたま同じでも誤リンクしない）。type が空のときは user とみなす（API が項目を省いても動く）。
 *
 * 「配信中」は古いと嘘になるので、保存から EVENT_ONAIR_FRESH_MS を過ぎたデータは使わない
 * （content は配信を開いている間 12 秒おきに取り直す）。
 */
import { ageMsOf } from './timeAuthority.js';

/** 「配信中」を信じてよい保存からの時間。 */
export const EVENT_ONAIR_FRESH_MS = 5 * 60_000;

const UID_RE = /^[1-9]\d{0,17}$/;
/** 参加番組 API の programId は lv 形式。この形だけを放送リンクにする（任意 URL を作らない）。 */
const LV_RE = /^lv\d{1,15}$/;
const WATCH_PREFIX = 'https://live.nicovideo.jp/watch/';

/**
 * 放送の lv から watch URL を作る。lv 形式でなければ ''。
 * @param {unknown} programId
 * @returns {string}
 */
export function eventWatchUrlFromProgramId(programId) {
  const lv = String(programId == null ? '' : programId).trim().toLowerCase();
  return LV_RE.test(lv) ? WATCH_PREFIX + lv : '';
}

/**
 * eventWatchUrlFromProgramId が作る形の URL か（HTML に出す直前の念押し）。
 * @param {unknown} url
 * @returns {boolean}
 */
export function isEventWatchUrl(url) {
  const u = String(url == null ? '' : url);
  return u.startsWith(WATCH_PREFIX) && eventWatchUrlFromProgramId(u.slice(WATCH_PREFIX.length)) === u;
}

/**
 * 保存値から「uid → 放送 lv（開けないときは ''）」を作る。古い・形が違うときは空。
 * @param {unknown} stored chrome.storage.local の nls_event_participation_<lv> の値
 * @param {number} now
 * @returns {Map<string, string>}
 */
export function buildOnAirByUserId(stored, now) {
  /** @type {Map<string, string>} */
  const map = new Map();
  if (!stored || typeof stored !== 'object') return map;
  const s = /** @type {Record<string, any>} */ (stored);
  const age = ageMsOf(s.capturedAt, now); // 時点の読み方は timeAuthority に任せる
  if (age == null || age > EVENT_ONAIR_FRESH_MS) return map;
  if (!Array.isArray(s.onAir)) return map;
  for (const e of s.onAir) {
    if (!e || typeof e !== 'object') continue;
    const uid = String(e.uid == null ? '' : e.uid).trim();
    if (!UID_RE.test(uid)) continue;
    const programId = eventWatchUrlFromProgramId(e.programId) ? String(e.programId).trim().toLowerCase() : '';
    if (!map.has(uid) || (!map.get(uid) && programId)) map.set(uid, programId);
  }
  return map;
}

/**
 * 行に live を付ける。配信中でなければ null、配信中なら { watchUrl }（lv が無ければ watchUrl は ''）。
 * @template {{ id: string, type?: string }} T
 * @param {T[]} rows
 * @param {Map<string, string>} onAir buildOnAirByUserId の結果
 * @returns {Array<T & { live: { watchUrl: string } | null }>}
 */
export function attachEventBoardOnAir(rows, onAir) {
  return (Array.isArray(rows) ? rows : []).map((r) => {
    const type = String(r && r.type != null ? r.type : '').trim();
    const id = String(r && r.id != null ? r.id : '');
    const joinable = (type === '' || type === 'user') && onAir.has(id);
    return {
      ...r,
      live: joinable ? { watchUrl: eventWatchUrlFromProgramId(onAir.get(id)) } : null
    };
  });
}
