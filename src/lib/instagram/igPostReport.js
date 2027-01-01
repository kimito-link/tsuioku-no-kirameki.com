/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】Instagram の投稿1件の記録から、投稿レポート(集計と表示用の HTML 断片)を作ること。
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】Instagram の投稿レポートの集計と章立ての HTML はこのファイル。
 *   語の取り出しは commentTopics.js、場所の質問と指定語は commentIntentTally.js、
 *   PR表記・言語・ハッシュタグは captionMarketingSignals.js を使い、ここで規則を作り直さない。
 */

import { isBlockedTopicWord, tokensForTopic, COMMENT_TOPICS_MAX_SHOW, COMMENT_TOPICS_MIN_PEOPLE } from '../commentTopics.js';
import { isLocationQuestionText, tallyCommentIntents } from '../commentIntentTally.js';
import { analyzeCaptionSignals } from '../captionMarketingSignals.js';
import { faceForRowKey } from '../avatarFallbackFromUrl.js';
import { faceOnErrorAttr } from '../faceOnError.js';
import { escapeAttr, escapeHtml } from '../htmlEscape.js';
import { igProfileUrl, safeIgImageUrl } from './igParse.js';

/** 話題1つに載せる原文の数 */
export const IG_REPORT_TOPIC_QUOTES_MAX = 3;
/** 場所・値段などの原文の数 */
export const IG_REPORT_INTENT_QUOTES_MAX = 3;
/** 「分かったこと」の行の上限 */
export const IG_REPORT_SUMMARY_MAX = 3;

/**
 * @typedef {{
 *   commentId: string,
 *   parentId?: string,
 *   username?: string,
 *   name?: string,
 *   avatarUrl?: string,
 *   userId?: string,
 *   followerText?: string,
 *   text: string,
 *   isCreator?: boolean,
 *   postedAtMs?: number
 * }} IgReportComment
 *
 * @typedef {{
 *   likes?: number | null,
 *   comments?: number | null,
 *   shares?: number | null,
 *   reposts?: number | null,
 *   views?: number | null
 * }} IgReportMetrics
 *
 * @typedef {{
 *   title?: string,
 *   caption?: string,
 *   postedText?: string,
 *   creatorUsername?: string,
 *   creatorName?: string,
 *   postedAtMs?: number | null,
 *   nowMs?: number | null,
 *   metrics?: IgReportMetrics,
 *   comments?: IgReportComment[],
 *   profileHtml?: string,
 *   compareHtml?: string
 * }} IgPostReportInput
 *
 * @typedef {{ word: string, people: number, quotes: IgReportComment[] }} IgReportTopic
 * @typedef {{ key: 'place' | 'price' | 'want' | 'visited', label: string, people: number, quotes: IgReportComment[] }} IgReportIntent
 * @typedef {{ label: string, people: number, sample: string }} IgReportKeyword
 * @typedef {{ comment: IgReportComment, replies: IgReportComment[] }} IgReportQuestion
 *
 * @typedef {{
 *   title: string,
 *   caption: string,
 *   postedText: string,
 *   creatorUsername: string,
 *   creatorName: string,
 *   metrics: { likes: number | null, comments: number | null, shares: number | null, reposts: number | null, views: number | null },
 *   daysSincePosted: number | null,
 *   readCount: number,
 *   comments: IgReportComment[],
 *   commenterCount: number,
 *   ownerReplyCount: number | null,
 *   topics: IgReportTopic[],
 *   intents: IgReportIntent[],
 *   keywords: IgReportKeyword[],
 *   questions: IgReportQuestion[],
 *   caption_signals: ReturnType<typeof analyzeCaptionSignals>,
 *   profileHtml: string,
 *   compareHtml: string
 * }} IgPostReport
 */

/** @param {unknown} v */
function str(v) {
  return v == null ? '' : String(v);
}

/** @param {unknown} v */
function fold(v) {
  return str(v).normalize('NFKC').trim().toLowerCase();
}

/** @param {unknown} v @returns {number | null} */
function countOrNull(v) {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : null;
}

/** @param {unknown} v */
function userKey(v) {
  return fold(v).replace(/^@/, '');
}

