/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】マーケ分析レポートに出すお金の書き方(「500円」「5 USD」「約5,000円」)
 * 【この箱に入らないもの】保存の名前・本文の書き換え、横の欄・会場の表示
 *
 * YouTube は金額を「￥5,000」「$5.00」と書き、記録もその文字のまま残す。
 *   レポートの中で「スーパーチャット ￥5,000」と「5,000円」が並ぶので、出すときだけ1つの書き方にそろえる。
 */
import { parsePurchaseAmount } from './purchaseAmount.js';

/**
 * 金額のあとに付ける単位(「500円」「5 USD」「100 Bits」)。数は toLocaleString('ja-JP') で書いて、この単位を続ける。
 * レポートのどの章も、ここから引く。
 * @param {string} cur
 */
export function currencyUnit(cur) {
  if (cur === 'JPY' || cur === '¥' || cur === '￥') return '円';
  if (cur === 'BITS') return ' Bits';
  if (cur === 'KICKS') return ' KICKs';
  if (cur === 'SRPT') return 'pt';
  if (cur === 'MXCOIN' || cur === 'TTCOIN') return 'コイン';
  if (cur === 'TCSCORE') return 'スコア';
  if (cur === 'WWITEM') return '個';
  if (cur === 'WWPT') return '点';
  return cur ? ` ${cur}` : '';
}

/** 「￥5,000」→「5,000円」。金額の文字でなければ '' @param {string} raw */
function amountWord(raw) {
  const { amount, currency } = parsePurchaseAmount(raw);
  return amount > 0 ? `${amount.toLocaleString('ja-JP')}${currencyUnit(currency)}` : '';
}

const PAID_WORD = 'スーパーチャット|スーパーステッカー';
/** ytGiftToNico.js が付けるアイテム名「スーパーチャット ￥5,000」 */
const ITEM_WITH_AMOUNT_RE = new RegExp(`^(${PAID_WORD}) (.+)$`);
/** 一言の無いスーパーチャットに ytChatParse.js が入れる本文「￥5,000のスーパーチャット」 */
const AMOUNT_ONLY_BODY_RE = new RegExp(`^(.+)の(${PAID_WORD})$`);

/**
 * 追憶が組み立てた金額の文(推定「約¥8,300」・アイテム名・一言の無い本文)だけを言い換える。ほかの文字はそのまま。
 * @param {unknown} text
 * @returns {string}
 */
export function reportMoneyText(text) {
  const s = String(text ?? '');
  const estimate = /^約[¥￥]([\d,]+)(.*)$/.exec(s);
  if (estimate) return `約${estimate[1]}円${estimate[2]}`;
  const item = ITEM_WITH_AMOUNT_RE.exec(s);
  if (item) {
    const word = amountWord(item[2]);
    return word ? `${item[1]} ${word}` : s;
  }
  const body = AMOUNT_ONLY_BODY_RE.exec(s);
  const word = body ? amountWord(body[1]) : '';
  return body && word ? `${word}の${body[2]}` : s;
}

/**
 * 一言の無いスーパーチャットの本文をそろえた行にする。視聴者が書いた文と、ほかの行は同じ物を返す。
 * @template {{ text?: unknown, ytKind?: unknown }} T
 * @param {readonly T[]} rows
 * @returns {T[]}
 */
export function withReportMoneyText(rows) {
  return rows.map((row) => {
    if (row?.ytKind !== 'superchat') return row;
    const text = reportMoneyText(row.text);
    return text === String(row.text ?? '') ? row : { ...row, text };
  });
}
