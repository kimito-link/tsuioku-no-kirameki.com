/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】動画・録画のページの「動画のカード」(nls_nico_video_watch_card_v1 / nls_vod_video_watch_card_v1)から、
 *   マーケHTML を開く ID・押せるか・レポートの入力(コメントの行・公式の数)を決めること
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.* / 新しい Observer / タイマー
 * 【書けるstorageキー】なし(読むのは呼び出し側)
 * 【正本宣言】動画のカードからマーケHTML へ行く道は、サービスごとの枝を作らず、この1つの条件で決める:
 *   「いまのページの動画のカードがあり、コメントの行が1件以上ある」。
 *
 * v0.1.2291: ツイキャスの録画(ほか nls_vod_video_watch_card_v1 を使うサービス)で、横の欄のボタンが CSS で押せず、
 *   直接開いても記録(IndexedDB)の行が無くて「コメントが0件です」で止まっていた。ニコ動の動画で作った道(v0.1.2288〜2290)を
 *   動画のカード全部に通す。YouTube の動画は、今までどおり記録の仮の lv を使う(ここでは扱わない)。
 */

import { computePseudoLvForVideoId } from '../youtube/ytPseudoLv.js';
import { exportCommentFromStoredRow } from '../youtube/exportStoredComments.js';
import { videoMetricCount } from './videoFacts.js';
import { VIDEO_ROWS_CAP } from './videoCommentRows.js';
import { safeSlice } from '../htmlText.js';

/** マーケHTML の書き出しが受け付けるニコ動の動画 ID(marketing-export-entry.js の isExportProgramId と同じ形) */
const NICO_VIDEO_ID_RE = /^(sm|so|nm)\d{1,15}$/;

/** @param {any} wrap */
function cardOf(wrap) {
  return wrap && typeof wrap === 'object' && wrap.card && typeof wrap.card === 'object' ? wrap.card : null;
}

/** @param {any} wrap */
function wrapKeyOf(wrap) {
  const card = cardOf(wrap);
  return String(wrap?.identityKey || wrap?.videoId || card?.pageKey || card?.videoId || '').trim();
}

/**
 * カードの ID(ページの身元の key と同じ)。カードが無ければ ''。
 * @param {any} wrap
 */
export function videoCardKey(wrap) {
  return cardOf(wrap) ? wrapKeyOf(wrap) : '';
}

/**
 * このカードでマーケHTML を開く ID。ニコ動は動画 ID(sm…)、ほかは身元の key から作った仮の lv。YouTube・カード無しは ''。
 * @param {any} wrap
 */
export function videoCardMarketingId(wrap) {
  const card = cardOf(wrap);
  if (!card) return '';
  const platform = String(card.platform || '').trim();
  const key = wrapKeyOf(wrap);
  if (!key) return '';
  // v0.1.2309: YouTube の動画のカード(platform なし・kind video)も、会場と同じ仮の lv で開く(マーケHTML にも動画の全項目を入れる)
  if (platform === 'youtube' || (!platform && card.kind === 'video')) return /^[A-Za-z0-9_-]{11}$/.test(key) ? computePseudoLvForVideoId(key) : '';
  if (platform === 'niconico') {
    const id = key.toLowerCase();
    return NICO_VIDEO_ID_RE.test(id) ? id : '';
  }
  return computePseudoLvForVideoId(key);
}

/**
 * カードのコメントの行(記録の行の形・古い順)。録画・TikTok などは videoRows、ニコ動は人ごとの本文(behavior.rows)。
 *   匿名のまとめは本文が残らないので行にしない(作らない)。
 * @param {any} wrap
 * @param {string} liveId 行に付ける ID(マーケHTML を開いた ID)
 * @param {{ nowMs?: number }} [opts]
 * @returns {Array<Record<string, unknown>>}
 */
