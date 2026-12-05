// voiceReadingNormalize.js — 読み上げる本文を「耳で聞いて自然」に整える純関数(会場・コメビュ・スマホ共通)。
//
// 背景(2026-10-28・質の改善):
//   今までは URL を「URL省略」にするだけだったので、ニコ生でよく出る書き方をそのまま VOICEVOX に渡していた。
//   - 「かわいいwww」→「ダブリューダブリューダブリュー」と読まれる(笑いの w)。
//   - 「88888」→「はちまんはっせんはっぴゃく…」と読まれる(拍手の 8)。
//   - 「ああああああああ」「ーーーーーー」「！！！！！！」→ 長く続いて、その間ほかのコメントが待たされる。
//   画面の表示は変えない(読み上げる文だけ)。本家の表示を置き換える話ではない(AGENTS.md §3.5)。
//
// 方針: 確実に「笑い/拍手/連打」と言える形だけを直す。読める文字が無いコメントは '' にする(呼び出し側が読まずに飛ばす)。英単語(wow・www.〜)や金額・数(8888円)には触らない。

/** 同じ文字がこれより多く続いたら、ここまでに縮める。 */
export const VOICE_REPEAT_KEEP = 4;

/** 笑いの w(半角・全角)。前後が英字でない 2 文字以上、または和文(かな・漢字・全角)の直後で文末の 1 文字。 */
const LAUGH_W_RE = /(?<![A-Za-zＡ-Ｚａ-ｚ])[wWｗＷ]{2,}(?![A-Za-zＡ-Ｚａ-ｚ])/g;
const LAUGH_W_TAIL_RE = /(?<=[\u3040-\u30ff\u3400-\u9fff\uff01-\uff9f])[wWｗＷ](?=[\s!！?？。、…]*$)/;

/** 拍手の 8(3 文字以上)。前後が数字・単位・小数点でないときだけ。 */
const CLAP_8_RE = /(?<![0-9０-９.,，．])[8８]{3,}(?![0-9０-９.,，．円万億人位点個回件年月日時分秒%％ptPT])/g;

/**
 * 2026-11-13: YouTube のスタンプ(絵文字)の名前。画面では絵なので、名前を読み上げない。
 *   - メンバー限定・ショートカットの形「:_ksnLaugh:」「:folded_hands:」
 *   - YouTube 共通スタンプの名前「face-fuchsia-tongue-out」「hand-pink-waving」(PC 実測で英語のまま読んでいた)
 *   - 0.1.2121: 文字のすぐ後ろ「fraudface-blue-smiling」・名前同士の連結「…-outface-…」にも当てる(PC 実測で3/166件残っていた)。
 *     前後の英数字の条件は外す(ハイフン区切り3語以上の名前だけを消すので、「hand-made」等の普通の言葉は残る)。
 */
const YT_EMOJI_SHORTCUT_RE = /:[A-Za-z_][A-Za-z0-9_-]*:/g;
const YT_EMOJI_NAME_RE = /(?:face|hand|hands|eyes|person|text|body|heart|cat|dog|ghost|fish)(?:-[a-z]+){2,}-?/g;


/**
 * 2026-12-05 聞き分け: 記号・絵文字の読み方。
 *   読み上げの声は「→」「※」「◎」「□」を「やじるし」「こめじるし」…と言葉にして読み、PC の声(Windows)は絵文字を
 *   「泣き笑いの顔」のように名前で読む。画面では飾りなので、耳で聞くと邪魔になる。
 *   - 数字の絵文字(1️⃣・🔟)と丸数字(①・⑳)・㊗ 等は中の数字・文字として読む(意味がある)。
 *   - ‼ ⁉ は「!!」「!?」にする(文の調子として残す)。
 *   - それ以外の絵文字・矢印・図形(◎○●□■◇◆△▲▽▼☆★♪♥ 等)・※・罫線は読まない(区切りの空白にする)。
 *   既定は「読まない」。設定で OFF にした人は今までどおり(エンジン任せ)。
 */
