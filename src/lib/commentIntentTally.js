/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】全サービスのライブ・動画・録画のコメントから、
 *   「指定語を書いた件数・重複なしの人数」「場所を聞いている人数」「読めた件数と公式件数」「話題(commentTopics.js 再利用)」を
 *   ローカルの規則だけで分けて数えること。
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.* / 外部 AI
 * 【書けるstorageキー】なし
 * 【正本宣言】コメントの指定語集計と場所の質問判定の共通部品はこのファイル。サービスごとに処理を散らさない。
 */

import { extractCommentTopics } from './commentTopics.js';
import { safeSlice } from './htmlText.js';
import { videoMetricCount } from './videoWatch/videoFacts.js';

/** 同じ意味としてまとめる語(先頭を代表キー、表示名は入力または英語+日本語) */
export const KEYWORD_SYNONYM_GROUPS = Object.freeze([
  Object.freeze({ key: 'kyoto', label: 'Kyoto / 京都', aliases: Object.freeze(['kyoto', '京都', 'きょうと']) }),
  Object.freeze({ key: 'osaka', label: 'Osaka / 大阪', aliases: Object.freeze(['osaka', '大阪', 'おおさか']) }),
  Object.freeze({ key: 'tokyo', label: 'Tokyo / 東京', aliases: Object.freeze(['tokyo', '東京', 'とうきょう']) }),
  Object.freeze({ key: 'nara', label: 'Nara / 奈良', aliases: Object.freeze(['nara', '奈良']) }),
  Object.freeze({ key: 'fukuoka', label: 'Fukuoka / 福岡', aliases: Object.freeze(['fukuoka', '福岡', 'ふくおか']) }),
  Object.freeze({ key: 'hokkaido', label: 'Hokkaido / 北海道', aliases: Object.freeze(['hokkaido', '北海道', 'ほっかいどう']) }),
  Object.freeze({ key: 'sapporo', label: 'Sapporo / 札幌', aliases: Object.freeze(['sapporo', '札幌', 'さっぽろ']) }),
  Object.freeze({ key: 'okinawa', label: 'Okinawa / 沖縄', aliases: Object.freeze(['okinawa', '沖縄', 'おきなわ']) }),
  Object.freeze({ key: 'sushi', label: 'Sushi / 寿司', aliases: Object.freeze(['sushi', '寿司', '鮨']) }),
  Object.freeze({ key: 'ramen', label: 'Ramen / ラーメン', aliases: Object.freeze(['ramen', 'ラーメン', 'らーめん']) }),
  Object.freeze({ key: 'matcha', label: 'Matcha / 抹茶', aliases: Object.freeze(['matcha', '抹茶', 'まっちゃ']) }),
  Object.freeze({ key: 'sukiyaki', label: 'Sukiyaki / すき焼き', aliases: Object.freeze(['sukiyaki', 'すき焼き', 'すきやき']) }),
  Object.freeze({ key: 'info', label: 'Info / 詳細', aliases: Object.freeze(['info', '詳細', '情報']) }),
  Object.freeze({ key: 'menu', label: 'Menu / メニュー', aliases: Object.freeze(['menu', 'メニュー']) }),
  Object.freeze({ key: 'link', label: 'Link / リンク', aliases: Object.freeze(['link', 'リンク']) }),
  Object.freeze({ key: 'recipe', label: 'Recipe / レシピ', aliases: Object.freeze(['recipe', 'レシピ']) }),
  Object.freeze({ key: 'map', label: 'Map / 地図', aliases: Object.freeze(['map', 'マップ', '地図']) }),
  Object.freeze({ key: 'shop', label: 'Shop / お店', aliases: Object.freeze(['shop', 'store', 'お店', '店']) }),
]);

/** キャプションから自動で拾う指定語の上限 */
export const CTA_KEYWORDS_MAX = 5;
const SAMPLE_MAX = 100;

/** @type {Map<string, { key: string, label: string, aliases: readonly string[] }>} */
const ALIAS_TO_GROUP = new Map();
for (const g of KEYWORD_SYNONYM_GROUPS) {
  for (const a of g.aliases) ALIAS_TO_GROUP.set(a.toLowerCase(), g);
}

/**
 * 装飾を外すのは辞書を引くときだけ。独自の指定語では # や絵文字自体にも意味がある。
 * @param {string} norm
 */
