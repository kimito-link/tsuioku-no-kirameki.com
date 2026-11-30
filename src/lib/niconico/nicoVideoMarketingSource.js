/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】ニコニコ動画の動画ページから、マーケHTML(marketing-export.html?lv=<動画ID>)を開く入口の判定と、
 *   ニコ動の動画のカード(nls_nico_video_watch_card_v1)をレポートの入力(コメントの行・公式の数)にする変換
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.* / 新しい Observer / タイマー
 * 【書けるstorageキー】なし(読むのは呼び出し側)
 * 【正本宣言】「ニコ動の動画でマーケHTML を開く ID」と「ニコ動のカード → レポートの入力」はこのファイル。
 *
 * v0.1.2288: ニコ動の動画では横の欄の ID 判定が lv/ch だけ(broadcastUrl.js)でマーケHTML を開けず、
 *   開いても記録(IndexedDB)の行が無いので「コメントが0件です」で止まっていた。
 *   ニコ動のカードは videoRows を持たず、人ごと(behavior.rows)に本文(comments)が付く形なので、そこから行を作る。
 *   匿名(184)の人は人ごとにまとめられて本文が残らないため、行にならない(作らない)。
 */

import { VIDEO_ROWS_CAP } from '../videoWatch/videoCommentRows.js';
import { videoMetricCount } from '../videoWatch/videoFacts.js';

/** マーケHTML の書き出しが受け付けるニコ動の動画 ID(marketing-export-entry.js の isExportProgramId と同じ形) */
const NICO_VIDEO_MARKETING_ID_RE = /^(sm|so|nm)\d{1,15}$/;

/** @param {unknown} id */
export function isNicoVideoMarketingId(id) {
  return NICO_VIDEO_MARKETING_ID_RE.test(String(id || '').trim().toLowerCase());
}

/**
 * 横の欄が照合している前面の動画ページの身元(videoPageIdentityForSidePanel)から、マーケHTML を開く ID。
 *   ニコ動の動画でなければ ''。
 * @param {{ service?: string, key?: string } | null | undefined} identity
 */
export function nicoVideoMarketingIdOf(identity) {
  if (!identity || String(identity.service || '') !== 'niconico') return '';
  const id = String(identity.key || '').trim().toLowerCase();
  return isNicoVideoMarketingId(id) ? id : '';
}

/**
 * マーケHTML のボタンが開く ID。ニコ動の動画を見ているときは、その動画(前に見ていたライブの lv を開かない)。
 *   それ以外は今までどおり(横の欄の params の liveId → 保存ボタンの liveId)。
 * @param {unknown} panelLiveId
 * @param {unknown} exportLiveId
 * @param {{ service?: string, key?: string } | null | undefined} identity
 */
export function marketingExportLidForPanel(panelLiveId, exportLiveId, identity) {
  const nico = nicoVideoMarketingIdOf(identity);
  if (nico) return nico;
  return String(panelLiveId || exportLiveId || '').trim().toLowerCase();
}

/**
 * 保存してあるカードが、この動画のものか。
 * @param {any} wrap  { videoId, at, card }
 * @param {string} videoId
 */
function wrapIsFor(wrap, videoId) {
  const vid = String(videoId || '').trim().toLowerCase();
  if (!vid || !wrap || typeof wrap !== 'object' || !wrap.card || typeof wrap.card !== 'object') return false;
  return String(wrap.videoId || wrap.card.videoId || '').trim().toLowerCase() === vid;
}

/**
 * ニコ動のカードの人ごとの本文を、記録の行(StoredComment)と同じ形にする。古い順。行は VIDEO_ROWS_CAP まで。
 * @param {any} wrap
 * @param {string} videoId
 * @param {{ nowMs?: number }} [opts]
 * @returns {import('../commentRecord.js').StoredComment[]}
 */
export function nicoVideoExportCommentsFromCard(wrap, videoId, opts = {}) {
  if (!wrapIsFor(wrap, videoId)) return [];
  const vid = String(videoId).trim().toLowerCase();
  const now = Number(opts.nowMs) > 0 ? Math.floor(Number(opts.nowMs)) : Number(wrap.at) > 0 ? Math.floor(Number(wrap.at)) : 0;
  const people = Array.isArray(wrap.card?.behavior?.rows) ? wrap.card.behavior.rows : [];
  /** @type {import('../commentRecord.js').StoredComment[]} */
  const out = [];
  const seen = new Set();
  let seq = 0;
  for (const p of people) {
    if (!p || typeof p !== 'object' || p.isAnonymous === true) continue;
    const userId = String(p.id || '').trim();
    if (!userId || !Array.isArray(p.comments)) continue;
    for (const c of p.comments) {
      const text = String(c?.text || '').trim();
      if (!text) continue;
      const cid = String(c?.id || '').trim();
      const id = cid ? `vid:${vid}:${cid}` : `vid:${vid}:${userId}:${seq}`;
      seq += 1;
      if (seen.has(id)) continue;
      seen.add(id);
      const at = Number(c?.at) > 0 ? Math.floor(Number(c.at)) : Number(p.pageAt) > 0 ? Math.floor(Number(p.pageAt)) : now;
      out.push({
        id,
        liveId: vid,
        text: text.slice(0, 600),
        userId,
        nickname: String(p.name || '').trim().slice(0, 80),
        ...(/^https:\/\//i.test(String(p.avatarUrl || '')) ? { avatarUrl: String(p.avatarUrl) } : {}),
        // 同じ時刻のものは、ページに出ていた順(先の行ほど新しい)を保つ
        capturedAt: Math.max(0, at - seq),
      });
    }
  }
  out.sort((a, b) => Number(a.capturedAt) - Number(b.capturedAt));
  return out.length > VIDEO_ROWS_CAP ? out.slice(out.length - VIDEO_ROWS_CAP) : out;
}

/**
 * ニコ動のカードから、書き出しが読むスナップショット(watch のスナップショットと同じ名前)を作る。合わなければ null。
 *   公式の数は再生・コメント・いいね(高評価)・マイリストだけ。読めていないものは null(0 にしない)。
 * @param {any} wrap
 * @param {string} videoId
 */
export function nicoVideoExportSnapshotFromCard(wrap, videoId) {
  if (!wrapIsFor(wrap, videoId)) return null;
  const card = wrap.card;
  const facts = card.facts && typeof card.facts === 'object' ? card.facts : {};
  const title = String(card.title || '').trim();
  return {
    platform: 'niconico',
    title,
    broadcastTitle: title,
    broadcasterName: String(card.ownerName || '').trim(),
    broadcasterUserId: String(card.ownerId || '').trim(),
    platformFacts: {
      platform: 'niconico',
      contentKind: 'video',
      videoId: String(videoId).trim().toLowerCase(),
      viewCount: videoMetricCount(card.viewCount),
      commentCount: videoMetricCount(facts.commentTotal),
      likeCount: videoMetricCount(facts.likes),
      bookmarkCount: videoMetricCount(facts.bookmarks),
    },
  };
}
