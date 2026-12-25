// ytVideoCommentArchive.js — 動画・録画のコメントを、マーケHTML のために記録の箱(ライブと同じ yt_kirameki_db)へ控える・読む(v0.1.2310)。
// 【この箱に入るもの】控えを書く順番待ち・上限を超えたときに古い動画から消すこと・控えを読むこと(background だけが使う)
// 【この箱に入らないもの】決まり(鍵・行の形・上限・消す順 = src/lib/videoWatch/videoCommentArchive.js)・通信・タイマー・Observer
// 【書けるstorageキー】なし(IndexedDB の記録の箱の、鍵の頭が 'vc:' の行だけ。ライブの記録の行には触らない)
import {
  appendYtStreamCommentsIdb,
  getYtStreamCommentsByVideoId,
  scanYtCommentsByVideoIdPrefix,
  deleteOldestYtCommentsOfVideo,
} from './ytIdbStore.js';
import {
  VIDEO_ARCHIVE_KEY_PREFIX,
  VIDEO_ARCHIVE_CAP,
  VIDEO_ARCHIVE_PRUNE_TO,
  isVideoArchiveKey,
  planVideoArchivePrune,
} from '../../src/lib/videoWatch/videoCommentArchive.js';

/** 書く順番待ち(1 本ずつ。ライブの記録の順番待ちとは別なので、ライブの保存を待たせない) */
let chain = Promise.resolve();
/**
 * この起動の間に控えた番号と、アイコンの URL も控えたか(鍵ごと・直近 3 本)。同じ 2 万件を 15 秒ごとに書き直さない。
 *   YouTube は画面に近づくまで顔の URL が無いので、あとから URL が付いた行は 1 度だけ書き足す。
 * @type {Map<string, Map<string, boolean>>}
 */
const seenByKey = new Map();

/** 計器: 最後に控えた/消した様子(デバッグ用・メモリだけ) */
export const videoCommentArchiveDiag = { lastKey: '', lastAdded: 0, lastTotal: 0, lastDropped: 0, lastTrimmed: 0, lastError: '' };

/**
 * @param {string} key
 * @param {any[]} rows videoArchiveRowsFromRecordRows の行
 * @param {{ cap?: number, target?: number }} limits
 */
async function writeArchive(key, rows, limits) {
  const cap = Number(limits.cap) > 0 ? Math.floor(Number(limits.cap)) : VIDEO_ARCHIVE_CAP;
  const target = Number(limits.target) > 0 ? Math.floor(Number(limits.target)) : VIDEO_ARCHIVE_PRUNE_TO;
  const res = await appendYtStreamCommentsIdb(key, rows);
  videoCommentArchiveDiag.lastKey = key;
  videoCommentArchiveDiag.lastAdded = Array.isArray(res?.newlyAdded) ? res.newlyAdded.length : 0;
  // 上限の確かめは鍵だけ数える(中身は読まない)。超えたときだけ中身を読んで消す順を決める
  const scan = await scanYtCommentsByVideoIdPrefix(VIDEO_ARCHIVE_KEY_PREFIX);
  let total = 0;
  for (const n of Object.values(scan.counts)) total += n;
  videoCommentArchiveDiag.lastTotal = total;
  if (total <= cap) return;
  const full = await scanYtCommentsByVideoIdPrefix(VIDEO_ARCHIVE_KEY_PREFIX, { withLastAt: true });
  const plan = planVideoArchivePrune({ counts: full.counts, lastAt: full.lastAt, keepKey: key, cap, target });
  let dropped = 0;
  for (const k of plan.dropKeys) {
    dropped += await deleteOldestYtCommentsOfVideo(k);
    seenByKey.delete(k);
  }
  const trimmed = plan.trimKeep > 0 ? await deleteOldestYtCommentsOfVideo(key, plan.trimKeep) : 0;
  if (trimmed > 0) seenByKey.delete(key);
  videoCommentArchiveDiag.lastDropped = dropped;
  videoCommentArchiveDiag.lastTrimmed = trimmed;
}

/**
 * 控えに足す(新しい番号の分だけ)。順番待ちに入れて、すぐ返る。失敗しても視聴・ライブの記録は止めない。
 * @param {string} key videoArchiveKey の鍵('vc:…')
 * @param {any[]} rows videoArchiveRowsFromRecordRows の行
 * @param {{ cap?: number, target?: number }} [limits] 試験用(省くと決まりの 20,000 / 18,000)
 * @returns {Promise<void>}
 */
export function queueVideoCommentArchive(key, rows, limits = {}) {
  if (!isVideoArchiveKey(key) || !Array.isArray(rows) || !rows.length) return chain;
  let seen = seenByKey.get(key);
  if (!seen) {
    seen = new Map();
    seenByKey.set(key, seen);
    while (seenByKey.size > 3) seenByKey.delete(/** @type {string} */ (seenByKey.keys().next().value));
  }
  const s = seen;
  const fresh = rows.filter((r) => {
    if (!r || !r.commentId) return false;
    const hadIcon = s.get(String(r.commentId));
    return hadIcon === undefined || (!hadIcon && !!r.iconUrl);
  });
  if (!fresh.length) return chain;
  for (const r of fresh) s.set(String(r.commentId), !!r.iconUrl);
  chain = chain
    .then(() => writeArchive(key, fresh, limits))
    .catch((err) => {
      // 書けなかった分は次の知らせで書き直す
      for (const r of fresh) s.delete(String(r.commentId));
      videoCommentArchiveDiag.lastError = String(err && /** @type {any} */ (err).message || err).slice(0, 120);
    });
  return chain;
}

/**
 * 控えを読む(古い順)。控えが無い・読めないときは []。
 * @param {string} key
 * @returns {Promise<any[]>}
 */
export async function readVideoCommentArchive(key) {
  if (!isVideoArchiveKey(key) && !/^vrec:(?:lv[0-9]+|(?:sm|so|nm)[0-9]+)$/.test(key)) return [];
  await chain.catch(() => {});
  try {
    const recorded = await getYtStreamCommentsByVideoId(key.replace(/^vc:/, 'vrec:'));
    if (recorded.length) return recorded.filter(r => r.id !== '__video_card__');
    const rows = await getYtStreamCommentsByVideoId(key);
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}
