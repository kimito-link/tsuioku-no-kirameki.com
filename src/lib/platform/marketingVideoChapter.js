/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】マーケHTML(マーケ分析レポート)に足す「動画・録画ページの章」(公式の数字・気持ちの分布・代表のコメント)
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.* / 新しい Observer / タイマー / 外部 AI
 * 【書けるstorageキー】なし
 * 【正本宣言】動画・録画のマーケHTML で「そのサービスの公式の数字を全部並べる」「気持ち8種類の分布を出す」はこのファイル。
 *   項目の正本は VIDEO_OFFICIAL_CONCEPTS(videoOfficialMetrics.js)、気持ちの辞書は commentEmotionHeatmap.js(新しい辞書を作らない)。
 *
 * v0.1.2287(動画・録画ページで取れたコメント・気持ち・公式の数字を、マーケHTML にも抜けなく出す):
 *   ・ライブ(contentKind が動画・録画でない)では必ず '' を返す(ライブのマーケHTML を1バイトも変えない)。
 *   ・読めていない項目は消さずに「未取得」(取り込み計器と同じ言い方)。0件と未取得を混ぜない。
 *   ・このサービスに無い項目(missingConcept)は表に出さない。
 */

import { ownerRepliesText } from './postOwnerReplies.js';
import { escapeHtml } from '../htmlEscape.js';
import { instagrammerProfileHtml, instagrammerUnifiedMetrics } from '../instagrammerProfile.js';
import { instagrammerCompareHtml } from '../instagrammerCompare.js';
import { safeSlice } from '../htmlText.js';
import {
  OFFICIAL_METRIC_EXTRA_KEYS,
  OFFICIAL_METRIC_KEYS,
  likesLabelFor,
  OFFICIAL_METRIC_LABELS,
  OFFICIAL_METRIC_UNITS,
  VIDEO_OFFICIAL_CONCEPTS,
  VIDEO_OFFICIAL_EXTRA_CONCEPTS,
  officialMetricsFromFacts,
} from '../videoWatch/videoOfficialMetrics.js';
import { videoMetricCount } from '../videoWatch/videoFacts.js';
import { VIDEO_ROWS_CAP } from '../videoWatch/videoCommentRows.js';
import {
  EMOTION_KINDS,
  classifyCommentEmotion,
  emotionMetaOf,
  emotionColorOf,
  summarizeVenueMood,
} from '../commentEmotionHeatmap.js';
import { describeCaptureDrop } from '../pageCaptureGauge.js';
import { resolveOperatorContentKind } from '../marketingOperatorReport.js';
import { videoPageWordFor } from './marketingPlatformPlan.js';
import { FOLLOWER_NOUN, roundedPeopleText } from './followerCountSample.js';
import { analyzeCaptionSignals } from '../captionMarketingSignals.js';
import { tallyCommentIntents } from '../commentIntentTally.js';

/** 章の id(目次と同じ)。 */
export const VIDEO_CHAPTER_ID = 'mkt-video-page';
/** 動画のカードに残る本文の上限(videoCommentRows.js の正本)。注記にだけ使う。 */
export const VIDEO_ROWS_STORED_MAX = VIDEO_ROWS_CAP;
/** 気持ちごとの代表のコメントは1件ずつ。長い本文は切る。 */
const SAMPLE_TEXT_MAX = 120;

/**
 * 動画・録画のページか(resolveOperatorContentKind の決まり: video と live_replay は動画側)。
 *   印が無い・ライブなら false(推測で動画にしない)。
 * @param {unknown} contentKind
 */
export function isVideoReportKind(contentKind) {
  const raw = String(contentKind || '').trim();
  if (!raw) return false;
  return resolveOperatorContentKind({ contentKind: raw }) === 'video';
}

/**
 * そのサービスの公式の数字を、VIDEO_OFFICIAL_CONCEPTS にある項目は全部、extras は読めたものだけ並べる。
 * @param {unknown} platformId
 * @param {any} facts  platformFacts か動画のカードの facts(どちらの名前でも読む)
 * @returns {Array<{ key: string, label: string, value: number | null, state: 'ok' | 'unread', text: string }>}
 */
