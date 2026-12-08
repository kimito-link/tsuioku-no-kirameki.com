/**
 * 迷惑系が、色の正本と既存の除外に届いているかを測る。
 * 製品コードは変えない。本文は外部へ送らない。
 *
 *   node scripts/eval-comment-nuisance.mjs
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifyCommentEmotion, moodTemperatureLabel } from '../src/lib/commentEmotionHeatmap.js';
import { computeAtmosphereBalance } from '../src/lib/atmosphereBalance.js';
import { detectCommentKindnessNudge } from '../src/lib/commentKindnessNudge.js';
import { isBlockedTopicWord } from '../src/lib/commentTopics.js';
import { pickTickerHighlightEntry } from '../src/lib/pickTickerHighlight.js';
import { NUISANCE_ITEMS, NUISANCE_SEQUENCES } from '../eval/comment-emotion/nuisance.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const GRAY = '#a3acb8';
const NOW = 10_000_000;

function emotionOf(text) {
  const hit = classifyCommentEmotion(text);
  return {
    kind: hit.kind,
    color: hit.color,
    legacy: hit.legacySentiment,
    gray: hit.color === GRAY,
  };
}

function topicReason(text) {
  if (!isBlockedTopicWord(text)) return '';
  const f = String(text).normalize('NFKC').trim().toLowerCase();
  if (f.length < 2) return 'short';
  if (f.length > 12) return 'long';
  if (/^https?:/i.test(f) || /www\./i.test(f) || /\.(com|net|jp|tv|be)\b/i.test(f)) return 'url';
  return 'other';
}

function tickerOf(rows) {
  const list = rows.map((row, i) => ({
    at: NOW - 500,
    text: row.text,
    userId: row.userId,
    commentNo: String(i + 1),
    kind: 'comment',
  }));
  const picked = pickTickerHighlightEntry(list, NOW, {});
  return {
    why: picked.why,
    filteredTooShort: picked.stats.filteredTooShort,
    filteredDup: picked.stats.filteredDup,
    filteredSameUser: picked.stats.filteredSameUser,
    candidates: picked.stats.candidates,
  };
}

const items = NUISANCE_ITEMS.map((item) => {
  const emotion = emotionOf(item.text);
  const kindness = detectCommentKindnessNudge(item.text);
  const ticker = tickerOf([{ text: item.text, userId: 'u1' }]);
  return {
    id: item.id,
    bucket: item.bucket,
    emotionGold: item.emotion,
    nuisanceGold: item.nuisance,
    text: item.text,
    platform: item.platform,
    kind: emotion.kind,
    gray: emotion.gray,
    legacy: emotion.legacy,
    emotionMatches: (item.emotion === 'positive' && emotion.legacy === 'positive')
      || (item.emotion === 'negative' && emotion.legacy === 'negative')
      || (item.emotion === 'neutral' && emotion.legacy === 'neutral'),
    kindness: kindness ? kindness.id : '',
    topicReason: topicReason(item.text),
    tickerTooShort: ticker.filteredTooShort > 0,
    tickerWhy: ticker.why,
  };
});

const nuisance = items.filter((item) => item.nuisanceGold);
const traps = items.filter((item) => !item.nuisanceGold);
const grayRate = (list) => (list.length ? list.filter((item) => item.gray).length / list.length : 0);
const countBy = (list, key) => {
  const out = {};
  for (const item of list) out[item[key]] = (out[item[key]] || 0) + 1;
  return out;
};

const sequences = NUISANCE_SEQUENCES.map((seq) => {
  const bal = computeAtmosphereBalance(seq.rows.map((row) => ({ text: row.text, userId: row.userId, name: row.userId })));
  const side = bal.tempLabel === 'ネガティブ' || bal.tempLabel === 'ややネガティブ'
    ? 'neg'
    : bal.tempLabel === 'ポジティブ' || bal.tempLabel === 'ややポジティブ'
      ? 'pos'
      : 'mid';
  return {
    id: seq.id,
    emotionGold: seq.emotion,
    nuisanceGold: seq.nuisance,
    n: seq.rows.length,
    temp: bal.temp,
    tempLabel: bal.tempLabel,
    emotionSide: side,
    emotionMatches: side === seq.emotion,
    ticker: tickerOf(seq.rows),
    one: emotionOf(seq.rows[0].text),
  };
});

const summary = {
  items: items.length,
  nuisance: nuisance.length,
  traps: traps.length,
  byBucket: countBy(items, 'bucket'),
  nuisanceGrayRate: Math.round(grayRate(nuisance) * 1000) / 1000,
  nuisanceGrayByBucket: Object.fromEntries(['promo', 'spoiler', 'gibberish'].map((bucket) => {
    const list = nuisance.filter((item) => item.bucket === bucket);
    return [bucket, { n: list.length, gray: list.filter((item) => item.gray).length }];
  })),
  nuisanceEmotionMatch: nuisance.filter((item) => item.emotionMatches).length,
  trapEmotionMatch: traps.filter((item) => item.emotionMatches).length,
  nuisanceKindness: nuisance.filter((item) => item.kindness).length,
  nuisanceTopicReason: countBy(nuisance.filter((item) => item.topicReason), 'topicReason'),
  nuisanceTopicOther: nuisance.filter((item) => item.topicReason === 'other').map((item) => item.text),
  nuisanceHasUrl: nuisance.filter((item) => /https?:\/\/|\bexample\.com\b/i.test(item.text)).map((item) => item.text),
  nuisanceTickerTooShort: nuisance.filter((item) => item.tickerTooShort).length,
  trapKindness: traps.filter((item) => item.kindness).map((item) => item.text),
  trapTopicReason: traps.filter((item) => item.topicReason).map((item) => ({ text: item.text, topicReason: item.topicReason })),
  trapTickerTooShort: traps.filter((item) => item.tickerTooShort).map((item) => item.text),
  trapEmotionMiss: traps.filter((item) => !item.emotionMatches).map((item) => ({ text: item.text, kind: item.kind, legacy: item.legacy })),
  trapNotGray: traps.filter((item) => !item.gray).map((item) => ({ text: item.text, kind: item.kind })),
  nuisanceNotGray: nuisance.filter((item) => !item.gray).map((item) => ({ text: item.text, kind: item.kind, legacy: item.legacy })),
  sequences,
};

const outPath = join(root, 'eval/comment-emotion/nuisance-run.json');
writeFileSync(outPath, `${JSON.stringify(summary, null, 2)}\n`);
console.log(JSON.stringify({
  items: summary.items,
  nuisance: summary.nuisance,
  traps: summary.traps,
  nuisanceGrayRate: summary.nuisanceGrayRate,
  nuisanceGrayByBucket: summary.nuisanceGrayByBucket,
  nuisanceEmotionMatch: summary.nuisanceEmotionMatch,
  trapEmotionMatch: summary.trapEmotionMatch,
  nuisanceKindness: summary.nuisanceKindness,
  nuisanceTopicReason: summary.nuisanceTopicReason,
  nuisanceTopicOther: summary.nuisanceTopicOther,
  nuisanceHasUrl: summary.nuisanceHasUrl,
  nuisanceTickerTooShort: summary.nuisanceTickerTooShort,
  trapKindness: summary.trapKindness,
  trapTopicReason: summary.trapTopicReason,
  trapTickerTooShort: summary.trapTickerTooShort,
  nuisanceNotGray: summary.nuisanceNotGray,
  trapEmotionMiss: summary.trapEmotionMiss,
  sequences: summary.sequences.map((seq) => ({
    id: seq.id,
    tempLabel: seq.tempLabel,
    temp: seq.temp,
    emotionMatches: seq.emotionMatches,
    ticker: seq.ticker,
  })),
}, null, 2));
