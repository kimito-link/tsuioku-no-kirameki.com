/**
 * 読み込んだコメントから「いまの話題」2〜3語を拾う純関数。
 * 外の AI・新しい通信・新しいタイマーは使わない。このPCがすでに読んだ本文だけ。
 * 分かち書きは既存の tokenizeComment / tokenizeSimple / segmentJapaneseWords を再利用する。
 *
 * @module commentTopics
 */

import { ATMOSPHERE_LIVE_TEXT_CAP, normalizeAtmosphereComments } from './atmosphereBalance.js';
import { REACTION_TOKENS, STOPWORDS, tokenizeComment } from './broadcastNarrativeBuilder.js';
import { STOP_WORDS, tokenizeSimple } from './commenterCulturalAnalytics.js';
import { isHarshTopicToken, KEYWORD_BAR_KINDS, cueKindsInText } from './commentEmotionHeatmap.js';
import { segmentJapaneseWords } from './giftMomentAnalytics.js';

export const COMMENT_TOPICS_MAX_TEXTS = ATMOSPHERE_LIVE_TEXT_CAP;
export const COMMENT_TOPICS_MAX_KEYS = 400;
export const COMMENT_TOPICS_MAX_SHOW = 3;
export const COMMENT_TOPICS_MIN_SHOW = 2;
export const COMMENT_TOPICS_MIN_COMMENTS = 4;
export const COMMENT_TOPICS_MIN_PEOPLE = 2;
export const COMMENT_TOPICS_MAX_WORD_LEN = 12;

export const COMMENT_TOPICS_EMPTY_TITLE = 'まだ話題が見えません';
export const COMMENT_TOPICS_EMPTY_WHY = 'コメントが増えると、よく出る言葉がここに並びます。';

/** @type {Set<string>} */
const STOP = new Set([
  ...STOPWORDS,
  ...STOP_WORDS,
]);

/** @type {Set<string>} */
const REACTIONS = new Set(
  REACTION_TOKENS.map((t) => String(t).normalize('NFKC').toLowerCase()),
);

/** @param {unknown} v */
function str(v) {
  return v == null ? '' : String(v);
}

/** @param {string} w */
function fold(w) {
  return String(w || '').normalize('NFKC').trim().toLowerCase();
}

/** @param {string} w */
function isRepeatedChar(w) {
  return w.length >= 2 && /^(.)\1+$/u.test(w);
}

/** @param {string} w */
function isReactionOnly(w) {
  const f = fold(w);
  if (!f) return true;
  if (REACTIONS.has(f)) return true;
  if (/^[wｗ]{1,24}$/i.test(f)) return true;
  if (/^8{2,24}$/.test(f)) return true;
  if (/^(草|笑)+$/.test(f)) return true;
  return false;
}

/**
 * @param {string} w
 * @returns {boolean}
 */
export function isBlockedTopicWord(w) {
  const f = fold(w);
  if (!f) return true;
  if (f.length < 2 || f.length > COMMENT_TOPICS_MAX_WORD_LEN) return true;
  if (STOP.has(f) || STOP.has(w)) return true;
  if (/^https?:/i.test(f) || /www\./i.test(f)) return true;
  if (/^\d+$/.test(f)) return true;
  if (isRepeatedChar(f)) return true;
  if (isReactionOnly(f)) return true;
  if (isHarshTopicToken(f) || isHarshTopicToken(w)) return true;
  return false;
}

/**
 * @param {string} name
 * @returns {Set<string>}
 */
function nameExcludes(name) {
  /** @type {Set<string>} */
  const out = new Set();
  const raw = str(name).replace(/\s+/g, ' ').trim();
  if (!raw) return out;
  const parts = raw.split(/[\s/@＠]+/).filter(Boolean);
  parts.push(raw);
  for (const p of parts) {
    const f = fold(p.replace(/^[@＠]/, ''));
    if (f.length >= 2) out.add(f);
    const stripped = f.replace(/(さん|ちゃん|くん|様)$/u, '');
    if (stripped.length >= 2) out.add(stripped);
  }
  return out;
}