/** @param {IgReportComment} c */
function personKeyOf(c) {
  const u = userKey(c.username);
  if (u) return `u:${u}`;
  const n = fold(c.name);
  return n ? `n:${n}` : `c:${str(c.commentId)}`;
}

/** URL を除いた本文(URL の中の ? を質問と数えない) @param {string} text */
function withoutUrls(text) {
  return text.replace(/(?:https?:\/\/|www\.)\S+/gi, ' ');
}

/**
 * 値段を聞いているコメントか(ローカルの規則)。
 * @param {unknown} rawText
 */
export function isPriceQuestionText(rawText) {
  const text = withoutUrls(str(rawText).normalize('NFKC')).replace(/\s+/g, ' ').trim();
  if (!text) return false;
  const lower = text.toLowerCase();
  if (/\bhow\s+much\b/.test(lower)) return true;
  if (/\b(?:price|cost|prices|costs)\b/.test(lower) && (/\?/.test(lower) || /\b(?:what|tell|share|please|pls|plz)\b/.test(lower))) return true;
  if (/いくら|何円|おいくら/.test(text)) return true;
  if (/(?:値段|価格|料金|金額|お会計)(?:[はをがも]?\s*(?:教えて|知りたい|何|なに|どれくらい|どのくらい|[?])|.{0,12}(?:教えて|知りたい|[?]))/.test(text)) return true;
  if (/多少钱|얼마/.test(text)) return true;
  return false;
}

