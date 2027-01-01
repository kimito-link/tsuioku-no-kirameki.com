// marketingChartsHtml.js — マーケ集計(MarketingReport)から HTMLレポート用のグラフ/チャート HTML を組み立てる。
/**
 * @typedef {import('./marketingAggregate.js').MarketingReport} MarketingReport
 * @typedef {import('./marketingAggregate.js').UserCommentProfile} UserCommentProfile
 * @typedef {import('./eventRankingReportModel.js').EventRankingReportModel} EventRankingReportModel
 */

import {
  boundCommentsToTimeWindow,
  capSeriesPoints,
  formatBucketMsJa,
  formatLongGapJa,
  formatBeyondWeekJa,
  formatSeriesOffsetJa,
  marketingSpanDisplay,
  maxOfList
} from './marketingTimeSpan.js';
import { emotionColorOf, SENTIMENT_EMOTION_KIND, compareEmotionWarmFirst, openReportEmotionMemo } from './commentEmotionHeatmap.js';
import { escapeAttr, escapeHtml } from './htmlEscape.js';
import { safeSlice } from './htmlText.js';
import { jstParts } from './kouhaku/time.js';
import { resolveSnapshotOfficialPoints } from './resolveOfficialPoints.js';
import { compactBroadcastLabel } from './broadcastSessionRows.js';
import { maskLabelForShare } from './privacyDisplay.js';
import { yukkuriBroadcastSummaryEmbeddedCss } from './yukkuriBroadcastSummary.js';
import { mangaBroadcastSummaryEmbeddedCss } from './mangaBroadcastSummary.js';
import { buildMarketingEmbedScriptInnerText } from './marketingReportEmbed.js';
import { speechCommentsForMarketing, isMarketingSupportRow } from './marketingAggregate.js';
import { creatorNounFor, giftAmountCell, giftAmountText, hiddenChaptersFor, marketingViewFor, reportPageKindOf, videoPageWordFor } from './platform/marketingPlatformPlan.js';
import {
  sectionParticipationForPlatform,
  sectionPlatformDedicatedHtml,
  sectionPlatformSummaryHtml,
  sectionStreamerMomentsHtml,
  sectionSupportArrivalHtml,
  sectionSpeechReactionHtml,
  sectionSupportFlowHtml,
} from './platform/marketingPlatformChapters.js';
import { followerKpiTexts } from './platform/followerCountSample.js';
import { splitKpiText, orderKpiCards, kpiCardHtml } from './kpiValueSplit.js';
import { followerSeriesForPlatform } from './platform/followerSampleStore.js';
import { marketingCheersSteps } from './marketingCheers.js';
import { buildOperatorReportModel, resolveOperatorContentKind, operatorServiceLabel, operatorPublicId, operatorDisplayName } from './marketingOperatorReport.js';
import { IG_POST_REPORT_CSS, buildIgPostReport, igPostReportHtml } from './instagram/igPostReport.js';
import { igPostReportInput } from './instagram/igPostReportInput.js';
import { countOwnerReplies } from './platform/postOwnerReplies.js';
import { instagrammerPartsHtml, VIDEO_CHAPTER_ID, sectionVideoPageChapterHtml, videoChapterTocLabel } from './platform/marketingVideoChapter.js';
import { ATMOSPHERE_SECTION_ID, ATMOSPHERE_SECTION_LABEL, ATMOSPHERE_REPORT_CSS, sectionAtmosphereBalanceSteps } from './atmosphereBalanceRender.js';
import { OPERATOR_REPORT_CSS, renderOperatorReportHtml, wrapLegacyAnalysisAppendix } from './marketingOperatorReportHtml.js';
import {
  estimateNiconicoGiftSpendJpy,
  estimateViewerSpendFromComments,
  formatEstimatedViewerSpendDisplays,
  formatEstimatedViewerSpendDisplay,
  estimateStreamerTakeHomeFromComments,
  formatStreamerTakeHomeDisplay
} from './estimatedViewerSpend.js';

/** 振り返りで受取（推定）を出すサービス(応援を記録するサービス。金額は公式の率がある YouTube・Kick・Twitch だけ) */
const MARKETING_TAKE_HOME_PLATFORMS = new Set(['youtube', 'twitch', 'kick', 'twitcasting', 'mixch', 'tiktok', 'showroom', 'whowatch']);
import { buildCommenterFollowAnalytics } from './commenterFollowAnalytics.js';
import { isFollowingListReadable } from './commenterFollowingListCache.js';
import { buildUserProfileLinkedLabelHtml } from './userProfileLinkHtml.js';
import { memberAccountBadgeHtml } from './accountStatusKind.js';
import {
  buildBroadcasterProfileMarketingCardHtml,
  BROADCASTER_PROFILE_MARKETING_CSS
} from './broadcasterProfileCard.js';
import { UNKNOWN_USER_KEY, isNameOnlyPersonKey, visiblePersonId } from './userRooms.js';
import { resolveReportUserThumbSrc as resolveReportUserThumbSrcBase } from './reportUserThumb.js';
import { categorizeUsersForThumbGrid, MARKETING_THUMB_GRID_MAX_PER_KIND } from './userThumbGrid.js';
import { faceForRowKey } from './avatarFallbackFromUrl.js';
import { faceOnErrorAttr, faceOnErrorScriptHtml } from './faceOnError.js';
import { recordedVisitorCountOf, resolveBroadcastVisitorCount } from './resolveVisitorCount.js';
import { recordedOfficialCommentCountOf, resolveBroadcastOfficialCommentCount } from './resolveOfficialCommentCount.js';
import { buildConcurrentTimelineSeries } from './concurrentTimelineSeries.js';
import { sectionViewerSurgeHtml } from './viewerSurgeHtml.js';
import { viewerSurgeReportSummary } from './viewerSurge.js';
import { analyzeConcurrentPeak } from './concurrentPeakAnalysis.js';
import { detectCommentSilenceZones } from './commentSilenceZones.js';
import { computeCommentFatigue } from './commentFatigue.js';
import {
  buildCommentVelocityTimeline,
  buildLaughterDensityTimeline
} from './commentVelocityTimeline.js';
import {
  classifyCommentersAgainstHistory,
  findDepartedHeavyCommenters,
  buildCommenterAttendanceMatrix
} from './commenterHistoricalAnalytics.js';
import { buildCommenterSurvivalCurve } from './commenterSurvivalCurve.js';
import { judgeNewVsRepeatBasis } from './newVsRepeatBasis.js';
import {
  buildSupportersGiftsRows,
  sectionSupportersGiftsHtml,
  SUPPORTERS_GIFTS_CSS
} from './supportersGiftsSection.js';
import { reportMoneyText, withReportMoneyText } from './reportMoneyText.js';
import { giftLedgerItemLabel, giftCountText, giftTimesText, GIFT_COUNT_WORDING_NOTE } from './giftLedgerItemLabel.js';
import { sectionMediaKitHtml } from './mediaKitEmbed.js';
import { estimateViewerRetention } from './viewerRetentionEstimate.js';
import { buildViewerRetentionSectionHtml } from './viewerRetentionSectionHtml.js';
import { sectionHtmlReportChapter } from './htmlReportEmbed.js';
import { buildCrossSupporterRanking } from './crossSupporterRanking.js';
import { diagnoseKeyboardTypes } from './keyboardTypeDiagnostic.js';
import {
  buildRecentBroadcastComparison,
  buildWeekdayHourHeatmap,
  computeBroadcastGrowthScore,
  formatGrowthDeltaPct
} from './broadcastCrossCompare.js';
import { buildBroadcastNarrative } from './broadcastNarrativeBuilder.js';
import { buildOpeningFiveMinutePoints } from './openingFiveMinuteCorrelation.js';
import {
  buildBroadcastWaveformFingerprint,
  findSimilarBroadcasts
} from './broadcastWaveformFingerprint.js';
import {
  collectEchoKeys,
  detectCommentPropagation,
  detectCommentSyncBursts
} from './commentEchoDetector.js';
import {
  buildCommenterFirstSecondLatency,
  detectTalentPeakMoments,
  scoreSentimentTimeline,
  suggestUniqueWords,
  computeReachCoefficient
} from './commenterCulturalAnalytics.js';
import { isBroadcasterRow } from './commentPerson.js';
import { analyzeGiftMomentum } from './giftMomentumAnalytics.js';
import { analyzeGiftMoments, buildGiftMomentNextActions } from './giftMomentAnalytics.js';
import { analyzeInfluenceMoments } from './influenceMomentAnalytics.js';
import { reportInfluenceLabel, withReportFollowCounts, withoutChatBotCounts } from './reportInfluence.js';
import { renderInfluenceMomentSection } from './influenceMomentSection.js';
import { adRowUid } from './adObservationLog.js';
import {
  buildMarketingGiftThrowLedger,
  distinctMarketingGiftHistory,
  MARKETING_GIFT_LEDGER_DISPLAY_RULE_NOTE,
  formatClockJst
} from './marketingGiftThrowLedger.js';
import { formatBroadcastDateYmdJst } from './exportDownloadFilename.js';
import {
  analyzeAudienceEngagementGap,
  computeCommentParticipationPct
} from './audienceEngagementGap.js';
import {
  resolveMarketingSupportParticipationCounts,
  supportParticipationPctAgainstVisitors
} from './marketingSupportParticipationCounts.js';
import { withoutArrivalNotices } from './arrivalNoticeRows.js';
import { buildSupporterChikuranRows } from './supporterChikuranScore.js';

/** マーケ HTML 組み立て中だけ使う（表示ラベル・顔の控え）。popup / 会場モードは触らない。 */
/** @type {{ platformId: string, maskShare: boolean, identiconResolver?: (uid: string, size?: number) => string }} */
/** @type {{ platformId: string, maskShare: boolean, identiconResolver: any, influenceCache?: unknown }} */
const marketingRenderCtx = { platformId: '', maskShare: false, identiconResolver: undefined, influenceCache: undefined };

/**
 * 拡張が控えている人数(フォロワー・登録者)を引いた文字。控えに無い人・共有用の伏せ字では空。
 * @param {unknown} userId
 * @returns {string}
 */
function mktInfluenceLabel(userId) {
  if (marketingRenderCtx.maskShare) return '';
  return reportInfluenceLabel([{ userId }], marketingRenderCtx.influenceCache, marketingRenderCtx.platformId);
}

/** @param {unknown} userId */
function mktInfluenceChipHtml(userId) {
  const label = mktInfluenceLabel(userId);
  return label ? `<span class="mkt-follow-chip">${escapeHtml(label)}</span>` : '';
}

/**
 * 0.1.2286: 顔の画像の呼び方。ニコ生は「サムネ」、ほかのサービスは表（marketingViewFor の faceWord）の「アイコン」。
 * view を渡さない章は、組み立て中のサービス（marketingRenderCtx）で引く。
 * @param {ReturnType<typeof marketingViewFor>} [view]
 * @returns {string}
 */
function mktFaceWord(view = marketingViewFor(marketingRenderCtx.platformId)) {
  return view ? view.faceWord : 'サムネ';
}

/** @param {unknown} userId @param {unknown} [nickname] */
function marketingVisibleName(userId, nickname) {
  if (marketingRenderCtx.maskShare) return '視聴者';
  return operatorDisplayName(
    { name: nickname, nickname, uid: userId, userId, platformId: marketingRenderCtx.platformId },
    { platformId: marketingRenderCtx.platformId, maskShare: marketingRenderCtx.maskShare },
  );
}

/** @param {unknown} userId */
function marketingIdenticonSrc(userId) {
  const uid = String(userId || '').trim();
  const resolver = marketingRenderCtx.identiconResolver;
  if (typeof resolver === 'function' && uid) {
    const r = resolver(uid, 36);
    if (typeof r === 'string' && /^data:/i.test(r)) return r;
  }
  if (uid) {
    const face = faceForRowKey(uid);
    if (face && /^data:/i.test(face)) return face;
  }
  const face = faceForRowKey(uid || 'unknown');
  return face && /^data:/i.test(face) ? face : '';
}

/** ギフト商品サムネなど、人の顔ではない画像。 */
const MARKETING_ITEM_ONERROR_ATTR = `onerror="this.onerror=null;this.remove()"`;

/** @param {{ userId?: unknown, avatarUrl?: unknown, identiconResolver?: (uid: string, size?: number) => string, platformId?: string }} [opts] */
function resolveReportUserThumbSrc(opts) {
  const src = resolveReportUserThumbSrcBase({
    ...opts,
    platformId: opts?.platformId || marketingRenderCtx.platformId,
  });
  if (src) return src;
  return marketingIdenticonSrc(opts?.userId);
}






/** @param {number} ms */
function formatSilenceMs(ms) {
  if (ms <= 0) return '—';
  // v0.1.2263: 1日以上(動画のコメントの間)は「97968分」にせず日・年で
  const long = formatLongGapJa(ms);
  if (long) return long;
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}秒`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem ? `${m}分${rem}秒` : `${m}分`;
}

/** @param {MarketingReport} r @param {ReturnType<typeof marketingViewFor>} [view] */
function sectionContentShape(r, view = null) {
  if (r.totalComments <= 0) return '';
  const ts = r.textStats;
  const i = r.is184;
  const p = r.premium || { premiumCount: 0, knownCount: 0, pctPremiumOfKnown: 0 };
  const silence = formatSilenceGapLabel(r.maxSilenceGapMs);
  const cards = [
    {
      label: '平均文字数',
      value: String(ts.avgChars),
      icon: '📝'
    },
    {
      label: '中央値文字数',
      value: String(ts.medianChars),
      icon: '📏'
    },
    {
      label: 'URL を含む割合',
      value: `${ts.pctWithUrl}%（${ts.withUrlCount}件）`,
      icon: '🔗'
    },
    {
      label: '絵文字を含む割合',
      value: `${ts.pctWithEmoji}%（${ts.withEmojiCount}件）`,
      icon: '😀'
    },
    {
      label: '自分のコメント',
      value: `${r.selfPostedPct}%（${r.selfPostedCount}件）`,
      icon: '🙋'
    },
    {
      label: '184（ID のある行のみ）',
      value:
        i.knownCount > 0
          ? `${i.pctOfKnown}%（${i.count184}/${i.knownCount}件）`
          : 'データなし',
      icon: '🎭'
    },
    {
      label: 'プレミアム会員（既知のみ）',
      value:
        p.knownCount > 0
          ? `${p.pctPremiumOfKnown}%（${p.premiumCount}/${p.knownCount}件）`
          : 'データなし',
      icon: '⭐'
    },
    {
      label: '最長のコメント間隔',
      value: silence,
      icon: '⏸️'
    }
  ];
  const shown = view
    ? cards.filter((c) => c.label !== '184（ID のある行のみ）' && c.label !== 'プレミアム会員（既知のみ）')
    : cards;
  const inner = shown
    .map(
      (c) =>
        `<div class="mkt-kpi mkt-kpi--compact"><span class="mkt-kpi__icon">${c.icon}</span><span class="mkt-kpi__val">${escapeHtml(c.value)}</span><span class="mkt-kpi__label">${escapeHtml(c.label)}</span></div>`
    )
    .join('');
  return `<section class="mkt-section"><h2>コメント本文・属性の傾向</h2>
<p class="mkt-note">${view ? '記録された本文のみを対象。' : '記録された本文のみを対象。184（匿名）の割合は、書いた人の ID が分かるコメントだけで計算します。プレミアム会員の割合は、会員の種類が分かるコメントだけで計算します。'}</p>
<div class="mkt-kpi-grid">${inner}</div></section>`;
}

/**
 * @param {import('./broadcastNarrativeBuilder.js').BroadcastNarrative} narrative
 * @param {boolean} maskShare
 */
function sectionBroadcastNarrative(narrative, maskShare) {
  if (!narrative || !Array.isArray(narrative.segments) || narrative.segments.length === 0) {
    return '';
  }
  const segmentHtml = narrative.segments
    .map((seg) => {
      const keywords = maskShare
        ? '<span class="mkt-narrative-muted">共有向けでは話題語を省略</span>'
        : seg.keywords.length
        ? seg.keywords
            .map((word) => `<span class="mkt-narrative-keyword">${escapeHtml(word)}</span>`)
            .join('')
        : '<span class="mkt-narrative-muted">目立つ語は少なめ</span>';
      const samples =
        !maskShare && seg.sampleComments.length
          ? `<ul class="mkt-narrative-samples">${seg.sampleComments.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ul>`
          : '';
      return `<article class="mkt-narrative-card">
<div class="mkt-narrative-card__head">
<strong>${escapeHtml(seg.label)}</strong>
<span>${formatBeyondWeekJa(seg.startMinute * 60_000) || seg.startMinute}〜${formatBeyondWeekJa(seg.endMinute * 60_000) || `${seg.endMinute}分`} / ${seg.commentCount}件 / ${seg.uniqueUsers}人</span>
</div>
<div class="mkt-narrative-keywords">${keywords}</div>
${samples}
</article>`;
    })
    .join('');
  const sampleNote = maskShare
    ? '<p class="mkt-note">共有向け出力では話題語と代表コメント本文を省略しています。</p>'
    : '';
  const summaryLine = maskShare
    ? `${narrative.peakSegmentLabel || '全体'}にコメントが最も集まりました。`
    : narrative.summaryLine;
  return `<section class="mkt-section mkt-section--narrative">
<h2>配信内容の流れ</h2>
<p class="mkt-lead">${escapeHtml(summaryLine)}</p>
${sampleNote}
<div class="mkt-narrative-grid">${segmentHtml}</div>
</section>`;
}

/** @param {number} ms */
function formatSilenceGapLabel(ms) {
  if (ms <= 0) return '—（1件以下または時刻なし）';
  return `${formatSilenceMs(ms)}（連続する2コメント間の最大）`;
}


/** @param {MarketingReport} r */
function sectionQuarterEngagement(r) {
  if (r.totalComments <= 0 || !r.quarterEngagement) return '';
  const q = r.quarterEngagement;
  if (q.skippedShortSpan) {
    return `<section class="mkt-section"><h2>冒頭・終盤（四分位）</h2>
<p class="mkt-note">記録の時間幅が1分未満のため、最初・最後の四分の一に現れた人数の比較は出していません。長めの枠ほど指標が意味を持ちやすいです。</p></section>`;
  }
  const cards = [
    {
      label: '最初の1/4の時間帯にいた人',
      value: String(q.uniqueCommentersFirstQuarter),
      icon: '🌅'
    },
    {
      label: '最後の1/4の時間帯にいた人',
      value: String(q.uniqueCommentersLastQuarter),
      icon: '🌙'
    },
    {
      label: '冒頭にも終盤にもコメントした人',
      value: String(q.uniqueCommentersBothQuarters),
      icon: '🔁'
    }
  ];
  const inner = cards
    .map(
      (c) =>
        `<div class="mkt-kpi mkt-kpi--compact"><span class="mkt-kpi__icon">${c.icon}</span><span class="mkt-kpi__val">${escapeHtml(c.value)}</span><span class="mkt-kpi__label">${escapeHtml(c.label)}</span></div>`
    )
    .join('');
  return `<section class="mkt-section"><h2>冒頭・終盤（四分位）</h2>
<p class="mkt-note">記録の先頭から末尾までの<strong>実時間幅</strong>を4等分し、最初・最後の区間にコメントした<strong>ユニーク人数</strong>と、両方に現れた人数です（離脱や再訪の目安程度）。</p>
<div class="mkt-kpi-grid">${inner}</div></section>`;
}


/** @param {MarketingReport} r */
function sectionDerivedTimeline(r) {
  const tl = r.timeline;
  const cum = r.timelineCumulative;
  const roll = r.timelineRolling5Min;
  if (tl.length < 2 || cum.length !== tl.length || roll.length !== tl.length) return '';
  const maxC = maxOfList(cum);
  const maxR = maxOfList(roll);
  const W = 900;
  const H = 220;
  const pad = 40;
  const innerW = W - pad * 2;
  const innerH = H - pad * 2;
  const n = tl.length;

  const cumPts = cum
    .map((v, i) => {
      const x = pad + (innerW * (i + 0.5)) / n;
      const y = pad + innerH - (v / maxC) * innerH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const rollPts = roll
    .map((v, i) => {
      const x = pad + (innerW * (i + 0.5)) / n;
      const y = pad + innerH - (v / maxR) * innerH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const yLabelsL = Array.from({ length: 5 }, (_, i) => {
    const v = Math.round((maxC * (4 - i)) / 4);
    const y = pad + (innerH * i) / 4;
    return `<text x="${pad - 4}" y="${y + 4}" text-anchor="end" class="mkt-axis mkt-axis--cum">${v}</text>`;
  }).join('');
  const yLabelsR = Array.from({ length: 5 }, (_, i) => {
    const v = Math.round((maxR * (4 - i)) / 4);
    const y = pad + (innerH * i) / 4;
    return `<text x="${W - pad + 4}" y="${y + 4}" text-anchor="start" class="mkt-axis mkt-axis--roll">${v}</text>`;
  }).join('');

  const xLabels = tl
    .filter((_, i) => i % Math.max(1, Math.floor(n / 10)) === 0)
    .map((b) => {
      const x = pad + (innerW * (b.minute + 0.5)) / n;
      return `<text x="${x.toFixed(1)}" y="${H - 4}" text-anchor="middle" class="mkt-axis">${b.minute}m</text>`;
    })
    .join('');

  return `<section class="mkt-section">
<h2>累積コメント数と5分窓</h2>
<p class="mkt-note">緑線＝累積件数 / 紫線＝その分を含む直近5分の合計（分単位の桶に対応）</p>
<div class="mkt-chart-wrap">
<svg viewBox="0 0 ${W} ${H}" class="mkt-svg" aria-label="累積と5分窓の折れ線">
<rect x="${pad}" y="${pad}" width="${innerW}" height="${innerH}" fill="none" stroke="#334155" stroke-width="0.5"/>
${yLabelsL}${yLabelsR}${xLabels}
<polyline points="${cumPts}" fill="none" stroke="#22c55e" stroke-width="2.2" stroke-linecap="round"/>
<polyline points="${rollPts}" fill="none" stroke="#a855f7" stroke-width="2" stroke-linecap="round" stroke-dasharray="6 3"/>
</svg>
</div>
<p class="mkt-note mkt-note--legend"><span class="mkt-leg-inline" style="color:#22c55e">■</span> 累積 <span class="mkt-leg-inline" style="color:#a855f7">■</span> 5分窓（破線）</p>
</section>`;
}


/** @param {MarketingReport} r */
function sectionVposThirds(r) {
  const v = r.vposThirds;
  if (!v || r.totalComments <= 0) return '';
  const total = v.early + v.mid + v.late;
  if (total <= 0) return '';
  const max = Math.max(1, v.early, v.mid, v.late);
  const W = 320;
  const H = 140;
  const pad = 28;
  const bw = 56;
  const gap = 40;
  const baseY = H - pad;
  const bars = [
    { label: '早い帯', n: v.early, x: pad },
    { label: '中間帯', n: v.mid, x: pad + bw + gap },
    { label: '遅い帯', n: v.late, x: pad + (bw + gap) * 2 }
  ]
    .map((b) => {
      const h = (b.n / max) * (H - pad * 2);
      const y = baseY - h;
      return `<rect x="${b.x}" y="${y}" width="${bw}" height="${h}" fill="#38bdf8" opacity="0.75" rx="4"><title>${b.label}: ${b.n}件</title></rect>
<text x="${b.x + bw / 2}" y="${baseY + 16}" text-anchor="middle" class="mkt-axis">${escapeHtml(b.label)}</text>
<text x="${b.x + bw / 2}" y="${y - 4}" text-anchor="middle" class="mkt-axis">${b.n}</text>`;
    })
    .join('');
  return `<section class="mkt-section">
<h2>再生位置の三分割</h2>
<p class="mkt-note">再生位置が付いたコメントが5件以上あるときだけ表示。配信開始から最後のコメントまでを3等分して早・中・遅に振り分けています（アーカイブ視聴の目安）。</p>
<div class="mkt-chart-wrap">
<svg viewBox="0 0 ${W} ${H}" class="mkt-svg mkt-svg--vpos" aria-label="再生位置の三分割">${bars}</svg>
</div>
<p class="mkt-note">合計 ${total} 件（該当コメントのみ）</p>
</section>`;
}




/* ═══ 0.1.27 (AB): PRO 各セクションのキャラ解説（このデータで何がわかるか） ═══ */
























/**
 * 0.1.22 (W): TOC（目次）。各セクションの id に飛ぶアンカーリンク。
 * @param {Array<{ id: string, label: string }>} items
 */
function sectionToc(items) {
  if (!items || !items.length) return '';
  const lis = items
    .map(
      (it) =>
        `<li><a href="#${escapeHtml(it.id)}" class="mkt-toc__link">${escapeHtml(it.label)}</a></li>`
    )
    .join('');
  return `<nav class="mkt-section mkt-section--toc" aria-label="目次">
<h2>目次</h2>
<ol class="mkt-toc">${lis}</ol>
</nav>`;
}

/**
 * 0.1.22 (W): 同接推移カーブ（PRO）。
 * `broadcastSessionSummary_v1` IDB から取得した sessionRows から SVG line chart を構築。
 * 視聴維持率の代替指標として、ピーク到達分・半減点・終了保持率も併記。
 *
 * @param {import('./concurrentTimelineSeries.js').ConcurrentTimelineSeries} series
 * @param {import('./concurrentPeakAnalysis.js').ConcurrentPeakAnalysis} peak
 * @param {ReturnType<typeof marketingViewFor>} [view]
 */
function sectionConcurrentTimeline(series, peak, view = null) {
  // v0.1.1854: 線を引けない（同接サンプル2点未満）ときは章ごと出さない（空の章を並べない）。
  // 録画は視聴者数を取れず、全部 0 で並ぶ。「0人」の線は見ていた人の数ではないので出さない。
  if (!series || series.points.length < 2 || series.maxValue <= 0) return '';
  const W = 900;
  const H = 220;
  const pad = 40;
  const innerW = W - pad * 2;
  const innerH = H - pad * 2;
  const n = series.points.length;
  const maxV = Math.max(1, series.maxValue);
  const lastMin = series.points[n - 1].minute;
  /** @param {number} i */
  const xOf = (i) => pad + (innerW * i) / Math.max(1, n - 1);
  /** @param {number} v */
  const yOf = (v) => pad + innerH - (v / maxV) * innerH;
  const linePts = series.points
    .map((p, i) => `${xOf(i).toFixed(1)},${yOf(p.value).toFixed(1)}`)
    .join(' ');
  const dots = series.points
    .map(
      (p, i) =>
        `<circle cx="${xOf(i).toFixed(1)}" cy="${yOf(p.value).toFixed(1)}" r="2.5" fill="#22d3ee"><title>${p.minute}分: ${p.value.toLocaleString('ja-JP')}人</title></circle>`
    )
    .join('');
  const yLabels = Array.from({ length: 5 }, (_, i) => {
    const v = Math.round((maxV * (4 - i)) / 4);
    const y = pad + (innerH * i) / 4;
    return `<text x="${pad - 4}" y="${y + 4}" text-anchor="end" class="mkt-axis">${v.toLocaleString('ja-JP')}</text>`;
  }).join('');
  const xLabels = (() => {
    const step = Math.max(1, Math.floor(n / 8));
    return series.points
      .filter((_, i) => i % step === 0 || i === n - 1)
      .map((p, _idx) => {
        const i = series.points.indexOf(p);
        return `<text x="${xOf(i).toFixed(1)}" y="${H - 4}" text-anchor="middle" class="mkt-axis">${p.minute}m</text>`;
      })
      .join('');
  })();
  const peakMarker =
    peak && typeof peak.peakMinute === 'number'
      ? (() => {
          const idx = series.points.findIndex((p) => p.minute === peak.peakMinute);
          if (idx < 0) return '';
          const x = xOf(idx);
          const y = yOf(peak.peakValue);
          return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="none" stroke="#fbbf24" stroke-width="2"><title>ピーク: ${peak.peakMinute}分目 / ${peak.peakValue.toLocaleString('ja-JP')}人</title></circle>`;
        })()
      : '';
  const halfDecayMarker =
    peak && typeof peak.halfDecayMinute === 'number'
      ? (() => {
          const idx = series.points.findIndex((p) => p.minute === peak.halfDecayMinute);
          if (idx < 0) return '';
          const x = xOf(idx);
          const y = yOf(series.points[idx].value);
          return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="none" stroke="#f87171" stroke-width="2"><title>半減点: ${peak.halfDecayMinute}分目（ピークの 50% を割った）</title></circle>`;
        })()
      : '';
  // 0.1.47 (AC): hybrid モード（official+estimated 混在）でも適切に表示
  const sourceLabel = view
    ? view.concurrentLabel
    : series.source === 'official'
      ? '公式来場者数'
      : series.source === 'mixed'
        ? '公式来場者数 + 同接推定値（取れた方を採用）'
        : '同接推定値';
  const peakSummary = peak && peak.peakMinute != null
    ? `<ul class="mkt-mini-stats">
<li><strong>ピーク到達:</strong> ${peak.peakMinute}分目 / ${peak.peakValue.toLocaleString('ja-JP')}人</li>
<li><strong>開始時:</strong> ${peak.startValue.toLocaleString('ja-JP')}人</li>
<li><strong>終了時:</strong> ${peak.endValue.toLocaleString('ja-JP')}人</li>
<li><strong>終了時保持率:</strong> ${peak.endRetentionRatio != null ? `${(peak.endRetentionRatio * 100).toFixed(1)}%` : '-'}（終了時 / ピーク）</li>
<li><strong>半減点:</strong> ${peak.halfDecayMinute != null ? `${peak.halfDecayMinute}分目` : '到達なし'}（ピークの 50% を割った最初の分）</li>
</ul>`
    : '';
  return `<section class="mkt-section" id="mkt-concurrent">
<h2>${view ? escapeHtml(view.concurrentHeading) : '同接推移カーブ'}</h2>
<p class="mkt-note">${escapeHtml(sourceLabel)}を時系列で表示。黄丸＝ピーク / 赤丸＝半減点。${lastMin}分間で ${n} サンプル。</p>
<div class="mkt-chart-wrap">
<svg viewBox="0 0 ${W} ${H}" class="mkt-svg">
<rect x="${pad}" y="${pad}" width="${innerW}" height="${innerH}" fill="none" stroke="#334155" stroke-width="0.5"/>
${yLabels}${xLabels}
<polyline points="${linePts}" fill="none" stroke="#22d3ee" stroke-width="2" stroke-linecap="round"/>
${dots}${peakMarker}${halfDecayMarker}
</svg>
</div>
${peakSummary}
</section>`;
}

/**
 * 0.1.22 (W): コメ速度カーブ（CPM 1分粒度・5分 rolling）。
 * 既存 sectionTimeline はバーチャートで「コメ件数 + ユーザー数」を出すが、
 * こちらは滑らかな線グラフで CPM の変動を見やすく出す。
 * @param {import('./commentVelocityTimeline.js').CommentVelocityTimeline} series
 */
function sectionCommentVelocityCurve(series) {
  if (!series || series.buckets.length < 2) return '';
  const W = 900;
  const H = 200;
  const pad = 40;
  const innerW = W - pad * 2;
  const innerH = H - pad * 2;
  // v0.1.2263: 描く点の数も上限まで(集計側で収まっていても、描く側で二重に守る)
  const pts = capSeriesPoints(series.buckets);
  const n = pts.length;
  const maxV = Math.max(1, series.peakValue);
  const step = formatBucketMsJa(series.bucketMs || 60_000);
  /** @param {number} i */
  const xOf = (i) => pad + (innerW * i) / Math.max(1, n - 1);
  /** @param {number} v */
  const yOfRaw = (v) => pad + innerH - (v / maxV) * innerH;
  const linePts = pts
    .map((b, i) => `${xOf(i).toFixed(1)},${yOfRaw(b.count).toFixed(1)}`)
    .join(' ');
  const rollingPts = pts
    .map((b, i) => `${xOf(i).toFixed(1)},${yOfRaw(b.rolling5).toFixed(1)}`)
    .join(' ');
  const yLabels = Array.from({ length: 5 }, (_, i) => {
    const v = Math.round((maxV * (4 - i)) / 4);
    const y = pad + (innerH * i) / 4;
    return `<text x="${pad - 4}" y="${y + 4}" text-anchor="end" class="mkt-axis">${v}</text>`;
  }).join('');
  return `<section class="mkt-section" id="mkt-velocity">
<h2>コメント速度カーブ（CPM）</h2>
<p class="mkt-note">水色＝${step}ごとのコメント件数 / オレンジ点線＝${step === '1分' ? '5分' : '直近5点の'}移動平均。ピーク: ${series.peakMinute != null ? `${formatSeriesOffsetJa(series.peakMinute * 60_000, series.bucketMs || 60_000)}目（${series.peakValue}件）` : '-'}</p>
<div class="mkt-chart-wrap">
<svg viewBox="0 0 ${W} ${H}" class="mkt-svg">
<rect x="${pad}" y="${pad}" width="${innerW}" height="${innerH}" fill="none" stroke="#334155" stroke-width="0.5"/>
${yLabels}
<polyline points="${linePts}" fill="none" stroke="#38bdf8" stroke-width="1.6" stroke-linecap="round"/>
<polyline points="${rollingPts}" fill="none" stroke="#fb923c" stroke-width="2" stroke-dasharray="4 3"/>
</svg>
</div></section>`;
}

/**
 * v0.1.522: コメント疲労カーブ。配信者の体感「短時間枠ほど冒頭バーストして後半失速する」を
 * 定量化する。在籍時間（各人の初コメからの経過分）ごとの 1 人あたりコメ数と残存率の 2 本の
 * 折れ線 + 個人ペース鈍化の KPI。userId が取れる行のみ対象。
 * @param {import('./commentFatigue.js').CommentFatigueReport} fatigue
 * @param {ReturnType<typeof marketingViewFor>} [view]
 */
function sectionCommentFatigue(fatigue, view = null) {
  if (!fatigue || !Array.isArray(fatigue.tenureBuckets) || fatigue.tenureBuckets.length < 2) {
    return '';
  }
  const buckets = fatigue.tenureBuckets;
  const kpis = [
    {
      label: 'ペースが落ちた人',
      value:
        fatigue.analyzedCount > 0
          ? `${fatigue.slowedPct}%（${fatigue.slowedCount}/${fatigue.analyzedCount}人）`
          : 'データ不足',
      icon: '🥵'
    },
    {
      label: '失速の中央値（後半÷前半の間隔）',
      value: fatigue.analyzedCount > 0 ? `×${fatigue.medianSlowdownRatio}` : '-',
      icon: '🐢'
    },
    {
      label: '追跡できたコメンター',
      value: `${fatigue.trackedUsers}人（3コメント以上 ${fatigue.multiCommenterCount}人）`,
      icon: '👥'
    }
  ];
  const kpiHtml = kpis
    .map(
      (c) =>
        `<div class="mkt-kpi mkt-kpi--compact"><span class="mkt-kpi__icon">${c.icon}</span><span class="mkt-kpi__val">${escapeHtml(c.value)}</span><span class="mkt-kpi__label">${escapeHtml(c.label)}</span></div>`
    )
    .join('');

  const W = 900;
  const H = 200;
  const pad = 40;
  const innerW = W - pad * 2;
  const innerH = H - pad * 2;
  const n = buckets.length;
  const maxPerUser = maxOfList(buckets.map((b) => b.perUser));
  /** @param {number} i */
  const xOf = (i) => pad + (innerW * i) / Math.max(1, n - 1);
  /** @param {number} v @param {number} max */
  const yOf = (v, max) => pad + innerH - (v / max) * innerH;
  const perUserPts = buckets
    .map((b, i) => `${xOf(i).toFixed(1)},${yOf(b.perUser, maxPerUser).toFixed(1)}`)
    .join(' ');
  const retentionPts = buckets
    .map((b, i) => `${xOf(i).toFixed(1)},${yOf(b.retentionPct, 100).toFixed(1)}`)
    .join(' ');
  const xLabels = buckets
    .filter((_, i) => i % Math.ceil(n / 8) === 0 || i === n - 1)
    .map((b) => {
      const x = xOf(b.minute);
      return `<text x="${x.toFixed(1)}" y="${H - pad + 16}" text-anchor="middle" class="mkt-axis">${b.minute}</text>`;
    })
    .join('');

  return `<section class="mkt-section" id="mkt-fatigue">
<h2>コメント疲労カーブ（在籍時間別）</h2>
<p class="mkt-note">${view ? '「短い時間でコメントを打つと疲れて失速する」を可視化。横軸＝各コメンターが<strong>初コメントしてからの経過分</strong>。水色＝1人あたりコメント数（右肩下がりなら発話量が減衰）、黄＝残存率（初コメント直後を100%として何%が発話を続けているか）。ID が取れる行のみ対象（ID が取れない行は同一人物として追跡できないため除外）。' : '「短い時間でコメントを打つと疲れて失速する」を可視化。横軸＝各コメンターが<strong>初コメントしてからの経過分</strong>。水色＝1人あたりコメント数（右肩下がりなら発話量が減衰）、黄＝残存率（初コメント直後を100%として何%が発話を続けているか）。ID が取れる行のみ対象（匿名184は同一人物として追跡不可のため除外）。'}</p>
<div class="mkt-kpi-grid">${kpiHtml}</div>
<div class="mkt-chart-wrap">
<svg viewBox="0 0 ${W} ${H}" class="mkt-svg" role="img" aria-label="在籍時間別のコメント疲労カーブ">
<rect x="${pad}" y="${pad}" width="${innerW}" height="${innerH}" fill="none" stroke="#334155" stroke-width="0.5"/>
${xLabels}
<polyline points="${retentionPts}" fill="none" stroke="#facc15" stroke-width="2" stroke-dasharray="4 3"/>
<polyline points="${perUserPts}" fill="none" stroke="#38bdf8" stroke-width="1.8" stroke-linecap="round"/>
</svg>
</div>
<p class="mkt-note">※ 水色は最大値、黄は0〜100%でスケールしています。両方とも右肩下がりだと「冒頭に勢いよくコメント→だんだん疲れて減る」傾向です。</p>
</section>`;
}

/**
 * 0.1.22 (W): 沈黙ゾーン（連続 60 秒以上のコメ無し区間）+ L2 沈黙の質判定。
 * @param {import('./commentSilenceZones.js').CommentSilenceZone[] | null | undefined} zones
 */
function sectionSilenceZones(zones) {
  if (!Array.isArray(zones) || zones.length === 0) return '';
  const sorted = [...zones].sort((a, b) => b.durationMs - a.durationMs);
  const top = sorted.slice(0, 10);
  /** @param {string} q */
  const qualityLabel = (q) =>
    q === 'engaged' ? 'ガン見系（皆ガン見・話芸ピーク候補）'
    : q === 'departed' ? '離脱系（盛り下がり）'
    : q === 'neutral' ? 'ふつう'
    : '判定なし';
  /** @param {string} q */
  const qualityColor = (q) =>
    q === 'engaged' ? '#22c55e'
    : q === 'departed' ? '#ef4444'
    : q === 'neutral' ? '#94a3b8'
    : '#64748b';
  const rows = top
    .map((z) => {
      const sec = Math.round(z.durationMs / 1000);
      const m = Math.floor(sec / 60);
      const s = sec % 60;
      const dur = formatLongGapJa(z.durationMs) || (m > 0 ? `${m}分${s}秒` : `${s}秒`);
      const color = qualityColor(z.quality);
      return `<tr>
<td>${escapeHtml(dur)}</td>
<td><span class="mkt-quality-pill" style="background:${color}">${escapeHtml(qualityLabel(z.quality))}</span></td>
<td>${z.afterCount}</td>
<td class="mkt-mono">${escapeHtml(z.beforeText)}</td>
<td class="mkt-mono">${escapeHtml(z.afterText)}</td>
</tr>`;
    })
    .join('');
  return `<section class="mkt-section" id="mkt-silence">
<h2>沈黙ゾーン × 沈黙の質</h2>
<p class="mkt-note">60 秒以上コメントが流れなかった区間 ${zones.length} 件のうち、長い順に最大 10 件。沈黙後 30 秒以内のコメント件数で「ガン見系（5+件）」「離脱系（0-1件）」「ふつう（2-4件）」に分類。</p>
<table class="mkt-rank">
<thead><tr><th>長さ</th><th>沈黙の質</th><th>直後30秒のコメント数</th><th>沈黙直前のコメント</th><th>沈黙明けのコメント</th></tr></thead>
<tbody>${rows}</tbody>
</table>
</section>`;
}

/**
 * 0.1.22 (W): L4 笑い密度（盛り上がり指標）。
 * 30 秒粒度の笑い系コメ件数とその比率を時系列で。
 * @param {import('./commentVelocityTimeline.js').LaughterDensityTimeline} laugh
 */
function sectionLaughterDensity(laugh) {
  if (!laugh || laugh.buckets.length < 2) return '';
  const W = 900;
  const H = 180;
  const pad = 36;
  const innerW = W - pad * 2;
  const innerH = H - pad * 2;
  // v0.1.2263: 1点の幅は集計側が決める(何年にもわたる動画のコメントは広がる)。描く点の数も上限まで、コメントの無い棒は描かない。
  const bucketMs = laugh.bucketMs || 30_000;
  const n = laugh.buckets.length;
  const maxV = Math.max(1, laugh.peakValue);
  /** @param {number} i */
  const xOf = (i) => pad + (innerW * i) / Math.max(1, n - 1);
  const barW = Math.max(1, Math.min(8, innerW / n - 1));
  // ライブ(30秒ごとのまま)は今までと同じ出力。広げた列だけ、コメントの無い棒を省く。
  const shown = bucketMs === 30_000 ? laugh.buckets : capSeriesPoints(laugh.buckets.filter((b) => b.total > 0));
  const bars = shown
    .map((b) => {
      const x = xOf(b.minute);
      const h = (b.count / maxV) * innerH;
      return `<rect x="${x.toFixed(1)}" y="${(pad + innerH - h).toFixed(1)}" width="${barW}" height="${h.toFixed(1)}" fill="#fbbf24" opacity="0.85"><title>${formatSeriesOffsetJa(b.minute * bucketMs, bucketMs)}〜: 笑い ${b.count}件 / 総 ${b.total}件 (${(b.ratio * 100).toFixed(0)}%)</title></rect>`;
    })
    .join('');
  return `<section class="mkt-section" id="mkt-laughter">
<h2>笑い密度（盛り上がり指標）</h2>
<p class="mkt-note">w / 草 / 8888 / 笑 / 爆笑 / ワロタ 等の出現を ${bucketMs === 30_000 ? '30 秒粒度で' : `${formatBucketMsJa(bucketMs)}ごとに`}。全体の笑い比率 ${(laugh.overallRatio * 100).toFixed(1)}% / ピーク: ${laugh.peakBucket != null ? `${formatSeriesOffsetJa(laugh.peakBucket * bucketMs, bucketMs)}〜` : '-'}（${laugh.peakValue}件）</p>
<div class="mkt-chart-wrap">
<svg viewBox="0 0 ${W} ${H}" class="mkt-svg">
<rect x="${pad}" y="${pad}" width="${innerW}" height="${innerH}" fill="none" stroke="#334155" stroke-width="0.5"/>
${bars}
</svg>
</div></section>`;
}

/**
 * 0.1.23 (X): 新規 vs 常連分類セクション。
 * @param {ReturnType<typeof classifyCommentersAgainstHistory>} c
 */
function sectionNewVsRepeat(c) {
  if (!c || c.totalCurrent === 0) return '';
  /** @param {number} n */
  const pct = (n) => `${(n * 100).toFixed(1)}%`;
  return `<section class="mkt-section" id="mkt-new-vs-repeat">
<h2>新規 vs 常連</h2>
<p class="mkt-note">過去の記録した配信と突合して、今回のコメンターを 3 区分に分類（過去 5+ コメント実績ありが「ヘビー常連」）。${c.totalCurrent} 名中。</p>
<table class="mkt-rank">
<thead><tr><th>分類</th><th>人数</th><th>比率</th></tr></thead>
<tbody>
<tr><th>新規（このアカウントで初めて記録）</th><td>${c.newCount}</td><td>${pct(c.newRatio)}</td></tr>
<tr><th>リピーター（過去にも記録あり）</th><td>${c.repeatCount}</td><td>${pct(c.repeatRatio)}</td></tr>
<tr><th>うちヘビー常連（過去 5+ コメント）</th><td>${c.heavyCount}</td><td>${pct(c.heavyRatio)}</td></tr>
</tbody>
</table>
</section>`;
}

/**
 * v0.1.1708: 過去の配信を読んでいない(コメントの多い配信)ときの、新規 vs 常連の代わりの注記。
 *   空の履歴で分類すると全員が「新規」に化けるので、数字は出さない(newVsRepeatBasis.js)。
 * @param {string} note
 */
function sectionNewVsRepeatUnavailable(note) {
  return `<section class="mkt-section" id="mkt-new-vs-repeat">
<h2>新規 vs 常連</h2>
<p class="mkt-note">${escapeHtml(note)}</p>
</section>`;
}

/**
 * 0.1.23 (X): コメンター生存曲線（B6）。
 * @param {ReturnType<typeof buildCommenterSurvivalCurve>} curve
 */
function sectionSurvivalCurve(curve) {
  if (!curve || curve.segments.length < 2) return '';
  const W = 900;
  const H = 200;
  const pad = 40;
  const innerW = W - pad * 2;
  const innerH = H - pad * 2;
  const n = curve.segments.length;
  /** @param {number} i */
  const xOf = (i) => pad + (innerW * i) / Math.max(1, n - 1);
  /** @param {number} pct */
  const yOf = (pct) => pad + innerH - (Math.min(100, pct) / 100) * innerH;
  const linePts = curve.segments
    .map((s, i) => `${xOf(i).toFixed(1)},${yOf(s.retentionPct).toFixed(1)}`)
    .join(' ');
  const dots = curve.segments
    .map(
      (s, i) =>
        `<circle cx="${xOf(i).toFixed(1)}" cy="${yOf(s.retentionPct).toFixed(1)}" r="3" fill="#a78bfa"><title>区間${i + 1} (${formatBeyondWeekJa(s.startMin * 60_000) || s.startMin}〜${formatBeyondWeekJa(s.endMin * 60_000) || `${s.endMin}分`}): ${s.retentionPct}% (${s.presentCount}名)</title></circle>`
    )
    .join('');
  const xLabels = curve.segments
    .map(
      (s, i) =>
        `<text x="${xOf(i).toFixed(1)}" y="${H - 4}" text-anchor="middle" class="mkt-axis">${s.startMin}m</text>`
    )
    .join('');
  const yLabels = [0, 25, 50, 75, 100]
    .map(
      (v) =>
        `<text x="${pad - 4}" y="${yOf(v) + 4}" text-anchor="end" class="mkt-axis">${v}%</text>`
    )
    .join('');
  return `<section class="mkt-section" id="mkt-survival">
<h2>コメンター生存曲線</h2>
<p class="mkt-note">配信を ${n} 等分し、最初の区間に居た ${curve.baseUserCount} 名のうち各区間にも居た % を表示。「コメント参加維持率」=コメント書く層の残存。</p>
<div class="mkt-chart-wrap">
<svg viewBox="0 0 ${W} ${H}" class="mkt-svg">
<rect x="${pad}" y="${pad}" width="${innerW}" height="${innerH}" fill="none" stroke="#334155" stroke-width="0.5"/>
${yLabels}${xLabels}
<polyline points="${linePts}" fill="none" stroke="#a78bfa" stroke-width="2"/>
${dots}
</svg>
</div></section>`;
}

/**
 * 0.1.23 (X): 離反コメンター TOP（L8）。0.1.27 (AB) でサムネ列とユーザー ID 列を追加。
 * @param {ReturnType<typeof findDepartedHeavyCommenters>} departed
 * @param {boolean} maskShare
 * @param {((uid: string) => string) | undefined} identiconResolver
 * @param {ReturnType<typeof marketingViewFor>} [view]
 */
function sectionDepartedHeavy(departed, maskShare, identiconResolver, view = null) {
  if (!Array.isArray(departed) || departed.length === 0) return '';
  if (maskShare) return ''; // 個人特定リストなので共有モードでは出さない
  const rows = departed
    .map((d, i) => {
      // 0.1.34 (AI): 過去配信から拾えた nickname を表示する
      const labelHtml = buildUserProfileLinkedLabelHtml(
        d.userId,
        marketingVisibleName(d.userId, d.nickname || '')
      );
      // 0.1.27 (AB): 数値 ID なら CDN usericon、a:プレフィックスなら identicon
      // を出す。avatarUrl は離反者なので過去配信のものが来る保証がないため、
      // identicon / CDN URL のみで解決する。
      const thumbSrc = resolveReportUserThumbSrc({
        userId: d.userId,
        avatarUrl: '',
        identiconResolver
      });
      const thumbCell = wrapThumbWithProfileLink(
        d.userId,
        thumbSrc
          ? `<img class="mkt-departed-thumb" src="${escapeHtml(thumbSrc)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" ${faceOnErrorAttr(thumbSrc, d.userId)}>`
          : '<span class="mkt-departed-thumb mkt-departed-thumb--empty"></span>'
      );
      return `<tr>
<td>${i + 1}</td>
<td>${thumbCell}</td>
<td>${labelHtml}</td>
<td class="mkt-mono">${/^\d{1,18}$/.test(String(d.userId || '')) ? buildUserProfileLinkedLabelHtml(d.userId, d.userId) : escapeHtml(visiblePersonId(d.userId) || '—')}</td>
<td>${d.totalComments}</td>
<td>${d.broadcastCount}</td>
</tr>`;
    })
    .join('');
  return `<section class="mkt-section" id="mkt-departed">
<h2>離反コメンター TOP</h2>
<p class="mkt-note">過去の${escapeHtml(view ? view.programWord : '放送')}で 5+ コメントだったが、今回は記録に居ないユーザー。引き留め / 復帰アプローチの候補。</p>
<p class="mkt-spec-note">${view ? (view.servicePage ? `※ 表示名・${escapeHtml(view.faceWord)}はコメント記録時点のもの（仕様）。名前が変わった場合、${escapeHtml(view.servicePage)}の最新と異なることがあります。` : `※ 表示名・${escapeHtml(view.faceWord)}はコメント記録時点のもの（仕様）。`) : '※ 表示名・サムネはコメント記録時点のもの（仕様）。配信者がハンドルを変えた場合、ニコニコ側の最新と異なることがあります。ID クリックで現在のユーザーページに移動します。'}</p>
<table class="mkt-rank">
<thead><tr><th>#</th><th>${escapeHtml(mktFaceWord(view))}</th><th>ユーザー</th><th>ID</th><th>過去累計コメント</th><th>過去参加${escapeHtml(view ? view.programWord : '放送')}数</th></tr></thead>
<tbody>${rows}</tbody>
</table>
</section>`;
}

/**
 * 0.1.23 (X): 常連出席カレンダー（L9）。0.1.27 (AB) でサムネ列を追加。
 * @param {ReturnType<typeof buildCommenterAttendanceMatrix>} matrix
 * @param {boolean} maskShare
 * @param {((uid: string) => string) | undefined} identiconResolver
 * @param {ReturnType<typeof marketingViewFor>} [view]
 */
function sectionAttendanceMatrix(matrix, maskShare, identiconResolver, view = null) {
  if (!matrix || matrix.users.length === 0 || matrix.broadcasts.length < 2) return '';
  if (maskShare) return '';
  const headCols = matrix.broadcasts
    .map((b, i) => `<th title="${escapeHtml(b.liveId)}">配信${i + 1}</th>`)
    .join('');
  const rows = matrix.users
    .map((u) => {
      // 0.1.34 (AI): 過去配信から拾えた nickname を表示する
      const labelHtml = buildUserProfileLinkedLabelHtml(
        u.userId,
        marketingVisibleName(u.userId, u.nickname || '')
      );
      const thumbSrc = resolveReportUserThumbSrc({
        userId: u.userId,
        avatarUrl: '',
        identiconResolver
      });
      const thumbCell = wrapThumbWithProfileLink(
        u.userId,
        thumbSrc
          ? `<img class="mkt-departed-thumb" src="${escapeHtml(thumbSrc)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" ${faceOnErrorAttr(thumbSrc, u.userId)}>`
          : '<span class="mkt-departed-thumb mkt-departed-thumb--empty"></span>'
      );
      const cells = u.attendance
        .map(
          (v) =>
            v
              ? '<td class="mkt-att-cell mkt-att-cell--on" aria-label="出席">●</td>'
              : '<td class="mkt-att-cell mkt-att-cell--off" aria-label="不参加">·</td>'
        )
        .join('');
      return `<tr>
<td>${thumbCell}</td>
<td>${labelHtml}</td>
${cells}
<td>${u.totalComments}</td>
</tr>`;
    })
    .join('');
  return `<section class="mkt-section" id="mkt-attendance">
<h2>常連出席カレンダー</h2>
<p class="mkt-note">直近 ${matrix.broadcasts.length} 配信 × TOP ${matrix.users.length} コメンター。● = 出席 / · = 不参加。各列の横軸は左→右が古→新。</p>
<p class="mkt-spec-note">${view ? (view.servicePage ? `※ 表示名・${escapeHtml(view.faceWord)}はコメント記録時点のもの（仕様）。名前が変わった場合、${escapeHtml(view.servicePage)}の最新と異なることがあります。` : `※ 表示名・${escapeHtml(view.faceWord)}はコメント記録時点のもの（仕様）。`) : '※ 表示名・サムネはコメント記録時点のもの（仕様）。配信者がハンドルを変えた場合、ニコニコ側の最新と異なることがあります。'}</p>
<div class="mkt-chart-wrap">
<table class="mkt-rank mkt-attendance">
<thead><tr><th>${escapeHtml(mktFaceWord(view))}</th><th>ユーザー</th>${headCols}<th>累計</th></tr></thead>
<tbody>${rows}</tbody>
</table>
</div></section>`;
}

/**
 * 0.1.23 (X): キーボード型診断（L12）。
 * @param {ReturnType<typeof diagnoseKeyboardTypes>} report
 */
function sectionKeyboardTypes(report) {
  if (!report) return '';
  const { counts } = report;
  const total =
    counts.emoji + counts.short + counts.long + counts.quiet + counts.balanced;
  if (total === 0) return '';
  /** @param {number} n */
  const pct = (n) => `${((n / total) * 100).toFixed(1)}%`;
  const labels = {
    emoji: '絵文字派（絵文字率 30%+）',
    short: '短文派（平均 5字未満）',
    long: 'ロング派（平均 25字以上）',
    quiet: '無口観戦派（1コメント以下）',
    balanced: 'バランス派'
  };
  const colors = {
    emoji: '#fb923c',
    short: '#22c55e',
    long: '#a78bfa',
    quiet: '#94a3b8',
    balanced: '#3b82f6'
  };
  const rows = /** @type {Array<keyof typeof labels>} */ (
    ['emoji', 'short', 'long', 'long', 'quiet', 'balanced']
  )
    .filter((k, i, arr) => arr.indexOf(k) === i)
    .map((k) => {
      return `<tr>
<td><span class="mkt-leg__dot" style="background:${colors[k]}"></span> ${escapeHtml(labels[k])}</td>
<td>${counts[k]}</td>
<td>${pct(counts[k])}</td>
</tr>`;
    })
    .join('');
  return `<section class="mkt-section" id="mkt-keyboard">
<h2>キーボード型診断</h2>
<p class="mkt-note">コメンター ${total} 名を 5 つの型に自動分類。配信スタイルとファン層の傾向把握用。</p>
<table class="mkt-rank">
<thead><tr><th>型</th><th>人数</th><th>比率</th></tr></thead>
<tbody>${rows}</tbody>
</table>
</section>`;
}

const SUPPORT_COMPARE_PAST_CAP = 4;

/**
 * v0.1.2207: 前回までの配信との応援の比較の行(今回が先頭、その後に新しい順で過去 4 配信まで)。
 *   応援の件数は isMarketingSupportRow の行数、推定は estimateViewerSpendFromComments(同じ式)。
 *   行に ytKind が1つも無い過去の配信は、形が分からないので「—」(数を作らない)。
 * @param {string} platformId
 * @param {readonly unknown[]} current
 * @param {readonly unknown[]} pastBroadcasts 新しい順(listRecentUniqueBroadcastLiveIds の 'prev')
 * @returns {Array<{ label: string, isCurrent: boolean, supportCount: number | null, estimateText: string }>}
 */
export function buildSupportCompareRows(platformId, current, pastBroadcasts) {
  /** @param {readonly unknown[]} rows @param {string} label @param {boolean} isCurrent */
  const rowOf = (rows, label, isCurrent) => {
    const list = Array.isArray(rows) ? rows : [];
    let shaped = false;
    let n = 0;
    for (const c of list) {
      if (!c || typeof c !== 'object') continue;
      if ('ytKind' in c) shaped = true;
      if (isMarketingSupportRow(c)) n += 1;
    }
    if (!shaped) return { label, isCurrent, supportCount: null, estimateText: '—' };
    const disp = formatEstimatedViewerSpendDisplay(estimateViewerSpendFromComments(platformId, list));
    return { label, isCurrent, supportCount: n, estimateText: disp ? reportMoneyText(disp.text) : '—' };
  };
  const out = [rowOf(current, '今回', true)];
  const past = Array.isArray(pastBroadcasts) ? pastBroadcasts.slice(0, SUPPORT_COMPARE_PAST_CAP) : [];
  past.forEach((b, i) => {
    const rec = /** @type {{ comments?: unknown }} */ (b || {});
    out.push(rowOf(/** @type {readonly unknown[]} */ (rec.comments), i === 0 ? '前回' : `${i + 1}回前`, false));
  });
  return out;
}

/**
 * 0.1.24 (Y): 直近 N 配信の比較バー。
 * @param {ReturnType<typeof buildRecentBroadcastComparison>} cmp
 */
function sectionRecentComparison(cmp) {
  if (!cmp || cmp.bars.length < 2) return '';
  const W = 900;
  const H = 220;
  const pad = 40;
  const innerW = W - pad * 2;
  const innerH = H - pad * 2;
  const n = cmp.bars.length;
  const maxC = maxOfList(cmp.bars.map((b) => b.totalComments));
  const maxU = maxOfList(cmp.bars.map((b) => b.uniqueUsers));
  const groupW = innerW / n;
  const barW = Math.max(2, groupW / 3 - 2);
  const bars = cmp.bars
    .map((b, i) => {
      const xBase = pad + groupW * i + (groupW - barW * 2 - 2) / 2;
      const hC = (b.totalComments / maxC) * innerH;
      const hU = (b.uniqueUsers / maxU) * innerH;
      const labelX = pad + groupW * i + groupW / 2;
      const liveLabel = compactBroadcastLabel(b.liveId); // ch… の番組は日付を残す(「12/15 21:00」)
      return `<rect x="${xBase.toFixed(1)}" y="${(pad + innerH - hC).toFixed(1)}" width="${barW}" height="${hC.toFixed(1)}" fill="#3b82f6" opacity="0.85"><title>${b.liveId}: ${b.totalComments}コメント / ${b.durationMin}分</title></rect>
<rect x="${(xBase + barW + 2).toFixed(1)}" y="${(pad + innerH - hU).toFixed(1)}" width="${barW}" height="${hU.toFixed(1)}" fill="#22c55e" opacity="0.85"><title>${b.liveId}: ${b.uniqueUsers}人</title></rect>
<text x="${labelX.toFixed(1)}" y="${H - 4}" text-anchor="middle" class="mkt-axis">${escapeHtml(liveLabel)}</text>`;
    })
    .join('');
  return `<section class="mkt-section" id="mkt-recent-cmp">
<h2>直近 ${n} 配信の比較</h2>
<p class="mkt-note">青＝総コメント数、緑＝ユニークコメンター数。古→新で左から並びます。</p>
<div class="mkt-chart-wrap">
<svg viewBox="0 0 ${W} ${H}" class="mkt-svg">
<rect x="${pad}" y="${pad}" width="${innerW}" height="${innerH}" fill="none" stroke="#334155" stroke-width="0.5"/>
${bars}
</svg>
</div></section>`;
}

/**
 * 0.1.24 (Y): 曜日 × 時間帯 ヒートマップ（横断）。
 * @param {ReturnType<typeof buildWeekdayHourHeatmap>} heat
 */
function sectionWeekdayHourHeatmap(heat) {
  if (!heat || heat.maxValue === 0) return '';
  const dayLabels = ['日', '月', '火', '水', '木', '金', '土'];
  const cells = heat.matrix
    .map((row, dow) => {
      const tds = row
        .map((v, h) => {
          const intensity = heat.maxValue > 0 ? v / heat.maxValue : 0;
          // 濃い青の上でも数字が読めるよう、濃さの上限を抑える(暖色の地・本文 4.5:1 以上。v0.1.2315)
          const bg = `rgba(59, 130, 246, ${(intensity * HEAT_ALPHA_MAX).toFixed(2)})`;
          return `<td class="mkt-heat-cell" style="background:${bg}" title="${dayLabels[dow]}曜 ${h}時: ${v}件">${v > 0 ? v : ''}</td>`;
        })
        .join('');
      return `<tr><th>${dayLabels[dow]}</th>${tds}</tr>`;
    })
    .join('');
  const hourCols = Array.from({ length: 24 }, (_, h) => `<th>${h}</th>`).join('');
  return `<section class="mkt-section" id="mkt-weekday-heat">
<h2>曜日 × 時間帯 ヒートマップ</h2>
<p class="mkt-note">過去全配信を横断したコメント密度。最も濃い時間帯がアクティブな視聴者層の活動時間。</p>
<div class="mkt-chart-wrap mkt-table-scroll">
<table class="mkt-rank mkt-heatmap">
<thead><tr><th></th>${hourCols}</tr></thead>
<tbody>${cells}</tbody>
</table>
</div></section>`;
}

/**
 * 0.1.24 (Y): 成長メーター（過去 N 配信平均との偏差）。
 * @param {ReturnType<typeof computeBroadcastGrowthScore>} growth
 * @param {string} label
 */
function sectionGrowthMeter(growth, label) {
  if (!growth || growth.average == null) return '';
  const { text: deltaPct, sign } = formatGrowthDeltaPct(growth.deltaPct); // 丸めて 0 は「0.0%」(-0.0% にしない)
  const z = growth.zScore != null ? growth.zScore.toFixed(2) : '-';
  return `<section class="mkt-section" id="mkt-growth-meter">
<h2>成長メーター</h2>
<p class="mkt-note">${escapeHtml(label)}：過去配信の平均（${growth.average}）と比べて<strong>${sign}${escapeHtml(deltaPct)}</strong>（z-score=${escapeHtml(z)}）。</p>
<table class="mkt-rank">
<thead><tr><th>指標</th><th>値</th></tr></thead>
<tbody>
<tr><th>過去平均</th><td>${growth.average}</td></tr>
<tr><th>標準偏差</th><td>${growth.stdDev}</td></tr>
<tr><th>偏差（%）</th><td>${escapeHtml(deltaPct)}</td></tr>
<tr><th>z-score</th><td>${escapeHtml(z)}</td></tr>
</tbody>
</table>
</section>`;
}

/**
 * 0.1.24 (Y): 冒頭 5 分の予兆 → ピーク CPM 散布図（ラテラル L13）。
 * @param {ReturnType<typeof buildOpeningFiveMinutePoints>} pts
 */
function sectionOpeningFivePrediction(pts) {
  if (!pts || pts.points.length < 2) return '';
  const W = 600;
  const H = 240;
  const pad = 40;
  const innerW = W - pad * 2;
  const innerH = H - pad * 2;
  const maxX = maxOfList(pts.points.map((p) => p.openingCpm));
  const maxY = maxOfList(pts.points.map((p) => p.peakCpm));
  /** @param {number} v */
  const xOf = (v) => pad + (innerW * v) / maxX;
  /** @param {number} v */
  const yOf = (v) => pad + innerH - (innerH * v) / maxY;
  const dots = pts.points
    .map(
      (p) =>
        `<circle cx="${xOf(p.openingCpm).toFixed(1)}" cy="${yOf(p.peakCpm).toFixed(1)}" r="4" fill="#a855f7" opacity="0.7"><title>${p.liveId}: 冒頭 ${p.openingCpm} CPM → ピーク ${p.peakCpm} CPM</title></circle>`
    )
    .join('');
  const corrLabel =
    pts.correlation != null
      ? `相関係数 r=${pts.correlation.toFixed(2)}（${pts.correlation > 0.5 ? '強い正の相関' : pts.correlation > 0.2 ? '弱い正の相関' : '相関弱'}）`
      : '相関は要件不足';
  return `<section class="mkt-section" id="mkt-opening-five">
<h2>冒頭 5 分の予兆 → ピーク</h2>
<p class="mkt-note">横軸＝冒頭 5 分の CPM、縦軸＝全体ピーク CPM。${escapeHtml(corrLabel)}。配信開始 5 分の盛り上がりが結果に効くかの仮説検証。</p>
<div class="mkt-chart-wrap">
<svg viewBox="0 0 ${W} ${H}" class="mkt-svg">
<rect x="${pad}" y="${pad}" width="${innerW}" height="${innerH}" fill="none" stroke="#334155" stroke-width="0.5"/>
<text x="${(W / 2).toFixed(0)}" y="${H - 4}" text-anchor="middle" class="mkt-axis">冒頭 5 分の CPM</text>
<text x="12" y="${(H / 2).toFixed(0)}" text-anchor="middle" class="mkt-axis" transform="rotate(-90, 12, ${(H / 2).toFixed(0)})">ピーク CPM</text>
${dots}
</svg>
</div></section>`;
}

/**
 * 0.1.24 (Y): コメ波形フィンガープリント（ラテラル L3）。
 * @param {ReturnType<typeof findSimilarBroadcasts>} similar
 */
function sectionWaveformSimilarity(similar) {
  if (!Array.isArray(similar) || similar.length === 0) return '';
  const rows = similar
    .map(
      (s, i) => `<tr>
<td>${i + 1}</td>
<td class="mkt-mono">${escapeHtml(s.liveId)}</td>
<td>${(s.similarity * 100).toFixed(1)}%</td>
<td>${s.totalCount}</td>
</tr>`
    )
    .join('');
  return `<section class="mkt-section" id="mkt-waveform">
<h2>似てる配信（コメント波形指紋）</h2>
<p class="mkt-note">CPM カーブを 16 次元ベクトルにしてコサイン類似度で比較。盛り上がり方の "形" が今回と似ている過去配信。</p>
<table class="mkt-rank">
<thead><tr><th>#</th><th>配信</th><th>類似度</th><th>総コメント</th></tr></thead>
<tbody>${rows}</tbody>
</table>
</section>`;
}

/**
 * 0.1.25 (Z): コメ伝染（L1）+ コメ被り（L5）。
 * @param {ReturnType<typeof detectCommentPropagation>} propagation
 * @param {ReturnType<typeof detectCommentSyncBursts>} sync
 */
function sectionEchoBursts(propagation, sync) {
  if ((!propagation || propagation.length === 0) && (!sync || sync.length === 0)) return '';
  const propRows = (propagation || [])
    .slice(0, 10)
    .map(
      (b, i) => `<tr>
<td>${i + 1}</td>
<td class="mkt-mono">${escapeHtml(b.text)}</td>
<td>${b.userCount}</td>
<td>${b.commentCount}</td>
<td>${Math.round((b.lastAt - b.firstAt) / 1000)}秒</td>
</tr>`
    )
    .join('');
  const syncRows = (sync || [])
    .slice(0, 10)
    .map(
      (b, i) => `<tr>
<td>${i + 1}</td>
<td class="mkt-mono">${escapeHtml(b.text)}</td>
<td>${b.userCount}</td>
<td>${b.commentCount}</td>
</tr>`
    )
    .join('');
  return `<section class="mkt-section" id="mkt-echo">
<h2>コメント伝染 × コメント被り</h2>
<p class="mkt-note">短時間に同じ語が複数ユーザーから出る瞬間を 2 通りの粒度で検出。</p>
${propRows ? `<h3 style="font-size:.95rem;margin:.6rem 0 .4rem">伝染（30秒窓・3名以上）</h3>
<table class="mkt-rank">
<thead><tr><th>#</th><th>語</th><th>ユーザー数</th><th>件数</th><th>持続</th></tr></thead>
<tbody>${propRows}</tbody>
</table>` : ''}
${syncRows ? `<h3 style="font-size:.95rem;margin:.8rem 0 .4rem">被り瞬間（5秒窓・3名以上）</h3>
<table class="mkt-rank">
<thead><tr><th>#</th><th>語</th><th>ユーザー数</th><th>件数</th></tr></thead>
<tbody>${syncRows}</tbody>
</table>` : ''}
</section>`;
}

/**
 * 0.1.25 (Z): 初コメ → 2 コメ目 latency（L6）。
 * @param {ReturnType<typeof buildCommenterFirstSecondLatency>} latency
 */
function sectionFirstSecondLatency(latency) {
  if (!latency || latency.totalUsers === 0) return '';
  const max = maxOfList(Object.values(latency.distribution));
  const labels = Object.keys(latency.distribution);
  const rows = labels
    .map((k) => {
      const v = latency.distribution[k];
      const w = Math.round((v / max) * 100);
      return `<tr>
<th>${escapeHtml(k)}</th>
<td><div class="mkt-bar"><span class="mkt-bar__fill" style="width:${w}%;background:#0ea5e9"></span></div></td>
<td>${v}</td>
</tr>`;
    })
    .join('');
  return `<section class="mkt-section" id="mkt-first-second">
<h2>初コメント → 2 コメント目までの間隔</h2>
<p class="mkt-note">2 コメント目を打ったユーザー ${latency.totalUsers} 名の「最初のコメントから 2 コメント目までの間隔」分布。短いほど "乗ってきた" 派、長いほど "様子見" 派。</p>
<table class="mkt-rank">
<thead><tr><th>区間</th><th>分布</th><th>件数</th></tr></thead>
<tbody>${rows}</tbody>
</table>
</section>`;
}

/**
 * 0.1.25 (Z): 配信者の話芸ピーク（L10）。
 * @param {ReturnType<typeof detectTalentPeakMoments>} moments
 */
function sectionTalentPeak(moments) {
  if (!Array.isArray(moments) || moments.length === 0) return '';
  const rows = moments
    .slice(0, 10)
    .map(
      (m, i) => `<tr>
<td>${i + 1}</td>
<td>${Math.round(m.silenceMs / 1000)}秒</td>
<td>${m.afterCount}</td>
</tr>`
    )
    .join('');
  return `<section class="mkt-section" id="mkt-talent-peak">
<h2>配信者の話芸ピーク</h2>
<p class="mkt-note">沈黙（60秒以上）→ 30秒以内に 5+ コメント反応 = 配信者の話芸／リアクション要素が即効性を出した瞬間。${moments.length} 件検出。</p>
<table class="mkt-rank">
<thead><tr><th>#</th><th>沈黙の長さ</th><th>沈黙明け 30秒の反応コメント数</th></tr></thead>
<tbody>${rows}</tbody>
</table>
</section>`;
}

/**
 * 0.1.25 (Z): 感情曲線（L11）。
 * @param {ReturnType<typeof scoreSentimentTimeline>} sentiment
 */
function sectionSentimentCurve(sentiment) {
  if (!sentiment || sentiment.buckets.length < 2) return '';
  const W = 900;
  const H = 200;
  const pad = 36;
  const innerW = W - pad * 2;
  const innerH = H - pad * 2;
  // v0.1.2263: Math.max に列を広げて渡すと、列が長いと落ちる。最大は1回ずつ数える。描く点の数も上限まで。
  const pts = capSeriesPoints(sentiment.buckets);
  const n = pts.length;
  let maxV = 1;
  for (const b of sentiment.buckets) {
    maxV = Math.max(maxV, b.positive, b.negative, b.surprise, b.confusion);
  }
  /** @param {number} i */
  const xOf = (i) => pad + (innerW * i) / Math.max(1, n - 1);
  /** @param {number} v */
  const yOf = (v) => pad + innerH - (innerH * v) / maxV;
  /** @param {keyof Pick<typeof sentiment.buckets[number], 'positive' | 'negative' | 'surprise' | 'confusion'>} key
   *  @param {string} color */
  const lineFor = (key, color) => {
    const line = pts.map((b, i) => `${xOf(i).toFixed(1)},${yOf(b[key]).toFixed(1)}`).join(' ');
    // 明るい温度色も白い背景(印刷)で見失わないよう、感情色を変えず本文色の細い縁を置く。
    return `<g><polyline points="${line}" fill="none" stroke="currentColor" stroke-opacity="0.45" stroke-width="4"/><polyline data-sentiment="${key}" points="${line}" fill="none" stroke="${color}" stroke-width="2"/></g>`;
  };
  /** @type {{ key: keyof typeof SENTIMENT_EMOTION_KIND, label: string, color: string }[]} */
  const series = [
    { key: /** @type {const} */ ('positive'), label: 'ポジティブ' },
    { key: /** @type {const} */ ('negative'), label: 'ネガティブ' },
    { key: /** @type {const} */ ('surprise'), label: '驚き' },
    { key: /** @type {const} */ ('confusion'), label: '困惑' },
  ]
    .sort((a, b) => compareEmotionWarmFirst(SENTIMENT_EMOTION_KIND[a.key], SENTIMENT_EMOTION_KIND[b.key]))
    .map((s) => ({ ...s, color: emotionColorOf(SENTIMENT_EMOTION_KIND[s.key]).color }));
  return `<section class="mkt-section" id="mkt-sentiment">
<h2>感情曲線</h2>
<p class="mkt-note">語彙辞書ベースで「ポジ／ネガ／驚き／困惑」を ${(sentiment.bucketMs || 60_000) === 60_000 ? '1 分粒度で' : `${formatBucketMsJa(sentiment.bucketMs)}ごとに`}時系列表示。総計：ポジ ${sentiment.totals.positive} / ネガ ${sentiment.totals.negative} / 驚き ${sentiment.totals.surprise} / 困惑 ${sentiment.totals.confusion}。</p>
<div class="mkt-chart-wrap">
<svg viewBox="0 0 ${W} ${H}" class="mkt-svg">
<rect x="${pad}" y="${pad}" width="${innerW}" height="${innerH}" fill="none" stroke="#334155" stroke-width="0.5"/>
${series.map((s) => lineFor(s.key, s.color)).join('\n')}
</svg>
</div>
<div class="mkt-seg-legend">
${series.map((s) => `<span class="mkt-leg"><span class="mkt-leg__dot" style="background:${s.color}"></span>${s.label}</span>`).join('\n')}
</div></section>`;
}

/**
 * 0.1.25 (Z): 視聴者発の人気語 TOP（L14）。
 * @param {ReturnType<typeof suggestUniqueWords>} suggestions
 * @param {boolean} isLive
 */
function sectionUniqueWordSuggestions(suggestions, isLive) {
  if (!Array.isArray(suggestions) || suggestions.length === 0) return '';
  const rows = suggestions
    .map(
      (s, i) => `<tr>
<td>${i + 1}</td>
<td class="mkt-mono">${escapeHtml(s.word)}</td>
<td>${s.count}</td>
</tr>`
    )
    .join('');
  return `<section class="mkt-section" id="mkt-unique-words">
<h2>視聴者発の人気語 TOP</h2>
<p class="mkt-note">${isLive ? '配信全体でよく使われ、あなたのコメントと重なっていない視聴者側の言葉。次回の話題づくりヒント。' : 'コメントでよく使われ、投稿した本人のコメントとは重なっていない言葉です。'}</p>
<table class="mkt-rank">
<thead><tr><th>#</th><th>語</th><th>出現回数</th></tr></thead>
<tbody>${rows}</tbody>
</table>
</section>`;
}

/**
 * 0.1.25 (Z): リーチ係数（L15）。
 * @param {ReturnType<typeof computeReachCoefficient>} reach
 * @param {ReturnType<typeof marketingViewFor>} [view]
 */
function sectionReachCoefficient(reach, view = null) {
  if (!reach || reach.coefficient == null) return '';
  return `<section class="mkt-section" id="mkt-reach">
<h2>リーチ係数（${view ? escapeHtml(view.concurrentLabel) : '同接'} / コメンター比）</h2>
<p class="mkt-note">「現在の${view ? escapeHtml(view.concurrentLabel) : '同接'} ÷ 直近 5 分のユニークコメンター数」= 1 コメンターあたりの観戦者比率。</p>
<div class="mkt-kpi-grid"><div class="mkt-kpi"><span class="mkt-kpi__icon">📡</span><span class="mkt-kpi__val">${reach.coefficient.toFixed(2)}</span><span class="mkt-kpi__label">リーチ係数</span></div></div>
</section>`;
}


/**
 * サムネ img をユーザーページへのリンクで包む（数値 uid のときだけ）。
 * 匿名/ハッシュ系・maskShare はそのまま（リンクにしない）。
 * @param {string|undefined|null} userId
 * @param {string} innerHtml サムネ img/span の HTML
 * @param {boolean} [maskShare]
 * @returns {string}
 */
function wrapThumbWithProfileLink(userId, innerHtml, maskShare = false) {
  const uid = String(userId == null ? '' : userId).trim();
  if (maskShare || !/^\d{1,18}$/.test(uid)) return innerHtml;
  return (
    `<a href="https://www.nicovideo.jp/user/${encodeURIComponent(uid)}"` +
    ` target="_blank" rel="noopener noreferrer" class="nl-user-thumb-link">${innerHtml}</a>`
  );
}

/**
 * v0.1.1673: 広告の「気づいた時刻」章。公式の広告 API は人ごとの合計ptだけで、1回ごとの時刻が無い。
 *   拡張が約25〜30秒ごとに合計を見て、増えたのに気づいた時刻(誤差あり・開く前の分は不明)を人別に出す。
 *   結びつけは数値uid(記録=adObservationLog.js)。名前は広告ランキングの行から uid で引き、無ければ「ID n」。
 * @param {Record<string, any>|null|undefined} obs uid→{firstAt,firstTotal,lastAt,lastDelta,lastTotal,n}
 * @param {readonly any[]} adRows 広告ランキング行(name/userPageUrl/thumbnailUrl/contribution)
 * @param {boolean} maskShare
 * @param {any} [identiconResolver]
 */
function sectionAdObserved(obs, adRows, maskShare, identiconResolver = undefined) {
  if (!obs || typeof obs !== 'object') return '';
  const entries = Object.entries(obs).filter(([uid, e]) => /^\d+$/.test(uid) && e && Number(e.firstAt) > 0);
  if (!entries.length) return '';
  /** @type {Map<string, any>} */
  const rowByUid = new Map();
  for (const row of adRows || []) {
    const u = adRowUid(row);
    if (u && !rowByUid.has(u)) rowByUid.set(u, row);
  }
  // 最後に増えた時刻が新しい順→初検知の早い順。表示は最大15人(ほかは件数で)。
  entries.sort((a, b) => Number(b[1].lastAt || 0) - Number(a[1].lastAt || 0) || Number(a[1].firstAt) - Number(b[1].firstAt));
  const SHOW = 15;
  const items = entries
    .slice(0, SHOW)
    .map(([uid, e]) => {
      const row = rowByUid.get(uid);
      const rawLabel = marketingVisibleName(uid, row && String(row.name || '').trim() ? String(row.name).trim() : '');
      const nameHtml = maskShare ? escapeHtml(maskLabelForShare(rawLabel)) : buildUserProfileLinkedLabelHtml(uid, rawLabel);
      const thumbSrc = maskShare
        ? ''
        : resolveReportUserThumbSrc({ userId: uid, avatarUrl: row && row.thumbnailUrl ? String(row.thumbnailUrl) : '', identiconResolver });
      const thumbImg = thumbSrc
        ? `<img class="mkt-gift-thumb" src="${escapeHtml(thumbSrc)}" alt="" width="28" height="28" loading="lazy" decoding="async" referrerpolicy="no-referrer" ${faceOnErrorAttr(thumbSrc, uid)}>`
        : '<span class="mkt-gift-thumb mkt-gift-thumb--empty"></span>';
      const thumbCell = wrapThumbWithProfileLink(uid, thumbImg, maskShare);
      const last =
        Number(e.lastAt) > 0
          ? `最後に増えたのを検知 ${escapeHtml(giftMomentClock(Number(e.lastAt)))}・+${escapeHtml(formatEventRankingNumber(Number(e.lastDelta) || 0))}pt(増加を検知した回数 ${escapeHtml(String(Number(e.n) || 0))}回)`
          : '増えたのは未検知';
      return `<li class="mkt-ad-obs-item">${thumbCell}<span class="mkt-gm-sender">${nameHtml}</span><span class="mkt-ad-obs-text">初めて検知 ${escapeHtml(giftMomentClock(Number(e.firstAt)))}・そのとき ${escapeHtml(formatEventRankingNumber(Number(e.firstTotal) || 0))}pt ／ ${last}・いま ${escapeHtml(formatEventRankingNumber(Number(e.lastTotal) || 0))}pt</span></li>`;
    })
    .join('');
  const more = entries.length > SHOW ? `<p class="mkt-note">ほか ${entries.length - SHOW}社は載せていません。</p>` : '';
  return `<section class="mkt-section mkt-ad-observed"><h2>広告の気づいた時刻</h2>
<p class="mkt-note">公式の広告データは、人ごとの合計ptだけで、いつ入れたかの時刻はありません。この章の時刻は、拡張が約25〜30秒ごとに合計を見て、増えたのに気づいた時刻です(公式の時刻ではありません)。</p>
<ul class="mkt-ad-obs-list">${items}</ul>${more}
<p class="mkt-note">拡張が気づいた時刻です(最大約30秒の誤差があり、拡張を開く前に入った分は分かりません)。</p></section>`;
}

/** @param {number} ms */
function giftMomentClock(ms) {
  const d = jstParts(new Date(ms)); // 日本時間(ギフト投げ履歴の formatClockJst と同じ時刻)
  const p2 = (/** @type {number} */ n) => String(n).padStart(2, '0');
  return `${p2(d.hour)}:${p2(d.minute)}:${p2(d.second)}`;
}

/**
 * v0.1.1672: 「ギフトの瞬間」章。ギフトが飛んだ時刻の前5分・後5分のコメント件数と同接の差を、瞬間ごとのカードで出す。
 *   計算は giftMomentAnalytics.js(純関数)。ここは表示だけ。共有用に伏せるときは、実名・サムネ・話題語(本文由来)を出さない。
 * @param {ReturnType<typeof analyzeGiftMoments>|null} analysis
 * @param {string[]} nextLines
 * @param {boolean} maskShare
 * @param {any} [identiconResolver]
 * @param {{ concurrentLabel?: string, pointUnit?: string, giftWord?: string }|null} [view] ニコ生以外は言葉と単位をサービスに合わせる(2026-12-05 TikTok で「同接」「pt」が残っていた)
 */
function sectionGiftMoments(analysis, nextLines, maskShare, identiconResolver = undefined, view = null) {
  if (!analysis || analysis.hasHistory !== true) return '';
  const viewerWord = view && view.concurrentLabel ? view.concurrentLabel : '同接';
  // 視聴者の数が1つも取れていない配信では、全部「—」を並べず欄ごと出さない
  const showViewers = !view || Number(analysis.summary?.viewersN) > 0;
  const head = `<h2>ギフトの瞬間</h2>
<p class="mkt-note">ギフトが飛んだ時刻の前5分と後5分で、コメント${showViewers ? `と${escapeHtml(view ? viewerWord : '同時接続')}` : ''}がどう動いたかを並べます。</p>`;
  // 注記はニコ生の言葉(公式・同接)で書かれているので、他サービスではそのサービスの言葉に置き換える
  const noteWord = (/** @type {string} */ n) =>
    view ? n.replace('公式の公開時刻', 'サービスが公開した時刻').replace(/同接/g, viewerWord) : n;
  const notesHtml = analysis.notes.length
    ? `<ul class="mkt-gm-notes">${analysis.notes.map((n) => `<li>${escapeHtml(noteWord(n))}</li>`).join('')}</ul>`
    : '';
  if (!analysis.axisOk || analysis.moments.length === 0) {
    return `<section class="mkt-section mkt-gift-moments">${head}${notesHtml}</section>`;
  }
  const sm = analysis.summary;
  const summaryLine =
    sm.k != null && sm.medianDelta != null
      ? `ギフトの瞬間 ${analysis.moments.length}件のうち、前後の窓がそろう ${sm.n}件で、後5分のコメントが前5分より増えたのは ${sm.k}件(後−前の中央値 ${sm.medianDelta >= 0 ? '+' : ''}${sm.medianDelta}件)でした。`
      : `ギフトの瞬間は ${analysis.moments.length}件でした。`;
  const SHOW = 12;
  const cards = analysis.moments
    .slice(0, SHOW)
    .map((m) => {
      // v0.1.1908: 1つの瞬間に並べる送り主は先頭8件まで(連鎖で数百件並んで重かった)。残りは「ほか N件」。
      const GIFT_LINES_MAX = 8;
      const restGifts = m.gifts.length - GIFT_LINES_MAX;
      const giftLines = m.gifts
        .slice(0, GIFT_LINES_MAX)
        .map((g) => {
          const rawLabel = g.userId && /^\d+$/.test(g.userId) ? marketingVisibleName(g.userId, g.senderName) : g.senderName || '名無し';
          const nameHtml = maskShare
            ? escapeHtml(maskLabelForShare(rawLabel))
            : g.userId && /^\d+$/.test(g.userId)
              ? buildUserProfileLinkedLabelHtml(g.userId, rawLabel)
              : escapeHtml(rawLabel);
          const thumbSrc = maskShare
            ? ''
            : resolveReportUserThumbSrc({ userId: g.userId || '', avatarUrl: g.avatarUrl || '', identiconResolver });
          const thumbImg = thumbSrc
            ? `<img class="mkt-gift-thumb" src="${escapeHtml(thumbSrc)}" alt="" width="28" height="28" loading="lazy" decoding="async" referrerpolicy="no-referrer" ${faceOnErrorAttr(thumbSrc, g.userId)}>`
            : '<span class="mkt-gift-thumb mkt-gift-thumb--empty"></span>';
          const thumbCell = wrapThumbWithProfileLink(g.userId, thumbImg, maskShare);
          return `<li class="mkt-gm-gift">${thumbCell}<span class="mkt-gm-sender">${nameHtml}</span><span class="mkt-gm-item">${escapeHtml(giftLedgerItemLabel(g.itemName || '(名称未取得)', view))}</span><span class="mkt-gm-pt">${escapeHtml(giftAmountText(g.points, view))}</span></li>`;
        })
        .join('') +
        (restGifts > 0
          ? `<li class="mkt-gm-gift mkt-gm-gift--more">ほか ${restGifts}件(全部は「${escapeHtml(giftLedgerTitle(view))}」の表にあります)</li>`
          : '');
      const bC = m.before.comments;
      const aC = m.after.comments;
      const diff = aC - bC;
      const diffTxt = `${diff >= 0 ? '+' : ''}${diff}`;
      const viewers = !showViewers
        ? ''
        : m.viewers
        ? `<span class="mkt-gm-viewers">${escapeHtml(viewerWord)} ${escapeHtml(formatEventRankingNumber(m.viewers.before))}→${escapeHtml(formatEventRankingNumber(m.viewers.after))}(${m.viewers.diff >= 0 ? '+' : ''}${escapeHtml(formatEventRankingNumber(m.viewers.diff))}・${m.viewers.kind === 'official' ? '公式' : m.viewers.kind === 'estimated' ? '推定' : '公式/推定'})</span>`
        : `<span class="mkt-gm-viewers mkt-gm-viewers--none">${escapeHtml(viewerWord)} —</span>`;
      const topics = !maskShare && m.topics.length
        ? `<div class="mkt-gm-topics">この10分に多かった話題: ${m.topics.map((t) => escapeHtml(t)).join('・')}</div>`
        : '';
      const badges = [
        m.chain ? '<span class="mkt-gm-badge">連鎖</span>' : '',
        m.fullWindow ? '' : '<span class="mkt-gm-badge mkt-gm-badge--warn">前後の記録が足りない</span>'
      ].join('');
      return `<div class="mkt-gm-card">
<div class="mkt-gm-time">${escapeHtml(giftMomentClock(m.startAt))}${m.chain ? `〜${escapeHtml(giftMomentClock(m.endAt))}` : ''} ${badges}</div>
<ul class="mkt-gm-gifts">${giftLines}</ul>
<div class="mkt-gm-delta">前5分 <strong>${bC}</strong>件 → 後5分 <strong>${aC}</strong>件(${escapeHtml(diffTxt)}) ${viewers}</div>
${topics}
</div>`;
    })
    .join('');
  const more = analysis.moments.length > SHOW ? `<p class="mkt-note">ほか ${analysis.moments.length - SHOW}件の瞬間は、「${escapeHtml(giftLedgerTitle(view))}」の表を見てください。</p>` : '';
  const nextHtml = nextLines.length
    ? `<div class="mkt-gm-next"><h3>次回に試すこと</h3><ul>${nextLines.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ul></div>`
    : '';
  return `<section class="mkt-section mkt-gift-moments">${head}<p class="mkt-gm-summary">${escapeHtml(summaryLine)}</p>
<div class="mkt-gm-cards">${cards}</div>${more}${notesHtml}${nextHtml}</section>`;
}

/**
 * @param {import('./giftMomentumAnalytics.js').GiftMomentumAnalysis} analysis
 * @param {boolean} maskShare
 * @param {((uid: string) => string) | undefined} [identiconResolver]
 * @param {ReturnType<typeof marketingViewFor>} [view]
 */
function sectionGiftMomentum(analysis, maskShare, identiconResolver = undefined, view = null) {
  const unitHeading = view?.pointColumn || 'pt';
  if (!analysis || analysis.hasSignals !== true) return '';
  const cards = [
    {
      label: '送り主',
      value: `${analysis.totals.senderCount}名`,
      hint: view ? 'このPCの記録に残った人数' : 'ギフト・履歴・ランキングから見えた人数'
    },
    {
      label: view ? '合計' : '代表pt',
      value:
        analysis.totals.totalPoints > 0
          ? giftAmountText(analysis.totals.totalPoints, view)
          : '—',
      // 単位は数のほうに付く(「600 Bits」)。YouTube だけは円にそろえた推定なので列名「円換算（推定）」を残す
      hint: view ? (view.pointEstimate ? unitHeading : 'このPCの記録に残った合計') : '重複を避けるため送り主別の最大値を採用'
    },
    // ニコ生以外は公式の累計が取れないので出さない
    ...(view ? [] : [{
      label: '公式ギフト累計',
      value:
        analysis.totals.officialGiftPoints > 0
          ? `${formatEventRankingNumber(analysis.totals.officialGiftPoints)}pt`
          : '未取得',
      hint: '番組のページに出ている合計'
    }]),
    {
      label: '時刻つきギフト',
      value: `${analysis.totals.exactEventCount}件`,
      hint:
        analysis.totals.approxEventCount > 0
          ? `近似時刻 ${analysis.totals.approxEventCount}件も参照`
          : '配信中にこのPCへ届いた分'
    }
  ];
  const cardHtml = cards
    .map(
      (c) => `<div class="mkt-gift-card">
<span class="mkt-gift-card__label">${escapeHtml(c.label)}</span>
<strong class="mkt-gift-card__value">${escapeHtml(c.value)}</strong>
<span class="mkt-gift-card__hint">${escapeHtml(c.hint)}</span>
</div>`
    )
    .join('');

  // 共有用に伏せるとき、「〇〇 さんに寄った」の名前も伏せる(表の名前と同じ伏せ字)
  const topSenderLabel = maskShare ? String(analysis.senderRows?.[0]?.label || '').trim() : '';
  const insightLines = topSenderLabel
    ? analysis.insightLines.map((line) => line.split(`${topSenderLabel} さん`).join(`${maskLabelForShare(topSenderLabel)} さん`))
    : analysis.insightLines;
  const insightHtml = insightLines.length
    ? `<ul class="mkt-insight-list">${insightLines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>`
    : '<p class="mkt-note">ギフトの傾向はまだ薄めです。コメントの山や同接推移とあわせて見てください。</p>';

  const senderRows = analysis.senderRows
    .slice(0, 10)
    .map((row, i) => {
      const rawLabel = row.userId && /^\d+$/.test(row.userId)
        ? marketingVisibleName(row.userId, row.label)
        : row.label;
      const nameHtml = maskShare
        ? escapeHtml(maskLabelForShare(rawLabel))
        : row.userId && /^\d+$/.test(row.userId)
          ? buildUserProfileLinkedLabelHtml(row.userId, rawLabel)
          : escapeHtml(rawLabel);
      const points = row.totalPoints > 0 ? giftAmountText(row.totalPoints, view) : '—';
      const rank = row.rank != null ? `<span class="mkt-gift-rank">貢献度${row.rank}位</span>` : '';
      const thumbSrc = maskShare
        ? ''
        : resolveReportUserThumbSrc({
            userId: row.userId || '',
            avatarUrl: '',
            identiconResolver
          });
      const thumbImg = thumbSrc
        ? `<img class="mkt-gift-thumb" src="${escapeHtml(thumbSrc)}" alt="" width="28" height="28" loading="lazy" decoding="async" referrerpolicy="no-referrer" ${faceOnErrorAttr(thumbSrc, row.userId)}>`
        : '<span class="mkt-gift-thumb mkt-gift-thumb--empty"></span>';
      const thumbCell = wrapThumbWithProfileLink(row.userId, thumbImg, maskShare);
      return `<tr>
<td data-label="#">${i + 1}</td>
<td data-label="サムネ">${thumbCell}</td>
<td data-label="送り主" class="mkt-gift-sender">${nameHtml}${rank}</td>
<td data-label="タイプ"><span class="mkt-gift-type">${escapeHtml(row.typeLabel)}</span></td>
<td data-label="${escapeHtml(unitHeading)}" class="mkt-num">${escapeHtml(points)}</td>
<td data-label="投げ">${row.throwCount || '—'}</td>
<td data-label="コメント">${row.commentCount}</td>
<td data-label="根拠" class="mkt-gift-evidence">${escapeHtml(row.evidence)}</td>
</tr>`;
    })
    .join('');
  const senderTable = senderRows
    ? `<div class="mkt-table-scroll"><table class="mkt-rank mkt-gift-table">
<thead><tr><th>#</th><th>${escapeHtml(mktFaceWord())}</th><th>送り主</th><th>タイプ</th><th>${escapeHtml(unitHeading)}</th><th>投げ</th><th>コメント</th><th>根拠</th></tr></thead>
<tbody>${senderRows}</tbody>
</table></div>`
    : '<p class="mkt-note">送り主別の行はまだ作れません。</p>';

  const timingHtml = analysis.timingWindows.length
    ? `<div class="mkt-gift-window-grid">${analysis.timingWindows
        .map((w) => {
          const points =
            w.totalPoints > 0 ? giftAmountText(w.totalPoints, view) : '—';
          const words = w.topWords.length
            ? w.topWords.map((word) => `<span class="mkt-gift-word">${escapeHtml(word)}</span>`).join('')
            : '<span class="mkt-gift-word mkt-gift-word--muted">目立つ語は少なめ</span>';
          const source =
            w.source === 'exact' ? '時刻: 配信中に受信' : '時刻: 目安';
          return `<article class="mkt-gift-window">
<div class="mkt-gift-window__head">
<strong>${escapeHtml(w.label)}</strong>
<span>${escapeHtml(w.flowLabel)}</span>
</div>
<dl class="mkt-gift-window__stats">
<div><dt>ギフト</dt><dd>${w.giftCount}件 / ${escapeHtml(points)}</dd></div>
<div><dt>送り主</dt><dd>${w.senderCount}名</dd></div>
<div><dt>前後コメント</dt><dd>前 ${w.beforeCommentCount} / 後 ${w.afterCommentCount}</dd></div>
</dl>
<p class="mkt-gift-window__sample">代表: ${escapeHtml(maskShare ? ([maskLabelForShare(w.sampleGiftSender || ''), giftLedgerItemLabel(w.sampleGiftItem, view)].filter(Boolean).join(' / ') || 'ギフト') : view ? [w.sampleGiftSender, giftLedgerItemLabel(w.sampleGiftItem, view)].filter(Boolean).join(' / ') || w.sampleGiftLabel : w.sampleGiftLabel)}</p>
<div class="mkt-gift-words">${words}</div>
<p class="mkt-gift-window__source">${escapeHtml(source)}</p>
</article>`;
        })
        .join('')}</div>`
    : '<p class="mkt-note">時刻つきのギフトが少ないため、タイミング分析は省略しています。</p>';

  const notes = !view && analysis.dataNotes.length
    ? `<ul class="mkt-gift-notes">${analysis.dataNotes.map((note) => `<li>${escapeHtml(note)}</li>`).join('')}</ul>`
    : '';

  return `<section class="mkt-section mkt-section--gift-deep" id="mkt-gift-deep">
<h2>ギフト深掘り（誰が・いつ・どんな流れで）</h2>
<p class="mkt-note">${view ? escapeHtml(`手元に残った${view.giftWord}をまとめ、送り主`) : '手元に残ったギフト・公式履歴・貢献度ランキングをまとめ、送り主'}のタイプとギフトが飛んだ前後のコメント量を見ます。</p>
<div class="mkt-gift-card-grid">${cardHtml}</div>
${insightHtml}
<h3 class="mkt-subhead">たくさんギフトが飛ぶ人の傾向</h3>
${senderTable}
<h3 class="mkt-subhead">ギフトが飛んだタイミング</h3>
${timingHtml}
${notes}
</section>`;
}

/**
 * @param {import('./marketingGiftThrowLedger.js').MarketingGiftSenderAggregateRow[]} aggregates
 * @param {boolean} maskShare
 * @param {((uid: string) => string) | undefined} [identiconResolver]
 * @param {ReturnType<typeof marketingViewFor>} [view]
 */
function giftLedgerSenderBarChartHtml(aggregates, maskShare, identiconResolver = undefined, view = null) {
  if (!Array.isArray(aggregates) || !aggregates.length) return '';
  const max = maxOfList(aggregates.map((s) => s.totalPoints));
  const rows = aggregates
    .slice(0, 12)
    .map((s) => {
      const w = Math.round((s.totalPoints / max) * 100);
      const idCells = giftLedgerUserIdentityCells(s, maskShare, identiconResolver);
      const uid = String(s.userId || '').trim();
      const subParts = [
        // 共有用に伏せるときは ID も出さない(アカウントの列と同じ)
        !maskShare && uid && /^\d{1,18}$/.test(uid) ? `ID ${uid}` : '',
        `${s.throwCount}投`
      ].filter(Boolean);
      const sub = subParts.length
        ? `<span class="mkt-gift-chart__sub">${escapeHtml(subParts.join(' · '))}</span>`
        : '';
      return `<tr>
<th class="mkt-gift-chart__label"><div class="mkt-gift-chart__identity">${idCells.thumbCell}<span class="mkt-gift-chart__name">${idCells.accountHtml}${sub}</span></div></th>
<td><div class="mkt-bar"><span class="mkt-bar__fill" style="width:${w}%;background:#f59e0b"></span></div></td>
<td class="mkt-num">${escapeHtml(giftAmountText(s.totalPoints, view))}</td>
</tr>`;
    })
    .join('');
  return `<div class="mkt-chart-wrap mkt-gift-chart">
<table class="mkt-rank mkt-gift-chart-table mkt-gift-chart-table--sender">
<thead><tr><th>アカウント</th><th>グラフ</th><th>合計</th></tr></thead>
<tbody>${rows}</tbody>
</table></div>`;
}

/**
 * @param {string} thumbnailUrl
 * @param {boolean} maskShare
 * @param {number} [size]
 */
function giftLedgerItemThumbHtml(thumbnailUrl, maskShare, size = 28) {
  const src = maskShare ? '' : String(thumbnailUrl || '').trim();
  if (src) {
    return `<img class="mkt-gift-ledger-item__thumb" src="${escapeHtml(src)}" alt="" width="${size}" height="${size}" loading="lazy" decoding="async" referrerpolicy="no-referrer" ${MARKETING_ITEM_ONERROR_ATTR}>`;
  }
  return `<span class="mkt-gift-ledger-item__thumb mkt-gift-ledger-item__thumb--empty" style="width:${size}px;height:${size}px"></span>`;
}

/**
 * @param {import('./marketingGiftThrowLedger.js').MarketingGiftItemAggregateRow[]} aggregates
 * @param {boolean} maskShare
 * @param {ReturnType<typeof marketingViewFor>} [view]
 */
function giftLedgerItemBarChartHtml(aggregates, maskShare, view = null) {
  if (!Array.isArray(aggregates) || !aggregates.length) return '';
  const max = maxOfList(aggregates.map((it) => it.points));
  const rows = aggregates
    .slice(0, 12)
    .map((it) => {
      const w = Math.round((it.points / max) * 100);
      const thumb = giftLedgerItemThumbHtml(it.thumbnailUrl, maskShare, 28);
      // ニコ生以外は一覧と同じ名前・数の書き方(giftCountText)。ニコ生は今まで通り
      const label = view ? giftLedgerItemLabel(it.itemName, view) : it.itemName;
      const countText = view ? giftCountText(label, it.count, it.throwCount) : `×${formatEventRankingNumber(it.count)}`;
      return `<tr>
<th class="mkt-gift-chart__label"><div class="mkt-gift-chart__identity">${thumb}<span class="mkt-gift-chart__name"><span class="mkt-gift-chart__item-name">${escapeHtml(label)}</span><span class="mkt-gift-chart__sub">${escapeHtml(countText)}</span></span></div></th>
<td><div class="mkt-bar"><span class="mkt-bar__fill" style="width:${w}%;background:#fb923c"></span></div></td>
<td class="mkt-num">${escapeHtml(giftAmountText(it.points, view))}</td>
</tr>`;
    })
    .join('');
  return `<div class="mkt-chart-wrap mkt-gift-chart">
<table class="mkt-rank mkt-gift-chart-table mkt-gift-chart-table--item">
<thead><tr><th>アイテム</th><th>グラフ</th><th>合計</th></tr></thead>
<tbody>${rows}</tbody>
</table></div>`;
}

/**
 * ギフト投げ履歴: 送り主のサムネ・アカウント名・ID（他マーケ表と同じ列ルール）。
 * @param {{ userId?: string, senderLabel?: string, senderAvatarUrl?: string }} identity
 * @param {boolean} maskShare
 * @param {((uid: string) => string) | undefined} [identiconResolver]
 */
function giftLedgerUserIdentityCells(identity, maskShare, identiconResolver = undefined) {
  const uid = String(identity.userId || '').trim();
  const rawLabel =
    uid && /^\d{1,18}$/.test(uid)
      ? marketingVisibleName(uid, identity.senderLabel || '')
      : String(identity.senderLabel || '').trim() || '（不明）';
  const accountHtml = maskShare
    ? escapeHtml(maskLabelForShare(rawLabel))
    : (uid && /^\d{1,18}$/.test(uid)
      ? buildUserProfileLinkedLabelHtml(uid, rawLabel)
      : escapeHtml(rawLabel)) + mktInfluenceChipHtml(uid);
  const thumbSrc = maskShare
    ? ''
    : resolveReportUserThumbSrc({
        userId: uid,
        avatarUrl: String(identity.senderAvatarUrl || '').trim(),
        identiconResolver
      });
  const thumbInner = thumbSrc
    ? `<img class="mkt-gift-thumb" src="${escapeHtml(thumbSrc)}" alt="" width="28" height="28" loading="lazy" decoding="async" referrerpolicy="no-referrer" ${faceOnErrorAttr(thumbSrc, uid)}>`
    : '<span class="mkt-gift-thumb mkt-gift-thumb--empty"></span>';
  const thumbCell = wrapThumbWithProfileLink(uid, thumbInner, maskShare);
  const idInner =
    maskShare || !uid || isNameOnlyPersonKey(uid)
      ? '—'
      : /^\d{1,18}$/.test(uid)
        ? buildUserProfileLinkedLabelHtml(uid, uid)
        : escapeHtml(visiblePersonId(uid) || '—');
  const idHtml = `<span class="mkt-mono">${idInner}</span>`;
  return { thumbCell, accountHtml, idHtml };
}

/**
 * @param {import('./marketingGiftThrowLedger.js').MarketingGiftThrowLedger} ledger
 * @param {boolean} maskShare
 * @param {((uid: string) => string) | undefined} [identiconResolver]
 * @param {ReturnType<typeof marketingViewFor>} [view]
 */
function sectionGiftThrowLedger(ledger, maskShare, identiconResolver = undefined, view = null) {
  const unit = view && view.pointColumn ? view.pointColumn : 'pt';
  if (!ledger || (!ledger.rows.length && !ledger.itemAggregates.length)) {
    return `<section class="mkt-section mkt-section--gift-ledger" id="mkt-gift-ledger">
<h2>${view && view.giftWord ? escapeHtml(`${view.giftWord}の履歴`) : 'ギフト投げ履歴（誰が・何を・いくら）'}</h2>
<p class="mkt-note">${escapeHtml(view ? (view.hideGift ? '' : `このPCの記録に、${view.giftWord}はまだありません。`) : (ledger?.sourceNotes?.[0] || 'ギフトの履歴がありません。配信ページを開いた状態で、もう一度書き出してください。'))}</p>
</section>`;
  }

  const summaryBits = [
    ledger.totalThrows > 0 ? `投げ ${formatEventRankingNumber(ledger.totalThrows)} 件` : '',
    ledger.totalPoints > 0 ? `合計 ${giftAmountText(ledger.totalPoints, view)}` : '',
    ledger.uniqueSenders > 0
      ? `送り主 ${formatEventRankingNumber(ledger.uniqueSenders)} 名`
      : ''
  ].filter(Boolean);

  // 棒グラフは額の比べ。金額の出ない応援(メンバー加入など)は下の表に出す
  const senderChartHtml = giftLedgerSenderBarChartHtml(
    (ledger.senderAggregates || []).filter((r) => r.totalPoints > 0),
    maskShare,
    identiconResolver,
    view
  );
  const itemChartHtml = giftLedgerItemBarChartHtml((ledger.itemAggregates || []).filter((r) => r.points > 0), maskShare, view);

  const senderRows = (ledger.senderAggregates || [])
    .map((row, i) => {
      const idCells = giftLedgerUserIdentityCells(row, maskShare, identiconResolver);
      const itemsHtml = (row.items || [])
        .map((it) => {
          const itemThumb = giftLedgerItemThumbHtml(it.thumbnailUrl, maskShare, 24);
          return `<li class="mkt-gift-sender-item">${itemThumb}<span class="mkt-gift-sender-item__name">${escapeHtml(giftLedgerItemLabel(it.itemName, view))}</span> <strong>${view ? escapeHtml(giftTimesText(it.throwCount)) : `×${it.throwCount}`}</strong> <span class="mkt-gift-sender-item__pt">${escapeHtml(giftAmountCell(it.totalPoints, view))}</span></li>`;
        })
        .join('');
      return `<tr>
<td data-label="#">${i + 1}</td>
<td data-label="サムネ">${idCells.thumbCell}</td>
<td data-label="アカウント" class="mkt-gift-sender">${idCells.accountHtml}</td>
<td data-label="ID">${idCells.idHtml}</td>
<td data-label="投げたアイテム"><ul class="mkt-gift-sender-items">${itemsHtml}</ul></td>
<td data-label="回数" class="mkt-num">${escapeHtml(formatEventRankingNumber(row.throwCount))}</td>
<td data-label="合計${escapeHtml(unit)}" class="mkt-num">${escapeHtml(giftAmountCell(row.totalPoints, view))}</td>
</tr>`;
    })
    .join('');

  const senderSection =
    senderRows.length > 0
      ? `<h3 class="mkt-subhead">送り主別（誰が・何を・合計いくら）</h3>
<p class="mkt-note">${view ? escapeHtml(`送り主ごとに、よく投げた${view.giftWord}と回数・${unit}をまとめています。${view.anonLabel ? `${view.anonLabel}のギフトは「名無し」にまとまることがあります。` : ''}`) : '送り主ごとに、よく投げたアイテムと回数・pt をまとめています。ニコ生の匿名ギフトは「名無し」にまとまることがあります。'}</p>
<p class="mkt-spec-note">※ 表示名・${escapeHtml(mktFaceWord(view))}は取得時点のもの。${view ? '' : '数値 ID はクリックでユーザーページへ移動します。'}</p>
${ledger.uniqueSenders > ledger.senderAggregates.length ? `<p class="mkt-note">表示は合計の多い順に ${ledger.senderAggregates.length} 名まで（全 ${formatEventRankingNumber(ledger.uniqueSenders)} 名）。</p>
` : ''}<div class="mkt-table-scroll"><table class="mkt-rank mkt-gift-sender-table">
<thead><tr><th>#</th><th>${escapeHtml(mktFaceWord(view))}</th><th>アカウント</th><th>ID</th><th>投げたアイテム</th><th>回数</th><th>合計${escapeHtml(unit)}</th></tr></thead>
<tbody>${senderRows}</tbody>
</table></div>`
      : '';

  const itemChips = ledger.itemAggregates.length
    ? `<div class="mkt-gift-ledger-items">${ledger.itemAggregates
        .map((row) => {
          const thumb = row.thumbnailUrl
            ? `<img class="mkt-gift-ledger-item__thumb" src="${escapeHtml(row.thumbnailUrl)}" alt="" width="32" height="32" loading="lazy" decoding="async" referrerpolicy="no-referrer" ${MARKETING_ITEM_ONERROR_ATTR}>`
            : '<span class="mkt-gift-ledger-item__thumb mkt-gift-ledger-item__thumb--empty"></span>';
          const ptNote =
            row.points > 0 ? ` / ${escapeHtml(giftAmountText(row.points, view))}` : '';
          const label = giftLedgerItemLabel(row.itemName, view);
          // ニコ生以外: 「×N」は個数、名前に個数が入るものは「N回」(giftCountText)。名前との間の空白は、写したときに数が名前にくっつかないため
          return `<span class="mkt-gift-ledger-item">${thumb}<span class="mkt-gift-ledger-item__name">${escapeHtml(label)}</span>${view ? ` <strong>${escapeHtml(giftCountText(label, row.count, row.throwCount))}</strong>` : `<strong>×${row.count}</strong>`}${ptNote}</span>`;
        })
        .join('')}</div>`
    : '';

  const tableRows = ledger.rows
    .map((row, i) => {
      const idCells = giftLedgerUserIdentityCells(row, maskShare, identiconResolver);
      const itemThumbSrc = maskShare ? '' : String(row.thumbnailUrl || '').trim();
      const itemThumbInner = itemThumbSrc
        ? `<img class="mkt-gift-ledger-row__thumb" src="${escapeHtml(itemThumbSrc)}" alt="" width="28" height="28" loading="lazy" decoding="async" referrerpolicy="no-referrer" ${MARKETING_ITEM_ONERROR_ATTR}>`
        : '<span class="mkt-gift-ledger-row__thumb mkt-gift-ledger-row__thumb--empty"></span>';
      const points = giftAmountCell(row.points, view);
      return `<tr>
<td data-label="#">${i + 1}</td>
<td data-label="時刻" class="mkt-gift-ledger-time">${escapeHtml(row.timeLabel)}</td>
<td data-label="アイテム" class="mkt-gift-ledger-itemcell">${itemThumbInner}<span>${escapeHtml(giftLedgerItemLabel(row.itemName, view))}</span></td>
<td data-label="サムネ">${idCells.thumbCell}</td>
<td data-label="アカウント" class="mkt-gift-sender">${idCells.accountHtml}</td>
<td data-label="ID">${idCells.idHtml}</td>
<td data-label="${escapeHtml(unit)}" class="mkt-num">${escapeHtml(points)}</td>${view ? '' : `
<td data-label="出典" class="mkt-gift-evidence">${escapeHtml(row.source)}</td>`}
</tr>`;
    })
    .join('');

  const truncateNote = ledger.truncated
    ? `<p class="mkt-note">表示は新しい順に ${ledger.rows.length} 件まで（全 ${formatEventRankingNumber(ledger.totalThrows)} 件）。</p>`
    : '';
  const notes = !view && ledger.sourceNotes.length
    ? `<ul class="mkt-gift-notes">${ledger.sourceNotes.map((n) => `<li>${escapeHtml(n)}</li>`).join('')}</ul>`
    : '';

  const chartsBlock =
    senderChartHtml || itemChartHtml
      ? `<div class="mkt-gift-ledger-charts">
${senderChartHtml ? `<div><h3 class="mkt-subhead">送り主別 ${escapeHtml(unit)}（グラフ）</h3>${senderChartHtml}</div>` : ''}
${itemChartHtml ? `<div><h3 class="mkt-subhead">アイテム別 ${escapeHtml(unit)}（グラフ）</h3>${itemChartHtml}</div>` : ''}
</div>`
      : '';

  return `<section class="mkt-section mkt-section--gift-ledger" id="mkt-gift-ledger">
<h2>${view && view.giftWord ? escapeHtml(`${view.giftWord}の履歴`) : 'ギフト投げ履歴（誰が・何を・いくら）'}</h2>
<p class="mkt-note">${view ? `${escapeHtml(`このPCの記録から、${view.giftWord}の送り主・内容・${unit}・時刻を一覧します。`)}${view.pointEstimate ? ' 円にそろえた列は推定です。' : ''}` : 'ニコ生の「この番組へのギフト履歴」に近い形で、送り主・アイテム・pt・時刻を一覧します。書き出すときに公式のギフト履歴をまとめて読みます。'}${summaryBits.length ? ` <strong>${escapeHtml(summaryBits.join(' / '))}</strong>` : ''}</p>
<p class="mkt-spec-note">${escapeHtml(MARKETING_GIFT_LEDGER_DISPLAY_RULE_NOTE)}${view ? escapeHtml(` ${GIFT_COUNT_WORDING_NOTE}`) : ''}</p>
${chartsBlock}
${senderSection}
${itemChips ? `<h3 class="mkt-subhead">アイテム別の投げ数</h3>${itemChips}` : ''}
<h3 class="mkt-subhead">投げ一覧（新しい順）</h3>
${truncateNote}
<div class="mkt-table-scroll"><table class="mkt-rank mkt-gift-ledger-table">
<thead><tr><th>#</th><th>時刻</th><th>アイテム</th><th>${escapeHtml(mktFaceWord(view))}</th><th>アカウント</th><th>ID</th><th>${escapeHtml(unit)}</th>${view ? '' : '<th>出典</th>'}</tr></thead>
<tbody>${tableRows}</tbody>
</table></div>
${notes}
</section>`;
}

/** 贈り物の一覧の章の名前 @param {ReturnType<typeof marketingViewFor>|{giftWord?: string}|null} [view] */
function giftLedgerTitle(view) {
  return view?.giftWord ? `${view.giftWord}の履歴` : 'ギフト投げ履歴';
}

/** @param {number} ms */
function formatShortClock(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return '—';
  return new Date(ms).toLocaleTimeString('ja-JP', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Tokyo'
  });
}

/**
 * v0.1.1668: 「参加者」として出す人数。userId のある人だけ(全件から数えた r.identifiedUsers)。
 *   従来の r.uniqueUsers は userId 空のコメントを 1 コメント=1 人と数えるので過大になる。ID 空は人に混ぜず【件数】で別に出す(§12.8)。
 *   古い形の report(identifiedUsers が無い)では従来の uniqueUsers にフォールバックする。
 * @param {MarketingReport} r
 * @returns {{ people: number, unattributed: number }}
 */
function resolveParticipantPeople(r) {
  const rr = /** @type {Record<string, any>} */ (r || {});
  const people = typeof rr.identifiedUsers === 'number' ? rr.identifiedUsers : Number(rr.uniqueUsers) || 0;
  const unattributed = Number(rr.unattributedComments) > 0 ? Math.floor(Number(rr.unattributedComments)) : 0;
  return { people, unattributed };
}

/**
 * @param {MarketingReport} r
 * @param {import('./audienceEngagementGap.js').AudienceEngagementGap} gap
 */
function resolveCommentParticipation(r, gap) {
  // 「コメントした人」のユニーク数は gap.uniqueCommenters(userId ベース・匿名 a:hash 含む)を
  //   正本にして、サマリと文章の人数を同じにする。gap が無い場合は r.identifiedUsers(同じ数え方・commentPerson.js)。
  // v0.1.1668: 重量時の gap は均等サンプル(2,500件)由来で過小になりうる。全件から数えた identifiedUsers(同じ userId ベース)と大きい方を取る。
  const uniqueCommenters =
    typeof gap?.uniqueCommenters === 'number'
      ? Math.max(gap.uniqueCommenters, resolveParticipantPeople(r).people)
      : resolveParticipantPeople(r).people;
  const totalVisitors = gap?.totalVisitors ?? 0;
  const commentParticipationPct =
    totalVisitors > 0 ? computeCommentParticipationPct(uniqueCommenters, totalVisitors) : 0;
  return { uniqueCommenters, totalVisitors, commentParticipationPct };
}

/**
 * 目次直下に置く必須 KPI：来場者数と「来場のうちコメントした人」。
 * @param {import('./audienceEngagementGap.js').AudienceEngagementGap} gap
 * @param {MarketingReport} r
 */
/**
 * @param {import('./audienceEngagementGap.js').AudienceEngagementGap} gap
 * @param {MarketingReport} r
 * @param {ReturnType<typeof resolveMarketingSupportParticipationCounts> & { giftParticipationPct?: number, adParticipationPct?: number }} [supportParticipation]
 */
function sectionAudienceParticipationLead(gap, r, supportParticipation) {
  return buildAudienceParticipationLeadSectionHtml(gap, r, { supportParticipation });
}

/**
 * @param {import('./audienceEngagementGap.js').AudienceEngagementGap} gap
 * @param {MarketingReport} r
 * @param {{
 *   sectionId?: string,
 *   extraSectionClass?: string,
 *   showDetailLink?: boolean,
 *   detailLinkHref?: string,
 *   searchData?: string,
 *   supportInputs?: { giftUsers?: unknown[], giftEvents?: unknown[], adContributionRanking?: unknown[], comments?: unknown[] },
 *   supportParticipation?: ReturnType<typeof resolveMarketingSupportParticipationCounts> & {
 *     giftParticipationPct?: number,
 *     adParticipationPct?: number
 *   }
 * }} [opts]
 * @returns {string}
 */
export function buildAudienceParticipationLeadSectionHtml(gap, r, opts = {}) {
  const participation = resolveCommentParticipation(r, gap);
  const { uniqueCommenters, totalVisitors, commentParticipationPct } = participation;
  const support =
    opts.supportParticipation ||
    resolveMarketingSupportParticipationCounts(
      /** @type {{ giftUsers?: unknown[], giftEvents?: unknown[], adContributionRanking?: unknown[], comments?: unknown[] }} */ (
        opts.supportInputs || {}
      )
    );
  const giftPct =
    totalVisitors > 0
      ? support.giftParticipationPct ??
        supportParticipationPctAgainstVisitors(gap, support).giftParticipationPct
      : 0;
  const adPct =
    totalVisitors > 0
      ? support.adParticipationPct ??
        supportParticipationPctAgainstVisitors(gap, support).adParticipationPct
      : 0;
  const uniqueGiftThrowers = Math.max(0, Math.floor(support.uniqueGiftThrowers || 0));
  const uniqueAdContributors = Math.max(0, Math.floor(support.uniqueAdContributors || 0));
  const level = gap?.level || 'unknown';
  const levelLabel =
    {
      unknown: '来場データ不足',
      healthy: '反応あり',
      quiet: 'やや静か',
      'silent-crowd': '静かな観客が多い'
    }[level] || '判定不可';

  // 記録した公式の来場が 0 人なら「0人」(未取得と分ける・resolveBroadcastVisitorCount)。参加率は 0 人では出せない
  const visitorsKnown = totalVisitors > 0 || gap?.visitorCountKnown === true;
  const visitorsValue = visitorsKnown ? `${formatEventRankingNumber(totalVisitors)}人` : '未取得';
  const visitorsHint =
    visitorsKnown
      ? '公式または配信中サンプルの累計来場'
      : '配信ページを開いたまま記録すると取得できます';

  const commentersValue = `${formatEventRankingNumber(uniqueCommenters)}人`;
  const commentersHint =
    totalVisitors > 0
      ? `来場の ${commentParticipationPct}% がコメント`
      : `手元記録の発言者数（来場者数が${visitorsValue}のため参加率は出せません）`;

  const headline =
    totalVisitors > 0
      ? `来場 ${formatEventRankingNumber(totalVisitors)} 人 — コメント ${formatEventRankingNumber(uniqueCommenters)}人（${commentParticipationPct}%）· ギフト ${formatEventRankingNumber(uniqueGiftThrowers)}人（${giftPct}%）· 広告 ${formatEventRankingNumber(uniqueAdContributors)}人（${adPct}%）`
      : `${formatEventRankingNumber(uniqueCommenters)} 人がコメント（来場者数は${visitorsValue}）· ギフト ${formatEventRankingNumber(uniqueGiftThrowers)}人 · 広告 ${formatEventRankingNumber(uniqueAdContributors)}人`;

  // 匿名の送り主も人数に入る(ポップアップのギフト一覧と同じ数え方)。内訳を添えて数の中身を見せる
  const anonGiftThrowers = Math.max(0, Math.floor(Number(support.anonymousGiftThrowers) || 0));
  const giftAnonNote = anonGiftThrowers > 0 ? `（うち匿名 ${formatEventRankingNumber(anonGiftThrowers)} 人）` : '';
  const giftHint =
    uniqueGiftThrowers > 0
      ? totalVisitors > 0
        ? `来場の ${giftPct}% がギフト（記録ベース）${giftAnonNote}`
        : `手元記録のギフト送り主${giftAnonNote}`
      : 'ギフト記録なし';
  const adHint =
    uniqueAdContributors > 0
      ? totalVisitors > 0
        ? `来場の ${adPct}% が広告（ランキング or 広告コメント）`
        : '手元記録の広告した人'
      : '広告ランキング未取得（配信ページで記録）';

  const insight =
    gap?.insightLines?.find((line) => line.includes('来場') && line.includes('コメント')) ||
    (totalVisitors > 0
      ? `100人あたりコメント ${gap?.commentsPer100Visitors ?? 0} 件 · 発言者 ${gap?.uniqueCommentersPer100Visitors ?? 0} 人`
      : '');

  const noteHtml =
    !visitorsKnown
      ? '<p class="mkt-spec-note">来場者数が取れていないため「来場 X 人中 Y 人がコメント」は表示できません。視聴ページを開いた状態で配信を記録し、再出力してください。</p>'
      : '';

  const sectionId = String(opts.sectionId || 'mkt-participation-lead').trim();
  const extraClass = String(opts.extraSectionClass || '').trim();
  const searchData = String(opts.searchData || '').trim();
  const sectionClass = extraClass
    ? `${extraClass} mkt-section mkt-section--participation-lead`
    : 'mkt-section mkt-section--participation-lead';
  const searchAttr = searchData
    ? ` data-search="${escapeAttr(searchData.toLowerCase())}"`
    : '';
  const detailFooter =
    opts.showDetailLink !== false
      ? `<p class="mkt-note mkt-note--legend"><a href="${escapeAttr(opts.detailLinkHref || '#mkt-audience-gap')}" class="mkt-toc__link">来場→コメント変換率</a> セクションで詳細（100人あたり・静かな時間帯）を見られます。</p>`
      : '';

  return `<section class="${escapeAttr(sectionClass)}" id="${escapeAttr(sectionId)}" aria-label="来場と応援参加"${searchAttr}>
<h2>来場と応援参加</h2>
<p class="mkt-note">来場者のうち、コメント・ギフト・広告のそれぞれに参加した人数を並べます。広告の「演出」ではなく、記録ベースの分析用指標です。</p>
${noteHtml}
<p class="mkt-participation-headline">${escapeHtml(headline)}</p>
<p class="mkt-audience-level mkt-audience-level--${escapeAttr(level)}">${escapeHtml(levelLabel)}</p>
<div class="mkt-participation-lead-grid mkt-participation-lead-grid--four">
<div class="mkt-participation-lead-card mkt-participation-lead-card--visitors">
<span class="mkt-participation-lead-card__label">来場者数</span>
<strong class="mkt-participation-lead-card__value">${escapeHtml(visitorsValue)}</strong>
<span class="mkt-participation-lead-card__hint">${escapeHtml(visitorsHint)}</span>
</div>
<div class="mkt-participation-lead-card mkt-participation-lead-card--commenters">
<span class="mkt-participation-lead-card__label">コメントした人</span>
<strong class="mkt-participation-lead-card__value">${escapeHtml(commentersValue)}</strong>
<span class="mkt-participation-lead-card__hint">${escapeHtml(commentersHint)}</span>
</div>
<div class="mkt-participation-lead-card mkt-participation-lead-card--gift">
<span class="mkt-participation-lead-card__label">アイテムを投げた人</span>
<strong class="mkt-participation-lead-card__value">${escapeHtml(`${formatEventRankingNumber(uniqueGiftThrowers)}人`)}</strong>
<span class="mkt-participation-lead-card__hint">${escapeHtml(giftHint)}</span>
</div>
<div class="mkt-participation-lead-card mkt-participation-lead-card--ad">
<span class="mkt-participation-lead-card__label">広告をした人</span>
<strong class="mkt-participation-lead-card__value">${escapeHtml(`${formatEventRankingNumber(uniqueAdContributors)}人`)}</strong>
<span class="mkt-participation-lead-card__hint">${escapeHtml(adHint)}</span>
</div>
</div>
${insight ? `<p class="mkt-participation-lead-insight">${escapeHtml(insight)}</p>` : ''}
${detailFooter}
</section>`;
}

/**
 * @param {import('./audienceEngagementGap.js').AudienceEngagementGap} gap
 * @param {MarketingReport} [report]
 */
function sectionAudienceEngagementGap(gap, report) {
  if (!gap || (gap.level === 'unknown' && gap.totalVisitors <= 0)) return '';
  const participation = report ? resolveCommentParticipation(report, gap) : null;
  const levelLabel = {
    unknown: '判定不可',
    healthy: '反応あり',
    quiet: 'やや静か',
    'silent-crowd': '静かな観客が多い'
  }[gap.level] || '判定不可';
  const cards = [
    {
      label: 'コメントした人',
      value:
        participation && participation.totalVisitors > 0
          ? `${formatEventRankingNumber(participation.uniqueCommenters)}人 / ${formatEventRankingNumber(participation.totalVisitors)}来場（${participation.commentParticipationPct}%）`
          : participation && participation.uniqueCommenters > 0
            ? `${formatEventRankingNumber(participation.uniqueCommenters)}人`
            : `${formatEventRankingNumber(Math.max(gap.uniqueCommenters, resolveParticipantPeople(/** @type {any} */ (report)).people))}人`,
      hint: '来場者のうち発言した人数と比率（必須指標）'
    },
    {
      label: '来場者数',
      value: gap.totalVisitors > 0 ? `${formatEventRankingNumber(gap.totalVisitors)}人` : '未取得',
      hint: '公式値またはサンプル最大値'
    },
    {
      label: 'コメント数',
      value: `${formatEventRankingNumber(gap.effectiveCommentCount)}件`,
      hint: `手元記録 ${formatEventRankingNumber(gap.recordedCommentCount)}件`
    },
    {
      label: '100人あたりコメント',
      value: `${gap.commentsPer100Visitors}件`,
      hint: '来場から発言への変換率'
    },
    {
      label: '100人あたり発言者',
      value: `${gap.uniqueCommentersPer100Visitors}人`,
      hint: '実際にコメントした人数'
    }
  ];
  const cardHtml = cards
    .map(
      (c) => `<div class="mkt-audience-card">
<span class="mkt-audience-card__label">${escapeHtml(c.label)}</span>
<strong class="mkt-audience-card__value">${escapeHtml(c.value)}</strong>
<span class="mkt-audience-card__hint">${escapeHtml(c.hint)}</span>
</div>`
    )
    .join('');
  const insights = gap.insightLines.length
    ? `<ul class="mkt-insight-list">${gap.insightLines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>`
    : '';
  const windows = gap.quietAudienceWindows.length
    ? `<div class="mkt-table-scroll"><table class="mkt-rank mkt-audience-window-table">
<thead><tr><th>時間</th><th>来場増</th><th>コメント増</th><th>新規来場100人あたり</th></tr></thead>
<tbody>${gap.quietAudienceWindows.map((w) => `<tr>
<td data-label="時間">${escapeHtml(`${formatShortClock(w.startAt)}〜${formatShortClock(w.endAt)}`)}</td>
<td data-label="来場増" class="mkt-num">+${formatEventRankingNumber(w.visitorDelta)}</td>
<td data-label="コメント増" class="mkt-num">+${formatEventRankingNumber(w.commentDelta)}</td>
<td data-label="100人あたり" class="mkt-num">${w.commentsPer100NewVisitors}件</td>
</tr>`).join('')}</tbody>
</table></div>`
    : '<p class="mkt-note">来場が増えたのにコメントが伸びにくい時間帯は目立ちません。</p>';
  return `<section class="mkt-section mkt-section--audience-gap" id="mkt-audience-gap">
<h2>来場→コメント変換率</h2>
<p class="mkt-note">「来場者数は多いけどコメントが少ない」状態を、公式コメント数・手元コメント・発言者数から見ます。</p>
<p class="mkt-audience-level mkt-audience-level--${escapeAttr(gap.level)}">${escapeHtml(levelLabel)}</p>
<div class="mkt-audience-card-grid">${cardHtml}</div>
${insights}
<h3 class="mkt-subhead">来場が増えたのに静かだった時間</h3>
${windows}
</section>`;
}

/** @param {unknown} value */
function positiveMarketingNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * @param {unknown} row
 * @returns {number}
 */
function pickMarketingPoint(row) {
  const r = /** @type {Record<string, unknown>} */ (row || {});
  return (
    positiveMarketingNumber(r.contribution) ||
    positiveMarketingNumber(r.totalContribution) ||
    positiveMarketingNumber(r.totalPoints) ||
    positiveMarketingNumber(r.point) ||
    positiveMarketingNumber(r.score)
  );
}

/**
 * @param {readonly unknown[]} rows
 * @returns {number}
 */
function sumMarketingPoints(rows) {
  return /** @type {number} */ (rows.reduce((sum, row) => /** @type {number} */ (sum) + pickMarketingPoint(row), 0));
}

/**
 * @param {unknown} value
 * @param {string} unit
 */
function marketingMetricLabel(value, unit = '') {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return '未取得';
  return `${formatEventRankingNumber(n)}${unit}`;
}

/** @param {unknown} value */
function marketingPctLabel(value) {
  const n = Number(value);
  return Number.isFinite(n) ? `${Math.round(n * 10) / 10}%` : '—';
}

/**
 * @param {unknown} row
 * @returns {{ name: string, point: number }}
 */
function pickGiftItemForMarketing(row) {
  const r = /** @type {Record<string, unknown>} */ (row || {});
  const name = String(r.itemName ?? r.giftName ?? r.name ?? r.title ?? '').trim();
  return {
    name,
    point: positiveMarketingNumber(r.point ?? r.totalPoints ?? r.contribution)
  };
}

/**
 * @param {readonly unknown[]} giftEvents
 * @param {readonly unknown[]} officialGiftHistory
 */
function buildMarketingGiftItemRows(giftEvents, officialGiftHistory) {
  /** @type {Map<string, { name: string, count: number, points: number }>} */
  const map = new Map();
  for (const raw of [...giftEvents, ...officialGiftHistory]) {
    const picked = pickGiftItemForMarketing(raw);
    if (!picked.name) continue;
    const key = picked.name.toLowerCase();
    const cur = map.get(key) || { name: picked.name, count: 0, points: 0 };
    cur.count += 1;
    cur.points += picked.point;
    map.set(key, cur);
  }
  return [...map.values()]
    .sort((a, b) => b.points - a.points || b.count - a.count || a.name.localeCompare(b.name, 'ja'))
    .slice(0, 5);
}

/**
 * @param {{
 *   report: MarketingReport,
 *   audienceGap: import('./audienceEngagementGap.js').AudienceEngagementGap,
 *   giftMomentum: import('./giftMomentumAnalytics.js').GiftMomentumAnalysis,
 *   supporterChikuran: ReturnType<typeof buildSupporterChikuranRows>,
 *   sessionSummaryRows: readonly unknown[],
 *   concurrentSeries?: import('./concurrentTimelineSeries.js').ConcurrentTimelineSeries,
 *   concurrentPeak: import('./concurrentPeakAnalysis.js').ConcurrentPeakAnalysis,
 *   pastBroadcasts: readonly unknown[],
 *   giftUsers: readonly unknown[],
 *   giftEvents: readonly unknown[],
 *   giftHistoryThrows: readonly unknown[],
 *   officialGiftHistory: readonly unknown[],
 *   giftContributionRanking: readonly unknown[],
 *   adContributionRanking: readonly unknown[],
 *   programStats: Record<string, unknown> | null,
 *   officialPoints: { adPoints: number|null, giftPoints: number|null },
 *   eventRanking: EventRankingReportModel | null | undefined
 * }} input
 */
function buildMarketingDataSummary(input) {
  const r = input.report;
  const programStats = input.programStats || {};
  // 来場は累計=見えた一番大きい値。watch ページの 0 は「まだ入っていない」、記録した公式の 0 は 0 人(HTML レポート・メディアキットと同じ resolveBroadcastVisitorCount)
  const resolvedVisitors = resolveBroadcastVisitorCount({
    watchPageCounts: [programStats.watchCount, programStats.viewerCount],
    recordedCounts: input.sessionSummaryRows.map(recordedVisitorCountOf)
  });
  const officialVisitors = resolvedVisitors ?? 0;
  const officialVisitorsLabel = resolvedVisitors == null ? '未取得' : `${formatEventRankingNumber(resolvedVisitors)}人`;
  // 公式コメント数も累計=見えた一番大きい値。watch ページの 0 は「まだ入っていない」、記録した公式の 0 は 0 件(resolveOfficialCommentCount.js)
  const resolvedOfficialComments = resolveBroadcastOfficialCommentCount({
    watchPageCounts: [programStats.commentCount],
    recordedCounts: input.sessionSummaryRows.map(recordedOfficialCommentCountOf)
  });
  const officialCommentsLabel = resolvedOfficialComments == null ? '未取得' : `${formatEventRankingNumber(resolvedOfficialComments)}件`;
  // 「公式番組統計」のギフト・「広告pt」はポップアップ・状態ページ・会場と同じ番組の pt(watch の値→無ければ NDGR・resolveOfficialPoints)。
  //   広告ランキングの「貢」の合計は別指標(ポップアップの広告ランキングも「一覧の「貢」合計」と分けて出す)。
  const officialGiftPoints = positiveMarketingNumber(input.officialPoints.giftPoints);
  const programAdPoints = input.officialPoints.adPoints;
  const adPointTotal = sumMarketingPoints(input.adContributionRanking);
  const adRankingSumLabel = `一覧の「貢」合計 ${input.adContributionRanking.length ? formatEventRankingNumber(adPointTotal) : '—'}（${input.adContributionRanking.length}件）`;
  const giftContributionPointTotal = sumMarketingPoints(input.giftContributionRanking);
  const availableSourceCount = [
    r.totalComments > 0,
    input.sessionSummaryRows.length > 0,
    Object.keys(programStats).length > 0,
    input.giftUsers.length > 0,
    input.giftEvents.length > 0,
    input.giftHistoryThrows.length > 0 || input.officialGiftHistory.length > 0,
    input.giftContributionRanking.length > 0,
    input.adContributionRanking.length > 0,
    Boolean(input.eventRanking),
    input.pastBroadcasts.length > 0
  ].filter(Boolean).length;

  const sourceRows = [
    {
      source: 'コメント本文',
      status: r.totalComments > 0 ? 'あり' : 'なし',
      value: `${formatEventRankingNumber(r.totalComments)}件 / ${formatEventRankingNumber(resolveParticipantPeople(r).people)}人`,
      detail: `CPM ${r.commentsPerMinute}、ピーク ${r.peakMinute}分 ${r.peakMinuteCount}件`
    },
    {
      source: '来場・公式コメント',
      status: resolvedVisitors != null || resolvedOfficialComments != null ? 'あり' : '未取得',
      value: `${officialVisitorsLabel} / ${officialCommentsLabel}`,
      detail: `時系列サンプル ${input.sessionSummaryRows.length}点`
    },
    {
      source: '公式番組統計',
      status: Object.keys(programStats).length ? 'あり' : '未取得',
      value: `ギフト ${marketingMetricLabel(officialGiftPoints, 'pt')}`,
      detail: '番組メニューの来場・コメント・ギフトの数'
    },
    {
      source: 'ギフト送信者・イベント',
      status: input.giftUsers.length || input.giftEvents.length ? 'あり' : '未取得',
      value: `${input.giftUsers.length}人 / ${input.giftEvents.length}件`,
      detail: `時刻つきギフト ${input.giftMomentum.totals.exactEventCount}件`
    },
    {
      source: 'ギフト履歴・貢献度',
      status:
        input.giftHistoryThrows.length ||
        input.officialGiftHistory.length ||
        input.giftContributionRanking.length
          ? 'あり'
          : '未取得',
      value: `${input.giftHistoryThrows.length}人 / ${input.giftContributionRanking.length}行`,
      detail: `代表pt ${marketingMetricLabel(Math.max(input.giftMomentum.totals.totalPoints, giftContributionPointTotal), 'pt')}`
    },
    {
      source: 'ニコニ広告',
      status: input.adContributionRanking.length || programAdPoints ? 'あり' : '未取得',
      value: `広告 ${marketingMetricLabel(programAdPoints, 'pt')} / ${adRankingSumLabel}`,
      detail: '広告ランキングはギフトとは別の応援シグナル'
    },
    {
      source: '応援者ちくらんβ',
      status: input.supporterChikuran.rows.length ? 'あり' : '少なめ',
      value: `${input.supporterChikuran.totals.supporterCount}名`,
      detail: `匿名応援 ${input.supporterChikuran.totals.anonymousIncluded ? 'あり' : 'なし'}`
    },
    {
      source: '過去配信',
      status: input.pastBroadcasts.length ? 'あり' : '未取得',
      value: `${input.pastBroadcasts.length}枠`,
      detail: '常連・比較・成長メーターに利用'
    },
    {
      source: 'イベント順位',
      status: input.eventRanking ? 'あり' : '未取得',
      value: input.eventRanking?.rows?.length
        ? `${input.eventRanking.rows.length}行`
        : input.eventRanking?.self?.rank
          ? `${input.eventRanking.self.rank}位`
          : '未取得',
      detail: input.eventRanking?.eventName || 'イベント情報なし'
    }
  ];

  const participationUnique = Math.max(input.audienceGap.uniqueCommenters, resolveParticipantPeople(r).people);
  const participationVisitors = input.audienceGap.totalVisitors || officialVisitors;
  const participationPct =
    participationVisitors > 0
      ? computeCommentParticipationPct(participationUnique, participationVisitors)
      : 0;

  const matrixRows = [
    {
      area: '集客',
      main:
        participationVisitors > 0
          ? `来場 ${formatEventRankingNumber(participationVisitors)}人中 ${formatEventRankingNumber(participationUnique)}人がコメント（${participationPct}%）`
          : `来場 ${officialVisitorsLabel}`,
      sub: `100人あたりコメント ${input.audienceGap.commentsPer100Visitors}件`,
      reading: input.audienceGap.level === 'silent-crowd' ? '来場はあるが発言転換が弱い' : '来場から発言への流れを見る'
    },
    {
      area: '反応',
      main: `${formatEventRankingNumber(r.totalComments)}件 / ${formatEventRankingNumber(resolveParticipantPeople(r).people)}人`,
      sub: `CPM ${r.commentsPerMinute}、最長間隔 ${formatSilenceMs(r.maxSilenceGapMs)}`,
      reading: `ピークは ${r.peakMinute}分目 ${r.peakMinuteCount}件`
    },
    {
      area: 'コミュニティ',
      main: `ヘビー ${r.segmentCounts.heavy}人 / 中間 ${r.segmentCounts.mid}人`,
      sub: `一見 ${r.segmentCounts.once}人、184 ${marketingPctLabel(r.is184.pctOfKnown)}`,
      reading: '常連・一見・匿名の混ざり具合'
    },
    {
      area: '継続',
      main: r.quarterEngagement?.skippedShortSpan
        ? '判定なし'
        : `冒頭 ${r.quarterEngagement.uniqueCommentersFirstQuarter}人 / 終盤 ${r.quarterEngagement.uniqueCommentersLastQuarter}人`,
      sub: r.quarterEngagement?.skippedShortSpan
        ? '記録時間が短め'
        : `両方にいた人 ${r.quarterEngagement.uniqueCommentersBothQuarters}人`,
      reading: '最後まで残った応援の厚み'
    },
    {
      area: '支援',
      main: `送り主 ${input.giftMomentum.totals.senderCount}名 / 応援者候補 ${input.supporterChikuran.totals.supporterCount}名`,
      sub: `ギフト ${marketingMetricLabel(input.giftMomentum.totals.totalPoints, 'pt')}、広告 ${marketingMetricLabel(programAdPoints, 'pt')}`,
      reading: 'コメント以外の応援量'
    },
    {
      area: '本文素材',
      main: `平均 ${r.textStats.avgChars}字 / 中央 ${r.textStats.medianChars}字`,
      sub: `URL ${marketingPctLabel(r.textStats.pctWithUrl)}、絵文字 ${marketingPctLabel(r.textStats.pctWithEmoji)}`,
      reading: '切り抜き・告知・話題抽出の素材感'
    },
    {
      area: 'データ厚み',
      main: `${availableSourceCount}/10 種類`,
      sub: `過去 ${input.pastBroadcasts.length}枠、サンプル ${input.sessionSummaryRows.length}点`,
      reading: '多いほど判断材料が増える'
    }
  ];

  const giftItemRows = buildMarketingGiftItemRows(
    input.giftEvents,
    input.officialGiftHistory
  );
  // v0.1.1892: 同接(同時に見ている人数)のピークと平均。同接推移カーブと同じ時系列から出す。
  //   YouTube には延べの来場者数が無く、同接だけが取れる(「同接2万なのにサマリに無い」2026-11-05 りんく)。
  const concurrentPoints = input.concurrentSeries?.points || [];
  const concurrentAvg = concurrentPoints.length
    ? Math.round(concurrentPoints.reduce((/** @type {number} */ a, /** @type {{ value: number }} */ p) => a + p.value, 0) / concurrentPoints.length)
    : 0;
  const concurrentKind =
    input.concurrentSeries?.source === 'official' ? '公式' : input.concurrentSeries?.source === 'estimated' ? '推定' : '公式/推定';
  const concurrentCard = {
    label: '最大同接',
    value: concurrentPoints.length && input.concurrentPeak.peakValue > 0
      ? `${formatEventRankingNumber(input.concurrentPeak.peakValue)}人`
      : '未取得',
    hint: concurrentPoints.length
      ? `平均 ${formatEventRankingNumber(concurrentAvg)}人 · ${concurrentKind} · ${concurrentPoints.length}点`
      : '同時に見ていた人数(パネルか会場を開いている間に記録)'
  };
  const cards = [
    concurrentCard,
    {
      label: 'コメントした人',
      value:
        participationVisitors > 0
          ? `${formatEventRankingNumber(participationUnique)}人 / ${formatEventRankingNumber(participationVisitors)}来場（${participationPct}%）`
          : `${formatEventRankingNumber(participationUnique)}人`,
      hint: '来場者のうち発言した人数（必須）'
    },
    {
      label: '観測ソース',
      value: `${availableSourceCount}/10`,
      hint: 'このHTMLに入ったデータ種類'
    },
    {
      label: '来場→発言',
      value: input.audienceGap.totalVisitors > 0
        ? `${input.audienceGap.commentsPer100Visitors}件/100人`
        : '未取得',
      hint: `発言者 ${input.audienceGap.uniqueCommentersPer100Visitors}人/100人`
    },
    {
      label: '応援者候補',
      value: `${input.supporterChikuran.totals.supporterCount}名`,
      hint: 'コメント・ギフト・広告の合算'
    },
    {
      label: 'ギフト代表pt',
      value: marketingMetricLabel(input.giftMomentum.totals.totalPoints, 'pt'),
      hint: `${input.giftMomentum.totals.senderCount}名 / ${input.giftMomentum.totals.throwCount}投`
    },
    {
      label: '広告pt',
      value: marketingMetricLabel(programAdPoints, 'pt'),
      hint: adRankingSumLabel
    },
    {
      label: '過去比較素材',
      value: `${input.pastBroadcasts.length}枠`,
      hint: '常連・成長・波形比較'
    }
  ];

  return { cards, matrixRows, sourceRows, giftItemRows };
}

/** @param {ReturnType<typeof buildMarketingDataSummary>} summary */
function sectionMarketingDataSummary(summary) {
  // 「未取得」「—」のカードは後ろへ(v0.1.2315)
  const cardHtml = orderKpiCards(summary.cards)
    .map(
      (c) => `<div class="mkt-data-card">
<span class="mkt-data-card__label">${escapeHtml(c.label)}</span>
<strong class="mkt-data-card__value">${escapeHtml(c.value)}</strong>
<span class="mkt-data-card__hint">${escapeHtml(c.hint)}</span>
</div>`
    )
    .join('');
  const matrixHtml = summary.matrixRows
    .map(
      (row) => `<tr>
<td data-label="領域">${escapeHtml(row.area)}</td>
<td data-label="主指標">${escapeHtml(row.main)}</td>
<td data-label="補助">${escapeHtml(row.sub)}</td>
<td data-label="読み方">${escapeHtml(row.reading)}</td>
</tr>`
    )
    .join('');
  const sourceHtml = summary.sourceRows
    .map(
      (row) => `<tr>
<td data-label="データ">${escapeHtml(row.source)}</td>
<td data-label="状態"><span class="mkt-data-status mkt-data-status--${escapeAttr(row.status)}">${escapeHtml(row.status)}</span></td>
<td data-label="値">${escapeHtml(row.value)}</td>
<td data-label="使い道">${escapeHtml(row.detail)}</td>
</tr>`
    )
    .join('');
  const giftItems = summary.giftItemRows.length
    ? `<div class="mkt-data-gift-items">${summary.giftItemRows
        .map(
          (row) => `<span class="mkt-data-gift-chip">${escapeHtml(row.name)} <b>${row.count}件</b>${row.points > 0 ? ` / ${escapeHtml(formatEventRankingNumber(row.points))}pt` : ''}</span>`
        )
        .join('')}</div>`
    : '<p class="mkt-note">ギフト名の素材はまだありません。</p>';
  return `<section class="mkt-section mkt-section--data-summary" id="mkt-data-summary">
<h2>マーケ総合サマリ（データ全部入り）</h2>
<p class="mkt-note">このHTMLに入ったコメント・来場・同接サンプル・ギフト・広告・過去配信を横断して、マーケ判断に使う数字を先にまとめます。</p>
<div class="mkt-data-card-grid">${cardHtml}</div>
<h3 class="mkt-subhead">横断指標</h3>
<div class="mkt-table-scroll"><table class="mkt-rank mkt-data-matrix">
<thead><tr><th>領域</th><th>主指標</th><th>補助</th><th>読み方</th></tr></thead>
<tbody>${matrixHtml}</tbody>
</table></div>
<h3 class="mkt-subhead">取り込めたデータ</h3>
<div class="mkt-table-scroll"><table class="mkt-rank mkt-data-source-table">
<thead><tr><th>データ</th><th>状態</th><th>値</th><th>使い道</th></tr></thead>
<tbody>${sourceHtml}</tbody>
</table></div>
<h3 class="mkt-subhead">ギフト素材 TOP</h3>
${giftItems}
</section>`;
}















/** @param {string} source */
function supporterChikuranSourceLabel(source) {
  return {
    comment: 'コメント',
    'gift-users': 'ギフト記録',
    'gift-events': 'ギフト時刻',
    'gift-contribution': 'ギフト貢献度',
    'ad-contribution': '広告'
  }[source] || source;
}

/**
 * @param {import('./supporterChikuranScore.js').SupporterChikuranRow} row
 * @param {boolean} maskShare
 * @returns {string}
 */
function supporterChikuranNameHtml(row, maskShare) {
  const rawLabel = row.isAnonymousAggregate
    ? '匿名応援'
    : row.userId && /^\d+$/.test(row.userId)
      ? marketingVisibleName(row.userId, row.displayName || '')
      : row.displayName || '応援者';
  if (row.isAnonymousAggregate) return escapeHtml(rawLabel);
  if (maskShare) return escapeHtml(maskLabelForShare(rawLabel));
  return (row.userId && /^\d+$/.test(row.userId)
    ? buildUserProfileLinkedLabelHtml(row.userId, rawLabel)
    : escapeHtml(rawLabel)) + mktInfluenceChipHtml(row.userId);
}

/**
 * @param {import('./supporterChikuranScore.js').SupporterChikuranRow} row
 * @param {number} rank
 * @param {boolean} maskShare
 * @param {((uid: string) => string) | undefined} identiconResolver
 * @returns {string}
 */
function supporterChikuranAvatarHtml(row, rank, maskShare, identiconResolver) {
  if (maskShare || row.isAnonymousAggregate) {
    return `<span class="mkt-supporter-avatar mkt-supporter-avatar--empty" aria-hidden="true">${rank}</span>`;
  }
  const thumbSrc = resolveReportUserThumbSrc({
    userId: row.userId || '',
    avatarUrl: row.avatarUrl || '',
    identiconResolver
  });
  return wrapThumbWithProfileLink(
    row.userId,
    thumbSrc
      ? `<img class="mkt-supporter-avatar" src="${escapeAttr(thumbSrc)}" alt="" width="34" height="34" loading="lazy" decoding="async" referrerpolicy="no-referrer" ${faceOnErrorAttr(thumbSrc, row.userId)}>`
      : `<span class="mkt-supporter-avatar mkt-supporter-avatar--empty" aria-hidden="true">${rank}</span>`
  );
}

/**
 * @param {import('./supporterChikuranScore.js').SupporterChikuranRow[]} rows
 * @param {boolean} maskShare
 * @param {ReturnType<typeof marketingViewFor>} [view]
 */
function supporterChikuranSummaryLine(rows, maskShare, view = null) {
  const top = rows[0];
  if (!top) return '手元データから見える応援者の勢いはまだ薄めです。';
  const signals = [];
  if (top.commentCount > 0) signals.push(`コメント${top.commentCount}件`);
  if (top.giftThrowCount > 0) signals.push(`ギフト${top.giftThrowCount}投`);
  if (top.giftPointTotal > 0) {
    signals.push(
      giftAmountText(top.giftPointTotal, view)
    );
  }
  if (top.adPointTotal > 0 && !view) signals.push(`広告${formatEventRankingNumber(top.adPointTotal)}pt`);
  const detail = signals.length ? `（${signals.join(' / ')}）` : '';
  const rawName = top.isAnonymousAggregate
    ? '匿名応援'
    : top.userId && /^\d+$/.test(top.userId)
      ? marketingVisibleName(top.userId, top.displayName || '')
      : top.displayName || '応援者';
  const name = !top.isAnonymousAggregate && maskShare ? maskLabelForShare(rawName) : rawName;
  // 先頭応援者の名前は、数値 ID かつ非匿名・非マスク時だけユーザーページへリンク化する。
  const nameHtml =
    !top.isAnonymousAggregate && !maskShare && top.userId && /^\d+$/.test(top.userId)
      ? buildUserProfileLinkedLabelHtml(top.userId, name)
      : escapeHtml(name);
  return `${nameHtml}さんが、このPCで見た応援の勢いでは先頭です${escapeHtml(detail)}。`;
}

/**
 * @param {ReturnType<typeof buildSupporterChikuranRows>} analysis
 * @param {boolean} maskShare
 * @param {((uid: string) => string) | undefined} identiconResolver
 * @param {ReturnType<typeof marketingViewFor>} [view]
 */
function sectionSupporterChikuranBeta(analysis, maskShare, identiconResolver, view = null) {
  if (!analysis || !Array.isArray(analysis.rows) || analysis.rows.length === 0) return '';
  const rows = analysis.rows.slice(0, 15);
  const maxScore = maxOfList(rows.map((row) => row.totalScore || 0));
  const giftSupporterCount = rows.filter(
    (row) => row.giftThrowCount > 0 || row.giftPointTotal > 0
  ).length;
  const adSupporterCount = rows.filter((row) => row.adPointTotal > 0).length;
  const recentSupporterCount = rows.filter((row) => row.recent15mCommentCount > 0).length;
  const cards = [
    {
      label: '応援者候補',
      value: `${analysis.totals.supporterCount}名`,
      hint: view ? 'コメントとギフトを合算' : 'コメント・ギフト・広告を合算'
    },
    {
      label: '直近15分で反応',
      value: `${recentSupporterCount}名`,
      hint: '最近のコメント勢い'
    },
    {
      label: 'ギフト反応あり',
      value: `${giftSupporterCount}名`,
      hint: view ? '1回以上贈ってくれた人' : '投げ回数またはptあり'
    },
    {
      label: '広告/匿名',
      value: `${adSupporterCount}名 / ${analysis.totals.anonymousIncluded ? 'あり' : 'なし'}`,
      hint: '広告ptと匿名応援の有無'
    }
  ];
  const shownCards = view ? cards.filter((c) => c.label !== '広告/匿名') : cards;
  const cardHtml = shownCards
    .map(
      (c) => `<div class="mkt-supporter-card">
<span class="mkt-supporter-card__label">${escapeHtml(c.label)}</span>
<strong class="mkt-supporter-card__value">${escapeHtml(c.value)}</strong>
<span class="mkt-supporter-card__hint">${escapeHtml(c.hint)}</span>
</div>`
    )
    .join('');
  const rowHtml = rows
    .map((row, i) => {
      const rank = i + 1;
      const pct = Math.max(4, Math.min(100, Math.round((row.totalScore / maxScore) * 100)));
      const giftLabel =
        row.giftThrowCount > 0 || row.giftPointTotal > 0
          ? `${row.giftThrowCount || 0}投 / ${
              row.giftPointTotal > 0
                ? giftAmountText(row.giftPointTotal, view)
                : (view ? '—' : 'pt未取得')
            }`
          : '—';
      const adLabel = row.adPointTotal > 0 ? `${formatEventRankingNumber(row.adPointTotal)}pt` : '—';
      const sources = row.sources.length
        ? row.sources
            .map((source) => `<span class="mkt-supporter-source">${escapeHtml(supporterChikuranSourceLabel(source))}</span>`)
            .join(' ')
        : '<span class="mkt-supporter-source mkt-supporter-source--muted">手元記録</span>';
      return `<tr>
<td data-label="#">${rank}</td>
<td data-label="応援者" class="mkt-supporter-name">
<div class="mkt-supporter-person">${supporterChikuranAvatarHtml(row, rank, maskShare, identiconResolver)}<span>${supporterChikuranNameHtml(row, maskShare)}</span></div>
</td>
<td data-label="ローカル勢い" class="mkt-supporter-score-cell">
<div class="mkt-supporter-score"><strong>${escapeHtml(String(row.totalScore))}</strong><span class="mkt-supporter-scorebar"><i style="width:${pct}%"></i></span></div>
</td>
<td data-label="コメント" class="mkt-num">${row.commentCount}</td>
<td data-label="直近15分" class="mkt-num">${row.recent15mCommentCount || '—'}</td>
<td data-label="ギフト">${escapeHtml(giftLabel)}</td>
${view ? '' : `<td data-label="広告pt">${escapeHtml(adLabel)}</td>`}
<td data-label="根拠" class="mkt-supporter-sources">${sources}</td>
</tr>`;
    })
    .join('');
  return `<section class="mkt-section mkt-section--supporter-chikuran" id="mkt-supporter-chikuran">
<h2>応援者ちくらん β（ローカル）</h2>
<p class="mkt-note">${view ? 'このPCに残ったコメントとギフトだけで見た<strong>応援する人が主役</strong>の勢いです。公式順位ではありません。' : 'このPCに残ったコメント・ギフト・広告・貢献度だけで見た<strong>応援する人が主役</strong>の勢いです。公式順位ではありません。'}</p>
<div class="mkt-supporter-card-grid">${cardHtml}</div>
<p class="mkt-supporter-summary">${supporterChikuranSummaryLine(rows, maskShare, view)}</p>
<div class="mkt-table-scroll"><table class="mkt-rank mkt-supporter-table">
<thead><tr><th>#</th><th>応援者</th><th>ローカル勢い</th><th>コメント</th><th>直近15分</th><th>ギフト</th>${view ? '' : '<th>広告pt</th>'}<th>根拠</th></tr></thead>
<tbody>${rowHtml}</tbody>
</table></div>
</section>`;
}

/**
 * 段B(2026-09-22): デバイス内・横断応援者ランキング。今回だけでなく過去配信も含めて
 * 「少数固定・複数配信を横断して応援してくれている人」を可視化する。公開・集約はしない
 * (このPC内の記録だけで完結・サーバ送信なし)。
 *
 * @param {ReturnType<typeof buildCrossSupporterRanking>} rows
 * @param {number} pastBroadcastCount 横断対象にした過去配信の枠数(0件表示の分岐用)
 * @param {boolean} [maskShare] 共有用に伏せる: トップコメンター(sectionTopUsers)と同じ maskLabelForShare で名前を伏せる
 */
function sectionCrossSupporterRanking(rows, pastBroadcastCount, maskShare = false) {
  if (!Array.isArray(rows) || rows.length === 0) return '';
  const rowHtml = rows
    .map(
      (row) => `<tr>
<td data-label="#">${row.rank}</td>
<td data-label="応援者">${escapeHtml(maskShare ? maskLabelForShare(row.name) : row.name)}</td>
<td data-label="コメント(横断合計)" class="mkt-num">${row.count}</td>
<td data-label="横断配信数" class="mkt-num">${row.broadcastCount}</td>
</tr>`
    )
    .join('');
  return `<section class="mkt-section mkt-section--cross-supporter-ranking" id="mkt-cross-supporter-ranking">
<h2>横断応援者ランキング（このPC内・β）</h2>
<p class="mkt-note">過去${pastBroadcastCount}配信 + 今回を横断して、コメント数が多い順に並べています。<strong>このPCに記録が残っている配信だけ</strong>が対象で、公開や他PCとの集約はしていません。匿名の方は「匿名」とまとめて表示します。</p>
<div class="mkt-table-scroll"><table class="mkt-rank mkt-cross-supporter-table">
<thead><tr><th>#</th><th>応援者</th><th>コメント(横断合計)</th><th>横断配信数</th></tr></thead>
<tbody>${rowHtml}</tbody>
</table></div>
</section>`;
}

/**
 * セクション順次発表の CSS を初回描画前から効かせるための早期フラグ。
 * 本体 script が動かない環境では class が付かないため、レポートは通常表示のまま残る。
 * @returns {string}
 */
/**
 * v0.1.1660: セクション順次発表(自動スクロール・順番に現れる・音)は【既定で無効】。
 *   ユーザー(2026-10-18)「ゆっくりスクロールするような動きは邪魔だからやめたい」。読み込み後に勝手に
 *   smooth スクロールで画面が動き、読み始めの邪魔になっていた。レポートは最初から全部の区画を見せる。
 *   演出の実装(boot script・本体 script・CSS)は残してあり、true に戻せば元の挙動に戻る(CSS は html に
 *   mkt-section-reveal-enabled が付いたときだけ効くので、boot script を埋めなければ何も起きない)。
 */
export const MKT_SECTION_REVEAL_ENABLED = false;

function buildSectionRevealBootScriptHtml() {
  if (!MKT_SECTION_REVEAL_ENABLED) return '';
  return `<script>
(function(){
  try{document.documentElement.classList.add('mkt-section-reveal-enabled');}catch(e){}
})();
</script>`;
}

/**
 * ダウンロード済みの単独 HTML 内で動く、拡張 API 非依存の発表演出。
 * Web Audio は自動再生制限を受けるため、音ONボタンまたはページ操作後に鳴らす。
 * @returns {string}
 */
function buildSectionRevealScriptHtml() {
  if (!MKT_SECTION_REVEAL_ENABLED) return '';
  return `<div id="mktRevealControl" class="mkt-reveal-control" role="group" aria-label="セクション発表">
<span id="mktRevealStatus" class="mkt-reveal-control__status">発表準備中…</span>
<button id="mktRevealSoundBtn" class="mkt-reveal-btn mkt-reveal-btn--sound" type="button">音ON</button>
<button id="mktRevealSkipBtn" class="mkt-reveal-btn mkt-reveal-btn--skip" type="button">スキップ</button>
</div>
<script>
(function(){
  var root=document.documentElement;
  var REVEAL_DELAY_MS=520;
  var REVEAL_HIGHLIGHT_MS=620;
  var audioCtx=null;
  var audioReady=false;
  var autoScroll=true;
  var timer=0;
  var index=0;
  var stopped=false;

  function allSections(){
    return Array.prototype.slice.call(document.querySelectorAll('.mkt-section'));
  }

  function reducedMotion(){
    try{return !!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches);}
    catch(e){return false;}
  }

  function failOpen(){
    try{root.classList.remove('mkt-section-reveal-enabled');}catch(e){}
    var control=document.getElementById('mktRevealControl');
    if(control&&control.parentNode)control.parentNode.removeChild(control);
  }

  function enableAll(sections){
    sections.forEach(function(section){
      section.classList.add('mkt-section--reveal');
      section.classList.remove('mkt-section--revealing');
    });
    root.classList.add('mkt-section-reveal-done');
  }

  function ensureAudioContext(){
    var Ctor=window.AudioContext||window.webkitAudioContext;
    if(!Ctor)return null;
    if(!audioCtx)audioCtx=new Ctor();
    return audioCtx;
  }

  function updateSoundButton(btn){
    if(!btn)return;
    if(audioReady){
      btn.textContent='音ON';
      btn.classList.add('is-ready');
      btn.disabled=true;
      btn.title='発表音は有効です';
      return;
    }
    btn.textContent='音ON';
    btn.classList.remove('is-ready');
    btn.disabled=false;
    btn.title='ブラウザの自動再生制限で音が出ないときに押してください';
  }

  function tryEnableAudio(btn){
    var ctx=ensureAudioContext();
    if(!ctx){
      if(btn){
        btn.textContent='音なし';
        btn.disabled=true;
      }
      return Promise.resolve(false);
    }
    var resume=ctx.state==='suspended'&&typeof ctx.resume==='function'?ctx.resume():Promise.resolve();
    return Promise.resolve(resume).then(function(){
      audioReady=ctx.state==='running';
      updateSoundButton(btn);
      if(audioReady)playTone({start:660,end:920,duration:0.11,type:'sine',gain:0.055,delay:0});
      return audioReady;
    }).catch(function(){
      audioReady=false;
      updateSoundButton(btn);
      return false;
    });
  }

  function playTone(opts){
    var ctx=ensureAudioContext();
    if(!ctx||ctx.state!=='running')return;
    var now=ctx.currentTime+(opts.delay||0);
    var osc=ctx.createOscillator();
    var gain=ctx.createGain();
    osc.type=opts.type||'sine';
    osc.frequency.setValueAtTime(opts.start,now);
    osc.frequency.exponentialRampToValueAtTime(opts.end,now+opts.duration);
    gain.gain.setValueAtTime(0.0001,now);
    gain.gain.exponentialRampToValueAtTime(opts.gain,now+0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001,now+opts.duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now+opts.duration+0.025);
  }

  function playSectionCue(step,total){
    var ctx=ensureAudioContext();
    if(!ctx){
      updateSoundButton(document.getElementById('mktRevealSoundBtn'));
      return;
    }
    if(ctx.state!=='running'){
      audioReady=false;
      updateSoundButton(document.getElementById('mktRevealSoundBtn'));
      return;
    }
    audioReady=true;
    updateSoundButton(document.getElementById('mktRevealSoundBtn'));
    var phase=step%6;
    if(phase===0){
      playTone({start:138,end:82,duration:0.12,type:'triangle',gain:0.09,delay:0});
      playTone({start:510,end:690,duration:0.09,type:'sine',gain:0.035,delay:0.035});
    }else{
      var base=520+phase*48;
      playTone({start:base,end:base*1.42,duration:0.105,type:'sine',gain:0.052,delay:0});
    }
    if(step===total-1){
      playTone({start:740,end:980,duration:0.11,type:'sine',gain:0.048,delay:0.13});
      playTone({start:980,end:1320,duration:0.13,type:'triangle',gain:0.045,delay:0.24});
    }
  }

  function setStatus(status,count,total){
    if(!status)return;
    status.textContent='発表中 '+count+'/'+total;
  }

  function revealOne(section,step,total){
    section.classList.add('mkt-section--reveal','mkt-section--revealing');
    window.setTimeout(function(){
      section.classList.remove('mkt-section--revealing');
    },REVEAL_HIGHLIGHT_MS);
    playSectionCue(step,total);
    if(autoScroll&&typeof section.scrollIntoView==='function'){
      try{section.scrollIntoView({behavior:'smooth',block:'center'});}catch(e){}
    }
  }

  function init(){
    var sections=allSections();
    var control=document.getElementById('mktRevealControl');
    var status=document.getElementById('mktRevealStatus');
    var soundBtn=document.getElementById('mktRevealSoundBtn');
    var skipBtn=document.getElementById('mktRevealSkipBtn');
    if(!sections.length){failOpen();return;}
    if(reducedMotion()){
      enableAll(sections);
      if(control&&control.parentNode)control.parentNode.removeChild(control);
      return;
    }
    setStatus(status,0,sections.length);
    updateSoundButton(soundBtn);
    ['wheel','touchstart','keydown'].forEach(function(type){
      window.addEventListener(type,function(){autoScroll=false;},{passive:true});
    });
    if(soundBtn){
      soundBtn.addEventListener('click',function(){tryEnableAudio(soundBtn);});
    }
    window.addEventListener('pointerdown',function(){
      if(audioCtx&&audioCtx.state==='suspended')tryEnableAudio(soundBtn);
    },{passive:true});
    if(skipBtn){
      skipBtn.addEventListener('click',function(){
        stopped=true;
        if(timer)window.clearTimeout(timer);
        enableAll(sections);
        setStatus(status,sections.length,sections.length);
        skipBtn.textContent='表示済み';
        skipBtn.disabled=true;
        if(control)control.classList.add('is-done');
      });
    }
    function revealThrough(target){
      if(!target||stopped)return;
      var i=sections.indexOf(target);
      if(i<0||i<index)return;
      for(var j=index;j<=i;j+=1){
        sections[j].classList.add('mkt-section--reveal');
      }
      index=i+1;
      setStatus(status,index,sections.length);
    }
    function revealTargetFromHash(){
      var id=(location.hash||'').replace(/^#/,'');
      if(!id)return;
      var el=document.getElementById(id);
      if(el)revealThrough(el);
    }
    window.addEventListener('hashchange',revealTargetFromHash);
    revealTargetFromHash();
    function tick(){
      if(stopped)return;
      if(index>=sections.length){
        root.classList.add('mkt-section-reveal-done');
        if(skipBtn){
          skipBtn.textContent='表示済み';
          skipBtn.disabled=true;
        }
        if(control)control.classList.add('is-done');
        setStatus(status,sections.length,sections.length);
        return;
      }
      revealOne(sections[index],index,sections.length);
      index+=1;
      setStatus(status,index,sections.length);
      timer=window.setTimeout(tick,REVEAL_DELAY_MS);
    }
    timer=window.setTimeout(tick,180);
  }

  try{
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});
    else init();
  }catch(e){
    failOpen();
  }
})();
</script>`;
}

/**
 * @param {MarketingReport} r
 * @param {{
 *   maskShareLabels?: boolean,
 *   anonymousIdenticonResolver?: (uid: string, size?: number) => string,
 *   broadcasterUserId?: string,
 *   sessionSummaryRows?: import('./concurrentTimelineSeries.js').ConcurrentTimelineRow[],
 *   commentsForAnalytics?: import('./commentVelocityTimeline.js').VelocityCommentInput[],
 *   pastBroadcasts?: import('./commenterHistoricalAnalytics.js').BroadcastBundle[],
 *   pastSameBroadcasterLiveIds?: string[],
 *   earlierBroadcasts?: readonly { comments?: readonly any[] }[],
 *   giftUsers?: import('./giftRecord.js').StoredGiftUser[],
 *   giftEvents?: import('./giftEventStore.js').StoredGiftEvent[],
 *   giftHistoryThrows?: Array<{ userId?: string, nickname?: string, throwCount?: number, totalPoints?: number, capturedAt?: number }>,
 *   giftSubAppHistory?: { history?: readonly unknown[], totalCounts?: readonly unknown[] } | null,
 *   adObservations?: Record<string, { firstAt?: number, firstTotal?: number, lastAt?: number, lastDelta?: number, lastTotal?: number, n?: number }> | null,
 *   officialEventDomBundle?: import('./officialEventDomBundle.js').OfficialEventDomBundle | null,
 *   officialPointsSnapshot?: Record<string, unknown> | null,
 *   broadcastTitle?: string,
 *   broadcasterName?: string,
 *   broadcasterProfile?: import('./broadcasterProfileCard.js').BroadcasterProfileModel | null,
 *   noopenerLinks?: Array<{ text?: string, href?: string }>,
 *   recordedCommentCount?: number,
 *   streamAgeMin?: number,
 *   yukkuriImageDataUrlMap?: Record<string, string>,
 *   eventRanking?: EventRankingReportModel | null,
 *   mediaKitHtml?: string,
 *   htmlReportHtml?: string,
 *   programStartAtMs?: number,
 *   vposBaseAtMs?: number,
 *   followerSamples?: unknown[],
 *   followerEndedAtMs?: number | null,
 *   influenceCache?: unknown,
 *   speechLog?: unknown,
 *   slimForHeavyExport?: boolean,
 *   platform?: string,
 *   platformId?: string,
 *   pageCount?: number,
 *   pageFacts?: object | null,
 *   videoPageKey?: string,
 *   contentKind?: string,
 *   videoReport?: { platformId?: string, contentKind?: string, facts?: object | null, title?: string, head?: any, related?: any[] | null, instagrammer?: any, ownerName?: string | null, ownerId?: string, instagrammerCompare?: any[] | import('./instagrammerCompare.js').InstagrammerCompareData } | null,
 *   relatedChip?: object | null,
 *   videoThreads?: readonly object[],
 *   visitorCount?: number,
 *   officialGiftPts?: number,
 *   watchId?: string,
 *   publicId?: string,
 *   liveIcons?: Record<string, Record<string, string>>
 * }} [opts]
 * @returns {Generator<undefined, string, unknown>}
 */
function* marketingDashboardHtmlSteps(r, opts = {}) {
  const maskShare = opts.maskShareLabels === true;
  marketingRenderCtx.platformId = String(opts.platform || opts.platformId || '').trim() || 'niconico';
  marketingRenderCtx.maskShare = maskShare;
  marketingRenderCtx.identiconResolver = typeof opts.anonymousIdenticonResolver === 'function' ? opts.anonymousIdenticonResolver : undefined;
  const influenceCache = withoutChatBotCounts(
    withReportFollowCounts(opts.influenceCache, r),
    [...(r.topUsers || []), ...(Array.isArray(opts.commentsForAnalytics) ? opts.commentsForAnalytics : [])],
  );
  marketingRenderCtx.influenceCache = influenceCache;
  // ニコ生（platform 無し）は null。null の間は下の文言も計算も今までどおり。
  const view = marketingViewFor(opts.platform);
  const pageCount = view && Number(opts.pageCount) > 0 ? Math.floor(Number(opts.pageCount)) : null;
  const pageFacts = view && opts.pageFacts && typeof opts.pageFacts === 'object' ? opts.pageFacts : null;
  const contentKind = String(opts.contentKind || /** @type {{ contentKind?: string }|null} */ (pageFacts)?.contentKind || '').trim();
  // 章を隠す決まりはここの1つだけ(サービスごと＋ページの種類ごと・marketingPlatformPlan.js)。隠す章は計算もしない
  const pageKind = reportPageKindOf(view ? view.id : 'niconico', contentKind, opts.videoPageKey);
  const hide = new Set([...(view ? view.hide : []), ...hiddenChaptersFor(pageKind)]);
  /** @param {string} id @param {() => string} render */
  const chapter = (id, render) => (hide.has(id) ? '' : render());
  // 0.1.12 (F1/F3): 匿名 a:... に identicon SVG data URL を当てるための resolver。
  // popup-entry 側で事前計算したマップを引いてもらう（ここからは識別の責務は持たない）。
  const identiconResolver =
    typeof opts.anonymousIdenticonResolver === 'function'
      ? opts.anonymousIdenticonResolver
      : undefined;
  // 0.1.17 (R): 配信者本人の userId を thread。サムネ付きユーザー一覧 / トップコメンター
  // から除外する（配信者は応援される側で、応援する側ではない）。
  const broadcasterUserId =
    typeof opts.broadcasterUserId === 'string' ? opts.broadcasterUserId : '';
  // 0.1.22 (W): 同接推移は IDB から取得した session sample を popup 側で渡す。
  const sessionSummaryRows = Array.isArray(opts.sessionSummaryRows)
    ? opts.sessionSummaryRows
    : [];
  const exportedAtIso = new Date().toISOString();
  /** @type {Array<{ userId: string, serviceId: string }> | undefined} */
  let idAliases;
  // 共有用に伏せるときは、人のチャンネル ID の対応表を JSON に入れない(名前を伏せても ID で人が分かる)
  if (view && !maskShare) {
    const raw = Array.isArray(opts.commentsForAnalytics) ? opts.commentsForAnalytics : [];
    /** @type {Array<{ userId: string, serviceId: string }>} */
    const aliases = [];
    const seenUid = new Set();
    for (const c of raw) {
      const row = /** @type {{ ytChannelId?: string, userId?: string }} */ (c);
      const serviceId = String(row.ytChannelId || '').trim();
      const userId = String(row.userId || '').trim();
      if (!serviceId || !userId || seenUid.has(userId)) continue;
      seenUid.add(userId);
      aliases.push({ userId, serviceId });
      if (aliases.length >= 20) break;
    }
    if (aliases.length) idAliases = aliases;
  }
  const embedJson = buildMarketingEmbedScriptInnerText(r, {
    maskShareLabels: maskShare,
    exportedAt: exportedAtIso,
    slimForHeavyExport: opts.slimForHeavyExport === true,
    ...(view ? { platform: view.id, ...(idAliases ? { idAliases } : {}) } : {})
  });
  yield;
  const subSuffix = maskShare ? ' · 共有向けに表示名を伏せた出力' : '';

  // 0.1.22 (W): 純粋関数で全集計を回し、各セクションに渡す。
  const concurrentSeries = buildConcurrentTimelineSeries(sessionSummaryRows);
  const concurrentPeak = analyzeConcurrentPeak(concurrentSeries);
  // velocity / silence / laughter は MarketingReport には乗っていないので、
  // r 経由で comments 全件は取れない。代わりに r.timeline の 1 分 bucket を流用するか、
  // opts.commentsForTimeline を別経路で受ける。今回は opts.commentsForAnalytics を採用。
  // v0.1.2263: 1分ごとに数える部品(沈黙・疲れなど)には、上限の幅(7日)までのコメントだけを渡す(marketingTimeSpan.js)。
  //   何年にもわたる動画のコメントで、1分ごとの列が数百万になり「Invalid string length」になった。
  //   速さ・笑い・気分の列は点の数を自分で上限まで収める(1点の幅を広げる)ので、コメント全部を使う。
  //   幅が7日以内(ライブ)なら、どちらも同じ配列(コピーしない・今までと同じ出力)。
  const recordedComments = /** @type {any[]} */ (Array.isArray(opts.commentsForAnalytics) ? opts.commentsForAnalytics : []);
  // 一言の無いスーパーチャットの本文「￥5,000のスーパーチャット」は、どの章でも「5,000円の…」で出す
  const allCommentsRaw = view?.id === 'youtube' ? withReportMoneyText(recordedComments) : recordedComments;
  const timeSpan = boundCommentsToTimeWindow(allCommentsRaw);
  const commentsRaw = /** @type {any[]} */ (timeSpan.comments);
  // 発言だけを分析に渡す。ニコ生は来場のお知らせ、他サービスは応援の行を外す(外すものが無ければ元の配列のまま)。
  // 配信者(投稿者)本人の発言も外す。章ごとに外すと、同じ「コメント」の件数が章で変わる。
  const withoutBroadcaster = (/** @type {any[]} */ cs) => (cs.some((c) => isBroadcasterRow(c, broadcasterUserId))
    ? cs.filter((c) => !isBroadcasterRow(c, broadcasterUserId)) : cs);
  const speechOnly = (/** @type {any[]} */ cs) => withoutBroadcaster(view ? speechCommentsForMarketing(cs) : withoutArrivalNotices(cs));
  const commentsForAnalytics = speechOnly(commentsRaw);
  const commentsForSeries = timeSpan.windowed
    ? speechOnly(allCommentsRaw)
    : commentsForAnalytics;
  const velocityTimeline = buildCommentVelocityTimeline(commentsForSeries, {
    bucketMs: 60_000,
    rollingWindowMin: 5
  });
  yield;
  const silenceZones = detectCommentSilenceZones(commentsForAnalytics, {
    thresholdMs: 60_000,
    quality: { windowMs: 30_000 }
  });
  yield;
  const laughterDensity = buildLaughterDensityTimeline(commentsForSeries, {
    bucketMs: 30_000
  });
  yield;
  const commentFatigue = computeCommentFatigue(commentsForAnalytics, {
    broadcasterUserId,
    maxTenureMin: 30
  });

  // 0.1.23 (X): 過去 N 配信を突き合わせるユーザー層分析。pastBroadcasts 未渡しなら
  // 空集計が返る（純粋関数側で吸収）。配信者本人は除外する。
  yield;
  const pastBroadcasts = Array.isArray(opts.pastBroadcasts) ? opts.pastBroadcasts : [];
  /** @type {(cs: any) => any[]} */
  const filterBroadcaster = (cs) => (Array.isArray(cs) ? withoutArrivalNotices(withoutBroadcaster(cs)) : []);
  const currentCommentsForLayer = filterBroadcaster(commentsForAnalytics);
  // 配信をまたいで比べる件数・人数には、時間帯の分析用に切った7日間より前の発言も含める。
  const allSpeech = timeSpan.windowed ? filterBroadcaster(commentsForSeries) : currentCommentsForLayer;
  const broadcastNarrative = buildBroadcastNarrative({
    report: r,
    comments: currentCommentsForLayer,
    broadcasterUserId,
    includeSamples: !maskShare
  });
  yield;
  const pastBroadcastsForLayer = pastBroadcasts.map((b) => ({
    liveId: String(b?.liveId || ''),
    comments: filterBroadcaster(speechCommentsForMarketing(b?.comments))
  }));
  // 段B(2026-09-22): デバイス内・横断応援者ランキング。配信者除外済みの pastBroadcastsForLayer に
  // 相乗り(自律tick/描画から絶対呼ばない・応援レーン経路は通さない・新規storage getは増やさない)。
  // heavyMkt時はmarketing-export-entry.js側で pastBroadcasts 自体が空配列で渡ってくるため、
  // ここでは追加ガード不要(空なら buildCrossSupporterRanking も自然に空配列を返す)。
  const crossSupporterRanking = buildCrossSupporterRanking(pastBroadcastsForLayer, r.liveId, {
    limit: 10
  });
  yield;
  const newVsRepeatBasis = judgeNewVsRepeatBasis(pastBroadcastsForLayer.length);
  const newVsRepeat = classifyCommentersAgainstHistory({
    currentLiveId: r.liveId,
    currentComments: allSpeech,
    pastBroadcasts: pastBroadcastsForLayer,
    heavyThreshold: 5
  });
  yield;
  // v0.1.1854: 視聴維持率(最後まで見たか・コメント時刻からの推定)。一人ずつ＋全体。
  const viewerRetention = estimateViewerRetention(currentCommentsForLayer, {
    broadcasterUserId,
    programStartAtMs: typeof opts.programStartAtMs === 'number' ? opts.programStartAtMs : undefined
  });
  const survivalCurve = buildCommenterSurvivalCurve(currentCommentsForLayer, {
    segmentCount: 5
  });
  yield;
  const departedHeavy = findDepartedHeavyCommenters({
    currentComments: allSpeech,
    pastBroadcasts: pastBroadcastsForLayer.filter(
      (b) => String(b.liveId).toLowerCase() !== String(r.liveId).toLowerCase()
    ),
    heavyThreshold: 5,
    topN: 15
  });
  yield;
  // 出席カレンダーは「過去 + 現在」を含めた 全 N 配信 で
  const attendanceMatrix = buildCommenterAttendanceMatrix({
    broadcasts: [
      ...pastBroadcastsForLayer.filter(
        (b) => String(b.liveId).toLowerCase() !== String(r.liveId).toLowerCase()
      ),
      { liveId: r.liveId, comments: allSpeech }
    ],
    topN: 20
  });
  yield;
  const keyboardTypes = diagnoseKeyboardTypes(commentsForAnalytics, {
    broadcasterUserId
  });

  yield;
  // 0.1.24 (Y): 横断比較・予兆・波形指紋。
  const allBroadcastsForCompare = [
    ...pastBroadcastsForLayer.filter(
      (b) => String(b.liveId).toLowerCase() !== String(r.liveId).toLowerCase()
    ),
    { liveId: String(r.liveId || ''), comments: allSpeech }
  ];
  const recentComparison = buildRecentBroadcastComparison({
    broadcasts: allBroadcastsForCompare,
    limit: 5
  });
  yield;
  const weekdayHourHeat = buildWeekdayHourHeatmap({
    broadcasts: allBroadcastsForCompare
  });
  // 成長メーター: 「総コメ数」を指標に
  const pastTotalsForGrowth = pastBroadcastsForLayer
    .filter((b) => String(b.liveId).toLowerCase() !== String(r.liveId).toLowerCase())
    .map((b) => (Array.isArray(b.comments) ? b.comments.length : 0))
    .filter((n) => n > 0);
  const growth = computeBroadcastGrowthScore({
    currentValue: r.totalComments || currentCommentsForLayer.length,
    pastValues: pastTotalsForGrowth
  });
  yield;
  const openingFivePts = buildOpeningFiveMinutePoints(allBroadcastsForCompare);
  // 波形指紋: 現在 + 各過去配信の指紋を作って類似度上位を出す
  const currentFingerprint = buildBroadcastWaveformFingerprint(currentCommentsForLayer);
  const pastFingerprints = pastBroadcastsForLayer
    .filter((b) => String(b.liveId).toLowerCase() !== String(r.liveId).toLowerCase())
    .map((b) => {
      const fp = buildBroadcastWaveformFingerprint(b.comments);
      return fp ? { liveId: b.liveId, vector: fp.vector, totalCount: fp.totalCount } : null;
    })
    .filter(/** @returns {x is { liveId: string, vector: number[], totalCount: number }} */ (x) => x != null);
  const similarBroadcasts = currentFingerprint
    ? findSimilarBroadcasts(
        { liveId: String(r.liveId || ''), vector: currentFingerprint.vector, totalCount: currentFingerprint.totalCount },
        pastFingerprints,
        { topN: 5 }
      )
    : [];

  yield;
  // 0.1.25 (Z): 文化分析 7 件。
  // 伝染と被りは同じ鍵の列を使う(本文をそろえて並べるのは1回だけ)
  const echoKeys = collectEchoKeys(currentCommentsForLayer);
  const echoPropagation = detectCommentPropagation(currentCommentsForLayer, {
    windowMs: 30_000,
    minDistinctUsers: 3,
    keys: echoKeys
  });
  yield;
  const echoSync = detectCommentSyncBursts(currentCommentsForLayer, {
    windowMs: 5_000,
    minDistinctUsers: 3,
    keys: echoKeys
  });
  yield;
  const firstSecondLatency = buildCommenterFirstSecondLatency(currentCommentsForLayer);
  const talentPeaks = detectTalentPeakMoments(currentCommentsForLayer);
  yield;
  const sentimentCurve = scoreSentimentTimeline(
    allSpeech,
    { bucketMs: 60_000 }
  );
  yield;
  // 自コメ抜粋: selfPosted=true のもの(使っている人が配信者本人のこともあるので、配信者を外す前から拾う)
  const selfComments = (view ? speechCommentsForMarketing(commentsRaw) : withoutArrivalNotices(commentsRaw)).filter((c) =>
    Boolean(/** @type {{ selfPosted?: any }} */ (c)?.selfPosted)
  );
  const uniqueWords = suggestUniqueWords({
    allComments: currentCommentsForLayer,
    selfComments,
    topN: 15,
    minOccurrence: 3
  });
  yield;
  // リーチ係数: 直近 5 分の active commenters と現在の concurrent estimate
  const lastPoint = concurrentSeries.points[concurrentSeries.points.length - 1];
  const recentActiveCommenters = (() => {
    if (!currentCommentsForLayer.length) return 0;
    const last = currentCommentsForLayer.reduce(
      (mx, c) => (typeof c?.capturedAt === 'number' && c.capturedAt > mx ? c.capturedAt : mx),
      0
    );
    if (!last) return 0;
    const since = last - 5 * 60_000;
    /** @type {Set<string>} */
    const recent = new Set();
    for (const c of currentCommentsForLayer) {
      if (typeof c?.capturedAt !== 'number' || c.capturedAt < since) continue;
      const uid = c.userId == null ? '' : String(c.userId).trim();
      if (uid) recent.add(uid);
    }
    return recent.size;
  })();
  const reach = computeReachCoefficient({
    currentConcurrent: lastPoint ? lastPoint.value : NaN,
    uniqueCommentersInWindow: recentActiveCommenters
  });


  const giftUsersForSg = Array.isArray(opts.giftUsers) ? opts.giftUsers : [];
  const giftEventsForAnalytics = Array.isArray(opts.giftEvents) ? opts.giftEvents : [];
  const giftHistoryThrowsForAnalytics = Array.isArray(opts.giftHistoryThrows)
    ? opts.giftHistoryThrows
    : [];
  const officialGiftHistoryForAnalytics = Array.isArray(opts.officialEventDomBundle?.giftHistory)
    ? opts.officialEventDomBundle.giftHistory
    : [];
  const giftContributionRankingForAnalytics = Array.isArray(
    opts.officialEventDomBundle?.contributionRanking
  )
    ? opts.officialEventDomBundle.contributionRanking
    : [];
  // ニコ生以外でここに入るのは、そのサービスの2つめの公式ランキング。広告の pt ではないので足さない
  const adContributionRankingForAnalytics = !view && Array.isArray(
    opts.officialEventDomBundle?.adContributionRanking
  )
    ? opts.officialEventDomBundle.adContributionRanking
    : [];
  yield;
  // 番組の広告pt・ギフトpt(横の欄・状態ページ・会場と同じ決まり。総合サマリ・推定の支出・運営向けの数が使う)
  const nicoOfficialPoints = resolveSnapshotOfficialPoints(opts.officialPointsSnapshot, opts.officialEventDomBundle?.programStats);
  const giftMomentum = analyzeGiftMomentum({
    comments: currentCommentsForLayer,
    giftUsers: giftUsersForSg,
    giftEvents: giftEventsForAnalytics,
    giftHistoryThrows: giftHistoryThrowsForAnalytics,
    officialGiftHistory: officialGiftHistoryForAnalytics,
    giftContributionRanking: giftContributionRankingForAnalytics,
    adContributionRanking: adContributionRankingForAnalytics,
    programStats: opts.officialEventDomBundle?.programStats || null,
    officialPointsSnapshot: opts.officialPointsSnapshot || null
  }, {
    broadcasterUserId,
    view,
    programStartAtMs: typeof opts.programStartAtMs === 'number' ? opts.programStartAtMs : undefined
  });
  yield;
  const giftThrowLedger = buildMarketingGiftThrowLedger({
    giftSubAppHistory: opts.giftSubAppHistory || null,
    officialGiftHistory: officialGiftHistoryForAnalytics,
    giftEvents: giftEventsForAnalytics
  }, { keepNoAmount: !!view }); // ニコ生以外は金額の出ない応援(メンバー加入など)もある
  yield;
  // v0.1.1709: 章「応援者とギフト」(誰がどんなコメントをして・どんなギフトを出したか)。ギフトは【全件】の台帳から(上の台帳は表示用に200行まで)。
  const supportersGiftsRows = buildSupportersGiftsRows({
    comments: currentCommentsForLayer,
    giftRows: buildMarketingGiftThrowLedger(
      {
        giftSubAppHistory: opts.giftSubAppHistory || null,
        officialGiftHistory: officialGiftHistoryForAnalytics,
        giftEvents: giftEventsForAnalytics
      },
      { maxRows: 1_000_000, keepNoAmount: !!view }
    ).rows,
    broadcasterUserId
  });
  yield;
  // v0.1.1672: ギフトの瞬間(公式の公開時刻×このPCのコメント時刻)。入力は既に手元にある=書き出し側は無変更。
  const giftMomentsAnalysis = hide.has('mkt-gift-moments') ? null : analyzeGiftMoments({
    history: distinctMarketingGiftHistory(opts.giftSubAppHistory?.history).history,
    comments: currentCommentsForLayer,
    concurrentPoints: concurrentSeries.points,
    officialTotalPoint: /** @type {any} */ (opts.giftSubAppHistory)?.officialTotalPoint ?? null,
    officialRemaining: /** @type {any} */ (opts.giftSubAppHistory)?.officialRemaining ?? 0,
    sampled: opts.slimForHeavyExport === true
  });
  const giftMomentNextLines = giftMomentsAnalysis && giftMomentsAnalysis.axisOk ? buildGiftMomentNextActions(giftMomentsAnalysis.summary) : [];
  yield;
  const influenceMomentsHtml = renderInfluenceMomentSection(analyzeInfluenceMoments({
    platformId: view ? view.id : 'niconico',
    comments: allCommentsRaw,
    influenceCache,
    followerSamples: opts.followerSamples,
    endedAtMs: opts.followerEndedAtMs,
    broadcasterUserId,
    now: Date.now(),
  }), { maskShare, identiconResolver });
  yield;
  const adObservedHtml = hide.has('mkt-ad-observed') ? '' : sectionAdObserved(
    opts.adObservations,
    adContributionRankingForAnalytics,
    maskShare,
    identiconResolver
  );
  yield;
  const supporterChikuran = buildSupporterChikuranRows({
    liveId: r.liveId,
    comments: currentCommentsForLayer,
    giftUsers: giftUsersForSg,
    giftEvents: giftEventsForAnalytics,
    giftContributionRanking: [
      ...giftContributionRankingForAnalytics,
      ...giftHistoryThrowsForAnalytics
    ],
    adContributionRanking: adContributionRankingForAnalytics
  }, {
    liveId: r.liveId,
    excludeUserIds: broadcasterUserId ? [broadcasterUserId] : [],
    maxRows: 15
  });
  yield;
  const audienceGap = hide.has('mkt-audience-gap') ? null : analyzeAudienceEngagementGap({
    liveId: r.liveId,
    comments: currentCommentsForLayer,
    samples: sessionSummaryRows,
    watchPageVisitorCount: opts.officialEventDomBundle?.programStats?.watchCount ?? null,
    watchPageCommentCount: opts.officialEventDomBundle?.programStats?.commentCount ?? null
  }, {
    broadcasterUserId
  });
  yield;
  const supportParticipationBase = resolveMarketingSupportParticipationCounts({
    giftUsers: giftUsersForSg,
    giftEvents: giftEventsForAnalytics,
    giftHistoryThrows: giftHistoryThrowsForAnalytics,
    adContributionRanking: adContributionRankingForAnalytics,
    comments: currentCommentsForLayer
  });
  const supportParticipation = {
    ...supportParticipationBase,
    ...supportParticipationPctAgainstVisitors(audienceGap, supportParticipationBase)
  };
  yield;
  const marketingDataSummary = view ? null : buildMarketingDataSummary({
    report: r,
    audienceGap,
    giftMomentum,
    supporterChikuran,
    sessionSummaryRows,
    concurrentSeries,
    concurrentPeak,
    pastBroadcasts: pastBroadcastsForLayer,
    giftUsers: giftUsersForSg,
    giftEvents: giftEventsForAnalytics,
    giftHistoryThrows: giftHistoryThrowsForAnalytics,
    officialGiftHistory: officialGiftHistoryForAnalytics,
    giftContributionRanking: giftContributionRankingForAnalytics,
    adContributionRanking: adContributionRankingForAnalytics,
    programStats: opts.officialEventDomBundle?.programStats || null,
    officialPoints: nicoOfficialPoints,
    eventRanking: opts.eventRanking || null
  });

  yield;
  // 0.1.26 (AA): TOC は「実際に描画されたセクション」だけ表示する。
  // 沈黙ゾーンやコメ伝染など、データ不足で空文字を返すセクションをクリックしても
  // 何も起こらない／謎のスクロール挙動になる問題を解消する。
  // v0.1.2287: 動画・録画のページだけの章(公式の数字・気持ちの分布・代表のコメント)。ライブでは '' で、出力は1バイトも変わらない。
  //   ニコ動(view が null)でも出す。facts は builder の pageFacts(view が無いと捨てる)ではなく、書き出しが別に渡す videoReport から読む。
  const videoReportIn = opts.videoReport && typeof opts.videoReport === 'object' ? opts.videoReport : null;
  // キャプションが無い Instagram の投稿は「名前の投稿」が題になる。共有用に伏せるときは名前を外す
  const hidePoster = maskShare && videoReportIn?.platformId === 'instagram';
  const hiddenName = hidePoster ? String(videoReportIn.head?.channelName || opts.broadcasterName || '') : '';
  const titleToShow = (/** @type {unknown} */ title) => (hiddenName && title === `${hiddenName}の投稿` ? 'インスタグラマーの投稿' : String(title || ''));
  const videoChapterHtml = videoReportIn
    ? sectionVideoPageChapterHtml({
      platformId: videoReportIn.platformId || (view ? view.id : 'niconico'),
      contentKind: videoReportIn.contentKind,
      facts: videoReportIn.facts,
      // v0.1.2288: 7日の幅で切らない全部の発言(動画のコメントは何年にもわたる。気持ちの分布は件数そのもの)
      comments: commentsForSeries,
      ownerReplies: countOwnerReplies(allCommentsRaw, { platformId: String(videoReportIn.platformId || view?.id || 'niconico'), ownerKnown: !!videoReportIn.ownerName }),
      // v0.1.2309: 動画の頭(題・チャンネル・登録者・概要)と関連動画
      title: titleToShow(videoReportIn.title), head: videoReportIn.head, related: videoReportIn.related, instagrammer: videoReportIn.instagrammer, instagrammerCompare: videoReportIn.instagrammerCompare, ...((videoReportIn.instagrammer || videoReportIn.instagrammerCompare) && maskShare ? { instagrammerMask: true } : {}),
      topicsShownAbove: pageKind === 'post',
      instagrammerShownAbove: pageKind === 'post',
    })
    : '';
  yield;
  const videoChapterWord = videoChapterHtml ? videoPageWordFor(videoReportIn?.platformId || (view ? view.id : 'niconico')) : '';
  const allTocItems = [
    { id: ATMOSPHERE_SECTION_ID, label: ATMOSPHERE_SECTION_LABEL },
    { id: 'mkt-support-arrival', label: '応援が届いた瞬間' },
    { id: 'mkt-speech-reaction', label: '話したことと反応' },
    { id: 'mkt-participation-lead', label: '来場とコメント参加' },
    { id: 'mkt-viewer-retention', label: '視聴維持率（最後まで見たか）' },
    { id: 'mkt-gift-moments', label: 'ギフトの瞬間' },
    { id: 'mkt-influence-moments', label: '影響力のある人のコメント' },
    { id: 'mkt-ad-observed', label: '広告の気づいた時刻' },
    { id: 'mkt-data-summary', label: 'マーケ総合サマリ' },
    { id: 'mkt-audience-gap', label: '来場→コメント変換率' },
    { id: 'mkt-supporter-chikuran', label: '応援者ちくらんβ' },
    { id: 'mkt-cross-supporter-ranking', label: '横断応援者ランキングβ' },
    { id: 'mkt-gift-deep', label: 'ギフト深掘り' },
    { id: 'mkt-gift-ledger', label: 'ギフト投げ履歴' },
    { id: 'mkt-supporters-gifts', label: '応援者とギフト' },
    { id: 'mkt-media-kit-section', label: 'メディアキット' },
    { id: 'mkt-html-report-section', label: 'コメント記録（全文検索・CSV）' },
    { id: 'mkt-event-ranking', label: 'イベント順位' },
    { id: 'mkt-ext-links', label: '支援物資・外部リンク' },
    { id: 'mkt-kpi', label: 'KPI サマリ' },
    { id: 'mkt-content', label: 'コメント本文・属性の傾向' },
    { id: 'mkt-narrative', label: '配信内容の流れ' },
    { id: 'mkt-quarter', label: '冒頭・終盤（四分位）' },
    { id: 'mkt-timeline', label: 'コメントタイムライン' },
    { id: 'mkt-velocity', label: 'コメント速度カーブ' },
    { id: 'mkt-fatigue', label: 'コメント疲労カーブ' },
    { id: 'mkt-concurrent', label: '同接推移カーブ' },
    { id: 'mkt-silence', label: '沈黙ゾーン × 沈黙の質' },
    { id: 'mkt-laughter', label: '笑い密度' },
    { id: 'mkt-new-vs-repeat', label: '新規 vs 常連' },
    { id: 'mkt-survival', label: 'コメンター生存曲線' },
    { id: 'mkt-departed', label: '離反コメンター TOP' },
    { id: 'mkt-attendance', label: '常連出席カレンダー' },
    { id: 'mkt-keyboard', label: 'キーボード型診断' },
    { id: 'mkt-recent-cmp', label: '直近 5 配信の比較' },
    { id: 'mkt-weekday-heat', label: '曜日×時間帯ヒートマップ' },
    { id: 'mkt-growth-meter', label: '成長メーター' },
    { id: 'mkt-opening-five', label: '冒頭 5 分の予兆' },
    { id: 'mkt-waveform', label: '似てる配信（波形指紋）' },
    { id: 'mkt-echo', label: 'コメント伝染 × 被り' },
    { id: 'mkt-first-second', label: '初コメント→2コメント目までの間隔' },
    { id: 'mkt-talent-peak', label: '配信者の話芸ピーク' },
    { id: 'mkt-sentiment', label: '感情曲線' },
    { id: 'mkt-unique-words', label: '視聴者発の人気語 TOP' },
    { id: 'mkt-reach', label: 'リーチ係数' },
    { id: 'mkt-derived', label: '累積コメント数と5分窓' },
    { id: 'mkt-segment', label: 'ユーザーセグメント' },
    { id: 'mkt-top-users', label: 'トップコメンター TOP 20' },
    { id: 'mkt-commenter-follow', label: '数値IDコメンター（フォロー情報）' },
    { id: 'mkt-commenter-follow-analytics', label: 'フォロー×コメント分析' },
    { id: 'mkt-supporter-power', label: '応援者パワー診断（S/A/B/C/D/E）' },
    { id: 'mkt-interest-arrival', label: '興味タグ別来場' },
    { id: 'mkt-thumb-grid', label: `${mktFaceWord(view)}付きユーザー一覧` },
    { id: 'mkt-vpos', label: '再生位置の三分割' },
    { id: 'mkt-hour', label: '時間帯ヒートマップ' },
    { id: 'mkt-json', label: '表計算・ツール向け JSON' },
    { id: 'mkt-platform-dedicated', label: videoChapterWord ? `この${videoChapterWord}の記録` : 'この配信の記録' },
    { id: VIDEO_CHAPTER_ID, label: videoChapterTocLabel(videoReportIn || {}) },
    { id: 'mkt-support-flow', label: '登録・応援してくれた人の流れ' },
    { id: 'mkt-streamer-moments', label: 'この配信の山' }
  ];
  if (view) {
    const concurrentItem = allTocItems.find((t) => t.id === 'mkt-concurrent');
    if (concurrentItem) concurrentItem.label = view.concurrentHeading;
    const leadItem = allTocItems.find((t) => t.id === 'mkt-participation-lead');
    if (leadItem) leadItem.label = 'コメント参加';
    const summaryItem = allTocItems.find((t) => t.id === 'mkt-data-summary');
    if (summaryItem) summaryItem.label = '配信の記録サマリ';
    const giftItem = allTocItems.find((t) => t.id === 'mkt-gift-ledger');
    if (giftItem && view.giftWord) giftItem.label = `${view.giftWord}の履歴`;
  }

  yield;
  // v0.1.613: フォロー×コメント分析と応援者パワー診断は同じ buildCommenterFollowAnalytics を
  //   別々に呼んでおり(従来は同一 HTML 内で 2 回)、数千コメンターでは重複計算が DL 遅延の原因
  //   だった。ここで includeSupporterPower=true 込みで 1 回だけ計算し、両セクションに共有する。
  //   結果は従来 (sectionCommenterFollowAnalytics) の出力 fields の厳密な superset なので互換。
  //   precomputed を渡さない呼び出し(他テスト等)では各セクションが従来通り内部計算する。
  const cfaAnalyticsShared = hide.has('mkt-commenter-follow-analytics') ? null : (() => {
    const ac = Array.isArray(r.allNumericCommenters) ? r.allNumericCommenters : [];
    if (!ac.length) return null;
    return buildCommenterFollowAnalytics(ac, {
      commenterFollowDataset: r.commenterFollowDataset,
      excludeUserId: broadcasterUserId,
      priorFollowEntries: r.commenterFollowPriorEntries,
      followingListMap: r.commenterFollowingListCache,
      followingListCoverage: r.followingListCoverage,
      durationMs: Math.max(0, Number(r.durationMinutes) || 0) * 60_000,
      includeSupporterPower: true,
      supporterPowerTopN: 10
    });
  })();

  yield;
  // v0.1.1854: りんく「作戦会議とか定型文はいらない・もっと有益なデータに」。どの配信でも同じになる案内・助言・声かけ例の章
  //   (このページでできること/りんく達から/分析スキル/ハーネス/作戦会議・応援が増えそうな時間・初見さん・切り抜き・お返し・お願い・注意/
  //   ファネル優先度・層別の使い方/各グラフ後の助言カード)は出さない。数字の章を「要点→視聴維持→流れ→応援者→ギフト→過去比較→記録」の順に並べる。
  const followerSeries = followerSeriesForPlatform(view ? view.id : 'niconico', opts.followerSamples, { endedAtMs: opts.followerEndedAtMs });
  const estimatedViewerSpendDisps = (() => {
    if (!view) {
      const nicoGiftPts =
        positiveMarketingNumber(nicoOfficialPoints.giftPoints) ||
        positiveMarketingNumber(giftMomentum?.totals?.totalPoints);
      const nicoTh = formatStreamerTakeHomeDisplay('niconico', null);
      return [...formatEstimatedViewerSpendDisplays(estimateNiconicoGiftSpendJpy(nicoGiftPts)).map((d) => ({ ...d, text: reportMoneyText(d.text) })),
        { key: nicoTh.key, label: nicoTh.label, text: reportMoneyText(nicoTh.text), title: nicoTh.title, note: nicoTh.note, sourceUrl: '', asOf: '' }];
    }
    const viewer = formatEstimatedViewerSpendDisplays(estimateViewerSpendFromComments(view.id, allCommentsRaw)).map((d) => ({ ...d, text: reportMoneyText(d.text) }));
    // 配信者の受取（推定）。公式の率・単価があるサービス(YouTube・Kick・Twitch)だけ金額、ほかは理由つきの「—」(v0.1.2227)
    if (!MARKETING_TAKE_HOME_PLATFORMS.has(view.id)) return viewer;
    const th = formatStreamerTakeHomeDisplay(view.id, estimateStreamerTakeHomeFromComments(view.id, allCommentsRaw));
    return [...viewer, { key: th.key, label: th.label, text: reportMoneyText(th.text), title: th.title, note: th.note, sourceUrl: th.sourceUrl, asOf: th.asOf }];
  })();
  // v0.1.2207: 前回までの配信との応援の比較(同じサービスの直近 4 配信まで・同じ式)。重い書き出しでは計算しない。
  const supportCompare = view && opts.slimForHeavyExport !== true
    ? buildSupportCompareRows(view.id, allCommentsRaw, pastBroadcasts)
    : null;
  yield;
  const supportArrivalHtml = hide.has('mkt-support-arrival') ? '' : sectionSupportArrivalHtml({
    platformId: view ? view.id : 'niconico',
    comments: allCommentsRaw,
    giftEvents: view ? [] : giftEventsForAnalytics,
    startedAtMs: typeof opts.programStartAtMs === 'number' ? opts.programStartAtMs : undefined,
    maskShare,
    ...(Array.isArray(opts.followerSamples) && opts.followerSamples.length ? { followerSamples: opts.followerSamples, followerEndedAtMs: opts.followerEndedAtMs } : {}),
    speechLog: opts.speechLog,
  });
  const speechReactionHtml = hide.has('mkt-speech-reaction') ? '' : sectionSpeechReactionHtml({
    platformId: view ? view.id : 'niconico',
    speechLog: opts.speechLog,
    comments: allCommentsRaw,
    giftEvents: view ? [] : giftEventsForAnalytics,
    maskShare,
  });
  yield;
  const atmosphereHtml = yield* sectionAtmosphereBalanceSteps(commentsForSeries, {
    maskShare,
    // 時間帯の区切りは配信開始から(vpos は vposBaseTime から数える・lib/vposBase.js)
    vposBaseAtMs: opts.vposBaseAtMs,
    programBeginAtMs: opts.programStartAtMs,
    imageDataUrlMap: opts.yukkuriImageDataUrlMap,
    withTimeline: !hide.has('mkt-atmosphere-timeline'),
  });
  yield;
  const officialGiftPtsRaw = !view
    ? (positiveMarketingNumber(nicoOfficialPoints.giftPoints) ||
      positiveMarketingNumber(opts.officialGiftPts))
    : positiveMarketingNumber(opts.officialGiftPts);
  const cheers = yield* marketingCheersSteps({
    comments: allCommentsRaw,
    earlierBroadcasts: opts.earlierBroadcasts,
    isVideo: resolveOperatorContentKind({ contentKind, liveId: r.liveId, platformId: view ? view.id : 'niconico', pageFacts }) === 'video',
    broadcasterUserId,
    broadcasterName: String(opts.broadcasterName || ''),
    vposBaseAtMs: opts.vposBaseAtMs,
    programBeginAtMs: opts.programStartAtMs,
  });
  yield;
  const operatorModel = buildOperatorReportModel({
    cheers,
    liveId: r.liveId,
    platformId: view ? view.id : 'niconico',
    contentKind,
    pageKind,
    comments: allCommentsRaw,
    pastBroadcasts,
    // 同じ配信者の配信だと確かめられた過去の配信(「今回は見かけなかった人」はこれだけで数える)。
    pastSameBroadcasterLiveIds: Array.isArray(opts.pastSameBroadcasterLiveIds) ? opts.pastSameBroadcasterLiveIds : undefined,
    pageFacts,
    pageCount,
    visitorCount: view ? undefined : (audienceGap && audienceGap.totalVisitors > 0 ? audienceGap.totalVisitors : opts.visitorCount),
    concurrentPeak: concurrentPeak && Number(concurrentPeak.peakValue) > 0 ? concurrentPeak.peakValue : undefined,
    viewerSurge: view ? viewerSurgeReportSummary({ platformId: view.id, sessionRows: sessionSummaryRows, comments: allCommentsRaw }) : null,
    officialGiftPts: officialGiftPtsRaw || undefined,
    relatedChip: opts.relatedChip || null,
    videoThreads: Array.isArray(opts.videoThreads) ? opts.videoThreads : [],
    broadcastTitle: titleToShow(opts.broadcastTitle),
    broadcasterUserId,
    broadcasterName: String(opts.broadcasterName || ''),
    liveIcons: opts.liveIcons && typeof opts.liveIcons === 'object' ? opts.liveIcons : undefined,
    // 2026-12-17: 「よく書いてくれた人」に、分かっているコメントした人の登録者数・フォロワー数を出す
    influenceCache,
    followerSamples: opts.followerSamples,
    followerEndedAtMs: opts.followerEndedAtMs,
  });
  yield;
  let bodyHtml = `${atmosphereHtml}\n${supportArrivalHtml ? `${supportArrivalHtml}\n` : ''}${speechReactionHtml ? `${speechReactionHtml}\n` : ''}__NL_TOC_PLACEHOLDER__
${sectionHeroCard(r, broadcastNarrative?.summaryLine || '', maskShare, view ? null : audienceGap) + (view ? chapter('mkt-platform-dedicated', () => sectionPlatformDedicatedHtml(allCommentsRaw, view, pageCount, pageFacts, { estimatedSpends: estimatedViewerSpendDisps, supportCompare, ...(videoChapterWord ? { programWord: videoChapterWord } : {}) })) + chapter('mkt-support-flow', () => sectionSupportFlowHtml(allCommentsRaw, view, { maskShare })) + chapter('mkt-streamer-moments', () => sectionStreamerMomentsHtml(allCommentsRaw, view, sessionSummaryRows, pageCount)) : '')}
${idWrap('mkt-kpi', sectionKpi(r, view ? null : audienceGap, followerSeries, view ? [] : estimatedViewerSpendDisps, !hide.has('mkt-kpi-time')))}
${chapter('mkt-data-summary', () => view ? sectionPlatformSummaryHtml(r, view, concurrentSeries, concurrentPeak, pageCount) : sectionMarketingDataSummary(marketingDataSummary))}
${chapter('mkt-participation-lead', () => (view ? sectionParticipationForPlatform(r, view, pageCount) : sectionAudienceParticipationLead(audienceGap, r, supportParticipation)))}${view ? chapter('mkt-concurrent', () => sectionViewerSurgeHtml({ platformId: view.id, concurrentLabel: view.concurrentLabel, sessionRows: sessionSummaryRows, comments: allCommentsRaw })) : ''}
${hide.has('mkt-audience-gap') ? '' : sectionAudienceEngagementGap(audienceGap, r)}`;
  yield;
  bodyHtml += `
${chapter('mkt-viewer-retention', () => buildViewerRetentionSectionHtml(viewerRetention, { maskShare, identiconResolver, retentionExcludeNote: view ? view.retentionExcludeNote : '', platformId: marketingRenderCtx.platformId, audienceParticipation: { shareText: operatorModel.commentShareSub, commenterCount: operatorModel.commenterCount, whole: operatorModel.audienceWhole } }))}
${chapter('mkt-survival', () => sectionSurvivalCurve(survivalCurve))}
${chapter('mkt-quarter', () => idWrap('mkt-quarter', sectionQuarterEngagement(r)))}
${chapter('mkt-new-vs-repeat', () => newVsRepeatBasis.ok ? sectionNewVsRepeat(newVsRepeat) : sectionNewVsRepeatUnavailable(newVsRepeatBasis.note))}
${chapter('mkt-departed', () => sectionDepartedHeavy(departedHeavy, maskShare, identiconResolver, view))}
${chapter('mkt-attendance', () => sectionAttendanceMatrix(attendanceMatrix, maskShare, identiconResolver, view))}`;
  yield;
  bodyHtml += `
${chapter('mkt-narrative', () => idWrap('mkt-narrative', sectionBroadcastNarrative(broadcastNarrative, maskShare)))}
${chapter('mkt-timeline', () => idWrap('mkt-timeline', sectionTimeline(r)))}`;
  yield;
  bodyHtml += `
${chapter('mkt-velocity', () => sectionCommentVelocityCurve(velocityTimeline))}
${chapter('mkt-concurrent', () => sectionConcurrentTimeline(concurrentSeries, concurrentPeak, view))}
${chapter('mkt-silence', () => sectionSilenceZones(silenceZones))}
${chapter('mkt-laughter', () => sectionLaughterDensity(laughterDensity))}
${chapter('mkt-sentiment', () => sectionSentimentCurve(sentimentCurve))}
${chapter('mkt-fatigue', () => sectionCommentFatigue(commentFatigue, view))}
${chapter('mkt-derived', () => idWrap('mkt-derived', sectionDerivedTimeline(r)))}
${idWrap('mkt-content', sectionContentShape(r, view))}
${sectionUniqueWordSuggestions(uniqueWords, pageKind === 'live' || pageKind === 'recording')}
${chapter('mkt-echo', () => sectionEchoBursts(echoPropagation, echoSync))}
${chapter('mkt-talent-peak', () => sectionTalentPeak(talentPeaks))}`;
  yield;
  bodyHtml += `
${idWrap('mkt-top-users', sectionTopUsers(r, maskShare, identiconResolver, broadcasterUserId))}
${idWrap('mkt-segment', sectionSegment(r))}
${chapter('mkt-supporter-chikuran', () => sectionSupporterChikuranBeta(supporterChikuran, maskShare, identiconResolver, view))}
${chapter('mkt-cross-supporter-ranking', () => sectionCrossSupporterRanking(crossSupporterRanking, pastBroadcastsForLayer.length, maskShare))}
${chapter('mkt-first-second', () => sectionFirstSecondLatency(firstSecondLatency))}
${chapter('mkt-keyboard', () => sectionKeyboardTypes(keyboardTypes))}`;
  yield;
  bodyHtml += `
${hide.has('mkt-commenter-follow') ? '' : idWrap('mkt-commenter-follow', sectionCommenterFollowDirectory(r, maskShare, identiconResolver, broadcasterUserId))}
${hide.has('mkt-commenter-follow-analytics') ? '' : sectionCommenterFollowAnalytics(r, maskShare, broadcasterUserId, { precomputedAnalytics: cfaAnalyticsShared })}
${hide.has('mkt-supporter-power') ? '' : sectionSupporterPowerDiagnostic(r, maskShare, broadcasterUserId, { precomputedAnalytics: cfaAnalyticsShared }, identiconResolver)}`;
  yield;
  bodyHtml += `
${idWrap('mkt-thumb-grid', sectionUsersWithThumbnails(r, maskShare, identiconResolver, broadcasterUserId, view))}`;
  yield;
  bodyHtml += `
${hide.has('mkt-gift-moments') ? '' : idWrap('mkt-gift-moments', sectionGiftMoments(giftMomentsAnalysis, giftMomentNextLines, maskShare, identiconResolver, view))}${influenceMomentsHtml ? `\n${idWrap('mkt-influence-moments', influenceMomentsHtml)}` : ''}
${hide.has('mkt-gift-deep') ? '' : sectionGiftMomentum(giftMomentum, maskShare, identiconResolver, view)}
${hide.has('mkt-gift-ledger') ? '' : sectionGiftThrowLedger(giftThrowLedger, maskShare, identiconResolver, view)}`;
  yield;
  bodyHtml += `
${hide.has('mkt-supporters-gifts') ? '' : sectionSupportersGiftsHtml(supportersGiftsRows, {
  maskShare,
  renderIdentity: (row) => giftLedgerUserIdentityCells({ userId: row.userId, senderLabel: row.label, senderAvatarUrl: row.avatarUrl }, maskShare, identiconResolver),
  view
})}`;
  yield;
  bodyHtml += `
${hide.has('mkt-ad-observed') ? '' : idWrap('mkt-ad-observed', adObservedHtml)}
${hide.has('mkt-event-ranking') ? '' : idWrap('mkt-event-ranking', sectionEventRanking(opts.eventRanking, maskShare, opts.broadcasterProfile ?? null))}`;
  yield;
  bodyHtml += `
${chapter('mkt-recent-cmp', () => sectionRecentComparison(recentComparison))}
${chapter('mkt-growth-meter', () => sectionGrowthMeter(growth, '今回の総コメント数'))}
${chapter('mkt-opening-five', () => sectionOpeningFivePrediction(openingFivePts))}
${chapter('mkt-waveform', () => sectionWaveformSimilarity(similarBroadcasts))}
${hide.has('mkt-reach') ? '' : sectionReachCoefficient(reach, view)}
${chapter('mkt-weekday-heat', () => sectionWeekdayHourHeatmap(weekdayHourHeat))}
${hide.has('mkt-interest-arrival') ? '' : sectionInterestArrival(r)}
${hide.has('mkt-vpos') ? '' : idWrap('mkt-vpos', sectionVposThirds(r))}
${chapter('mkt-hour', () => idWrap('mkt-hour', sectionHourHeatmap(r)))}
${hide.has('mkt-ext-links') ? '' : idWrap('mkt-ext-links', sectionBroadcasterExternalLinks(opts.noopenerLinks))}`;
  yield;
  bodyHtml += `
${chapter('mkt-media-kit-section', () => typeof opts.mediaKitHtml === 'string' ? sectionMediaKitHtml(opts.mediaKitHtml) : '')}
${typeof opts.htmlReportHtml === 'string' ? sectionHtmlReportChapter(opts.htmlReportHtml) : ''}`;
  // 動画・録画の章は折りたたみ(詳しい分析)の外、運営者向けのまとめの直後に置く。目次からも飛べるようにする
  // 本文は数 MB になる。目次の章ごとに本文を頭から探し直さず、id="…" を1回の走査で集めてから引く(結果は includes と同じ)。
  yield;
  const bodyIds = collectIdAttrValues(bodyHtml);
  const tocItems = allTocItems.filter(
    (t) => (t.id.includes('"') ? bodyHtml.includes(`id="${t.id}"`) : bodyIds.has(t.id)) || (videoChapterHtml !== '' && t.id === VIDEO_CHAPTER_ID)
  );
  const finalBody = bodyHtml.replace('__NL_TOC_PLACEHOLDER__', sectionToc(tocItems));


  // 配信者プロフィールカード（名前リンク＋アイコン＋LV＋プロフィール/欲しいものリスト等）。
  // 取得できた項目だけ表示。未取得なら空＝カードごと省略。
  const broadcasterProfileCardHtml = buildBroadcasterProfileMarketingCardHtml(
    hidePoster ? null : (opts?.broadcasterProfile ?? null),
    // フォロワー数の呼び方を横の欄・KPI と同じサービスの言葉にする(YouTube=チャンネル登録者・ミクチャ=ファン・ツイキャス=サポーター)
    { platformId: view ? view.id : 'niconico', creatorNoun: creatorNounFor(view ? view.id : 'niconico', pageKind) }
  );

  yield;
  const operatorHtml = renderOperatorReportHtml(operatorModel, { maskShare, identiconResolver });
  yield;
  // Instagram の投稿は、読む人が知りたい順の7章を本文にする。今までの表は消さず、折りたたみの中へ移す
  const igPerson = pageKind === 'post' && videoReportIn ? instagrammerPartsHtml({ ...videoReportIn, instagrammerMask: maskShare }) : null;
  const igPostHtml = pageKind === 'post' && videoReportIn
    ? igPostReportHtml(buildIgPostReport(igPostReportInput({ videoReport: videoReportIn, comments: allCommentsRaw, followerTextOf: mktInfluenceLabel, profileHtml: igPerson?.profileHtml || (maskShare ? '' : broadcasterProfileCardHtml), compareHtml: igPerson?.compareHtml })), { maskShare })
    : '';
  const summaryHtml = `${operatorHtml}${videoChapterHtml ? `\n${videoChapterHtml}` : ''}`;
  const appendixHtml = wrapLegacyAnalysisAppendix(
    `${igPostHtml ? `${summaryHtml}\n` : ''}${finalBody}\n${idWrap('mkt-json', sectionMachineReadableJson(embedJson, maskShare))}`
  );
  const programWord = operatorModel.programWord || '配信';
  const serviceLabel = operatorServiceLabel(operatorModel.platformId, operatorModel.contentKind);
  const publicId = operatorPublicId({
    platformId: operatorModel.platformId,
    liveId: r.liveId,
    watchId: String(opts.watchId || /** @type {{ videoId?: string }|null} */ (pageFacts)?.videoId || ''),
    publicId: String(opts.publicId || ''),
  });
  const pageTitle = operatorModel.title
    ? `${operatorModel.title} — この${programWord}の記録`
    : (publicId ? `この${programWord}の記録 — ${publicId}` : `この${programWord}の記録`);
  const headerTitle = operatorModel.title || `この${programWord}の記録`;
  const subId = publicId || (operatorModel.title ? '' : r.liveId);

  const pageHtml = `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(pageTitle)}</title>
${buildSectionRevealBootScriptHtml()}
${faceOnErrorScriptHtml()}
<style>${CSS_BODY}${ATMOSPHERE_REPORT_CSS}${OPERATOR_REPORT_CSS}${igPostHtml ? IG_POST_REPORT_CSS : ''}${SUPPORTERS_GIFTS_CSS}${BROADCASTER_PROFILE_MARKETING_CSS}${yukkuriBroadcastSummaryEmbeddedCss()}${mangaBroadcastSummaryEmbeddedCss()}</style>
</head>
<body class="mkt-shell--warm">
<header class="mkt-header">
<p class="mkt-header__kicker">${escapeHtml(serviceLabel)} の記録 ・ 運営者向け</p>
<h1 class="mkt-header__title">${escapeHtml(headerTitle)}</h1>
<p class="mkt-header__sub">${subId ? `${escapeHtml(subId)} — ` : ''}${new Date().toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })} 出力${escapeHtml(subSuffix)}${timeSpan.windowed ? ` · 速さ・笑い・気分はコメント全部を${formatBucketMsJa(velocityTimeline.bucketMs || 60_000)}ごとに、沈黙・疲れは新しい側7日分(件数・人数は全件)` : ''}</p>
<p class="mkt-header__source">このレポートに出すのは、このPCに残っている記録と、書き出したときに画面に出ていたものだけです。分からない項目は載せていません。</p>
</header>
<main class="mkt-main">
${igPostHtml || `${broadcasterProfileCardHtml}\n${summaryHtml}`}
${appendixHtml}
</main>
<footer class="mkt-footer">君斗りんくの追憶のきらめき · この${escapeHtml(programWord)}の記録（手元用） — ${escapeHtml(`${formatBroadcastDateYmdJst(Date.parse(exportedAtIso))} ${formatClockJst(Date.parse(exportedAtIso))}`)} 書き出し</footer>
${buildSectionRevealScriptHtml()}
${MARKETING_RENDER_IDLE_SCRIPT_HTML}
</body></html>`;
  yield;
  return eagerInlineImages(pageHtml);
}

/**
 * 分析レポートの HTML を一度に作る(同期)。中身は {@link buildMarketingDashboardHtmlAsync} と1バイトも同じ。
 * @param {MarketingReport} r
 * @param {Parameters<typeof marketingDashboardHtmlSteps>[1]} [opts]
 * @returns {string}
 */
export function buildMarketingDashboardHtml(r, opts = {}) {
  const closeEmotionMemo = openReportEmotionMemo();
  try {
    const it = marketingDashboardHtmlSteps(r, opts);
    let step = it.next();
    while (!step.done) step = it.next();
    return step.value;
  } finally {
    closeEmotionMemo();
  }
}

/** 章の合間にブラウザへ手を返す(scheduler.yield → MessageChannel → setTimeout 0)。裏のタブでも遅れない順。 */
export function yieldBetweenMarketingSteps() {
  try {
    const sched = /** @type {any} */ (globalThis).scheduler;
    if (sched && typeof sched.yield === 'function') return sched.yield();
  } catch {
    /* 次へ */
  }
  if (typeof MessageChannel === 'function') {
    return new Promise((resolve) => {
      const ch = new MessageChannel();
      ch.port1.onmessage = () => {
        ch.port1.close();
        resolve(undefined);
      };
      ch.port2.postMessage(0);
    });
  }
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * 分析レポートの HTML を、分析の章ごとにブラウザへ手を返しながら作る(遅い PC で画面が何秒も固まらないように)。
 * 計算の順番・中身は同期版と同じ(同じ手順を、合間で待つかどうかだけが違う)。
 * @param {MarketingReport} r
 * @param {Parameters<typeof marketingDashboardHtmlSteps>[1]} [opts]
 * @param {() => Promise<unknown>} [yieldFn] 合間の待ち方(試験で差し替える)
 * @returns {Promise<string>}
 */
export async function buildMarketingDashboardHtmlAsync(r, opts = {}, yieldFn = yieldBetweenMarketingSteps) {
  // 同じ本文の気持ちの分類は、このレポートを作る間だけ覚えて章どうしで使い回す(作り終えたら捨てる)
  const closeEmotionMemo = openReportEmotionMemo();
  try {
    const it = marketingDashboardHtmlSteps(r, opts);
    // 組み立て中のサービスは章の関数が引く共有の値。待っている間に別の組み立てが書き換えても戻せるように控える。
    let step = it.next();
    const ctx = { ...marketingRenderCtx };
    while (!step.done) {
      await yieldFn();
      Object.assign(marketingRenderCtx, ctx);
      step = it.next();
    }
    return step.value;
  } finally {
    closeEmotionMemo();
  }
}

/**
 * v0.1.1857: 開いた直後は .mkt-section の content-visibility:auto で速く出し、手が空いたときに1章ずつ
 * visible に切り替える。auto のままだと、スクロールで章が画面に入るたびに配置と描画をやり直す
 * (実ファイル lv351735139 で、スクロール中の配置 44回・183ms → 切替後 8回・10ms)。
 * 一度に全部切り替えると約0.5秒固まるので、1章ずつ requestIdleCallback で進める。
 */
export const MARKETING_RENDER_IDLE_SCRIPT_HTML = `<script>(function(){var q=[].slice.call(document.querySelectorAll('.mkt-section'));var idle=window.requestIdleCallback||function(cb){return setTimeout(function(){cb({timeRemaining:function(){return 8}})},50)};function step(d){while(q.length&&d.timeRemaining()>4){q.shift().style.contentVisibility='visible'}if(q.length)idle(step)}function go(){idle(step)}if(document.readyState==='complete')go();else window.addEventListener('load',go)})();</script>`;

/**
 * 文字列の中の `id="…"` の値を全部集める。`html.includes(\`id="${x}"\`)` と同じ答えを、何度引いても1回の走査で出す
 * (x に `"` が無いとき。`data-uid="…"` のように前に文字が付いた所も includes と同じく数える)。
 * @param {string} html
 * @returns {Set<string>}
 */
export function collectIdAttrValues(html) {
  const s = String(html);
  /** @type {Set<string>} */
  const ids = new Set();
  for (let p = s.indexOf('id="'); p !== -1; p = s.indexOf('id="', p + 1)) {
    const end = s.indexOf('"', p + 4);
    if (end === -1) break;
    ids.add(s.slice(p + 4, end));
  }
  return ids;
}

/**
 * v0.1.1856: HTML の中に埋め込んだ画像(data: の identicon 等)は遅延読み込みをやめる。
 *   実測(lv351735139・画像1203枚): loading="lazy" のままだと、スクロールするたびに数百枚の SVG を
 *   その場で読み込み・描き直し、スクロールが重かった。手元のデータなので最初に読んでおけば済む。
 *   ネットの画像(ニコニコのサムネ)は遅延読み込みのまま(全部を一度に取りに行かない)。
 * @param {string} html
 */
export function eagerInlineImages(html) {
  return String(html).replace(/<img\b[^>]*>/g, (tag) =>
    /\ssrc="data:/.test(tag) ? tag.replace(/\sloading="lazy"/, '') : tag
  );
}

/**
 * watch スナップショットの noopenerLinks（支援物資・Amazon 欲しいものリスト・外部リンク等）を
 * リンクチップとして出す。http/https のみ・最大 20 件。空なら省略。
 *
 * @param {Array<{ text?: string, href?: string }>|undefined|null} links
 * @returns {string}
 */
function sectionBroadcasterExternalLinks(links) {
  if (!Array.isArray(links) || links.length === 0) return '';
  const seen = new Set();
  const chips = [];
  for (const l of links) {
    const href = String(l?.href || '').trim();
    if (!/^https?:\/\//i.test(href) || seen.has(href)) continue;
    seen.add(href);
    let label = String(l?.text || '').replace(/\s+/g, ' ').trim();
    if (!label) {
      try {
        label = new URL(href).hostname.replace(/^www\./, '');
      } catch {
        label = href;
      }
    }
    if (label.length > 60) label = `${safeSlice(label, 57)}…`;
    chips.push(
      `<a class="mkt-ext-link-chip" href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>`
    );
    if (chips.length >= 20) break;
  }
  if (chips.length === 0) return '';
  return `<section class="mkt-section mkt-section--ext-links" aria-label="支援物資・外部リンク">
<h2>🔗 支援物資・外部リンク</h2>
<p class="mkt-note">配信ページに記載された外部リンク（欲しいものリスト・支援物資・SNS 等）です。リンク先は配信者の管理下にあります。</p>
<div class="mkt-ext-link-chips">${chips.join('')}</div>
</section>`;
}

/**
 * 0.1.22 (W): 既存 sectionXxx() の出力に id 属性を後付けで挟むラッパ。
 * 既存セクションを書き換えずアンカーリンクの target にできるようにする。
 * @param {string} id
 * @param {string} html
 */
function idWrap(id, html) {
  if (!html) return '';
  // 既存実装は `<section class="mkt-section">...` で始まるので最初の出現箇所だけ id を差し込む。
  return html.replace(/<section\b/, `<section id="${id}"`);
}

/**
 * 0.1.15 (L): サムネ付きユーザー一覧。「数値 ID（個人サムネ or ニコ既定）」と
 * 「匿名（identicon）」を別の <ol> に分けてカテゴリ感を出す。0.1.12 では同じ grid に
 * 混在していて視覚的にうるさかったというユーザー報告に対応。
 *
 * 共有向け伏せ字（maskShare=true）はアイコン残存で識別される懸念があるため、
 * セクションごと出力しない（従来挙動を維持）。
 *
 * 0.1.17 (R): broadcasterUserId を受け取り、配信者本人を一覧から除外する。
 *
 * @param {MarketingReport} r
 * @param {boolean} maskShare
 * @param {((uid: string) => string) | undefined} identiconResolver
 * @param {string} [broadcasterUserId]
 * @param {ReturnType<typeof marketingViewFor>} [view]
 */
function sectionUsersWithThumbnails(r, maskShare, identiconResolver, broadcasterUserId, view = null) {
  if (maskShare) return '';
  if (!Array.isArray(r.topUsers) || r.topUsers.length === 0) return '';

  // 件数の多い順に種別ごと 60 名まで(集計で選んだ人。古い形のレポートは上位の人)
  const gridUsers = Array.isArray(r.thumbGridUsers) && r.thumbGridUsers.length ? r.thumbGridUsers : r.topUsers;
  const { numericIdUsers, anonymousUsers } = categorizeUsersForThumbGrid(
    gridUsers,
    {
      identiconResolver,
      maxNumeric: MARKETING_THUMB_GRID_MAX_PER_KIND,
      maxAnonymous: MARKETING_THUMB_GRID_MAX_PER_KIND,
      broadcasterUserId
    }
  );

  if (numericIdUsers.length === 0 && anonymousUsers.length === 0) return '';

  /** @type {Map<string, import('./marketingAggregate.js').UserCommentProfile>} */
  const followByUid = new Map();
  for (const u of r.allNumericCommenters || []) {
    const uid = String(u.userId || '').trim();
    if (uid) followByUid.set(uid, u);
  }

  /**
   * @param {import('./userThumbGrid.js').ResolvedThumbGridUser} u
   * @returns {string}
   */
  const cellHtml = (u) => {
    const uidForLabel = u.userId || UNKNOWN_USER_KEY;
    const rawLabel = marketingVisibleName(u.userId, u.nickname || '');
    const labelHtml = buildUserProfileLinkedLabelHtml(uidForLabel, rawLabel);
    const countText = `${u.count}件`;
    const followHtml = followerInlineHtml(followByUid.get(String(u.userId || '')) || { userId: u.userId }, maskShare);
    const avatarInner = `<span class="mkt-thumb-grid__avatar-wrap"><img class="mkt-thumb-grid__avatar" src="${escapeHtml(u.thumbSrc)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" ${faceOnErrorAttr(u.thumbSrc, u.userId)}></span>`;
    // 2026-07-31(ユーザー要望): 名前とIDで絞り込めるようにする。「あの人を探したいのに
    //   アイコンが並んでいるだけで見つけられない」という指摘への回答。
    //   HTMLレポート側の検索(htmlReportDocument.js:1610)と同じ data-search 方式に揃える。
    const searchHay = `${rawLabel} ${uidForLabel}`.toLowerCase();
    return `<li class="mkt-thumb-grid__cell" data-search="${escapeAttr(searchHay)}">
${wrapThumbWithProfileLink(u.userId, avatarInner)}
<span class="mkt-thumb-grid__label">${labelHtml}</span>
${followHtml}
<span class="mkt-thumb-grid__count">${escapeHtml(countText)}</span>
</li>`;
  };

  const numericBlock =
    numericIdUsers.length > 0
      ? `<h3 class="mkt-thumb-grid__heading">${view ? escapeHtml(view.thumbIdHeading) : '数値 ID（個人サムネ・ニコ既定アイコン）'}<span class="mkt-thumb-grid__heading-count">${numericIdUsers.length}名</span></h3>
<ol class="mkt-thumb-grid">${numericIdUsers.map(cellHtml).join('')}</ol>`
      : '';

  const anonymousBlock =
    anonymousUsers.length > 0
      ? `<h3 class="mkt-thumb-grid__heading">匿名（識別子から生成した identicon）<span class="mkt-thumb-grid__heading-count">${anonymousUsers.length}名</span></h3>
<ol class="mkt-thumb-grid">${anonymousUsers.map(cellHtml).join('')}</ol>`
      : '';

  // 2026-07-31(ユーザー要望): 名前・IDで絞り込む検索窓。マーケ分析HTMLには検索が1つも無く
  //   (input要素0個)、アイコンが並ぶだけで「あの人」を探せなかった。HTMLレポート側には
  //   同型の検索があるので、そちらと揃えた data-search 方式にする(新しい仕組みを作らない)。
  //   ★このセクションは各カテゴリ最大60名の上限がある。検索して0件のとき、それが「居ない」
  //     のか「上限で切られた」のか区別できないと誤解を生むので、その旨を結果欄に明記する。
  const searchBoxHtml = `<div class="mkt-thumb-grid__search">
<label class="mkt-thumb-grid__search-label" for="mktThumbGridSearch">名前・ID で絞り込む</label>
<input id="mktThumbGridSearch" class="mkt-thumb-grid__search-input" type="search" placeholder="${view ? escapeAttr(view.searchPlaceholder) : '例: あやりん / 78759947'}" autocomplete="off">
<div id="mktThumbGridSearchResult" class="mkt-note mkt-thumb-grid__search-result" role="status" aria-live="polite"></div>
</div>`;

  return `<section class="mkt-section mkt-section--thumb-grid" aria-label="${escapeAttr(mktFaceWord(view))}付きユーザー一覧">
<h2>${escapeHtml(mktFaceWord(view))}付きユーザー一覧</h2>
<p class="mkt-note">アイコンが解決できた応援ユーザーをコメント件数の多い順、種別ごとに並べました（各カテゴリ最大 60 名）。${view ? escapeHtml(view.thumbIconNote) : 'アイコンは ① 個人サムネ ② ニコ既定アイコン ③ 識別子から生成した identicon の優先順で選びます。'}</p>
${searchBoxHtml}
<p class="mkt-spec-note">${view ? (view.servicePage ? `※ 表示名はコメント記録時点のもの（仕様）。名前が変わった場合、${escapeHtml(view.servicePage)}の最新と異なることがあります。` : '※ 表示名はコメント記録時点のもの（仕様）。') : '※ 表示名はコメント記録時点のもの（仕様）。配信者がニコニコでハンドル名を変更した場合、ここの表示とニコニコの最新表示が異なることがあります。リアルタイム取得は行っていないため（API 連発によるレート制限を避けるため）、最新名は ID クリック先のユーザーページで確認できます。'}</p>
${numericBlock}
${anonymousBlock}
<script>
(function () {
  var input = document.getElementById('mktThumbGridSearch');
  var result = document.getElementById('mktThumbGridSearchResult');
  if (!input || !result) return;
  var section = input.closest('.mkt-section--thumb-grid');
  if (!section) return;
  var cells = Array.prototype.slice.call(section.querySelectorAll('.mkt-thumb-grid__cell'));
  var total = cells.length;
  // ★hay は初回に1度だけ読んで配列に持つ(入力のたびに getAttribute しない)。
  //   セルごとの所属リストも先に控えておき、見出しの表示判定を O(リスト数) で終える。
  var hays = [];
  var lists = [];
  var cellList = [];
  for (var p = 0; p < cells.length; p++) {
    hays.push(String(cells[p].getAttribute('data-search') || ''));
    var parent = cells[p].parentElement;
    var li = lists.indexOf(parent);
    if (li === -1) { li = lists.length; lists.push(parent); }
    cellList.push(li);
  }
  var update = function () {
    var kw = String(input.value || '').toLowerCase().trim();
    var visible = 0;
    var liveByList = [];
    for (var z = 0; z < lists.length; z++) liveByList.push(0);
    for (var i = 0; i < cells.length; i++) {
      var hit = !kw || hays[i].indexOf(kw) !== -1;
      cells[i].style.display = hit ? '' : 'none';
      if (hit) { visible++; liveByList[cellList[i]]++; }
    }
    // 見出し(数値ID/匿名)は、その直後のリストが全滅したら一緒に隠す。
    //   ここで querySelector を使うと入力のたびに全走査になり重い(2026-07-31 の実測で
    //   マーケ分析が開かなくなった)。上で数えた件数だけで判定する。
    for (var h = 0; h < lists.length; h++) {
      var list = lists[h];
      if (!list) continue;
      var any = liveByList[h] > 0;
      list.style.display = any ? '' : 'none';
      var heading = list.previousElementSibling;
      if (heading && heading.classList && heading.classList.contains('mkt-thumb-grid__heading')) {
        heading.style.display = any ? '' : 'none';
      }
    }
    if (!kw) {
      result.textContent = '検索対象: ' + total + ' 名';
      return;
    }
    // ★0件のとき「居ない」と誤解させない。この一覧は各カテゴリ最大60名の上限がある。
    result.textContent = visible > 0
      ? '検索結果: ' + visible + ' / ' + total + ' 名'
      : '該当なし（0 / ' + total + ' 名）― この一覧はコメント件数の多い順に各カテゴリ最大 60 名までです。発言が少ない方はここに載らないことがあります。';
  };
  input.addEventListener('input', update);
  update();
})();
</script>
</section>`;
}

/**
 * @param {string} embedJson script 内にそのまま入れる JSON 文字列（先に buildMarketingEmbedScriptInnerText）
 * @param {boolean} maskShare
 */
function sectionMachineReadableJson(embedJson, maskShare) {
  const maskNote = maskShare
    ? 'この出力では共有向けに<strong>伏せ字</strong>を付けており、JSON 内のトップコメンターの表示名・ID も伏せ、アイコン URL は空です。'
    : '手元用のため ID がそのまま入ります。第三者に渡すときは拡張の「伏せ字」チェック付きで書き出してください。';
  return `<section class="mkt-section mkt-section--embed" aria-label="JSON データ">
<h2>表計算・ツール向け JSON</h2>
<p class="mkt-note">${maskNote} 中身は <code>id="nl-marketing-export-v1"</code> の <code>script</code> 要素にあります。</p>
<script type="application/json" id="nl-marketing-export-v1">${embedJson}</script>
</section>`;
}

/** @param {unknown} v */
function finiteIntOrNull(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  return Math.trunc(v);
}

/** @param {unknown} v */
function formatEventRankingNumber(v) {
  const n = finiteIntOrNull(v);
  return n == null ? '—' : n.toLocaleString('ja-JP');
}

/** @param {unknown} v */
function safeEventRankingThumbnailUrl(v) {
  const s = String(v == null ? '' : v).trim();
  return /^https?:/i.test(s) ? s : '';
}

/**
 * @param {EventRankingReportModel | null | undefined} eventRanking
 * @param {boolean} maskShare
 * @param {import('./broadcasterProfileCard.js').BroadcasterProfileModel | null} [broadcasterProfile]
 */
function sectionEventRanking(eventRanking, maskShare, broadcasterProfile) {
  if (!eventRanking || typeof eventRanking !== 'object') return '';
  const model = /** @type {EventRankingReportModel} */ (eventRanking);
  const rows = Array.isArray(model.rows) ? model.rows : [];
  const eventName = String(model.eventName || '').trim();
  const self = model.self && typeof model.self === 'object' ? model.self : null;
  if (!eventName && !self && rows.length === 0) return '';
  // 本人カードの配信者名を可能ならリンク化するための userId（プロフィール由来）。
  const selfUid = String(
    (broadcasterProfile && /** @type {any} */ (broadcasterProfile).userId) || ''
  ).trim();

  const selfRank = self ? finiteIntOrNull(self.rank) : null;
  const selfScore = self ? finiteIntOrNull(self.score) : null;
  const selfDiff = self ? finiteIntOrNull(self.diffToNext) : null;
  const selfName = self ? String(self.broadcasterName || '').trim() : '';
  const nextRankLabel =
    selfRank != null && selfRank > 1 && selfDiff != null && selfDiff > 0
      ? `あと💎${selfDiff.toLocaleString('ja-JP')} で ${selfRank - 1}位`
      : '上位との差分なし';
  const selfHtml = self
    ? `<div class="mkt-event-self" aria-label="本人のイベント順位">
<div class="mkt-event-self__card"><span class="mkt-event-self__label">現在順位</span><strong>${escapeHtml(selfRank == null ? '—' : `${selfRank.toLocaleString('ja-JP')}位`)}</strong></div>
<div class="mkt-event-self__card"><span class="mkt-event-self__label">累計💎</span><strong>${escapeHtml(formatEventRankingNumber(selfScore))}</strong></div>
<div class="mkt-event-self__card"><span class="mkt-event-self__label">${/^\d{1,18}$/.test(selfUid) ? buildUserProfileLinkedLabelHtml(selfUid, selfName || '本人') : escapeHtml(selfName || '本人')}</span><strong>${escapeHtml(nextRankLabel)}</strong></div>
</div>`
    : '';

  const topRows = rows
    .slice(0, 10)
    .map((row) => {
      const rank = finiteIntOrNull(row?.rank);
      const score = finiteIntOrNull(row?.score);
      if (rank == null || rank <= 0) return '';
      const name = String(row?.name || '').trim() || '名無し';
      const rowUid = String(row?.userId || '').trim();
      const nameHtml = /^\d{1,18}$/.test(rowUid)
        ? buildUserProfileLinkedLabelHtml(rowUid, name)
        : escapeHtml(name);
      const thumbSrc = safeEventRankingThumbnailUrl(row?.thumbnailUrl);
      const thumbHtml = wrapThumbWithProfileLink(
        rowUid,
        thumbSrc
          ? `<img class="mkt-event-rank__thumb" src="${escapeAttr(thumbSrc)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" ${faceOnErrorAttr(thumbSrc, rowUid)}>`
          : '<span class="mkt-event-rank__thumb mkt-event-rank__thumb--empty"></span>'
      );
      const anon = row?.isAnonymous === true
        ? '<span class="mkt-event-rank__anon">匿名</span>'
        : '';
      return `<tr>
<td class="mkt-event-rank__rank">${escapeHtml(`${rank}位`)}</td>
<td class="mkt-event-rank__thumb-cell">${thumbHtml}</td>
<td class="mkt-event-rank__name">${nameHtml}${anon}</td>
<td class="mkt-event-rank__score">💎${escapeHtml(formatEventRankingNumber(score))}</td>
</tr>`;
    })
    .filter(Boolean)
    .join('');
  const tableHtml = topRows
    ? `<h3 class="mkt-event-rank__subhead">参加配信者TOP</h3>
<div class="mkt-event-rank__table-wrap"><table class="mkt-event-rank__table"><tbody>${topRows}</tbody></table></div>`
    : '<p class="mkt-note">参加配信者TOPはまだ取得できていません。</p>';
  const staleNote = model.isStale
    ? '<p class="mkt-note mkt-event-rank__stale">少し前に取得した値です。最新の順位とは異なる場合があります。</p>'
    : '';
  const maskNote = maskShare
    ? '<p class="mkt-note">イベント順位は公開ランキング由来のため、共有向け出力でも配信者名を表示します。</p>'
    : '';

  return `<section class="mkt-section mkt-section--event-ranking" aria-label="イベント順位">
<h2>🏆 イベント順位</h2>
${eventName ? `<p class="mkt-event-rank__event-name">${escapeHtml(eventName)}</p>` : ''}
${selfHtml}
${tableHtml}
${staleNote}
${maskNote}
</section>`;
}

/**
 * ヒーローカード: 配信の一言まとめ + 主要3数値を大きく冒頭表示。
 * @param {MarketingReport} r
 * @param {string} summaryLine narrative.summaryLine（なければ空文字）
 * @param {boolean} maskShare
 * @param {import('./audienceEngagementGap.js').AudienceEngagementGap} [gap]
 */
function sectionHeroCard(r, summaryLine, maskShare, gap) {
  const copyId = 'mkt-hero-copy-btn';
  const participation = gap ? resolveCommentParticipation(r, gap) : null;
  const participationLine =
    participation && participation.totalVisitors > 0
      ? `来場${participation.totalVisitors.toLocaleString('ja-JP')}人中${participation.uniqueCommenters.toLocaleString('ja-JP')}人がコメント（${participation.commentParticipationPct}%）`
      : '';
  const participantPeople = resolveParticipantPeople(r);
  // v0.1.2263: 7日を超える幅(動画のコメント)は「何百万分」にせず「コメントの期間 11年3日」(marketingTimeSpan.js)
  const span = marketingSpanDisplay(r.durationMinutes);
  const baseLine = `${r.totalComments.toLocaleString('ja-JP')}件 / ${participantPeople.people.toLocaleString('ja-JP')}人 / ${span.text}`;
  const copyText = maskShare
    ? participationLine ? `${participationLine} · ${baseLine}` : baseLine
    : (summaryLine || (participationLine ? `${participationLine} · ${baseLine}` : baseLine));
  const copyScript = `<script>
(function(){
  var btn=document.getElementById('${copyId}');
  if(!btn)return;
  btn.addEventListener('click',function(){
    var t=${JSON.stringify(copyText).replace(/</g, '\\u003c')};
    function done(ok){btn.textContent=ok?'✅ コピーしました':'コピーできませんでした';setTimeout(function(){btn.textContent='📋 一言まとめをコピー';},2000);}
    function fb(){var ok=false;try{var ta=document.createElement('textarea');ta.value=t;document.body.appendChild(ta);ta.select();ok=document.execCommand('copy');ta.remove();}catch(e){}done(ok);}
    if(navigator.clipboard){navigator.clipboard.writeText(t).then(function(){done(true);},fb);}else{fb();}
  });
})();
</script>`;
  const participationStat =
    participation && participation.totalVisitors > 0
      ? `<span class="mkt-hero-stat mkt-hero-stat--participation"><span class="mkt-hero-stat__val">${escapeHtml(`${participation.uniqueCommenters.toLocaleString('ja-JP')}/${participation.totalVisitors.toLocaleString('ja-JP')}`)}</span><span class="mkt-hero-stat__label">コメント参加（${escapeHtml(String(participation.commentParticipationPct))}%）</span></span>
<span class="mkt-hero-stat__sep">·</span>`
      : '';
  return `<section class="mkt-section mkt-hero-card" aria-label="配信ハイライト">
<div class="mkt-hero-summary">${escapeHtml(copyText)}</div>
<div class="mkt-hero-stats">
${participationStat}<span class="mkt-hero-stat"><span class="mkt-hero-stat__val">${escapeHtml(r.totalComments.toLocaleString('ja-JP'))}</span><span class="mkt-hero-stat__label">コメント</span></span>
<span class="mkt-hero-stat__sep">·</span>
<span class="mkt-hero-stat"><span class="mkt-hero-stat__val">${escapeHtml(participantPeople.people.toLocaleString('ja-JP'))}</span><span class="mkt-hero-stat__label">参加者</span></span>
<span class="mkt-hero-stat__sep">·</span>
<span class="mkt-hero-stat"><span class="mkt-hero-stat__val">${escapeHtml(span.value)}</span><span class="mkt-hero-stat__label">${escapeHtml(span.label)}</span></span>
</div>
${participantPeople.unattributed > 0 ? `<div class="mkt-hero-note">※ID不明のコメント ${escapeHtml(participantPeople.unattributed.toLocaleString('ja-JP'))}件は、誰の発言か分からないため参加者の人数に含めていません</div>` : ''}
<button id="${copyId}" class="mkt-hero-copy">📋 一言まとめをコピー</button>
${copyScript}
</section>`;
}

/** @param {MarketingReport} r @param {import('./audienceEngagementGap.js').AudienceEngagementGap} [gap] @param {ReturnType<typeof followerSeriesForPlatform>} [followerSeries] @param {ReturnType<typeof formatEstimatedViewerSpendDisplays>} [estimatedSpends] */
function sectionKpi(r, gap, followerSeries, estimatedSpends, withTime = true) {
  const participation = gap ? resolveCommentParticipation(r, gap) : null;
  // 大きい数字は数字だけ。時刻・概数・内訳は下の小さい行(sub)へ(v0.1.2315)
  /** @type {{ label: string, value: string, sub?: string, icon: string }[]} */
  const cards = [];
  const spanKpi = marketingSpanDisplay(r.durationMinutes);
  if (followerSeries) {
    const texts = followerKpiTexts(followerSeries);
    cards.push(
      { label: texts.countLabel, value: texts.countValue, sub: texts.countNote, icon: '👤' },
      { label: texts.gainLabel, value: texts.gainedValue, sub: texts.gainedNote, icon: '📈' }
    );
  }
  const spendList = Array.isArray(estimatedSpends) ? estimatedSpends : [];
  for (const sp of spendList) {
    const split = splitKpiText(sp.text);
    cards.push({
      label: sp.label,
      value: split.value,
      sub: split.sub,
      icon: sp.key === 'estimatedViewerConsumption' ? '🎫' : sp.key === 'estimatedStreamerTakeHome' ? '🤝' : '💴'
    });
  }
  if (participation && participation.totalVisitors > 0) {
    cards.push({
      label: 'コメントした人',
      value: `${participation.uniqueCommenters.toLocaleString('ja-JP')}人`,
      sub: `来場 ${participation.totalVisitors.toLocaleString('ja-JP')}人のうち ${participation.commentParticipationPct}%`,
      icon: '🗣️'
    });
  } else if (participation && participation.uniqueCommenters > 0) {
    cards.push({
      label: 'コメントした人',
      value: `${participation.uniqueCommenters.toLocaleString('ja-JP')}人`,
      icon: '🗣️'
    });
  }
  cards.push(
    { label: '総コメント数', value: r.totalComments.toLocaleString('ja-JP'), icon: '💬' },
    { label: 'ユニークユーザー', value: resolveParticipantPeople(r).people.toLocaleString('ja-JP'), icon: '👥' },
    ...(spanKpi.long || !withTime ? [] : [{ label: 'コメント/分', value: String(r.commentsPerMinute), icon: '⚡' }]),
    { label: '平均コメント/人', value: String(r.avgCommentsPerUser), icon: '📈' },
    { label: '中央値/人', value: String(r.medianCommentsPerUser), icon: '📊' },
    // v0.1.2263: 7日を超える幅は「配信時間 N分」「ピーク分 N分目」を出さない(何百万分になる)。期間を年・日で
    ...(spanKpi.long
      ? [{ label: 'コメントの期間', value: spanKpi.value, icon: '⏱️' }]
      : withTime ? [{ label: '記録できた区間の長さ', value: `${r.durationMinutes} 分`, icon: '⏱️' }] : []), // 最初と最後の記録コメントの間(HTML レポートと同じ名前)
    ...(spanKpi.long || !withTime ? [] : [{ label: 'ピーク分', value: `${r.peakMinute} 分目`, sub: `${r.peakMinuteCount} コメント`, icon: '🔥' }])
  );
  // 値の無い「—」のカードは後ろへ(いちばん見たい数字を先に)
  const inner = orderKpiCards(cards)
    .map((c) => kpiCardHtml(c, escapeHtml))
    .join('');
  const spendNote = spendList
    // 出典の無い注記(受取の「—（公式の率が非公開）」)は空の「（出典: ）」を付けない(v0.1.2227)
    .map((sp) => `<p class="mkt-note">${escapeHtml(sp.note)}${sp.sourceUrl ? `（出典: ${escapeHtml(sp.sourceUrl)}）` : ''}</p>`)
    .join('');
  return `<section class="mkt-section"><h2>KPI サマリ</h2><div class="mkt-kpi-grid">${inner}</div>${spendNote}</section>`;
}

/** @param {MarketingReport} r */
function sectionTimeline(r) {
  const tl = r.timeline;
  if (tl.length < 2) return '';
  const maxC = maxOfList(tl.map((b) => b.count));
  const maxU = maxOfList(tl.map((b) => b.uniqueUsers));
  const W = 900;
  const H = 220;
  const pad = 40;
  const innerW = W - pad * 2;
  const innerH = H - pad * 2;
  const n = tl.length;

  const barW = Math.max(1, Math.min(8, innerW / n - 1));
  const bars = tl
    .map((b, i) => {
      const x = pad + (innerW * i) / n;
      const h = (b.count / maxC) * innerH;
      return `<rect x="${x.toFixed(1)}" y="${(pad + innerH - h).toFixed(1)}" width="${barW}" height="${h.toFixed(1)}" fill="#3b82f6" opacity="0.6"><title>${b.minute}分: ${b.count}コメント${b.uniqueUsers > 0 || b.count === 0 ? ` / ${b.uniqueUsers}人` : ''}</title></rect>`;
    })
    .join('');

  const linePts = tl
    .map((b, i) => {
      const x = pad + (innerW * i) / n + barW / 2;
      const y = pad + innerH - (b.uniqueUsers / maxU) * innerH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const yLabelsC = Array.from({ length: 5 }, (_, i) => {
    const v = Math.round((maxC * (4 - i)) / 4);
    const y = pad + (innerH * i) / 4;
    return `<text x="${pad - 4}" y="${y + 4}" text-anchor="end" class="mkt-axis">${v}</text>`;
  }).join('');

  const xLabels = tl
    .filter((_, i) => i % Math.max(1, Math.floor(n / 10)) === 0)
    .map((b) => {
      const x = pad + (innerW * b.minute) / n + barW / 2;
      return `<text x="${x.toFixed(1)}" y="${H - 4}" text-anchor="middle" class="mkt-axis">${b.minute}m</text>`;
    })
    .join('');

  return `<section class="mkt-section">
<h2>コメントタイムライン</h2>
<p class="mkt-note">青バー＝コメント数/分 / オレンジ線＝ユニークユーザー数/分</p>
<div class="mkt-chart-wrap">
<svg viewBox="0 0 ${W} ${H}" class="mkt-svg">
<rect x="${pad}" y="${pad}" width="${innerW}" height="${innerH}" fill="none" stroke="#334155" stroke-width="0.5"/>
${yLabelsC}${xLabels}${bars}
<polyline points="${linePts}" fill="none" stroke="#f97316" stroke-width="2" stroke-linecap="round"/>
</svg>
</div></section>`;
}

/** @param {MarketingReport} r */
function sectionSegment(r) {
  const s = r.segmentCounts;
  const total = Math.max(1, s.heavy + s.mid + s.light + s.once);
  const segs = [
    { label: 'ヘビー（10+）', count: s.heavy, color: '#ef4444' },
    { label: 'ミドル（4-9）', count: s.mid, color: '#f97316' },
    { label: 'ライト（2-3）', count: s.light, color: '#3b82f6' },
    { label: '一見（1）', count: s.once, color: '#94a3b8' }
  ];

  const R = 80;
  const cx = 100;
  const cy = 100;
  let cumAngle = -Math.PI / 2;
  const paths = segs
    .map((sg) => {
      const pct = sg.count / total;
      if (pct <= 0) return '';
      const angle = pct * 2 * Math.PI;
      const x1 = cx + R * Math.cos(cumAngle);
      const y1 = cy + R * Math.sin(cumAngle);
      cumAngle += angle;
      const x2 = cx + R * Math.cos(cumAngle);
      const y2 = cy + R * Math.sin(cumAngle);
      const large = angle > Math.PI ? 1 : 0;
      return `<path d="M${cx},${cy} L${x1.toFixed(2)},${y1.toFixed(2)} A${R},${R} 0 ${large},1 ${x2.toFixed(2)},${y2.toFixed(2)} Z" fill="${sg.color}"><title>${sg.label}: ${sg.count}人 (${(pct * 100).toFixed(1)}%)</title></path>`;
    })
    .join('');

  const legend = segs
    .map(
      (sg) =>
        `<span class="mkt-leg"><span class="mkt-leg__dot" style="background:${sg.color}"></span>${escapeHtml(sg.label)} ${sg.count}人</span>`
    )
    .join('');

  return `<section class="mkt-section">
<h2>ユーザーセグメント</h2>
<p class="mkt-note">コメント回数でユーザーを4層に分類</p>
<div class="mkt-seg-wrap">
<svg viewBox="0 0 200 200" class="mkt-pie">${paths}</svg>
<div class="mkt-seg-legend">${legend}</div>
</div></section>`;
}

/**
 * コメンターのフォロー/フォロワー数チップ（背景巡回で取得できた人のみ）。
 * maskShare 時や未取得時は空。
 * @param {{ userId?: unknown, followerCount?: number, followeeCount?: number, userLevel?: number }} u
 * @param {boolean} maskShare
 * @returns {string}
 */
function followerInlineHtml(u, maskShare) {
  if (maskShare || !u) return '';
  const parts = [];
  if (typeof u.followerCount === 'number' && u.followerCount >= 0) {
    parts.push(`フォロワー ${formatEventRankingNumber(u.followerCount)}`);
  } else {
    const label = mktInfluenceLabel(u.userId);
    if (label) parts.push(label);
  }
  if (typeof u.followeeCount === 'number' && u.followeeCount >= 0) {
    parts.push(`フォロー ${formatEventRankingNumber(u.followeeCount)}`);
  }
  if (typeof u.userLevel === 'number' && u.userLevel > 0) {
    parts.push(`LV${u.userLevel}`);
  }
  if (!parts.length) return '';
  return `<span class="mkt-follow-chip">${escapeHtml(parts.join(' / '))}</span>`;
}

/** フォロー一覧の初期表示行数（スクロール負荷対策。残りはボタンで展開）。 */
const COMMENTER_FOLLOW_TABLE_INITIAL_ROWS = 40;
const COMMENTER_FOLLOW_SCATTER_MAX_POINTS = 600;

/**
 * コメンター一覧の「残りを表示」ボタン用インライン script。
 * @returns {string}
 */
function commenterFollowExpandScriptHtml() {
  return `<script>
(function(){
  var btn=document.querySelector('.mkt-cf-more-btn');
  if(!btn)return;
  btn.addEventListener('click',function(){
    document.querySelectorAll('.mkt-cf-row--hidden').forEach(function(row){
      row.classList.remove('mkt-cf-row--hidden');
    });
    var wrap=btn.closest('.mkt-cf-more-wrap');
    if(wrap)wrap.remove();
  });
})();
</script>`;
}

/**
 * 数値 ID コメンター全員のフォロー/フォロワー付き一覧（取得できた分だけ値あり）。
 * @param {MarketingReport} r
 * @param {boolean} maskShare
 * @param {((uid: string) => string) | undefined} identiconResolver
 * @param {string} [broadcasterUserId]
 * @param {{ sectionId?: string }} [sectionOpts]
 */
function sectionCommenterFollowDirectory(
  r,
  maskShare,
  identiconResolver = undefined,
  broadcasterUserId = '',
  sectionOpts = {}
) {
  const sectionId = String(sectionOpts.sectionId || 'mkt-commenter-follow').trim();
  const src = Array.isArray(r.allNumericCommenters) ? r.allNumericCommenters : [];
  const broadcasterUid = String(broadcasterUserId || '').trim();
  const users = broadcasterUid
    ? src.filter((u) => String(u.userId || '').trim() !== broadcasterUid)
    : src;
  if (!users.length) return '';

  const ds = r.commenterFollowDataset;
  const dsNote =
    ds && typeof ds.withFollowData === 'number' && typeof ds.totalNumericCommenters === 'number'
      ? `（スナップショット: ${ds.withFollowData}/${ds.totalNumericCommenters} 名にフォロー情報）`
      : '';

  const rows = users
    .map((u, i) => {
      const rawLabel = marketingVisibleName(u.userId, u.nickname || '');
      const nameCellHtml = maskShare
        ? escapeHtml(maskLabelForShare(rawLabel))
        : buildUserProfileLinkedLabelHtml(u.userId, rawLabel);
      const badgeHtml = maskShare ? '' : memberAccountBadgeHtml(u.accountStatus);
      const thumbSrc = maskShare
        ? ''
        : resolveReportUserThumbSrc({
            userId: u.userId || '',
            avatarUrl: u.avatarUrl || '',
            identiconResolver
          });
      const thumbInner = thumbSrc
        ? `<img class="mkt-cf-thumb" src="${escapeHtml(thumbSrc)}" alt="" width="28" height="28" loading="lazy" decoding="async" referrerpolicy="no-referrer" ${faceOnErrorAttr(thumbSrc, u.userId)}>`
        : '<span class="mkt-cf-thumb mkt-cf-thumb--empty"></span>';
      const thumbCell = wrapThumbWithProfileLink(u.userId, thumbInner, maskShare);
      const followers =
        typeof u.followerCount === 'number' ? formatEventRankingNumber(u.followerCount) : '—';
      const following =
        typeof u.followeeCount === 'number' ? formatEventRankingNumber(u.followeeCount) : '—';
      const level = typeof u.userLevel === 'number' && u.userLevel > 0 ? String(u.userLevel) : '—';
      const prem =
        u.isPremium === true ? 'プレミアム' : u.isPremium === false ? '一般' : '—';
      const hiddenClass =
        i >= COMMENTER_FOLLOW_TABLE_INITIAL_ROWS ? ' mkt-cf-row mkt-cf-row--hidden' : ' mkt-cf-row';
      return `<tr class="${hiddenClass.trim()}">
<td data-label="#">${i + 1}</td>
<td data-label="サムネ">${thumbCell}</td>
<td data-label="ユーザー" class="mkt-cf-user">${nameCellHtml}${badgeHtml}</td>
<td data-label="コメント">${u.count}</td>
<td data-label="フォロワー" class="mkt-num">${escapeHtml(followers)}</td>
<td data-label="フォロー" class="mkt-num">${escapeHtml(following)}</td>
<td data-label="LV" class="mkt-num">${escapeHtml(level)}</td>
<td data-label="会員">${escapeHtml(prem)}</td>
</tr>`;
    })
    .join('');

  const hiddenCount = Math.max(0, users.length - COMMENTER_FOLLOW_TABLE_INITIAL_ROWS);
  const moreHtml =
    hiddenCount > 0
      ? `<p class="mkt-cf-more-wrap"><button type="button" class="mkt-cf-more-btn">残り ${hiddenCount} 名を表示（スクロール軽量化のため折りたたみ中）</button></p>${commenterFollowExpandScriptHtml()}`
      : '';

  return `<section class="mkt-section mkt-section--commenter-follow" id="${escapeAttr(sectionId)}">
<h2>数値IDコメンター一覧（フォロー情報）</h2>
<p class="mkt-note">記録に現れた数値 ID のユーザー ${users.length} 名をコメント数順に並べ、背景取得できたフォロワー/フォロー/LV/会員情報を載せます${escapeHtml(dsNote ? ` ${dsNote}` : '')}。</p>
<p class="mkt-spec-note">※ フォロー情報は配信中に少数ずつ取得するため、DL時点で未取得の行は「—」です。同じ配信を開いたまま時間を置くか、再DLすると埋まります。横断キャッシュ（24h）で別配信でも再利用します。</p>
<div class="mkt-table-scroll"><table class="mkt-rank mkt-cf-table">
<thead><tr><th>#</th><th>${escapeHtml(mktFaceWord())}</th><th>ユーザー</th><th>コメント</th><th>フォロワー</th><th>フォロー</th><th>LV</th><th>会員</th></tr></thead>
<tbody>${rows}</tbody>
</table></div>
${moreHtml}
</section>`;
}

/** @param {'highFollowerRegulars'|'localEnthusiasts'|'quietSupporters'|'other'} segmentId */
function commenterFollowSegmentColor(segmentId) {
  if (segmentId === 'highFollowerRegulars') return '#38bdf8';
  if (segmentId === 'localEnthusiasts') return '#f59e0b';
  if (segmentId === 'quietSupporters') return '#a78bfa';
  return '#64748b';
}

/** @param {number} value */
function formatCommenterFollowPct(value) {
  return Number.isInteger(value) ? `${value}%` : `${value.toFixed(1)}%`;
}

/**
 * @param {ReturnType<typeof buildCommenterFollowAnalytics>} analytics
 * @returns {string}
 */
function commenterFollowScatterSvg(analytics) {
  const points = analytics.scatterPoints;
  if (points.length === 0) {
    return '<p class="mkt-note">フォロワー数が取れたコメンターがまだいないため、散布図は未表示です。時間を置いて再DLすると点が増えます。</p>';
  }
  const W = 900;
  const H = 320;
  const padL = 62;
  const padR = 24;
  const padT = 22;
  const padB = 46;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;
  const maxX = Math.max(analytics.thresholds.followerCount.threshold, maxOfList(points.map((p) => p.followerCount)));
  const maxY = Math.max(analytics.thresholds.commentCount.threshold, maxOfList(points.map((p) => p.commentCount)));
  /** @param {number} v */
  const xOf = (v) => padL + (Math.max(0, Math.min(maxX, v)) / maxX) * innerW;
  /** @param {number} v */
  const yOf = (v) => padT + innerH - (Math.max(0, Math.min(maxY, v)) / maxY) * innerH;
  const tickValues = [0, 0.25, 0.5, 0.75, 1];
  const xTicks = tickValues
    .map((ratio) => {
      const x = padL + ratio * innerW;
      const value = Math.round(maxX * ratio);
      return `<line x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${padT + innerH}" class="mkt-cfa-grid-line"></line><text x="${x.toFixed(1)}" y="${H - 18}" text-anchor="middle" class="mkt-axis">${formatEventRankingNumber(value)}</text>`;
    })
    .join('');
  const yTicks = tickValues
    .map((ratio) => {
      const y = padT + innerH - ratio * innerH;
      const value = Math.round(maxY * ratio);
      return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${padL + innerW}" y2="${y.toFixed(1)}" class="mkt-cfa-grid-line"></line><text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" class="mkt-axis">${formatEventRankingNumber(value)}</text>`;
    })
    .join('');
  const thresholdX = xOf(analytics.thresholds.followerCount.threshold);
  const thresholdY = yOf(analytics.thresholds.commentCount.threshold);
  const thresholdLines =
    analytics.thresholds.sampleSize > 0
      ? `<line x1="${thresholdX.toFixed(1)}" y1="${padT}" x2="${thresholdX.toFixed(1)}" y2="${padT + innerH}" class="mkt-cfa-threshold"></line><line x1="${padL}" y1="${thresholdY.toFixed(1)}" x2="${padL + innerW}" y2="${thresholdY.toFixed(1)}" class="mkt-cfa-threshold"></line>`
      : '';
  const plotted = points.slice(0, COMMENTER_FOLLOW_SCATTER_MAX_POINTS);
  const circles = plotted
    .map((p) => {
      const title = `${p.label} / フォロワー ${formatEventRankingNumber(p.followerCount)} / コメント ${formatEventRankingNumber(p.commentCount)}`;
      return `<circle cx="${xOf(p.followerCount).toFixed(1)}" cy="${yOf(p.commentCount).toFixed(1)}" r="4" fill="${commenterFollowSegmentColor(p.segmentId)}" fill-opacity=".82"><title>${escapeHtml(title)}</title></circle>`;
    })
    .join('');
  const sampleNote =
    points.length > plotted.length
      ? `<p class="mkt-note">散布図は表示負荷を抑えるため、コメント数上位 ${plotted.length} 点を描画しています。CSV には全員分が入ります。</p>`
      : '';
  const legend = [
    ['highFollowerRegulars', '高フォロワー常連'],
    ['localEnthusiasts', 'ローカル熱心層'],
    ['quietSupporters', '静かな支援'],
    ['other', 'その他']
  ]
    .map(
      ([id, label]) =>
        `<span class="mkt-cfa-legend-item"><i style="background:${commenterFollowSegmentColor(/** @type {any} */ (id))}"></i>${escapeHtml(label)}</span>`
    )
    .join('');
  return `<div class="mkt-chart-wrap mkt-cfa-chart-wrap">
<svg viewBox="0 0 ${W} ${H}" class="mkt-svg mkt-cfa-svg" role="img" aria-label="フォロワー数とコメント数の散布図">
<rect x="${padL}" y="${padT}" width="${innerW}" height="${innerH}" class="mkt-cfa-plot-bg"></rect>
${xTicks}${yTicks}${thresholdLines}
<line x1="${padL}" y1="${padT + innerH}" x2="${padL + innerW}" y2="${padT + innerH}" class="mkt-cfa-axis-line"></line>
<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + innerH}" class="mkt-cfa-axis-line"></line>
${circles}
<text x="${padL + innerW / 2}" y="${H - 4}" text-anchor="middle" class="mkt-axis">フォロワー数</text>
<text x="14" y="${padT + innerH / 2}" text-anchor="middle" class="mkt-axis" transform="rotate(-90 14 ${padT + innerH / 2})">コメント数</text>
</svg>
</div>
<div class="mkt-cfa-legend">${legend}</div>
${sampleNote}`;
}

/**
 * @param {ReturnType<typeof buildCommenterFollowAnalytics>} analytics
 * @returns {string}
 */
function commenterFollowSegmentCardsHtml(analytics) {
  // v0.1.1854: 細い3列カード(名前とIDが1文字ずつ縦に並んだ)をやめ、名前・コメ・フォロワーが1行で読める表にする。
  const segments = [
    analytics.segments.highFollowerRegulars,
    analytics.segments.localEnthusiasts,
    analytics.segments.quietSupporters
  ];
  const head = segments
    .map(
      (seg) =>
        `<li><span class="mkt-cfa-card__dot" style="background:${commenterFollowSegmentColor(seg.id)}"></span><strong>${escapeHtml(seg.label)}</strong> ${formatEventRankingNumber(seg.count)}名 <small>${escapeHtml(formatCommenterFollowPct(seg.pctOfFollowed))}</small> — ${escapeHtml(seg.description)}</li>`
    )
    .join('');
  const rows = segments
    .flatMap((seg) =>
      seg.representatives.map((row) => {
        const rawLabel = marketingVisibleName(row.userId, row.nickname || '');
        return `<tr><td><span class="mkt-cfa-card__dot" style="background:${commenterFollowSegmentColor(seg.id)}"></span> ${escapeHtml(seg.label)}</td><td>${buildUserProfileLinkedLabelHtml(row.userId, rawLabel)}</td><td class="mkt-num">${formatEventRankingNumber(row.commentCount)}</td><td class="mkt-num">${formatEventRankingNumber(row.followerCount)}</td></tr>`;
      })
    )
    .join('');
  const table = rows
    ? `<div class="mkt-table-scroll"><table class="mkt-rank mkt-cfa-seg-table"><thead><tr><th>層</th><th>ユーザー</th><th>コメント</th><th>フォロワー</th></tr></thead><tbody>${rows}</tbody></table></div>`
    : '';
  return `<ul class="mkt-cfa-seg-legend">${head}</ul>${table}`;
}

/**
 * @param {string} buttonId
 * @param {string} [excludeUserId] 配信者本人。lib の excludeUserId と同じく CSV に入れない
 * @returns {string}
 */
function commenterFollowCsvDownloadScriptHtml(buttonId, excludeUserId = '') {
  return `<script>
(function(){
  var btn=document.getElementById(${JSON.stringify(buttonId)});
  var excludeUid=${JSON.stringify(String(excludeUserId || '').trim()).replace(/</g, '\\u003c')};
  if(!btn)return;
  function first(values){for(var i=0;i<values.length;i++){if(values[i]!==undefined&&values[i]!==null&&values[i]!=='')return values[i];}return '';}
  function csvCell(value){
    if(value===undefined||value===null)return '';
    var s=String(value);
    // 頭が = + - @ タブ CR(文字の番号 61 43 45 64 9 13)なら Excel が式にするので「'」を足す
    var k=s.charCodeAt(0);
    if((k===61||k===43||k===45||k===64||k===9||k===13)&&!/^-?[0-9]+([.][0-9]+)?$/.test(s))s="'"+s;
    return /[",\\r\\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;
  }
  // 取れていない数は空欄にする(Number('') は 0 なので先に弾く)。lib の buildCommenterFollowCsvRows と同じ決まり
  function toInt(value){
    if(value===undefined||value===null||value==='')return '';
    var n=Number(value);
    return Number.isFinite(n)&&n>=0?Math.floor(n):'';
  }
  function normalize(src, follow){
    src=src||{}; follow=follow||{};
    var userId=String(first([src.userId,follow.userId])).trim();
    if(!userId)return null;
    return {
      userId:userId,
      nickname:String(first([src.nickname,follow.nickname])),
      commentCount:toInt(first([src.count,src.commentCount,follow.commentCount]))||0,
      followerCount:toInt(first([src.followerCount,follow.followerCount])),
      followeeCount:toInt(first([src.followeeCount,follow.followeeCount])),
      userLevel:toInt(first([src.userLevel,src.level,follow.userLevel,follow.level]))||'',
      isPremium:first([src.isPremium,follow.isPremium]),
      accountStatus:toInt(src.accountStatus),
      firstAt:toInt(src.firstAt),
      lastAt:toInt(src.lastAt),
      followFetchedAt:toInt(first([src.followFetchedAt,follow.followFetchedAt,follow.fetchedAt])),
      avatarUrl:String(first([src.avatarUrl,follow.avatarUrl]))
    };
  }
  btn.addEventListener('click',function(){
    var script=document.getElementById('nl-marketing-export-v1');
    if(!script){btn.textContent='JSON が見つかりません';return;}
    var payload;
    try{payload=JSON.parse(script.textContent||'{}');}
    catch(e){btn.textContent='JSON を読めません';return;}
    var report=payload.report||{};
    var packed=payload.commenterFollowCsv;
    if(packed&&Array.isArray(packed.columns)&&Array.isArray(packed.rows)){
      // heavy の書き出し: allNumericCommenters は上位だけなので、全員分の CSV 行(lib で並べ済み)を使う
      var cols=packed.columns;
      var packedLines=[cols.join(',')];
      packed.rows.forEach(function(cells){
        if(!Array.isArray(cells)||(excludeUid&&String(cells[0])===excludeUid))return;
        packedLines.push(cells.map(csvCell).join(','));
      });
      download(payload,report,packedLines);
      return;
    }
    var all=Array.isArray(report.allNumericCommenters)?report.allNumericCommenters:[];
    var followRows=report.commenterFollowDataset&&Array.isArray(report.commenterFollowDataset.rows)?report.commenterFollowDataset.rows:[];
    var followByUid={};
    followRows.forEach(function(row){
      var uid=String(row&&row.userId||'').trim();
      if(uid)followByUid[uid]=row;
    });
    var rows=[];
    var seen={};
    all.forEach(function(src){
      var uid=String(src&&src.userId||'').trim();
      var row=normalize(src,uid?followByUid[uid]:null);
      if(!row||(excludeUid&&row.userId===excludeUid))return;
      rows.push(row);seen[row.userId]=true;
    });
    followRows.forEach(function(follow){
      var uid=String(follow&&follow.userId||'').trim();
      if(!uid||seen[uid]||(excludeUid&&uid===excludeUid))return;
      var row=normalize(follow,null);
      if(row)rows.push(row);
    });
    // lib の normalizeCommenterFollowAnalyticsRows と同じ並び(コメント数の多い順、同数は userId 順)
    rows.sort(function(a,b){return b.commentCount-a.commentCount||a.userId.localeCompare(b.userId);});
    var headers=['userId','nickname','commentCount','followerCount','followeeCount','userLevel','isPremium','accountStatus','firstAt','lastAt','followFetchedAt','avatarUrl'];
    var lines=[headers.join(',')].concat(rows.map(function(row){return headers.map(function(key){return csvCell(row[key]);}).join(',');}));
    download(payload,report,lines);
  });
  function download(payload,report,lines){
    var blob=new Blob(['\\ufeff'+lines.join('\\r\\n')],{type:'text/csv;charset=utf-8'});
    var a=document.createElement('a');
    var url=URL.createObjectURL(blob);
    var liveId=String(payload.liveId||report.liveId||'marketing').replace(/[^a-zA-Z0-9_-]/g,'');
    a.href=url;
    a.download='commenter-follow-'+(liveId||'marketing')+'.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function(){URL.revokeObjectURL(url);},15000);
    var old=btn.textContent;
    btn.textContent='CSV を作成しました';
    setTimeout(function(){btn.textContent=old;},1800);
  }
})();
</script>`;
}

/**
 * @param {import('./commenterFollowAnalytics.js').CommenterFollowDeltaAnalysis} deltas
 * @param {import('./commenterFollowAnalytics.js').CommenterFollowTimingAnalysis} timing
 */
function commenterFollowDeltaPanelHtml(deltas, timing) {
  /**
   * @param {import('./commenterFollowAnalytics.js').CommenterFollowDeltaRow[]} rows
   * @param {string} sign
   */
  const deltaRows = (rows, sign) =>
    rows
      .slice(0, 5)
      .map(
        (row) => `<tr>
<td data-label="ユーザー">${escapeHtml(marketingVisibleName(row.userId, row.nickname || ''))}</td>
<td data-label="フォロワー差" class="mkt-num">${sign}${formatEventRankingNumber(Math.abs(row.followerDelta))}</td>
<td data-label="フォロー差" class="mkt-num">${row.followeeDelta >= 0 ? '+' : ''}${formatEventRankingNumber(row.followeeDelta)}</td>
<td data-label="コメント" class="mkt-num">${formatEventRankingNumber(row.commentCount)}</td>
</tr>`
      )
      .join('');

  const timingRows = timing.buckets
    .map(
      (b) => `<tr>
<td data-label="時間帯">${escapeHtml(b.label)}</td>
<td data-label="コメンター" class="mkt-num">${formatEventRankingNumber(b.commenterCount)}</td>
<td data-label="増" class="mkt-num">${formatEventRankingNumber(b.increasedCount)}</td>
<td data-label="減" class="mkt-num">${formatEventRankingNumber(b.decreasedCount)}</td>
<td data-label="純増" class="mkt-num">${b.netFollowerDelta >= 0 ? '+' : ''}${formatEventRankingNumber(b.netFollowerDelta)}</td>
</tr>`
    )
    .join('');

  const insights = deltas.insightLines.length
    ? `<ul class="mkt-insight-list">${deltas.insightLines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>`
    : '';
  // v0.1.1854: 空(—だけ)の表・増減が全部0の表は出さない(意味のないデータを並べない)。
  const incRows = deltaRows(deltas.increased, '+');
  const decRows = deltaRows(deltas.decreased, '-');
  const timingHasData = timing.buckets.some((b) => b.increasedCount > 0 || b.decreasedCount > 0);
  if (!incRows && !decRows && !timingHasData) return '';
  const timingInsights = timing.insightLines.length
    ? `<ul class="mkt-insight-list">${timing.insightLines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>`
    : '';

  return `<div class="mkt-cfa-delta">
<h3 class="mkt-subhead">フォロー増減（前に見た配信との比較）</h3>
<p class="mkt-note">前に見た配信で控えた人数と、今回の人数を比べています。配信中に増減した数ではありません。</p>
${insights}
${incRows || decRows ? `<div class="mkt-cfa-delta-grid">
${incRows ? `<div><h4 class="mkt-cfa-delta__title">増えた人 TOP</h4>
<div class="mkt-table-scroll"><table class="mkt-rank"><thead><tr><th>ユーザー</th><th>フォロワー差</th><th>フォロー差</th><th>コメント</th></tr></thead><tbody>${incRows}</tbody></table></div></div>` : ''}
${decRows ? `<div><h4 class="mkt-cfa-delta__title">減った人 TOP</h4>
<div class="mkt-table-scroll"><table class="mkt-rank"><thead><tr><th>ユーザー</th><th>フォロワー差</th><th>フォロー差</th><th>コメント</th></tr></thead><tbody>${decRows}</tbody></table></div></div>` : ''}
</div>` : ''}
${timingHasData ? `<h3 class="mkt-subhead">初コメント時刻帯 × 増減</h3>
${timingInsights}
<div class="mkt-table-scroll"><table class="mkt-rank mkt-cfa-timing-table"><thead><tr><th>時間帯</th><th>コメンター</th><th>増</th><th>減</th><th>純増</th></tr></thead><tbody>${timingRows}</tbody></table></div>` : ''}
</div>`;
}

/**
 * @param {import('./commenterFollowAnalytics.js').CommenterFolloweeProfileAnalysis} profile
 */
function commenterFolloweeProfilePanelHtml(profile) {
  if (!profile.sampleSize && !profile.insightLines.length) return '';
  /**
   * @param {import('./commenterFollowAnalytics.js').CommenterFollowProfileBucket[]} buckets
   */
  const bucketRows = (buckets) =>
    buckets
      .filter((b) => b.count > 0)
      .map(
        (b) => `<tr><td data-label="区分">${escapeHtml(b.label)}</td><td data-label="人数" class="mkt-num">${formatEventRankingNumber(b.count)}</td><td data-label="比率" class="mkt-num">${b.pct}%</td></tr>`
      )
      .join('');
  const insights = profile.insightLines.length
    ? `<ul class="mkt-insight-list">${profile.insightLines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>`
    : '';
  // v0.1.1854: 中身の無い分布表（「—」だけ）は出さない。
  const followeeRows = bucketRows(profile.followeeBuckets);
  const levelRows = bucketRows(profile.levelBuckets);
  /** @param {string} title @param {string} rowsHtml */
  const distTable = (title, rowsHtml) =>
    rowsHtml
      ? `<div><h4 class="mkt-cfa-delta__title">${title}</h4>
<div class="mkt-table-scroll"><table class="mkt-rank"><thead><tr><th>区分</th><th>人数</th><th>比率</th></tr></thead><tbody>${rowsHtml}</tbody></table></div></div>`
      : '';
  const distGrid =
    followeeRows || levelRows
      ? `<div class="mkt-cfa-profile-grid">
${distTable('フォロー数分布', followeeRows)}
${distTable('LV 分布', levelRows)}
</div>`
      : '';
  return `<div class="mkt-cfa-profile">
<h3 class="mkt-subhead">コメンターのフォロー先・属性傾向</h3>
<p class="mkt-note">各コメンターのフォロー数・LV・プレミアム率から、視聴者層の広がりを推定します。</p>
${insights}
${distGrid}
</div>`;
}

/**
 * @param {import('./commenterFollowAnalytics.js').CommenterFollowAnalytics} analytics
 * @param {import('./marketingAggregate.js').MarketingReport} r
 */
function commenterFollowingListPanelHtml(analytics, r) {
  const lists = r.commenterFollowingListCache || {};
  const looked = analytics.rows.filter((row) => lists[row.userId]);
  const readable = looked.filter((row) => isFollowingListReadable(lists[row.userId])).length;
  const wrap = (/** @type {string} */ body) =>
    `<div class="mkt-cfa-following-list"><h3 class="mkt-subhead">コメントした人がよくフォローしている人</h3>${body}</div>`;
  if (!looked.length) {
    return wrap('<p class="mkt-note">まだ調べていません。レポートを作り終えた画面から調べられます。</p>');
  }
  const failed = r.followingListCoverage?.error || r.followingListCoverage?.loginRequired
    ? ' 読めなかった人は、レポートを作り直すともう一度調べます。'
    : '';
  const partial = looked.some((row) => /** @type {{ truncated?: boolean }} */ (lists[row.userId]).truncated === true) ? ' フォローの多い人は200人まで読んでいるので、実際の人数はもう少し多いことがあります。' : '';
  if (!readable) {
    return wrap(`<p class="mkt-note">${looked.length}人を調べましたが、フォロー一覧が空か非公開でした。${failed}</p>`);
  }

  const bf = analytics.broadcasterFollow;
  const bfCard =
    bf.broadcasterUserId && bf.sampleSize > 0
      ? `<div class="mkt-cfa-stats"><div class="mkt-cfa-stat"><span>配信者をフォロー</span><strong>${bf.followedCount} / ${bf.sampleSize}人（${bf.pct}%）</strong><small>フォロー一覧を読めた人のうち</small></div></div>`
      : '';

  const profiles = r.commonFolloweeProfiles || {};
  const rows = analytics.commonFollowees
    .map(({ userId, overlapCount }) => {
      const { nickname = '', avatarUrl = '' } = profiles[userId] || {};
      const src = resolveReportUserThumbSrc({ userId, avatarUrl });
      const img = src
        ? `<img class="mkt-cf-thumb" src="${escapeHtml(src)}" alt="" width="28" height="28" loading="lazy" decoding="async" referrerpolicy="no-referrer" ${faceOnErrorAttr(src, userId)}>`
        : '<span class="mkt-cf-thumb mkt-cf-thumb--empty"></span>';
      return `<tr>
<td data-label="サムネ">${wrapThumbWithProfileLink(userId, img, false)}</td>
<td data-label="名前">${buildUserProfileLinkedLabelHtml(userId, nickname || '名前を取れませんでした')}<br><small>ID ${escapeHtml(userId)}</small></td>
<td data-label="人数" class="mkt-num">${readable}人中 ${overlapCount}人</td>
</tr>`;
    })
    .join('');
  const table = rows
    ? `<div class="mkt-table-scroll"><table class="mkt-rank" style="min-width:0"><thead><tr><th>サムネ</th><th>名前</th><th>人数</th></tr></thead><tbody>${rows}</tbody></table></div>`
    : '<p class="mkt-note">2人以上が共通してフォローしている人はいませんでした。</p>';

  return wrap(`<p class="mkt-note">コメントの多い人から${looked.length}人を調べ、${readable}人のフォロー一覧を読めました。そのうち2人以上がフォローしている人を、配信者本人を除いて多い順に出しています。${partial}${failed}</p>
${bfCard}
${table}`);
}

/**
 * 興味タグ別来場（公式 generalSystemMessage）。
 *
 * v0.1.627: 興味タグ来場が 0件のときも痕跡を残す(ユーザーが「機能の有無」を確認できる)。
 * messageCount > 0 のときは従来通り詳細セクション。0件のときは簡素な notice を返す。
 *
 * @param {MarketingReport} r
 */
export function sectionInterestArrival(r) {
  const summary = r.interestArrivalSummary;
  // v0.1.1854: 0件のときは章ごと出さない(データの無い章を並べない)。
  if (!summary || summary.messageCount <= 0) return '';

  const stats = [
    {
      label: '来場人数（合算）',
      value: `${formatEventRankingNumber(summary.totalArrivals)}人`,
      hint: '各通知の人数を合算'
    },
    {
      label: '言葉の種類',
      value: `${formatEventRankingNumber(summary.uniqueTags)}種`,
      hint: '通知に出た言葉'
    },
    {
      label: '通知回数',
      value: `${formatEventRankingNumber(summary.messageCount)}回`,
      hint: '公式と画面の二重だけ除く'
    }
  ]
    .map(
      (card) =>
        `<div class="mkt-ia-stat"><span>${escapeHtml(card.label)}</span><strong>${escapeHtml(card.value)}</strong><small>${escapeHtml(card.hint)}</small></div>`
    )
    .join('');

  const rows = summary.topTags
    .map((row, i) => {
      const pct =
        summary.totalArrivals > 0
          ? Math.round((row.arrivals / summary.totalArrivals) * 1000) / 10
          : 0;
      return `<tr>
<td>${i + 1}</td>
<td>${escapeHtml(row.tag)}</td>
<td>${formatEventRankingNumber(row.arrivals)}人</td>
<td>${formatEventRankingNumber(row.messageCount)}回</td>
<td>${pct}%</td>
</tr>`;
    })
    .join('');

  const routes = Array.isArray(summary.routes) ? summary.routes : [];
  const routeHtml = routes.length
    ? `<div class="mkt-ia-stats">${routes
      .map(
        (route) =>
          `<div class="mkt-ia-stat"><span>${escapeHtml(route.label)}</span><strong>${formatEventRankingNumber(route.arrivals)}人</strong><small>通知 ${formatEventRankingNumber(route.messageCount)}回</small></div>`
      )
      .join('')}</div>`
    : '';
  const buckets = Array.isArray(summary.buckets) ? summary.buckets : [];
  const bucketRows = buckets
    .map(
      (bucket) => `<tr>
<td>開始から ${formatEventRankingNumber(bucket.offsetMin)}分</td>
<td>${formatEventRankingNumber(bucket.arrivals)}人</td>
<td>${formatEventRankingNumber(bucket.comments)}件</td>
</tr>`
    )
    .join('');
  const bucketMore =
    Number(summary.bucketTotal) > buckets.length
      ? `<p class="mkt-note">表示は ${formatEventRankingNumber(buckets.length)} 枠までです（記録 ${formatEventRankingNumber(summary.bucketTotal)} 枠）。</p>`
      : '';
  const series = bucketRows
    ? `<h3 class="mkt-subhead">5分ごとの来場</h3>
<p class="mkt-note">同じ5分にあるコメントの件数です。来た人が書いたかは記録にありません。</p>
<div class="mkt-ia-table-wrap">
<table class="mkt-ia-table">
<thead><tr><th>時刻</th><th>来場人数</th><th>同じ5分のコメント</th></tr></thead>
<tbody>${bucketRows}</tbody>
</table>
</div>
${bucketMore}`
    : '';

  return `<section class="mkt-section mkt-section--interest-arrival" id="mkt-interest-arrival">
<h2>興味タグ別来場（公式システムコメント）</h2>
<p class="mkt-note">ニコニコの公式がまとめて出した来場の通知です。好きなタグ、大百科、放送者の好み、放送者のサポーターの人数で、個人は特定できません。同じ文面でも時刻が違えばそれぞれ数えます。公式の通知どうしは1秒違ってもそれぞれ数えます。約2秒以内に1回にするのは、公式と画面の両方から入った同じ通知だけです。</p>
${routeHtml}
<div class="mkt-ia-stats">${stats}</div>
<div class="mkt-ia-table-wrap">
<table class="mkt-ia-table">
<thead><tr><th>#</th><th>言葉</th><th>来場人数</th><th>通知回数</th><th>人数シェア</th></tr></thead>
<tbody>${rows}</tbody>
</table>
</div>
${series}
</section>`;
}

/**
 * 数値 ID コメンターのフォロワー数×コメント数分析。
 * @param {MarketingReport} r
 * @param {boolean} maskShare
 * @param {string} [broadcasterUserId]
 * @param {{ sectionId?: string, csvButtonId?: string, precomputedAnalytics?: ReturnType<typeof buildCommenterFollowAnalytics> | null }} [sectionOpts]
 */
function sectionCommenterFollowAnalytics(r, maskShare, broadcasterUserId = '', sectionOpts = {}) {
  const sectionId = String(sectionOpts.sectionId || 'mkt-commenter-follow-analytics').trim();
  const allNumericCommenters = Array.isArray(r.allNumericCommenters) ? r.allNumericCommenters : [];
  if (!allNumericCommenters.length) return '';
  if (maskShare) {
    return `<section class="mkt-section mkt-section--commenter-follow-analytics" id="${escapeAttr(sectionId)}">
<h2>フォロー×コメント分析</h2>
<p class="mkt-note">共有向け出力では、個人単位の散布図・セグメント代表例・CSV ダウンロードを非表示にしています。手元用で書き出すと確認できます。</p>
</section>`;
  }

  // v0.1.613: 呼び出し元が precomputedAnalytics を渡してきたらそれを使う(重複計算の回避)。
  //   渡されなければ従来通り内部で計算する(後方互換)。
  const analytics =
    sectionOpts.precomputedAnalytics ||
    buildCommenterFollowAnalytics(allNumericCommenters, {
      commenterFollowDataset: r.commenterFollowDataset,
      excludeUserId: broadcasterUserId,
      priorFollowEntries: r.commenterFollowPriorEntries,
      followingListMap: r.commenterFollowingListCache,
      followingListCoverage: r.followingListCoverage,
      durationMs: Math.max(0, Number(r.durationMinutes) || 0) * 60_000
    });
  if (!analytics.rows.length) return '';

  const threshold = analytics.thresholds;
  const csvButtonId = String(sectionOpts.csvButtonId || 'mkt-commenter-follow-csv').trim();
  const csvButton =
    analytics.rows.length > 0
      ? `<button type="button" id="${csvButtonId}" class="mkt-cfa-csv-btn">CSV をダウンロード</button>${commenterFollowCsvDownloadScriptHtml(csvButtonId, broadcasterUserId)}`
      : '';
  const stats = [
    { label: '数値IDコメンター', value: `${formatEventRankingNumber(analytics.rows.length)}名`, hint: 'CSV は全員分' },
    { label: 'フォロー情報あり', value: `${formatEventRankingNumber(analytics.rowsWithFollowerCount.length)}名`, hint: '散布図の母数' },
    {
      label: '高フォロワーしきい値',
      value: formatEventRankingNumber(threshold.followerCount.threshold),
      hint: `p${threshold.highPercentile}`
    },
    {
      label: '高コメントしきい値',
      value: `${formatEventRankingNumber(threshold.commentCount.threshold)}件`,
      hint: `p${threshold.highPercentile}`
    }
  ]
    .map(
      (card) =>
        `<div class="mkt-cfa-stat"><span>${escapeHtml(card.label)}</span><strong>${escapeHtml(card.value)}</strong><small>${escapeHtml(card.hint)}</small></div>`
    )
    .join('');

  return `<section class="mkt-section mkt-section--commenter-follow-analytics" id="${escapeAttr(sectionId)}">
<h2>フォロー×コメント分析</h2>
<p class="mkt-note">数値 ID コメンターを、フォロワー数（横軸）とこの配信でのコメント数（縦軸）で見ます。しきい値は取得済みデータの中央値・上位パーセンタイルから自動計算した目安です。</p>
<div class="mkt-cfa-toolbar">${csvButton}</div>
<div class="mkt-cfa-stats">${stats}</div>
${commenterFollowScatterSvg(analytics)}
<div class="mkt-cfa-segtable">${commenterFollowSegmentCardsHtml(analytics)}</div>
${commenterFollowDeltaPanelHtml(analytics.followDeltas, analytics.followTiming)}
${commenterFolloweeProfilePanelHtml(analytics.followeeProfile)}
${commenterFollowingListPanelHtml(analytics, r)}
</section>`;
}

/**
 * v0.1.611 (OSINT Phase 3-A): 応援者パワー診断セクション。
 *
 * 設計レポート(docs/codex-supporter-power-scoring-design-v0607.md)の §244-262
 * に従い、Tier 別の人数 + トップ10 の表 + 内訳バー(engagement/loyalty/influence)
 * を表示する。
 *
 * - 既存 sectionCommenterFollowAnalytics は触らない(後方互換)
 * - maskShare=true(共有向け)では Tier 別人数の集計だけ表示(個別 uid は伏せる)
 * - SocialXup 風の色設計: S=amber, A=red, B=blue, C=green, D=slate, E=zinc
 * - Phase 2-D の卒業/復帰カレンダーは別 PR で追加(本セクションは scoring のみ)
 *
 * v0.1.612 (OSINT Phase 3-A 拡張): サムネ画像 + nicovideo.jp/user リンクを追加。
 *   ユーザー報告「サムネID 取れるものは入れて・リンクを添える」(2026-06-03)に応える。
 *   既存セクション(sectionCommenterFollowDirectory 等)で運用されている同型ヘルパー
 *   resolveReportUserThumbSrc / wrapThumbWithProfileLink をそのまま流用。
 *
 * @param {MarketingReport} r
 * @param {boolean} maskShare
 * @param {string} [broadcasterUserId]
 * @param {{ sectionId?: string, precomputedAnalytics?: ReturnType<typeof buildCommenterFollowAnalytics> | null }} [sectionOpts]
 * @param {((uid: string) => string) | undefined} [identiconResolver]
 * @returns {string}
 */
function sectionSupporterPowerDiagnostic(
  r,
  maskShare,
  broadcasterUserId = '',
  sectionOpts = {},
  identiconResolver = undefined
) {
  const sectionId = String(sectionOpts.sectionId || 'mkt-supporter-power').trim();
  const allNumericCommenters = Array.isArray(r.allNumericCommenters) ? r.allNumericCommenters : [];
  if (!allNumericCommenters.length) return '';

  // 既存 buildCommenterFollowAnalytics に includeSupporterPower=true で接続
  // (Phase 2-B で追加した opts を使う・完全互換)
  // v0.1.613: 呼び出し元が precomputedAnalytics(includeSupporterPower 込み)を渡してきたら
  //   それを使い、重複計算を避ける。渡されなければ従来通り内部で計算する(後方互換)。
  const analytics =
    (sectionOpts.precomputedAnalytics && sectionOpts.precomputedAnalytics.supporterPowerRows
      ? sectionOpts.precomputedAnalytics
      : null) ||
    buildCommenterFollowAnalytics(allNumericCommenters, {
      commenterFollowDataset: r.commenterFollowDataset,
      excludeUserId: broadcasterUserId,
      priorFollowEntries: r.commenterFollowPriorEntries,
      followingListMap: r.commenterFollowingListCache,
      followingListCoverage: r.followingListCoverage,
      durationMs: Math.max(0, Number(r.durationMinutes) || 0) * 60_000,
      includeSupporterPower: true,
      supporterPowerTopN: 10
    });
  if (!analytics.supporterPowerRows || analytics.supporterPowerRows.length === 0) return '';

  const summary = analytics.supporterPowerSummary;
  if (!summary) return '';

  // Tier 色(Codex 設計 §244 のパレット)
  /** @type {Record<'S'|'A'|'B'|'C'|'D'|'E', { badge: string, bg: string, label: string }>} */
  const TIER_STYLE = {
    S: { badge: '#92400e', bg: 'rgba(245, 158, 11, 0.14)', label: '最上位' },
    A: { badge: '#b91c1c', bg: 'rgba(239, 68, 68, 0.13)', label: '強い支援' },
    B: { badge: '#1d4ed8', bg: 'rgba(59, 130, 246, 0.13)', label: '目立つ支援' },
    C: { badge: '#166534', bg: 'rgba(34, 197, 94, 0.12)', label: '安定参加' },
    D: { badge: '#475569', bg: 'rgba(148, 163, 184, 0.10)', label: '軽参加' },
    E: { badge: '#3f3f46', bg: 'rgba(82, 82, 91, 0.10)', label: '観測少' }
  };

  // Tier 別人数のスタックバー
  const tierBarParts = /** @type {const} */ (['S', 'A', 'B', 'C', 'D', 'E']).map((t) => {
    const count = summary.tierCounts[t] || 0;
    if (count === 0) return '';
    const pct = (count / Math.max(1, summary.sampleSize)) * 100;
    return `<span class="mkt-spd-bar__seg" style="flex:${pct} 0 0%;background:${TIER_STYLE[t].badge};" title="${t}: ${count}名"></span>`;
  }).filter((s) => s).join('');

  // Tier 集計表(全モード共通)
  const tierTable = /** @type {const} */ (['S', 'A', 'B', 'C', 'D', 'E']).map((t) => {
    const count = summary.tierCounts[t] || 0;
    const style = TIER_STYLE[t];
    return `<tr>
<td><span class="mkt-spd-badge" style="background:${style.bg};color:${style.badge};border-color:${style.badge};">${t}</span></td>
<td>${escapeHtml(style.label)}</td>
<td style="text-align:right;">${formatEventRankingNumber(count)}名</td>
</tr>`;
  }).join('');

  // 共有モードでは個別 uid を出さず、Tier 集計だけ
  if (maskShare) {
    return `<section class="mkt-section mkt-section--supporter-power" id="${escapeAttr(sectionId)}">
<h2>応援者パワー診断</h2>
<p class="mkt-note">配信を支えた応援者を「応援量45%＋常連度35%＋外部影響20%」で 0〜100 点にし、S/A/B/C/D/E の階級で見ます。共有向け出力では階級別の人数集計のみ表示しています。</p>
<div class="mkt-spd-stats">
<div class="mkt-spd-stat"><span>診断対象</span><strong>${formatEventRankingNumber(summary.sampleSize)}名</strong></div>
<div class="mkt-spd-stat"><span>中央値スコア</span><strong>${formatEventRankingNumber(summary.medianScore)}点</strong></div>
</div>
<div class="mkt-spd-bar" role="img" aria-label="階級別の構成比">${tierBarParts}</div>
<table class="mkt-spd-tier-table"><thead><tr><th>階級</th><th>意味</th><th style="text-align:right;">人数</th></tr></thead><tbody>${tierTable}</tbody></table>
</section>`;
  }

  // 通常モード: トップ10 の表
  // v0.1.612: 既存 r.allNumericCommenters から userId -> avatarUrl 等の lookup map を作る。
  //   supporterPowerRows には avatarUrl が含まれない(scoring 側で不要のため)ので、
  //   ここで補完して resolveReportUserThumbSrc に渡す。
  /** @type {Record<string, { avatarUrl?: string, accountStatus?: number }>} */
  const avatarLookup = {};
  for (const u of allNumericCommenters) {
    const uid = String(u?.userId || '').trim();
    if (!uid) continue;
    avatarLookup[uid] = {
      avatarUrl: String(u?.avatarUrl || '').trim(),
      accountStatus: typeof u?.accountStatus === 'number' ? u.accountStatus : undefined
    };
  }

  const topRows = summary.topRows.map((row, i) => {
    const style = TIER_STYLE[row.power.tier];
    const eng = Math.round(row.power.components.engagement);
    const loy = Math.round(row.power.components.loyalty);
    const inf = Math.round(row.power.components.influence);
    const followerStr =
      typeof row.followerCount === 'number'
        ? formatEventRankingNumber(row.followerCount)
        : '—';
    const segmentLabel = (() => {
      switch (row.segmentId) {
        case 'highFollowerRegulars': return '高フォロワー常連';
        case 'localEnthusiasts': return 'ローカル熱心層';
        case 'quietSupporters': return '静かな支援';
        default: return '';
      }
    })();

    // v0.1.612 サムネ+リンク追加(既存 sectionCommenterFollowDirectory と同型)
    const lookup = avatarLookup[row.userId] || {};
    const thumbSrc = maskShare
      ? ''
      : resolveReportUserThumbSrc({
          userId: row.userId,
          avatarUrl: lookup.avatarUrl || '',
          identiconResolver
        });
    const thumbInner = thumbSrc
      ? `<img class="mkt-spd-thumb" src="${escapeHtml(thumbSrc)}" alt="" width="28" height="28" loading="lazy" decoding="async" referrerpolicy="no-referrer" ${faceOnErrorAttr(thumbSrc, row.userId)}>`
      : '<span class="mkt-spd-thumb mkt-spd-thumb--empty"></span>';
    const thumbCell = wrapThumbWithProfileLink(row.userId, thumbInner, maskShare);

    // 名前セルも nicovideo.jp/user リンクで囲む(数値uid のときだけ・maskShare 時は無し)
    const nickname = escapeHtml(row.nickname || row.userId);
    const segmentLabelHtml = segmentLabel
      ? `<span class="mkt-spd-segment-label">${escapeHtml(segmentLabel)}</span>`
      : '';
    const nameCellHtml =
      !maskShare && /^\d{1,18}$/.test(row.userId)
        ? `<a class="mkt-spd-user-link" href="https://www.nicovideo.jp/user/${encodeURIComponent(row.userId)}" target="_blank" rel="noopener noreferrer">${nickname}</a>${segmentLabelHtml}`
        : `${nickname}${segmentLabelHtml}`;

    return `<tr style="background:${style.bg};">
<td style="text-align:right;font-weight:600;">${i + 1}</td>
<td><span class="mkt-spd-badge" style="background:#ffffff;color:${style.badge};border-color:${style.badge};">${row.power.tier}</span></td>
<td><strong>${formatEventRankingNumber(row.power.score)}</strong></td>
<td>${thumbCell}</td>
<td>${nameCellHtml}</td>
<td style="text-align:right;">${formatEventRankingNumber(row.commentCount)}</td>
<td style="text-align:right;">${followerStr}</td>
<td class="mkt-spd-components">
<span class="mkt-spd-comp" title="応援量(コメント+ギフト)">応援 ${eng}</span>
<span class="mkt-spd-comp" title="常連度">常連 ${loy}</span>
<span class="mkt-spd-comp" title="外部影響(フォロワー等)">影響 ${inf}</span>
</td>
</tr>`;
  }).join('');

  return `<section class="mkt-section mkt-section--supporter-power" id="${escapeAttr(sectionId)}">
<h2>応援者パワー診断</h2>
<p class="mkt-note">配信を支えた応援者を「応援量45%＋常連度35%＋外部影響20%」で 0〜100 点にし、S/A/B/C/D/E の階級で表示します。フォロワー数だけで上位化しない設計で、コメント量・常連度を最重視します。</p>
<div class="mkt-spd-stats">
<div class="mkt-spd-stat"><span>診断対象</span><strong>${formatEventRankingNumber(summary.sampleSize)}名</strong></div>
<div class="mkt-spd-stat"><span>中央値スコア</span><strong>${formatEventRankingNumber(summary.medianScore)}点</strong></div>
</div>
<div class="mkt-spd-bar" role="img" aria-label="階級別の構成比">${tierBarParts}</div>
<table class="mkt-spd-tier-table"><thead><tr><th>階級</th><th>意味</th><th style="text-align:right;">人数</th></tr></thead><tbody>${tierTable}</tbody></table>
<h3 class="mkt-spd-top-heading">トップ ${summary.topRows.length} 応援者</h3>
<table class="mkt-spd-top-table"><thead><tr><th>順位</th><th>階級</th><th>スコア</th><th>${escapeHtml(mktFaceWord())}</th><th>名前</th><th>コメント</th><th>フォロワー</th><th>内訳</th></tr></thead><tbody>${topRows}</tbody></table>
<p class="mkt-note mkt-spd-formula-note">スコア計算: 応援量(コメント70%＋ギフト30%)・常連度(直近30配信)・外部影響(フォロワー60%＋LV20%＋フォロー先10%＋プレミアム10%)を log 正規化＋偏差値で合算。<br>階級の判定: S=スコア≥90&amp;偏差99 / A=80&amp;95 / B=65&amp;80 / C=50&amp;50 / D=35 / E。サンプル20名未満はスコアのみ、5名未満は最高 A。<br>サムネ・名前は数値ID時のみニコニコのユーザーページへリンクします(共有モードでは非表示)。</p>
</section>`;
}

/**
 * @param {MarketingReport} r
 * @param {boolean} [maskShare] 共有向けに表示名を伏せ、サムネ URL を出さない
 * @param {((uid: string) => string) | undefined} [identiconResolver]
 *   匿名 a:... ユーザー向けの identicon SVG data URL を返す関数（呼び出し側で
 *   事前計算したマップを引いてもらう）。null/undefined のときは匿名は空。
 * @param {string} [broadcasterUserId] 配信者本人の userId。一致したら topUsers から除外。
 */
function sectionTopUsers(r, maskShare = false, identiconResolver = undefined, broadcasterUserId = '') {
  if (r.topUsers.length === 0) return '';
  // 0.1.17 (R): 配信者本人をトップコメンターから除外する。
  const broadcasterUid = String(broadcasterUserId || '').trim();
  const filteredTopUsers = broadcasterUid
    ? r.topUsers.filter((u) => String(u.userId || '').trim() !== broadcasterUid)
    : r.topUsers;
  if (filteredTopUsers.length === 0) return '';
  const maxCount = filteredTopUsers[0].count;
  const rows = filteredTopUsers.slice(0, 20)
    .map((u, i) => {
      const pct = (u.count / Math.max(1, maxCount)) * 100;
      // 0.1.12 (F1): 「最低サムネ」を必ず出す方針へ。
      // 1) avatarUrl が http/https → 採用（プロフィール由来の本物）
      // 2) 数値 ID → ニコ既定 user icon CDN URL（プレミアム会員に限らず誰でも）
      // 3) 匿名 a: + identiconResolver → SVG data URL
      // 4) 上記いずれも該当しない → 既存の空プレースホルダ
      // maskShare=true（共有向け伏せ字）のときは何も出さない（識別補助しない）。
      const resolvedAvatar = maskShare
        ? ''
        : resolveReportUserThumbSrc({
            userId: u.userId || '',
            avatarUrl: u.avatarUrl || '',
            identiconResolver
          });
      const avImg = wrapThumbWithProfileLink(
        u.userId,
        !resolvedAvatar
          ? '<span class="mkt-rank-av mkt-rank-av--empty"></span>'
          : `<img src="${escapeHtml(resolvedAvatar)}" class="mkt-rank-av" alt="" loading="lazy" referrerpolicy="no-referrer" ${faceOnErrorAttr(resolvedAvatar, u.userId)}>`,
        maskShare
      );
      // ランキング内で複数の匿名 (a:xxxx) ユーザーがすべて「匿名」と表示されて
      // 識別不能になる問題を避けるため、共通の displayUserLabel を通して
      // 「nickname（shortId）」形にする。数値 ID のときは niconico プロフィール
      // へのリンクで包む。maskShare 時はリンクにせず、マスクだけ適用する。
      const uidForLabel = u.userId || UNKNOWN_USER_KEY;
      const rawLabel = u.userId
        ? marketingVisibleName(u.userId, u.nickname || '')
        : u.nickname || '—';
      const nameCellHtml = maskShare
        ? escapeHtml(maskLabelForShare(rawLabel))
        : buildUserProfileLinkedLabelHtml(uidForLabel, rawLabel);
      const badgeHtml = maskShare ? '' : memberAccountBadgeHtml(u.accountStatus);
      const followHtml = followerInlineHtml(u, maskShare);
      return `<tr>
<td class="mkt-rank-n">${i + 1}</td>
<td>${avImg}</td>
<td class="mkt-rank-name">${nameCellHtml}${badgeHtml}${followHtml}</td>
<td class="mkt-rank-bar"><div class="mkt-rank-bar__fill" style="width:${pct.toFixed(1)}%"></div><span class="mkt-rank-bar__label">${u.count}</span></td>
</tr>`;
    })
    .join('');

  const note = maskShare
    ? '<p class="mkt-note">共有向け: 表示名は伏せ字です。件数バーはそのままです（特定用途では件数もマスク検討ください）。</p>'
    : '';
  return `<section class="mkt-section">
<h2>トップコメンター TOP 20</h2>
${note}
<table class="mkt-rank-table"><tbody>${rows}</tbody></table>
</section>`;
}

/** @param {MarketingReport} r */
function sectionHourHeatmap(r) {
  const max = maxOfList(r.hourDistribution);
  const cells = r.hourDistribution
    .map((v, h) => {
      const intensity = v / max;
      const alpha = Math.max(0.08, intensity * HEAT_ALPHA_MAX);
      return `<div class="mkt-hour" style="background:rgba(59,130,246,${alpha.toFixed(2)})" title="${h}時: ${v}件"><span class="mkt-hour__label">${h}</span><span class="mkt-hour__val">${v}</span></div>`;
    })
    .join('');
  return `<section class="mkt-section">
<h2>時間帯ヒートマップ</h2>
<p class="mkt-note">コメントが多い時間帯ほど濃い青</p>
<div class="mkt-hour-grid">${cells}</div>
</section>`;
}

/** 時間帯の色の濃さの上限。これより濃いと、上の数字(#4a3b34)が 4.5:1 を割る */
const HEAT_ALPHA_MAX = 0.45;

const CSS_BODY = `
*,*::before,*::after{box-sizing:border-box}
body{margin:0;font-family:'Segoe UI','Hiragino Sans',sans-serif;background:#0f172a;color:#e2e8f0;line-height:1.65;-webkit-text-size-adjust:100%;font-size:16px}
.mkt-header{padding:2rem 1.5rem 1rem;background:linear-gradient(135deg,#1e293b,#0f172a);border-bottom:1px solid #334155}
.mkt-header__title{margin:0;font-size:1.6rem;font-weight:700}
.mkt-header__sub{margin:.3rem 0 0;font-size:.85rem;color:#94a3b8}
.mkt-main{max-width:1440px;margin:0 auto;padding:1.5rem clamp(1rem,2.5vw,2.5rem)}
.mkt-cf-row--hidden{display:none}
.mkt-cf-more-wrap{margin:.75rem 0 0;text-align:center}
.mkt-cf-more-btn{cursor:pointer;border:1px solid #475569;background:#0f172a;color:#cbd5e1;border-radius:999px;padding:.45rem 1rem;font-size:.82rem}
.mkt-cf-more-btn:hover{border-color:#93c5fd;color:#f8fafc}
.mkt-thumb-grid__cell{content-visibility:auto;contain-intrinsic-size:auto 88px}
.mkt-section{content-visibility:auto;contain-intrinsic-size:auto 360px;contain:layout style paint;background:#1e293b;border-radius:12px;padding:1.2rem 1.4rem;margin-bottom:1.2rem;border:1px solid #334155;scroll-margin-top:1rem}
.mkt-section h2{margin:0 0 .8rem;font-size:1.1rem;line-height:1.35;color:#f8fafc;border-left:4px solid #3b82f6;padding-left:.6rem}
.mkt-section p,.mkt-section li{overflow-wrap:anywhere}
html.mkt-section-reveal-enabled .mkt-section{opacity:0;transform:translateY(18px) scale(.985);filter:saturate(.72);transition:opacity .34s ease,transform .38s cubic-bezier(.2,.8,.2,1),filter .34s ease,border-color .34s ease,box-shadow .34s ease;will-change:opacity,transform,filter}
html.mkt-section-reveal-enabled .mkt-section.mkt-section--reveal{opacity:1;transform:none;filter:none}
html.mkt-section-reveal-enabled .mkt-section.mkt-section--revealing{border-color:rgba(250,204,21,.78);box-shadow:0 0 0 1px rgba(250,204,21,.2),0 14px 34px rgba(14,165,233,.18)}
html.mkt-section-reveal-done .mkt-section{will-change:auto}
.mkt-reveal-control{position:fixed;right:16px;bottom:16px;z-index:60;display:flex;align-items:center;gap:.45rem;max-width:min(calc(100% - 24px),440px);padding:.45rem .55rem;border:1px solid rgba(148,163,184,.35);border-radius:12px;background:rgba(15,23,42,.94);box-shadow:0 14px 34px rgba(0,0,0,.32);backdrop-filter:blur(10px)}
.mkt-reveal-control__status{font-size:.75rem;line-height:1.3;color:#cbd5e1;white-space:nowrap}
.mkt-reveal-btn{cursor:pointer;border:1px solid #475569;background:#111827;color:#e2e8f0;border-radius:999px;padding:.42rem .75rem;font-size:.75rem;font-weight:700;line-height:1.2;white-space:nowrap}
.mkt-reveal-btn:hover{border-color:#93c5fd;color:#f8fafc;background:#17233a}
.mkt-reveal-btn:disabled{cursor:default;opacity:.62}
.mkt-reveal-btn--sound.is-ready{border-color:#22c55e;color:#bbf7d0;background:#052e16}
.mkt-reveal-btn--skip{border-color:#f59e0b;color:#fde68a}
.mkt-reveal-control.is-done .mkt-reveal-btn--skip{border-color:#475569;color:#cbd5e1;background:#0f172a}
@media(max-width:640px){
  .mkt-reveal-control{left:.65rem;right:.65rem;bottom:.65rem;max-width:none;justify-content:space-between;flex-wrap:wrap}
  .mkt-reveal-control__status{flex:1 1 100%}
}
@media(prefers-reduced-motion:reduce){
  html.mkt-section-reveal-enabled .mkt-section{opacity:1;transform:none;filter:none;transition:none;will-change:auto}
  .mkt-reveal-control{display:none}
}
@media print{
  html.mkt-section-reveal-enabled .mkt-section{opacity:1;transform:none;filter:none;transition:none;will-change:auto}
  .mkt-reveal-control{display:none!important}
}
.mkt-subhead{margin:1rem 0 .55rem;font-size:.95rem;line-height:1.4;color:#f8fafc}
.mkt-section--toc{background:#0f172a}
.mkt-toc{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:.45rem}
.mkt-toc__link{display:block;color:#bfdbfe;text-decoration:none;font-size:.84rem;line-height:1.35;background:#111c31;border:1px solid #26364f;border-radius:8px;padding:.5rem .65rem}
.mkt-toc__link:hover{border-color:#60a5fa;background:#16233a}
.mkt-mini-stats{margin:.6rem 0 0;padding-left:1.2rem;font-size:.85rem;color:#cbd5e1}
.mkt-mini-stats li{margin-bottom:.15rem}
.mkt-quality-pill{display:inline-block;border-radius:6px;padding:1px 8px;color:#0f172a;font-size:.72rem;font-weight:600}
.mkt-mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.78rem;color:#cbd5e1;word-break:break-all}
.mkt-attendance{font-size:.75rem}
.mkt-attendance th,.mkt-attendance td{padding:.25rem .35rem;text-align:center}
.mkt-attendance th:first-child,.mkt-attendance td:first-child{text-align:left;min-width:140px}
.mkt-att-cell{font-family:ui-monospace,monospace;font-weight:700}
.mkt-att-cell--on{color:#22c55e}
.mkt-att-cell--off{color:#475569}
.mkt-heatmap{font-size:.65rem}
.mkt-heatmap th,.mkt-heatmap td{padding:.15rem .25rem;text-align:center;min-width:1.6rem}
.mkt-heat-cell{color:#f8fafc;font-weight:700}
.mkt-bar{background:#1e3a5a;border-radius:4px;height:14px;width:100%;overflow:hidden}
.mkt-bar__fill{display:block;height:100%}
.mkt-departed-thumb{width:24px;height:24px;border-radius:6px;object-fit:cover;display:inline-block;background:#0f172a}
.mkt-departed-thumb--empty{border:1px dashed #334155}
.mkt-note{font-size:.78rem;color:#aab6c8;margin:0 0 .6rem}
.mkt-spec-note{font-size:.72rem;color:#fbbf24;background:rgba(251,191,36,0.08);border-left:3px solid #fbbf24;padding:.4rem .6rem;margin:0 0 .8rem;border-radius:0 4px 4px 0}
.mkt-section--participation-lead h2{border-left-color:#34d399}
.mkt-participation-headline{margin:.35rem 0 .65rem;font-size:clamp(1.05rem,3.2vw,1.35rem);line-height:1.55;color:#ecfdf5;font-weight:700}
.mkt-participation-lead-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.85rem;margin:.5rem 0 .75rem}
.mkt-participation-lead-grid--four{grid-template-columns:repeat(auto-fit,minmax(min(100%,9.5rem),1fr))}
.mkt-participation-lead-card{background:linear-gradient(160deg,#0f172a,#111827);border:1px solid #334155;border-radius:14px;padding:clamp(.85rem,3vw,1.1rem);min-width:0;text-align:center}
.mkt-participation-lead-card--visitors{border-color:rgba(56,189,248,.45);box-shadow:0 0 18px rgba(56,189,248,.08)}
.mkt-participation-lead-card--commenters{border-color:rgba(52,211,153,.45);box-shadow:0 0 18px rgba(52,211,153,.08)}
.mkt-participation-lead-card--gift{border-color:rgba(251,191,36,.45);box-shadow:0 0 18px rgba(251,191,36,.08)}
.mkt-participation-lead-card--ad{border-color:rgba(244,114,182,.45);box-shadow:0 0 18px rgba(244,114,182,.08)}
.mkt-participation-lead-card__label{display:block;font-size:.74rem;color:#94a3b8;margin-bottom:.25rem;letter-spacing:.03em}
.mkt-participation-lead-card__value{display:block;font-size:clamp(1.55rem,5vw,2.15rem);line-height:1.15;color:#f8fafc;font-weight:800;overflow-wrap:anywhere}
.mkt-participation-lead-card__hint{display:block;margin-top:.35rem;font-size:.72rem;color:#cbd5e1;line-height:1.45}
.mkt-participation-lead-insight{margin:.15rem 0 .55rem;font-size:.84rem;color:#dbeafe;line-height:1.55}
.mkt-hero-card{background:linear-gradient(135deg,#0f172a 0%,#1e293b 100%);border:1px solid #38bdf8;border-radius:16px;padding:clamp(1rem,4vw,1.6rem);text-align:center;box-shadow:0 0 24px rgba(56,189,248,.15)}
.mkt-hero-summary{font-size:clamp(.9rem,2.5vw,1.1rem);color:#e2e8f0;line-height:1.6;margin:0 0 .8rem}
.mkt-hero-stats{display:flex;align-items:center;justify-content:center;gap:.5rem;flex-wrap:wrap;margin:0 0 1rem}
.mkt-hero-stat{display:flex;flex-direction:column;align-items:center;gap:.1rem}
.mkt-hero-stat__val{font-size:clamp(1.4rem,5vw,2rem);font-weight:700;color:#38bdf8;line-height:1}
.mkt-hero-stat__label{font-size:.72rem;color:#94a3b8;text-transform:uppercase;letter-spacing:.04em}
.mkt-hero-stat__sep{color:#475569;font-size:1.5rem;line-height:1;margin:0 .25rem}
.mkt-hero-note{font-size:.75rem;opacity:.8;margin:.4rem 0 .2rem}
.mkt-hero-copy{background:#0284c7;color:#fff;border:none;border-radius:8px;padding:.5rem 1.1rem;font-size:.85rem;cursor:pointer;transition:background .15s}
.mkt-hero-copy:hover{background:#0369a1}
.mkt-kpi-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:.8rem}
.mkt-kpi{background:#0f172a;border-radius:10px;padding:.8rem;text-align:center;border:1px solid #334155}
.mkt-kpi__icon{font-size:1.4rem;display:block}
.mkt-kpi__val{font-size:1.3rem;font-weight:700;display:block;color:#f8fafc}
.mkt-kpi__label{font-size:.72rem;color:#94a3b8}
.mkt-kpi--compact .mkt-kpi__val{font-size:1.05rem;line-height:1.25}
.mkt-kpi--compact .mkt-kpi__label{font-size:.68rem;line-height:1.3}
.mkt-leg-inline{font-weight:700;margin:0 .2rem}
.mkt-note--legend{margin-top:.35rem}
.mkt-svg--vpos{max-height:168px}
.mkt-chart-wrap{overflow-x:auto}
.mkt-svg{width:100%;height:auto;max-height:260px}
.mkt-axis{font-size:10px;fill:#94a3b8}
.mkt-seg-wrap{display:flex;align-items:center;gap:2rem;flex-wrap:wrap}
.mkt-pie{width:180px;height:180px;flex-shrink:0}
.mkt-seg-legend{display:flex;flex-direction:column;gap:.5rem}
.mkt-leg{display:flex;align-items:center;gap:.4rem;font-size:.85rem}
.mkt-leg__dot{width:12px;height:12px;border-radius:3px;flex-shrink:0}
.mkt-rank-table{width:100%;border-collapse:collapse;table-layout:fixed}
.mkt-rank-table td:nth-child(1){width:2.5rem}.mkt-rank-table td:nth-child(2){width:40px}.mkt-rank-table td:nth-child(3){width:clamp(9rem,32%,22rem)}
.mkt-rank-table td{padding:.35rem .4rem;border-bottom:1px solid #1e293b}
.mkt-table-scroll{overflow-x:auto;-webkit-overflow-scrolling:touch}
.mkt-rank{width:100%;border-collapse:collapse;font-size:.83rem}
.mkt-rank th,.mkt-rank td{padding:.44rem .5rem;border-bottom:1px solid #334155;text-align:left;vertical-align:top}
.mkt-rank th{font-size:.72rem;color:#94a3b8;font-weight:700;white-space:nowrap;background:#17233a}
.mkt-rank td{color:#dbeafe}
.mkt-num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.mkt-rank-n{width:2rem;color:#94a3b8;text-align:right;font-size:.8rem}
.mkt-rank-av{width:28px;height:28px;border-radius:50%;object-fit:cover;display:block}
.mkt-rank-av--empty{background:#334155}
.mkt-rank-name{font-size:.85rem;overflow:hidden}
.mkt-rank-name>.nl-user-profile-link,.mkt-rank-name>span:not(.mkt-acct-badge):not(.mkt-follow-chip){display:inline-block;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;vertical-align:bottom}
.mkt-follow-chip{display:block;margin-top:2px;font-size:.7rem;color:#94a3b8;white-space:normal}
.mkt-section--commenter-follow h2{border-left-color:#22d3ee}
.mkt-cf-thumb{width:28px;height:28px;border-radius:50%;object-fit:cover;background:#0f172a;vertical-align:middle}
.mkt-cf-thumb--empty{display:inline-block;width:28px;height:28px;border:1px solid #334155;border-radius:50%}
.mkt-cf-user .nl-user-profile-link{color:#93c5fd}
.mkt-section--commenter-follow-analytics h2{border-left-color:#93c5fd}
.mkt-cfa-toolbar{display:flex;justify-content:flex-end;gap:.5rem;margin:0 0 .75rem;flex-wrap:wrap}
.mkt-cfa-csv-btn{cursor:pointer;border:1px solid rgba(147,197,253,.55);background:#0f172a;color:#dbeafe;border-radius:8px;padding:.48rem .8rem;font-size:.82rem;font-weight:700}
.mkt-cfa-csv-btn:hover{background:#17233a;border-color:#bfdbfe;color:#f8fafc}
.mkt-cfa-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:.65rem;margin:.65rem 0 .9rem}
.mkt-cfa-stat{background:#0f172a;border:1px solid #334155;border-radius:10px;padding:.65rem .75rem;min-width:0}
.mkt-cfa-stat span{display:block;font-size:.72rem;color:#93c5fd;margin-bottom:.1rem}
.mkt-cfa-stat strong{display:block;font-size:1.05rem;line-height:1.35;color:#f8fafc;overflow-wrap:anywhere}
.mkt-cfa-stat small{display:block;margin-top:.12rem;font-size:.68rem;color:#94a3b8}
/* v0.1.611 (OSINT Phase 3-A): 応援者パワー診断 セクション CSS */
.mkt-section--supporter-power h2{border-left-color:#f59e0b}
.mkt-spd-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:.65rem;margin:.65rem 0 .9rem}
.mkt-spd-stat{background:#0f172a;border:1px solid #334155;border-radius:10px;padding:.65rem .75rem;min-width:0}
.mkt-spd-stat span{display:block;font-size:.72rem;color:#fbbf24;margin-bottom:.1rem}
.mkt-spd-stat strong{display:block;font-size:1.05rem;line-height:1.35;color:#f8fafc;overflow-wrap:anywhere}
.mkt-spd-bar{display:flex;align-items:stretch;height:14px;border-radius:7px;overflow:hidden;margin:.6rem 0 .8rem;background:#0f172a;border:1px solid #334155}
.mkt-spd-bar__seg{display:block;min-width:2px}
.mkt-spd-tier-table{width:100%;border-collapse:collapse;margin:.4rem 0 1rem;font-size:.86rem}
.mkt-spd-tier-table th,.mkt-spd-tier-table td{padding:.4rem .55rem;border-bottom:1px solid #1e293b;text-align:left}
.mkt-spd-tier-table th{color:#fbbf24;font-weight:700;background:#0f172a}
.mkt-spd-badge{display:inline-block;min-width:1.6em;padding:.12rem .42rem;border-radius:6px;border:1px solid currentColor;font-weight:800;font-size:.78rem;letter-spacing:.04em;text-align:center}
.mkt-spd-top-heading{margin:1rem 0 .4rem;font-size:1rem;color:#fbbf24;font-weight:700}
.mkt-spd-top-table{width:100%;border-collapse:collapse;font-size:.82rem}
.mkt-spd-top-table th,.mkt-spd-top-table td{padding:.4rem .45rem;border-bottom:1px solid #1e293b;text-align:left;vertical-align:top}
.mkt-spd-top-table th{color:#fbbf24;font-weight:700;background:#0f172a;position:sticky;top:0}
.mkt-spd-pct{font-size:.7rem;color:#94a3b8;margin-left:.3rem}
.mkt-spd-segment-label{display:inline-block;margin-left:.4rem;padding:.05rem .3rem;font-size:.7rem;color:#cbd5e1;background:#1e293b;border-radius:4px}
.mkt-spd-components{font-size:.74rem;color:#cbd5e1;white-space:nowrap}
.mkt-spd-comp{display:inline-block;margin-right:.5rem;padding:.04rem .35rem;background:#0f172a;border:1px solid #334155;border-radius:4px}
.mkt-spd-formula-note{margin-top:.8rem;font-size:.72rem;color:#94a3b8;line-height:1.6}
/* v0.1.612: サムネ + nicovideo.jp/user リンク(既存 sectionCommenterFollowDirectory と同型) */
.mkt-spd-thumb{display:inline-block;width:28px;height:28px;border-radius:50%;background:#1e293b;border:1px solid #334155;object-fit:cover;vertical-align:middle}
.mkt-spd-thumb--empty{background:#1e293b}
.mkt-spd-user-link{color:#f8fafc;text-decoration:none;border-bottom:1px dotted #475569}
.mkt-spd-user-link:hover{color:#fbbf24;border-bottom-color:#fbbf24}
.mkt-section--interest-arrival h2{border-left-color:#6ee7b7}
.mkt-ia-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:.65rem;margin:.65rem 0 .9rem}
.mkt-ia-stat{background:#0f172a;border:1px solid #334155;border-radius:10px;padding:.65rem .75rem;min-width:0}
.mkt-ia-stat span{display:block;font-size:.72rem;color:#6ee7b7;margin-bottom:.1rem}
.mkt-ia-stat strong{display:block;font-size:1.05rem;line-height:1.35;color:#f8fafc;overflow-wrap:anywhere}
.mkt-ia-stat small{display:block;margin-top:.12rem;font-size:.68rem;color:#94a3b8}
.mkt-ia-table-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch}
.mkt-ia-table{width:100%;border-collapse:collapse;min-width:320px}
.mkt-ia-table th,.mkt-ia-table td{padding:.4rem .45rem;border-bottom:1px solid #1e293b;text-align:left;font-size:.84rem}
.mkt-ia-table th{color:#93c5fd;font-weight:700;background:#0f172a;position:sticky;top:0}
.mkt-cfa-chart-wrap{background:#0f172a;border:1px solid #334155;border-radius:10px;padding:.5rem;margin:.35rem 0 .55rem}
.mkt-cfa-svg{max-height:340px}
.mkt-cfa-plot-bg{fill:#0b1220;stroke:#334155;stroke-width:1}
.mkt-cfa-grid-line{stroke:#1f2a44;stroke-width:1}
.mkt-cfa-axis-line{stroke:#64748b;stroke-width:1.2}
.mkt-cfa-threshold{stroke:#fbbf24;stroke-width:1.4;stroke-dasharray:5 5;opacity:.78}
.mkt-cfa-legend{display:flex;flex-wrap:wrap;gap:.45rem .7rem;margin:.25rem 0 .85rem;font-size:.76rem;color:#cbd5e1}
.mkt-cfa-legend-item{display:inline-flex;align-items:center;gap:.28rem}
.mkt-cfa-legend-item i{display:inline-block;width:9px;height:9px;border-radius:50%;box-shadow:0 0 0 1px rgba(255,255,255,.16)}
.mkt-cfa-segments{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.7rem;margin:.8rem 0 0}
.mkt-cfa-seg-legend{list-style:none;margin:.8rem 0 .4rem;padding:0;display:flex;flex-direction:column;gap:.3rem;font-size:.82rem;color:#cbd5e1}
.mkt-cfa-seg-legend small{color:#94a3b8}
.mkt-cfa-seg-table td{white-space:nowrap}
.mkt-cfa-delta{margin-top:1rem;padding-top:.5rem;border-top:1px solid #334155}
.mkt-cfa-delta-grid,.mkt-cfa-profile-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.75rem;margin:.65rem 0}
.mkt-cfa-delta__title{margin:0 0 .35rem;font-size:.84rem;color:#e2e8f0}
.mkt-cfa-profile{margin-top:1rem;padding-top:.5rem;border-top:1px solid #334155}
.mkt-cfa-following-list{margin-top:1rem;padding-top:.5rem;border-top:1px solid #334155}
.mkt-hero-stat--participation .mkt-hero-stat__val{color:#34d399}
.mkt-cfa-card{background:#0f172a;border:1px solid #334155;border-radius:10px;padding:.78rem;min-width:0}
.mkt-cfa-card__head{display:flex;align-items:center;gap:.42rem;margin-bottom:.3rem}
.mkt-cfa-card__head h3{margin:0;font-size:.92rem;line-height:1.35;color:#f8fafc}
.mkt-cfa-card__dot{display:inline-block;width:10px;height:10px;border-radius:50%;flex:0 0 10px}
.mkt-cfa-card__count{display:block;font-size:1.05rem;line-height:1.3;color:#e0f2fe;margin:.15rem 0 .25rem}
.mkt-cfa-card__count small{font-size:.72rem;color:#94a3b8;margin-left:.25rem}
.mkt-cfa-card p{margin:.2rem 0 .55rem;color:#cbd5e1;font-size:.78rem;line-height:1.55}
.mkt-cfa-examples{list-style:none;margin:.35rem 0 0;padding:0;display:flex;flex-direction:column;gap:.35rem}
.mkt-cfa-examples li{display:flex;justify-content:space-between;gap:.6rem;align-items:baseline;border-top:1px solid #1f2a44;padding-top:.35rem;font-size:.78rem;line-height:1.45}
.mkt-cfa-examples li span{color:#94a3b8;text-align:right;white-space:nowrap;font-size:.72rem}
.mkt-thumb-grid__cell .mkt-follow-chip{margin-top:2px;font-size:.65rem;line-height:1.2}
/* レポート全体の共通リンク色。セクションごとに個別指定が無くても
   ユーザープロフィールリンクが暗い既定青のまま埋もれないようにする。 */
.mkt-section .nl-user-profile-link,.mkt-main .nl-user-profile-link{color:#93c5fd;text-decoration:underline;text-underline-offset:2px}
.mkt-section .nl-user-profile-link:hover,.mkt-main .nl-user-profile-link:hover{color:#dbeafe}
.mkt-rank-name .nl-user-profile-link{color:#93c5fd;text-decoration:underline;text-underline-offset:2px}
.mkt-rank-name .nl-user-profile-link:hover{color:#bfdbfe}
.mkt-rank-bar{position:relative;height:22px;background:#0f172a;border-radius:4px;overflow:hidden}
.mkt-rank-bar__fill{height:100%;background:linear-gradient(90deg,#3b82f6,#6366f1);border-radius:4px}
.mkt-rank-bar__label{position:absolute;right:6px;top:2px;font-size:.75rem;color:#f8fafc;font-weight:600}
.mkt-section--event-ranking h2{border-left-color:#facc15}
.mkt-event-rank__event-name{margin:.15rem 0 .75rem;font-size:.9rem;color:#fde68a;font-weight:700;line-height:1.45}
.mkt-event-self{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:.7rem;margin:.7rem 0 .95rem}
.mkt-event-self__card{background:#0f172a;border:1px solid #334155;border-radius:10px;padding:.75rem;min-width:0}
.mkt-event-self__label{display:block;font-size:.72rem;color:#94a3b8;margin-bottom:.25rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mkt-event-self__card strong{display:block;color:#f8fafc;font-size:1rem;line-height:1.35;overflow-wrap:anywhere}
.mkt-event-rank__subhead{margin:.3rem 0 .45rem;font-size:.9rem;color:#e2e8f0}
.mkt-event-rank__table-wrap{overflow-x:auto}
.mkt-event-rank__table{width:100%;border-collapse:collapse}
.mkt-event-rank__table td{padding:.4rem .45rem;border-bottom:1px solid #334155;vertical-align:middle}
.mkt-event-rank__rank{width:3.6rem;color:#fde68a;font-weight:700;font-size:.82rem;text-align:right}
.mkt-event-rank__thumb-cell{width:38px}
.mkt-event-rank__thumb{width:30px;height:30px;border-radius:8px;object-fit:cover;display:block;background:#0f172a}
.mkt-event-rank__thumb--empty{border:1px dashed #475569}
.mkt-event-rank__name{font-size:.85rem;color:#e2e8f0;min-width:140px;overflow-wrap:anywhere}
.mkt-event-rank__score{text-align:right;font-variant-numeric:tabular-nums;font-size:.85rem;color:#f8fafc;white-space:nowrap}
.mkt-event-rank__anon{display:inline-block;margin-left:.35rem;border:1px solid #475569;border-radius:999px;padding:0 .4rem;color:#94a3b8;font-size:.68rem}
.mkt-event-rank__stale{color:#fbbf24}
/* 0.1.12 (F3): サムネ付きユーザー一覧グリッド。トップコメンター表とは別軸で、
   どんな顔ぶれが応援してくれたかを視覚的に振り返るための面。 */
.mkt-section--thumb-grid h2{border-left-color:#fb923c}
.mkt-thumb-grid__heading{margin:1rem 0 .5rem;padding:0 0 .35rem;border-bottom:1px solid #334155;font-size:.92rem;font-weight:700;color:#cbd5e1;display:flex;align-items:baseline;gap:.5rem}
.mkt-thumb-grid__heading:first-of-type{margin-top:.4rem}
.mkt-thumb-grid__heading-count{font-size:.74rem;color:#94a3b8;font-weight:600}
.mkt-thumb-grid{list-style:none;margin:.6rem 0 0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:10px}
.mkt-thumb-grid__cell{display:flex;flex-direction:column;align-items:center;gap:4px;padding:8px 6px;background:#1e293b;border:1px solid #334155;border-radius:10px;min-width:0;text-align:center}
.mkt-thumb-grid__avatar-wrap{width:48px;height:48px;border-radius:50%;overflow:hidden;background:#0f172a;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.mkt-thumb-grid__avatar{width:48px;height:48px;object-fit:cover;display:block}
.mkt-thumb-grid__label{font-size:.74rem;line-height:1.25;color:#e2e8f0;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;width:100%}
.mkt-thumb-grid__label .nl-user-profile-link{color:#93c5fd}
.mkt-thumb-grid__count{font-size:.7rem;color:#94a3b8}
/* 2026-07-31: 名前・IDで絞り込む検索窓(マーケ分析HTMLに検索が1つも無かったため追加)。 */
.mkt-thumb-grid__search{margin:.75rem 0 1rem;display:flex;flex-direction:column;gap:.35rem}
.mkt-thumb-grid__search-label{font-size:.75rem;color:#64748b;font-weight:700}
.mkt-thumb-grid__search-input{width:100%;max-width:28rem;padding:.5rem .7rem;font-size:.9rem;border:1px solid #cbd5e1;border-radius:.5rem;background:#fff;color:#0f172a}
.mkt-thumb-grid__search-input:focus{outline:2px solid #2563eb;outline-offset:1px;border-color:#2563eb}
.mkt-thumb-grid__search-result{font-size:.75rem;color:#64748b;margin:0}
.mkt-hour-grid{display:grid;grid-template-columns:repeat(12,1fr);gap:4px}
.mkt-hour{border-radius:6px;text-align:center;padding:.5rem .2rem;min-height:52px;display:flex;flex-direction:column;justify-content:center;border:1px solid #334155}
.mkt-hour__label{font-size:.7rem;color:#94a3b8}
.mkt-hour__val{font-size:.9rem;font-weight:600}
.mkt-footer{text-align:center;padding:1.5rem;font-size:.72rem;color:#8b97a8}
.mkt-section--embed h2{border-left-color:#22d3ee}
.mkt-section--embed script{display:none}
.mkt-lead{margin:0 0 .85rem;font-size:.88rem;color:#e2e8f0;line-height:1.65}
.mkt-feature-list{margin:.4rem 0 0;padding-left:1.15rem;color:#cbd5e1;font-size:.82rem;line-height:1.65}
.mkt-feature-list li{margin:.45rem 0 0}
.mkt-feature-list li:first-child{margin-top:0}
.mkt-values-note{margin:.95rem 0 0;padding-top:.85rem;border-top:1px solid #334155;font-size:.82rem;color:#94a3b8;line-height:1.65}
.mkt-section--advice h2{border-left-color:#a78bfa}
@media(max-width:640px){
  .mkt-participation-lead-grid{grid-template-columns:1fr}
  .mkt-participation-headline{font-size:1rem}
  .mkt-participation-lead-card__value{font-size:1.65rem}
  .mkt-header{padding:1.35rem 1rem .85rem}
  .mkt-header__title{font-size:1.25rem}
  .mkt-header__sub{font-size:.76rem;line-height:1.55}
  .mkt-main{padding:1rem .65rem;overflow-x:hidden}
  .mkt-section{padding:1rem .9rem;border-radius:10px;margin-bottom:1rem;max-width:100%;overflow-x:auto;-webkit-overflow-scrolling:touch}
  .mkt-toc{grid-template-columns:1fr}
  .mkt-rank tbody th{white-space:normal}
  .mkt-cfa-toolbar{justify-content:flex-start}
  .mkt-cfa-stats{grid-template-columns:repeat(2,minmax(0,1fr))}
  .mkt-cfa-segments{grid-template-columns:1fr}
  .mkt-cfa-delta-grid,.mkt-cfa-profile-grid{grid-template-columns:1fr}
  .mkt-cfa-examples li{display:block}
  .mkt-cfa-examples li span{display:block;text-align:left;white-space:normal;margin-top:.08rem}
}
@media(max-width:480px){
}
@media(max-width:640px){
  .mkt-kpi-grid{grid-template-columns:repeat(2,1fr)}
  .mkt-hour-grid{grid-template-columns:repeat(6,1fr)}
  .mkt-seg-wrap{flex-direction:column;align-items:flex-start}
}
@media(max-width:380px){
  .mkt-kpi-grid{grid-template-columns:1fr}
}
.mkt-sg-pack{margin-bottom:.5rem}
.mkt-section--sg{border-left:4px solid #22c55e}
.mkt-sg-live-note{margin:.25rem 0 .7rem;padding:.55rem .7rem;border:1px dashed #4ade80;border-radius:10px;background:#0b2a1b;color:#dcfce7;font-size:.82rem;line-height:1.55}
.mkt-sg-note{margin:.35rem 0 .55rem;font-size:.85rem;color:#94a3b8;line-height:1.45}
.mkt-sg-line{margin:.25rem 0;font-weight:600;color:#f8fafc}
.mkt-sg-meta{margin:.15rem 0;font-size:.82rem;color:#94a3b8}
.mkt-sg-time{font-size:.82rem;color:#cbd5e1}
.mkt-section--narrative h2{border-left-color:#38bdf8}
.mkt-narrative-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:.8rem;margin:.8rem 0}
.mkt-narrative-card{background:#0f172a;border:1px solid #334155;border-radius:10px;padding:.8rem;min-width:0}
.mkt-narrative-card__head{display:flex;justify-content:space-between;gap:.6rem;align-items:baseline;font-size:.82rem;color:#cbd5e1;margin-bottom:.5rem;flex-wrap:wrap}
.mkt-narrative-card__head strong{color:#f8fafc;font-size:.95rem}
.mkt-narrative-keywords{display:flex;flex-wrap:wrap;gap:.35rem}
.mkt-narrative-keyword{display:inline-block;border:1px solid rgba(56,189,248,.45);background:rgba(56,189,248,.12);color:#bae6fd;border-radius:999px;padding:.12rem .45rem;font-size:.74rem}
.mkt-narrative-muted{color:#64748b;font-size:.78rem}
.mkt-narrative-samples{margin:.65rem 0 0;padding-left:1.1rem;color:#e2e8f0;font-size:.8rem;line-height:1.55}
.mkt-narrative-samples li{margin-bottom:.25rem}
.mkt-narrative-subhead{font-size:.9rem;margin:.9rem 0 .35rem;color:#f8fafc}
.mkt-narrative-hints{margin:.3rem 0 0;padding-left:1.2rem;color:#cbd5e1;font-size:.84rem}
.mkt-narrative-hints li{margin-bottom:.35rem}
.mkt-sg-sample{font-size:.88rem;color:#e2e8f0}
.mkt-section--data-summary h2{border-left-color:#14b8a6}
.mkt-data-card-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:.7rem;margin:.7rem 0 .9rem}
.mkt-data-card{background:#0f172a;border:1px solid #334155;border-radius:10px;padding:.75rem;min-width:0}
.mkt-data-card__label{display:block;font-size:.72rem;color:#5eead4;margin-bottom:.18rem}
.mkt-data-card__value{display:block;font-size:1.1rem;line-height:1.3;color:#f8fafc;overflow-wrap:anywhere}
.mkt-data-card__hint{display:block;margin-top:.25rem;font-size:.72rem;color:#94a3b8;line-height:1.45}
.mkt-data-matrix td:nth-child(1),.mkt-data-source-table td:nth-child(1){font-weight:700;color:#e2e8f0;white-space:nowrap}
.mkt-data-status{display:inline-block;border-radius:999px;padding:.08rem .45rem;font-size:.7rem;font-weight:700;border:1px solid #334155;background:#111827;color:#cbd5e1;white-space:nowrap}
.mkt-data-status--あり{border-color:rgba(20,184,166,.55);background:rgba(20,184,166,.14);color:#99f6e4}
.mkt-data-status--未取得{border-color:#475569;background:#111827;color:#94a3b8}
.mkt-data-status--なし,.mkt-data-status--少なめ{border-color:rgba(251,191,36,.45);background:rgba(251,191,36,.12);color:#fde68a}
.mkt-data-gift-items{display:flex;flex-wrap:wrap;gap:.4rem;margin:.35rem 0 0}
.mkt-data-gift-chip{display:inline-block;border:1px solid rgba(20,184,166,.5);background:rgba(20,184,166,.1);color:#ccfbf1;border-radius:999px;padding:.14rem .55rem;font-size:.76rem;line-height:1.35}
.mkt-data-gift-chip b{color:#f8fafc}
.mkt-section--funnel h2{border-left-color:#38bdf8}
.mkt-funnel-table td:nth-child(1),.mkt-priority-table td:nth-child(1){font-weight:700;color:#e2e8f0;white-space:nowrap}
.mkt-section--segment-action h2{border-left-color:#a3e635}
.mkt-segment-action-table td:nth-child(1),.mkt-support-overlap-table td:nth-child(1){font-weight:700;color:#e2e8f0;white-space:nowrap}
.mkt-section--analysis-skills h2{border-left-color:#60a5fa}
.mkt-section--harness h2{border-left-color:#f472b6}
.mkt-section--audience-gap h2{border-left-color:#22d3ee}
.mkt-audience-level{display:inline-block;margin:0 0 .75rem;border-radius:999px;padding:.18rem .62rem;font-size:.76rem;font-weight:700}
.mkt-audience-level--healthy{background:rgba(34,197,94,.14);color:#bbf7d0;border:1px solid rgba(34,197,94,.45)}
.mkt-audience-level--quiet{background:rgba(251,191,36,.14);color:#fde68a;border:1px solid rgba(251,191,36,.45)}
.mkt-audience-level--silent-crowd{background:rgba(248,113,113,.14);color:#fecaca;border:1px solid rgba(248,113,113,.45)}
.mkt-audience-level--unknown{background:#111827;color:#cbd5e1;border:1px solid #334155}
.mkt-audience-card-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:.7rem;margin:.3rem 0 .8rem}
.mkt-audience-card{background:#0f172a;border:1px solid #334155;border-radius:10px;padding:.75rem;min-width:0}
.mkt-audience-card__label{display:block;font-size:.72rem;color:#67e8f9;margin-bottom:.18rem}
.mkt-audience-card__value{display:block;font-size:1.1rem;line-height:1.3;color:#f8fafc;overflow-wrap:anywhere}
.mkt-audience-card__hint{display:block;margin-top:.25rem;font-size:.72rem;color:#94a3b8;line-height:1.45}
.mkt-section--supporter-chikuran h2{border-left-color:#a78bfa}
.mkt-supporter-card-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:.7rem;margin:.7rem 0 .85rem}
.mkt-supporter-card{background:#111827;border:1px solid #374151;border-radius:10px;padding:.75rem;min-width:0}
.mkt-supporter-card__label{display:block;font-size:.72rem;color:#c4b5fd;margin-bottom:.18rem}
.mkt-supporter-card__value{display:block;font-size:1.1rem;line-height:1.3;color:#f8fafc;overflow-wrap:anywhere}
.mkt-supporter-card__hint{display:block;margin-top:.25rem;font-size:.72rem;color:#9ca3af;line-height:1.45}
.mkt-supporter-summary{margin:.25rem 0 .75rem;color:#e9d5ff;font-size:.86rem;line-height:1.65}
.mkt-supporter-name{min-width:180px}
.mkt-supporter-person{display:flex;align-items:center;gap:.55rem;min-width:0}
.mkt-supporter-person span:last-child{min-width:0;overflow-wrap:anywhere}
.mkt-supporter-avatar{display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;flex:0 0 34px;border-radius:50%;object-fit:cover;background:#1f2937;border:1px solid #4b5563;color:#c4b5fd;font-size:.75rem;font-weight:700}
.mkt-supporter-avatar--empty{background:linear-gradient(135deg,#1f2937,#312e81);color:#ddd6fe}
.mkt-supporter-score-cell{min-width:130px}
.mkt-supporter-score{display:grid;grid-template-columns:auto 1fr;align-items:center;gap:.45rem}
.mkt-supporter-score strong{color:#f8fafc;font-size:.85rem}
.mkt-supporter-scorebar{display:block;height:8px;border-radius:999px;background:#1f2937;overflow:hidden;border:1px solid #374151}
.mkt-supporter-scorebar i{display:block;height:100%;border-radius:999px;background:linear-gradient(90deg,#22d3ee,#a78bfa)}
.mkt-supporter-sources{display:flex;flex-wrap:wrap;gap:.22rem;min-width:150px}
.mkt-supporter-source{display:inline-block;margin:.08rem .18rem .08rem 0;border:1px solid rgba(167,139,250,.45);background:rgba(167,139,250,.12);color:#ddd6fe;border-radius:999px;padding:.08rem .42rem;font-size:.7rem;line-height:1.35;white-space:nowrap}
.mkt-supporter-source--muted{border-color:#334155;background:#111827;color:#94a3b8}
.mkt-section--gift-deep h2{border-left-color:#f97316}
.mkt-gift-card-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:.7rem;margin:.7rem 0 .9rem}
.mkt-gift-card{background:#111827;border:1px solid #374151;border-radius:10px;padding:.75rem;min-width:0}
.mkt-gift-card__label{display:block;font-size:.72rem;color:#a7f3d0;margin-bottom:.18rem}
.mkt-gift-card__value{display:block;font-size:1.1rem;line-height:1.3;color:#f8fafc;overflow-wrap:anywhere}
.mkt-gift-card__hint{display:block;margin-top:.25rem;font-size:.72rem;color:#9ca3af;line-height:1.45}
.mkt-insight-list{margin:.6rem 0 .8rem;padding-left:1.15rem;color:#e5e7eb;font-size:.86rem}
.mkt-insight-list li{margin-bottom:.35rem}
.mkt-gift-sender{min-width:150px}
.mkt-gift-rank{display:inline-block;margin-left:.35rem;border:1px solid #f59e0b;border-radius:999px;padding:0 .42rem;color:#fde68a;font-size:.68rem;white-space:nowrap}
.mkt-gift-type{display:inline-block;border:1px solid rgba(251,146,60,.45);background:rgba(251,146,60,.12);color:#fed7aa;border-radius:999px;padding:.1rem .45rem;font-size:.74rem;line-height:1.35}
.mkt-gift-evidence{font-size:.78rem;color:#cbd5e1;min-width:150px}
.mkt-gift-window-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:.8rem}
.mkt-gift-moments .mkt-gm-summary{font-weight:700;margin:.4rem 0}
.mkt-gm-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:.7rem;margin:.6rem 0}
.mkt-gm-card{background:#0f172a;border:1px solid #334155;border-radius:10px;padding:.7rem .8rem;min-width:0}
.mkt-gm-time{font-size:.8rem;color:#93c5fd;font-variant-numeric:tabular-nums;margin-bottom:.35rem}
.mkt-gm-gifts{list-style:none;margin:0 0 .4rem;padding:0}
.mkt-gm-gift{display:flex;align-items:center;gap:.45rem;flex-wrap:wrap;margin:.15rem 0;font-size:.85rem}
.mkt-gm-gift--more{color:#94a3b8}
.mkt-gm-sender{font-weight:700;overflow-wrap:anywhere}
.mkt-gm-item{color:#cbd5e1}
.mkt-gm-pt{margin-left:auto;font-variant-numeric:tabular-nums;color:#fde68a}
.mkt-gm-delta{font-size:.85rem}
.mkt-gm-delta strong{font-size:1.05rem}
.mkt-gm-viewers{display:inline-block;margin-left:.4rem;font-size:.78rem;color:#aab6c8}
.mkt-gm-topics{margin-top:.35rem;font-size:.78rem;color:#aab6c8}
.mkt-gm-badge{display:inline-block;margin-left:.3rem;border:1px solid #475569;border-radius:999px;padding:.02rem .45rem;font-size:.7rem;color:#dbeafe}
.mkt-gm-badge--warn{border-color:rgba(251,191,36,.55);color:#fde68a}
.mkt-gm-notes{font-size:.8rem;color:#aab6c8;margin:.4rem 0;padding-left:1.1rem}
.mkt-ad-obs-list{list-style:none;margin:.4rem 0;padding:0}
.mkt-ad-obs-item{display:flex;align-items:center;gap:.5rem;flex-wrap:wrap;padding:.3rem 0;border-bottom:1px solid #1e293b;font-size:.85rem}
.mkt-ad-obs-text{color:#cbd5e1;font-variant-numeric:tabular-nums}
.mkt-gm-next{margin-top:.6rem;border-left:3px solid #38bdf8;padding:.3rem .7rem;background:rgba(15,23,42,.55)}
.mkt-gm-next h3{margin:.1rem 0 .3rem;font-size:.95rem}
.mkt-gm-next ul{margin:0;padding-left:1.1rem;font-size:.88rem}
.mkt-gift-window{background:#0f172a;border:1px solid #334155;border-radius:10px;padding:.8rem;min-width:0}
.mkt-gift-window__head{display:flex;justify-content:space-between;gap:.5rem;align-items:flex-start;flex-wrap:wrap;margin-bottom:.5rem}
.mkt-gift-window__head strong{color:#f8fafc;font-size:.95rem}
.mkt-gift-window__head span{color:#fdba74;font-size:.76rem;border:1px solid rgba(251,146,60,.45);border-radius:999px;padding:.08rem .45rem}
.mkt-gift-window__stats{display:grid;grid-template-columns:repeat(3,1fr);gap:.45rem;margin:.45rem 0}
.mkt-gift-window__stats div{background:#111827;border:1px solid #26364f;border-radius:8px;padding:.45rem;min-width:0}
.mkt-gift-window__stats dt{font-size:.68rem;color:#94a3b8}
.mkt-gift-window__stats dd{margin:0;color:#f8fafc;font-size:.78rem;line-height:1.35}
.mkt-gift-window__sample{margin:.5rem 0 .35rem;font-size:.82rem;color:#e2e8f0}
.mkt-gift-words{display:flex;flex-wrap:wrap;gap:.3rem}
.mkt-gift-word{display:inline-block;border:1px solid rgba(34,211,238,.4);background:rgba(34,211,238,.1);color:#a5f3fc;border-radius:999px;padding:.08rem .42rem;font-size:.72rem}
.mkt-gift-word--muted{border-color:#334155;background:#111827;color:#94a3b8}
.mkt-gift-window__source{margin:.5rem 0 0;font-size:.72rem;color:#94a3b8}
.mkt-gift-notes{margin:.75rem 0 0;padding-left:1.15rem;color:#94a3b8;font-size:.76rem}
.mkt-gift-ledger-items{display:flex;flex-wrap:wrap;gap:.55rem;margin:.5rem 0 .85rem}
.mkt-gift-ledger-item{display:inline-flex;align-items:center;gap:.35rem;padding:.35rem .55rem;border:1px solid #374151;border-radius:10px;background:#111827;font-size:.78rem;color:#e2e8f0;max-width:100%}
.mkt-gift-ledger-item__thumb{width:32px;height:32px;border-radius:6px;object-fit:contain;flex:0 0 auto;background:#0f172a}
.mkt-gift-ledger-item__thumb--empty{width:32px;height:32px;border-radius:6px;background:#1f2937;display:inline-block}
.mkt-gift-ledger-item__name{overflow-wrap:anywhere;line-height:1.35}
.mkt-gift-ledger-item strong{color:#fdba74;font-weight:700}
.mkt-gift-ledger-table .mkt-gift-ledger-itemcell{display:flex;align-items:center;gap:.45rem;min-width:140px}
.mkt-gift-ledger-row__thumb{width:28px;height:28px;border-radius:6px;object-fit:contain;flex:0 0 auto}
.mkt-gift-ledger-row__thumb--empty{width:28px;height:28px;border-radius:6px;background:#1f2937;display:inline-block}
.mkt-gift-ledger-time{font-variant-numeric:tabular-nums;white-space:nowrap}
.mkt-gift-ledger-charts{display:grid;gap:1rem;margin:.65rem 0 1rem}
@media(min-width:720px){.mkt-gift-ledger-charts{grid-template-columns:1fr 1fr}}
.mkt-gift-chart{margin:.35rem 0 .5rem}
.mkt-gift-chart__label{font-weight:600;max-width:14rem;overflow-wrap:anywhere;line-height:1.35}
.mkt-gift-chart__identity{display:flex;align-items:flex-start;gap:.45rem}
.mkt-gift-chart__name{display:flex;flex-direction:column;gap:.1rem;min-width:0}
.mkt-gift-chart-table--sender .mkt-gift-thumb{width:28px;height:28px;border-radius:50%;object-fit:cover;flex:0 0 auto}
.mkt-gift-chart-table--sender .mkt-gift-thumb--empty{width:28px;height:28px;border-radius:50%;background:#1f2937;display:inline-block}
.mkt-gift-chart-table--item .mkt-gift-ledger-item__thumb{border-radius:6px;object-fit:contain}
.mkt-gift-chart__item-name{display:block;font-weight:600;line-height:1.35}
.mkt-gift-sender-items li.mkt-gift-sender-item{display:flex;flex-wrap:wrap;align-items:center;gap:.3rem .45rem}
.mkt-gift-sender-items li.mkt-gift-sender-item .mkt-gift-ledger-item__thumb{flex:0 0 auto}
.mkt-gift-chart__sub{display:block;font-size:.72rem;font-weight:400;color:#94a3b8;margin-top:.15rem}
.mkt-gift-chart-table th:first-child{width:38%}
.mkt-gift-chart-table tbody th{white-space:normal}
.mkt-gift-sender-table .mkt-gift-sender-items{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:.35rem}
.mkt-gift-sender-items li{font-size:.78rem;line-height:1.4;color:#e2e8f0;display:flex;flex-wrap:wrap;align-items:baseline;gap:.25rem .4rem}
.mkt-gift-sender-item__name{overflow-wrap:anywhere}
.mkt-gift-sender-items strong{color:#fdba74;font-weight:700}
.mkt-gift-sender-item__pt{color:#94a3b8;font-variant-numeric:tabular-nums}
@media(max-width:560px){
  .mkt-data-matrix,.mkt-data-source-table,.mkt-funnel-table,.mkt-priority-table,.mkt-segment-action-table,.mkt-support-overlap-table,.mkt-skill-table,.mkt-harness-layer-table,.mkt-harness-gate-table{min-width:0}
  .mkt-data-matrix thead,.mkt-data-source-table thead,.mkt-funnel-table thead,.mkt-priority-table thead,.mkt-segment-action-table thead,.mkt-support-overlap-table thead,.mkt-skill-table thead,.mkt-harness-layer-table thead,.mkt-harness-gate-table thead{display:none}
  .mkt-data-matrix,.mkt-data-matrix tbody,.mkt-data-matrix tr,.mkt-data-matrix td,.mkt-data-source-table,.mkt-data-source-table tbody,.mkt-data-source-table tr,.mkt-data-source-table td,.mkt-funnel-table,.mkt-funnel-table tbody,.mkt-funnel-table tr,.mkt-funnel-table td,.mkt-priority-table,.mkt-priority-table tbody,.mkt-priority-table tr,.mkt-priority-table td,.mkt-segment-action-table,.mkt-segment-action-table tbody,.mkt-segment-action-table tr,.mkt-segment-action-table td,.mkt-support-overlap-table,.mkt-support-overlap-table tbody,.mkt-support-overlap-table tr,.mkt-support-overlap-table td,.mkt-skill-table,.mkt-skill-table tbody,.mkt-skill-table tr,.mkt-skill-table td,.mkt-harness-layer-table,.mkt-harness-layer-table tbody,.mkt-harness-layer-table tr,.mkt-harness-layer-table td,.mkt-harness-gate-table,.mkt-harness-gate-table tbody,.mkt-harness-gate-table tr,.mkt-harness-gate-table td{display:block;width:100%}
  .mkt-data-matrix tr,.mkt-data-source-table tr,.mkt-funnel-table tr,.mkt-priority-table tr,.mkt-segment-action-table tr,.mkt-support-overlap-table tr,.mkt-skill-table tr,.mkt-harness-layer-table tr,.mkt-harness-gate-table tr{border:1px solid #334155;border-radius:10px;margin:.55rem 0;padding:.45rem;background:#0f172a}
  .mkt-data-matrix td,.mkt-data-source-table td,.mkt-funnel-table td,.mkt-priority-table td,.mkt-segment-action-table td,.mkt-support-overlap-table td,.mkt-skill-table td,.mkt-harness-layer-table td,.mkt-harness-gate-table td{border:0;padding:.28rem .15rem;display:flex;justify-content:space-between;gap:.8rem;align-items:flex-start}
  .mkt-data-matrix td::before,.mkt-data-source-table td::before,.mkt-funnel-table td::before,.mkt-priority-table td::before,.mkt-segment-action-table td::before,.mkt-support-overlap-table td::before,.mkt-skill-table td::before,.mkt-harness-layer-table td::before,.mkt-harness-gate-table td::before{content:attr(data-label);color:#94a3b8;font-size:.72rem;flex:0 0 5.8rem}
  .mkt-data-matrix td:nth-child(1),.mkt-data-source-table td:nth-child(1),.mkt-funnel-table td:nth-child(1),.mkt-priority-table td:nth-child(1),.mkt-segment-action-table td:nth-child(1),.mkt-support-overlap-table td:nth-child(1),.mkt-skill-table td:nth-child(1),.mkt-harness-layer-table td:nth-child(1),.mkt-harness-gate-table td:nth-child(1){white-space:normal}
  .mkt-audience-window-table{min-width:0}
  .mkt-audience-window-table thead{display:none}
  .mkt-audience-window-table,.mkt-audience-window-table tbody,.mkt-audience-window-table tr,.mkt-audience-window-table td{display:block;width:100%}
  .mkt-audience-window-table tr{border:1px solid #334155;border-radius:10px;margin:.55rem 0;padding:.45rem;background:#0f172a}
  .mkt-audience-window-table td{border:0;padding:.28rem .15rem;display:flex;justify-content:space-between;gap:.8rem}
  .mkt-audience-window-table td::before{content:attr(data-label);color:#94a3b8;font-size:.72rem;flex:0 0 7.2rem}
  .mkt-supporter-table{min-width:0}
  .mkt-supporter-table thead{display:none}
  .mkt-supporter-table,.mkt-supporter-table tbody,.mkt-supporter-table tr,.mkt-supporter-table td{display:block;width:100%}
  .mkt-supporter-table tr{border:1px solid #334155;border-radius:10px;margin:.55rem 0;padding:.45rem;background:#0f172a}
  .mkt-supporter-table td{border:0;padding:.28rem .15rem;display:flex;justify-content:space-between;gap:.8rem;align-items:flex-start}
  .mkt-supporter-table td::before{content:attr(data-label);color:#94a3b8;font-size:.72rem;flex:0 0 5.8rem}
  .mkt-supporter-name,.mkt-supporter-score-cell,.mkt-supporter-sources{min-width:0}
  .mkt-supporter-person{justify-content:flex-end;text-align:right;max-width:100%}
  .mkt-supporter-score{min-width:140px}
  .mkt-supporter-sources{justify-content:flex-end;text-align:right;max-width:100%}
  .mkt-gift-table{min-width:0}
  .mkt-gift-ledger-table{min-width:0}
  .mkt-gift-ledger-table thead{display:none}
  .mkt-gift-ledger-table,.mkt-gift-ledger-table tbody,.mkt-gift-ledger-table tr,.mkt-gift-ledger-table td{display:block;width:100%}
  .mkt-gift-ledger-table tr{border:1px solid #334155;border-radius:10px;margin:.55rem 0;padding:.45rem;background:#0f172a}
  .mkt-gift-ledger-table td{border:0;padding:.28rem .15rem;display:flex;justify-content:space-between;gap:.8rem}
  .mkt-gift-ledger-table td::before{content:attr(data-label);color:#94a3b8;font-size:.72rem;flex:0 0 5.8rem}
  .mkt-gift-sender-table{min-width:0}
  .mkt-gift-sender-table thead{display:none}
  .mkt-gift-sender-table,.mkt-gift-sender-table tbody,.mkt-gift-sender-table tr,.mkt-gift-sender-table td{display:block;width:100%}
  .mkt-gift-sender-table tr{border:1px solid #334155;border-radius:10px;margin:.55rem 0;padding:.45rem;background:#0f172a}
  .mkt-gift-sender-table td{border:0;padding:.28rem .15rem;display:flex;justify-content:space-between;gap:.8rem}
  .mkt-gift-sender-table td::before{content:attr(data-label);color:#94a3b8;font-size:.72rem;flex:0 0 5.8rem}
  .mkt-gift-ledger-charts{grid-template-columns:minmax(0,1fr)}
  .mkt-gift-chart-table{min-width:0;table-layout:fixed}
  .mkt-gift-chart-table th:first-child{width:45%}
  .mkt-gift-chart-table th:last-child{width:34%}
  .mkt-gift-chart-table .mkt-num{white-space:normal;overflow-wrap:anywhere}
  .mkt-gift-table thead{display:none}
  .mkt-gift-table,.mkt-gift-table tbody,.mkt-gift-table tr,.mkt-gift-table td{display:block;width:100%}
  .mkt-gift-table tr{border:1px solid #334155;border-radius:10px;margin:.55rem 0;padding:.45rem;background:#0f172a}
  .mkt-gift-table td{border:0;padding:.28rem .15rem;display:flex;justify-content:space-between;gap:.8rem}
  .mkt-gift-table td::before{content:attr(data-label);color:#94a3b8;font-size:.72rem;flex:0 0 5.8rem}
  .mkt-gift-evidence{min-width:0;text-align:right}
  .mkt-gift-window__stats{grid-template-columns:1fr}
}
@media print{
  body{background:#fff;color:#0f172a}
  .mkt-header,.mkt-section{background:#f1f5f9;border-color:#cbd5e1;box-shadow:none}
  .mkt-section{break-inside:avoid-page}
  .mkt-chart-wrap{overflow:visible}
}
`;

/** HTML レポート等への埋め込み用（来場・コメント参加ブロック）。 */
export const AUDIENCE_PARTICIPATION_LEAD_SECTION_CSS = `
.mkt-section{content-visibility:auto;contain-intrinsic-size:auto 360px;contain:layout style paint;background:#1e293b;border-radius:12px;padding:1.2rem 1.4rem;margin-bottom:1.2rem;border:1px solid #334155;scroll-margin-top:1rem}
.mkt-section h2{margin:0 0 .8rem;font-size:1.1rem;line-height:1.35;color:#f8fafc;border-left:4px solid #3b82f6;padding-left:.6rem}
.mkt-section p,.mkt-section li{overflow-wrap:anywhere}
.mkt-note{font-size:.78rem;color:#aab6c8;margin:0 0 .6rem}
.mkt-spec-note{font-size:.72rem;color:#fbbf24;background:rgba(251,191,36,0.08);border-left:3px solid #fbbf24;padding:.4rem .6rem;margin:0 0 .8rem;border-radius:0 4px 4px 0}
.mkt-section--participation-lead h2{border-left-color:#34d399}
.mkt-participation-headline{margin:.35rem 0 .65rem;font-size:clamp(1.05rem,3.2vw,1.35rem);line-height:1.55;color:#ecfdf5;font-weight:700}
.mkt-participation-lead-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.85rem;margin:.5rem 0 .75rem}
.mkt-participation-lead-grid--four{grid-template-columns:repeat(auto-fit,minmax(min(100%,9.5rem),1fr))}
.mkt-participation-lead-card{background:linear-gradient(160deg,#0f172a,#111827);border:1px solid #334155;border-radius:14px;padding:clamp(.85rem,3vw,1.1rem);min-width:0;text-align:center}
.mkt-participation-lead-card--visitors{border-color:rgba(56,189,248,.45);box-shadow:0 0 18px rgba(56,189,248,.08)}
.mkt-participation-lead-card--commenters{border-color:rgba(52,211,153,.45);box-shadow:0 0 18px rgba(52,211,153,.08)}
.mkt-participation-lead-card--gift{border-color:rgba(251,191,36,.45);box-shadow:0 0 18px rgba(251,191,36,.08)}
.mkt-participation-lead-card--ad{border-color:rgba(244,114,182,.45);box-shadow:0 0 18px rgba(244,114,182,.08)}
.mkt-participation-lead-card__label{display:block;font-size:.74rem;color:#94a3b8;margin-bottom:.25rem;letter-spacing:.03em}
.mkt-participation-lead-card__value{display:block;font-size:clamp(1.55rem,5vw,2.15rem);line-height:1.15;color:#f8fafc;font-weight:800;overflow-wrap:anywhere}
.mkt-participation-lead-card__hint{display:block;margin-top:.35rem;font-size:.72rem;color:#cbd5e1;line-height:1.45}
.mkt-participation-lead-insight{margin:.15rem 0 .55rem;font-size:.84rem;color:#dbeafe;line-height:1.55}
.mkt-audience-level{display:inline-block;margin:0 0 .75rem;border-radius:999px;padding:.18rem .62rem;font-size:.76rem;font-weight:700}
.mkt-audience-level--healthy{background:rgba(34,197,94,.14);color:#bbf7d0;border:1px solid rgba(34,197,94,.45)}
.mkt-audience-level--quiet{background:rgba(251,191,36,.14);color:#fde68a;border:1px solid rgba(251,191,36,.45)}
.mkt-audience-level--silent-crowd{background:rgba(248,113,113,.14);color:#fecaca;border:1px solid rgba(248,113,113,.45)}
.mkt-audience-level--unknown{background:#111827;color:#cbd5e1;border:1px solid #334155}
.mkt-section .mkt-toc__link{color:#93c5fd;text-decoration:underline;text-underline-offset:2px}
@media(max-width:640px){
  .mkt-section{padding:1rem .9rem;border-radius:10px;margin-bottom:1rem;max-width:100%;overflow-x:auto;-webkit-overflow-scrolling:touch}
  .mkt-participation-lead-grid{grid-template-columns:1fr}
  .mkt-participation-headline{font-size:1rem}
  .mkt-participation-lead-card__value{font-size:1.65rem}
}
`;

/** @returns {string} */
export function audienceParticipationLeadEmbeddedCss() {
  return AUDIENCE_PARTICIPATION_LEAD_SECTION_CSS;
}

/** HTML レポート等への埋め込み用（コメンターフォロー一覧・分析セクション）。 */
export const COMMENTER_FOLLOW_SECTION_CSS = `
.mkt-cf-row--hidden{display:none}
.mkt-cf-more-wrap{margin:.75rem 0 0;text-align:center}
.mkt-cf-more-btn{cursor:pointer;border:1px solid #475569;background:#0f172a;color:#cbd5e1;border-radius:999px;padding:.45rem 1rem;font-size:.82rem}
.mkt-cf-more-btn:hover{border-color:#93c5fd;color:#f8fafc}
.mkt-section{content-visibility:auto;contain-intrinsic-size:auto 360px;contain:layout style paint;background:#1e293b;border-radius:12px;padding:1.2rem 1.4rem;margin-bottom:1.2rem;border:1px solid #334155;scroll-margin-top:1rem}
.mkt-section h2{margin:0 0 .8rem;font-size:1.1rem;line-height:1.35;color:#f8fafc;border-left:4px solid #3b82f6;padding-left:.6rem}
.mkt-section p,.mkt-section li{overflow-wrap:anywhere}
.mkt-note{font-size:.78rem;color:#aab6c8;margin:0 0 .6rem}
.mkt-spec-note{font-size:.72rem;color:#fbbf24;background:rgba(251,191,36,0.08);border-left:3px solid #fbbf24;padding:.4rem .6rem;margin:0 0 .8rem;border-radius:0 4px 4px 0}
.mkt-chart-wrap{overflow-x:auto}
.mkt-svg{width:100%;height:auto;max-height:260px}
.mkt-axis{font-size:10px;fill:#94a3b8}
.mkt-table-scroll{overflow-x:auto;-webkit-overflow-scrolling:touch}
.mkt-rank{width:100%;border-collapse:collapse;font-size:.83rem}
.mkt-rank th,.mkt-rank td{padding:.44rem .5rem;border-bottom:1px solid #334155;text-align:left;vertical-align:top}
.mkt-rank th{font-size:.72rem;color:#94a3b8;font-weight:700;white-space:nowrap;background:#17233a}
.mkt-rank td{color:#dbeafe}
.mkt-num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.mkt-acct-badge{display:inline-block;margin-left:.4rem;border-radius:999px;padding:.02rem .42rem;font-size:.66rem;font-weight:700;line-height:1.5;vertical-align:middle;white-space:nowrap}
.mkt-acct-badge--prem{border:1px solid rgba(251,191,36,.55);background:rgba(251,191,36,.16);color:#fde68a}
.mkt-acct-badge--reg{border:1px solid #475569;background:#0f172a;color:#cbd5e1}
.mkt-section--commenter-follow h2{border-left-color:#22d3ee}
.mkt-cf-thumb{width:28px;height:28px;border-radius:50%;object-fit:cover;background:#0f172a;vertical-align:middle}
.mkt-cf-thumb--empty{display:inline-block;width:28px;height:28px;border:1px solid #334155;border-radius:50%}
.mkt-cf-user .nl-user-profile-link{color:#93c5fd}
.mkt-section--commenter-follow-analytics h2{border-left-color:#93c5fd}
.mkt-cfa-toolbar{display:flex;justify-content:flex-end;gap:.5rem;margin:0 0 .75rem;flex-wrap:wrap}
.mkt-cfa-csv-btn{cursor:pointer;border:1px solid rgba(147,197,253,.55);background:#0f172a;color:#dbeafe;border-radius:8px;padding:.48rem .8rem;font-size:.82rem;font-weight:700}
.mkt-cfa-csv-btn:hover{background:#17233a;border-color:#bfdbfe;color:#f8fafc}
.mkt-cfa-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:.65rem;margin:.65rem 0 .9rem}
.mkt-cfa-stat{background:#0f172a;border:1px solid #334155;border-radius:10px;padding:.65rem .75rem;min-width:0}
.mkt-cfa-stat span{display:block;font-size:.72rem;color:#93c5fd;margin-bottom:.1rem}
.mkt-cfa-stat strong{display:block;font-size:1.05rem;line-height:1.35;color:#f8fafc;overflow-wrap:anywhere}
.mkt-cfa-stat small{display:block;margin-top:.12rem;font-size:.68rem;color:#94a3b8}
/* v0.1.611 (OSINT Phase 3-A): 応援者パワー診断 セクション CSS */
.mkt-section--supporter-power h2{border-left-color:#f59e0b}
.mkt-spd-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:.65rem;margin:.65rem 0 .9rem}
.mkt-spd-stat{background:#0f172a;border:1px solid #334155;border-radius:10px;padding:.65rem .75rem;min-width:0}
.mkt-spd-stat span{display:block;font-size:.72rem;color:#fbbf24;margin-bottom:.1rem}
.mkt-spd-stat strong{display:block;font-size:1.05rem;line-height:1.35;color:#f8fafc;overflow-wrap:anywhere}
.mkt-spd-bar{display:flex;align-items:stretch;height:14px;border-radius:7px;overflow:hidden;margin:.6rem 0 .8rem;background:#0f172a;border:1px solid #334155}
.mkt-spd-bar__seg{display:block;min-width:2px}
.mkt-spd-tier-table{width:100%;border-collapse:collapse;margin:.4rem 0 1rem;font-size:.86rem}
.mkt-spd-tier-table th,.mkt-spd-tier-table td{padding:.4rem .55rem;border-bottom:1px solid #1e293b;text-align:left}
.mkt-spd-tier-table th{color:#fbbf24;font-weight:700;background:#0f172a}
.mkt-spd-badge{display:inline-block;min-width:1.6em;padding:.12rem .42rem;border-radius:6px;border:1px solid currentColor;font-weight:800;font-size:.78rem;letter-spacing:.04em;text-align:center}
.mkt-spd-top-heading{margin:1rem 0 .4rem;font-size:1rem;color:#fbbf24;font-weight:700}
.mkt-spd-top-table{width:100%;border-collapse:collapse;font-size:.82rem}
.mkt-spd-top-table th,.mkt-spd-top-table td{padding:.4rem .45rem;border-bottom:1px solid #1e293b;text-align:left;vertical-align:top}
.mkt-spd-top-table th{color:#fbbf24;font-weight:700;background:#0f172a;position:sticky;top:0}
.mkt-spd-pct{font-size:.7rem;color:#94a3b8;margin-left:.3rem}
.mkt-spd-segment-label{display:inline-block;margin-left:.4rem;padding:.05rem .3rem;font-size:.7rem;color:#cbd5e1;background:#1e293b;border-radius:4px}
.mkt-spd-components{font-size:.74rem;color:#cbd5e1;white-space:nowrap}
.mkt-spd-comp{display:inline-block;margin-right:.5rem;padding:.04rem .35rem;background:#0f172a;border:1px solid #334155;border-radius:4px}
.mkt-spd-formula-note{margin-top:.8rem;font-size:.72rem;color:#94a3b8;line-height:1.6}
/* v0.1.612: サムネ + nicovideo.jp/user リンク(既存 sectionCommenterFollowDirectory と同型) */
.mkt-spd-thumb{display:inline-block;width:28px;height:28px;border-radius:50%;background:#1e293b;border:1px solid #334155;object-fit:cover;vertical-align:middle}
.mkt-spd-thumb--empty{background:#1e293b}
.mkt-spd-user-link{color:#f8fafc;text-decoration:none;border-bottom:1px dotted #475569}
.mkt-spd-user-link:hover{color:#fbbf24;border-bottom-color:#fbbf24}
.mkt-section--interest-arrival h2{border-left-color:#6ee7b7}
.mkt-ia-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:.65rem;margin:.65rem 0 .9rem}
.mkt-ia-stat{background:#0f172a;border:1px solid #334155;border-radius:10px;padding:.65rem .75rem;min-width:0}
.mkt-ia-stat span{display:block;font-size:.72rem;color:#6ee7b7;margin-bottom:.1rem}
.mkt-ia-stat strong{display:block;font-size:1.05rem;line-height:1.35;color:#f8fafc;overflow-wrap:anywhere}
.mkt-ia-stat small{display:block;margin-top:.12rem;font-size:.68rem;color:#94a3b8}
.mkt-ia-table-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch}
.mkt-ia-table{width:100%;border-collapse:collapse;min-width:320px}
.mkt-ia-table th,.mkt-ia-table td{padding:.4rem .45rem;border-bottom:1px solid #1e293b;text-align:left;font-size:.84rem}
.mkt-ia-table th{color:#93c5fd;font-weight:700;background:#0f172a;position:sticky;top:0}
.mkt-cfa-chart-wrap{background:#0f172a;border:1px solid #334155;border-radius:10px;padding:.5rem;margin:.35rem 0 .55rem}
.mkt-cfa-svg{max-height:340px}
.mkt-cfa-plot-bg{fill:#0b1220;stroke:#334155;stroke-width:1}
.mkt-cfa-grid-line{stroke:#1f2a44;stroke-width:1}
.mkt-cfa-axis-line{stroke:#64748b;stroke-width:1.2}
.mkt-cfa-threshold{stroke:#fbbf24;stroke-width:1.4;stroke-dasharray:5 5;opacity:.78}
.mkt-cfa-legend{display:flex;flex-wrap:wrap;gap:.45rem .7rem;margin:.25rem 0 .85rem;font-size:.76rem;color:#cbd5e1}
.mkt-cfa-legend-item{display:inline-flex;align-items:center;gap:.28rem}
.mkt-cfa-legend-item i{display:inline-block;width:9px;height:9px;border-radius:50%;box-shadow:0 0 0 1px rgba(255,255,255,.16)}
.mkt-cfa-segments{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.7rem;margin:.8rem 0 0}
.mkt-cfa-delta{margin-top:1rem;padding-top:.5rem;border-top:1px solid #334155}
.mkt-cfa-delta-grid,.mkt-cfa-profile-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.75rem;margin:.65rem 0}
.mkt-cfa-delta__title{margin:0 0 .35rem;font-size:.84rem;color:#e2e8f0}
.mkt-cfa-profile{margin-top:1rem;padding-top:.5rem;border-top:1px solid #334155}
.mkt-cfa-following-list{margin-top:1rem;padding-top:.5rem;border-top:1px solid #334155}
.mkt-hero-stat--participation .mkt-hero-stat__val{color:#34d399}
.mkt-cfa-card{background:#0f172a;border:1px solid #334155;border-radius:10px;padding:.78rem;min-width:0}
.mkt-cfa-card__head{display:flex;align-items:center;gap:.42rem;margin-bottom:.3rem}
.mkt-cfa-card__head h3{margin:0;font-size:.92rem;line-height:1.35;color:#f8fafc}
.mkt-cfa-card__dot{display:inline-block;width:10px;height:10px;border-radius:50%;flex:0 0 10px}
.mkt-cfa-card__count{display:block;font-size:1.05rem;line-height:1.3;color:#e0f2fe;margin:.15rem 0 .25rem}
.mkt-cfa-card__count small{font-size:.72rem;color:#94a3b8;margin-left:.25rem}
.mkt-cfa-card p{margin:.2rem 0 .55rem;color:#cbd5e1;font-size:.78rem;line-height:1.55}
.mkt-cfa-examples{list-style:none;margin:.35rem 0 0;padding:0;display:flex;flex-direction:column;gap:.35rem}
.mkt-cfa-examples li{display:flex;justify-content:space-between;gap:.6rem;align-items:baseline;border-top:1px solid #1f2a44;padding-top:.35rem;font-size:.78rem;line-height:1.45}
.mkt-cfa-examples li span{color:#94a3b8;text-align:right;white-space:nowrap;font-size:.72rem}
.mkt-section .nl-user-profile-link{color:#93c5fd;text-decoration:underline;text-underline-offset:2px}
.mkt-section .nl-user-profile-link:hover{color:#dbeafe}
@media(max-width:640px){
  .mkt-section{padding:1rem .9rem;border-radius:10px;margin-bottom:1rem;max-width:100%;overflow-x:auto;-webkit-overflow-scrolling:touch}
  .mkt-rank tbody th{white-space:normal}
  .mkt-cfa-toolbar{justify-content:flex-start}
  .mkt-cfa-stats{grid-template-columns:repeat(2,minmax(0,1fr))}
  .mkt-cfa-segments{grid-template-columns:1fr}
  .mkt-cfa-delta-grid,.mkt-cfa-profile-grid{grid-template-columns:1fr}
  .mkt-cfa-examples li{display:block}
  .mkt-cfa-examples li span{display:block;text-align:left;white-space:normal;margin-top:.08rem}
}
`;

/**
 * @param {MarketingReport} report
 * @param {{
 *   maskShare?: boolean,
 *   identiconResolver?: (uid: string) => string,
 *   broadcasterUserId?: string,
 *   sectionId?: string,
 *   extraSectionClass?: string
 * }} [opts]
 * @returns {string}
 */
export function buildCommenterFollowDirectorySectionHtml(report, opts = {}) {
  const html = sectionCommenterFollowDirectory(
    report,
    opts.maskShare === true,
    opts.identiconResolver,
    opts.broadcasterUserId || '',
    { sectionId: opts.sectionId || 'mkt-commenter-follow' }
  );
  return wrapCommenterFollowSectionForEmbed(html, opts.extraSectionClass);
}

/**
 * @param {MarketingReport} report
 * @param {{
 *   maskShare?: boolean,
 *   broadcasterUserId?: string,
 *   sectionId?: string,
 *   csvButtonId?: string,
 *   extraSectionClass?: string
 * }} [opts]
 * @returns {string}
 */
export function buildCommenterFollowAnalyticsSectionHtml(report, opts = {}) {
  const html = sectionCommenterFollowAnalytics(
    report,
    opts.maskShare === true,
    opts.broadcasterUserId || '',
    {
      sectionId: opts.sectionId || 'mkt-commenter-follow-analytics',
      csvButtonId: opts.csvButtonId || 'mkt-commenter-follow-csv'
    }
  );
  return wrapCommenterFollowSectionForEmbed(html, opts.extraSectionClass);
}

/** @returns {string} */
export function commenterFollowSectionEmbeddedCss() {
  return COMMENTER_FOLLOW_SECTION_CSS;
}

/**
 * @param {string} html
 * @param {string | undefined} extraSectionClass
 * @returns {string}
 */
function wrapCommenterFollowSectionForEmbed(html, extraSectionClass) {
  if (!html || !extraSectionClass) return html;
  return html.replace(
    'class="mkt-section',
    `class="${escapeAttr(extraSectionClass)} mkt-section`
  );
}
