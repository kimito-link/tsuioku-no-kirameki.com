/**
 * 追憶メディアキット向けの期間集計。
 * plain data のみを受け取り、IndexedDB / chrome.* / DOM には依存しない。
 */

import { isGenericComeviewName } from './comeviewRows.js';
import { isTcBroadcastScopedAnonComment } from './twitcasting/tcParse.js';
import { isBroadcastScopedPersonRow } from './commenterHistoricalAnalytics.js';
import { followerKpiLabels, followerKpiTexts, getFollowerSeries } from './platform/followerCountSample.js';
import { followerSeriesForPlatform } from './platform/followerSampleStore.js';
import { excludeBroadcasterFromCommentEntries } from './excludeBroadcasterFromCommentEntries.js';
import { resolveBroadcastVisitorCount, resolveMaxSeenCumulativeCount } from './resolveVisitorCount.js';
import { resolveBroadcastCommentCount, resolveBroadcastOfficialCommentCount } from './resolveOfficialCommentCount.js';
import { buildConcurrentTimelineSeries } from './concurrentTimelineSeries.js';
import { isOldestBroadcastSessionCut, splitBroadcastSessionRows } from './broadcastSessionRows.js';
import { toEpochMs } from './timeAuthority.js';
import { isAvatarUrlForUserId } from '../shared/avatar/avatarUrlGuard.js';
import { isMarketingSupportRow } from './viewerCommentPace.js';
import { niconicoArrivalSentence } from './arrivalNoticeRows.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** コメント応援の集計対象とする直近配信数の上限(全件読みの負荷cap・脚注に明記する)。 */
export const MEDIA_KIT_COMMENT_LIVE_CAP = 12;

