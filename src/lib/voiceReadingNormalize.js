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

import { speakForeignCurrencyAmounts, SPOKEN_CURRENCY_PATTERN } from './voiceForeignAmount.js';

/** 同じ文字がこれより多く続いたら、ここまでに縮める。 */
export const VOICE_REPEAT_KEEP = 4;

/** 笑いの w(半角・全角)。前後が英字でない 2 文字以上、または和文(かな・漢字・全角)の直後で文末の 1 文字。 */
const LAUGH_W_RE = /(?<![A-Za-zＡ-Ｚａ-ｚ])[wWｗＷ]{2,}(?![A-Za-zＡ-Ｚａ-ｚ])/g;
const LAUGH_W_TAIL_RE = /(?<=[\u3040-\u30ff\u3400-\u9fff\uff01-\uff9f])[wWｗＷ](?=[\s!！?？。、…]*$)/;
/**
 * 2026-12-13: 空白で区切った笑いの w(「w w w w」)。2つ以上の w の塊が空白だけで並んでいるとき(前後が英字でない)。
 *   空白を詰めて「wwww」にしてから LAUGH_W_RE に渡す(前: 「w w w」に縮めるだけで「ダブリュー」と読んでいた)。
 */
const SPACED_LAUGH_W_RE = /(?<![A-Za-zＡ-Ｚａ-ｚ])[wWｗＷ]+(?:[ \t\u3000]+[wWｗＷ]+)+(?![A-Za-zＡ-Ｚａ-ｚ])/g;

/**
 * 2026-12-14 #1337: 言い換えた笑い(わら)・拍手(パチパチ)のすぐ後ろの w / 笑。英単語(わらwiki)・漢字の言葉(わら笑顔)の頭は除く。
 *   1つの「わら」にする(わらわら+わら は下の「言葉の繰り返しは2回まで」で わらわら にそろう)。
 */
const LAUGH_AFTER_WORD_RE = /(?<=わら|パチパチ)(?:[wWｗＷ]|笑)+(?![A-Za-zＡ-Ｚａ-ｚ\p{Script=Han}])/gu;

/** 拍手の 8(3 文字以上)。前後が数字・単位・小数点でないときだけ。 */
const CLAP_8_RE = new RegExp(
  `(?<![0-9０-９.,，．×])[8８]{3,}(?![0-9０-９.,，．円万億人位点個回件年月日時分秒%％pt]| ?(?:ポイント|ビッツ|${SPOKEN_CURRENCY_PATTERN}))`, 'gi'
);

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

/**
 * 2026-12-05 読み間違いを減らす(配信コメント特有の書き方・全プラットフォーム共通)。
 *   計器: scripts/measure-voice-reading.mjs(見本 voice-reading-corpus.mjs・VOICEVOX の audio_query の読みを取る)。
 */

/** 顔文字の目印になる文字(これが括弧の中にあり、かな・漢字が無いものを顔文字とみなす)。 */
// 2026-12-24: 目印に ᴗ ❛ ❜ ˃ ˂ ꒳ を足す(前: 「٩(๑❛ᴗ❛๑)۶」「(๑˃̵ᴗ˂̵)」は目印が無く、顔文字と分からず「۶」などを読んだ)。
const KAOMOJI_MARK = '´`｀・･ωω∀Дд▽△▼≧≦ε°ﾟ゜^＾_＿;；*＊><＞＜○◯ᴥ•ꈍ˘ˊˋ꒪ȏ゚ε≖⊙◕ᐛ⌒￣ー-‐o0OoＯｏ艸皿Θθ人ᴗ❛❜˃˂꒳';
// 2026-12-24: 中のかなでも っ(手)・ゝ(口)だけは顔文字の部品として許す(前: 「(っ´ω`c)」「( ´_ゝ`)」を読んだ)。「(ちょっと)」は残る。
const KAOMOJI_INNER_RE = /^(?:[っゝ]|[^\p{Script=Hiragana}\p{Script=Han}0-9０-９]){1,16}$/u;
/**
 * 括弧つきの顔文字と左右の腕。( ) （ ） ʕ ʔ。
 *   腕: 左 ヾ ヽ ＼ ٩ σ m(英単語にくっついた m は除く)・右 ﾉ ノ ／ ゞ ۶ っ σ m(「ノシ」のノは残す)。
 *   2026-12-24: 左の腕に ヽ を足す(前: 「ヽ(・∀・)ﾉ」「ヽ(`Д´)ﾉ」は腕の ヽ だけ残り、顔文字だけのコメントでも読みに回していた)。
 *   2026-12-24: 腕を足す。左 ʅ・m9(指さし)・ヘ(カナの言葉の続きは除く)・ε≡≡ヘ(走る線)、右 ʃ・و
 *     (前: 「٩(ˊᗜˋ*)و」→「و」・「ʅ(´-ω-`)ʃ」→「ʅ ʃ」・「m9(^Д^)」→「m9」・「ε≡≡ﾍ( ´Д`)ﾉ」→「ε≡≡ヘ」が残って読まれた)。
 *     どれも括弧のすぐ外にある時だけ腕にする(「m9a」「3m」「ε」だけの文字はそのまま)。
 *   2026-12-24: 走る線「ε=」は何回続いてもよく、腕(ヽ・┏ 等)の前にも付く(前: 「ε=ε=┏(・_・)┛」「ε=ε=ε=ヽ(*・ω・)ﾉ」は「ε=ε=」が残った)。
 */