export function videoOfficialMetricRows(platformId, facts) {
  const platform = String(platformId || '').trim();
  const concepts = VIDEO_OFFICIAL_CONCEPTS[platform] || null;
  const f = facts && typeof facts === 'object' ? facts : {};
  const official = officialMetricsFromFacts(
    {
      ...f,
      // 動画のカードの facts の名前(likes / hype / bookmarks / gifts / commentTotal)も読む
      likeCount: f.likeCount ?? f.likes,
      hypeCount: f.hypeCount ?? f.hype,
      bookmarkCount: f.bookmarkCount ?? f.bookmarks,
      giftCount: f.giftCount ?? f.gifts,
      adCount: f.adCount ?? f.ads,
      commentCount: f.commentCount ?? f.commentTotal,
    },
    { platform, contentKind: 'video' },
  );
  /** @type {Array<{ key: string, label: string, value: number | null, state: 'ok' | 'unread', text: string }>} */
  const rows = [];
  for (const key of OFFICIAL_METRIC_KEYS) {
    // サービスが分からないときは、読めた数だけ(無い項目を「未取得」と書かない)
    const m = /** @type {any} */ (official)[key];
    if (!m || m.state === 'missingConcept') continue;
    if (concepts ? concepts[key] !== true : m.state !== 'ok') continue;
    rows.push(metricRow(key, m.state === 'ok' ? m.value : null, platform));
  }
  const extras = official.extras && typeof official.extras === 'object' ? official.extras : {};
  const extraConcepts = VIDEO_OFFICIAL_EXTRA_CONCEPTS[platform] || null;
  for (const key of OFFICIAL_METRIC_EXTRA_KEYS) {
    if (key === 'followers' && videoMetricCount(extras.supporters ?? f.supporters) != null) continue;
    const n = videoMetricCount(/** @type {any} */ (extras)[key] ?? f[key]);
    // 項目のあるサービス(ツイキャスのアイテム・お茶爆)は、読めなくても「未取得」で出す。ほかは読めたときだけ
    if (n == null && !(extraConcepts && extraConcepts[key] === true)) continue;
    const row = metricRow(key, n, platform);
    const roundedText = key === 'supporters' || key === 'followers' ? roundedPeopleText(f.broadcasterCount, n) : '';
    rows.push(roundedText ? { ...row, text: roundedText } : row);
  }
  return rows;
}

/**
 * @param {string} key
 * @param {number | null} value
 * @param {string} [platform]
 * @returns {{ key: string, label: string, value: number | null, state: 'ok' | 'unread', text: string }}
 */
function metricRow(key, value, platform = '') {
  let label = String(/** @type {any} */ (OFFICIAL_METRIC_LABELS)[key] || key);
  if (key === 'likes') label = likesLabelFor(platform);
  if (key === 'followers') label = /** @type {Record<string, string>} */ (FOLLOWER_NOUN)[platform] || label;
  if (value == null) {
    // 取り込み計器(pageCaptureGauge.js)と同じ言い方(ページの数も取れた数も無い=「未取得」)
    return { key, label, value: null, state: /** @type {const} */ ('unread'), text: describeCaptureDrop(label, null, 0, null).drop };
  }
  const unit = String(/** @type {any} */ (OFFICIAL_METRIC_UNITS)[key] || '');
  return { key, label, value, state: /** @type {const} */ ('ok'), text: `${value.toLocaleString('ja-JP')}${unit ? ` ${unit}` : ''}` };
}