/** @param {unknown} value */
function finiteNonNegative(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * ch… の 2 回目以降の番組の手元の記録件数 = その番組までの件数 − 前の番組までの件数(0 未満にしない)。
 * @param {number|null} count
 * @param {number} before
 * @returns {number|null}
 */
function subtractRecordedBefore(count, before) {
  return count == null ? null : Math.max(0, count - before);
}

/**
 * 手元で記録した視聴者のコメント数。来場のお知らせ・応援の行・配信者本人は入れない(HTML レポート・マーケと同じ数え方)。
 *   書き出すときにコメントを数え直した値。読めなかった配信は記録の行の viewerCommentCount(その番組だけの数・最大1分古い。
 *   配信者が分かる前の行は配信者本人のコメントも入る)。どちらも無い配信は保存件数(お知らせも入る)を使う。
 * @param {{ liveId: string, rows: MediaKitSummaryRow[], recordedBefore: number }} live
 * @param {Record<string, number>|undefined} countByLive
 */
function recordedViewerComments(live, countByLive) {
  return countByLive?.[live.liveId]
    ?? resolveMaxSeenCumulativeCount({ recordedCounts: live.rows.map((r) => r.viewerCommentCount) })
    ?? subtractRecordedBefore(resolveMaxSeenCumulativeCount({ recordedCounts: live.rows.map((r) => r.commentStorageCount) }), live.recordedBefore);
}

/** @param {unknown} value */
function positiveTimestamp(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** @param {unknown} value */
function cleanText(value) {
  return String(value ?? '').trim();
}

/** @param {number[]} values */
function average(values) {
  if (!values.length) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/**
 * 1分ごとにならしてからの平均。最大の人数が伸びている間は1分に何行も控えるので、そのまま割ると多い側に寄る。
 * @param {ReadonlyArray<{ minute: number, value: number }>} points
 */
function averagePerMinute(points) {
  /** @type {Map<number, number[]>} */
  const byMinute = new Map();
  for (const { minute, value } of points) byMinute.set(minute, [...(byMinute.get(minute) || []), value]);
  return average([...byMinute.values()].map((values) => /** @type {number} */ (average(values))));
}

/**
 * @typedef {{
 *   liveId?: unknown,
 *   capturedAt?: unknown,
 *   commentStorageCount?: unknown,
 *   viewerCommentCount?: unknown,
 *   uniqueKnownCommenters?: unknown,
 *   peakConcurrentEstimate?: unknown,
 *   officialCommentCount?: unknown,
 *   officialViewerCount?: unknown,
 *   viewerCountFromDom?: unknown,
 *   broadcasterName?: unknown,
 *   broadcasterUserId?: unknown,
 *   broadcasterIconUrl?: unknown
 * }} MediaKitSummaryRow
 */

/**
 * @typedef {{
 *   liveId?: unknown,
 *   capturedAt?: unknown,
 *   followerCount?: unknown,
 *   nickname?: unknown,
 *   name?: unknown,
 *   userId?: unknown,
 *   avatarUrl?: unknown,
 *   iconUrl?: unknown
 * }} MediaKitProfileSnapshot
 */

/**
 * 配信ごとにまとめる。ch… は同じ ID に毎週別の番組が積まれるので、popup の前回の配信カード・HTML レポートと
 * 同じ切り方(broadcastSessionRows.js)で番組ごとに分ける(先週の来場を今週の値にしない・配信時間を 1 週間にしない)。
 * 手元の記録件数(commentStorageCount)は ch… の保存キーに積み上がるので、前の番組までの件数を recordedBefore に持つ。
 * ch… の行が記録の上限(rowCap)まで読めたときは、前の方が消されたいちばん古い番組を入れない(短い 1 配信として数えない。
 *   その番組のギフトも、次の番組の始まりより前なのでどの番組にも入らない)。番組が 1 つだけなら外さない。
 * @param {MediaKitSummaryRow[]} rows
 * @param {number} [rowCap] 1 キーで読んだ行の上限
 * @returns {Map<string, { liveId: string, rows: Array<MediaKitSummaryRow & { capturedAt: number }>, firstAt: number, finalAt: number, finalRow: MediaKitSummaryRow, recordedBefore: number, giftFromMs: number, giftUntilMs: number }>}
 */
function groupSummaryRows(rows, rowCap) {
  /** @type {Map<string, Array<MediaKitSummaryRow & { capturedAt: number }>>} */
  const grouped = new Map();
  for (const raw of Array.isArray(rows) ? rows : []) {
    if (!raw || typeof raw !== 'object') continue;
    const liveId = cleanText(raw.liveId).toLowerCase();
    const capturedAt = positiveTimestamp(raw.capturedAt);
    if (!liveId || capturedAt == null) continue;
    const list = grouped.get(liveId) || [];
    list.push({ ...raw, capturedAt });
    grouped.set(liveId, list);
  }

  /** @type {Map<string, { liveId: string, rows: Array<MediaKitSummaryRow & { capturedAt: number }>, firstAt: number, finalAt: number, finalRow: MediaKitSummaryRow, recordedBefore: number, giftFromMs: number, giftUntilMs: number }>} */
  const out = new Map();
  for (const [liveId, all] of grouped) {
    let recordedBefore = 0;
    const sessions = splitBroadcastSessionRows(all, liveId);
    const isCh = liveId.startsWith('ch');
    const skipOldest = isOldestBroadcastSessionCut(liveId, sessions.length, all.length, rowCap);
    sessions.forEach((list, index) => {
      const countedBefore = recordedBefore;
      recordedBefore = Math.max(recordedBefore, resolveMaxSeenCumulativeCount({ recordedCounts: list.map((r) => r.commentStorageCount) }) ?? 0);
      if (skipOldest && index === 0) return;
      const first = list[0];
      const final = list[list.length - 1];
      out.set(index ? `${liveId}#${index}` : liveId, {
        liveId,
        rows: list,
        firstAt: first.capturedAt,
        finalAt: final.capturedAt,
        finalRow: final,
        recordedBefore: countedBefore,
        // ch… のギフトは、この番組の始まりから次の番組の始まりまでに投げられた分(記録の countProgramGiftUsers と同じ「始まり以後」)。
        //   読めた一番古い番組より前・時刻の読めないギフトはどの番組にも入れない。lv… はキーのギフトを全部
        giftFromMs: isCh ? first.capturedAt : -Infinity,
        giftUntilMs: isCh && index + 1 < sessions.length ? sessions[index + 1][0].capturedAt : Infinity
      });
    });
  }
  return out;
}

/**
 * @param {MediaKitSummaryRow[]} summaryRows
 * @param {MediaKitProfileSnapshot[]} profileSnapshots
 */
function resolveBroadcaster(summaryRows, profileSnapshots) {
  const sources = [
    ...(Array.isArray(summaryRows) ? summaryRows : []).map((row) => ({
      capturedAt: positiveTimestamp(row?.capturedAt) || 0,
      priority: 0,
      name: cleanText(row?.broadcasterName),
      userId: cleanText(row?.broadcasterUserId),
      iconUrl: cleanText(row?.broadcasterIconUrl)
    })),
    ...(Array.isArray(profileSnapshots) ? profileSnapshots : []).map((row) => ({
      capturedAt: positiveTimestamp(row?.capturedAt) || 0,
      priority: 1,
      name: cleanText(row?.nickname ?? row?.name),
      userId: cleanText(row?.userId),
      iconUrl: cleanText(row?.avatarUrl ?? row?.iconUrl)
    }))
  ].sort((a, b) => b.capturedAt - a.capturedAt || b.priority - a.priority);

  /** @param {'name'|'userId'|'iconUrl'} key */
  const pick = (key) => sources.find((source) => source[key])?.[key] || '';
  return {
    name: pick('name'),
    userId: pick('userId'),
    iconUrl: pick('iconUrl')
  };
}

/**
 * @param {Record<string, unknown[]>|Map<string, unknown[]>} giftEventsByLive
 * @param {string} liveId
 * @returns {{ present: boolean, events: unknown[] }}
 */
function giftEventsForLive(giftEventsByLive, liveId) {
  if (giftEventsByLive instanceof Map) {
    return giftEventsByLive.has(liveId)
      ? {
          present: true,
          events: Array.isArray(giftEventsByLive.get(liveId))
            ? giftEventsByLive.get(liveId)
            : []
        }
      : { present: false, events: [] };
  }
  if (!giftEventsByLive || typeof giftEventsByLive !== 'object') {
    return { present: false, events: [] };
  }
  if (!Object.prototype.hasOwnProperty.call(giftEventsByLive, liveId)) {
    return { present: false, events: [] };
  }
  const value = giftEventsByLive[liveId];
  return { present: true, events: Array.isArray(value) ? value : [] };
}

/**
 * @param {{
 *   summaryRows?: MediaKitSummaryRow[],
 *   profileSnapshots?: MediaKitProfileSnapshot[],
 *   giftEventsByLive?: Record<string, unknown[]>|Map<string, unknown[]>,
 *   viewerCommentCountByLive?: Record<string, number>,
 *   commenterCountByLive?: Record<string, number>,
 *   nowMs?: number,
 *   windowsDays?: number[],
 *   followerSamples?: unknown[],
 *   followerEndedAtMs?: number | null,
 *   platformId?: string,
 *   rowCapPerLive?: number
 * }} input
 *   rowCapPerLive: 1 キーで読んだ記録の行の上限(BROADCAST_SUMMARY_MAX_PER_LIVE)。届いた ch… はいちばん古い番組を数えない
 * @returns {{
 *   windows: Array<{
 *     days: number,
 *     followers: number|null,
 *     followersGained: number|null,
 *     followersText?: string,
 *     followersGainedText?: string,
 *     avgConcurrent: number|null,
 *     maxConcurrent: number|null,
 *     visitors: { total: number, average: number }|null,
 *     comments: number|null,
 *     chatRatePerMin: number|null,
 *     uniqueSupporters: number|null,
 *     giftPoints: number|null,
 *     giftCount: number|null,
 *     broadcastsPerWeek: number|null,
 *     liveCount: number
 *   }>,
 *   broadcaster: { name: string, userId: string, iconUrl: string },
 *   followerLabels: { countLabel: string, gainLabel: string } | null
 * }}
 */
export function buildMediaKitStats(input = {}) {
  const summaryRows = Array.isArray(input.summaryRows) ? input.summaryRows : [];
  const profileSnapshots = Array.isArray(input.profileSnapshots)
    ? input.profileSnapshots
    : [];
  const giftEventsByLive = input.giftEventsByLive || {};
  const nowCandidate = Number(input.nowMs);
  const nowMs = Number.isFinite(nowCandidate) && nowCandidate > 0 ? nowCandidate : Date.now();
  const requestedWindows = Array.isArray(input.windowsDays)
    ? input.windowsDays
    : [30, 60, 90];
  const windowsDays = requestedWindows
    .map((value) => Math.floor(Number(value)))
    .filter((value, index, all) => value > 0 && all.indexOf(value) === index);
  const grouped = groupSummaryRows(summaryRows, input.rowCapPerLive);
  // 配信が終わった時刻が分かれば、終わって10分を過ぎてから読んだ人数(#1406 より前に保存した分)は使わない
  const liveSeries = followerSeriesForPlatform(String(input.platformId || 'niconico'), input.followerSamples, { endedAtMs: input.followerEndedAtMs });
  const liveTexts = liveSeries ? followerKpiTexts(liveSeries) : null;

  const windows = windowsDays.map((days) => {
    const fromMs = nowMs - days * DAY_MS;
    const lives = [...grouped.values()].filter(
      (live) => live.finalAt >= fromMs && live.finalAt <= nowMs
    );

    const profiles = profileSnapshots
      .map((profile) => ({
        profile,
        capturedAt: positiveTimestamp(profile?.capturedAt),
        followerCount: finiteNonNegative(profile?.followerCount)
      }))
      .filter(
        (item) =>
          item.capturedAt != null &&
          item.capturedAt >= fromMs &&
          item.capturedAt <= nowMs &&
          item.followerCount != null
      )
      .sort((a, b) => /** @type {number} */ (a.capturedAt) - /** @type {number} */ (b.capturedAt));

    const profileSeries = getFollowerSeries(
      profiles.map((item) => ({ at: item.capturedAt, count: item.followerCount, rounded: false })),
      { notation: 'exact' }
    );
    const latestFollowers = profileSeries ? profileSeries.end.count : null;
    const followersGained = profileSeries ? profileSeries.delta : null;

    /** @type {number[]} */
    const liveConcurrentAverages = [];
    /** @type {number[]} */
    const concurrentSamples = [];
    /** @type {number[]} */
    const visitorValues = [];
    /** @type {number[]} */
    const commentValues = [];
    /** @type {number[]} */
    const supporterValues = [];
    // チャット率は「長さの分かる配信」だけで割る。記録が1行だけの配信(長さ0分)のコメントを分子に入れると、
    //   分母は増えないので件/分が何倍にもなる。コメント数(累計)にはその配信も入れる
    let rateComments = 0;
    let rateMinutes = 0;

    for (const live of lives) {
      // 同接は1行ごとに「公式の同接 → 無ければ推定」。マーケ分析の「最大同接」・同接推移カーブと同じ決まり(concurrentTimelineSeries.js)
      //   録画は人数を読めず、推定が全部 0 で並ぶ。見ていた人の数ではないので入れない(公式の 0 は残す)
      const { points, maxValue, source } = buildConcurrentTimelineSeries(/** @type {import('./concurrentTimelineSeries.js').ConcurrentTimelineRow[]} */ (live.rows));
      const samples = points.map((point) => point.value);
      if (samples.length && (maxValue > 0 || source !== 'estimated')) {
        concurrentSamples.push(.../** @type {number[]} */ (samples));
        liveConcurrentAverages.push(
          /** @type {number} */ (averagePerMinute(points))
        );
      }

      // 来場は累計来場者数(viewerCountFromDom)。officialViewerCount は同接なので来場に入れない。
      //   累計は減らないので、その配信で見えた一番大きい値(最後の行に値が無くても隠さない。HTML レポート・マーケと同じ resolveBroadcastVisitorCount)
      const visitors = resolveBroadcastVisitorCount({ recordedCounts: live.rows.map((r) => r.viewerCountFromDom) });
      if (visitors != null) visitorValues.push(visitors);

      // コメント数は公式コメント数(見えた一番大きい値)と手元の記録件数の大きい方。最後の行に公式の値が無くても隠さない
      //   (HTML レポート・マーケと同じ resolveOfficialCommentCount.js の決まり)
      const comments = resolveBroadcastCommentCount({
        officialCount: resolveBroadcastOfficialCommentCount({ recordedCounts: live.rows.map((r) => r.officialCommentCount) }),
        recordedCount: recordedViewerComments(live, input.viewerCommentCountByLive)
      });
      if (comments != null) commentValues.push(comments);

      // YouTube が裏で控えた行は人数が 0 のまま。数え直した人数があれば多い方を使い、コメントがあるのに 0 人とは出さない
      const supporters = Math.max(finiteNonNegative(live.finalRow.uniqueKnownCommenters) ?? -1, input.commenterCountByLive?.[live.liveId] ?? -1);
      if (supporters > 0 || (supporters === 0 && !comments)) supporterValues.push(supporters);

      if (comments != null && live.finalAt > live.firstAt) {
        rateComments += comments;
        rateMinutes += (live.finalAt - live.firstAt) / 60_000;
      }
    }

    let hasGiftData = false;
    let giftPoints = 0;
    let giftCount = 0;
    // ギフトは番組ごと(ch… は何週分もが同じキーに積まれる。期間に入った番組で投げられた分だけ数える)
    for (const live of lives) {
      const giftData = giftEventsForLive(giftEventsByLive, live.liveId);
      if (!giftData.present) continue;
      hasGiftData = true;
      for (const event of giftData.events) {
        if (!event || typeof event !== 'object') continue;
        const record = /** @type {{ point?: unknown, capturedAt?: unknown }} */ (event);
        if (Number.isFinite(live.giftFromMs)) {
          const at = toEpochMs(record.capturedAt);
          if (at < live.giftFromMs || at >= live.giftUntilMs) continue;
        }
        giftCount += 1;
        giftPoints += finiteNonNegative(record.point) || 0;
      }
    }

    const commentsTotal = commentValues.length
      ? commentValues.reduce((sum, value) => sum + value, 0)
      : null;
    const visitorsTotal = visitorValues.length
      ? visitorValues.reduce((sum, value) => sum + value, 0)
      : null;

    return {
      days,
      followers: latestFollowers,
      followersGained,
      ...(liveTexts
        ? { followersText: liveTexts.countText, followersGainedText: liveTexts.gainedText }
        : {}),
      avgConcurrent: average(liveConcurrentAverages),
      maxConcurrent: concurrentSamples.length ? Math.max(...concurrentSamples) : null,
      visitors:
        visitorsTotal == null
          ? null
          : {
              total: visitorsTotal,
              average: visitorsTotal / visitorValues.length
            },
      comments: commentsTotal,
      chatRatePerMin: rateMinutes > 0 ? rateComments / rateMinutes : null,
      uniqueSupporters: supporterValues.length ? Math.max(...supporterValues) : null,
      giftPoints: hasGiftData ? giftPoints : null,
      giftCount: hasGiftData ? giftCount : null,
      broadcastsPerWeek: lives.length ? lives.length / (days / 7) : null,
      liveCount: lives.length
    };
  });

  return {
    windows,
    broadcaster: resolveBroadcaster(summaryRows, profileSnapshots),
    followerLabels: liveSeries ? followerKpiLabels(liveSeries.noun) : null
  };
}

/**
 * PR4「応援者が主役」: 期間内の応援者(ギフト/コメント)を表彰用に集計する純関数。
 * ニコ生上で公開されている応援情報(OSINT)の集計であり、隠さず主役として載せる方針
 * (memory/reference_media_kit_design_v0678.md・ユーザー指示 2026-06-10)。
 *
 * @param {{
 *   liveIds?: string[],
 *   giftEventsByLive?: Record<string, unknown[]>|Map<string, unknown[]>,
 *   commentRowsByLive?: Record<string, unknown[]>,
 *   broadcasterUserIdByLive?: Record<string, string>,
 *   giftUsersByLive?: Record<string, unknown[]>,
 *   profileMap?: Record<string, { nickname?: unknown }>,
 *   topN?: number
 * }} input
 *   broadcasterUserIdByLive: 配信ごとの配信者本人の userId。その人のコメントはコメント応援・常連に数えない
 *     (配信者は応援される側。HTML レポート・マーケ分析と同じ決まり)。無い配信は誰も除かない。
 *   giftUsersByLive: 配信ごとのギフトの送り主(顔の画像を持つ)。ギフトの1件ずつの記録には顔が無い。
 * @returns {{
 *   giftTop: Array<{ userId: string, name: string, points: number, count: number, avatarUrl?: string }>,
 *   commentTop: Array<{ userId: string, name: string, count: number, liveCount: number, avatarUrl?: string }>,
 *   regulars: { sampledLives: number, supporters: number, regulars: number, ratio: number|null }
 * }}
 */
export function buildMediaKitSupporters(input = {}) {
  const giftEventsByLive = input.giftEventsByLive || {};
  const commentRowsByLive =
    input.commentRowsByLive && typeof input.commentRowsByLive === 'object'
      ? input.commentRowsByLive
      : {};
  const profileMap =
    input.profileMap && typeof input.profileMap === 'object' ? input.profileMap : {};
  const topNRaw = Math.floor(Number(input.topN));
  const topN = Number.isFinite(topNRaw) && topNRaw > 0 ? topNRaw : 10;

  /**
   * 「匿名」等の汎用名は個人名扱いしない(匿名NNN表示はHTML側が uid から導く)。
   * @param {string} uid
   * @param {unknown} rawName
   */
  const resolveName = (uid, rawName) => {
    const name = cleanText(rawName);
    if (name && !isGenericComeviewName(name)) return name;
    const nick = cleanText(/** @type {any} */ (profileMap[uid])?.nickname);
    if (nick && !isGenericComeviewName(nick)) return nick;
    return '';
  };

  // 人ごとの一番新しい顔。コメントの行とギフトの送り主のどちらに載っていても、両方の並びで使う
  /** @type {Map<string, { url: string, at: number }>} */
  const faces = new Map();
  for (const rows of [...Object.values(commentRowsByLive), ...Object.values(input.giftUsersByLive || {})]) {
    for (const row of Array.isArray(rows) ? rows : []) {
      const { userId, avatarUrl, capturedAt } = /** @type {{ userId?: unknown, avatarUrl?: unknown, capturedAt?: unknown }} */ (row || {});
      const url = cleanText(avatarUrl);
      if (!url) continue;
      const uid = cleanText(userId);
      const at = toEpochMs(capturedAt);
      const known = faces.get(uid);
      if ((!known || at >= known.at) && isAvatarUrlForUserId(url, uid)) faces.set(uid, { url, at });
    }
  }
  /** @template {{ userId: string }} T @param {T} entry @returns {T & { avatarUrl?: string }} */
  const withFace = (entry) => {
    const face = faces.get(entry.userId);
    return face ? { ...entry, avatarUrl: face.url } : entry;
  };

  // ── ギフト応援(期間内の全配信ぶん・安価) ──
  const giftLiveIds = Array.isArray(input.liveIds)
    ? input.liveIds.map((id) => cleanText(id).toLowerCase()).filter(Boolean)
    : giftEventsByLive instanceof Map
      ? [...giftEventsByLive.keys()]
      : Object.keys(giftEventsByLive);
  /** @type {Map<string, { userId: string, name: string, points: number, count: number }>} */
  const giftByUid = new Map();
  for (const liveId of giftLiveIds) {
    const { events } = giftEventsForLive(giftEventsByLive, liveId);
    for (const event of events) {
      if (!event || typeof event !== 'object') continue;
      const record = /** @type {{ userId?: unknown, nickname?: unknown, point?: unknown }} */ (event);
      const uid = cleanText(record.userId);
      if (!uid || isTcBroadcastScopedAnonComment(record)) continue;
      const entry =
        giftByUid.get(uid) || { userId: uid, name: '', points: 0, count: 0 };
      entry.points += finiteNonNegative(record.point) || 0;
      entry.count += 1;
      const name = resolveName(uid, record.nickname);
      if (name) entry.name = name;
      giftByUid.set(uid, entry);
    }
  }
  const giftTop = [...giftByUid.values()]
    .sort((a, b) => b.points - a.points || b.count - a.count)
    .slice(0, topN)
    .map(withFace);

  // ── コメント応援(直近最大12配信のサンプル・cap は呼び出し側が適用) ──
  /** @type {Map<string, { userId: string, name: string, count: number, lives: Set<string>, scoped: boolean }>} */
  const commentByUid = new Map();
  let sampledLives = 0;
  const broadcasterByLive =
    input.broadcasterUserIdByLive && typeof input.broadcasterUserIdByLive === 'object'
      ? input.broadcasterUserIdByLive
      : {};
  for (const [liveId, rows] of Object.entries(commentRowsByLive)) {
    if (!Array.isArray(rows)) continue;
    sampledLives += 1;
    for (const row of excludeBroadcasterFromCommentEntries(/** @type {any[]} */ (rows), broadcasterByLive[liveId] || '')) {
      if (!row || typeof row !== 'object') continue;
      // ギフト・サブスク・レイド・フォロー・来場のお知らせの行はコメントに数えない(「コメント数（累計）」の isViewerCommentRow と同じ決まり)。
      //   数えると、7件書いて1回ギフトを贈った人が「8件」になり、ギフトの多い人がコメントの多い人より上に並んでいた
      if (isMarketingSupportRow(row) || niconicoArrivalSentence(row)) continue;
      const record = /** @type {{ userId?: unknown, nickname?: unknown, name?: unknown }} */ (row);
      const uid = cleanText(record.userId);
      if (!uid || isTcBroadcastScopedAnonComment(record)) continue;
      // 184 の ID は番組ごとに変わる: 配信の中では ID で1人、配信をまたいでは突き合わせない(常連・割合に入れない)。
      const scoped = isBroadcastScopedPersonRow(record);
      const key = scoped ? `${liveId}\u0000${uid}` : uid;
      const entry =
        commentByUid.get(key) ||
        { userId: uid, name: '', count: 0, lives: new Set(), scoped };
      entry.count += 1;
      entry.lives.add(liveId);
      const name = resolveName(uid, record.nickname ?? record.name);
      if (name) entry.name = name;
      commentByUid.set(key, entry);
    }
  }
  const commentTop = [...commentByUid.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, topN)
    .map(({ lives, scoped: _scoped, ...rest }) => withFace({ ...rest, liveCount: lives.size }));
  const crossable = [...commentByUid.values()].filter((entry) => !entry.scoped);
  const supporters = crossable.length;
  const regulars = crossable.filter((entry) => entry.lives.size >= 2).length;

  return {
    giftTop,
    commentTop,
    regulars: {
      sampledLives,
      supporters,
      regulars,
      ratio: supporters > 0 ? regulars / supporters : null
    }
  };
}
