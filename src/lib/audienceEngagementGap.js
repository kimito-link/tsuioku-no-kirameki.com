/**
 * 来場者数は多いがコメントが少ない状態を検出するローカル分析コア。
 *
 * HTML / マーケ分析向けの純関数。DOM / storage / network には触れない。
 */

import { commentPersonId, isBroadcasterRow } from './commentPerson.js';
import { isViewerCommentRow } from './viewerCommentPace.js';
import { recordedVisitorCountOf, resolveBroadcastVisitorCount } from './resolveVisitorCount.js';
import { recordedOfficialCommentCountOf, resolveBroadcastCommentCount, resolveBroadcastOfficialCommentCount } from './resolveOfficialCommentCount.js';

/**
 * @typedef {{
 *   liveId?: string,
 *   comments?: readonly unknown[],
 *   snapshot?: Record<string, unknown>|null,
 *   samples?: readonly unknown[],
 *   visitorCount?: number|null,
 *   watchPageVisitorCount?: number|null,
 *   officialCommentCount?: number|null,
 *   watchPageCommentCount?: number|null
 * }} AudienceEngagementInput
 *   visitorCount: 記録した来場(視聴スナップショットの viewerCountFromDom。0 も 0 人)。
 *   watchPageVisitorCount: watch ページの番組統計メニューの来場(programStats.watchCount。0 は「まだ入っていない」)。
 *   officialCommentCount: 記録した公式コメント数(0 も 0 件)。watchPageCommentCount: 番組統計メニューのコメント数(0 は「まだ入っていない」)。
 *
 * @typedef {{
 *   liveId?: string,
 *   broadcasterUserId?: string,
 *   minHighVisitorCount?: number,
 *   quietCommentsPer100Visitors?: number,
 *   silentCommentsPer100Visitors?: number,
 *   quietUniqueCommentersPer100Visitors?: number
 * }} AudienceEngagementOptions
 *
 * @typedef {{
 *   startAt: number,
 *   endAt: number,
 *   visitorDelta: number,
 *   commentDelta: number,
 *   commentsPer100NewVisitors: number
 * }} QuietAudienceWindow
 *
 * @typedef {{
 *   level: 'unknown' | 'healthy' | 'quiet' | 'silent-crowd',
 *   totalVisitors: number,
 *   visitorCountKnown: boolean,
 *   officialCommentCount: number,
 *   officialCommentCountKnown: boolean,
 *   recordedCommentCount: number,
 *   effectiveCommentCount: number,
 *   uniqueCommenters: number,
 *   commentsPer100Visitors: number,
 *   recordedCommentsPer100Visitors: number,
 *   uniqueCommentersPer100Visitors: number,
 *   commentParticipationPct: number,
 *   silentVisitorEstimate: number,
 *   quietAudienceWindows: QuietAudienceWindow[],
 *   insightLines: string[]
 * }} AudienceEngagementGap
 */

const DEFAULT_HIGH_VISITOR_COUNT = 300;
const DEFAULT_QUIET_COMMENTS_PER_100 = 20;
const DEFAULT_SILENT_COMMENTS_PER_100 = 8;
const DEFAULT_QUIET_UNIQUE_PER_100 = 4;

/**
 * @param {unknown} value
 * @returns {number}
 */
function nonNegativeNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * @param {unknown} value
 * @returns {number}
 */
function positiveTimestamp(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function cleanString(value) {
  return String(value == null ? '' : value).trim();
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function normalizeLiveId(value) {
  const s = cleanString(value).toLowerCase();
  if (!s) return '';
  const m = s.match(/lv\d{1,15}/);
  return m ? m[0] : s;
}

/**
 * @param {unknown} row
 * @returns {string}
 */
function rowLiveId(row) {
  const o = /** @type {{ liveId?: unknown, lvId?: unknown }} */ (row || {});
  return normalizeLiveId(o.liveId) || normalizeLiveId(o.lvId);
}

/**
 * @param {unknown} row
 * @param {string} targetLiveId
 * @returns {boolean}
 */
function rowMatchesLive(row, targetLiveId) {
  if (!targetLiveId) return true;
  const own = rowLiveId(row);
  return !own || own === targetLiveId;
}

/**
 * @param {number} numerator
 * @param {number} denominator
 * @returns {number}
 */
function ratioPer100(numerator, denominator) {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) {
    return 0;
  }
  const ratio = numerator / denominator;
  const scaled = ratio * 10000;
  // 割合そのものが有限なら、丸め用の中間乗算だけのオーバーフローを避ける。
  return Number.isFinite(scaled) ? Math.round(scaled) / 100 : ratio * 100;
}

/**
 * 来場者数に対するコメント参加率（0〜100、小数1桁）。
 * @param {number} uniqueCommenters
 * @param {number} totalVisitors
 * @returns {number}
 */
export function computeCommentParticipationPct(uniqueCommenters, totalVisitors) {
  return ratioPer100(uniqueCommenters, totalVisitors);
}

/**
 * 分母が不明・0・非数のときは「—」。0%（本当に0人）と未計測を混ぜない。
 * @param {unknown} numerator
 * @param {unknown} denominator
 * @returns {string}
 */
export function formatParticipationPct(numerator, denominator) {
  const n = participationCount(numerator);
  const d = participationCount(denominator);
  if (!Number.isFinite(n) || n < 0 || !Number.isFinite(d) || d <= 0) return '—';
  const pct = computeCommentParticipationPct(n, d);
  if (!Number.isFinite(pct)) return '—';
  return `${pct}%`;
}

/** 空・非数値を「既知の0件」に変換しない。 @param {unknown} value */
function participationCount(value) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return NaN;
  return Number(value);
}

