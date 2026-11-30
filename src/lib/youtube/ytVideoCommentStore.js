// ytVideoCommentStore.js — 動画のコメント欄のコメントを、ライブと同じ記録の箱(IndexedDB comments)に置くときの決まり(v0.1.2310)。
// 【この箱に入るもの】置き場の鍵・上限・ページの行を保存の形にすること(純関数)。
// 【この箱に入らないもの】IndexedDB の読み書き(ytIdbStore.js)・送る/受ける(content-chat-entry / background-entry)。
// りんく 2026-12-01 案A: マーケ HTML に全コメントと返信を入れる。配信中チャットの記録と混ぜないため、
//   鍵は「動画 id + ~vc」にする(同じ by_videoId の索引で、別の束として読める)。カード(storage.local)は 200 件のまま。
import { videoCommentRowsForStore } from '../videoWatch/videoCommentRows.js';

/** 1 本の動画で保存するコメントの上限(全部読むの上限 YT_COMMENT_FEED_MAX と同じ) */
export const YT_VIDEO_COMMENT_STORE_MAX = 20000;
/** 置き場の鍵の印 */
export const YT_VIDEO_COMMENT_KEY_SUFFIX = '~vc';

/** @param {unknown} videoId @returns {string} 動画のコメントの置き場の鍵(11 文字の動画 id でなければ '') */
export function ytVideoCommentStoreKey(videoId) {
  const v = String(videoId || '').trim();
  return /^[A-Za-z0-9_-]{11}$/.test(v) ? `${v}${YT_VIDEO_COMMENT_KEY_SUFFIX}` : '';
}

/**
 * ページの世界が読んだ 1 ページ分のコメント(ytCommentNextPage の行)を、保存の形にする。
 *   videoComment: true が「出どころ=コメント欄」の印。返信も同じ行(replyLevel・parentId)。
 * @param {unknown} comments
 * @param {string} videoId
 * @returns {any[]}
 */
export function ytVideoCommentRowsToStore(comments, videoId) {
  const key = ytVideoCommentStoreKey(videoId);
  if (!key || !Array.isArray(comments) || !comments.length) return [];
  return videoCommentRowsForStore(comments, { videoId: key, platform: 'youtube' }).map((r) => ({ ...r, videoComment: true, sourceVideoId: String(videoId) }));
}

/** 動画のコメントを、全部の動画あわせて何件まで置くか(約 0.4KB/件 → 約 40MB)。超えたら古い動画から消す */
export const YT_VIDEO_COMMENT_TOTAL_BUDGET = 100000;

/**
 * 記録の箱の容量が上限に近いとき、古い動画のコメント(~vc の束)から消す行を選ぶ(純関数・v0.1.2310)。
 *   ライブの記録(~vc でない束)には触らない。いま保存している動画(keepKey)は消さない。
 *   古さ = その束でいちばん新しく保存した時刻(recordedAt の最大)。
 * @param {ReadonlyArray<{ pk?: string, videoId?: string, recordedAt?: number }>} rows readAllYtCommentKeys の結果
 * @param {{ keepKey?: string, budget?: number, nearFull?: boolean, incoming?: number }} [opts]
 *   nearFull: ブラウザの保存の容量が上限に近い(navigator.storage.estimate で 8 割以上)。そのときは budget の半分まで減らす
 * @returns {{ pks: string[], videoIds: string[] }}
 */
export function pickVideoCommentEviction(rows, opts = {}) {
  const budget = Math.max(1, Math.floor(Number(opts.budget) || YT_VIDEO_COMMENT_TOTAL_BUDGET));
  const keep = String(opts.keepKey || '');
  /** @type {Map<string, { pks: string[], newest: number }>} */
  const groups = new Map();
  let total = 0;
  for (const r of Array.isArray(rows) ? rows : []) {
    const vid = String(r?.videoId || '');
    if (!vid.endsWith(YT_VIDEO_COMMENT_KEY_SUFFIX)) continue;
    const pk = String(r?.pk || '');
    if (!pk) continue;
    total += 1;
    const g = groups.get(vid) || { pks: [], newest: 0 };
    g.pks.push(pk);
    g.newest = Math.max(g.newest, Number(r?.recordedAt) || 0);
    groups.set(vid, g);
  }
  const target = opts.nearFull ? Math.floor(budget / 2) : budget;
  let need = total + Math.max(0, Math.floor(Number(opts.incoming) || 0)) - target;
  if (need <= 0 && !opts.nearFull) return { pks: [], videoIds: [] };
  const oldestFirst = [...groups.entries()].filter(([vid]) => vid !== keep).sort((a, b) => a[1].newest - b[1].newest);
  /** @type {string[]} */
  const pks = [];
  /** @type {string[]} */
  const videoIds = [];
  for (const [vid, g] of oldestFirst) {
    if (need <= 0) break;
    pks.push(...g.pks);
    videoIds.push(vid);
    need -= g.pks.length;
  }
  return { pks, videoIds };
}
