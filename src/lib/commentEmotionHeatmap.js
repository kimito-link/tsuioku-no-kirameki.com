// commentEmotionHeatmap.js — コメントの文字だけで気持ちの温度と種類を決める(純関数)。
// v0.1.2278: 会場の吹き出し・空気帯・横の欄の凡例に使う。
//   ★外の AI にも通信にも出さない。決まった言葉と絵文字を数えるだけ。分からなければ「ふつう」。
//   スコアは -1.0(きつい・青)〜 +1.0(応援・赤)。前向きときついの両方があるときは「ふつう」。

/**
 * 気持ちの温度の目盛り(2026-12-08 りんく決定: 赤=ポジティブ・灰=どちらでもない・青=ネガティブ)。
 * スコア +0.82(応援)で赤・0(ふつう)で灰・-0.88(きつい)で青。0 から離れるほど濃くなる=熱いほど赤く、冷えるほど青く。
 * 両端より外(応援の言葉が重なった・きつい言葉が重なった)は端の色のまま。
 * 虹(橙・黄・緑・水色)は使わない(緑が一番多く出て全体の赤青が読めなかった・赤緑の見分けにくさ)。
 * 色を変えるときはこの表だけを直す。どの色も暗い背景で見える明るさにしている。
 */
import { getMoodPrefs } from './moodPrefs.js';
import { activeEmotionKindOverride, onEmotionColorOverrideChange } from './emotionColorOverride.js';
import { AS_WRITTEN, EMOTION_CUES as CUES } from './emotionLexicon.js';
const TEMPERATURE_TABLE = Object.freeze([
  Object.freeze({ score: 0.82, name: '赤', hex: '#f2545b' }),
  Object.freeze({ score: 0.41, name: '薄い赤', hex: '#ef8589' }),
  Object.freeze({ score: 0, name: '灰', hex: '#a3acb8' }),
  Object.freeze({ score: -0.44, name: '薄い青', hex: '#7ea8f5' }),
  Object.freeze({ score: -0.88, name: '青', hex: '#4c8dff' }),
]);