const KEYCAP_RE = /([0-9#*])\uFE0F?\u20E3/gu;
const KEYCAP_TEN_RE = /\u{1F51F}/gu;
/** 丸数字・括弧数字・㊀〜㊿・㊗ 等(NFKC で中の数字・文字になる)。 */
const ENCLOSED_RE = /[\u2460-\u24FF\u3251-\u325F\u3280-\u32BF\u3220-\u3243\u203C\u2049]/gu;
/**
 * 読まない記号: 矢印・数学の矢印・図形・その他の記号・装飾記号・罫線・※・絵文字(肌色・国旗・つなぎ文字も)。
 *   \p{Extended_Pictographic} は使わない: esbuild が new RegExp("\\u…") の文字列に直し、配布物の検査
 *   (check:absolute-paths)が「\\」の並びを Windows の共有パスと見なして止めた。絵文字の範囲(U+1F000〜1FAFF ほか)を直接書く。
 */
const DECOR_SYMBOL_RE = /[\u2190-\u21FF\u2500-\u25FF\u2600-\u27BF\u27F0-\u27FF\u2900-\u297F\u2B00-\u2BFF\u203B\u3030\u303D\u2122\u00A9\u00AE]|[\u2300-\u23FF\u2139\u3297\u3299]|[\u{1F000}-\u{1FAFF}]|[\u{E0020}-\u{E007F}]|\uFE0F|\uFE0E|\u200D|\u20E3/gu;

let symbolSkipDefault = true;

/**
 * この画面での既定(設定の保存値を読んだ側が呼ぶ)。明示的に false の時だけ記号を読む。
 * @param {unknown} raw 保存値(KEY_VOICE_SKIP_SYMBOLS)
 */
export function setVoiceSymbolSkip(raw) {
  symbolSkipDefault = isVoiceSymbolSkipEnabled(raw);
}

/** @param {unknown} raw @returns {boolean} 既定 ON */
export function isVoiceSymbolSkipEnabled(raw) {
  return raw !== false;
}

/**
 * 記号・絵文字を耳で聞きやすい形にする(既定の設定の時だけ呼ぶ)。
 * @param {string} s
 * @returns {string}
 */
export function normalizeVoiceSymbols(s) {
  // 並んだ数字の絵文字(①②③・1️⃣2️⃣)は「ひゃくにじゅうさん」でなく「1、2、3」と1つずつ読む(目印 \uE000=私用の文字 で囲んでから)。
  return String(s ?? '')
    .replace(KEYCAP_TEN_RE, '\uE00010\uE000')
    .replace(KEYCAP_RE, '\uE000$1\uE000')
    .replace(ENCLOSED_RE, (c) => (c === '\u203C' || c === '\u2049' ? c.normalize('NFKC') : `\uE000${c.normalize('NFKC')}\uE000`))
    .replace(/\uE000\uE000/g, '、')
    .replace(/\uE000/g, '')
    .replace(DECOR_SYMBOL_RE, ' ');
}

/** スマホの読み上げ(live-view-native-voice.js)と同じ言い方: 3つ以上は「わらわら」・1〜2つは「わら」。 */
const laughWord = (/** @type {string} */ m) => (Array.from(m).length >= 3 ? 'わらわら' : 'わら');

/**
 * @param {unknown} text
 * @param {{ urlWord?: string, skipSymbols?: boolean }} [opts] URL の読み方(会場・コメビュは「URL省略」、スマホは「リンク」)。
 *   skipSymbols: 記号・絵文字を読まないか(省略時はこの画面の設定=setVoiceSymbolSkip・既定 ON)
 * @returns {string}
 */
export function normalizeVoiceReadingBody(text, opts = {}) {
  let s = String(text ?? '');
  if (!s) return '';
  s = s.replace(/(?:https?:\/\/|www\.)[^\s]+/gi, typeof opts.urlWord === 'string' ? opts.urlWord : 'URL省略');
  s = s.replace(YT_EMOJI_SHORTCUT_RE, ' ').replace(YT_EMOJI_NAME_RE, ' ');
  // 2026-12-05 TikTok: 絵のスタンプは記録で「[スタンプ]」にしている(画面では絵)。声では読まない(PC 実測で「[スタンプ][スタンプ]…」と読んでいた)
  s = s.replace(/\[スタンプ\]/g, ' ');
  if (typeof opts.skipSymbols === 'boolean' ? opts.skipSymbols : symbolSkipDefault) s = normalizeVoiceSymbols(s);
  s = s.replace(LAUGH_W_RE, laughWord).replace(LAUGH_W_TAIL_RE, 'わら');
  // 2026-10-28: コメント全体が w 1文字なら笑い(VOICEVOX は全角「ｗ」を「ダブリュウ」と読む・PC 実測)。
  if (/^\s*[wWｗＷ]\s*$/.test(s)) s = 'わら';
  s = s.replace(CLAP_8_RE, 'パチパチ');
  // 同じ文字の連打を縮める(サロゲートペア・絵文字も1文字として数える)。
  s = s.replace(/(.)\1{4,}/gsu, (_m, ch) => ch.repeat(VOICE_REPEAT_KEEP));
  s = s.replace(/\s+/g, ' ').trim();
  // 2026-10-28: 文字も数字も無い(絵文字・記号・顔文字だけ)なら読まない。VOICEVOX は 0 モーラ=無音を返すだけで、
  //   その間ほかのコメントを待たせていた(PC 実測: 😂😂・👏・！？・…・♪♪・(^^) はすべて 0 モーラ)。
  return /[\p{L}\p{N}]/u.test(s) ? s : '';
}
