/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】動画のカードを chrome.storage に書く前に小さくすること、控え(記録の箱)から名簿を戻すこと
 * 【この箱に入らないもの】IndexedDB / chrome.storage / fetch / DOM / Observer / タイマー
 * 【書けるstorageキー】なし
 * 【正本宣言】動画カードの「保存用の大きさ」と「控えから名簿を戻す形」はこのファイル。
 *
 * v0.1.2320: コメントを全部読んだ札をそのまま chrome.storage に書くと 2 万件で約 18MB になり、
 *   数秒ごとの書き込みで低スペック機が固まる。本文の全部は既に記録の箱(IndexedDB・鍵 vc:…)へ控えてある
 *   (videoCommentArchive.js)。カードには件数・見出し・先頭 80 人（その人の本文つき）だけを残す。
 *   「記録」= readComments（読み込んだコメントの件数）はカードに残す。81 人目以降の詳細の本文は控えから足す。
 */

import { ytAuthorsFromCommentRows } from '../youtube/ytCommentFeedStore.js';
import { formatYtCommentAge } from '../youtube/ytVideoWatchMeta.js';
import { attachVideoCommentsToPeople } from './videoCommentDetail.js';
import { buildViewerBehaviorBoard, VIEWER_BEHAVIOR_GRID_CAP } from '../viewerBehavior.js';

/** chrome.storage のカードに残す人数（先頭だけ。残りは控え） */
export const VIDEO_CARD_STORED_PEOPLE_CAP = 80;

/**
 * @param {any} row
 * @returns {any}
 */
export function slimBehaviorRowForStorage(row) {
  if (!row || typeof row !== 'object') return row;
  const out = { ...row };
  delete out.comments;
  delete out.creatorReplies;
  delete out.viewerReplies;
  return out;
}

/**
 * 保存用に札を小さくする。件数と見出しは残す。先頭の人の本文は詳細と検査のために残し、人数だけ上限で切る。
 * @param {any} card
 * @returns {any}
 */
export function compactVideoWatchCardForStorage(card) {
  if (!card || typeof card !== 'object') return card;
  const behavior = card.behavior && typeof card.behavior === 'object' ? card.behavior : null;
  const rows = Array.isArray(behavior?.rows) ? behavior.rows : [];
  const slim = rows.slice(0, VIDEO_CARD_STORED_PEOPLE_CAP);
  const rosterCount = Number(behavior?.visibleCount) > 0
    ? Math.floor(Number(behavior.visibleCount))
    : rows.length;
  return {
    ...card,
    rosterInArchive: true,
    rosterCount,
    behavior: behavior
      ? { ...behavior, rows: slim }
      : behavior,
  };
}

/**
 * 控えた YouTube の動画のコメントの「2 週間前」。控えは一度書いたら書き直さないので、文字は残さず投稿の時刻から出す。
 *   投稿の時刻が読めなかった行は、控えた時刻がそのまま入っている(videoCommentRows.js)。古さが無いので '' になる。
 * @param {any} r
 * @param {number} nowMs
 */
function archivedTimeText(r, nowMs) {
  const posted = Number(r.postedAtMs) || 0;
  if (r.platform !== 'youtube' || r.replayTimeText || !(posted > 0) || !formatYtCommentAge(Number(r.archivedAt) - posted)) return '';
  return formatYtCommentAge(nowMs - posted);
}

/**
 * 控えの行から、横の欄に並べる人と詳細用の本文付きボードを作る。
 * @param {any} card 保存された（小さくした）カード。readComments など件数の正本
 * @param {readonly any[] | null | undefined} archiveRows 記録の箱の行
 * @returns {any} 描画用の behavior（無ければ card.behavior）
 */
export function hydrateVideoWatchCardBehavior(card, archiveRows) {
  const list = Array.isArray(archiveRows) ? archiveRows : [];
  if (!card || !list.length) return card && card.behavior ? card.behavior : null;
  const authors = ytAuthorsFromCommentRows(list.map((r) => ({
    ...r,
    avatarUrl: r.avatarUrl || r.iconUrl || '',
    postedAtMs: r.postedAtMs || r.recordedAt || r.at || 0,
    handle: r.handle || '',
    channelId: r.channelId || r.userId || r.id || '',
    name: r.name || '',
    commentId: r.commentId || r.id || '',
    text: r.text || '',
  })));
  if (!authors.length) return card.behavior || null;
  const nowMs = Date.now();
  const comments = list.map((r) => ({
    ...r,
    timeText: r.timeText || archivedTimeText(r, nowMs),
    commentId: String(r.commentId || r.id || '').replace(/^vc:/, ''),
    channelId: r.channelId || r.userId || '',
    handle: r.handle || '',
    name: r.name || '',
    avatarUrl: r.avatarUrl || r.iconUrl || '',
    text: r.text || '',
    at: Number(r.postedAtMs || r.recordedAt || r.at) || 0,
  }));
  const people = attachVideoCommentsToPeople(authors.map((a) => ({
    id: String(a.channelId || a.id || a.handle || '').trim(),
    name: String(a.name || '').trim(),
    avatarUrl: String(a.avatarUrl || '').trim(),
    commentCount: Number(a.commentCount) > 0 ? Math.floor(Number(a.commentCount)) : 1,
    at: Number(a.postedAtMs || a.at) > 0 ? Math.floor(Number(a.postedAtMs || a.at)) : 0,
    handle: String(a.handle || '').trim(),
    channelId: String(a.channelId || '').trim(),
    ...(a.verified === true ? { verified: true } : {}),
  })), comments);
  const platform = String(card.behavior?.platform || card.platform || 'youtube');
  return buildViewerBehaviorBoard({
    cap: Math.max(VIEWER_BEHAVIOR_GRID_CAP, people.length),
    visiblePeople: people,
    historyReady: !!card.behavior?.historyReady,
    nowMs,
    spend: card.behavior?.spend || card.spend || null,
    takeHome: card.behavior?.takeHome || card.takeHome || null,
    platform,
    contentKind: 'video',
  });
}
