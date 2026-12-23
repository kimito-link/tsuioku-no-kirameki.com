/**
 * 長いコメントを「要点を残して」読み上げ用に短くする(v0.1.1911・2026-11-06 りんく「読み上げ式の放送では長くなりがち」)。
 *
 * 前は本文上限(既定60字・混雑時30〜50字)で文字の途中から切っていた=質問コメントの一番大事な結び
 * 「〜はどう思いますか」がまるごと消え、「〜時代になっているの」のように言いかけで終わっていた。
 * 長さの上限そのものは変えない(読む時間は増やさない)。切り方だけ変える:
 *   1. 意味の変わらない言い回しを詰める(「のではないかと思います」→「と思います」など)。
 *   2. 最後の文が質問なら、その質問と、その直前の言い分(読点・句点の区切り)を残し、前置きを省く。
 *   3. 質問でなければ、先頭から区切りのよいところまで読む。
 *   4. 区切りが見つからない・残りが短すぎるときは、これまでどおり上限で切る(読む量を減らしすぎない)。
 *      2026-12-23: ただし数・英字の語・絵文字の途中では切らない(cutAtLimit)。
 */

/** 意味を変えずに短くできる言い回し(上限を超えたときだけ使う)。 */
const COMPRESS_RULES = /** @type {const} */ ([
  [/のではないかと思います/g, 'と思います'],
  [/ではないかと思います/g, 'と思います'],
  [/のではないかと思う/g, 'と思う'],
  [/ではないかと思う/g, 'と思う'],
  [/することができ/g, 'でき'],
  [/することが出来/g, '出来'],
  [/、{2,}/g, '、'],
  [/。{2,}/g, '。']
]);

/** 文の終わり(句点・感嘆符・疑問符・改行のあとの区切り)。 */
const SENTENCE_RE = /[^。！？!?\n]+[。！？!?\n]*/g;
/**
 * 読点などの区切り。
 *   2026-12-23: 数字の間のカンマ(「10,000円」「1,234,567人」)は区切りにしない。前は「10,」と「000円」に分かれ、
 *   前を省くと「000円のスパチャ…」、区切りで止めると「…12」と、違う数を読んでいた。
 */
const CLAUSE_RE = /(?:[^、。，,！？!?\n]|(?<=[0-9０-９])[,，](?=[0-9０-９]))+[、。，,！？!?\n]*/g;
/** 質問で終わる文。 */
const QUESTION_RE = /([？?]|(?:か|かな|かね|かも|ますか|ですか|でしょうか|ません?か))[！!。…\s]*$/;

/** @param {string} s */
const len = (s) => Array.from(s).length;
/** @param {string} s @param {number} n */
const head = (s, n) => Array.from(s).slice(0, n).join('');

/**
 * 途中で切ると別の意味に聞こえるひとかたまり。
 *   数: 桁区切りのカンマ・小数点・万/億/兆/千(「12,345人」「3.5倍」「1億2000万円」)。途中で切ると「12」「3」「1億2」と違う数を読む。
 *   英数字の語(「VOICEVOX」「lv348877123」)と、URL を置き換えた「URL省略」(voiceReadingNormalize.js)。
 */
const UNSPLIT_TOKEN_RE =
  /URL省略|(?:[0-9０-９A-Za-zＡ-Ｚａ-ｚ]|(?<=[0-9０-９])[,，.．](?=[0-9０-９])|(?<=[0-9０-９])[万億兆千](?=[0-9０-９]))+(?:(?<=[0-9０-９])[万億兆千])?/g;

/**
 * 区切りが無いときの上限での切り方。上限は超えない。
 *   2026-12-23: 前は上限の文字でそのまま切っていた=「12,345人」が「12」、「10万円」が「10」で終わり、違う数を読んでいた。
 *   切る所が数・英数字の語の途中なら、その語の前まで戻す。絵文字の組(国旗・肌の色・つなぎ文字の家族)も途中で切らない
 *   (コード単位でなく文字で数えるのでサロゲートペアは元から割れない。組は記号を読む設定のときだけ残る)。
 *   戻すと何も残らない(本文の頭から上限を超える1つの数・語)なら、これまでどおり上限で切る(何も読まないよりよい)。
 * @param {string} s
 * @param {number} max
 */
function cutAtLimit(s, max) {
  const chars = Array.from(s);
  if (chars.length <= max) return s;
  let cut = max;
  if (typeof Intl === 'object' && typeof Intl.Segmenter === 'function') {
    let at = 0;
    let lastFit = 0;
    for (const g of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s)) {
      at += len(g.segment);
      if (at > max) break;
      lastFit = at;
    }
    if (lastFit > 0) cut = lastFit;
  }
  let pos = -1;
  for (const m of s.matchAll(UNSPLIT_TOKEN_RE)) {
    const start = len(s.slice(0, m.index));
    const end = start + len(m[0]);
    if (start >= cut) break;
    if (end > cut) {
      pos = start;
      break;
    }
  }
  const out = (pos >= 0 ? head(s, pos) : head(s, cut)).replace(/[\s、，,。]+$/, '');
  return out || head(s, cut);
}

/** @param {string} text */
export function compressVoicePhrases(text) {
  let out = String(text || '');
  for (const [re, to] of COMPRESS_RULES) out = out.replace(re, to);
  return out;
}

/**
 * @param {string} s
 * @param {RegExp} re
 * @returns {string[]}
 */
function splitBy(s, re) {
  return (s.match(re) || []).map((x) => x.trim()).filter(Boolean);
}

/** 末尾の読点・句点を落とす(つなぎ直す前)。 @param {string} s */
const stripTail = (s) => s.replace(/[、，,。\s]+$/, '');

/**
 * @param {string} text normalizeVoiceReadingBody 済みの本文
 * @param {number} limit 文字数の上限(1以上)
 * @returns {string} 上限以内の文字列
 */
export function shortenLongCommentForVoice(text, limit) {
  const src = String(text || '').trim();
  const max = Number.isFinite(Number(limit)) && Number(limit) >= 1 ? Math.floor(Number(limit)) : 60;
  if (len(src) <= max) return src;

  const compact = compressVoicePhrases(src).trim();
  if (len(compact) <= max) return compact;

  const sentences = splitBy(compact, SENTENCE_RE);
  const last = sentences[sentences.length - 1] || '';

  // 質問で終わる: 質問 + 直前の言い分(後ろから区切りごとに足せるだけ)。
  if (sentences.length >= 2 && QUESTION_RE.test(last) && len(last) <= Math.floor(max * 0.7)) {
    const budget = max - len(last) - 1; // つなぎの「、」の分
    const clauses = splitBy(sentences.slice(0, -1).join(''), CLAUSE_RE);
    /** @type {string[]} */
    const picked = [];
    let used = 0;
    for (let i = clauses.length - 1; i >= 0; i--) {
      const c = stripTail(clauses[i]);
      const add = len(c) + (picked.length ? 1 : 0);
      if (!c || used + add > budget) break;
      picked.unshift(c);
      used += add;
    }
    if (picked.length) return `${picked.join('、')}、${last}`;
    return last;
  }

  // 質問でない: 先頭から区切りのよいところまで。
  const clauses = splitBy(compact, CLAUSE_RE);
  let out = '';
  for (const c of clauses) {
    if (len(out) + len(c) > max) break;
    out += c;
  }
  out = stripTail(out);
  // 区切りで切ると半分も読めないなら、これまでどおり上限で切る。
  if (len(out) < Math.ceil(max * 0.5)) return cutAtLimit(compact, max);
  return out;
}