/**
 * @param {string} text
 * @returns {string[]}
 */
export function tokensForTopic(text) {
  const src = str(text).normalize('NFKC');
  if (!src.trim()) return [];
  /** @type {Set<string>} */
  const set = new Set();
  for (const t of tokenizeComment(src)) set.add(fold(t) || t);
  for (const t of tokenizeSimple(src)) set.add(fold(t) || t);
  try {
    for (const t of segmentJapaneseWords(src)) set.add(fold(t) || t);
  } catch {
    // Segmenter が無くても、上の2つで足りる
  }
  return [...set].filter(Boolean);
}

/**
 * @param {import('./atmosphereBalance.js').AtmosphereComment[]} comments
 * @param {number | null | undefined} playbackVposMs
 * @returns {import('./atmosphereBalance.js').AtmosphereComment[]}
 */
function applyPlaybackWindow(comments, playbackVposMs) {
  const vpos = typeof playbackVposMs === 'number' && Number.isFinite(playbackVposMs) && playbackVposMs >= 0
    ? playbackVposMs
    : null;
  if (vpos == null) return comments;
  const windowMs = 2 * 60 * 1000;
  const near = comments.filter((c) => (
    c.timeAxis === 'elapsed' && typeof c.atMs === 'number' && Number.isFinite(c.atMs)
      ? Math.abs(c.atMs - vpos) <= windowMs
      : false
  ));
  const withText = near.filter((c) => c.text);
  return withText.length >= COMMENT_TOPICS_MIN_COMMENTS ? near : comments;
}

/**
 * @typedef {{ word: string, comments: number, people: number, phrase: boolean }} CommentTopic
 * @typedef {{
 *   topics: CommentTopic[],
 *   status: 'ready' | 'few',
 *   emptyTitle: string,
 *   emptyWhy: string,
 *   honest: string,
 *   loaded: number,
 *   usedPlaybackWindow: boolean,
 *   sig: string
 * }} CommentTopicsResult
 */

/**
 * @param {unknown} source
 * @param {{
 *   maxTexts?: number,
 *   playbackVposMs?: number | null,
 *   officialTotal?: number | null,
 * }} [opts]
 * @returns {CommentTopicsResult}
 */