export function videoCardExportComments(wrap, liveId, opts = {}) {
  const card = cardOf(wrap);
  if (!card) return [];
  const lid = String(liveId || '').trim().toLowerCase();
  if (Array.isArray(card.videoRows) && card.videoRows.length) {
    // 2026-12-17: 前の版で保存したニコニコ動画の videoRows は名前が空で、投稿者は nvc: の番号しか持たない。
    //   同じカードの人ごとの行(behavior.rows)が持つ名前と数字の ID を、コメントの番号で引き当てる（横の欄と同じ名前）。
    const byComment = new Map();
    for (const p of Array.isArray(card.behavior?.rows) ? card.behavior.rows : []) {
      if (!p || typeof p !== 'object' || !Array.isArray(p.comments)) continue;
      for (const c of p.comments) {
        const cid = String(c?.id || '').trim();
        if (cid && !byComment.has(cid)) byComment.set(cid, p);
        for (const rep of Array.isArray(c?.replies) ? c.replies : []) {
          const rid = String(rep?.id || '').trim();
          if (rid && !byComment.has(rid)) byComment.set(rid, p);
        }
      }
    }
    return card.videoRows
      .filter((/** @type {any} */ r) => r && typeof r === 'object' && String(r.text || '').trim())
      .slice(-VIDEO_ROWS_CAP)
      .map((/** @type {any} */ r, /** @type {number} */ i) => {
        const out = exportCommentFromStoredRow(r, i, lid);
        const p = byComment.get(String(r.id || '').trim());
        const face = !out.avatarUrl && /^https:\/\//i.test(String(p?.avatarUrl || '')) ? { avatarUrl: String(p.avatarUrl) } : {};
        if (String(out.nickname || '').trim()) return { ...out, ...face };
        // 人ごとの行に無い古いコメントも、投稿者がハッシュ(nvc:)なら画面と同じ「名無しさん」
        if (!p) return /^nvc:/.test(String(r.channelId || '')) ? { ...out, nickname: '名無しさん', name: '名無しさん' } : out;
        const name = String(p.name || '').trim().slice(0, 80);
        const pid = String(p.id || '').trim();
        return {
          ...out,
          ...(name ? { nickname: name, name } : {}),
          ...(/^\d{1,18}$/.test(pid) ? { userId: pid, channelId: pid } : {}),
          ...face,
        };
      });
  }
  const now = Number(opts.nowMs) > 0 ? Math.floor(Number(opts.nowMs)) : Number(wrap.at) > 0 ? Math.floor(Number(wrap.at)) : 0;
  const people = Array.isArray(card.behavior?.rows) ? card.behavior.rows : [];
  const vid = videoCardKey(wrap).toLowerCase();
  /** @type {Array<Record<string, unknown>>} */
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
        liveId: lid,
        text: safeSlice(text, 600),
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

/** カードのコメントの行の数(押せるかの条件) @param {any} wrap */
export function videoCardCommentRowCount(wrap) {
  return videoCardExportComments(wrap, 'x').length;
}

/**
 * カードから、書き出しが読むスナップショット(watch のスナップショットと同じ名前)を作る。カードが無ければ null。
 *   公式の数は読めたものだけ(読めていなければ null・0 にしない)。
 * @param {any} wrap
 */
export function videoCardExportSnapshot(wrap) {
  const card = cardOf(wrap);
  if (!card) return null;
  const f = card.facts && typeof card.facts === 'object' ? card.facts : {};
  const platform = String(card.platform || '').trim() || (card.kind === 'video' ? 'youtube' : '');
  const head = card.head && typeof card.head === 'object' ? card.head : null;
  const title = String(head?.title || card.title || '').trim();
  const ownerName = String(head?.channelName || card.ownerName || '').trim();
  const cardDesc = String(card.description || '').trim();
  const videoHead = head
    ? { channelName: String(head.channelName || ''), channelUrl: String(head.channelUrl || ''), subscribersText: String(head.subscribersText || ''), description: String(head.description || cardDesc) }
    : cardDesc
      ? { channelName: ownerName, channelUrl: '', subscribersText: '', description: cardDesc }
      : null;
  return {
    platform,
    title,
    broadcastTitle: title,
    broadcasterName: ownerName,
    // v0.1.2309: 動画の頭(チャンネル・登録者数・概要)と関連動画。ライブの章と同じ「配信の情報」に並べる(marketingVideoChapter.js)
    ...(videoHead ? { videoHead } : {}),
    ...(Array.isArray(card.related) && card.related.length ? { relatedVideos: card.related } : {}),
    broadcasterUserId: String(card.ownerId || '').trim(),
    platformFacts: {
      platform,
      contentKind: 'video',
      videoId: videoCardKey(wrap),
      viewCount: videoMetricCount(card.viewCount),
      commentCount: videoMetricCount(f.commentTotal),
      likeCount: videoMetricCount(f.likes),
      hypeCount: videoMetricCount(f.hype),
      bookmarkCount: videoMetricCount(f.bookmarks),
      giftCount: videoMetricCount(f.gifts),
      shares: videoMetricCount(f.shares),
      ...(videoMetricCount(f.reposts) != null ? { reposts: videoMetricCount(f.reposts) } : {}),
      ...(f.publishedText ? { publishedText: String(f.publishedText) } : {}),
      supporters: videoMetricCount(f.supporters),
      adCount: videoMetricCount(f.ads),
      itemCount: videoMetricCount(f.items),
      teaBombs: videoMetricCount(f.teaBombs),
      ...(card.broadcasterCount?.rounded === true ? { broadcasterCount: card.broadcasterCount } : {}),
    },
  };
}

/**
 * 保存してある動画のカードのうち、この ID で開くもの。無ければ null。
 * @param {readonly any[]} wraps
 * @param {string} liveId
 */
export function videoCardForMarketingId(wraps, liveId) {
  const lid = String(liveId || '').trim().toLowerCase();
  if (!lid) return null;
  for (const w of Array.isArray(wraps) ? wraps : []) {
    if (videoCardMarketingId(w) === lid) return w;
  }
  return null;
}

/**
 * 横の欄の前面のページの動画のカードから、マーケHTML を開く ID。開けないなら ''。
 *   身元(service・key)とカードの key が合い、コメントの行が1件以上あるときだけ。
 * @param {{ service?: string, key?: string, card?: any } | null | undefined} identity
 */
export function videoPageMarketingId(identity) {
  if (!identity || typeof identity !== 'object') return '';
  const wrap = identity.card;
  if (!cardOf(wrap) || videoCardKey(wrap) !== String(identity.key || '').trim()) return '';
  if (videoCardCommentRowCount(wrap) < 1) return '';
  return videoCardMarketingId(wrap);
}

/**
 * ページの題から、タブの題に付く飾り(先頭の通知の数「(21) 」と、末尾の「 - YouTube」などのサービス名)を外す。
 * @param {unknown} title
 */
export function cleanVideoPageTitle(title) {
  return String(title || '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\(\d+\+?\)\s*/, '')
    .replace(/\s+[-|｜]\s*(YouTube|Twitch|ニコニコ動画|ニコニコ|Niconico|TWITCASTING|TwitCasting|ツイキャス|Kick|KICK|TikTok|SHOWROOM|OPENREC.*|ABEMA|ミクチャ.*|ふわっち|WhoWatch|whowatch)\s*$/i, '')
    .trim();
}

/**
 * 動画・録画のマーケHTML の「誰の・何の動画か」と登録者数を、横の欄が見ている動画のカードにそろえる。
 *   watch のスナップショットは配信のまとめ(summary)から作るので、YouTube の動画では配信者名が空のとき @ハンドルで埋まり
 *   (表示名と違う)、登録者の標本にはページ送りの途中で別のチャンネルの数が混ざることがあった(2026-12-17 りんく
 *   「レポートがあってない」: 表示名 hyu rhtgy・登録者 326 人の動画で、レポートは @ハンドル・14.1万人)。
 *   ライブのスナップショット(contentKind が video / live_replay でない)は変えない。
 * @param {any} snapshot
 * @param {any} wrap この ID の動画のカード(無ければ null)
 * @returns {{ snapshot: any, isVideo: boolean, followerCount: number | null, profile: null | { nickname: string, avatarUrl: string, pageUrl: string } }}
 */
export function alignVideoReportWithCard(snapshot, wrap) {
  const snap = snapshot && typeof snapshot === 'object' ? snapshot : null;
  const kind = String(snap?.platformFacts?.contentKind || '').trim();
  const card = cardOf(wrap);
  const cardIsVideo = !!card && (card.kind === 'video' || !!card.platform);
  const isVideo = kind === 'video' || kind === 'live_replay' || (!kind && cardIsVideo && !!snap?.platformFacts);
  if (!snap || !isVideo) return { snapshot, isVideo: false, followerCount: null, profile: null };
  const head = cardIsVideo && card.head && typeof card.head === 'object' ? card.head : null;
  const channelName = String(head?.channelName || (cardIsVideo ? card.ownerName : '') || '').trim();
  const channelUrl = String(head?.channelUrl || '').trim();
  const channelIcon = String(head?.channelIconUrl || (cardIsVideo ? card.ownerIconUrl : '') || '').trim();
  const cardTitle = cleanVideoPageTitle(head?.title || (cardIsVideo ? card.title : '') || '');
  const facts = cardIsVideo && card.facts && typeof card.facts === 'object' ? card.facts : {};
  const cardFollowers = videoMetricCount(facts.followers);
  const snapFollowers = videoMetricCount(snap.platformFacts?.followerCount);
  const followerCount = cardFollowers ?? snapFollowers;
  const next = {
    ...snap,
    title: cardTitle || cleanVideoPageTitle(snap.title),
    broadcastTitle: cardTitle || cleanVideoPageTitle(snap.broadcastTitle || snap.title),
    ...(channelName ? { broadcasterName: channelName } : {}),
    ...(channelUrl ? { broadcasterPageUrl: channelUrl } : {}),
    ...(/^https:\/\//.test(channelIcon) ? { broadcasterIconUrl: channelIcon } : {}),
    ...(head || (cardIsVideo && String(card.description || '').trim() && !snap.videoHead?.description) ? { videoHead: { channelName: String(head?.channelName || snap.videoHead?.channelName || channelName), channelUrl: channelUrl || String(snap.videoHead?.channelUrl || ''), subscribersText: String(head?.subscribersText || snap.videoHead?.subscribersText || ''), description: String(head?.description || (cardIsVideo ? card.description : '') || snap.videoHead?.description || '').trim() } } : {}),
    ...(Array.isArray(cardIsVideo ? card.related : null) && card.related.length && !Array.isArray(snap.relatedVideos) ? { relatedVideos: card.related } : {}),
    platformFacts: {
      ...(snap.platformFacts && typeof snap.platformFacts === 'object' ? snap.platformFacts : {}),
      ...(followerCount != null ? { followerCount } : {}),
      ...(videoMetricCount(facts.reposts) != null && snap.platformFacts?.reposts == null ? { reposts: videoMetricCount(facts.reposts) } : {}),
      ...(facts.publishedText && !snap.platformFacts?.publishedText ? { publishedText: String(facts.publishedText) } : {}),
    },
  };
  return {
    snapshot: next,
    isVideo: true,
    followerCount,
    profile: channelName || channelUrl || channelIcon
      ? { nickname: channelName, avatarUrl: /^https:\/\//.test(channelIcon) ? channelIcon : '', pageUrl: channelUrl }
      : null,
  };
}