const KAOMOJI_RE = /((?:ε[≡=＝]+)*(?:(?<![A-Za-z])[mｍ][9９]?|(?<![\p{Script=Katakana}ー])[ﾍヘ]|[ヾヽ＼\\٩σงʅ┏┐])|(?:ε[≡=＝]+)+)?[(（ʕ]([^()（）ʕʔ]{1,16})[)）ʔ](ﾉ(?![ｼシ])|ノ(?![シｼ])|[／/ゞ۶っσงʃو]|[mｍ](?![A-Za-z]))?/gu;

/** 顔の無い走る線(「ε=ε=」「ε≡≡ε≡≡」)。KAOMOJI_RE の左の腕の「ε=」と同じ形。 */
const KAOMOJI_RUN_LINES_RE = /(?<![A-Za-z0-9\p{Script=Greek}])(?:ε[≡=＝]+){2,}(?![A-Za-z0-9\p{Script=Greek}])/gu;

/**
 * 顔文字を読まない(「ω」を「オメガ」、「Д」を「デー」と読ませない)。
 *   括弧の中に、かな・漢字・数字・英単語(2文字以上)・カナの言葉(2文字以上)がある時は残す(「(笑)」「(1/2)」「(lol)」「(ゲーム)」)。
 * @param {string} s
 */
export function stripKaomoji(s) {
  const strip = (/** @type {string} */ t) => t.replace(KAOMOJI_RE, (m, _armL, inner) => {
    if (!KAOMOJI_INNER_RE.test(inner)) return m;
    if (!Array.from(inner).some((c) => KAOMOJI_MARK.includes(c))) return m;
    if (/[A-Za-z]{2,}/.test(inner)) return m;
    if ((inner.match(/\p{Script=Katakana}/gu) || []).length >= 2) return m;
    return ' ';
  });
  // 2026-12-14 #1337: 入れ子の顔文字(「((・ω)・)」)は、内側を消すと外側が顔文字になる。変わらなくなるまで繰り返す
  //   (消すたびに必ず短くなるので、いつか止まる)。
  let out = String(s ?? '');
  for (let prev = ''; prev !== out; ) {
    prev = out;
    out = strip(out);
  }
  // 2026-12-24: 顔の無い走る線だけ(「にげろε=ε=」)も読まない(前: 「イプシロン、イコール」と読んだ)。
  //   2回以上続く時だけ。前後が英字・数字・ギリシャ文字なら数式とみなして残す(「ε=0.1」「ε=」1つだけも残す)。
  return out.replace(KAOMOJI_RUN_LINES_RE, ' ');
}

/**
 * 半角カナ(ｶﾜｲｲ)は全角に、全角の英数字(ＧＧ・１００)は半角にする(読みと下の言い換えをそろえる)。
 * @param {string} s
 */
