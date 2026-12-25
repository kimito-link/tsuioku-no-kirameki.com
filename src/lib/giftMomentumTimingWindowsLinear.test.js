import { describe, it, expect } from 'vitest';
import { analyzeGiftMomentum, buildTimingWindows } from './giftMomentumAnalytics.js';
import { isForeignFunctionWord } from './foreignFunctionWords.js';

/**
 * 分析レポートの「ギフトの山」(buildTimingWindows)が、ギフトの5分の区切りごとに全コメントを見直さないことの試験(2026-12-25)。
 *
 * ■ 何が遅かったか
 *   ギフトのある5分の区切りごとに、全コメントを1件ずつ見て前後3分の件数と言葉を数えていた(区切りの数 × コメントの数)。
 *   言葉の切り出し(roughTokens)も、区切りの範囲が重なるたびに同じコメントを切り直していた。
 *   15万行・ギフトが配信じゅうにある記録(区切り約100個)で、分析レポートを作る中のこの章だけで約1.6秒(node の手元の計測)。
 *
 * ■ ここで確かめること
 *   1. 直す前の数え方(この試験の中の写し)と、出す山・件数・言葉・並びが同じ(本物の形の15万行・並びの崩れた記録・時刻の無い行も)。
 *   2. コメントの時刻を読む回数がコメントの数の2倍まで・本文を読む回数がコメントの数まで(時間ではなく仕事の量)。
 */

const THREE_MIN_MS = 3 * 60 * 1000;
const FIVE_MIN_MS = 5 * 60 * 1000;

/** 決まった乱数(毎回同じ記録を作る)。 */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const WORDS = ['草', '8888', 'こんばんは', 'かわいい', 'すごい', 'わこつ', 'それな', 'ｗｗｗ', 'おつ', '初見です', 'がんばれ', '神回',
  'かわいい(*´ω｀*)', 'www草', '最高すぎる！！', 'これは強い', '歌うまい🎉', 'え、まじで？', 'hahaha nice', 'お疲れさまでした', 'ナイス〜(^^)', 'https://example.invalid/x 見て'];

/**
 * 本物の形の記録: 何千人・ニコ生と他サービス・番号の無い行・時刻の無い行・文字の時刻・同じ時刻の行。
 * @param {number} n
 * @param {number} seed
 */
function makeComments(n, seed) {
  const r = rng(seed);
  /** @type {Record<string, unknown>[]} */
  const rows = [];
  let t = 1_766_000_000_000;
  for (let i = 0; i < n; i += 1) {
    if (r() > 0.3) t += Math.floor(r() * 700);
    const p = Math.floor(Math.pow(r(), 2.2) * 3000);
    const roll = r();
    rows.push({
      liveId: 'lv350000001',
      text: roll < 0.002 ? '' : WORDS[Math.floor(r() * WORDS.length)] + (roll < 0.3 ? ` ${i % 97}` : ''),
      userId: p % 5 === 0 ? `a:${p.toString(36)}` : String(10_000_000 + p * 37),
      nickname: `ユーザー${p}`,
      capturedAt: roll > 0.998 ? 0 : roll > 0.996 ? String(t) : t
    });
  }
  return rows;
}

/**
 * 配信じゅうに散らばるギフト(ほとんどの5分の区切りに1件以上)。
 * @param {Record<string, unknown>[]} comments
 */
function makeTimingEvents(comments) {
  /** @type {{ key: string, label: string, at: number, point: number, itemName: string, source: 'exact'|'approx' }[]} */
  const events = [];
  comments.forEach((c, i) => {
    if (i % 97 !== 3 || typeof c.capturedAt !== 'number' || !c.capturedAt) return;
    events.push({ key: `uid:${c.userId}`, label: String(c.nickname), at: c.capturedAt, point: 100 * (1 + (i % 5)), itemName: `ギフト${i % 9}`, source: i % 7 ? 'exact' : 'approx' });
  });
  return events.sort((a, b) => a.at - b.at);
}

