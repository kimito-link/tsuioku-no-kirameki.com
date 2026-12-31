// @ts-nocheck
/**
 * 運営者向けマーケHTMLの章立て（純関数）。
 * 同じ順で出し、埋まらない章は落とす。記録とページ DOM に無い数字は作らない。
 */

import { isBackfilledComment } from './commentBeforeOpen.js';
import { NAME_UNKNOWN_LABEL } from './nicoUserPage.js';
import { toEpochMs } from './timeAuthority.js';
import { JST_OFFSET_MS, jstParts } from './kouhaku/time.js';
import { commentPersonId as uidOf, isBroadcasterRow } from './commentPerson.js';
import { buildInfluenceRanking, reportInfluenceLabel } from './reportInfluence.js';
import { isYtPseudoLvShape } from './youtube/ytPseudoLv.js';
import { isSiteDefaultSilhouetteUrl } from './avatarFallbackFromUrl.js';
import { isMarketingSupportRow, speechCommentsForMarketing } from './marketingAggregate.js';
import { niconicoArrivalSentence } from './arrivalNoticeRows.js';
import { isEventRecordKind } from './commentRecordBreakdown.js';
import { indexPastUsers, isBroadcastScopedPersonRow } from './commenterHistoricalAnalytics.js';
import { judgeNewVsRepeatBasis } from './newVsRepeatBasis.js';
import {
  estimateViewerSpendFromComments,
  formatEstimatedViewerSpendDisplays,
  estimateStreamerTakeHomeFromComments,
  formatStreamerTakeHomeDisplay,
  estimateNiconicoGiftSpendJpy,
  jpyPerCurrencyUnit,
  yenSortValue,
  STREAMER_TAKE_HOME_PLATFORMS,
} from './estimatedViewerSpend.js';
import { creatorNounFor, marketingViewFor, reportPageKindOf, videoPageWordFor } from './platform/marketingPlatformPlan.js';
import {
  formatAudienceShareSubtext,
  formatParticipationPct,
  resolveAudienceWholeSize,
} from './audienceEngagementGap.js';
import { isTwLogin } from './twitch/twIrcParse.js';
import { isStoredComment184 } from './nicoAnonymousDisplay.js';
import { isKickSlug } from './kick/kickChatParse.js';
import { sumCommentLikes } from './likeText.js';
import { supportArrivalLabel } from './platform/supportArrival.js';
import { giftRowUnits } from './youtube/ytMembershipGift.js';
import { currencyUnit, reportMoneyText } from './reportMoneyText.js';


/** 前向きなコメントの章に並べる常連さんの数。 */
const CHEERS_REGULARS_MAX = 6;

/** 章の決まった順。lead は見出しの前に出す。 */
export const OPERATOR_SECTION_ORDER = Object.freeze([
  'thanks',
  'cheers',
  'who',
  'missed',
  'influence',
  'top',
  'threads',
  'gifts',
  'peaks',
  'related',
]);

/** @param {unknown} c */
export function nameOf(c) {
  if (!c || typeof c !== 'object') return '';
  const row = /** @type {any} */ (c);
  return String(row.nickname || row.name || '').replace(/\s+/g, ' ').trim();
}

/** @param {unknown} c */
function capturedAtOf(c) {
  return toEpochMs(/** @type {any} */ (c)?.capturedAt) || toEpochMs(/** @type {any} */ (c)?.postedAtMs);
}


/** @param {unknown} platformId */

/**
 * サービスの公式の呼び方。kicker に使う。
 * @param {unknown} platformId
 * @param {unknown} contentKind
 */

/**
 * 運営者レポートに出す名前。空欄にはしない。
 * 共有マスク時は「視聴者」。照合できない／匿名は「匿名」。
 * 名前が無くても Twitch / Kick は login を使い、ニコの数値 ID だけ「ID 123456」と出す
 * （a: やハッシュした内部 ID は出さない）。それ以外は「名前未取得」。
 * @param {any} person
 * @param {{ maskShare?: boolean, platformId?: string }} [opts]
 * @returns {string}
 */
export function operatorDisplayName(person, opts = {}) {
  if (opts.maskShare === true) return '視聴者';
  const platformId = String(opts.platformId || person?.platformId || '').trim();
  const name = String(person?.name || person?.nickname || '').replace(/\s+/g, ' ').trim();
  if (name && !isInternalMarketingId(name, platformId)) return name;
  if (!isOperatorPersonComparable(person)) return '匿名';
  const login = String(person?.login || '').trim();
  if (login && operatorLoginIsPublic(platformId, person)) return login;
  const uid = String(person?.uid || person?.userId || '').trim();
  if (/^\d{3,14}$/.test(uid) && operatorUidIsPublicNumericId(platformId)) return `ID ${uid}`;
  return NAME_UNKNOWN_LABEL;
}

/**
 * v0.1.2265: 「声をかけてくれた人」で、表示名が同じ別の人(ID が違う)がいるときだけ、並び順の番号(sameNameIndex)を付ける。
 *   内部 ID は出さない(見分けるのは番号だけ)。同じ名前が1人なら何も付けない。
 * @param {any[]} items
 * @param {string} platformId
 */
function markSameNameThanks(items, platformId) {
  /** @type {Map<string, Set<string>>} */
  const byName = new Map();
  for (const it of items) {
    const name = operatorDisplayName(it, { platformId });
    const set = byName.get(name) || new Set();
    set.add(`${platformId}:${it.uid}`);
    byName.set(name, set);
  }
  /** @type {Map<string, string[]>} */
  const order = new Map();
  for (const it of items) {
    const name = operatorDisplayName(it, { platformId });
    if ((byName.get(name)?.size || 0) < 2) continue;
    const keys = order.get(name) || [];
    const key = `${platformId}:${it.uid}`;
    if (!keys.includes(key)) keys.push(key);
    order.set(name, keys);
    it.sameNameIndex = keys.indexOf(key) + 1;
  }
}

/** @param {any} person */
function isOperatorPersonComparable(person) {
  if (!person || typeof person !== 'object') return false;
  if (person.comparable === true) return true;
  if (person.comparable === false) return false;
  if (person.isAnonymous === true) return false;
  const uid = String(person.uid || person.userId || person.ytChannelId || person.channelId || '').trim();
  // is184 の印は userId と照らして使う(保存行の正本 isStoredComment184)。数値 ID に残った旧い印
  // (表示位置の読み違い・2026-12-15)では「匿名」にしない。印は通信のニコ生の行にしか付かない。
  if (person.is184 === true && isStoredComment184({ userId: uid, is184: true })) return false;
  return !!uid && !uid.startsWith('__row:');
}

/** @param {string} platformId @param {any} person */
function operatorLoginIsPublic(platformId, person) {
  const login = String(person?.login || '').trim();
  if (!login || isInternalMarketingId(login, platformId)) return false;
  const id = String(platformId || '').trim();
  const ch = String(person?.channelId || person?.uid || '').trim();
  if (id === 'twitch' || /^tw:/i.test(ch)) return isTwLogin(login);
  if (id === 'kick' || /^kk:/i.test(ch)) return isKickSlug(login.toLowerCase());
  return false;
}

/** 数字の「ID n」は、サービスがニコニコだと分かっているときだけ。 */
function operatorUidIsPublicNumericId(platformId) {
  return String(platformId || '').trim() === 'niconico';
}

/**
 * 内部キー・匿名 ID・他サービス接頭辞を、表示名として出さない。
 * @param {unknown} value
 * @param {unknown} [platformId]
 */
export function isInternalMarketingId(value, platformId) {
  const s = String(value || '').trim();
  if (!s) return true;
  if (/^a:[A-Za-z0-9_-]+$/i.test(s)) return true;
  if (/^(tw|kk|tc|sr|tt|mx|ww|ab|ig):/i.test(s)) return true;
  if (/^(login|name):/i.test(s)) return true;
  if (s.startsWith('__row:') || s === '__unknown__') return true;
  if (/^stored_\d+$/i.test(s)) return true;
  // v0.1.2265: YouTube 系の写し ID(8 + 9桁)は内部の番号。ニコの本登録(5〜14桁)とは別。
  const plat = String(platformId || '').trim();
  if (plat && plat !== 'niconico' && /^8\d{9}$/.test(s)) return true;
  return false;
}