/** @param {string} text */
function isWantText(text) {
  const t = text.normalize('NFKC');
  if (/行きたくない|行きたくな|行かなくていい|行かない/.test(t)) return false;
  if (/\b(?:don'?t|do not|never|not)\s+(?:want|wanna|need)\s+to\s+(?:go|visit)\b/i.test(t)) return false;
  if (/行きたい|行ってみたい|いきたい|食べに行きたい/.test(t)) return true;
  return /\b(?:want(?:s)?\s+to\s+(?:go|visit|try)|wanna\s+(?:go|visit|try)|need\s+to\s+(?:go|visit)|must\s+visit|bucket\s*list)\b/i.test(t);
}

/** @param {string} text */
function isVisitedText(text) {
  const t = text.normalize('NFKC');
  if (/行ったこと(?:が|は)?(?:ない|無い|ありません)/.test(t)) return false;
  if (/\b(?:haven'?t|have not|never)\s+been\b/i.test(t)) return false;
  if (/行った(?!ら|こと)|行ってきた|行ってきました|行きました|いってきた/.test(t)) return true;
  return /\b(?:i\s+visited|i\s+went\s+(?:to|there|here|last|yesterday)|been\s+(?:to|there|here))\b/i.test(t);
}

/** 話題の名前にならない英語(動詞の添え語・「私の」・「だって」) */
const NOT_TOPICS = new Set(['away', 'back', 'down', 'off', 'out', 'over', 'up', 'mine', 'yours', 'cause', 'cos', 'coz',
  'come', 'did', 'get', 'go', 'going', 'gone', 'got', 'keep', 'know', 'let', 'make', 'need', 'put', 'say', 'see', 'take', 'think', 'want', 'went']);

/** 質問の形のコメントか @param {string} text */
function isQuestionText(text) {
  const body = withoutUrls(str(text).normalize('NFKC')).trim();
  if (!body) return false;
  if (/[?？]/.test(body)) return true;
  if (/(?:ですか|でしょうか|ますか|ませんか)[。!\s]*$/.test(body)) return true;
  return isLocationQuestionText(body) || isPriceQuestionText(body);
}

/**
 * 英語の複数形と ing 形を、同じ投稿のコメントに元の形があればそちらへまとめる(boxes → box、throwing → throw)。
 * @param {string} tok
 * @param {Set<string>} vocab
 */
function canonicalWord(tok, vocab) {
  if (/^[a-z]{3,}ing$/.test(tok) && vocab.has(tok.slice(0, -3))) return tok.slice(0, -3);
  if (!/^[a-z]{4,}$/.test(tok) || !tok.endsWith('s') || tok.endsWith('ss')) return tok;
  /** @type {string[]} */
  const cands = [];
  if (tok.endsWith('ies')) cands.push(`${tok.slice(0, -3)}y`);
  if (tok.endsWith('es')) cands.push(tok.slice(0, -2));
  cands.push(tok.slice(0, -1));
  for (const c of cands) {
    if (c.length >= 2 && vocab.has(c)) return c;
  }
  return tok;
}

/**
 * @param {IgReportComment[]} audience 投稿者以外のコメント
 * @returns {IgReportTopic[]}
 */
function buildTopics(audience) {
  const perComment = audience.map((c) => {
    /** @type {Set<string>} */
    const words = new Set();
    for (const t of tokensForTopic(c.text)) {
      const f = fold(t);
      if (f && !NOT_TOPICS.has(f) && !isBlockedTopicWord(f)) words.add(f);
    }
    return words;
  });
  /** @type {Set<string>} */
  const vocab = new Set();
  for (const w of perComment) for (const x of w) vocab.add(x);

  /** @type {Map<string, { people: Set<string>, quotes: IgReportComment[], quoted: Set<string>, first: number }>} */
  const byWord = new Map();
  audience.forEach((c, i) => {
    const person = personKeyOf(c);
    const words = new Set([...perComment[i]].map((w) => canonicalWord(w, vocab)));
    for (const w of words) {
      let e = byWord.get(w);
      if (!e) {
        e = { people: new Set(), quotes: [], quoted: new Set(), first: i };
        byWord.set(w, e);
      }
      e.people.add(person);
      if (!e.quoted.has(person)) {
        e.quoted.add(person);
        e.quotes.push(c);
      }
    }
  });
  /** 上の話題に載せた原文は、下の話題でくり返さない @type {Set<IgReportComment>} */
  const shown = new Set();
  return [...byWord.entries()]
    .filter(([, e]) => e.people.size >= COMMENT_TOPICS_MIN_PEOPLE)
    .sort((a, b) => b[1].people.size - a[1].people.size || a[1].first - b[1].first)
    .slice(0, COMMENT_TOPICS_MAX_SHOW)
    .map(([word, e]) => {
      const quotes = e.quotes.filter((c) => !shown.has(c)).slice(0, IG_REPORT_TOPIC_QUOTES_MAX);
      for (const c of quotes) shown.add(c);
      return { word, people: e.people.size, quotes };
    })
    .filter((t) => t.quotes.length > 0);
}

/**
 * @param {IgReportComment[]} audience
 * @param {IgPostReportIntentRule[]} rules
 * @returns {IgReportIntent[]}
 */
function buildIntents(audience, rules) {
  return rules.map((r) => {
    /** @type {Set<string>} */
    const people = new Set();
    /** @type {IgReportComment[]} */
    const quotes = [];
    for (const c of audience) {
      if (!r.test(c.text)) continue;
      const p = personKeyOf(c);
      if (!people.has(p) && quotes.length < IG_REPORT_INTENT_QUOTES_MAX) quotes.push(c);
      people.add(p);
    }
    return { key: r.key, label: r.label, people: people.size, quotes };
  });
}

/** @typedef {{ key: IgReportIntent['key'], label: string, test: (text: string) => boolean }} IgPostReportIntentRule */

/** @type {IgPostReportIntentRule[]} */
const INTENT_RULES = [
  { key: 'place', label: '場所を聞いた人', test: (t) => isLocationQuestionText(t) },
  { key: 'price', label: '値段を聞いた人', test: (t) => isPriceQuestionText(t) },
  { key: 'want', label: '行きたいと書いた人', test: isWantText },
  { key: 'visited', label: '行ったと書いた人', test: isVisitedText },
];

/** 暦の日で数えた、投稿から何日たったか @param {unknown} postedAtMs @param {unknown} nowMs */
function calendarDaysBetween(postedAtMs, nowMs) {
  const a = countOrNull(postedAtMs);
  const b = countOrNull(nowMs);
  if (!a || !b || b < a) return null;
  const da = new Date(a);
  const db = new Date(b);
  const d0 = new Date(da.getFullYear(), da.getMonth(), da.getDate()).getTime();
  const d1 = new Date(db.getFullYear(), db.getMonth(), db.getDate()).getTime();
  return Math.round((d1 - d0) / 86400000);
}

/**
 * 投稿レポートの集計。
 * @param {IgPostReportInput} input
 * @returns {IgPostReport}
 */
export function buildIgPostReport(input) {
  const src = input && typeof input === 'object' ? input : /** @type {IgPostReportInput} */ ({});
  const rawComments = Array.isArray(src.comments) ? src.comments : [];
  const comments = rawComments
    .filter((c) => c && typeof c === 'object' && str(c.text).trim())
    .map((c, i) => ({ c, i }))
    .sort((x, y) => (countOrNull(x.c.postedAtMs) ?? 0) - (countOrNull(y.c.postedAtMs) ?? 0) || x.i - y.i)
    .map((x) => x.c);
  const owner = userKey(src.creatorUsername);
  /** @param {IgReportComment} c */
  const isOwner = (c) => c.isCreator === true || (!!owner && userKey(c.username) === owner);
  const audience = comments.filter((c) => !isOwner(c));
  const ownerComments = comments.filter(isOwner);
  const ownerKnown = !!owner || ownerComments.length > 0;

  const questions = audience
    .filter((c) => isQuestionText(c.text))
    .map((c) => {
      const asker = userKey(c.username);
      const replies = ownerKnown
        ? ownerComments.filter((r) => {
          const to = /^@([\w.]+)/.exec(fold(r.text))?.[1] || '';
          return to ? to === asker : !!str(r.parentId) && str(r.parentId) === str(c.commentId);
        })
        : [];
      return { comment: c, replies };
    })
    .map((q, i) => ({ q, i }))
    .sort((x, y) => Number(x.q.replies.length > 0) - Number(y.q.replies.length > 0) || x.i - y.i)
    .map((x) => x.q);

  const tally = tallyCommentIntents(
    audience.map((c) => ({ userId: userKey(c.username), name: str(c.name), id: str(c.commentId), text: str(c.text) })),
    { caption: src.caption },
  );
  /** @type {IgReportKeyword[]} */
  const keywords = tally.keywordTallies
    .filter((k) => k.people > 0)
    .map((k) => ({ label: k.label, people: k.people, sample: k.sample }));

  const m = src.metrics || {};
  return {
    title: str(src.title).trim(),
    caption: str(src.caption).trim(),
    postedText: str(src.postedText).trim(),
    creatorUsername: str(src.creatorUsername).trim(),
    creatorName: str(src.creatorName).trim(),
    metrics: {
      likes: countOrNull(m.likes),
      comments: countOrNull(m.comments),
      shares: countOrNull(m.shares),
      reposts: countOrNull(m.reposts),
      views: countOrNull(m.views),
    },
    daysSincePosted: calendarDaysBetween(src.postedAtMs, src.nowMs),
    readCount: comments.length,
    comments,
    commenterCount: new Set(audience.map(personKeyOf)).size,
    ownerReplyCount: ownerKnown ? ownerComments.filter((c) => !!str(c.parentId) || /^@/.test(str(c.text).trim())).length : null,
    topics: buildTopics(audience),
    intents: buildIntents(audience, INTENT_RULES),
    keywords,
    questions,
    caption_signals: analyzeCaptionSignals({ description: src.caption, title: src.title, reposts: m.reposts }),
    profileHtml: str(src.profileHtml),
    compareHtml: str(src.compareHtml),
  };
}

/** @param {number | null} n */
function numText(n) {
  return n == null ? '未取得' : n.toLocaleString('ja-JP');
}

/** @param {IgReportComment} c */
function personHtml(c) {
  const name = str(c.name).trim() || str(c.username).trim() || '名前なし';
  const personKey = str(c.userId) || (c.username ? `ig:${c.username}` : '');
  const src = safeIgImageUrl(c.avatarUrl) || (personKey ? faceForRowKey(personKey) : '');
  const icon = src ? `<img class="ig-report-avatar" src="${escapeAttr(src)}" alt="" width="20" height="20" loading="lazy" referrerpolicy="no-referrer" ${faceOnErrorAttr(src, personKey)}>` : '';
  const url = igProfileUrl(c.username);
  const label = url
    ? `<a class="ig-report-name" href="${escapeAttr(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(name)}</a>`
    : `<span class="ig-report-name">${escapeHtml(name)}</span>`;
  return `<span class="ig-report-person">${icon}${label}${c.followerText ? `<span class="ig-report-followers">${escapeHtml(c.followerText)}</span>` : ''}</span>`;
}

/** @param {unknown} ms */
function timeText(ms) {
  const n = countOrNull(ms);
  if (!n) return '';
  const d = new Date(n);
  const pad = (/** @type {number} */ x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** @param {IgReportComment} c */
function quoteHtml(c) {
  const t = timeText(c.postedAtMs);
  return `<li class="ig-report-quote">${personHtml(c)}${t ? ` <time class="ig-report-time">${escapeHtml(t)}</time>` : ''}<p class="ig-report-text">${escapeHtml(c.text)}</p></li>`;
}

/** @param {IgReportComment[]} list */
function quoteListHtml(list) {
  return list.length ? `<ul class="ig-report-quotes">${list.map(quoteHtml).join('')}</ul>` : '';
}

/** @param {string} title @param {string} body */
function section(title, body) {
  return `<section class="ig-report-section"><h2 class="ig-report-heading">${escapeHtml(title)}</h2>${body}</section>`;
}

/** @param {string} text */
function note(text) {
  return `<p class="ig-report-note">${escapeHtml(text)}</p>`;
}

/** @param {IgPostReport} r @param {boolean} masked */
function summaryLines(r, masked) {
  /** @type {string[]} */
  const lines = [];
  if (r.topics.length && !masked) {
    lines.push(`よく出た話題は${r.topics.map((t) => `「${t.word}」(${t.people}人)`).join('、')}です。`);
  }
  if (r.questions.length) {
    if (r.ownerReplyCount == null) {
      lines.push(`質問の形のコメントが${r.questions.length}件あります。`);
    } else {
      const answered = r.questions.filter((q) => q.replies.length > 0).length;
      lines.push(answered
        ? `質問の形のコメントが${r.questions.length}件あり、うち${answered}件に本人が返信しています。`
        : `質問の形のコメントが${r.questions.length}件あります。本人の返信は見つかりませんでした。`);
    }
  }
  const hit = r.intents.filter((i) => i.people > 0);
  if (hit.length) lines.push(`${hit.map((i) => `${i.label}が${i.people}人`).join('、')}です。`);
  return lines.slice(0, IG_REPORT_SUMMARY_MAX);
}

/** @param {IgPostReport} r */
function readLine(r) {
  const official = r.metrics.comments;
  if (r.readCount === 0) return official === 0 ? 'コメントはまだありません。' : 'コメントを読めていません。';
  return official != null ? `${official.toLocaleString('ja-JP')}件中${r.readCount.toLocaleString('ja-JP')}件を読みました。` : `${r.readCount.toLocaleString('ja-JP')}件を読みました。`;
}

/** @param {number | null} days */
function dayLine(days) {
  if (days == null) return '';
  if (days === 0) return '投稿した日の数です。';
  if (days === 1) return '投稿の翌日の数です。';
  return `投稿から${days}日後の数です。`;
}

/** @param {IgPostReport} r */
function metricsSection(r) {
  const rows = /** @type {Array<[string, number | null]>} */ ([
    ['いいね', r.metrics.likes],
    ['コメント', r.metrics.comments],
    ['シェア', r.metrics.shares],
    ['再投稿', r.metrics.reposts],
    ['再生', r.metrics.views],
  ]);
  const dl = `<dl class="ig-report-metrics">${rows.map(([k, v]) => `<div class="ig-report-metric"><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(numText(v))}</dd></div>`).join('')}</dl>`;
  const day = dayLine(r.daysSincePosted);
  return section('投稿の成績', `${dl}${day ? note(day) : ''}${note(readLine(r))}`);
}

/** @param {IgPostReport} r @param {boolean} masked */
function talkSection(r, masked) {
  /** @type {string[]} */
  const parts = [];
  if (r.readCount === 0) parts.push(note(readLine(r)));
  for (const i of r.intents) {
    if (i.people <= 0) continue;
    parts.push(`<div class="ig-report-group"><h3 class="ig-report-subheading">${escapeHtml(`${i.label} ${i.people}人`)}</h3>${masked ? '' : quoteListHtml(i.quotes)}</div>`);
  }
  if (masked) {
    parts.push(note('共有用に伏せる設定のため、話題の言葉とコメントの原文は出していません。'));
    return section('コメントで話されていたこと', parts.join(''));
  }
  for (const k of r.keywords) {
    parts.push(`<div class="ig-report-group"><h3 class="ig-report-subheading">${escapeHtml(`「${k.label}」と書いた人 ${k.people}人`)}</h3>${k.sample ? `<p class="ig-report-text">${escapeHtml(k.sample)}</p>` : ''}</div>`);
  }
  for (const t of r.topics) {
    parts.push(`<div class="ig-report-group"><h3 class="ig-report-subheading">${escapeHtml(`「${t.word}」 ${t.people}人`)}</h3>${quoteListHtml(t.quotes)}</div>`);
  }
  if (r.readCount > 0 && !r.topics.length) parts.push(note('2人以上が書いた話題は、読めた範囲にはありません。'));
  if (r.comments.length) {
    parts.push(`<details class="ig-report-all"${r.topics.length ? '' : ' open'}><summary>読めたコメント全部(${r.comments.length.toLocaleString('ja-JP')}件)</summary>${quoteListHtml(r.comments)}</details>`);
  }
  return section('コメントで話されていたこと', parts.join(''));
}

/** @param {IgPostReport} r @param {boolean} masked */
function questionSection(r, masked) {
  if (!r.questions.length) return section('質問と、本人の返信', note('質問の形のコメントは、読めた範囲にはありません。'));
  const known = r.ownerReplyCount != null;
  if (masked) {
    const answered = r.questions.filter((q) => q.replies.length > 0).length;
    return section('質問と、本人の返信', note(known ? `質問は${r.questions.length}件、本人の返信が見つかったのは${answered}件です。` : `質問は${r.questions.length}件です。`));
  }
  const items = r.questions.map((q) => {
    let replies = '';
    if (known) {
      replies = q.replies.length
        ? `<ul class="ig-report-replies">${q.replies.map(quoteHtml).join('')}</ul>`
        : '<p class="ig-report-missing">返信が見つからない</p>';
    }
    return `<li class="ig-report-question"><ul class="ig-report-quotes">${quoteHtml(q.comment)}</ul>${replies}</li>`;
  }).join('');
  const head = known ? '' : note('投稿者のアカウントを読めていないため、返信は確かめられません。');
  return section('質問と、本人の返信', `${head}<ol class="ig-report-questions">${items}</ol>`);
}

/** @param {IgPostReport} r @param {boolean} masked */
function contentSection(r, masked) {
  const s = r.caption_signals;
  /** @type {Array<[string, string]>} */
  const rows = [];
  if (r.title && !masked && !r.caption.startsWith(r.title)) rows.push(['題', r.title]);
  rows.push(['本文', masked ? '共有用に伏せています' : r.caption || '読めていません']);
  if (r.postedText) rows.push(['投稿日', r.postedText]);
  rows.push(['言語', s.language.summaryText]);
  rows.push(['PR表記', s.pr.hasCandidate ? (masked ? '候補あり' : s.pr.matches.join('、')) : '見つかりません']);
  rows.push(['ハッシュタグ', s.hashtags.length ? (masked ? `${s.hashtags.length}件` : s.hashtags.join(' ')) : 'ありません']);
  const table = `<table class="ig-report-table"><tbody>${rows.map(([k, v]) => `<tr><th scope="row">${escapeHtml(k)}</th><td>${escapeHtml(v)}</td></tr>`).join('')}</tbody></table>`;
  const profile = r.profileHtml ? `<div class="ig-report-profile">${r.profileHtml}</div>` : '';
  return section('投稿の中身と投稿者', `${table}${profile}`);
}

/** @param {IgPostReport} r */
function compareSection(r) {
  return r.compareHtml ? section('ほかの投稿と比べる', `<div class="ig-report-compare">${r.compareHtml}</div>`) : '';
}

/** @param {IgPostReport} r */
function nextSection(r) {
  /** @type {Array<[string, string]>} */
  const items = [];
  const unanswered = r.ownerReplyCount != null ? r.questions.filter((q) => q.replies.length === 0).length : 0;
  if (unanswered > 0) items.push(['投稿した人', `返信が見つからない質問が${unanswered}件あります。質問の章で原文を確かめられます。`]);
  if (!r.caption_signals.pr.hasCandidate) items.push(['依頼した店・企業', '依頼した投稿なら、PR表記があるか画像と動画も確認する。']);
  if (!items.length) return '';
  return section('次にできること', `<dl class="ig-report-next">${items.map(([k, v]) => `<div class="ig-report-next-item"><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`).join('')}</dl>`);
}

/**
 * 投稿レポートの HTML 断片(<section> の並び)。<style> は IG_POST_REPORT_CSS を別に入れる。
 * @param {IgPostReport} report
 * @param {{ maskShare?: boolean }} [opts] maskShare: 人に渡すとき用。名前・原文・投稿の本文を出さない
 * @returns {string}
 */
export function igPostReportHtml(report, opts = {}) {
  const masked = opts.maskShare === true;
  const lines = summaryLines(report, masked);
  const summary = lines.length
    ? `<ul class="ig-report-summary">${lines.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ul>`
    : note('読めたコメントからは、まだ言えることがありません。');
  return [
    section('この投稿で分かったこと', summary),
    metricsSection(report),
    talkSection(report, masked),
    questionSection(report, masked),
    contentSection(report, masked),
    compareSection(report),
    nextSection(report),
  ].filter(Boolean).join('');
}

/** 投稿レポートの見た目(幅 390px でも横にはみ出さない) */
export const IG_POST_REPORT_CSS = `
.ig-report-section{box-sizing:border-box;max-width:100%;min-width:0;margin:0 0 12px;padding:14px 16px;background:#fffbf2;border:1px solid #e6dccb;border-radius:12px;color:#2b2418;font-size:14px;line-height:1.6;overflow-wrap:anywhere}
.ig-report-heading{margin:0 0 8px;font-size:16px;font-weight:700}
.ig-report-subheading{margin:12px 0 4px;font-size:14px;font-weight:700}
.ig-report-note{margin:6px 0 0;color:#5f5444;font-size:13px}
.ig-report-summary{margin:0;padding-left:1.2em}
.ig-report-summary li{margin:0 0 4px}
.ig-report-metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(88px,1fr));gap:8px;margin:0}
.ig-report-metric{min-width:0;padding:8px;border:1px solid #e6dccb;border-radius:8px;background:#fff}
.ig-report-metric dt{font-size:12px;color:#5f5444}
.ig-report-metric dd{margin:0;font-size:18px;font-weight:700;font-variant-numeric:tabular-nums}
.ig-report-quotes,.ig-report-replies{margin:0;padding:0;list-style:none}
.ig-report-quote{margin:0 0 8px;min-width:0}
.ig-report-replies{margin:4px 0 0 16px}
.ig-report-person{display:inline-flex;align-items:center;gap:6px;max-width:100%;min-width:0}
.ig-report-avatar{width:20px;height:20px;border-radius:50%;flex:none;object-fit:cover}
.ig-report-name{color:#2b2418;font-weight:700;overflow-wrap:anywhere}
.ig-report-time{color:#5f5444;font-size:12px}
.ig-report-text{margin:2px 0 0;white-space:pre-wrap}
.ig-report-questions{margin:0;padding-left:1.4em}
.ig-report-question{margin:0 0 12px}
.ig-report-missing{margin:4px 0 0 16px;color:#8a4b12;font-size:13px}
.ig-report-all{margin-top:12px}
.ig-report-all summary{cursor:pointer;font-weight:700}
.ig-report-followers{margin-left:6px;font-size:12px;color:#5f5444}
.ig-report-table{width:100%;table-layout:fixed;border-collapse:collapse}
.ig-report-table th,.ig-report-table td{padding:6px 4px;border:1px solid #e6dccb;text-align:left;vertical-align:top;overflow-wrap:anywhere}
.ig-report-table th{width:8em;font-weight:700;color:#5f5444}
.ig-report-profile,.ig-report-compare{margin-top:12px;max-width:100%;overflow-x:auto}
.ig-report-next{display:grid;gap:8px;margin:0}
.ig-report-next-item dt{font-weight:700}
.ig-report-next-item dd{margin:0}
`;