/** @param {any} row @returns {string} */
function commentText(row) {
  if (!row || typeof row !== 'object') return '';
  return String(row.text ?? row.body ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * コメントの本文を、既存の辞書(classifyCommentEmotion / summarizeVenueMood)で8種類に数える。
 *   本文の無い行は数えない。合計は「本文のあるコメント」の件数と同じ。
 * @param {readonly any[]} comments
 */
export function videoEmotionDistribution(comments) {
  const list = Array.isArray(comments) ? comments : [];
  /** @type {Array<{ kind: string, score: number, text: string }>} */
  const items = [];
  for (const row of list) {
    const text = commentText(row);
    if (!text) continue;
    const e = classifyCommentEmotion(text);
    items.push({ kind: e.kind, score: e.score, text });
  }
  const mood = summarizeVenueMood(items);
  /** @type {Record<string, string>} */
  const sample = {};
  // 新しいものから見て、気持ちごとに最初の1件(コメントは古い順に並んでいる前提・逆から見る)
  for (let i = items.length - 1; i >= 0; i -= 1) {
    const it = items[i];
    if (!sample[it.kind]) sample[it.kind] = it.text;
  }
  const kinds = EMOTION_KINDS.map((kind) => {
    const count = /** @type {any} */ (mood.counts)[kind] || 0;
    return {
      kind,
      label: emotionMetaOf(kind).label,
      count,
      ratio: mood.total > 0 ? count / mood.total : 0,
      sample: sample[kind] || '',
    };
  });
  return { total: mood.total, summaryLabel: mood.summaryLabel, kinds };
}

/** @param {number} ratio */
function percentText(ratio) {
  return `${Math.round(ratio * 1000) / 10}%`;
}

/** @param {string} text */
function clip(text) {
  return text.length > SAMPLE_TEXT_MAX ? `${safeSlice(text, SAMPLE_TEXT_MAX)}…` : text;
}

/**
 * 章の目次の名前(動画・録画でなければ '')。
 * @param {{ platformId?: unknown, contentKind?: unknown }} input
 */
export function videoChapterTocLabel(input) {
  if (!isVideoReportKind(input?.contentKind)) return '';
  return `この${videoPageWordFor(String(input?.platformId || ''))}の公式の数字と気持ち`;
}

/**
 * 公式の数の行と、同じ数にそろえたインスタグラマーのプロフィール(Instagram 以外は null)。
 * @param {string} platform
 * @param {{ facts?: any, instagrammer?: any }} src
 */
function unifiedMetrics(platform, src) {
  const rows = videoOfficialMetricRows(platform, src.facts);
  if (platform !== 'instagram' || !src.instagrammer) return { rows, profile: null };
  return instagrammerUnifiedMetrics(src.instagrammer, rows, src.facts, (key, value) => metricRow(key, value, platform));
}

/**
 * インスタグラマーのプロフィールと比較表の HTML。Instagram 以外は両方 ''。
 * @param {{ platformId?: unknown, facts?: any, instagrammer?: any, instagrammerMask?: boolean, instagrammerCompare?: any }} src
 * @returns {{ profileHtml: string, compareHtml: string }}
 */
export function instagrammerPartsHtml(src) {
  const platform = String(src.platformId || '').trim();
  if (platform !== 'instagram') return { profileHtml: '', compareHtml: '' };
  const maskShare = src.instagrammerMask === true;
  return {
    profileHtml: instagrammerProfileHtml(unifiedMetrics(platform, src).profile, { maskShare }),
    compareHtml: src.instagrammerCompare && typeof src.instagrammerCompare === 'object'
      ? instagrammerCompareHtml(src.instagrammerCompare, { maskShare })
      : ''
  };
}

/**
 * 動画・録画ページの章の HTML。ライブなら必ず ''。
 * @param {{
 *   platformId?: unknown,
 *   contentKind?: unknown,
 *   facts?: any,
 *   comments?: readonly any[],
 *   title?: unknown,
 *   head?: any,
 *   related?: readonly any[] | null,
 *   instagrammer?: any,
 *   instagrammerMask?: boolean,
 *   instagrammerCompare?: any[] | import('../instagrammerCompare.js').InstagrammerCompareData,
 *   ownerReplies?: { read: number, byOwner: number | null },
 *   topicsShownAbove?: boolean,
 *   instagrammerShownAbove?: boolean,
 * }} input
 * @returns {string}
 */
export function sectionVideoPageChapterHtml(input) {
  const src = input && typeof input === 'object' ? input : {};
  if (!isVideoReportKind(src.contentKind)) return '';
  const platform = String(src.platformId || '').trim();
  const word = videoPageWordFor(platform);
  const { rows, profile: instagrammer } = unifiedMetrics(platform, src);
  const instagrammerMask = platform === 'instagram' && src.instagrammerMask === true;
  const dist = videoEmotionDistribution(src.comments || []);

  const metricsHtml = rows.length
    ? `<div class="mkt-table-scroll"><table class="mkt-rank"><thead><tr><th>項目</th><th>ページの公式の数</th></tr></thead><tbody>${rows
      .map((r) => `<tr><th>${escapeHtml(r.label)}</th><td>${escapeHtml(r.text)}</td></tr>`)
      .join('')}</tbody></table></div>`
    : '<p class="mkt-note">ページの公式の数は、まだ読めていません。</p>';
  // お茶爆はアイテムの内訳(tcItemTally.js の決まり)。両方あるときだけ一言添える
  const teaNote = rows.some((r) => r.key === 'teaBombs') && rows.some((r) => r.key === 'items')
    ? '<p class="mkt-note">お茶爆はアイテムの一部です（アイテムの件数に含まれています）。</p>'
    : '';

  const emotionHtml = dist.total > 0
    ? `<p class="mkt-note">本文のあるコメント ${dist.total.toLocaleString('ja-JP')} 件を、決まった言葉と絵文字だけで8種類に分けました（${escapeHtml(dist.summaryLabel)}）。</p>
<div class="mkt-table-scroll"><table class="mkt-rank"><thead><tr><th>気持ち</th><th>件数</th><th>割合</th></tr></thead><tbody>${dist.kinds
      .map((k) => {
        const { color, light } = emotionColorOf(k.kind);
        const ink = light ? '#0f172a' : '#fff';
        return `<tr><th><span style="display:inline-block;min-width:1.4em;padding:0 .3em;border-radius:.4em;text-align:center;background:${color};color:${ink}">${escapeHtml(emotionMetaOf(k.kind).icon)}</span> ${escapeHtml(k.label)}</th><td>${k.count.toLocaleString('ja-JP')} 件</td><td>${escapeHtml(percentText(k.ratio))}</td></tr>`;
      })
      .join('')}</tbody></table></div>`
    : '<p class="mkt-note">本文のあるコメントが、まだ記録にありません。</p>';

  const samples = dist.kinds.filter((k) => k.sample);
  const samplesHtml = samples.length
    ? `<h3>気持ちごとの代表のコメント（新しいものから1件ずつ）</h3>
<ul class="mkt-list">${samples.map((k) => `<li><strong>${escapeHtml(k.label)}</strong>：${escapeHtml(clip(k.sample))}</li>`).join('')}</ul>`
    : '';

  // v0.1.2309: 動画の頭(題・チャンネル・登録者数・概要)と関連動画。横の欄と同じ中身(動画のカード)。無ければ出さない
  const head = src.head && typeof src.head === 'object' ? src.head : null;
  const safeYt = (/** @type {unknown} */ u) => (/^https:\/\/www\.youtube\.com\//.test(String(u || '')) ? String(u) : '');
  const headRows = [];
  if (String(src.title || '').trim()) headRows.push(['題', escapeHtml(String(src.title).trim())]);
  if (head?.channelName) {
    const url = safeYt(head.channelUrl);
    const creatorNoun = platform === 'instagram' ? 'インスタグラマー' : 'チャンネル';
    headRows.push([creatorNoun, instagrammer && instagrammerMask ? '共有用に伏せています' : url ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(head.channelName)}</a>` : escapeHtml(head.channelName)]);
  }
  const captionSignals = analyzeCaptionSignals({
    description: head?.description || '',
    title: src.title || '',
    publishedText: src.facts?.publishedText || '',
    publishDate: src.facts?.publishDate || '',
    reposts: src.facts?.reposts,
  });
  if (captionSignals.publishedText) {
    headRows.push(['投稿日', escapeHtml(captionSignals.publishedText)]);
  }
  // 呼び方は同じ章の「ページの公式の数」と同じ正本(FOLLOWER_NOUN)。YouTube は今までどおり「登録者」。
  if (head?.subscribersText && !instagrammer) {
    const followerNoun = platform === 'youtube' || !platform ? '登録者' : (/** @type {Record<string, string>} */ (FOLLOWER_NOUN)[platform] || '登録者');
    headRows.push([followerNoun, escapeHtml(head.subscribersText)]);
  }
  const headHtml = headRows.length || head?.description
    ? `<h3>${escapeHtml(`${word}の情報`)}</h3>` +
      (headRows.length ? `<div class="mkt-table-scroll"><table class="mkt-rank"><tbody>${headRows.map(([k, v]) => `<tr><th>${escapeHtml(k)}</th><td>${v}</td></tr>`).join('')}</tbody></table></div>` : '') +
      (head?.description ? `<details><summary>概要</summary><p class="mkt-note" style="white-space:pre-wrap">${escapeHtml(String(head.description))}</p></details>` : '')
    : '';
  const related = Array.isArray(src.related) ? src.related.filter((r) => r && typeof r === 'object' && safeYt(r.url) && String(r.title || '').trim()) : [];
  const relatedHtml = related.length
    ? `<h3>関連動画（ページの右に出ていた ${related.length} 本）</h3>
<div class="mkt-table-scroll"><table class="mkt-rank"><thead><tr><th>題</th><th>チャンネル</th><th>再生数</th><th>投稿</th></tr></thead><tbody>${related
      .map((r) => `<tr><td><a href="${escapeHtml(safeYt(r.url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(String(r.title))}</a>${r.isLive ? '（ライブ中）' : ''}</td><td>${escapeHtml(String(r.channel || ''))}</td><td>${escapeHtml(String(r.viewsText || ''))}</td><td>${escapeHtml(String(r.whenText || ''))}</td></tr>`)
      .join('')}</tbody></table></div>`
    : '';

  const signalRows = [];
  if (captionSignals.hasText) {
    signalRows.push([
      'PR表記の候補',
      captionSignals.pr.hasCandidate ? `候補あり（${captionSignals.pr.matches.join('、')}）` : '見当たらず',
    ]);
    signalRows.push(['本文の言語', captionSignals.language.summaryText]);
    const tagPreview = captionSignals.hashtags.slice(0, 8).join(' ') + (captionSignals.hashtags.length > 8 ? ' …' : '');
    signalRows.push([
      'ハッシュタグ',
      captionSignals.hashtags.length ? `${captionSignals.hashtags.length.toLocaleString('ja-JP')} 件（${tagPreview}）` : '0 件',
    ]);
    const mentionPreview = captionSignals.mentions.slice(0, 8).join(' ') + (captionSignals.mentions.length > 8 ? ' …' : '');
    signalRows.push([
      'メンション',
      captionSignals.mentions.length ? `${captionSignals.mentions.length.toLocaleString('ja-JP')} 件（${mentionPreview}）` : '0 件',
    ]);
  }
  const signalsHtml = signalRows.length
    ? `<h3>キャプション・概要の分析（PR表記・言語・ハッシュタグ）</h3>
<p class="mkt-note">ページの本文からローカルの規則だけで取り出しました。</p>
<div class="mkt-table-scroll"><table class="mkt-rank"><thead><tr><th>項目</th><th>結果</th></tr></thead><tbody>${signalRows.map(([k, v]) => `<tr><th>${escapeHtml(k)}</th><td>${escapeHtml(v)}</td></tr>`).join('')}</tbody></table></div>`
    : '';
  const intent = tallyCommentIntents(src.comments || [], {
    caption: head?.description || '',
    officialComments: rows.find((r) => r.key === 'comments' && r.state === 'ok')?.value ?? src.facts?.commentCount ?? src.facts?.commentTotal,
  });
  const intentRows = [];
  for (const k of intent.keywordTallies) {
    const onlyNote = k.onlyKeywordPeople !== k.people ? `（うち語のみ ${k.onlyKeywordPeople.toLocaleString('ja-JP')} 人）` : '';
    intentRows.push([
      `指定語「${k.label}」`,
      `${k.count.toLocaleString('ja-JP')} 件・重複なし ${k.people.toLocaleString('ja-JP')} 人${onlyNote}`,
    ]);
  }
  intentRows.push([
    '場所を聞いた人',
    `${intent.locationAsk.people.toLocaleString('ja-JP')} 人（${intent.locationAsk.count.toLocaleString('ja-JP')} 件）`,
  ]);
  const countCell = intent.officialComments != null
    ? `読めた ${intent.readComments.toLocaleString('ja-JP')} 件 ／ 公式 ${intent.officialComments.toLocaleString('ja-JP')} 件${intent.coverageRatio != null ? `（${percentText(intent.coverageRatio)}）` : ''}`
    : `読めた ${intent.readComments.toLocaleString('ja-JP')} 件（公式件数は確認できず）`;
  intentRows.push(['コメント件数（読めた数／公式）', countCell]);
  if (src.ownerReplies) intentRows.push(['本人が返信した数', ownerRepliesText(src.ownerReplies)]);
  // 上の章が話題を人数つきで出しているとき、数え方の違う人数をもう1つ並べない
  if (intent.topics.length && !src.topicsShownAbove) {
    intentRows.push([
      'よく出た話題',
      intent.topics.map((t) => `${t.word}（${t.people.toLocaleString('ja-JP')}人）`).join('・'),
    ]);
  }
  const intentNote = intent.keywordSource === 'caption'
    ? 'キャプションの呼びかけから指定語を自動で拾い、場所を聞いた人と分けて数えました。'
    : `本文から場所を聞いた人${src.topicsShownAbove ? '' : 'と話題'}を、ローカルの規則だけで数えました（指定語の呼びかけはキャプションに見当たらず）。`;
  const locSamplesHtml = intent.locationAsk.samples.length
    ? `<ul class="mkt-list">${intent.locationAsk.samples.map((s) => `<li><strong>場所の質問例</strong>：${escapeHtml(s)}</li>`).join('')}</ul>`
    : '';
  const intentHtml = intent.readComments > 0 || intent.keywordTallies.length > 0
    ? `<h3>コメントの反応（指定語・場所の質問${src.topicsShownAbove ? '' : '・話題'}）</h3>
<p class="mkt-note">${escapeHtml(intentNote)}</p>
<div class="mkt-table-scroll"><table class="mkt-rank"><thead><tr><th>項目</th><th>結果</th></tr></thead><tbody>${intentRows.map(([k, v]) => `<tr><th>${escapeHtml(k)}</th><td>${escapeHtml(v)}</td></tr>`).join('')}</tbody></table></div>
${locSamplesHtml}`
    : '';

  const person = src.instagrammerShownAbove ? { profileHtml: '', compareHtml: '' } : instagrammerPartsHtml(src);
  const instagrammerSections = [person.profileHtml, person.compareHtml].filter(Boolean).map((html) => html + '\n').join('');
  return `<section class="mkt-section" id="${VIDEO_CHAPTER_ID}">
<h2>${escapeHtml(`この${word}の公式の数字と気持ち`)}</h2>
${instagrammerSections}<p class="mkt-note">${escapeHtml(`${word}のページに出ていた公式の数と、このPCの記録にあるコメントの本文だけです。読めていない項目は「未取得」と書いています。`)}</p>
${headHtml}
<h3>ページの公式の数</h3>
${metricsHtml}
${teaNote}${signalsHtml}
${intentHtml}
<h3>コメントの気持ちの分布</h3>
${emotionHtml}
${samplesHtml}
${relatedHtml}
<p class="mkt-note">${escapeHtml(`${word}のページから残るコメントの本文は、直近 ${VIDEO_ROWS_STORED_MAX} 件までです。`)}</p>
</section>`;
}