export function operatorServiceLabel(platformId, contentKind) {
  const id = String(platformId || '').trim() || 'niconico';
  const video = contentKind === 'video' || contentKind === 'live_replay';
  if (id === 'niconico') return video ? 'ニコニコ動画' : 'ニコニコ生放送';
  if (id === 'youtube') return video ? 'YouTube 動画' : 'YouTube ライブ';
  if (id === 'twitch') return 'Twitch';
  if (id === 'kick') return 'Kick';
  if (id === 'twitcasting') return 'ツイキャス';
  if (id === 'showroom') return 'SHOWROOM';
  if (id === 'mixch') return 'ミクチャ';
  if (id === 'tiktok') return video ? 'TikTok' : 'TikTok LIVE';
  if (id === 'abema') return 'ABEMA';
  if (id === 'instagram') return 'Instagram';
  if (id === 'whowatch') return 'ふわっち';
  const view = marketingViewFor(id);
  return view?.id || 'ニコニコ生放送';
}

/**
 * 見出しに出す公式の ID。YouTube の仮 lv は出さない。
 * @param {{ platformId?: string, liveId?: string, watchId?: string, publicId?: string }} input
 */
export function operatorPublicId(input) {
  const explicit = String(input?.publicId || '').trim();
  if (explicit) return explicit;
  const watch = String(input?.watchId || '').trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(watch)) return watch;
  const liveId = String(input?.liveId || '').trim();
  if (isYtPseudoLvShape(liveId)) return watch;
  return liveId;
}

export function operatorKindLabel(platformId, contentKind) {
  const view = marketingViewFor(platformId);
  if (contentKind === 'video') return '動画';
  if (view?.id === 'abema') return '番組';
  if (view?.id === 'tiktok') return 'LIVE';
  return '配信';
}

/**
 * v0.1.2287: 動画のページは、そのサービスの公式の呼び方(videoPageWordFor: ツイキャスは「録画」・Kick は「VOD」等)。
 * @param {unknown} platformId
 */
export function operatorProgramWord(platformId, contentKind) {
  if (contentKind === 'video') return videoPageWordFor(String(platformId || ''));
  const view = marketingViewFor(platformId);
  return view?.programWord || '配信';
}

/**
 * 公式単価がある推定だけ残す。金額の無い「—」は返さない。
 * @param {unknown} platformId
 * @param {readonly unknown[]} comments
 * @param {{ officialGiftPts?: number }} [extra]
 */
export function officialEstimatesForOperator(platformId, comments, extra = {}) {
  const id = String(platformId || 'niconico');
  /** @type {Array<{ key: string, label: string, text: string, note: string, sourceUrl: string, asOf?: string }>} */
  const out = [];
  const viewer = (id === 'niconico' || id === '')
    ? (Number(extra.officialGiftPts) > 0
      ? formatEstimatedViewerSpendDisplays(estimateNiconicoGiftSpendJpy(extra.officialGiftPts))
      : [])
    : formatEstimatedViewerSpendDisplays(estimateViewerSpendFromComments(id, comments));
  for (const item of viewer) {
    const text = reportMoneyText(item.text).trim();
    if (!text || text === '—' || text === '-') continue;
    if (!/[0-9]/.test(text)) continue;
    out.push({
      key: String(item.key || 'estimatedViewerSpend'),
      label: String(item.label || '推定'),
      text,
      note: String(item.note || ''),
      sourceUrl: String(item.sourceUrl || ''),
      asOf: String(item.asOf || ''),
    });
  }
  if (STREAMER_TAKE_HOME_PLATFORMS.includes(/** @type {any} */ (id))) {
    const th = formatStreamerTakeHomeDisplay(id, estimateStreamerTakeHomeFromComments(id, comments));
    const text = reportMoneyText(th?.text).trim();
    if (th && text && text !== '—' && /[0-9]/.test(text)) {
      out.push({
        key: 'estimatedStreamerTakeHome',
        label: String(th.label || '推定（配信者の受取）'),
        text,
        note: String(th.note || ''),
        sourceUrl: String(th.sourceUrl || ''),
        asOf: String(th.asOf || ''),
      });
    }
  }
  return out;
}

/**
 * コメントの山（15分桶）。時刻が無ければ空。
 * @param {readonly unknown[]} comments
 * @param {{ bucketMs?: number, cap?: number }} [opts]
 */
export function commentPeakBuckets(comments, opts = {}) {
  const bucketMs = Number(opts.bucketMs) > 0 ? Number(opts.bucketMs) : 15 * 60_000;
  const cap = Number(opts.cap) > 0 ? Number(opts.cap) : 16;
  /** @type {number[]} */
  const times = [];
  for (const c of comments) {
    const at = capturedAtOf(c);
    if (at) times.push(at);
  }
  if (times.length < 2) {
    if (times.length === 1) {
      return [{ startAt: times[0], count: 1, label: formatClock(times[0]) }];
    }
    return [];
  }
  // 十数万コメントの枠で Math.min(...times) は引数が多すぎて落ちるので、1 件ずつ比べる
  let min = times[0];
  let max = times[0];
  for (const t of times) {
    if (t < min) min = t;
    if (t > max) max = t;
  }
  const span = Math.max(1, Math.ceil((max - min + 1) / bucketMs));
  const n = Math.min(span, cap);
  const width = Math.max(bucketMs, Math.ceil((max - min + 1) / n));
  // 24時間を超える配信(耐久・年越し)は、時刻だけだと1日目と2日目の山が同じ名前になる。日付を付ける。
  const label = max - min > DAY_MS ? formatDayClock : formatClock;
  /** @type {{ startAt: number, count: number, label: string }[]} */
  const buckets = [];
  for (let i = 0; i < n; i += 1) {
    const startAt = min + i * width;
    buckets.push({ startAt, count: 0, label: label(startAt) });
  }
  for (const at of times) {
    let i = Math.floor((at - min) / width);
    if (i < 0) i = 0;
    if (i >= buckets.length) i = buckets.length - 1;
    buckets[i].count += 1;
  }
  return buckets;
}

/** @param {number} ms */
function formatClock(ms) {
  const d = new Date(ms);
  if (!Number.isFinite(d.getTime())) return '';
  const j = jstParts(d); // 日本時間(マーケ分析のほかの時刻と同じ)
  const p = (n) => String(n).padStart(2, '0');
  return `${p(j.hour)}:${p(j.minute)}`;
}

const DAY_MS = 24 * 60 * 60_000;

/** 「12/31 21:00」(日本時間)。 @param {number} ms */
function formatDayClock(ms) {
  const clock = formatClock(ms);
  if (!clock) return '';
  const j = jstParts(new Date(ms));
  return `${j.month}/${j.day} ${clock}`;
}

/** @param {number} ms */
function formatDay(ms) {
  const d = new Date(ms);
  if (!Number.isFinite(d.getTime())) return '';
  const j = jstParts(d);
  return `${j.month}月${j.day}日`;
}

/** 「1月10日」。refMs(今回の配信)と日本時間の年が違うときだけ「2025年1月10日」。 @param {number} ms @param {number} refMs */
function formatDayWithYear(ms, refMs) {
  const day = formatDay(ms);
  if (!day || !(refMs > 0)) return day;
  const y = jstParts(new Date(ms)).year;
  return y === jstParts(new Date(refMs)).year ? day : `${y}年${day}`;
}

/** 「いつも来てくれる人」とみなす、過去の配信に書いてくれた回数の下限。 */
export const MISSED_REGULAR_MIN_BROADCASTS = 2;

/**
 * 過去の配信(同じ配信者の分だけ)で何度も書いてくれたのに、今回の記録に名前が無い人。
 * 次の配信で名前を呼ぶ手がかり。今回の記録は応援(ギフト等)の行も「来ていた」に数える。
 * 数字は記録から数えた回数と最後に見た日だけ(推定はしない)。
 * @param {{
 *   pastBroadcasts?: readonly { liveId?: string, comments?: readonly any[] }[],
 *   currentLiveId?: string,
 *   currentComments?: readonly any[],
 *   broadcasterUserId?: string,
 *   minBroadcasts?: number,
 *   limit?: number,
 * }} input
 * @returns {{ rows: Array<{ uid: string, name: string, login: string, avatarUrl: string, comparable: true, pastBroadcasts: number, pastComments: number, lastSeenMs: number, lastSeenText: string }>, total: number }}
 */