/**
 * @param {unknown} value
 * @returns {number|null}
 */
function positiveWholeCount(value) {
  const n = participationCount(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * サマリーの「全体」の人数。コメント参加率の分母として、サマリーと視聴維持率の章で同じ定義を使う。
 * 来場が取れていれば来場（旧「来場 X人のうち Y%」）。無ければ再生数などのページの数、それも無ければ視聴者数の山。
 *
 * @param {{
 *   visitorCount?: unknown,
 *   pageViews?: unknown,
 *   viewsLabel?: unknown,
 *   concurrentPeak?: unknown,
 *   concurrentLabel?: unknown,
 * }} [input]
 * @returns {{ count: number, key: string, label: string, unit: string }}
 */
export function resolveAudienceWholeSize(input = {}) {
  const visitors = positiveWholeCount(input?.visitorCount);
  if (visitors != null) {
    return { count: visitors, key: 'visitors', label: '来場', unit: '人' };
  }
  const viewsLabel = String(input?.viewsLabel || '').trim();
  const views = positiveWholeCount(input?.pageViews);
  if (views != null && viewsLabel) {
    return { count: views, key: 'views', label: viewsLabel, unit: '' };
  }
  const peak = positiveWholeCount(input?.concurrentPeak);
  if (peak != null) {
    const base = String(input?.concurrentLabel || '視聴者数').trim() || '視聴者数';
    const label = /の山$/.test(base) ? base : `${base}の山`;
    return { count: peak, key: 'concurrent', label, unit: '人' };
  }
  return { count: 0, key: '', label: '', unit: '' };
}

/**
 * 例: 「来場 6,052人のうち 2.97%」「視聴者数の山 67,112人のうち 0.85%」。分母が無ければ「—」。
 * @param {unknown} numerator
 * @param {{ count?: number, label?: string, unit?: string }|null|undefined} whole
 * @returns {string}
 */
export function formatAudienceShareSubtext(numerator, whole) {
  const count = positiveWholeCount(whole?.count);
  if (!whole || count == null || !String(whole.label || '').trim()) return '—';
  const pct = formatParticipationPct(numerator, count);
  if (pct === '—') return '—';
  const unit = whole.unit == null ? '人' : String(whole.unit);
  return `${whole.label} ${count.toLocaleString('ja-JP')}${unit}のうち ${pct}`;
}

/**
 * @param {unknown} sample
 * @returns {{ at: number, visitors: number, comments: number }|null}
 */
function normalizeSample(sample) {
  const row = /** @type {Record<string, unknown>} */ (sample || {});
  const at =
    positiveTimestamp(row.capturedAt) ||
    positiveTimestamp(row.updatedAt) ||
    positiveTimestamp(row.timestamp);
  const visitors =
    nonNegativeNumber(row.viewerCountFromDom) ||
    nonNegativeNumber(row.totalVisitors) ||
    nonNegativeNumber(row.visitorCount);
  const comments =
    nonNegativeNumber(row.officialCommentCount) ||
    nonNegativeNumber(row.commentStorageCount) ||
    nonNegativeNumber(row.commentCount);
  if (!at || (!visitors && !comments)) return null;
  return { at, visitors, comments };
}

/**
 * @param {readonly unknown[]|null|undefined} samples
 * @param {string} liveId
 * @param {number} quietCommentsPer100Visitors
 * @returns {QuietAudienceWindow[]}
 */
function findQuietAudienceWindows(samples, liveId, quietCommentsPer100Visitors) {
  const normalized = [];
  for (const raw of Array.isArray(samples) ? samples : []) {
    if (!rowMatchesLive(raw, liveId)) continue;
    const sample = normalizeSample(raw);
    if (sample) normalized.push(sample);
  }
  normalized.sort((a, b) => a.at - b.at);
  /** @type {QuietAudienceWindow[]} */
  const windows = [];
  for (let i = 1; i < normalized.length; i++) {
    const prev = normalized[i - 1];
    const cur = normalized[i];
    const visitorDelta = Math.max(0, cur.visitors - prev.visitors);
    const commentDelta = Math.max(0, cur.comments - prev.comments);
    if (visitorDelta < 50) continue;
    const commentsPer100NewVisitors = ratioPer100(commentDelta, visitorDelta);
    if (commentsPer100NewVisitors >= quietCommentsPer100Visitors) continue;
    windows.push({
      startAt: prev.at,
      endAt: cur.at,
      visitorDelta,
      commentDelta,
      commentsPer100NewVisitors
    });
  }
  return windows.slice(0, 8);
}

/**
 * @param {number} visitors
 * @param {number} commentsPer100Visitors
 * @param {number} uniquePer100Visitors
 * @param {{
 *   minHighVisitorCount: number,
 *   quietCommentsPer100Visitors: number,
 *   silentCommentsPer100Visitors: number,
 *   quietUniqueCommentersPer100Visitors: number
 * }} thresholds
 * @returns {'unknown' | 'healthy' | 'quiet' | 'silent-crowd'}
 */
function classifyEngagementLevel(
  visitors,
  commentsPer100Visitors,
  uniquePer100Visitors,
  thresholds
) {
  if (visitors <= 0) return 'unknown';
  const highVisitors = visitors >= thresholds.minHighVisitorCount;
  const veryLowComments = commentsPer100Visitors < thresholds.silentCommentsPer100Visitors;
  const lowComments = commentsPer100Visitors < thresholds.quietCommentsPer100Visitors;
  const lowUnique = uniquePer100Visitors < thresholds.quietUniqueCommentersPer100Visitors;
  if (highVisitors && veryLowComments) return 'silent-crowd';
  if (highVisitors && lowComments && lowUnique) return 'silent-crowd';
  if (lowComments || lowUnique) return 'quiet';
  return 'healthy';
}

/**
 * @param {AudienceEngagementGap} result
 * @returns {string[]}
 */
function buildInsightLines(result) {
  if (result.level === 'unknown') {
    return [`来場者数が${result.visitorCountKnown ? '0人' : '未取得'}のため、来場とコメントの変換率は判定できません。`];
  }
  const lines = [];
  if (result.totalVisitors > 0 && result.uniqueCommenters > 0) {
    lines.push(
      `来場${result.totalVisitors}人中${result.uniqueCommenters}人がコメント（${result.commentParticipationPct}%）。`
    );
  }
  lines.push(
    `来場100人あたりコメントは${result.commentsPer100Visitors}件、発言者は${result.uniqueCommentersPer100Visitors}人です。`
  );
  if (result.level === 'silent-crowd') {
    lines.push('来場は多い一方で、発言に変わった割合が低い「静かな観客」状態です。');
  } else if (result.level === 'quiet') {
    lines.push('コメントへの変換はやや控えめです。問いかけや参加型の導線を増やす余地があります。');
  } else {
    lines.push('来場に対するコメント反応は十分に出ています。');
  }
  if (result.quietAudienceWindows.length > 0) {
    lines.push('来場が増えたのにコメントが伸びにくい時間帯があります。');
  }
  return lines;
}

/**
 * 「来場者数は多いけどコメントが少ない」状態を数値化する。
 *
 * @param {AudienceEngagementInput} input
 * @param {AudienceEngagementOptions} [options]
 * @returns {AudienceEngagementGap}
 */
export function analyzeAudienceEngagementGap(input, options = {}) {
  const liveId = normalizeLiveId(options.liveId) || normalizeLiveId(input?.liveId);
  const broadcasterUserId = cleanString(options.broadcasterUserId);
  const comments = [];
  const unique = new Set();
  for (const raw of Array.isArray(input?.comments) ? input.comments : []) {
    if (!rowMatchesLive(raw, liveId)) continue;
    const row = /** @type {Record<string, unknown>} */ (raw || {});
    // 視聴者のコメントだけ（マーケ分析の「総コメント数」と同じ決まり）。来場のお知らせ・本文が空の行は「手元記録」にも人にも数えない。
    if (!isViewerCommentRow(row)) continue;
    const uid = commentPersonId(row);
    if (isBroadcasterRow(row, broadcasterUserId)) continue;
    comments.push(row);
    // コメントした「人数」のユニーク判定。匿名(a:hash)も含める:
    //   ニコ生は匿名コメントが大多数で、a:hash は同一人物なら同一 ID(anonymousIdenticon が
    //   同じ hash から決定的にアイコンを作るのと同じ性質)。除外すると「コメントした人」が
    //   実態(数十人)より桁違いに少なく(数人)出て、Math.max(gap, r.uniqueUsers) 経由の
    //   サマリ値と矛盾していた。a: も1人として数えることで実数に揃える。
    if (uid) unique.add(uid);
  }

  const samples = Array.isArray(input?.samples) ? input.samples : [];
  /** @type {unknown[]} */
  const recordedVisitorCounts = [input?.visitorCount, recordedVisitorCountOf(input?.snapshot)];
  /** @type {unknown[]} */
  const recordedOfficialComments = [input?.officialCommentCount, recordedOfficialCommentCountOf(input?.snapshot)];
  for (const raw of samples) {
    if (!rowMatchesLive(raw, liveId)) continue;
    recordedVisitorCounts.push(recordedVisitorCountOf(raw));
    recordedOfficialComments.push(recordedOfficialCommentCountOf(raw));
  }

  // 来場は累計=見えた一番大きい値。watch ページの 0 は「まだ入っていない」、記録した公式の 0 は 0 人(resolveVisitorCount.js・メディアキットと同じ決まり)
  const resolvedVisitors = resolveBroadcastVisitorCount({
    watchPageCounts: [input?.watchPageVisitorCount],
    recordedCounts: recordedVisitorCounts
  });
  const totalVisitors = resolvedVisitors ?? 0;
  // 公式コメント数も累計=見えた一番大きい値、コメント数は公式と手元の記録件数の大きい方(resolveOfficialCommentCount.js・メディアキットと同じ決まり)
  const resolvedOfficialComments = resolveBroadcastOfficialCommentCount({
    watchPageCounts: [input?.watchPageCommentCount],
    recordedCounts: recordedOfficialComments
  });
  const officialCommentCount = resolvedOfficialComments ?? 0;
  const recordedCommentCount = comments.length;
  const effectiveCommentCount =
    resolveBroadcastCommentCount({ officialCount: resolvedOfficialComments, recordedCount: recordedCommentCount }) ?? 0;
  const uniqueCommenters = unique.size;

  const commentsPer100Visitors = ratioPer100(effectiveCommentCount, totalVisitors);
  const recordedCommentsPer100Visitors = ratioPer100(recordedCommentCount, totalVisitors);
  const uniqueCommentersPer100Visitors = ratioPer100(uniqueCommenters, totalVisitors);
  const commentParticipationPct = computeCommentParticipationPct(uniqueCommenters, totalVisitors);
  const thresholds = {
    minHighVisitorCount:
      Math.max(1, Math.trunc(Number(options.minHighVisitorCount) || DEFAULT_HIGH_VISITOR_COUNT)),
    quietCommentsPer100Visitors:
      nonNegativeNumber(options.quietCommentsPer100Visitors) || DEFAULT_QUIET_COMMENTS_PER_100,
    silentCommentsPer100Visitors:
      nonNegativeNumber(options.silentCommentsPer100Visitors) || DEFAULT_SILENT_COMMENTS_PER_100,
    quietUniqueCommentersPer100Visitors:
      nonNegativeNumber(options.quietUniqueCommentersPer100Visitors) || DEFAULT_QUIET_UNIQUE_PER_100
  };

  const level = classifyEngagementLevel(
    totalVisitors,
    commentsPer100Visitors,
    uniqueCommentersPer100Visitors,
    thresholds
  );

  /** @type {AudienceEngagementGap} */
  const result = {
    level,
    totalVisitors: Math.round(totalVisitors),
    visitorCountKnown: resolvedVisitors != null,
    officialCommentCount: Math.round(officialCommentCount),
    officialCommentCountKnown: resolvedOfficialComments != null,
    recordedCommentCount,
    effectiveCommentCount: Math.round(effectiveCommentCount),
    uniqueCommenters,
    commentsPer100Visitors,
    recordedCommentsPer100Visitors,
    uniqueCommentersPer100Visitors,
    commentParticipationPct,
    silentVisitorEstimate: Math.max(0, Math.round(totalVisitors - uniqueCommenters)),
    quietAudienceWindows: findQuietAudienceWindows(
      samples,
      liveId,
      thresholds.quietCommentsPer100Visitors
    ),
    insightLines: []
  };
  result.insightLines = buildInsightLines(result);
  return result;
}
