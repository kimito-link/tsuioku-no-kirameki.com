/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】同じ放送 ID に積まれた 60 秒ごとの記録(nls_broadcast_summary_v1 の行)・保存コメントを「1 回の配信」ごとに分ける純関数、
 *   分けた番組の見せる名前(「ch2525 12/15」)
 * 【この箱に入らないもの】IndexedDB / storage / DOM / chrome.*(行を読むのは broadcastSessionSummaryDb.js)
 * 【書けるstorageキー】なし
 * 【正本宣言】「ch… の行をどこで前の番組と切るか(間の長さ)」「記録の上限で切られたいちばん古い番組とみなす条件」と「分けた番組の名前の付け方」はこのファイルのみ
 *
 * なぜ要るか(2026-12-22):
 *   ch…(チャンネル放送)の行は同じ ch… に毎週別の番組が積まれる(chStorageLiveId.js の前の記録・番組が決まらないときの退避)。
 *   popup の「前回の配信」カードは最新の番組の行だけを見ていたが、HTML レポート・マーケ・メディアキットは ch… の全部の行を読み、
 *   先週の番組の来場者数(累計の一番大きい値)をそのまま今週の値として出していた。
 *   lv… は 1 番組 1 ID なので切らない。
 */

import { toEpochMs } from './timeAuthority.js';

/**
 * ch… の行で、前の行からこれより間が空いたら前の番組の行とみなす
 * (パネルを閉じていた間の隙間より十分長く、毎週の番組の間隔より十分短い)。
 */
export const BROADCAST_CH_SESSION_GAP_MS = 6 * 60 * 60 * 1000;

/**
 * @template {{ capturedAt?: unknown }} T
 * @param {ReadonlyArray<T|null|undefined>|null|undefined} rows 順不同
 * @param {unknown} liveId 行が積まれていた放送 ID
 * @returns {T[][]} 古い配信から順。各配信の行は capturedAt の古い順。capturedAt が読めない行は落とす
 */
export function splitBroadcastSessionRows(rows, liveId) {
  /** @type {Array<{ at: number, r: T }>} */
  const list = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    const at = r && typeof r === 'object' ? toEpochMs(r.capturedAt) : 0; // 時点の読み方は timeAuthority の正本
    if (at > 0) list.push({ at, r: /** @type {T} */ (r) });
  }
  list.sort((a, b) => a.at - b.at);
  if (!list.length) return [];
  if (!String(liveId ?? '').trim().toLowerCase().startsWith('ch')) return [list.map((x) => x.r)];
  /** @type {T[][]} */
  const sessions = [[list[0].r]];
  for (let i = 1; i < list.length; i += 1) {
    if (list[i].at - list[i - 1].at > BROADCAST_CH_SESSION_GAP_MS) sessions.push([]);
    sessions[sessions.length - 1].push(list[i].r);
  }
  return sessions;
}

/**
 * 記録の上限(1 キー rowCap 行・古い行から消す)で、ch… のいちばん古い番組が途中から先しか残っていないか。
 * 毎週の番組が積まれて上限を超えると、いちばん古い番組は前の方の行が消され、短い 1 回の配信に見える
 * (例: 毎週 210 行 × 4 週 = 840 行 → 古い 120 行が消え、いちばん古い番組は 90 行)。
 * 読めた行が上限に届いていて番組が 2 つ以上あれば、いちばん古い番組は切られたとみなす(見せる側で外すだけ・記録は書き換えない)。
 * 番組が 1 つだけ(12 時間を超えた 1 回の配信)・ch… 以外(lv… は 1 番組 1 ID)は false。
 * @param {unknown} liveId
 * @param {number} sessionCount splitBroadcastSessionRows で分けた番組の数
 * @param {number} rowCount 読めた行の数
 * @param {number|undefined} rowCap 1 キーの行の上限(分からなければ undefined = 外さない)
 * @returns {boolean}
 */
export function isOldestBroadcastSessionCut(liveId, sessionCount, rowCount, rowCap) {
  return isChKey(liveId) && sessionCount > 1 && typeof rowCap === 'number' && rowCap > 0 && rowCount >= rowCap;
}

/**
 * 最新の 1 回の配信の行だけ(capturedAt の古い順)。無ければ空。
 * @template {{ capturedAt?: unknown }} T
 * @param {ReadonlyArray<T|null|undefined>|null|undefined} rows 順不同
 * @param {unknown} liveId
 * @returns {T[]}
 */
export function latestBroadcastSessionRows(rows, liveId) {
  const sessions = splitBroadcastSessionRows(rows, liveId);
  return sessions.length ? sessions[sessions.length - 1] : [];
}

/**
 * 書き出し(HTML レポート・マーケ)に使うコメントを、ch… は最新の番組の分だけにする。
 * ch… の保存キーには毎週の番組のコメントが積まれる(chStorageLiveId.js の退避)ので、全部を使うと
 * 「保存コメント数」・よく書いた人の順位・1 分あたりのコメント・コメント一覧に先週の番組が混ざる。
 * 切り方は splitBroadcastSessionRows と同じ(capturedAt の間が BROADCAST_CH_SESSION_GAP_MS より空いたら前の番組)。
 * - ch… 以外(lv… など)は受け取った配列をそのまま返す
 * - capturedAt が読めない行は、どの番組の行か決められないので落とさない
 * - 並びは受け取った順のまま。何も外さないときは受け取った配列をそのまま返す
 * @template T 行の形は問わない(capturedAt だけ読む)
 * @param {T[]} comments
 * @param {unknown} liveId
 * @returns {T[]}
 */