function lookupKeywordGroup(norm) {
  const bare = norm.replace(/^#/, '').replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\uFE0F\u200D]+$/u, '').trimEnd();
  return ALIAS_TO_GROUP.get(bare);
}

/** 呼びかけ文の接続語など、指定語として拾わない語 */
const CTA_STOPWORDS = new Set([
  'below', 'here', 'now', 'down', 'above', 'this', 'that', 'for', 'to', 'and', 'or', 'if', 'me', 'us', 'you',
  'your', 'your thoughts', 'what', 'why', 'how', 'when', 'where', 'with', 'more', 'please', 'thanks',
  'コメント', 'こちら', 'これ', 'それ', 'ください', 'お願いします',
]);

const EDGE_PUNCT_RE = /^[\s"'`“”‘’「」『』【】()[\]<>.,!?;:・]+|[\s"'`“”‘’「」『』【】()[\]<>.,!?;:・]+$/g;

/**
 * @param {unknown} raw
 * @returns {string}
 */
export function normalizeKeywordToken(raw) {
  return String(raw || '')
    .normalize('NFKC')
    .replace(EDGE_PUNCT_RE, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * @param {unknown} raw
 * @returns {{ groupKey: string, label: string, aliases: readonly string[] } | null}
 */
export function expandKeywordGroup(raw) {
  const display = String(raw || '')
    .normalize('NFKC')
    .replace(EDGE_PUNCT_RE, '')
    .replace(/\s+/g, ' ')
    .trim();
  const norm = normalizeKeywordToken(display);
  if (!norm || norm.length > 30 || CTA_STOPWORDS.has(norm)) return null;
  const known = lookupKeywordGroup(norm);
  if (known) return { groupKey: known.key, label: known.label, aliases: known.aliases };
  return { groupKey: norm, label: display, aliases: Object.freeze([norm]) };
}

/**
 * 投稿のキャプション・概要欄にある「Comment "〇〇"」「「〇〇」とコメント」などの呼びかけから指定語を自動で拾う。
 * 拾えないときは空配列を返す(推測で作らない)。
 * @param {unknown} caption
 * @returns {Array<{ groupKey: string, label: string, aliases: readonly string[] }>} 
 */
export function extractCtaKeywordsFromCaption(caption) {
  const text = String(caption || '').normalize('NFKC');
  if (!text.trim()) return [];
  /** @type {string[]} */
  const found = [];

  /** @param {string} raw */
  const push = (raw) => {
    const cleaned = String(raw || '').trim();
    if (!cleaned || cleaned.length > 30) return;
    found.push(cleaned);
  };

  // 英語: Comment "Kyoto" / Type 'INFO' / Drop “Sushi” / Comment 「京都」
  const enQuoted = /\b(?:comment|type|drop|reply|send)\s+(?:the\s+word\s+)?["'“”‘’「『]([^"'“”‘’」』\n]{1,30})["'“”‘’」』]/gi;
  for (const m of text.matchAll(enQuoted)) push(m[1]);

  // 英語: Comment Kyoto for more info / Comment SUSHI below / Comment INFO to get
  const enBare = /\b(?:comment|type|drop|reply)\s+([A-Za-z][A-Za-z0-9_-]{1,24}|[\u3040-\u30FF\u4E00-\u9FFF]{1,12})\s+(?:for\b|to\b|below\b|down\b|and\b|if\b)/gi;
  for (const m of text.matchAll(enBare)) push(m[1]);

  // 後続の目的が省略された呼びかけは、辞書の語か明示的に大文字で書いた語に限る。
  const enEnd = /\b(comment|type|drop|reply)[ \t]+(#?[\p{L}\p{N}_-]{1,25})(?=[ \t]*(?:$|[!?。]|\.(?!\w)|\p{Extended_Pictographic}|\p{Regional_Indicator})|[ \t]+in the comments\b)/gimu;
  for (const m of text.matchAll(enEnd)) {
    const [, verb, word] = m;
    if (/^#?(?:soon|it|section)$/i.test(word)) continue;
    if (lookupKeywordGroup(word.toLowerCase())) {
      push(word);
      continue;
    }
    // 「HUGE PRICE DROP TODAY!」のように動詞まで大文字の告知・見出しでは、大文字は指定語の目印にならない。
    if (verb !== verb.toUpperCase() && /^#?[A-Z]{2,}[A-Z0-9_-]*$/.test(word)) push(word);
  }

  // 日本語: 「京都」とコメント / 『詳細』ってコメント / 「マップ」と送って
  const jaBefore = /[「『"“']([^」』"”'\n]{1,24})[」』"”']\s*(?:と|って|て)\s*(?:コメント|コメ|リプ|返信|送って|書いて|入れて)/g;
  for (const m of text.matchAll(jaBefore)) push(m[1]);

  // 文頭から「欲しい方は京都」までを一語として消費しないよう、呼びかけの境目を先に区切る。
  // 依頼の言葉が無いときは文の終わりで確定する。「京都とコメント、ありがとう」のようなお礼・報告は拾わない。
  const jaBare = /(?:^|[\s、。!?])(\p{L}{1,24})(?:と|って)コメント(?:(?:して(?:ね|ください)?|をお願いします)(?=$|[\s、。!?]|\p{Extended_Pictographic})|(?=$|[\s。!?]|\p{Extended_Pictographic}))/gu;
  for (const m of text.replace(/[方人]は/g, ' ').matchAll(jaBare)) {
    if (lookupKeywordGroup(m[1].toLowerCase())) push(m[1]);
  }

  // 日本語: コメント欄に「京都」 / キーワード「京都」 / 合言葉は「京都」
  const jaAfter = /(?:コメント(?:欄)?(?:に|で)|キーワード(?:は)?|合言葉(?:は)?)\s*[「『"“']([^」』"”'\n]{1,24})[」』"”']/g;
  for (const m of text.matchAll(jaAfter)) push(m[1]);

  /** @type {Array<{ groupKey: string, label: string, aliases: readonly string[] }>} */
  const groups = [];
  const seen = new Set();
  for (const raw of found) {
    const g = expandKeywordGroup(raw);
    if (!g || seen.has(g.groupKey)) continue;
    seen.add(g.groupKey);
    groups.push(g);
    if (groups.length >= CTA_KEYWORDS_MAX) break;
  }
  return groups;
}

/** @param {string} s */
function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 本文が指定語グループに当たるか。英字語は単語境界で見る(別単語の中の一致を避ける)。
 * @param {string} text
 * @param {{ aliases: readonly string[] }} group
 * @returns {boolean}
 */
export function matchesKeywordGroup(text, group) {
  const norm = String(text || '').normalize('NFKC').toLowerCase();
  if (!norm || !group || !Array.isArray(group.aliases)) return false;
  for (const alias of group.aliases) {
    const a = String(alias || '').toLowerCase();
    if (!a) continue;
    if (/^[a-z0-9_-]+$/.test(a)) {
      const re = new RegExp(`(?:^|[^a-z0-9_])${escapeRegExp(a)}(?:$|[^a-z0-9_])`, 'i');
      if (re.test(norm)) return true;
    } else if (a === 'お店' && group.aliases.includes('店')) {
      // 「お店番」などを部分一致で拾わないよう「店」の判定にまとめる。
      continue;
    } else if (a === '店') {
      // 業種や屋号を限定せず、開閉・出入りの動作や人・位置を除く。
      if (/(?:購入|輸入|貸出)店(?![員長主内外頭先番])|(?<![閉開来出入退休廃])店(?![員長主内外頭先番])/u.test(norm)) return true;
    } else if (a === '情報') {
      if (/(?<!個人)情報(?!処理|技術|通信|化)/.test(norm)) return true;
    } else if (a === '詳細') {
      if (/詳細(?!設計)/.test(norm)) return true;
    } else if (a === '京都' ? norm.replace(/東京都/g, '').includes(a) : norm.includes(a)) {
      return true;
    }
  }
  return false;
}

/**
 * 店の場所・住所・店名を聞いているコメントか(ローカルの規則で判定)。
 * 「Kyoto」「京都」など指定語だけを書いたコメントは false にする。
 * @param {unknown} rawText
 * @returns {boolean}
 */
export function isLocationQuestionText(rawText) {
  const text = String(rawText || '').normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (!text) return false;
  const lower = text.toLowerCase();

  // 英語: where is / where's / where are / where can i find / address? / location? / restaurant name?
  // 出身・入手先の "where ... from?" はその質問だけを除く。起点を伴う "from the station" は残す。
  for (const clause of lower.split(/\bwhere\b/).slice(1)) {
    const question = /^(?:'s|\s+(?:is|are|was))\b([^?!.。;]*)/.exec(clause);
    // 「from 😍」「from please」のように後ろに絵文字や添え言葉が付いても出身・入手先の質問として除く。
    if (question && !/\bfrom(?:\s+originally)?(?:\s+(?:please|pls|plz))?[\s,]*(?:\b(?:and|or|but)\b)?[^\p{L}\p{N}]*$/u.test(question[1])) return true;
  }
  if (/\bwhere\s+(?:can\s+i\s+(?:find|get|eat|buy|go)|to\s+(?:find|get|eat|go))\b/.test(lower)) return true;
  if (/\bwhere\s+in\s+(?:japan|kyoto|tokyo|osaka|nara|fukuoka|hokkaido|sapporo|okinawa)\b/.test(lower)) return true;
  if (/\bwhere\s+(?:this|that|it)\b/.test(lower)) return true;
  if (/(?:^|\b)where\s*\?/.test(lower)) return true;
  if (/\b(?:what(?:'s|\s+is)\s+(?:the\s+)?)?(?:address|location)\b/.test(lower) && (/\?/.test(lower) || /\b(?:what|where|share|tell|send|drop|please|pls|plz|is)\b/.test(lower))) return true;
  if (/\b(?:name\s+of\s+(?:this|the)\s+(?:place|shop|store|restaurant|cafe|spot)|(?:place|shop|store|restaurant|cafe)\s+name)\b/.test(lower)) return true;
  if (/\b(?:which|what)\s+(?:place|shop|store|restaurant|cafe|city|area|station|prefecture)\b/.test(lower)) return true;

  // 日本語: どこ / 場所 / 住所 / 店名 / お店の名前 / アクセス / 最寄り駅 を聞いている形
  if (/(?:どこ(?:にある|ですか|でしょうか|かな|だろう|だ[？?]|の(?:お店|店|駅|エリア)|[？?]|$))/.test(text) && !/どこ(?:でも|までも|からでも)/.test(text)) {
    return true;
  }
  if (/(?:場所|住所|店名|お店の名前|店の名前|アクセス|最寄り駅)(?:[はをがも]?\s*(?:どこ|教えて|知りたい|何|なに|[？?])|.{0,12}(?:どこ|教えて|知りたい|[？?]))/.test(text)) return true;
  if (/(?:何という|なんていう|なんて)\s*(?:お店|店)/.test(text)) return true;
  // 「にある」だけで確定すると「何県にあるかは秘密」のような説明も拾ってしまう。
  for (const region of text.matchAll(/(?:どこら(?:へん|辺)|どの(?:辺|へん)|何県|何市)\s*/g)) {
    const rest = text.slice(region.index + region[0].length);
    if (/^(?:ですか|でしょうか|にありますか|\?|$)/.test(rest)) return true;
    if (/^にある(?:の?\s*$|か(?:教えて|知りたい)|[^。!?]{0,12}(?:ですか|でしょうか|\?))/.test(rest)) return true;
  }

  // 中国語: 住所の記載と区別し、疑問形・依頼形だけを拾う。
  if (/(?:在哪[里裡儿兒]|什[么麼]店|(?<![邮郵][箱件]\s*的?\s*)地址(?:是什[么麼])?)\s*(?:呢|吗|嗎)?\s*\?/.test(text)) return true;
  if (/^(?:(?:这|那|這)家店)?(?:在哪[里裡儿兒]|是什[么麼]店|地址是什[么麼])呢?$/.test(text)) return true;
  if (/(?:请问|請問|求|想知道)\s*(?:这家店|這家店)?(?:在哪[里裡儿兒]|的?地址|是什[么麼]店)/.test(text)) return true;

  // 韓国語: 어디예요 / 위치 / 주소 / 가게 이름
  if (/어디(?:예요|에요|인가요|야|죠|지|\s*[？?])/.test(text)) return true;
  if (/(?:위치|주소|가게\s*이름)(?:가|는|좀|\s*알려|\s*[？?])/.test(text)) return true;

  return false;
}

/** @param {any} row @returns {string} */
function commentTextOf(row) {
  if (!row || typeof row !== 'object') return '';
  return String(row.text ?? row.body ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * コメント行から重複なしの人の鍵を作る。匿名・鍵なしの行は別々の人として扱う(混ぜない)。
 * @param {any} row
 * @param {number} index
 * @returns {string}
 */
function authorKeyOf(row, index) {
  const uid = String(row?.userId || row?.channelId || row?.login || '').trim();
  if (uid) return `u:${uid}`;
  const nick = String(row?.nickname || row?.name || '').trim().toLowerCase();
  if (nick && nick !== '名無しさん' && nick !== '匿名') return `n:${nick}`;
  const cid = String(row?.id || '').trim();
  return cid ? `c:${cid}` : `i:${index}`;
}

/** @param {string} text */
function clipSample(text) {
  return text.length > SAMPLE_MAX ? `${safeSlice(text, SAMPLE_MAX)}…` : text;
}

/**
 * 全サービスのライブ・動画・録画コメントの共通集計。
 * @param {readonly any[]} comments
 * @param {{
 *   caption?: unknown,
 *   keywords?: readonly string[],
 *   officialComments?: unknown,
 * }} [opts]
 */
export function tallyCommentIntents(comments, opts = {}) {
  const list = Array.isArray(comments) ? comments : [];
  const officialComments = videoMetricCount(opts.officialComments);

  /** @type {'explicit' | 'caption' | 'none'} */
  let keywordSource = 'none';
  /** @type {Array<{ groupKey: string, label: string, aliases: readonly string[] }>} */
  let groups = [];
  if (Array.isArray(opts.keywords) && opts.keywords.length) {
    const seen = new Set();
    for (const raw of opts.keywords) {
      const g = expandKeywordGroup(raw);
      if (!g || seen.has(g.groupKey)) continue;
      seen.add(g.groupKey);
      groups.push(g);
      if (groups.length >= CTA_KEYWORDS_MAX) break;
    }
    if (groups.length) keywordSource = 'explicit';
  }
  if (!groups.length && opts.caption) {
    groups = extractCtaKeywordsFromCaption(opts.caption);
    if (groups.length) keywordSource = 'caption';
  }

  const allPeople = new Set();
  const locPeople = new Set();
  let readComments = 0;
  let locCount = 0;
  /** @type {string[]} */
  const locSamples = [];

  const kwState = groups.map((g) => ({
    group: g,
    count: 0,
    people: new Set(),
    onlyKeywordPeople: new Set(),
    sample: '',
  }));

  for (let i = 0; i < list.length; i += 1) {
    const row = list[i];
    const text = commentTextOf(row);
    if (!text) continue;
    readComments += 1;
    const person = authorKeyOf(row, i);
    allPeople.add(person);

    const isLoc = isLocationQuestionText(text);
    if (isLoc) {
      locCount += 1;
      locPeople.add(person);
      locSamples.push(text);
    }

    for (const ks of kwState) {
      if (matchesKeywordGroup(text, ks.group)) {
        ks.count += 1;
        ks.people.add(person);
        if (!isLoc) ks.onlyKeywordPeople.add(person);
        ks.sample = text;
      }
    }
  }

  const keywordTallies = kwState.map((ks) => ({
    groupKey: ks.group.groupKey,
    label: ks.group.label,
    aliases: ks.group.aliases,
    count: ks.count,
    people: ks.people.size,
    onlyKeywordPeople: [...ks.people].filter((p) => !locPeople.has(p)).length,
    sample: ks.sample ? clipSample(ks.sample) : '',
  }));

  // 既存の commentTopics.js を共通部品として再利用する
  const topicRes = extractCommentTopics(list, { officialTotal: officialComments });
  const topics = Array.isArray(topicRes?.topics)
    ? topicRes.topics.map((t) => ({ word: t.word, comments: t.comments, people: t.people }))
    : [];
  const topicQuestions = Array.isArray(topicRes?.questions)
    ? topicRes.questions.map((q) => ({ text: q.text, people: q.people }))
    : [];

  const coverageRatio = officialComments != null && officialComments > 0
    ? Math.min(1, readComments / officialComments)
    : null;

  return {
    readComments,
    uniquePeople: allPeople.size,
    officialComments,
    coverageRatio,
    keywordSource,
    keywordTallies,
    locationAsk: {
      count: locCount,
      people: locPeople.size,
      samples: locSamples.slice(-2).reverse().map(clipSample),
    },
    topics,
    topicQuestions,
  };
}