export function extractCommentTopics(source, opts = {}) {
  const maxTexts = Number.isFinite(Number(opts.maxTexts)) && Number(opts.maxTexts) > 0
    ? Math.floor(Number(opts.maxTexts))
    : COMMENT_TOPICS_MAX_TEXTS;

  /** @type {import("./atmosphereBalance.js").AtmosphereComment[]} */
  let rows = [];
  try {
    rows = normalizeAtmosphereComments(source);
  } catch {
    rows = [];
  }

  const beforeWindow = rows;
  rows = applyPlaybackWindow(rows, opts.playbackVposMs);
  const usedPlaybackWindow = rows !== beforeWindow;

  const withTextAll = rows.filter((c) => str(c.text).trim());
  const start = withTextAll.length > maxTexts ? withTextAll.length - maxTexts : 0;
  const used = withTextAll.slice(start);
  const loaded = used.length;

  /** @type {Set<string>} */
  const blockedNames = new Set();
  const handleRe = /[@＠]([A-Za-z0-9_]+|[ぁ-んァ-ヴー一-龥]{2,12})/gu;
  for (const c of used) {
    for (const n of nameExcludes(c.name)) blockedNames.add(n);
    const handle = str(c.userId).trim();
    if (handle.startsWith('@') || handle.startsWith('＠')) {
      const f = fold(handle.replace(/^[@＠]/, ''));
      if (f.length >= 2) blockedNames.add(f);
    }
    const body = str(c.text);
    handleRe.lastIndex = 0;
    let hm;
    while ((hm = handleRe.exec(body)) !== null) {
      const f = fold(hm[1]);
      if (f.length >= 2) blockedNames.add(f);
    }
  }

  const honest = usedPlaybackWindow
    ? `再生位置の近くのコメントから（このPCの中だけ）`
    : `読み込んだ ${loaded.toLocaleString('ja-JP')} 件から（このPCの中だけ。公式の全件ではありません）`;

  const few = (sigExtra = '') => /** @type {CommentTopicsResult} */ ({
    topics: [],
    status: 'few',
    emptyTitle: COMMENT_TOPICS_EMPTY_TITLE,
    emptyWhy: COMMENT_TOPICS_EMPTY_WHY,
    honest: loaded > 0 ? honest : '',
    loaded,
    usedPlaybackWindow,
    sig: `few|${loaded}|${sigExtra}`,
  });

  if (loaded < COMMENT_TOPICS_MIN_COMMENTS) return few('short');

  /**
   * @type {Map<string, { comments: number, people: Set<string>, phrase: boolean }>}
   */
  const map = new Map();
  /** @param {string} word @param {string} person @param {boolean} phrase */
  const add = (word, person, phrase) => {
    const key = fold(word);
    if (!key || isBlockedTopicWord(key) || blockedNames.has(key)) return;
    let cur = map.get(key);
    if (!cur) {
      if (map.size >= COMMENT_TOPICS_MAX_KEYS) return;
      cur = { comments: 0, people: new Set(), phrase: false };
      map.set(key, cur);
    }
    cur.comments += 1;
    cur.people.add(person);
    if (phrase) cur.phrase = true;
  };

  used.forEach((c, i) => {
    const person = str(c.userId).trim() || `name:${fold(c.name)}` || `i:${i}`;
    const text = str(c.text).replace(/\s+/g, ' ').trim();
    const phrase = fold(text);
    if (phrase.length >= 2 && phrase.length <= COMMENT_TOPICS_MAX_WORD_LEN) {
      add(phrase, person, true);
    }
    /** @type {Set<string>} */
    const seen = new Set();
    for (const tok of tokensForTopic(text)) {
      const f = fold(tok);
      if (!f || seen.has(f)) continue;
      seen.add(f);
      add(f, person, false);
    }
  });

  const rankedAll = [...map.entries()]
    .map(([word, v]) => ({
      word,
      comments: v.comments,
      people: v.people.size,
      phrase: v.phrase,
    }))
    .filter((t) => t.people >= COMMENT_TOPICS_MIN_PEOPLE)
    .sort((a, b) => (
      Number(b.phrase) - Number(a.phrase)
      || b.word.length - a.word.length
      || b.people - a.people
      || b.comments - a.comments
      || a.word.localeCompare(b.word, 'ja')
    ));
  /** @type {typeof rankedAll} */
  const ranked = [];
  for (const t of rankedAll) {
    if (ranked.some((k) => k.word.includes(t.word) || t.word.includes(k.word))) continue;
    ranked.push(t);
    if (ranked.length >= COMMENT_TOPICS_MAX_SHOW) break;
  }

  if (ranked.length < COMMENT_TOPICS_MIN_SHOW) return few('thin');

  const sig = `ready|${loaded}|${usedPlaybackWindow ? 1 : 0}|${ranked.map((t) => `${t.word}:${t.people}:${t.comments}`).join(',')}`;
  return {
    topics: ranked,
    status: 'ready',
    emptyTitle: COMMENT_TOPICS_EMPTY_TITLE,
    emptyWhy: COMMENT_TOPICS_EMPTY_WHY,
    honest,
    loaded,
    usedPlaybackWindow,
    sig,
  };
}

/**
 * @param {unknown} source
 * @param {{ maxTexts?: number }} [opts]
 * @returns {{ id: string, label: string, comments: number }[]}
 */