export function normalizeVoiceWidth(s) {
  return String(s ?? '')
    .replace(/[ｦ-ﾟ]+/g, (m) => m.normalize('NFKC'))
    .replace(/[０-９Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
}

/**
 * 英字の略語・スラングの言い換え(PC の VOICEVOX 0.26.1 で audio_query の読みを取って、聞いて不自然だったものだけ)。
 *   [略語, 読み]。前後が英字のときは当てない(英単語の一部は変えない)。大文字小文字は区別しない。
 *   実測: lol→ロル・LOL→エルオーエル・KEKW→ケーイーケーダブリュー・ktkr→クトル・kwsk→クスク・wktk→ウクトク・orz→オルツ・
 *        OTL(orz と同じ形)・ggwp→グップ・GJ→ジージェイ・hi→エイチアイ・gm→ジーエム・vtuber→ヴトゥーバー。
 */
const SLANG_WORDS = /** @type {Array<[string, string]>} */ ([
  ['lol', 'わら'], ['lmao', 'わら'], ['kekw', 'わら'], ['lul', 'わら'], ['omegalul', 'わら'],
  ['ktkr', 'キタコレ'], ['kwsk', 'くわしく'], ['wktk', 'ワクテカ'], ['orz', ' '], ['otl', ' '],
  ['ggwp', 'ジージー'], ['gj', 'グッジョブ'], ['hi', 'ハイ'], ['gm', 'グッモーニング'], ['gn', 'グッナイ'],
  ['vtuber', 'ブイチューバー'], ['pt', 'ポイント'],
]);
const SLANG_RE = new RegExp(`(?<![A-Za-z])(${SLANG_WORDS.map(([w]) => w).join('|')})(?![A-Za-z])`, 'gi');
const SLANG_MAP = new Map(SLANG_WORDS);

/** スキームの無い URL(「youtu.be/abc」「nico.ms/lv123」)。 */
const BARE_URL_RE = /(?<![A-Za-z0-9@.])[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.(?:com|jp|be|ms|tv|net|org|me|co|io|gg|link|ly|app)\/[^\s]*/gi;

/**
 * 配信コメント特有の書き方を、耳で聞いて自然な言い方にする。
 * @param {string} s
 */
export function normalizeVoiceSlang(s) {
  const out = String(s ?? '')
    .replace(SLANG_RE, (m) => SLANG_MAP.get(m.toLowerCase()) ?? m)
    // 「(笑)」「それな笑」の笑い(「ワライ」と読まれる)→ 他の笑いと同じ「わら」。「爆笑」「笑顔」は変えない。
    .replace(/[(（]笑[)）]/g, 'わら')
    .replace(/(?<![\p{Script=Han}])笑笑(?![\p{Script=Han}])/gu, 'わらわら')
    .replace(/(?<=[\p{Script=Hiragana}\p{Script=Katakana}ー〜!！?？])笑(?=[\s!！?？。、…〜]*$)/u, 'わら')
    // コメント全体が 88(拍手)・2525(ニコニコ)・おは(「オワ」と読まれる)のとき。
    .replace(/^\s*[8８]{2}\s*$/, 'パチパチ')
    .replace(/^\s*(?:2525|２５２５)\s*$/, 'ニコニコ')
    .replace(/^(\s*)おは(?=[ー〜~!！\s]*$|です|よう?ご)/, '$1オハ')
    // 時刻・時間・お金(「3:00」→サン、ゼロゼロ・「24h」→ニジュウヨンエイチ・「¥500」→エンゴヒャク)。
    .replace(/(?<![0-9:])([0-9]{1,2}):00(?![0-9:])/g, '$1時')
    .replace(/(?<![0-9:])([0-9]{1,2}):([0-5][0-9])(?![0-9:])/g, '$1時$2分')
    .replace(/(?<![0-9.])([0-9]+)h(?![A-Za-z])/g, '$1時間')
    // 2026-12-14 #1337: 「¥¥500」のように円の印が重なっても1つにまとめる(前: 2回目で「500円円」になった)。
    .replace(/[¥￥][\s¥￥]*([0-9][0-9,]*)/g, '$1円');
  // 2026-12-23: 円以外の金額(一言の無いスーパーチャットの「$5.00」「€2,00」「₩10,000」)も「5ドル」「2ユーロ」と読む(voiceForeignAmount.js)。
  return speakForeignCurrencyAmounts(out);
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
  // 2026-12-14 #1337: 半角カナ・全角英数は最初にそろえる(前: 「:a８:」は1回目の最後で「:a8:」になり、2回目でスタンプ名として消えた)。
  s = normalizeVoiceWidth(s);
  // 2026-12-05: 返信の宛先。「@user-ab1cd2ef」(YouTube の自動ハンドル)は読まず、「@たろう」は名前だけ。
  //   2026-12-14 #1337: 「@」は URL・スタンプ名を探す「前」に外す(前: 「@taroyoutu.be/abc」は1回目に英字のまま読み、2回目で URL省略になった)。
  s = s
    .replace(/[@＠]user-[a-z0-9]{4,}/gi, ' ')
    .replace(/[@＠]([A-Za-z][A-Za-z0-9]*)(?:[_.-]?[0-9]+)?(?![A-Za-z0-9])/g, '$1')
    .replace(/[@＠](?=\S)/g, '');
  // 2026-12-24: 「www.」は後ろが「名前.名前」の時だけ URL(前: 笑いの「それなwww.まじで」「まじかwww...」が「URL省略」になり後ろの本文が消えた)。
  s = s.replace(/(?:https?:\/\/|(?<![A-Za-z0-9])www\.(?=[A-Za-z0-9-]+\.[A-Za-z0-9]))[^\s]+/gi, typeof opts.urlWord === 'string' ? opts.urlWord : 'URL省略');
  // 2026-12-05 TikTok: 絵のスタンプは記録で「[スタンプ]」にしている(画面では絵)。声では読まない(PC 実測で「[スタンプ][スタンプ]…」と読んでいた)
  s = s.replace(/\[スタンプ\]/g, ' ');
  if (typeof opts.skipSymbols === 'boolean' ? opts.skipSymbols : symbolSkipDefault) s = normalizeVoiceSymbols(stripKaomoji(s));
  // 2026-12-14 #1337: スタンプ名・スキームの無い URL は、丸数字・絵文字を直した「あと」で探す
  //   (前: 「:a①:」「①.com/」は1回目で「:a1:」「1.com/」になり、2回目で消えた・URL省略になった)。
  s = s.replace(YT_EMOJI_SHORTCUT_RE, ' ').replace(YT_EMOJI_NAME_RE, ' ');
  s = s.replace(BARE_URL_RE, typeof opts.urlWord === 'string' ? opts.urlWord : 'URL省略');
  // 2026-12-05: アンカー「>>12」は「12番」。2026-12-14 #1337: 絵文字を消した「あと」で探す(前: 「>>😂12」は2回目で「12番」になった)。
  //   「>>>12」のように3つ以上並んでも1つのアンカーにする。
  s = s.replace(/[>＞]{2,}\s*([0-9０-９]+)/g, '$1番');
  // 2026-12-14 #1337: 消した跡の空白(2つ並び)・改行・タブを、言い換え(笑い・お金など)の「前」に1つの空白へそろえる
  //   (前: 「88888 (´・ω・`) 88888 88888」は空白が並んで繰り返しを数え損ね、「w(改行)w」は笑いと分からなかった)。
  s = normalizeVoiceSlang(s.replace(/\s+/g, ' '));
  s = s.replace(SPACED_LAUGH_W_RE, (m) => m.replace(/[ \t\u3000]+/g, ''));
  s = s.replace(LAUGH_W_RE, laughWord).replace(LAUGH_W_TAIL_RE, 'わら');
  // 2026-10-28: コメント全体が w 1文字なら笑い(VOICEVOX は全角「ｗ」を「ダブリュウ」と読む・PC 実測)。
  if (/^\s*[wWｗＷ]\s*$/.test(s)) s = 'わら';
  s = s.replace(CLAP_8_RE, 'パチパチ');
  // 2026-12-14 #1337: 笑い・拍手を言葉にした「あと」で、すぐ後ろに残った w / 笑 も笑いにする
  //   (前: 「www笑」→「わらわら ワライ」・「8888w」→「パチパチ ダブリュー」。2回通すと直る=1回で仕上がっていなかった)。
  s = s.replace(LAUGH_AFTER_WORD_RE, 'わら');
  // 言い換えで出た空白(orz など)もそろえてから、繰り返しを数える。
  s = s.replace(/\s+/g, ' ').trim();
  // 2026-12-14 #1337: 末尾に空白を1つ足して数える(「パチパチ パチパチ パチパチ」の最後の1つも「パチパチ 」として数える)。
  //   縮めた結果がまた縮められる形(「わらわらわら わらわらわら わらわらわら」)もあるので、変わらなくなるまで繰り返す
  //   (縮めるたびに必ず短くなるので、いつか止まる)。
  s = `${s} `;
  for (let prev = ''; prev !== s; ) {
    prev = s;
    // 同じ文字の連打を縮める(サロゲートペア・絵文字も1文字として数える)。
    //   2026-12-05: 数字は縮めない(「1000000円」が「10000円」=100万が1万に聞こえていた)。
    s = s.replace(/(\P{Nd})\1{4,}/gsu, (_m, ch) => ch.repeat(VOICE_REPEAT_KEEP));
    // 2026-12-05: 2〜6文字の言葉の繰り返し(「かわいいかわいいかわいいかわいい」)は2回までにする。
    s = s.replace(/(\P{Nd}{2,6}?)\1{2,}/gsu, (m, unit) => (/^[\s\p{P}]+$/u.test(unit) ? m : unit + unit));
  }
  s = s.trim();
  // 2026-10-28: 文字も数字も無い(絵文字・記号・顔文字だけ)なら読まない。VOICEVOX は 0 モーラ=無音を返すだけで、
  //   その間ほかのコメントを待たせていた(PC 実測: 😂😂・👏・！？・…・♪♪・(^^) はすべて 0 モーラ)。
  return /[\p{L}\p{N}]/u.test(s) ? s : '';
}
