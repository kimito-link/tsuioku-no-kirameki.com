/**
 * 横の欄・ポップアップの「表示用の行」(buildDisplayCommentEntries の結果)を使い回してよいか。
 *
 * v0.1.649 からの記憶は「同じ配列・同じ番組なら前回の結果を返す」だった。#1588 で表示用の行は
 * 視聴スナップショット(vposBaseTime と配信開始)を見て昔の公式番組の行の時刻を直すようになったので、
 * スナップショットが最初の描画より後から届くと、配列が変わらない限り(終わったタイムシフトなど)
 * 直す前の時刻(10 分遅い)のまま居座っていた。直す材料の印(timeKey)も記憶の鍵に入れる。
 *   印はメモリ上のスナップショットから作るだけ(保存場所は読まない)。
 * 表示用の行は自分の送信の控えからも仮の行「送信中」を足すので、その印(displayEntriesSelfKey)も鍵に入れる。
 */

import { beginBasedVposFixFromSnapshot } from './vposBase.js';
import { isUnconfirmedSelfPostedRecentExpired } from './selfPostedMatcher.js';

/**
 * 表示用の行の時刻の直し方の印。直す材料が無ければ ''。
 * @param {unknown} snapshot その番組の視聴スナップショット(メモリ上のもの)
 * @param {unknown} liveId
 * @returns {string}
 */
export function displayEntriesTimeKey(snapshot, liveId) {
  return beginBasedVposFixFromSnapshot(snapshot, liveId)?.key || '';
}

/**
 * 自分の送信の仮の行「送信中」(buildDisplayCommentEntries → buildPendingSelfPostedRows)の作り方の印。
 *   仮の行は行の配列でなく、自分の送信の控え(selfPostedRecentsCache)・今の時刻(時間切れの窓)・
 *   スナップショットの自分の ID/名前/アイコンから作る。配列が同じあいだ(2 万行以上の記録の描き直し・
 *   1 回の描き直しの中の何度かの描画)は、送った直後の「送信中」が出ず、窓が過ぎても消えず、
 *   後から届いた自分のアイコンも載らなかった。
 *   この配信の控えが無ければ ''(ほとんどの配信で記憶を外さない)。控えは最大 48 件なので毎回数えても軽い。
 * @param {unknown} recents selfPostedRecentsCache(メモリ上の控え・保存場所は読まない)
 * @param {unknown} liveId
 * @param {unknown} snapshot
 * @param {number} now epoch ms
 * @returns {string}
 */
export function displayEntriesSelfKey(recents, liveId, snapshot, now) {
  const lid = String(liveId || '').trim().toLowerCase();
  if (!lid || !Array.isArray(recents) || !recents.length) return '';
  let mark = '';
  for (const it of recents) {
    if (String(it?.liveId || '').trim().toLowerCase() !== lid) continue;
    const late = it?.unconfirmed === true ? (isUnconfirmedSelfPostedRecentExpired(it, now) ? 'x' : 'u') : '';
    mark += `${Number(it?.at) || 0}${late},`;
  }
  if (!mark) return '';
  const s = /** @type {{ viewerUserId?: unknown, viewerNickname?: unknown, viewerAvatarUrl?: unknown } | null | undefined} */ (snapshot);
  // 仮の行の id は控え全体の中の位置を使うので、全体の件数も入れる
  return `${recents.length}:${mark}|${String(s?.viewerUserId || '')}|${String(s?.viewerNickname || '')}|${String(s?.viewerAvatarUrl || '')}`;
}

/**
 * 表示用の行の記憶の鍵(時刻の直し方の印 + 自分の送信の仮の行の印)。
 * @param {unknown} snapshot watchMetaCache.snapshot
 * @param {unknown} liveId
 * @param {unknown} recents selfPostedRecentsCache
 * @param {number} now epoch ms
 * @returns {string}
 */
export function displayEntriesMemoKey(snapshot, liveId, recents, now) {
  return `${displayEntriesTimeKey(snapshot, liveId)}#${displayEntriesSelfKey(recents, liveId, snapshot, now)}`;
}

/**
 * 前回の表示用の行をそのまま使ってよいか(配列は参照で比べる・中身は見ない)。
 * @param {{ arr?: unknown, lv?: unknown, key?: unknown } | null | undefined} memo
 * @param {unknown} arr
 * @param {unknown} lv
 * @param {string} key displayEntriesMemoKey の値
 * @returns {boolean}
 */
export function canReuseDisplayEntriesMemo(memo, arr, lv, key) {
  return Boolean(memo) && memo?.arr === arr && memo?.lv === lv && (memo?.key ?? '') === key;
}