export function latestBroadcastSessionComments(comments, liveId) {
  if (!Array.isArray(comments) || !String(liveId ?? '').trim().toLowerCase().startsWith('ch')) return comments;
  const rows = /** @type {ReadonlyArray<{ capturedAt?: unknown }>} */ (/** @type {unknown} */ (comments));
  const latest = latestBroadcastSessionRows(rows, liveId);
  if (!latest.length) return comments;
  const startMs = toEpochMs(latest[0].capturedAt);
  const kept = comments.filter((_, i) => {
    const c = rows[i];
    const at = c && typeof c === 'object' ? toEpochMs(c.capturedAt) : 0;
    return at <= 0 || at >= startMs;
  });
  return kept.length === comments.length ? comments : kept;
}

/** @param {unknown} liveId */
const isChKey = (liveId) => String(liveId ?? '').trim().toLowerCase().startsWith('ch');

/** @param {number} ms @param {boolean} withTime @param {boolean} [withYear] */
function jstDateText(ms, withTime, withYear = false) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Tokyo', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).formatToParts(ms).map((x) => [x.type, x.value])
  );
  const day = withYear ? `${p.year}/${p.month}/${p.day}` : `${p.month}/${p.day}`;
  return withTime ? `${day} ${p.hour}:${p.minute}` : day;
}

/**
 * ch… の保存キーから分けた 1 回の番組の名前。「ch2525 12/15」(始まった日・日本時間)。
 * 同じ日に 2 つあるとき(withTime)は「ch2525 12/15 21:00」。始まりが分からなければ保存キーのまま。
 * 別の年の同じ月/日の番組があるとき(withYear)は「ch2525 2025/12/15」(保存コメントは消さずに積まれるので 1 年前の週も残る)。
 * @param {unknown} liveId 保存キー(ch…)
 * @param {number} startMs 番組のいちばん古い行の時刻
 * @param {boolean} [withTime]
 * @param {boolean} [withYear]
 * @returns {string}
 */
export function broadcastProgramLabel(liveId, startMs, withTime = false, withYear = false) {
  const key = String(liveId ?? '').trim();
  return startMs > 0 ? `${key} ${jstDateText(startMs, withTime, withYear)}` : key;
}

/**
 * グラフの軸に置く短い名前(max 文字まで)。日付付きの名前は日付を残し、それ以外は max-1 文字 + …。
 * @param {unknown} label
 * @param {number} [max]
 * @returns {string}
 */
export function compactBroadcastLabel(label, max = 12) {
  const s = String(label ?? '');
  if (s.length <= max) return s;
  const dated = s.match(/^\S+ ((?:\d{4}\/)?\d{1,2}\/\d{1,2}(?: \d{2}:\d{2})?)$/);
  return dated ? dated[1] : `${s.slice(0, max - 1)}…`;
}

/**
 * 過去の配信の一覧で、ch… の保存キーを 1 回の番組ごとに分ける(見せる側だけ・記録は書き換えない)。
 * ch… の保存キーには毎週の番組が積まれるので、そのままだと何週分もが「1 回の配信」に混ざる。
 * - ch… は splitBroadcastSessionRows と同じ切り方で番組ごとに 1 つにし、liveId を broadcastProgramLabel の名前にする
 *   (同じ日に 2 つあればどちらにも時刻を付け、別の年の同じ月/日があれば年を付ける)。時刻の読めない行は落とす
 * - currentLiveId と同じ ch… は、最新の番組(=今の配信)を外す
 * - lv… などは受け取ったものをそのまま
 * @template {{ liveId: string, comments: unknown[] }} B
 * @param {ReadonlyArray<B>} broadcasts
 * @param {unknown} [currentLiveId]
 * @returns {B[]} 受け取った順。ch… の中は新しい番組から
 */
export function splitPastBroadcastPrograms(broadcasts, currentLiveId) {
  const current = String(currentLiveId ?? '').trim().toLowerCase();
  /** @type {B[]} */
  const out = [];
  for (const b of broadcasts) {
    const key = String(b?.liveId ?? '').trim();
    if (!isChKey(key)) {
      out.push(b);
      continue;
    }
    const rows = /** @type {Array<{ capturedAt?: unknown }>} */ (Array.isArray(b.comments) ? b.comments : []);
    const sessions = splitBroadcastSessionRows(rows, key);
    if (key.toLowerCase() === current) sessions.pop();
    const starts = sessions.map((s) => toEpochMs(s[0].capturedAt));
    const days = starts.map((ms) => jstDateText(ms, false, true)); // 「同じ日」は年まで見る
    const monthDays = starts.map((ms) => jstDateText(ms, false));
    for (let i = sessions.length - 1; i >= 0; i -= 1) {
      const sameDay = days.filter((d) => d === days[i]).length > 1;
      const otherYear = monthDays.some((md, j) => md === monthDays[i] && days[j] !== days[i]); // 年だけ違う同じ月/日
      out.push(/** @type {B} */ ({ ...b, liveId: broadcastProgramLabel(key, starts[i], sameDay, otherYear), comments: sessions[i] }));
    }
  }
  return out;
}