/** @param {string} hex @returns {[number, number, number]} */
function hexToRgb(hex) {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

/** @param {number} r @param {number} g @param {number} b @returns {string} */
function rgbToHex(r, g, b) {
  /** @param {number} v */
  const to = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

/** WCAG の相対輝度。 @param {number} r @param {number} g @param {number} b */
function relativeLuminance(r, g, b) {
  /** @param {number} v */
  const ch = (v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}

/** 明るい色の上に置く印の文字色 #3a2a10 の相対輝度。 */
const INK_LUMINANCE = relativeLuminance(0x3a, 0x2a, 0x10);

/**
 * @param {unknown} score
 * @returns {{ color: string, light: boolean }}
 */
export function scoreToHeatColor(score) {
  const n = typeof score === 'number' && Number.isFinite(score) ? score : 0;
  const clamped = Math.max(-1, Math.min(1, n));
  const pos = (1 - clamped) / 2;

  let a = STOPS[0];
  let b = STOPS[STOPS.length - 1];
  for (let i = 0; i < STOPS.length - 1; i++) {
    if (pos >= STOPS[i].pos && pos <= STOPS[i + 1].pos) {
      a = STOPS[i];
      b = STOPS[i + 1];
      break;
    }
  }
  const span = b.pos - a.pos;
  const t = span === 0 ? 0 : (pos - a.pos) / span;
  const [ar, ag, ab] = hexToRgb(a.hex);
  const [br, bg, bb] = hexToRgb(b.hex);
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  const color = rgbToHex(r, g, bl);
  // light = 印の文字を白でなく濃い茶(#3a2a10)にする色。WCAG のコントラスト比が高い方を選ぶ。
  const lum = relativeLuminance(r, g, bl);
  const vsWhite = 1.05 / (lum + 0.05);
  const vsInk = (lum + 0.05) / (INK_LUMINANCE + 0.05);
  return { color, light: vsInk >= vsWhite };
}

export const EMOTION_KINDS = Object.freeze([
  'cheer', 'moved', 'wow', 'fun', 'plain', 'sad', 'ask', 'harsh',
]);

/** @type {Record<string, { icon: string, label: string, baseScore: number, legacySentiment: 'positive'|'neutral'|'negative' }>} */
const META = {
  cheer: { icon: '♡', label: '応援', baseScore: 0.82, legacySentiment: 'positive' },
  moved: { icon: '♡', label: '感動', baseScore: 0.64, legacySentiment: 'positive' },
  wow: { icon: '✦', label: '驚き', baseScore: 0.56, legacySentiment: 'positive' },
  fun: { icon: '♪', label: '楽しい', baseScore: 0.34, legacySentiment: 'positive' },
  plain: { icon: '・', label: 'ふつう', baseScore: 0.0, legacySentiment: 'neutral' },
  sad: { icon: '▽', label: '少し気になる', baseScore: -0.32, legacySentiment: 'negative' },
  // 疑問はマイナスに数えない(質問は配信にとって良いことも多い・2026-12-08 会議)
  ask: { icon: '?', label: '疑問', baseScore: 0, legacySentiment: 'neutral' },
  harsh: { icon: '!', label: 'きつい', baseScore: -0.88, legacySentiment: 'negative' },
};

/** 温度順の比較は全画面で共用。未知の種類は従来どおり「ふつう」。
 * @param {unknown} a @param {unknown} b @returns {number}
 */
export function compareEmotionWarmFirst(a, b) {
  // 本文の強弱がある吹き出しは実スコア、集計・凡例は種類の基準温度を使う。
  const score = (/** @type {unknown} */ value) => {
    const emotion = /** @type {{ kind?: unknown, score?: unknown } | null} */ (value);
    return emotion && typeof emotion === 'object' && typeof emotion.score === 'number' && Number.isFinite(emotion.score)
      ? emotion.score : emotionMetaOf(emotion && typeof emotion === 'object' ? emotion.kind : value).baseScore;
  };
  return score(b) - score(a);
}

/** 帯・凡例の左→右（熱い→冷たい）。種類や基準温度の変更も温度表から反映する。 */
export const EMOTION_WARM_FIRST = Object.freeze([...EMOTION_KINDS].sort(compareEmotionWarmFirst));

/** 温度表を、スコア→色の連続した目盛りに直したもの(赤の端 pos 0 → 青の端 pos 1)。 */
const STOPS = (() => {
  const warmFirst = TEMPERATURE_TABLE
    .map((row) => ({ pos: Math.round(((1 - row.score) / 2) * 1000) / 1000, hex: row.hex }))
    .sort((x, y) => x.pos - y.pos);
  return [{ pos: 0, hex: warmFirst[0].hex }, ...warmFirst, { pos: 1, hex: warmFirst[warmFirst.length - 1].hex }];
})();

/** パターンはモジュールで1回だけ作る。コメントのたびに new RegExp しない。 */
const CUE_EXEC = Object.freeze(Object.fromEntries(
  Object.entries(CUES).map(([kind, pats]) => [
    kind,
    pats.map((p) => new RegExp(p.source, p.flags.includes('g') ? p.flags : `${p.flags}g`)),
  ]),
));

/** 読みを揃えた本文には、読みを揃えたパターンで当たる（かっこい は っ を落とした かこい にも当たる）。 */
const CUE_EXEC_FOLDED = Object.freeze(Object.fromEntries(
  Object.entries(CUE_EXEC).map(([kind, regs]) => [
    kind,
    regs.map((re) => {
      if (AS_WRITTEN.has(re.source)) return null;
      const src = foldReading(re.source);
      // えっ を え まで潰すと、えー微妙 の「え」まで驚きになる。2文字未満には潰さない。
      const kana = src.replace(/[^ぁ-ん]/g, '');
      if (src === re.source || kana.length < 2) return re;
      return new RegExp(src, re.flags);
    }),
  ]),
));

// Substantive ask cues (anything beyond '?' / 'ない?')
const SUBSTANTIVE_ASK = [
  /どうして/, /なぜ/, /なんで/, /でしょうか/, /のかな/,
  /分かりにく/, /わかりにく/, /聞き取りにく/, /聞きにく/, /聞こえにく/,
];

/**
 * 照合用の読み。全角半角は NFKC、カナはひらがな、小書きは大きく、長音と促音は落とす。
 * 同じ仮名が3つ以上続いたら1つにする（きたあああ、きしょおお）。
 * @param {string} text
 * @returns {string}
 */
function foldReading(text) {
  const nfkc = String(text).normalize('NFKC').toLowerCase();
  const hira = nfkc.replace(/[ァ-ヶ]/g, (ch) => {
    const c = ch.charCodeAt(0);
    return c >= 0x30a1 && c <= 0x30f6 ? String.fromCharCode(c - 0x60) : ch;
  });
  return hira
    .replace(/[ぁぃぅぇぉ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 1))
    .replace(/[っー〜～]/g, '')
    .replace(/([ぁ-ん])\1{2,}/g, '$1');
}

/**
 * 短い語が別の語の一部なら数えない。
 * @param {string} stem @param {string} after @param {string} before
 * @returns {boolean}
 */
function boundaryBlocks(stem, after, before) {
  if (stem === 'きも' && after.startsWith('ち') && !after.startsWith('ちわる')) return true;
  if (stem === 'ごみ' && /^(のひ|の日|しゅう|収集|週)/.test(after)) return true;
  if (stem === '神' && /^[社奈経話道秘戸]/.test(after)) return true;
  if ((stem === 'へた' || stem === '下手') && /^(したら|すると|すりゃ)/.test(after)) return true;
  if ((stem === 'ばか' || stem === '馬鹿') && after.startsWith('うれ')) return true;
  if ((stem === 'あほ' || stem === 'アホ') && after.startsWith('げ')) return true;
  if (stem === 'でぶ' && (after.startsWith('ゅ') || after.startsWith('ー'))) return true;
  if (stem === 'きた' && (before.endsWith('飽') || before.endsWith('あ'))) return true;
  if ((stem === 'すき' || stem === '好き') && after.startsWith('な') && !after.startsWith('なん')) return true;
  if (stem === '888' && (after.startsWith('人') || before.endsWith('者'))) return true;
  if (stem === 'くそ' && before.endsWith('手')) return true;
  // 「サブスク」の「ぶす」は悪口ではない（ブス単体は青のまま）
  if (stem === 'ぶす' && before.endsWith('さ')) return true;
  return false;
}

/**
 * 「くない」「じゃない」で裏返す。疑問の「すごくない？」は裏返さない。
 * 「つまらない」の語尾の「ない」だけでは裏返さない。
 * @param {string} stemRaw @param {string} afterRaw
 * @returns {boolean}
 */
function negationFlips(stemRaw, afterRaw) {
  const tail = foldReading(`${String(stemRaw).slice(-1)}${afterRaw}`).slice(0, 8);
  const clipped = tail.replace(/(?:くない|じゃない)[?？か]/g, '');
  return clipped.includes('くない') || clipped.includes('じゃない');
}

/**
 * @param {RegExp} re @param {RegExp|null} foldRe 読みを揃えた本文に当てる形(null=書いてあるとおりだけ) @param {string} text @param {string} folded
 * @returns {'same' | 'flip' | 'miss'}
 */
function cueEffect(re, foldRe, text, folded) {
  const passes = folded === text || !foldRe ? 1 : 2;
  for (let s = 0; s < passes; s += 1) {
    const src = s === 0 ? text : folded;
    const reg = s === 0 || !foldRe ? re : foldRe;
    reg.lastIndex = 0;
    let match = reg.exec(src);
    while (match) {
      if (match[0].length === 0) {
        reg.lastIndex += 1;
        match = reg.exec(src);
        continue;
      }
      const after = src.slice(match.index + match[0].length, match.index + match[0].length + 8);
      const before = src.slice(Math.max(0, match.index - 1), match.index);
      const stem = foldReading(match[0]);
      if (!boundaryBlocks(stem, foldReading(after), foldReading(before))) {
        return negationFlips(match[0], after) ? 'flip' : 'same';
      }
      match = reg.exec(src);
    }
  }
  return 'miss';
}

/**
 * 種類ごとのヒット。否定は反対側の種類に数える。
 * @param {string} text
 * @returns {Record<string, number>}
 */
function tallyCueHits(text) {
  const folded = foldReading(text);
  /** @type {Record<string, number>} */
  const found = { cheer: 0, moved: 0, wow: 0, fun: 0, sad: 0, ask: 0, harsh: 0 };
  for (let k = 0; k < EMOTION_KINDS.length; k += 1) {
    const kind = EMOTION_KINDS[k];
    const regs = CUE_EXEC[kind];
    const foldRegs = CUE_EXEC_FOLDED[kind];
    if (!regs) continue;
    for (let i = 0; i < regs.length; i += 1) {
      const effect = cueEffect(regs[i], foldRegs[i], text, folded);
      if (effect === 'miss') continue;
      if (effect === 'flip' && kind !== 'ask') {
        found[kind === 'sad' || kind === 'harsh' ? 'cheer' : 'harsh'] += 1;
      } else {
        found[kind] += 1;
      }
    }
  }
  return found;
}

/**
 * @typedef {{ kind: string, score: number, color: string, icon: string, label: string, light: boolean, legacySentiment: 'positive'|'neutral'|'negative' }} CommentEmotion
 * @param {string} kind
 * @param {number} score
 * @returns {CommentEmotion}
 */
function makeResult(kind, score) {
  const meta = META[kind];
  // ★色は「気持ちの種類」だけで決める(正本は emotionColorOf)。score は並び順・平均にだけ使う。
  //   以前は score から色を作っていたため、「えっ すごい」(驚き・点数高め)が感動の色になり、
  //   帯・凡例(種類の色)と吹き出しの色がずれた(2026-12-05 ツイキャス実ページで確認)。
  const { color, light } = emotionColorOf(kind);
  return {
    kind,
    score,
    color,
    icon: meta.icon,
    label: meta.label,
    light,
    legacySentiment: meta.legacySentiment,
  };
}

/** 相手を傷つける言葉。ほめ・驚きの語が混ざっていても打ち消さない。 */
const ABUSE = /(?:死|(?<!彼)氏)ね(?![るなばま])|消えろ|(?<![おこごそとどのほぼもよろ])うぜ[えぇ]|(?:きもい|キモい|キモイ|うざい|ウザい|ウザイ)(?!くらい|ぐらい|ほど)/;

/** @type {Map<string, CommentEmotion>} */
const _emotionClassifyCache = new Map();
onEmotionColorOverrideChange(() => {
  _emotionClassifyCache.clear();
  if (_reportEmotionMemo) _reportEmotionMemo.clear();
});
const _EMOTION_CACHE_MAX = 4000;

/**
 * 分析レポート1回分の「本文 → 気持ち」の控え。レポートは同じ本文を章ごと(空気の帯・時間帯・応援の声・応援者・気持ちの流れ)に
 * 何度も分類する。上の控えは 4,000 件で空にするので、本文の種類が多い配信では章が変わるたびに全部分類し直していた。
 * レポートを作っている間だけ持ち、作り終えたら捨てる(常に開いている画面の記憶は増やさない)。中身は分類の答えと同じ。
 * @type {Map<string, CommentEmotion> | null}
 */
let _reportEmotionMemo = null;
let _reportEmotionMemoOpen = 0;
/** 1回のレポートで覚える本文の上限(これを超えた本文は今までどおり毎回分類する) */
export const REPORT_EMOTION_MEMO_MAX = 300_000;

/**
 * 分析レポートを作り始めるときに開き、返った関数で閉じる。重ねて開いてもよい(全部閉じたら捨てる)。
 * @returns {() => void}
 */
export function openReportEmotionMemo() {
  _reportEmotionMemoOpen += 1;
  if (!_reportEmotionMemo) _reportEmotionMemo = new Map();
  let closed = false;
  return () => {
    if (closed) return;
    closed = true;
    _reportEmotionMemoOpen = Math.max(0, _reportEmotionMemoOpen - 1);
    if (_reportEmotionMemoOpen === 0) _reportEmotionMemo = null;
  };
}

/** @type {Map<string, readonly string[]>} */
const _cueKindsCache = new Map();
/** @type {Map<string, boolean>} */
const _harshTokenCache = new Map();

/**
 * @param {unknown} text
 * @returns {CommentEmotion}
 */
export function classifyCommentEmotion(text) {
  const memo = _reportEmotionMemo;
  if (!memo) return classifyCommentEmotionOnce(text);
  let rawKey;
  try {
    rawKey = String(text ?? '');
  } catch {
    return classifyCommentEmotionOnce(text);
  }
  const hit = memo.get(rawKey);
  if (hit) return hit;
  const res = classifyCommentEmotionOnce(text);
  if (memo.size < REPORT_EMOTION_MEMO_MAX) memo.set(rawKey, res);
  return res;
}

/**
 * @param {unknown} text
 * @returns {CommentEmotion}
 */
function classifyCommentEmotionOnce(text) {
  try {
    const rawKey = String(text ?? '');
    const cached = _emotionClassifyCache.get(rawKey);
    if (cached) return cached;

    const normalized = rawKey.normalize('NFKC').trim();
    if (!normalized) {
      const res = Object.freeze(makeResult('plain', 0));
      if (_emotionClassifyCache.size >= _EMOTION_CACHE_MAX) _emotionClassifyCache.clear();
      _emotionClassifyCache.set(rawKey, res);
      return res;
    }

    const stripped = normalized
      .replace(/下手(?:したら|すると|すりゃ)/g, '')
      .replace(/馬鹿(?:売れ|みたいに|うま|ウマ)|バカ(?:売れ|みたいに|うま|ウマ)|ばか(?:売れ|うま)/g, '')
      .replace(/アホ毛|あほ毛/g, '');

    if (!stripped.trim()) {
      const res = Object.freeze(makeResult('plain', 0));
      if (_emotionClassifyCache.size >= _EMOTION_CACHE_MAX) _emotionClassifyCache.clear();
      _emotionClassifyCache.set(rawKey, res);
      return res;
    }

    const hits = tallyCueHits(stripped);

    const totalWarmHits = hits.cheer + hits.moved + hits.wow + hits.fun;
    const hasWarm = totalWarmHits > 0;
    const hasHarsh = hits.harsh > 0;
    const hasSad = hits.sad > 0;
    const hasAsk = hits.ask > 0;

    let kind = 'plain';

    if (!hasWarm && !hasHarsh && !hasSad && !hasAsk) {
      kind = 'plain';
    } else if (hasHarsh) {
      // Warm + harsh is a conflict; harsh with only ask (or alone / with sad) is harsh.
      // 「マジ死ね」のような暴言は、ほめ・驚きの語が混ざっていても harsh のまま。
      kind = hasWarm && !ABUSE.test(stripped) ? 'plain' : 'harsh';
    } else if (
      hits.wow > 0 && hasAsk && !hasSad &&
      !SUBSTANTIVE_ASK.some((re) => re.test(stripped))
    ) {
      // wow together with only '?' / 'ない?'
      kind = 'wow';
    } else if (hasWarm && hasSad) {
      kind = 'plain';
    } else if (hasWarm) {
      if (/ありがと|感謝|応援/.test(stripped)) {
        kind = 'cheer';
      } else {
        const order = ['cheer', 'moved', 'wow', 'fun'];
        let best = 'cheer';
        let bestHits = -1;
        for (const k of order) {
          if (hits[k] > bestHits) {
            bestHits = hits[k];
            best = k;
          }
        }
        kind = best;
      }
    } else if (hasAsk && hasSad) {
      kind = 'ask';
    } else if (hasAsk) {
      kind = 'ask';
    } else if (hasSad) {
      kind = 'sad';
    }

    const forced = activeEmotionKindOverride(rawKey.trim());
    if (forced === 'cheer' || forced === 'plain' || forced === 'harsh') {
      const forcedScore = forced === 'plain' ? 0 : META[forced].baseScore;
      const forcedRes = Object.freeze(makeResult(forced, forcedScore));
      if (_emotionClassifyCache.size >= _EMOTION_CACHE_MAX) _emotionClassifyCache.clear();
      _emotionClassifyCache.set(rawKey, forcedRes);
      return forcedRes;
    }

    if (kind === 'plain') {
      const res = Object.freeze(makeResult('plain', 0));
      if (_emotionClassifyCache.size >= _EMOTION_CACHE_MAX) _emotionClassifyCache.clear();
      _emotionClassifyCache.set(rawKey, res);
      return res;
    }

    let score = META[kind].baseScore;
    if (kind === 'cheer' || kind === 'moved' || kind === 'wow' || kind === 'fun') {
      score += Math.min(0.18, Math.max(0, totalWarmHits - 1) * 0.08);
    } else if (kind === 'harsh') {
      score -= Math.min(0.12, Math.max(0, hits.harsh - 1) * 0.06);
    }
    score = Math.max(-1, Math.min(1, score));
    score = Math.round(score * 100) / 100;
    if (score === 0) score = 0; // avoid -0
    const res = Object.freeze(makeResult(kind, score));
    if (_emotionClassifyCache.size >= _EMOTION_CACHE_MAX) _emotionClassifyCache.clear();
    _emotionClassifyCache.set(rawKey, res);
    return res;
  } catch {
    return makeResult('plain', 0);
  }
}

/**
 * @typedef {{
 *   total: number,
 *   counts: { cheer: number, moved: number, wow: number, fun: number, plain: number, sad: number, ask: number, harsh: number },
 *   warmCount: number, coolCount: number, harshCount: number,
 *   averageScore: number, summaryLabel: string
 * }} VenueMoodSummary
 * @param {unknown} items
 * @returns {VenueMoodSummary}
 */
/**
 * 気持ちの一言（恐れの言葉を使わない・既存の件数閾値）。
 * 1件のきついコメントでは上書きしない。4件未満では揺らさない。
 * @param {{ total: number, harshCount: number, warmCount: number, askCount: number, sadCount: number }} s
 * @returns {string}
 */
export function pickMoodVerdict(s) {
  const total = Number(s?.total) || 0;
  if (total <= 0) return 'まだコメントなし';
  if (total < 4) return '落ち着いている';
  const harsh = Number(s.harshCount) || 0;
  const warm = Number(s.warmCount) || 0;
  const ask = Number(s.askCount) || 0;
  const sad = Number(s.sadCount) || 0;
  if (harsh / total >= 0.25) return '気になる声が多め';
  if (warm / total >= 0.5) return '前向きが多め';
  if (ask / total >= 0.25 || (ask + sad) / total >= 0.4) return '質問が多め';
  return '落ち着いている';
}

/** マーケのキーワード棒（ふつうは言葉ヒットなしなので含めない）。 */
export const KEYWORD_BAR_KINDS = Object.freeze([
  Object.freeze({ id: 'cheer', label: '応援の言葉' }),
  Object.freeze({ id: 'moved', label: '感動の言葉' }),
  Object.freeze({ id: 'wow', label: '驚きの言葉' }),
  Object.freeze({ id: 'fun', label: '楽しさの言葉' }),
  Object.freeze({ id: 'sad', label: '気になる言葉' }),
  Object.freeze({ id: 'ask', label: '疑問の言葉' }),
  Object.freeze({ id: 'harsh', label: 'きつい言葉' }),
]);

/**
 * 本文が当たった既存辞書の種類（ヒット数ではなく、種類の有無）。
 * @param {unknown} text
 * @returns {string[]}
 */
export function cueKindsInText(text) {
  const rawKey = String(text ?? '');
  const cached = _cueKindsCache.get(rawKey);
  if (cached) return [...cached];
  const src = rawKey.normalize('NFKC');
  if (!src.trim()) {
    if (_cueKindsCache.size >= _EMOTION_CACHE_MAX) _cueKindsCache.clear();
    _cueKindsCache.set(rawKey, Object.freeze([]));
    return [];
  }
  const hits = tallyCueHits(src);
  /** @type {string[]} */
  const out = [];
  for (const id of KEYWORD_BAR_KINDS) {
    if (hits[id.id] > 0) out.push(id.id);
  }
  if (_cueKindsCache.size >= _EMOTION_CACHE_MAX) _cueKindsCache.clear();
  _cueKindsCache.set(rawKey, Object.freeze([...out]));
  return out;
}

/**
 * 話題の見出しに使ってはいけないきつい辞書の語か。
 * @param {unknown} token
 * @returns {boolean}
 */
export function isHarshTopicToken(token) {
  const raw = String(token ?? '');
  const hit = _harshTokenCache.get(raw);
  if (hit !== undefined) return hit;
  const w = raw.normalize('NFKC').trim();
  const harsh = w !== '' && tallyCueHits(w).harsh > 0;
  if (_harshTokenCache.size >= _EMOTION_CACHE_MAX) _harshTokenCache.clear();
  _harshTokenCache.set(raw, harsh);
  return harsh;
}

/** @type {WeakMap<unknown[], { len: number, first: unknown, last: unknown, counts: { cheer: number, moved: number, wow: number, fun: number, plain: number, sad: number, ask: number, harsh: number }, total: number, scoreSum: number }>} */
const _moodSummaryArrCache = new WeakMap();

/**
 * @param {Array<{ kind?: string, score?: number }> | unknown} items
 */
export function summarizeVenueMood(items) {
  const counts = { cheer: 0, moved: 0, wow: 0, fun: 0, plain: 0, sad: 0, ask: 0, harsh: 0 };
  try {
    const list = Array.isArray(items) ? items : [];
    let total = 0;
    let scoreSum = 0;
    let startIdx = 0;
    const prev = Array.isArray(items) ? _moodSummaryArrCache.get(items) : undefined;
    if (
      prev &&
      list.length >= prev.len &&
      (prev.len === 0 || (list[0] === prev.first && list[prev.len - 1] === prev.last))
    ) {
      counts.cheer = prev.counts.cheer;
      counts.moved = prev.counts.moved;
      counts.wow = prev.counts.wow;
      counts.fun = prev.counts.fun;
      counts.plain = prev.counts.plain;
      counts.sad = prev.counts.sad;
      counts.ask = prev.counts.ask;
      counts.harsh = prev.counts.harsh;
      total = prev.total;
      scoreSum = prev.scoreSum;
      startIdx = prev.len;
    }
    for (let i = startIdx; i < list.length; i += 1) {
      const item = list[i];
      if (!item || typeof item !== 'object') continue;
      const kindKey = String(/** @type {any} */ (item).kind || '');
      if (!Object.prototype.hasOwnProperty.call(counts, kindKey)) continue;
      counts[/** @type {keyof typeof counts} */ (kindKey)] += 1;
      total += 1;
      if (typeof item.score === 'number' && Number.isFinite(item.score)) {
        scoreSum += item.score;
      }
    }
    if (Array.isArray(items)) {
      _moodSummaryArrCache.set(items, {
        len: list.length,
        first: list.length ? list[0] : undefined,
        last: list.length ? list[list.length - 1] : undefined,
        counts: { ...counts },
        total,
        scoreSum,
      });
    }
    const warmCount = counts.cheer + counts.moved + counts.wow + counts.fun;
    const coolCount = counts.sad + counts.ask + counts.harsh;
    const harshCount = counts.harsh;
    const averageScore = total === 0 ? 0 : Math.round((scoreSum / total) * 100) / 100;

    const askCount = counts.ask;
    const sadCount = counts.sad;
    const summaryLabel = pickMoodVerdict({ total, harshCount, warmCount, askCount, sadCount });

    return { total, counts, warmCount, coolCount, harshCount, averageScore, summaryLabel };
  } catch {
    return {
      total: 0,
      counts,
      warmCount: 0,
      coolCount: 0,
      harshCount: 0,
      averageScore: 0,
      summaryLabel: 'まだコメントなし',
    };
  }
}

/** 場の温度の「ならし」。少ない件数で針が端まで振れないよう、分母にこの件数を足す。 */
export const MOOD_TEMPERATURE_DAMP = 3;

/**
 * 場の温度(-1 青=ネガティブ 〜 0 灰 〜 +1 赤=ポジティブ)。全画面の「全体の赤・青」はこれだけを使う。
 * ふつう・疑問(基準 0)は分母に入れない=中立の声が多くても赤青は薄まらない。
 * @param {Partial<Record<string, number>> | null | undefined} counts 種類ごとの件数
 * @param {{ lightNegative?: boolean }} [opts] lightNegative=false なら軽い辛口(sad)をネガティブに数えない(省略時は設定 moodPrefs)
 * @returns {{ temp: number, opinionated: number }}
 */
export function moodTemperature(counts, opts = {}) {
  let sum = 0;
  let n = 0;
  if (counts && typeof counts === 'object') {
    for (const k of EMOTION_KINDS) {
      const c = Math.max(0, Number(counts[k]) || 0);
      if (!c) continue;
      if (k === 'sad' && !(opts.lightNegative ?? getMoodPrefs().lightNegative)) continue;
      const base = META[k].baseScore;
      if (base === 0) continue;
      sum += c * base;
      n += c;
    }
  }
  if (n === 0) return { temp: 0, opinionated: 0 };
  const temp = Math.max(-1, Math.min(1, sum / (n + MOOD_TEMPERATURE_DAMP)));
  return { temp: Math.round(temp * 100) / 100 || 0, opinionated: n };
}

/**
 * 場の温度の一言(赤=ポジティブ・青=ネガティブの言葉で)。
 * @param {number} temp
 */
export function moodTemperatureLabel(temp) {
  const t = Number(temp) || 0;
  if (t >= 0.45) return 'ポジティブ';
  if (t >= 0.15) return 'ややポジティブ';
  if (t <= -0.45) return 'ネガティブ';
  if (t <= -0.15) return 'ややネガティブ';
  return 'どちらでもない';
}

/** 凡例・空気帯で使う 1 本のグラデーション(承認モック v2 と同じ停止位置)。 */
export const EMOTION_SCALE_CSS = `linear-gradient(90deg, ${STOPS.map((s) => `${s.hex} ${s.pos * 100}%`).join(', ')})`;

/** 場の空気の温度計(左=青=ネガティブ・右=赤=ポジティブ)。EMOTION_SCALE_CSS の左右を入れ替えたもの。 */
export const MOOD_THERMO_CSS = `linear-gradient(90deg, ${[...STOPS].reverse().map((s) => `${s.hex} ${Math.round((1 - s.pos) * 1000) / 10}%`).join(', ')})`;

/** 横の欄の凡例バーに出す 5 つの目印。 */
export const EMOTION_LEGEND_ANCHORS = Object.freeze([
  Object.freeze({ kind: 'cheer', pos: '0%' }),
  Object.freeze({ kind: 'fun', pos: '33%' }),
  Object.freeze({ kind: 'plain', pos: '50%' }),
  Object.freeze({ kind: 'sad', pos: '66%' }),
  Object.freeze({ kind: 'harsh', pos: '100%' }),
]);

/** @param {unknown} value @returns {boolean} */
export function isHeatColor(value) {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
}

/**
 * 種類の表示(印・日本語・基準の色)。未知の kind はふつう。
 * @param {unknown} kind
 * @returns {{ kind: string, icon: string, label: string, baseScore: number, legacySentiment: 'positive'|'neutral'|'negative' }}
 */
export function emotionMetaOf(kind) {
  const k = typeof kind === 'string' && Object.prototype.hasOwnProperty.call(META, kind) ? kind : 'plain';
  return { kind: k, ...META[k] };
}

/** 気持ちの色の唯一の正本。吹き出し・席・帯・凡例・マーケの図はすべてここを通す。
 * 同じ種類なら本文の強弱に関係なく同じ色(色で種類が読めることを保証する)。
 * 色そのものを変えるときは TEMPERATURE_TABLE だけを直す。
 * @param {unknown} kind
 * @returns {{ color: string, light: boolean }}
 */
export function emotionColorOf(kind) {
  return scoreToHeatColor(emotionMetaOf(kind).baseScore);
}

/** 灰（ふつう・疑問・未判定）の行に付ける見た目だけの印。赤・青には付けない。 */
export const EMOTION_COMPACT_CLASS = 'nl-emotion-compact';

/**
 * 表示を1行に畳むか。判定・辞書は変えない。種類の基準温度が 0（灰）か、種類が無いときだけ true。
 * @param {unknown} emotionOrKind CommentEmotion か kind 文字列
 * @returns {boolean}
 */
export function isGrayEmotionDisplay(emotionOrKind) {
  const kind = emotionOrKind && typeof emotionOrKind === 'object'
    ? /** @type {{ kind?: unknown }} */ (emotionOrKind).kind
    : emotionOrKind;
  if (typeof kind !== 'string' || !kind) return true;
  return emotionMetaOf(kind).baseScore === 0;
}

/** 4系列の感情曲線を、既存の8種類へ対応付ける（判定・集計は変えない）。 */
export const SENTIMENT_EMOTION_KIND = Object.freeze({
  positive: 'cheer', negative: 'harsh', surprise: 'wow', confusion: 'ask',
});

/**
 * 横の欄に出す凡例の内側 HTML(呼び出し側が枠に入れる。ユーザーの文字は入れない)。
 * @returns {string}
 */
export function emotionHeatmapLegendInnerHtml() {
  const anchors = EMOTION_LEGEND_ANCHORS.map((a) => {
    const m = emotionMetaOf(a.kind);
    const { color, light } = emotionColorOf(a.kind);
    const ink = light ? ' color:#3a2a10;' : '';
    return `<span class="nl-emotion-legend__anch"><span class="nl-emotion-legend__ico" style="background:${color};${ink}">${m.icon}</span>${m.label}</span>`;
  }).join('');
  return (
    `<div class="nl-emotion-legend__head"><strong>気持ちの色</strong><span>このPCの中だけ</span></div>` +
    `<div class="nl-emotion-legend__bar" style="background:${EMOTION_SCALE_CSS}" role="img" aria-label="ポジティブの赤から、灰を通って、ネガティブの青までの帯"></div>` +
    `<div class="nl-emotion-legend__ends"><span>ポジティブ（赤）</span><span>ネガティブ（青）</span></div>` +
    `<div class="nl-emotion-legend__anchors">${anchors}</div>` +
    `<p class="nl-emotion-legend__note">赤いほどポジティブ、青いほどネガティブ、灰はどちらでもない声です。席の枠と薄い塗りは、その帯のどこにいるかを示します。</p>`
  );
}

const GIFT_AUTO_TEXT_RE = new RegExp(
  [
    // ニコ生のシステム自動文（文全体）
    '^.+さんがギフト(?:「[^」]*」)?を贈りました$',
    '^ギフトが届きました$',
    '^広告しました$',
    '^広告を投入しました$',
    // ギフト名だけの「…を贈りました」。助詞を含む通常の一文は除外する
    '^(?:(?![にがをはもでと。！？]).)+を贈りました$',
    // YouTube のシステム行
    '^スーパーチャット',
    '^スーパーステッカー',
    '^メンバーになりました$',
    '^メンバーシップに加入しました$',
    '^メンバーシップギフトを\\d+件贈りました$',
    '^メンバーシップギフト（[^）]+）を贈りました$',
    // Twitch / Kick のシステム行
    '^サブスクを贈りました$',
    '^サブスク\\s*Tier\\s*\\d+\\s*$',
    '^サブスク\\s*Prime\\s*$',
    '^サブスク（[^）]+）\\s*$',
    '^ギフトサブ\\s*\\d+\\s*件\\s*$',
    '^ギフトサブ（[^）]+）を贈りました$',
    '^Cheer\\d+\\b',
    '^\\d[\\d,]*\\s*Bits\\s*$',
    '^\\d[\\d,]*\\s*KICKs\\s*$',
    '^\\d[\\d,]*\\s*KICKs\\s*を贈りました\\s*$',
    // ふわっちのアイテムの決まり文(一言なし)。「表彰状を3個プレゼントしました」「…をプレゼントしました (25点)」
    '^\\S+を(?:[\\d,]+個)?プレゼントしました(?:\\s*[(（][\\d,]+点[)）])?$',
  ].join('|'),
  'i',
);

/**
 * ライブ会場の吹き出し（.nlsb-bubble）と PICK UP（.nlsb-pickup）で共有する感情色分け CSS。
 * 枠の色と薄い背景（color-mix 18%）のみを付け、文字色と PICK UP のオレンジバッジは変えない。
 */
export const EMOTION_TONE_CSS = `
  .nlsb-bubble[data-emotion] {
    border-width: 2px;
    border-color: var(--tone);
    background: color-mix(in srgb, var(--tone) 10%, #fffdf8);
  }
  .nlsb-bubble[data-emotion]::after {
    border-top-color: var(--tone);
  }
  .nlsb-bubble[data-emotion][data-side='bottom']::after {
    border-top-color: transparent;
    border-bottom-color: var(--tone);
  }
  .nlsb-bubble[data-emotion][data-side='right']::after {
    border-top-color: transparent;
    border-right-color: var(--tone);
  }
  .nlsb-bubble[data-emotion][data-side='left']::after {
    border-top-color: transparent;
    border-left-color: var(--tone);
  }
  .nlsb-bubble[data-emotion].nlsb-bubble--has-ico {
    padding-left: 30px;
  }
  .nlsb-bubble__ico {
    position: absolute;
    left: 8px;
    top: 10px;
    width: 16px;
    height: 16px;
    border-radius: 4px;
    font-size: 10px;
    font-weight: 900;
    line-height: 16px;
    text-align: center;
    color: #fff;
    background: var(--tone);
  }
  .nlsb-bubble.light .nlsb-bubble__ico {
    color: #3a2a10;
  }
  .nlsb-seat[data-emotion] > .nl-story-userlane-cell {
    border-left: 3.5px solid var(--tone);
    background: color-mix(in srgb, var(--tone) 10%, transparent);
  }
  html .nlsb-root .nlsb-pickup[data-emotion] {
    border-color: var(--tone);
    background: color-mix(in srgb, var(--tone) 18%, #fffdf8);
  }
  .nlsb-pickup__ico {
    flex: 0 0 auto;
    width: 20px;
    height: 20px;
    border-radius: 6px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 11px;
    font-weight: 900;
    line-height: 1;
    color: #fff;
    background: var(--tone);
  }
  .nlsb-pickup__ico[hidden] {
    display: none;
  }
  .nlsb-pickup.light .nlsb-pickup__ico {
    color: #3a2a10;
  }
  .nlsb-pickup[data-emotion]::before {
    border-color: var(--tone) transparent transparent transparent;
  }
  .nlsb-pickup[data-emotion]::after {
    border-color: color-mix(in srgb, var(--tone) 18%, #fffdf8) transparent transparent transparent;
  }
  /* 灰の吹き出しは小さく薄く。赤・青は枠を一段太くし本文を太字。席の顔は変えない。 */
  .nlsb-bubble.nl-emotion-compact {
    padding: 3px 8px;
    border-width: 1px;
    font-size: 13px;
    font-weight: 500;
    color: #3b4556;
    box-shadow: none;
    max-width: min(22ch, 28vw);
  }
  .nlsb-bubble.nl-emotion-compact .nlsb-bubble-text {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .nlsb-bubble.nl-emotion-compact .nlsb-bubble__ico {
    display: none;
  }
  .nlsb-bubble.nl-emotion-compact.nlsb-bubble--has-ico {
    padding-left: 8px;
  }
  .nlsb-bubble[data-emotion]:not(.nl-emotion-compact) {
    border-width: 2px;
  }
  .nlsb-bubble[data-emotion]:not(.nl-emotion-compact) .nlsb-bubble-text {
    font-weight: 800;
  }
`;

/**
 * 本文から感情を判定（classifyCommentEmotion キャッシュ使用）し、
 * 要素へ `--tone`・`data-emotion`・`data-tone`・`.light` を 1 回だけ設定する。
 * 本文が空・またはギフト自動文・opts.skip のときは属性を外して色を付けない。
 *
 * @param {HTMLElement | null | undefined} el
 * @param {unknown} text
 * @param {{ emotion?: CommentEmotion | null, skip?: boolean }} [opts]
 * @returns {CommentEmotion | null}
 */
export function applyEmotionTone(el, text, opts = {}) {
  if (!el) return null;
  /** @returns {null} */
  const clear = () => {
    el.style?.removeProperty?.('--tone');
    if (el.dataset) {
      delete el.dataset.emotion;
      delete el.dataset.tone;
    }
    el.classList?.remove?.('light');
    el.classList?.remove?.(EMOTION_COMPACT_CLASS);
    return null;
  };
  if (opts.skip) return clear();
  const trimmed = String(text ?? '').trim();
  if (!trimmed || GIFT_AUTO_TEXT_RE.test(trimmed)) return clear();
  const given = opts.emotion && typeof opts.emotion === 'object' && typeof opts.emotion.kind === 'string'
    ? opts.emotion : null;
  // 渡された判定結果に古い形の色(保存済み・以前の版の score 由来)が入っていても、色は種類から引き直す。
  const em = given
    ? (() => { const tone = emotionColorOf(given.kind); return { ...given, color: tone.color, light: tone.light }; })()
    : classifyCommentEmotion(trimmed);
  if (!em || !em.color) return clear();
  el.style?.setProperty?.('--tone', em.color);
  if (el.dataset) {
    el.dataset.emotion = String(em.kind || '');
    el.dataset.tone = em.color;
  }
  el.classList?.toggle?.('light', Boolean(em.light));
  el.classList?.toggle?.(EMOTION_COMPACT_CLASS, isGrayEmotionDisplay(em.kind));
  return em;
}

/**
 * 席に付ける気持ちの種類(applyEmotionTone と同じ決まり)。色を付けない本文(空・ギフトの決まり文)は ''。
 *   ★2026-12-05: 席の色は吹き出しが出た瞬間にしか付けていなかったため、会場を開いてから話した数人(4〜8席)
 *   にしか色が無かった。席を描くたびに、その人の最後の発言からここで種類を引く(venueSeatDomState.js が書く)。
 * @param {unknown} lastText その人の最後の発言
 * @param {unknown} [recentTexts] 最後の発言が無いときに使う、直近の発言(古い順)
 * @returns {string}
 */
export function seatEmotionKindFor(lastText, recentTexts) {
  let t = String(lastText ?? '').trim();
  if (!t && Array.isArray(recentTexts)) {
    for (let i = recentTexts.length - 1; i >= 0 && !t; i -= 1) t = String(recentTexts[i] ?? '').trim();
  }
  if (!t || GIFT_AUTO_TEXT_RE.test(t)) return '';
  return classifyCommentEmotion(t).kind || '';
}

/**
 * ライブ会場の吹き出し要素へ感情色分け＋色覚補助の印を付け、席要素があれば同じ判定結果をそのまま流用する。
 * @param {HTMLElement | null | undefined} bubbleEl
 * @param {unknown} text
 * @param {HTMLElement | null | undefined} [seatEl]
 * @returns {CommentEmotion | null}
 */
export function attachBubbleEmotionTone(bubbleEl, text, seatEl) {
  const em = applyEmotionTone(bubbleEl, text);
  if (seatEl) applyEmotionTone(seatEl, text, { emotion: em });
  if (bubbleEl && em && em.icon && bubbleEl.ownerDocument?.createElement) {
    bubbleEl.classList?.add?.('nlsb-bubble--has-ico');
    const ico = bubbleEl.ownerDocument.createElement('span');
    ico.className = 'nlsb-bubble__ico';
    ico.setAttribute('aria-hidden', 'true');
    ico.textContent = em.icon;
    bubbleEl.appendChild(ico);
  }
  return em;
}
