/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】全サービスの投稿・動画・配信のキャプション／概要から、
 *   「PR表記の候補」「本文の言語」「ハッシュタグ」「メンション」「投稿日」「再投稿数」をローカルの規則だけで取り出すこと。
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.* / 外部 AI
 * 【書けるstorageキー】なし
 * 【正本宣言】キャプション・概要の PR 表記候補・言語・ハッシュタグ・メンション抽出の共通部品はこのファイル。
 */

import { videoMetricCount, videoPublishedText } from './videoWatch/videoFacts.js';

const MAX_TAGS = 100;

/** PR・広告・提供・タイアップ表記とみなすハッシュタグ(小文字正規化後・完全一致) */
const PR_HASHTAGS = new Set([
  'pr', 'ad', 'ads', 'sponsored', 'sponsor', 'promotion', 'promo', 'gifted', 'collab', 'paidpartnership',
  'タイアップ', '提供', '広告', '案件', 'プロモーション', '協賛', '招待', 'モニター', 'ステマ規制',
]);

/** PR・タイアップ表記の定型フレーズ(問い合わせ案内「PRのご相談はDMへ」などは含めない) */
const PR_PHRASE_PATTERNS = Object.freeze([
  { label: '【PR】', re: /[【[(（]\s*pr\s*[】\])）]/i },
  { label: '【提供】', re: /[【[(（]\s*提供\s*[】\])）]/ },
  { label: '【広告】', re: /[【[(（]\s*広告\s*[】\])）]/ },
  { label: '【タイアップ】', re: /[【[(（]\s*タイアップ\s*[】\])）]/ },
  { label: '【案件】', re: /[【[(（]\s*案件\s*[】\])）]/ },
  { label: 'タイアップ投稿', re: /タイアップ(?:投稿|企画|動画)/ },
  { label: 'プロモーションを含みます', re: /プロモーションを含みます/ },
  { label: '提供表記', re: /(?:^|[\s\n])提供\s*[:：]/ },
  { label: 'Paid partnership', re: /\bpaid\s+partnership\b/i },
  { label: 'Sponsored by', re: /\bsponsored\s+by\b/i },
  { label: 'Gifted by', re: /\bgifted\s+by\b/i },
  { label: 'In collaboration with', re: /\bin\s+collaboration\s+with\b/i },
]);

/**
 * キャプションからハッシュタグと @メンションを取り出す(メールアドレスはメンションにしない)。
 * @param {unknown} rawText
 * @returns {{ hashtags: string[], mentions: string[] }}
 */
