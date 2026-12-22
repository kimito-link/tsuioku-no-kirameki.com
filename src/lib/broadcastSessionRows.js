/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】同じ放送 ID に積まれた 60 秒ごとの記録(nls_broadcast_summary_v1 の行)・保存コメントを「1 回の配信」ごとに分ける純関数
 * 【この箱に入らないもの】IndexedDB / storage / DOM / chrome.*(行を読むのは broadcastSessionSummaryDb.js)
 * 【書けるstorageキー】なし
 * 【正本宣言】「ch… の行をどこで前の番組と切るか(間の長さ)」はこのファイルのみ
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