export function findMissedRegulars(input) {
  const minBroadcasts = Math.max(2, Math.floor(Number(input?.minBroadcasts) || MISSED_REGULAR_MIN_BROADCASTS));
  const limit = Math.max(1, Math.floor(Number(input?.limit) || 8));
  const current = String(input?.currentLiveId || '').trim().toLowerCase();
  const bUid = String(input?.broadcasterUserId || '').trim();
  /** @type {Set<string>} */
  const seen = new Set();
  // 「最後は」の年の基準。今回の記録の最初の時刻(無ければ過去の記録でいちばん新しい時刻)
  let refMs = 0;
  for (const c of Array.isArray(input?.currentComments) ? input.currentComments : []) {
    const u = uidOf(c);
    if (u) seen.add(u);
    const raw = String(c?.userId || '').trim();
    if (raw) seen.add(raw);
    const at = capturedAtOf(c);
    if (at && (!refMs || at < refMs)) refMs = at;
  }
  let newestPastMs = 0;
  /** @type {Map<string, { uid: string, name: string, login: string, avatarUrl: string, lids: Set<string>, pastComments: number, lastSeenMs: number }>} */
  const byUid = new Map();
  for (const b of Array.isArray(input?.pastBroadcasts) ? input.pastBroadcasts : []) {
    const lid = String(b?.liveId || '').trim().toLowerCase();
    if (!lid || lid === current) continue;
    for (const c of Array.isArray(b?.comments) ? b.comments : []) {
      if (c?.isCreator === true || isMarketingSupportRow(c)) continue;
      const uid = uidOf(c);
      if (!uid || (bUid && uid === bUid) || isBroadcastScopedPersonRow(c)) continue;
      let row = byUid.get(uid);
      if (!row) {
        row = { uid, name: '', login: '', avatarUrl: '', lids: new Set(), pastComments: 0, lastSeenMs: 0 };
        byUid.set(uid, row);
      }
      row.lids.add(lid);
      row.pastComments += 1;
      const at = capturedAtOf(c);
      if (at > newestPastMs) newestPastMs = at;
      if (at > row.lastSeenMs) {
        row.lastSeenMs = at;
        if (nameOf(c)) row.name = nameOf(c);
      }
      if (!row.name && nameOf(c)) row.name = nameOf(c);
      if (!row.login && c?.login) row.login = String(c.login).trim();
      if (!row.avatarUrl) {
        const av = String(c?.avatarUrl || c?.userIconUrl || '').trim();
        if (av && /^https?:/i.test(av) && !isSiteDefaultSilhouetteUrl(av)) row.avatarUrl = av;
      }
    }
  }
  const all = [...byUid.values()]
    .filter((r) => r.lids.size >= minBroadcasts && !seen.has(r.uid))
    .sort((a, b) => b.lids.size - a.lids.size || b.pastComments - a.pastComments || b.lastSeenMs - a.lastSeenMs);
  return {
    total: all.length,
    rows: all.slice(0, limit).map((r) => ({
      uid: r.uid,
      name: r.name,
      login: r.login,
      avatarUrl: r.avatarUrl,
      comparable: true,
      pastBroadcasts: r.lids.size,
      pastComments: r.pastComments,
      lastSeenMs: r.lastSeenMs,
      // 1年以上前の人が「最後は 1月10日」と最近来たように読めないよう、今回と年が違えば年を付ける
      lastSeenText: r.lastSeenMs ? formatDayWithYear(r.lastSeenMs, refMs || newestPastMs) : '',
    })),
  };
}

/**
 * @param {{
 *   liveId?: string,
 *   platformId?: string,
 *   contentKind?: string,
 *   comments?: readonly any[],
 *   pastBroadcasts?: readonly { liveId?: string, comments?: readonly any[] }[],
 *   pageFacts?: Record<string, any> | null,
 *   pageCount?: number,
 *   visitorCount?: number,
 *   concurrentPeak?: number,
 *   viewerSurge?: { lines: string[], note: string } | null,
 *   officialGiftPts?: number,
 *   relatedChip?: import('./youtube/ytRelatedChipSnapshot.js').YtRelatedChipSnapshot | null,
 *   videoThreads?: readonly any[],
 *   broadcastTitle?: string,
 *   broadcasterUserId?: string,
 *   broadcasterName?: string,
 *   cheers?: import('./marketingCheers.js').MarketingCheers | null,
 *   nowMs?: number,
 * }} input
 */

/**
 * 画面種別。明示が無ければニコ生の lv / 動画の sm・so から判断する。YouTube の仮 lv は使わない。
 * @param {{ contentKind?: string, liveId?: string, platformId?: string, pageFacts?: Record<string, any>|null, isLive?: boolean }} input
 */
export function resolveOperatorContentKind(input) {
  const facts = input?.pageFacts && typeof input.pageFacts === 'object' ? input.pageFacts : {};
  const raw = String(input?.contentKind || facts.contentKind || '').trim();
  if (raw === 'video' || raw === 'live_replay') return 'video';
  if (raw === 'live') return 'live';
  if (facts.isLive === false || input?.isLive === false) return 'video';
  if (facts.isLive === true || input?.isLive === true) return 'live';
  const plat = String(input?.platformId || '').trim();
  const id = String(input?.liveId || '').trim();
  if ((!plat || plat === 'niconico') && /^(sm|so|nm)\d+/.test(id)) return 'video';
  if ((!plat || plat === 'niconico') && /^lv\d+/.test(id)) return 'live';
  return 'live';
}


/**
 * 記録行に付いているサービス名を優先する。仮 lv だけ見て YouTube と決めない。
 * @param {{ platformId?: string, comments?: readonly any[], liveId?: string }} input
 */

/**
 * コメントやアイコン控えから、その人の本物の顔 URL を取る。灰色の既定アイコンは使わない。
 * @param {any} row
 * @param {Record<string, string>|null|undefined} liveIcons
 */