export function extractHashtagsAndMentions(rawText) {
  const text = String(rawText || '').normalize('NFKC');
  if (!text.trim()) return { hashtags: [], mentions: [] };

  /** @type {string[]} */
  const hashtags = [];
  const seenTag = new Set();
  const tagRe = /#([\p{L}\p{N}_ー]{1,60})/gu;
  for (const m of text.matchAll(tagRe)) {
    const raw = m[1];
    const key = raw.toLowerCase();
    if (!key || seenTag.has(key)) continue;
    seenTag.add(key);
    hashtags.push(`#${raw}`);
    if (hashtags.length >= MAX_TAGS) break;
  }

  /** @type {string[]} */
  const mentions = [];
  const seenMention = new Set();
  const mentionRe = /(?:^|[\s(（「『【、。,!?;:])@([A-Za-z0-9._]{1,60})/g;
  for (const m of text.matchAll(mentionRe)) {
    const raw = m[1].replace(/\.+$/, '');
    const key = raw.toLowerCase();
    if (!key || seenMention.has(key)) continue;
    seenMention.add(key);
    mentions.push(`@${raw}`);
    if (mentions.length >= MAX_TAGS) break;
  }

  return { hashtags, mentions };
}

/**
 * PR・広告・提供・タイアップ表記の候補をローカルの規則で見つける。
 * @param {unknown} rawText
 * @returns {{ hasCandidate: boolean, matches: string[] }}
 */
export function detectPrDisclosures(rawText) {
  const text = String(rawText || '').normalize('NFKC');
  if (!text.trim()) return { hasCandidate: false, matches: [] };

  /** @type {string[]} */
  const matches = [];
  const seen = new Set();
  /** @param {string} label */
  const add = (label) => {
    const key = label.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    matches.push(label);
  };

  const { hashtags } = extractHashtagsAndMentions(text);
  for (const tag of hashtags) {
    const bare = tag.slice(1).toLowerCase();
    if (PR_HASHTAGS.has(bare)) add(tag);
  }
  for (const p of PR_PHRASE_PATTERNS) {
    if (p.re.test(text)) add(p.label);
  }

  return { hasCandidate: matches.length > 0, matches };
}

/** @param {string} s */
function scoreLanguages(s) {
  const kana = (s.match(/[\u3040-\u309F\u30A0-\u30FF]/g) || []).length;
  const hangul = (s.match(/[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/g) || []).length;
  const cjk = (s.match(/[\u4E00-\u9FFF]/g) || []).length;
  const enWords = (s.match(/[A-Za-z]{2,}/g) || []).length;

  const jaScore = kana > 0 ? kana + cjk : 0;
  const koScore = hangul;
  const zhScore = kana === 0 && cjk >= 2 ? cjk : 0;
  const enScore = enWords * 2;

  /** @type {Array<{ code: string, label: string, score: number }>} */
  const list = [];
  if (jaScore > 0) list.push({ code: 'ja', label: '日本語', score: jaScore });
  if (enScore > 0) list.push({ code: 'en', label: '英語', score: enScore });
  if (koScore > 0) list.push({ code: 'ko', label: '韓国語', score: koScore });
  if (zhScore > 0) list.push({ code: 'zh', label: '中国語', score: zhScore });
  list.sort((a, b) => b.score - a.score);
  return list;
}

/**
 * 本文の言語(英語・日本語・韓国語・中国語)を文字種でローカル判定する。
 * @param {unknown} rawText
 */
export function detectCaptionLanguages(rawText) {
  const text = String(rawText || '').normalize('NFKC');
  const prose = text
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/(?:^|[\s(（「『【])@[A-Za-z0-9._]{1,60}/g, ' ')
    .replace(/#[\p{L}\p{N}_ー]+/gu, ' ')
    .trim();
  let scored = scoreLanguages(prose);
  if (!scored.length) {
    const fallback = text.replace(/https?:\/\/\S+/gi, ' ').replace(/@[A-Za-z0-9._]{1,60}/g, ' ');
    scored = scoreLanguages(fallback);
  }
  if (!scored.length) {
    const unknown = { code: 'unknown', label: '確認できず' };
    return { primary: unknown, languages: [], summaryText: '確認できず' };
  }
  const total = scored.reduce((acc, x) => acc + x.score, 0);
  const languages = scored
    .filter((x, idx) => idx === 0 || (total > 0 && x.score / total >= 0.15) || x.score >= 6)
    .map(({ code, label }) => ({ code, label }));
  return {
    primary: languages[0],
    languages,
    summaryText: languages.map((l) => l.label).join('・'),
  };
}

/**
 * キャプション・概要・投稿日・再投稿数をまとめて分析する。
 * @param {{
 *   description?: unknown,
 *   title?: unknown,
 *   publishedText?: unknown,
 *   publishDate?: unknown,
 *   reposts?: unknown,
 * }} input
 */
export function analyzeCaptionSignals(input) {
  const src = input && typeof input === 'object' ? input : {};
  const desc = String(src.description || '').trim();
  const title = String(src.title || '').trim();
  const text = desc && title && !desc.includes(title) ? `${title}\n${desc}` : (desc || title);
  const hasText = text.length > 0;
  const { hashtags, mentions } = extractHashtagsAndMentions(text);
  const pr = detectPrDisclosures(text);
  const language = detectCaptionLanguages(text);
  const rawPub = String(src.publishedText || '').trim();
  const publishedText = rawPub || videoPublishedText(src.publishDate);
  const reposts = videoMetricCount(src.reposts);
  return {
    hasText,
    language,
    pr,
    hashtags,
    mentions,
    publishedText,
    reposts,
  };
}