// ---- 直す前の数え方(比べるための写し) ----
/** @param {unknown} v */
const clean = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
/** @param {unknown} v */
const positiveTimestamp = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
/** @param {string} text */
function roughTokensOld(text) {
  const normalized = clean(text)
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[!?！？。、,．「」『』（）()[\]{}<>【】]/g, ' ');
  if (!normalized) return [];
  const stop = new Set(['です', 'ます', 'する', 'いる', 'ある', 'これ', 'それ', '今日']);
  return normalized
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2 && w.length <= 24 && !stop.has(w) && !isForeignFunctionWord(w))
    .slice(0, 40);
}
/** @param {number} minute */
function formatMinuteLabelOld(minute) {
  if (!Number.isFinite(minute) || minute < 0) return '開始時刻不明';
  const h = Math.floor(minute / 60);
  const m = Math.floor(minute % 60);
  return h > 0 ? `開始から約${h}時間${m}分` : `開始から約${m}分`;
}
/** @param {number} before @param {number} after */
function classifyFlowOld(before, after) {
  if (before === 0 && after === 0) return '静かな時間のギフト';
  if (after >= before + 3 || after >= before * 1.4) return 'ギフト後に反応が伸びた';
  if (before >= after + 3 || before >= after * 1.4) return '盛り上がり直後にギフト';
  return '前後とも反応あり';
}
/** @param {any} opts */
function buildTimingWindowsOld(opts) {
  if (!opts.timingEvents.length || !opts.streamStart) return [];
  const groups = new Map();
  for (const ev of opts.timingEvents) {
    const key = Math.max(0, Math.floor((ev.at - opts.streamStart) / FIVE_MIN_MS));
    const list = groups.get(key) || [];
    list.push(ev);
    groups.set(key, list);
  }
  const windows = [];
  for (const events of groups.values()) {
    const sorted = events.slice().sort((/** @type {any} */ a, /** @type {any} */ b) => a.at - b.at);
    const firstAt = sorted[0].at;
    const lastAt = sorted[sorted.length - 1].at;
    let before = 0;
    let after = 0;
    /** @type {Map<string, number>} */
    const wordCounts = new Map();
    for (const c of opts.comments) {
      const at = positiveTimestamp(c?.capturedAt);
      if (!at) continue;
      if (at >= firstAt - THREE_MIN_MS && at < firstAt) before += 1;
      if (at > lastAt && at <= lastAt + THREE_MIN_MS) after += 1;
      if (at >= firstAt - THREE_MIN_MS && at <= lastAt + THREE_MIN_MS) {
        for (const w of roughTokensOld(String(c?.text || ''))) wordCounts.set(w, (wordCounts.get(w) || 0) + 1);
      }
    }
    const totalPoints = sorted.reduce((/** @type {number} */ sum, /** @type {any} */ ev) => sum + Math.max(0, Number(ev.point) || 0), 0);
    const minute = Math.max(0, Math.round((firstAt - opts.streamStart) / 60_000));
    const senders = new Set(sorted.map((/** @type {any} */ ev) => ev.key));
    const sampleEv = sorted.find((/** @type {any} */ ev) => ev.label || ev.itemName) || null;
    windows.push({
      label: formatMinuteLabelOld(minute),
      minute,
      giftCount: sorted.length,
      totalPoints: Math.round(totalPoints),
      senderCount: senders.size,
      beforeCommentCount: before,
      afterCommentCount: after,
      delta: after - before,
      flowLabel: classifyFlowOld(before, after),
      topWords: [...wordCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ja')).slice(0, 5).map(([w]) => w),
      sampleGiftLabel: sampleEv ? [sampleEv.label, sampleEv.itemName].filter(Boolean).join(' / ') : 'ギフト',
      sampleGiftSender: sampleEv ? String(sampleEv.label || '') : '',
      sampleGiftItem: sampleEv ? String(sampleEv.itemName || '') : '',
      source: sorted.some((/** @type {any} */ ev) => ev.source === 'exact') ? 'exact' : 'approx'
    });
  }
  return windows
    .sort((a, b) => b.totalPoints - a.totalPoints || b.giftCount - a.giftCount || a.minute - b.minute)
    .slice(0, opts.maxTimingWindows);
}

/**
 * 時刻と本文を読んだ回数を数える行に置き換える(中身は同じ)。
 * @param {Record<string, unknown>[]} rows
 */
function countingRows(rows) {
  const reads = { at: 0, text: 0 };
  const out = rows.map((row) => {
    const o = { ...row };
    delete o.capturedAt;
    delete o.text;
    Object.defineProperty(o, 'capturedAt', { enumerable: true, get() { reads.at += 1; return row.capturedAt; } });
    Object.defineProperty(o, 'text', { enumerable: true, get() { reads.text += 1; return row.text; } });
    return o;
  });
  return { rows: out, reads };
}

describe('buildTimingWindows: ギフトの区切りごとに全コメントを見直さない', () => {
  const comments = makeComments(150_000, 11);
  const timingEvents = makeTimingEvents(comments);
  const streamStart = /** @type {number} */ (timingEvents[0].at) - 60_000;

  it('15万行・区切り100個超: 直す前の数え方と同じ山・件数・言葉・並び(区切りを全部出して比べる)', () => {
    const groups = new Set(timingEvents.map((e) => Math.floor((e.at - streamStart) / FIVE_MIN_MS)));
    expect(groups.size).toBeGreaterThan(100);
    const opts = { comments, timingEvents, streamStart, maxTimingWindows: 1_000 };
    const got = buildTimingWindows(/** @type {any} */ (opts));
    expect(got.length).toBe(groups.size);
    expect(got.some((w) => w.beforeCommentCount > 0 && w.afterCommentCount > 0 && w.topWords.length === 5)).toBe(true);
    expect(got).toEqual(buildTimingWindowsOld(opts));
  });

  it('並びの崩れた記録(時刻順でない・同じ時刻・時刻の無い行)でも直す前と同じ', () => {
    const r = rng(5);
    const shuffled = comments.slice(0, 30_000);
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = Math.floor(r() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const events = makeTimingEvents(comments.slice(0, 30_000));
    const opts = { comments: shuffled, timingEvents: events, streamStart: events[0].at, maxTimingWindows: 12 };
    expect(buildTimingWindows(/** @type {any} */ (opts))).toEqual(buildTimingWindowsOld(opts));
  });

  it('analyzeGiftMomentum 1回で、時刻を読むのはコメントの数の2倍まで・本文を読むのはコメントの数まで', () => {
    const { rows, reads } = countingRows(comments);
    const giftEvents = timingEvents.map((e) => ({ userId: e.key.slice(4), nickname: e.label, itemName: e.itemName, point: e.point, capturedAt: e.at }));
    const res = analyzeGiftMomentum({ comments: /** @type {any} */ (rows), giftEvents: /** @type {any} */ (giftEvents) }, { maxTimingWindows: 6 });
    expect(res.timingWindows.length).toBe(6);
    // 直す前は 区切りの数(100超) × 15万回 読んでいた
    expect(reads.at).toBeLessThanOrEqual(comments.length * 2);
    expect(reads.text).toBeLessThanOrEqual(comments.length);
  });
});
