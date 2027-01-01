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

import { ytAuthorsFromCommentRows, unifyYtCommentPersonIds } from '../youtube/ytCommentFeedStore.js';
import { videoEmotesOfRows } from '../youtube/ytChatEmote.js';
import { attachVideoCommentsToPeople } from './videoCommentDetail.js';
import { storedVideoCommentTimeText } from './videoCommentRows.js';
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
    // 人数が同じまま顔だけ届いたことを、会場が控えの読み直しに使う(videoBoardArchiveHydrate.js)
    rosterFaceCount: rows.filter((/** @type {any} */ r) => /^https:/.test(String(r?.avatarUrl || ''))).length,
    behavior: behavior
      ? { ...behavior, rows: slim }
      : behavior,
  };
}

/**
 * 控えの行から、横の欄に並べる人と詳細用の本文付きボードを作る。
 * @param {any} card 保存された（小さくした）カード。readComments など件数の正本
 * @param {readonly any[] | null | undefined} archiveRows 記録の箱の行
 * @returns {any} 描画用の behavior（無ければ card.behavior）
 */
export function hydrateVideoWatchCardBehavior(card, archiveRows) {
  const list = unifyYtCommentPersonIds(Array.isArray(archiveRows) ? archiveRows : [])
    .map((r) => {
      // 2026-12-30: 前に保存した TikTok の行で、数字だけのユーザー名（login がその数字）の channelId を tt:@<数字> にそろえる。作者側と同じにして、uid がその数字の別人のコメントと混ざらないようにする
      const ch = String(r?.channelId || '').trim();
      const lg = String(r?.login || '').trim().replace(/^@/, '');
      return /^tt:\d+$/.test(ch) && lg && ch.slice(3) === lg ? { ...r, channelId: `tt:@${lg}` } : r;
    });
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
  const platform = String(card.behavior?.platform || card.platform || 'youtube');
  const nowMs = Date.now();
  const comments = list.map((r) => ({
    ...r,
    timeText: storedVideoCommentTimeText(r, nowMs),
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
    ...(a.giftCount ? { giftCount: a.giftCount } : {}),
    handle: String(a.handle || '').trim(),
    channelId: String(a.channelId || '').trim(),
    ...(a.login ? { login: String(a.login) } : {}),
    ...(a.verified === true ? { verified: true } : {}),
  })), comments);
  const board = buildViewerBehaviorBoard({
    cap: Math.max(VIEWER_BEHAVIOR_GRID_CAP, people.length),
    visiblePeople: people,
    historyReady: !!card.behavior?.historyReady,
    nowMs,
    spend: card.behavior?.spend || card.spend || null,
    takeHome: card.behavior?.takeHome || card.takeHome || null,
    platform,
    contentKind: 'video',
  });
  return { ...board, ...videoEmotesOfRows([card.behavior, ...list]) };
}
