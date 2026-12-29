// voiceForeignAmount.js — 読み上げる本文の中の円以外の金額(「$5.00」「€2,00」「₩10,000」「CA$5.00」)を、
//   耳で聞いて分かる言い方(「5ドル」「2ユーロ」「10,000ウォン」「5カナダドル」)にする純関数。
// @layer L0 — 純粋計算（副作用・ブラウザ API なし）
//
// 背景(2026-12-23): 一言の無いスーパーチャットは本文が「$5.00のスーパーチャット」になる(ytChatParse.js)。
//   円は voiceReadingNormalize.js が「1,000円」に直していたが、ほかの通貨は記号のまま VOICEVOX・PC の声に渡り、
//   記号を読み飛ばして「ごてんぜろぜろ」と読んだり、記号を名前で読んだりしていた。
//   画面の表示は変えない(読み上げる文だけ)。円の読み方は voiceReadingNormalize.js のまま(ここでは触らない)。
//
// 金額の文字の読み方は purchaseAmount.js の表と parsePurchaseAmount をそのまま使う(記号の表を2つ持たない)。

import { CURRENCY_PREFIX_MAP, parsePurchaseAmount } from './purchaseAmount.js';
import { NATIVE_CURRENCY_UNITS } from './platform/nativeCurrencyUnits.js';

/** 通貨コード → 読み上げで言う名前(声だけ。画面には出さない)。円(JPY)は入れない=今まで通りの読み方。 */
const SPOKEN_CURRENCY_JA = /** @type {Readonly<Record<string, string>>} */ ({
  USD: 'ドル',
  CAD: 'カナダドル',
  AUD: 'オーストラリアドル',
  NZD: 'ニュージーランドドル',
  HKD: '香港ドル',
  TWD: '台湾ドル',
  SGD: 'シンガポールドル',
  MXN: 'メキシコペソ',
  BRL: 'レアル',
  KRW: 'ウォン',
  EUR: 'ユーロ',
  GBP: 'ポンド',
  INR: 'ルピー',
  PHP: 'フィリピンペソ',
  VND: 'ドン',
  THB: 'バーツ',
  ILS: 'シェケル',
});

/** @param {string} s */
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 「888ドル」「888 Kicks」のように額の後ろに付く単位。拍手の判定にも既存の表を使う。 */
export const SPOKEN_CURRENCY_PATTERN = [
  ...Object.values(SPOKEN_CURRENCY_JA),
  ...new Set(Object.values(NATIVE_CURRENCY_UNITS).map(({ unit }) => unit)),
].map(escapeRe).join('|');

// 円の記号は外す(円は voiceReadingNormalize.js の決まりで読む)。表の順(長い記号が先)のまま並べる。
const SYMBOLS = CURRENCY_PREFIX_MAP.filter(([, code]) => code !== 'JPY').map(([sym]) => sym);
const SYMBOL_ALT = SYMBOLS.map(escapeRe).join('|');
const SUFFIX_SYMBOL_ALT = SYMBOLS.filter((sym) => sym.length === 1).map(escapeRe).join('|');
const CODE_ALT = Object.keys(SPOKEN_CURRENCY_JA).join('|');
const NUM = '[0-9](?:[0-9.,]*[0-9])?';

/**
 * 金額の候補: 記号が前(「$5.00」「CA$5.00」)・1文字の記号が後ろ(「2,00 €」)・ISO コードが前後(「SGD 20.00」「20.00 SGD」)。
 *   英字の続きの中(「ABCA$5」「USDT」)は金額にしない。
 */
const FOREIGN_AMOUNT_RE = new RegExp(
  `(?<![A-Za-z])(?:${SYMBOL_ALT})\\s?${NUM}` +
  `|(?<![0-9.,])${NUM}\\s?(?:${SUFFIX_SYMBOL_ALT})` +
  `|(?<![A-Za-z])(?:${CODE_ALT})\\s?${NUM}` +
  `|(?<![0-9.,])${NUM}\\s?(?:${CODE_ALT})(?![A-Za-z])`,
  'g'
);

const SPOKEN_NUMBER = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

/**
 * 本文の中の円以外の金額を「数+通貨の名前」にする。読めない形・表に無い通貨はそのまま残す。
 *   数は円と同じく3桁ごとのカンマ(「10,000ウォン」)、小数の後ろの0は言わない(「5.00」→「5」・「3.50」→「3.5」)。
 * @param {string} text
 * @returns {string}
 */
export function speakForeignCurrencyAmounts(text) {
  const s = String(text ?? '');
  if (!s) return '';
  return s.replace(FOREIGN_AMOUNT_RE, (m) => {
    const { amount, currency } = parsePurchaseAmount(m);
    const name = SPOKEN_CURRENCY_JA[currency];
    return name && amount > 0 ? `${SPOKEN_NUMBER.format(amount)}${name}` : m;
  });
}