export function liveIconUrlForComment(row, liveIcons, platformHint) {
  const direct = String(row?.avatarUrl || row?.iconUrl || '').trim();
  if (/^https:\/\//i.test(direct) && !isSiteDefaultSilhouetteUrl(direct)) return direct;
  const plat = String(platformHint || row?.ytPlatform || row?.platform || inferIconPlatform(row) || '').trim();
  const dict = platformLiveIconDict(liveIcons, plat);
  if (!dict) return '';
  /** @type {string[]} */
  const keys = [];
  const login = String(row?.login || '').trim().toLowerCase();
  if (login) keys.push(login);
  const ch = String(row?.channelId || row?.ytChannelId || '').trim();
  const tw = /^tw:(.+)$/i.exec(ch);
  const kk = /^kk:@?(.+)$/i.exec(ch);
  if (tw) keys.push(String(tw[1] || '').trim().toLowerCase());
  if (kk) keys.push(String(kk[1] || '').trim().toLowerCase());
  if (ch) keys.push(ch, ch.toLowerCase());
  const uid = String(row?.uid || row?.userId || '').trim();
  if (uid) keys.push(uid, uid.toLowerCase());
  const seen = new Set();
  for (const k of keys) {
    if (!k || seen.has(k)) continue;
    seen.add(k);
    const u = String(dict[k] || dict[k.toLowerCase()] || '').trim();
    if (/^https:\/\//i.test(u) && !isSiteDefaultSilhouetteUrl(u)) return u;
  }
  return '';
}

/** @param {any} row */
function inferIconPlatform(row) {
  const ch = String(row?.channelId || row?.ytChannelId || '');
  if (ch.startsWith('tw:')) return 'twitch';
  if (ch.startsWith('kk:')) return 'kick';
  if (ch.startsWith('tc:')) return 'twitcasting';
  if (ch.startsWith('sr:')) return 'showroom';
  if (ch.startsWith('tt:')) return 'tiktok';
  if (ch.startsWith('mx:')) return 'mixch';
  if (ch.startsWith('ww:')) return 'whowatch';
  if (ch.startsWith('ab:')) return 'abema';
  if (ch.startsWith('ig:')) return 'instagram';
  if (/^UC[A-Za-z0-9_-]{22}$/.test(ch)) return 'youtube';
  return '';
}

/**
 * サービスごとの控えだけを見る。横断の名前キーは使わない。
 * @param {unknown} liveIcons
 * @param {string} platformId
 * @returns {Record<string, string>|null}
 */
function platformLiveIconDict(liveIcons, platformId) {
  if (!liveIcons || typeof liveIcons !== 'object') return null;
  const plat = String(platformId || '').trim();
  if (!plat) return null;
  const nested = /** @type {Record<string, unknown>} */ (liveIcons)[plat];
  if (!nested || typeof nested !== 'object' || Array.isArray(nested)) return null;
  return /** @type {Record<string, string>} */ (nested);
}

export function inferOperatorPlatform(input) {
  const fromRow = (row) => {
    if (!row || typeof row !== 'object') return '';
    const p = String(row.ytPlatform || row.platform || '').trim();
    if (p) return p;
    const ch = String(row.channelId || row.ytChannelId || '');
    if (ch.startsWith('tw:')) return 'twitch';
    if (ch.startsWith('kk:')) return 'kick';
    if (ch.startsWith('tc:')) return 'twitcasting';
    if (ch.startsWith('sr:')) return 'showroom';
    if (ch.startsWith('tt:')) return 'tiktok';
    if (ch.startsWith('mx:')) return 'mixch';
    if (ch.startsWith('ww:')) return 'whowatch';
    if (ch.startsWith('ab:')) return 'abema';
    if (ch.startsWith('ig:')) return 'instagram';
    return '';
  };
  const rows = Array.isArray(input?.comments) ? input.comments : [];
  for (let i = 0; i < rows.length && i < 80; i += 1) {
    const p0 = fromRow(rows[i]);
    if (p0) return p0;
  }
  const given = String(input?.platformId || '').trim();
  if (given) return given;
  const id = String(input?.liveId || '').trim();
  if (isYtPseudoLvShape(id)) return 'youtube';
  return given;
}


/**
 * コメントした人の登録者数・フォロワー数(控えにあるときだけ)。
 * @param {{ uid?: string, login?: string, comments?: any[] }} p
 * @param {unknown} cache
 * @param {string} platformId
 */
function commenterFollowerLabel(p, cache, platformId) {
  return reportInfluenceLabel([{ userId: p.uid, login: p.login }, ...(Array.isArray(p.comments) ? p.comments : [])], cache, platformId);
}

/**
 * 贈ってくれた応援(Bits・サブスク・スーパーチャットなど)の行か。
 * 連続視聴の記念・ポイント交換・フォロー・レイドなどの知らせは、発言に数えないだけで贈り物ではない。
 * @param {any} c
 */
function isGiftRow(c) {
  return isMarketingSupportRow(c) && !isEventRecordKind(c.ytKind);
}

/** 視聴者を連れて来てくれた人の行(Twitch のレイド・Kick のホスト)か。 @param {any} c */
function isRaidRow(c) {
  return c?.ytKind === 'tw_raid' || c?.ytKind === 'kk_host';
}

/** 「レイド 12人」。何回か来てくれたときは一番多い回。 @param {any[]} rows */
function raidLabel(rows) {
  const word = rows[0]?.ytKind === 'kk_host' ? 'ホスト' : 'レイド';
  const viewers = Math.max(0, ...rows.map((r) => Math.floor(Number(r.ytAmount)) || 0));
  return viewers > 0 ? `${word} ${viewers.toLocaleString('ja-JP')}人` : word;
}

export function buildOperatorReportModel(input) {
  const liveId = String(input?.liveId || '').trim();
  const platformId = inferOperatorPlatform({ platformId: input?.platformId, comments: input?.comments, liveId }) || 'niconico';
  const contentKind = resolveOperatorContentKind(input);
  const isVideo = contentKind === 'video';
  const view = marketingViewFor(platformId);
  const pageKind = input?.pageKind || reportPageKindOf(platformId, contentKind);
  const isPosted = pageKind === 'post' || pageKind === 'upload';
  // 突き合わせる相手には配信も動画も投稿もあるので、投稿・投稿動画のレポートでは「記録」と呼ぶ
  const pastWord = isPosted ? '記録' : '配信';
  const creatorNoun = creatorNounFor(platformId, pageKind);
  const giftWord = view?.hideGift || pageKind === 'post' ? '' : (view?.giftWord || (platformId === 'niconico' || !view ? 'ギフト' : 'ギフト'));
  const rawComments = Array.isArray(input?.comments) ? input.comments : [];
  const broadcasterUid = String(input?.broadcasterUserId || '').trim();
  const comments = rawComments.filter((c) => {
    // 来場のお知らせは誰かのコメントではない。人に数えると、来場より多い人がコメントしたことになる
    if (niconicoArrivalSentence(c)) return false;
    if (c && c.isCreator === true) return true;
    const uid = String(c?.userId || c?.ytChannelId || c?.channelId || '').trim();
    if (broadcasterUid && uid && uid === broadcasterUid) return false;
    return true;
  });
  const speech = speechCommentsForMarketing(comments).filter((c) => !isBroadcasterRow(c, broadcasterUid));
  const support = comments.filter((c) => isGiftRow(c));
  const past = Array.isArray(input?.pastBroadcasts) ? input.pastBroadcasts : [];
  const basis = judgeNewVsRepeatBasis(past.length);
  const pastIndex = basis.ok ? indexPastUsers(past.map((b) => ({
    liveId: b?.liveId, comments: speechCommentsForMarketing(b?.comments)
  })), liveId) : new Map();

  /** @type {Map<string, { uid: string, name: string, avatarUrl: string, comments: any[], comparable: boolean, returning: boolean, pastBroadcasts: number, pastComments: number, giftRows: any[], raidRows: any[] }>} */
  const people = new Map();
  for (const c of comments) {
    // 匿名(184)などの配信の中だけの ID は、この配信の中では同じ人にまとめるが、過去とは突き合わせない。
    const comparable = !!uidOf(c) && !isBroadcastScopedPersonRow(c);
    const uid = uidOf(c) || `__row:${String(c?.id || c?.commentNo || nameOf(c) || Math.random())}`;
    let row = people.get(uid);
    if (!row) {
      const pastRow = comparable && basis.ok ? pastIndex.get(uid) : null;
      row = {
        uid,
        name: nameOf(c),
        login: String(c?.login || '').trim(),
        avatarUrl: liveIconUrlForComment(c, input?.liveIcons, platformId),
        comments: [],
        comparable,
        returning: Boolean(pastRow),
        pastBroadcasts: pastRow ? pastRow.broadcastIds.size : 0,
        pastComments: pastRow ? pastRow.totalComments : 0,
        giftRows: [],
        raidRows: [],
      };
      people.set(uid, row);
    }
    row.comments.push(c);
    if (isGiftRow(c)) row.giftRows.push(c);
    else if (isRaidRow(c)) row.raidRows.push(c);
    if (nameOf(c) && !row.name) row.name = nameOf(c);
    if (!row.avatarUrl) row.avatarUrl = liveIconUrlForComment(c, input?.liveIcons, platformId);
    if (c?.login && !row.login) row.login = String(c.login).trim();
  }
  const speakers = [...people.values()].filter((p) => !p.comments.some((c) => isBroadcasterRow(c, broadcasterUid)) && p.comments.some((c) => !isMarketingSupportRow(c)));
  // 「コメントした人」の人数。ID の無い行と配信者(投稿者)本人は数えない(commentPerson.js)
  const speechPeople = speakers.filter((p) => uidOf(p.comments[0]));
  const incomparable = speechPeople.filter((p) => !p.comparable).length;
  const returningPeople = speechPeople.filter((p) => p.comparable && p.returning);
  const unmatchedPeople = speechPeople.filter((p) => p.comparable && !p.returning);
  const firstTimers = basis.ok ? unmatchedPeople : [];

  const threads = Array.isArray(input?.videoThreads) ? input.videoThreads : [];
  const topLevelThreads = threads.filter((t) => !t.parentId && Number(t.replyLevel || 0) === 0);
  const replyByParent = new Map();
  for (const t of threads) {
    if (!t.parentId) continue;
    const arr = replyByParent.get(t.parentId) || [];
    arr.push(t);
    replyByParent.set(t.parentId, arr);
  }
  const pending = topLevelThreads
    .filter((t) => t.isCreator !== true)
    .filter((t) => t.creatorHeart !== true)
    .filter((t) => {
      const replies = replyByParent.get(t.commentId) || [];
      const creatorReplied = replies.some((r) => r.isCreator === true);
      return !creatorReplied;
    })
    .slice()
    .sort((a, b) => (Number(b.likeCount) || 0) - (Number(a.likeCount) || 0) || (Number(b.postedAtMs) || 0) - (Number(a.postedAtMs) || 0));

  /** @type {any[]} */
  const giftPeople = [...people.values()]
    .filter((p) => p.giftRows.length || p.raidRows.length)
    .map((p) => ({
      ...p,
      giftLabel: p.giftRows.length ? summarizeGiftRows(p.giftRows, giftWord, view) : raidLabel(p.raidRows),
    }))
    .sort((a, b) => giftSortKey(b.giftRows, view) - giftSortKey(a.giftRows, view));

  const useReplyThanks = isVideo && (pending.length > 0 || topLevelThreads.length > 0);
  /** @type {any[]} */
  const thanksItems = [];
  if (useReplyThanks) {
    for (const t of pending.slice(0, 12)) {
      thanksItems.push({
        kind: 'pending',
        name: String(t.name || ''),
        uid: String(t.channelId || '').trim(),
        login: String(t.login || '').trim(),
        comparable: Boolean(String(t.channelId || '').trim()),
        avatarUrl: liveIconUrlForComment(t, input?.liveIcons),
        text: String(t.text || ''),
        timeText: String(t.timeText || ''),
        likeCount: t.likeCount,
        replyCount: t.replyCount,
        returning: (() => {
          const uid = String(t.channelId || '').trim();
          return Boolean(uid && basis.ok && pastIndex.get(uid));
        })(),
      });
    }
  } else {
    for (const p of giftPeople.slice(0, 8)) {
      const last = p.giftRows.concat(p.raidRows, p.comments).sort((a, b) => capturedAtOf(b) - capturedAtOf(a))[0];
      thanksItems.push({
        kind: 'gift',
        name: p.name,
        uid: p.uid,
        login: p.login,
        comparable: p.comparable,
        avatarUrl: p.avatarUrl || liveIconUrlForComment(p, input?.liveIcons, platformId),
        text: String(last?.text || ''),
        timeText: capturedAtOf(last) ? formatClock(capturedAtOf(last)) : '',
        giftLabel: p.giftLabel,
        returning: p.returning,
      });
    }
    // v0.1.2265: 同じ人かどうかは視聴者の ID(このサービスの中・people の鍵)で決める。名前が同じ別の人はまとめない。
    //   8人の上限は、贈った人と重なる人を外したあとに数える(重なりで初めての人が減らない)。
    const giftKeys = new Set(thanksItems.filter((x) => x.kind === 'gift').map((x) => `${platformId}:${x.uid}`));
    for (const p of firstTimers
      .filter((fp) => !giftKeys.has(`${platformId}:${fp.uid}`))
      .sort((a, b) => capturedAtOf(a.comments[0]) - capturedAtOf(b.comments[0]))
      .slice(0, 8)) {
      const first = p.comments.slice().sort((a, b) => capturedAtOf(a) - capturedAtOf(b))[0];
      thanksItems.push({
        kind: 'first',
        name: p.name,
        uid: p.uid,
        login: p.login,
        comparable: p.comparable,
        avatarUrl: p.avatarUrl || liveIconUrlForComment(p, input?.liveIcons, platformId),
        text: String(first?.text || ''),
        timeText: capturedAtOf(first) ? formatClock(capturedAtOf(first)) : '',
        commentCount: p.comments.filter((c) => !isMarketingSupportRow(c)).length,
        returning: false,
      });
    }
    markSameNameThanks(thanksItems, platformId);
    for (const it of thanksItems) it.followerLabel = commenterFollowerLabel(it, input?.influenceCache, platformId);
  }

  // ID が無くても名前が分かる人は載せる。名前も ID も無い行は、1件ずつ「匿名」が並ぶだけなので載せない
  const topPeople = speakers
    .filter((p) => uidOf(p.comments[0]) || p.name)
    .sort((a, b) => b.comments.filter((c) => !isMarketingSupportRow(c)).length - a.comments.filter((c) => !isMarketingSupportRow(c)).length)
    .slice(0, 20)
    .map((p) => ({
      name: p.name,
      uid: p.uid,
      login: p.login,
      comparable: p.comparable,
      avatarUrl: p.avatarUrl || liveIconUrlForComment(p, input?.liveIcons, platformId),
      commentCount: p.comments.filter((c) => !isMarketingSupportRow(c)).length,
      likeTotal: sumCommentLikes(p.comments),
      giftLabel: p.giftRows.length ? summarizeGiftRows(p.giftRows, giftWord, view) : '',
      followerLabel: commenterFollowerLabel(p, input?.influenceCache, platformId),
      returning: p.returning,
      pending: useReplyThanks && pending.some((t) => t.channelId && uidOf({ userId: t.channelId }) === p.uid),
    }));

  const threadCards = (useReplyThanks ? topLevelThreads : []).slice(0, 15).map((t) => ({
    ...t,
    replies: replyByParent.get(t.commentId) || [],
    pending: pending.includes(t) || pending.some((p) => p.commentId === t.commentId),
  }));

  const estimates = officialEstimatesForOperator(platformId, comments, { officialGiftPts: input?.officialGiftPts });
  const giftCards = buildGiftCards({ support, giftWord, view, officialGiftPts: input?.officialGiftPts, estimates });

  const speechTimes = speech.filter((c) => capturedAtOf(c));
  // 2026-12-17: 動画・録画は 1 日に収まっていても「何時ごろ」は読んだ時刻で、意味がない。日で出す。
  const useDayBuckets = isVideo;
  const peaks = useDayBuckets ? dayPeakBuckets(speechTimes) : commentPeakBuckets(speech);
  const silentSpan = useDayBuckets ? null : silentSpanBeforeOpen(speech);
  const peakNote = peaks.length
    ? peakSummary(peaks, useDayBuckets, speech.length > speechTimes.length, silentSpan)
    : '';

  const related = input?.relatedChip && (input.relatedChip.videos?.length || input.relatedChip.chipLabels?.length)
    ? input.relatedChip
    : null;

  const pageCommentCount = measuredPositiveCount(input?.pageFacts?.commentCount ?? input?.pageFacts?.slotCommentCount);
  const pageViews = measuredPositiveCount(input?.pageCount ?? input?.pageFacts?.viewCount);
  const visitors = measuredPositiveCount(input?.visitorCount);
  const concurrentPeak = measuredPositiveCount(input?.concurrentPeak);
  const loadedCommentCount = measuredPositiveCount(input?.pageFacts?.loadedCommentCount ?? input?.loadedCommentCount);
  const viewsLabel = isVideo ? '再生数' : String(view?.pageCountLabel || '').trim();
  const audienceWhole = resolveAudienceWholeSize({
    visitorCount: visitors,
    pageViews,
    viewsLabel,
    concurrentPeak,
    concurrentLabel: String(view?.concurrentLabel || (platformId === 'niconico' || !view ? '視聴者数' : '視聴者数')).trim() || '視聴者数',
  });
  const commentShareSub = formatAudienceShareSubtext(speechPeople.length, audienceWhole);
  const giftPeopleCount = speechPeople.filter((p) => p.giftRows.length > 0).length;

  /** @type {Array<{ key: string, value: string, label: string, hint: string }>} */
  const kpis = [];
  const commenterCount = speechPeople.length;
  if (commenterCount > 0) {
    const sourceHint = isVideo && loadedCommentCount != null
      ? `画面に出ていた ${loadedCommentCount.toLocaleString('ja-JP')}件から`
      : `このPCの記録 ${speech.length.toLocaleString('ja-JP')}件から`;
    kpis.push({
      key: 'commenters',
      value: `${commenterCount.toLocaleString('ja-JP')}人`,
      label: 'コメントした人',
      hint: commentShareSub !== '—' ? `${commentShareSub} · ${sourceHint}` : sourceHint,
    });
  }
  if (basis.ok && returningPeople.length > 0) {
    kpis.push({
      key: 'returning',
      value: `${returningPeople.length.toLocaleString('ja-JP')}人`,
      label: `以前の${pastWord}でも書いてくれた人`,
      hint: isPosted ? 'このPCの記録と照合' : 'このPCの配信記録と照合',
    });
  }
  if (useReplyThanks && pending.length > 0) {
    kpis.push({
      key: 'pending',
      value: `${pending.length.toLocaleString('ja-JP')}件`,
      label: 'おへんじできるコメント',
      hint: '返信・ハートがまだ無いもの',
    });
  } else if (support.length > 0 && giftWord) {
    const pts = numOrNull(input?.officialGiftPts);
    const giftShare = formatParticipationPct(giftPeopleCount, commenterCount);
    const giftHintBase = pts != null ? '公式の履歴で確認できた範囲' : 'このPCの記録';
    kpis.push({
      key: 'gifts',
      value: pts != null ? `${pts.toLocaleString('ja-JP')}pt` : `${support.length.toLocaleString('ja-JP')}件`,
      label: giftWord,
      hint: giftShare !== '—'
        ? `コメントした人の ${giftShare}（${giftPeopleCount.toLocaleString('ja-JP')}人） · ${giftHintBase}`
        : giftHintBase,
    });
  }
  if (visitors != null) {
    kpis.push({ key: 'visitors', value: `${visitors.toLocaleString('ja-JP')}人`, label: '来場者', hint: 'ページの来場者（取れていたとき）' });
  } else if (pageViews != null && viewsLabel) {
    kpis.push({
      key: 'views',
      value: pageViews.toLocaleString('ja-JP'),
      label: viewsLabel,
      hint: 'ページの表示',
    });
  } else if (pageCommentCount != null && isVideo) {
    kpis.push({
      key: 'pageComments',
      value: `${pageCommentCount.toLocaleString('ja-JP')}件`,
      label: 'ページのコメント数',
      hint: '見出しの表示。全部は読んでいません',
    });
  } else if (concurrentPeak != null) {
    const concurrentLabel = String(view?.concurrentLabel || (platformId === 'niconico' || !view ? '推定同時接続' : '視聴者数')).trim() || '視聴者数';
    kpis.push({
      key: 'concurrent',
      value: `${concurrentPeak.toLocaleString('ja-JP')}人`,
      label: `${concurrentLabel}の山`,
      hint: 'このPCの記録の山',
    });
  }
  // fourth slot: page comment count on video if not already used
  if (kpis.length < 4 && pageCommentCount != null && !kpis.some((k) => k.key === 'pageComments') && isVideo) {
    kpis.push({
      key: 'pageComments',
      value: `${pageCommentCount.toLocaleString('ja-JP')}件`,
      label: 'ページのコメント数',
      hint: '見出しの表示。全部は読んでいません',
    });
  }

  const giftSharePct = formatParticipationPct(giftPeopleCount, commenterCount);
  const leadSentence = buildLeadSentence({
    isVideo,
    pageWord: platformId === 'instagram' && isVideo ? operatorProgramWord(platformId, contentKind) : isVideo ? '動画' : '配信',
    pastWord,
    commenterCount,
    returningCount: basis.ok ? returningPeople.length : null,
    pendingCount: useReplyThanks ? pending.length : null,
    giftCount: support.length,
    giftWord,
    officialGiftPts: numOrNull(input?.officialGiftPts),
    peakNote: peaks.length > 1 ? peakNote : '',
    basisOk: basis.ok,
    wholeLabel: audienceWhole.label,
    commentSharePct: commentShareSub !== '—' ? formatParticipationPct(commenterCount, audienceWhole.count) : '—',
    giftSharePct,
    giftPeopleCount,
  });

  /** @type {Array<{ id: string, key: string, title: string, why: string, data: any }>} */
  const sections = [];
  const push = (key, title, why, data, empty) => {
    if (empty) return;
    sections.push({ id: `mkt-op-${key}`, key, title, why, data });
  };

  if (useReplyThanks) {
    push(
      'thanks',
      'おへんじできるコメント',
      '投稿者の返信やハートが、まだついていないコメントです。いいねが多いものから並べています。',
      { items: thanksItems, more: Math.max(0, pending.length - thanksItems.length), mode: 'pending' },
      thanksItems.length === 0,
    );
  } else {
    push(
      'thanks',
      '声をかけてくれた人',
      giftWord
        ? `${giftWord}を贈ってくれた人と、この${operatorProgramWord(platformId, contentKind)}で初めて書いてくれた人です。お礼や名前呼びの手がかりとして並べています。`
        : `この${operatorProgramWord(platformId, contentKind)}で初めて書いてくれた人です。お礼や名前呼びの手がかりとして並べています。`,
      { items: thanksItems, mode: 'live', basisOk: basis.ok, firstTimerNote: basis.ok
        ? `初めての人は、このPCの過去の${isPosted ? '' : '配信'}記録に名前が無かった人です。記録していない${isPosted ? operatorProgramWord(platformId, contentKind) : '配信'}に居た可能性は、ここでは分かりません。`
        : `過去の${pastWord}を読み込んでいないため、初めてかどうかは出ていません。` },
      thanksItems.length === 0,
    );
  }

  const cheers = input?.cheers || null;
  push(
    'cheers',
    '前向きなコメント',
    `応援・感動・驚き・楽しさの言葉や絵文字があるコメントを数えた目安です。皮肉は見分けられず、試しに確かめた136件では、前向きと数えた4件に1件ほどが違いました。${giftWord ? `${giftWord}と` : ''}${creatorNoun}本人の行は入れていません。`,
    cheers && {
      ...cheers,
      isVideo,
      regularsTotal: cheers.regulars.length,
      regulars: cheers.regulars.slice(0, CHEERS_REGULARS_MAX).map((c) => {
        const p = people.get(c.uid);
        return { ...c, name: p?.name || '', login: p?.login || '', comparable: true, avatarUrl: p?.avatarUrl || '' };
      }),
    },
    !cheers,
  );

  push(
    'who',
    '誰が来てくれたか',
    basis.ok
      ? `名前が分かる人だけを、このPCの過去の${isPosted ? '' : '配信'}記録と突き合わせています。記録の無い人を「新しい人」とは書いていません。`
      : `過去の${pastWord}を突き合わせていないので、新しい人／また来てくれた人の数は出していません。`,
    {
      returning: returningPeople.slice(0, 8).map((p) => ({
        name: p.name,
        uid: p.uid,
        login: p.login,
        comparable: p.comparable,
        avatarUrl: p.avatarUrl || liveIconUrlForComment(p, input?.liveIcons, platformId),
        pastBroadcasts: p.pastBroadcasts,
        commentCount: p.comments.filter((c) => !isMarketingSupportRow(c)).length,
        followerLabel: commenterFollowerLabel(p, input?.influenceCache, platformId),
      })),
      returningCount: returningPeople.length,
      unmatchedCount: basis.ok ? unmatchedPeople.length : null,
      incomparableCount: incomparable,
      commenterCount,
      visitorCount: visitors,
      commentSharePct: visitors != null ? formatParticipationPct(commenterCount, audienceWhole.count) : '—',
      pageCommentCount,
      loadedCommentCount,
      basisOk: basis.ok,
      isVideo,
    },
    commenterCount === 0 || !basis.ok,
  );

  // 同じ配信者の過去の配信だと分かっているものだけで数える(他の人の配信の常連を混ぜない)。
  const sameIds = Array.isArray(input?.pastSameBroadcasterLiveIds)
    ? new Set(input.pastSameBroadcasterLiveIds.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean))
    : null;
  const missed = !isVideo && basis.ok && sameIds && sameIds.size >= MISSED_REGULAR_MIN_BROADCASTS
    ? findMissedRegulars({
      pastBroadcasts: past.filter((b) => sameIds.has(String(b?.liveId || '').trim().toLowerCase())),
      currentLiveId: liveId,
      currentComments: rawComments,
      broadcasterUserId: broadcasterUid,
    })
    : { rows: [], total: 0 };
  push(
    'missed',
    'いつも来てくれるのに、今回は見かけなかった人',
    `この配信者の過去の配信で、このPCに記録がある ${sameIds ? sameIds.size : 0}配信のうち ${MISSED_REGULAR_MIN_BROADCASTS}配信以上で書いてくれた人です。今回の記録にはコメントも応援もありませんでした。見ていても書かなかっただけの人もここに出ます。次の配信で名前を呼ぶ手がかりにしてください。`,
    {
      rows: missed.rows.map((p) => ({
        ...p,
        avatarUrl: p.avatarUrl || liveIconUrlForComment(p, input?.liveIcons, platformId),
        followerLabel: commenterFollowerLabel(p, input?.influenceCache, platformId),
      })),
      total: missed.total,
      pastCount: sameIds ? sameIds.size : 0,
    },
    missed.rows.length === 0,
  );

  const influence = buildInfluenceRanking({
    people: speechPeople.map((p) => ({ ...p, commentCount: p.comments.filter((c) => !isMarketingSupportRow(c)).length })),
    influenceCache: input?.influenceCache,
    followerSamples: input?.followerSamples,
    followerEndedAtMs: input?.followerEndedAtMs,
    broadcasterUserId: broadcasterUid,
    platformId,
  });
  push(
    'influence',
    '影響力ランキング',
    `コメントした人を、${influence.noun}数の多い順に並べています。人数を読めた人だけを載せています。`,
    {
      ...influence,
      giftWord,
      rows: influence.rows.map((p) => ({
        name: p.name,
        uid: p.uid,
        login: p.login,
        comparable: p.comparable,
        avatarUrl: p.avatarUrl,
        rank: p.rank,
        followerCount: p.followerCount,
        countLabel: p.countLabel,
        gold: p.gold,
        commentCount: p.commentCount,
        giftLabel: p.giftRows.length ? summarizeGiftRows(p.giftRows, giftWord, view) : '',
        returning: p.returning,
      })),
    },
    influence.rows.length === 0,
  );

  push(
    'top',
    'よく書いてくれた人',
    isVideo
      ? '画面に出ていたコメントの件数です。同じ人の返信も含みます。'
      : 'このPCが受け取ったコメントの件数です。配信者本人は除いています。',
    { rows: topPeople, hasLikes: topPeople.some((p) => p.likeTotal != null), giftWord },
    topPeople.length === 0,
  );

  push(
    'threads',
    'コメント・いいね・返信',
    '書き出したときに画面に出ていたスレッドです。数字はページの表示のままです。',
    { cards: threadCards },
    threadCards.length === 0,
  );

  push(
    'gifts',
    giftWord || '応援',
    view?.id === 'youtube'
      ? 'YouTube の言葉のままです。チャットに書いてあった金額と、公式の単価で出せる推定だけを載せています。'
      : `${giftWord || '応援'}の記録です。公式の単価で出せる推定だけ金額を出し、それ以外は件数だけです。`,
    { cards: giftCards, estimates, rows: giftLedgerRows(support, view).slice(0, 8), giftWord },
    giftCards.length === 0 && estimates.length === 0 && support.length === 0,
  );

  push(
    'peaks',
    useDayBuckets ? 'コメントが集まった日' : 'コメントが集まった時間',
    isVideo
      ? '画面に出ていたコメントの、おおよその投稿日です（「3日前」などの表示から換算することがあります）。'
      : 'コメントが書かれた時刻です。分からないものは、このPCが受け取った時刻です。',
    { buckets: peaks, note: [peakNote, silentSpanNote(silentSpan, peaks)].filter(Boolean).join(' '), concurrentPeak, concurrentLabel: view?.concurrentLabel || (platformId === 'niconico' || !view ? '推定同時接続' : '視聴者数'), ...(input?.viewerSurge ? { viewerSurge: input.viewerSurge } : {}) },
    peaks.length === 0,
  );

  push(
    'related',
    'この動画の隣に並んでいたもの',
    'YouTube 右側のチップに、どのチャンネルの動画が座っていたかの記録です。新しい通信はせず、書き出したときに画面に出ていたチップだけを載せています。',
    { snapshot: related, operatorName: String(input?.broadcasterName || '') },
    !related,
  );

  // Enforce order
  const ordered = [];
  for (const key of OPERATOR_SECTION_ORDER) {
    const s = sections.find((x) => x.key === key);
    if (s) ordered.push(s);
  }

  return {
    liveId,
    platformId,
    contentKind,
    isVideo,
    programWord: operatorProgramWord(platformId, contentKind),
    pastWord,
    creatorNoun,
    isPosted,
    title: String(input?.broadcastTitle || '').trim(),
    leadSentence,
    kpis: kpis.slice(0, 4),
    sections: ordered,
    sectionKeys: ordered.map((s) => s.key),
    basisOk: basis.ok,
    commenterCount,
    audienceWhole,
    commentShareSub,
    returningCount: basis.ok ? returningPeople.length : null,
    unmatchedCount: basis.ok ? unmatchedPeople.length : null,
    incomparableCount: incomparable,
  };
}

/**
 * 金額の単位。通貨の無い数(レイド・ホストの人数、連続視聴の回数)はお金ではないので '' を返し、件数に数える。
 * @param {any} r
 */
function giftAmountUnitKey(r) {
  const cur = String(r?.ytCurrency || '').trim().toUpperCase();
  return cur === '¥' || cur === '￥' ? 'JPY' : cur;
}

// 金額の無い応援の行が何件か(giftRowUnits)は ytMembershipGift.js が正本。欄の文字(summarizeGiftRows)と並べ順(giftSortKey)が同じ数え方を使う。

/** @param {any[]} rows @param {string} giftWord */
function summarizeGiftRows(rows, giftWord) {
  if (!rows.length) return '';
  /** @type {Map<string, number>} 単位ごとの合計。違う単位は足さない */
  const amounts = new Map();
  let count = 0;
  for (const r of rows) {
    const amt = Number(r.ytAmount);
    const cur = giftAmountUnitKey(r);
    if (cur && Number.isFinite(amt) && amt > 0) {
      amounts.set(cur, (amounts.get(cur) || 0) + amt);
    } else {
      count += giftRowUnits(r);
    }
  }
  if (amounts.size === 1) {
    const [[cur, amount]] = [...amounts];
    return `${giftWord} ${amount.toLocaleString('ja-JP')}${currencyUnit(cur)}`;
  }
  if (amounts.size > 1) {
    // ¥1,000 と $5 を足して「1,005 USD」にしない。全部を円に直せるときだけ、「約5,000円」の形で出す
    let yen = 0;
    for (const [cur, amount] of amounts) {
      const rate = jpyPerCurrencyUnit(cur);
      if (rate == null) {
        yen = 0;
        break;
      }
      yen += amount * rate;
    }
    if (yen > 0) return `${giftWord} 約${Math.round(yen).toLocaleString('ja-JP')}円`;
  }
  return `${giftWord} ${Math.max(count, rows.length).toLocaleString('ja-JP')}件`;
}

/**
 * お礼の欄の並べ順。お金は円のめやすに直して足す(ytPaidAmountJpyForSort と同じ物差し)。
 * 違う通貨の数をそのまま足すと ₩20,000(約2,000円)の人が ¥10,000 の人より上に来る。
 * 円に直せない通貨(₫ の VND など)は 0(応援が届いた瞬間と同じ yenSortValue)。数のままだと ₫50,000(約300円)の人が上に来る。
 * @param {any[]} rows @param {any} view
 */
function giftSortKey(rows, _view) {
  let n = 0;
  for (const r of rows) {
    const amt = Number(r.ytAmount);
    const cur = giftAmountUnitKey(r);
    if (cur && Number.isFinite(amt) && amt > 0) n += yenSortValue(amt, cur);
    else n += giftRowUnits(r);
  }
  return n;
}

function buildGiftCards({ support, giftWord, view: _view, officialGiftPts, estimates }) {
  /** @type {Array<{ value: string, label: string, hint: string }>} */
  const cards = [];
  if (support.length) {
    cards.push({ value: `${support.length.toLocaleString('ja-JP')}件`, label: `${giftWord || '応援'}の件数`, hint: 'このPCの記録' });
  }
  const pts = numOrNull(officialGiftPts);
  if (pts != null) {
    cards.push({ value: `${pts.toLocaleString('ja-JP')}pt`, label: 'ptの合計', hint: '公式の履歴' });
  }
  const senders = new Set();
  for (const r of support) {
    const u = uidOf(r) || nameOf(r);
    if (u) senders.add(u);
  }
  if (senders.size) {
    cards.push({ value: `${senders.size.toLocaleString('ja-JP')}人`, label: '贈ってくれた人', hint: '記録に名前があった人' });
  }
  for (const est of estimates) {
    cards.push({ value: est.text, label: `推定 ${est.label.replace(/^推定（|）$/g, '').replace(/^推定/, '')}`.trim(), hint: est.note ? '公式の単価による推定' : '推定' });
  }
  return cards;
}

function giftLedgerRows(support, view) {
  return support
    .slice()
    .sort((a, b) => capturedAtOf(a) - capturedAtOf(b))
    .map((r) => ({
      timeText: capturedAtOf(r) ? formatClock(capturedAtOf(r)) : '',
      name: nameOf(r),
      login: String(r.login || '').trim(),
      uid: uidOf(r),
      comparable: !!uidOf(r),
      label: String(r.ytGiftName || r.text || '').trim() || supportArrivalLabel(r, view?.id) || view?.giftWord || 'ギフト',
      amount: Number(r.ytAmount) > 0 ? `${Number(r.ytAmount).toLocaleString('ja-JP')}${currencyUnit(String(r.ytCurrency || ''))}` : (Number(r.ytGiftCount) > 0 ? `${Number(r.ytGiftCount)}件` : ''),
    }))
    .filter((r) => r.name || r.label);
}

function numOrNull(v) {
  if (v == null) return null;
  if (typeof v === 'string' && !v.trim()) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

/** 測れていない 0 は「無い」とみなす。サマリーに 0 を出さないための判定。 */
function measuredPositiveCount(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : null;
}


function dayPeakBuckets(comments) {
  /** @type {Map<string, { startAt: number, count: number, label: string }>} */
  const map = new Map();
  for (const c of comments) {
    const at = capturedAtOf(c);
    if (!at) continue;
    const d = jstParts(new Date(at)); // 日本時間の日で分ける
    const key = `${d.year}-${d.month}-${d.day}`;
    const startAt = Date.UTC(d.year, d.month - 1, d.day) - JST_OFFSET_MS;
    const prev = map.get(key);
    if (!prev) map.set(key, { startAt, count: 1, label: formatDay(startAt) });
    else prev.count += 1;
  }
  const out = [...map.values()].sort((a, b) => a.startAt - b.startAt);
  // 動画のコメントは何年にもわたる。「12月17日」だけだと年が違っても同じ日に見えるので、年をまたぐときは年を付ける。
  if (out.length && jstParts(new Date(out[0].startAt)).year !== jstParts(new Date(out[out.length - 1].startAt)).year) {
    for (const b of out) b.label = `${jstParts(new Date(b.startAt)).year}年${b.label}`;
  }
  return out;
}

/** 開く前の空きがこれより長いときだけ、読んでいない時間があるかもしれないと言う(山の1本と同じ幅) */
const SILENT_SPAN_MIN_MS = 15 * 60_000;

/**
 * 途中から開いた配信は、開く前の分を配信の最初から順に読み足す(skipVoice の行)。読み終わる前に作ったレポートでは、
 *   読み足した最後の行と、開いてから届いた最初の行のあいだが空く。その空きの始まりと終わり。無ければ null。
 * @param {readonly any[]} comments
 * @returns {{ fromMs: number, toMs: number } | null}
 */
export function silentSpanBeforeOpen(comments) {
  let toMs = Infinity;
  for (const c of comments) {
    const at = isBackfilledComment(c) ? 0 : capturedAtOf(c);
    if (at && at < toMs) toMs = at;
  }
  if (toMs === Infinity) return null;
  let fromMs = 0;
  for (const c of comments) {
    const at = isBackfilledComment(c) ? capturedAtOf(c) : 0;
    if (at < toMs && at > fromMs) fromMs = at;
  }
  return fromMs && toMs - fromMs >= SILENT_SPAN_MIN_MS ? { fromMs, toMs } : null;
}

/**
 * @param {{ fromMs: number, toMs: number } | null} span
 * @param {readonly { label: string }[]} buckets 山。24時間を超える記録では山の名前に日付が付く(commentPeakBuckets)。同じ書き方にそろえる
 */
function silentSpanNote(span, buckets) {
  if (!span) return '';
  const clock = buckets[0]?.label.includes('/') ? formatDayClock : formatClock;
  return `${clock(span.fromMs)}〜${clock(span.toMs)} のコメントは記録にありません。途中から開いた配信では、開く前の分をまだ読み終えていないことがあります。`;
}

/** @param {{ fromMs: number, toMs: number } | null} [silentSpan] */
function peakSummary(buckets, useDay, hasUntimed, silentSpan = null) {
  if (!buckets.length) return '';
  // 山が1つだけの記録では、その1つに全部が入る。「いちばん多い」と比べる相手がいない。
  if (buckets.length === 1) {
    const only = buckets[0];
    const count = only.count.toLocaleString('ja-JP');
    // 時刻の無いコメントは山に入らない。件数が「このPCの記録」と違う理由が分かるように書く。
    const what = hasUntimed ? '時刻の分かるコメント' : 'コメントの記録';
    return useDay
      ? `${what}は ${only.label}の1日分です（${count}件）。`
      : `${what}は ${only.label}ごろの15分以内に収まっています（${count}件）。`;
  }
  const top = buckets.slice().sort((a, b) => b.count - a.count)[0];
  if (!top || top.count <= 0) return '';
  const second = buckets.slice().sort((a, b) => b.count - a.count)[1];
  const unit = useDay ? '' : 'ごろ';
  // 記録の無い時間から始まる山は、最初のコメントの時刻で呼ぶ
  const clock = buckets[0].label.includes('/') ? formatDayClock : formatClock; // 山の名前と同じ書き方
  const at = (b) => (silentSpan && b.startAt > silentSpan.fromMs && b.startAt < silentSpan.toMs ? clock(silentSpan.toMs) : b.label);
  let s = `${silentSpan ? '記録にある中で' : ''}いちばん多いのは ${at(top)}${unit}（${top.count.toLocaleString('ja-JP')}件）です。`;
  if (second && second.count > 0 && second !== top) {
    s += ` 次は ${at(second)}${unit}（${second.count.toLocaleString('ja-JP')}件）です。`;
  }
  return s;
}

function buildLeadSentence(p) {
  const parts = [];
  if (p.commenterCount > 0) {
    let s = `この${p.pageWord}にコメントした ${p.commenterCount.toLocaleString('ja-JP')}人`;
    if (p.commentSharePct && p.commentSharePct !== '—' && p.wholeLabel) {
      s += `（${p.wholeLabel}の ${p.commentSharePct}）`;
    }
    if (p.basisOk && p.returningCount != null) {
      s += `のうち、${p.returningCount.toLocaleString('ja-JP')}人は以前の${p.pastWord}でも書いてくれていました`;
    }
    s += '。';
    parts.push(s);
  }
  if (p.pendingCount != null && p.pendingCount > 0) {
    parts.push(`投稿者のおへんじやハートがまだついていないコメントが ${p.pendingCount.toLocaleString('ja-JP')}件あります。`);
  } else if (p.giftCount > 0 && p.giftWord) {
    const giftShare = p.giftSharePct && p.giftSharePct !== '—'
      ? `（コメントした人の ${p.giftSharePct}）`
      : '';
    if (p.officialGiftPts != null) {
      parts.push(`${p.giftWord}は ${p.giftCount.toLocaleString('ja-JP')}件・${p.officialGiftPts.toLocaleString('ja-JP')}pt${giftShare}。`);
    } else {
      parts.push(`${p.giftWord}は ${p.giftCount.toLocaleString('ja-JP')}件あります${giftShare}。`);
    }
  }
  if (p.peakNote) parts.push(p.peakNote);
  return parts.join('');
}

/**
 * 「作った数字」をレポートに出していないことの検査用。
 * @param {ReturnType<typeof buildOperatorReportModel>} model
 * @returns {string[]}
 */
export function inventedNumberViolations(model) {
  /** @type {string[]} */
  const v = [];
  if (!model) return ['model が無い'];
  if (!model.basisOk) {
    if (model.returningCount != null) v.push('過去配信が無いのに returningCount を出している');
    if (model.unmatchedCount != null) v.push('過去配信が無いのに unmatchedCount を出している');
    const who = model.sections.find((s) => s.key === 'who');
    if (who && (who.data.returningCount > 0 || who.data.unmatchedCount != null)) {
      v.push('過去配信が無いのに誰が来たかで新規／再訪の数を出している');
    }
    const blob = JSON.stringify(model);
    if (/新規\s*100%|全員が「?新規|newRatio|100%/.test(blob) && /新規/.test(blob)) {
      v.push('過去配信が無いのに新規100%に読める値がある');
    }
  }
  for (const est of (model.sections.find((s) => s.key === 'gifts')?.data?.estimates || [])) {
    if (!/[0-9]/.test(String(est.text || ''))) v.push(`推定に数字が無い: ${est.text}`);
    if (String(est.text || '').trim() === '—') v.push('推定がダッシュだけ');
  }
  return v;
}
