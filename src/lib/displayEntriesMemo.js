/**
 * 横の欄・ポップアップの「表示用の行」(buildDisplayCommentEntries の結果)を使い回してよいか。
 *
 * v0.1.649 からの記憶は「同じ配列・同じ番組なら前回の結果を返す」だった。#1588 で表示用の行は
 * 視聴スナップショット(vposBaseTime と配信開始)を見て昔の公式番組の行の時刻を直すようになったので、
 * スナップショットが最初の描画より後から届くと、配列が変わらない限り(終わったタイムシフトなど)
 * 直す前の時刻(10 分遅い)のまま居座っていた。直す材料の印(timeKey)も記憶の鍵に入れる。
 *   印はメモリ上のスナップショットから作るだけ(保存場所は読まない)。
 */

import { beginBasedVposFixFromSnapshot } from './vposBase.js';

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
 * 前回の表示用の行をそのまま使ってよいか(配列は参照で比べる・中身は見ない)。
 * @param {{ arr?: unknown, lv?: unknown, timeKey?: unknown } | null | undefined} memo
 * @param {unknown} arr
 * @param {unknown} lv
 * @param {string} timeKey displayEntriesTimeKey の値
 * @returns {boolean}
 */
export function canReuseDisplayEntriesMemo(memo, arr, lv, timeKey) {
  return Boolean(memo) && memo?.arr === arr && memo?.lv === lv && (memo?.timeKey ?? '') === timeKey;
}
