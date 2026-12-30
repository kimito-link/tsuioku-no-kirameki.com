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

// 日本語のパスや断片も含めて除く。「【」や「。」はURLの外。直結した提供表記は本文に戻す。
// www. はドメインが続くときだけURLとみなす。笑いの「www...#PR」の後ろのタグを消さない。
const URL_RE = /(?:https?:\/\/|(?<![A-Za-z0-9_.-])www\.(?=[A-Za-z0-9-]+\.[A-Za-z]))[\p{L}\p{M}\p{N}._~:/?#@!$&'()*+,;=%-]+/giu;
const AFTER_URL_DISCLOSURE = /商品[のを]?ご?提供|ご提供/g;
// 英数字との境界は連続したタグの先頭だけで確認する。
const HASHTAG_RUN_RE = /(?<![A-Za-z0-9])(?:#[\p{L}\p{N}_ー]{1,60})+/gu;
// メールの「name.@」は除き、「www...@brand」のように記号が続いた後ろのメンションは残す。
const MENTION_RE = /(?<![A-Za-z0-9_%+-]\.?)@([A-Za-z0-9._]{1,60})/g;

/** @param {unknown} rawText */
function captionBody(rawText) {
  return String(rawText || '').normalize('NFKC').replace(URL_RE, (url, offset, text) => {
    // URLの構成要素そのものは除く。最後の要素（guide商品提供…）に直結した後ろの本文だけを戻す。
    for (const marker of url.matchAll(AFTER_URL_DISCLOSURE)) {
      const before = url.slice(0, marker.index);
      const start = Math.max(...['/', '?', '#', '=', '&'].map((c) => before.lastIndexOf(c))) + 1;
      const segment = before.slice(start);
      if (!segment) continue;
      const tail = url.slice(marker.index);
      // 後ろに別のパスやクエリが続くものはURL内。直後が #PR や文末の ? なら本文として残す。
      if (tail.includes('/') || /[?][A-Za-z0-9_-]+=|&[A-Za-z0-9_-]+=/.test(tail)) continue;
      // 情報や写真の提供は、URLの直後でも商品提供に数えない。
      if (marker[0] === 'ご提供' && /(?:情報|資料|[をの])$/.test(before)) continue;
      // 日本語のクエリ・断片はURL内の値として扱う。ASCIIの動画IDなどの直後は本文の可能性がある。
      if (/[?#]/.test(before) && [...segment].some((c) => c.charCodeAt(0) > 127)) continue;
      // 空白の後ろに「：」が来ることもあるので、後続は元の本文で確認する。
      const rest = text.slice(offset + marker.index + marker[0].length);
      if (/^\s*(?::|を受け|いただ)/.test(rest)) return ' ' + url.slice(marker.index);
    }
    return ' ';
  });
}

/** PR・広告・提供・タイアップ表記とみなすハッシュタグ(小文字正規化後・完全一致) */
const PR_HASHTAGS = new Set([
  'pr', 'ad', 'ads', 'sponsored', 'sponsor', 'promotion', 'promo', 'gifted', 'collab', 'paidpartnership',
  'タイアップ', '提供', '広告', '案件', 'プロモーション', '協賛', '招待', 'モニター', 'ステマ規制',
]);

/** @param {string} label */
function englishDisclosure(label) {
  // 否定の範囲は直後の候補だけ。「No paid promotion. Sponsored by ...」の後半は残す。
  const phrase = label.replaceAll(' ', '\\s+');
  const re = new RegExp(String.raw`\b(?<!(?:\bno|\bnot|\bwithout|n['’]t)\s+(?:a\s+)?)${phrase}\b`, 'i');
  return { label, re };
}

// 「提供：」は「商品提供」か、行頭・空白・記号の直後だけ。「ランチ提供：11:00〜」「お料理の提供：約15分」のような案内は除く。
const PROVISION_COLON = /(?:商品提供|(?<![^\s\p{P}])ご?提供)\s*:/u;
// 「情報をご提供」「写真をご提供」と「商品をご提供」を区別し、受け取ったことを示す活用だけを拾う。
const PROVISION_SUBJECT = /(?:商品[をの]?ご?提供|(?<!情報|資料|[をの])ご提供|(?<![をのご\p{Script=Han}])提供)/u;
// 「受けたことはありません」「受けてません」など、直後の否定だけを各活用で除く。
const NEGATIVE = '(?:な(?:い|く|かっ)|ありません|ございません)';
const RECEIVED_PAST = new RegExp(String.raw`(?:いただ(?:きました|いた)|を受け(?:た|ました))(?!\s*(?:(?:こと|事|わけ|訳)(?:[はがも]|でも|では?|じゃ)?|のでは?|んじゃ)` + NEGATIVE + ')');
const RECEIVED_TE = /(?:いただい|を受け)て(?!\s*[はも]?(?:(?:い|おり)?な(?:い|く|かっ)|(?:い|おり)?ません|おらず))/;
const PROVISION_RECEIVED = new RegExp(String.raw`${PROVISION_SUBJECT.source}\s*(?:${RECEIVED_PAST.source}|${RECEIVED_TE.source})`, 'u');

/** PR・タイアップ表記の定型フレーズ(問い合わせ案内「PRのご相談はDMへ」などは含めない) */
const PR_PHRASE_PATTERNS = Object.freeze([
  { label: 'PR', re: /^[ \t]*pr[ \t]*(?:$|[:|/](?![ \t]*(?:[^\n]{0,10}?[のは])?(?:ご?(?:依頼|相談)|お問い合わせ|(?:DM|メール)(?:へ|で|まで|に|$))))/im },
  { label: '【PR】', re: /[【[(（]\s*pr\s*[】\])）]/i },
  { label: '【提供】', re: /[【[(（]\s*提供\s*[】\])）]/ },
  { label: '【広告】', re: /[【[(（]\s*広告\s*[】\])）]/ },
  { label: '【タイアップ】', re: /[【[(（]\s*タイアップ\s*[】\])）]/ },
  { label: '【案件】', re: /[【[(（]\s*案件\s*[】\])）]/ },
  { label: 'タイアップ投稿', re: /タイアップ(?:投稿|企画|動画)/ },
  { label: 'プロモーションを含みます', re: /プロモーションを含みます/ },
  { label: '提供表記', re: new RegExp(`${PROVISION_COLON.source}|${PROVISION_RECEIVED.source}`, 'u') },
  englishDisclosure('Paid partnership'),
  englishDisclosure('Paid promotion'),
  englishDisclosure('Sponsored by'),
  englishDisclosure('Gifted by'),
  englishDisclosure('In collaboration with'),
]);

/**
 * キャプションからハッシュタグと @メンションを取り出す(メールアドレスはメンションにしない)。
 * @param {unknown} rawText
 * @returns {{ hashtags: string[], mentions: string[] }}
 */
export function extractHashtagsAndMentions(rawText) {
  const text = captionBody(rawText);
  if (!text.trim()) return { hashtags: [], mentions: [] };

  /** @type {string[]} */
  const hashtags = [];
  const seenTag = new Set();
  for (const [run] of text.matchAll(HASHTAG_RUN_RE)) {
    for (const tag of run.split(/(?=#)/)) {
      const key = tag.toLowerCase();
      if (seenTag.has(key)) continue;
      seenTag.add(key);
      hashtags.push(tag);
      if (hashtags.length >= MAX_TAGS) break;
    }
    if (hashtags.length >= MAX_TAGS) break;
  }

  /** @type {string[]} */
  const mentions = [];
  const seenMention = new Set();
  for (const m of text.matchAll(MENTION_RE)) {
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
  const text = captionBody(rawText);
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

// 短い英語には機能語がないことも多い。別の言語に特徴的な異なる語が重なったときだけ除外する。
const OTHER_LANGUAGE_HINTS = [
  ['gracias', 'por', 'visitar', 'nuestra', 'nuestro', 'tienda', 'para', 'esta', 'muy'],
  ['merci', 'pour', 'votre', 'notre', 'visite', 'avec', 'cette', 'dans', 'vous'],
];
// 英語の機能語。店名の Merci などで英語の文を消さないよう、他言語の手掛かりがこれより多いときだけ除外する。
const ENGLISH_FUNCTION_WORDS = new Set([
  'the', 'an', 'and', 'of', 'to', 'in', 'at', 'on', 'for', 'with', 'from', 'by', 'our', 'your', 'you',
  'is', 'are', 'this', 'that', 'it', 'we', 'my',
]);

/** @param {string} s */
function scoreLanguages(s) {
  const kana = (s.match(/[\u3040-\u309F\u30A0-\u30FF]/g) || []).length;
  const hangul = (s.match(/[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/g) || []).length;
  const cjk = (s.match(/[\u4E00-\u9FFF]/g) || []).length;
  // 別の文や行に書かれた英語まで、他言語の手掛かりで除外しない。
  let enScore = 0;
  for (const sentence of s.toLowerCase().split(/[.!?。\n\r]+/)) {
    const latinWords = sentence.match(/[a-z]{2,}/g);
    if (!latinWords) continue;
    // pour-over / rendez-vous のような複合語は1語として見る。
    const words = new Set(sentence.match(/[a-z]+(?:-[a-z]+)*/g));
    const englishHits = [...words].filter((word) => ENGLISH_FUNCTION_WORDS.has(word)).length;
    const otherLanguage = OTHER_LANGUAGE_HINTS.some((hints) => {
      const hits = hints.filter((word) => words.has(word)).length;
      return hits >= 2 && hits > englishHits;
    });
    if (!otherLanguage) enScore += latinWords.length * 2;
  }

  const jaScore = kana > 0 ? kana + cjk : 0;
  const koScore = hangul;
  const zhScore = kana === 0 && cjk >= 2 ? cjk : 0;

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
  const text = captionBody(rawText).replace(MENTION_RE, ' ');
  const prose = text.replace(HASHTAG_RUN_RE, ' ').trim();
  let scored = scoreLanguages(prose);
  // 本文に文字があるのに判別できないときは、付いているタグだけで言語を決めない。
  if (!scored.length && !/\p{L}/u.test(prose)) scored = scoreLanguages(text);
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