export function keywordCategoryCommentCounts(source, opts = {}) {
  const maxTexts = Number.isFinite(Number(opts.maxTexts)) && Number(opts.maxTexts) > 0
    ? Math.floor(Number(opts.maxTexts))
    : COMMENT_TOPICS_MAX_TEXTS;
  /** @type {import("./atmosphereBalance.js").AtmosphereComment[]} */
  let rows = [];
  try {
    rows = normalizeAtmosphereComments(source).filter((c) => str(c.text).trim());
  } catch {
    rows = [];
  }
  const start = rows.length > maxTexts ? rows.length - maxTexts : 0;
  const used = rows.slice(start);
  /** @type {Record<string, number>} */
  const counts = {};
  for (const k of KEYWORD_BAR_KINDS) counts[k.id] = 0;
  for (const c of used) {
    const kinds = cueKindsInText(c.text);
    /** @type {Set<string>} */
    const once = new Set(kinds);
    for (const id of once) {
      if (counts[id] != null) counts[id] += 1;
    }
  }
  return KEYWORD_BAR_KINDS.map((k) => ({ id: k.id, label: k.label, comments: counts[k.id] || 0 }));
}

/**
 * @param {CommentTopicsResult} result
 * @param {{ theme?: 'light' | 'dark' }} [opts]
 * @returns {string}
 */
export function commentTopicsInnerHtml(result, opts = {}) {
  const theme = opts.theme === 'dark' ? 'dark' : 'light';
  const wrap = `nlsb-topics nlsb-topics--${theme}`;
  const honest = result.honest
    ? `<p class="nlsb-topics__honest">${escapeHtml(result.honest)}</p>`
    : '';
  if (!result || result.status !== 'ready' || result.topics.length < COMMENT_TOPICS_MIN_SHOW) {
    const why = result && result.emptyWhy
      ? `<p class="nlsb-topics__why">${escapeHtml(result.emptyWhy)}</p>`
      : '';
    return (
      `<div class="${wrap}" data-topics="few">` +
      `<div class="nlsb-topics__k">いまの話題</div>` +
      `<p class="nlsb-topics__empty">${escapeHtml((result && result.emptyTitle) || COMMENT_TOPICS_EMPTY_TITLE)}</p>` +
      why +
      `</div>`
    );
  }
  const chips = result.topics.map((t) => (
    `<span class="nlsb-topics__chip">${escapeHtml(t.word)}</span>`
  )).join('');
  return (
    `<div class="${wrap}" data-topics="ready">` +
    `<div class="nlsb-topics__k">いまの話題</div>` +
    `<div class="nlsb-topics__chips">${chips}</div>` +
    honest +
    `</div>`
  );
}

/** @param {unknown} value */
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const COMMENT_TOPICS_CSS = `
  .nlsb-topics{margin:0 0 8px;padding:8px 10px 9px;border-radius:12px;background:#fffaf3;border:1px solid #e0d0b0;color:#3a2a18}
  .nlsb-topics__k{font-size:11px;font-weight:800;letter-spacing:.04em;color:#8a5a00;margin:0 0 6px}
  .nlsb-topics__chips{display:flex;flex-wrap:wrap;gap:6px}
  .nlsb-topics__chip{display:inline-flex;align-items:center;padding:5px 10px;border-radius:999px;background:#fff;border:1px solid #e4ddd2;font-size:13px;font-weight:800;color:#1d2330}
  .nlsb-topics__empty{font-size:13px;font-weight:800;color:#3a2a18;margin:0 0 4px}
  .nlsb-topics__why{font-size:11px;color:#5a4a32;margin:0;line-height:1.45}
  .nlsb-topics__honest{margin:6px 0 0;font-size:10px;color:#7a6a58}
  .nlsb-topics--dark{background:rgba(255,255,255,.06);border-color:rgba(255,216,138,.28);color:#f4f1ea}
  .nlsb-topics--dark .nlsb-topics__k{color:#ffd88a}
  .nlsb-topics--dark .nlsb-topics__chip{background:rgba(255,216,138,.14);border-color:rgba(255,216,138,.4);color:#ffe7b0;font-size:15px;padding:6px 14px}
  .nlsb-topics--dark .nlsb-topics__empty{color:#ffe7b0}
  .nlsb-topics--dark .nlsb-topics__why,.nlsb-topics--dark .nlsb-topics__honest{color:#cbb894}
`;
