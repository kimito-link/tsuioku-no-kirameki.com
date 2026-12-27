// purchaseAmount.js — スパチャ・ステッカー・スーパーサンクスの金額の文字(「$5.00」「€2,00」「₩10,000」)を数と通貨に分ける純関数。
// @layer L0 — 純粋計算（副作用・ブラウザ API なし）
//
// 2026-12-23: ytChatParse.js から移した(中身は同じ)。読み上げ(voiceReadingNormalize.js)も同じ記号の表で金額を見分けるため、
//   YouTube のチャット欄を読む部品ごと読み上げの束に入れずに済むよう、表と読み方だけをここに置く。

/**
 * 金額の前(または後ろ)に付く通貨の記号と ISO コード。長い記号を先に置く(「CA$」を「$」より先に見る)。
 * @type {ReadonlyArray<readonly [string, string]>}
 */
export const CURRENCY_PREFIX_MAP = [
  ['NT$', 'TWD'],
  ['HK$', 'HKD'],
  ['CA$', 'CAD'],
  ['A$', 'AUD'],
  ['NZ$', 'NZD'],
  ['MX$', 'MXN'],
  ['US$', 'USD'],
  ['R$', 'BRL'],
  ['S$', 'SGD'],
  ['￥', 'JPY'],
  ['¥', 'JPY'],
  ['$', 'USD'],
  ['₩', 'KRW'],
  ['€', 'EUR'],
  ['£', 'GBP'],
  ['₹', 'INR'],
  ['₱', 'PHP'],
  ['₫', 'VND'],
  ['฿', 'THB'],
  // イスラエル(Super Chat の対象国)。ja・en-US とも「₪1,234.50」、he-IL は「‏1,234.50 ‏₪」(Intl.NumberFormat で確認)
  ['₪', 'ILS'],
];

/**
 * 小数が3桁の通貨(中東・北アフリカのディナールとオマーン・リアル)。「KWD 1.500」は 1.5 で、1,500 ではない。
 * どの言語でも小数3桁まで書く(Intl.NumberFormat で確認)。イラク・ディナールは小数を書かないので入れない。
 */
const THREE_DECIMAL_CURRENCIES = new Set(['BHD', 'JOD', 'KWD', 'LYD', 'OMR', 'TND']);

/**
 * @param {unknown} currency ISO コード
 * @returns {boolean}
 */
export function isThreeDecimalCurrency(currency) {
  return THREE_DECIMAL_CURRENCIES.has(String(currency || '').trim().toUpperCase());
}

/**
 * 表示の言語で書き方が違う金額の数字を読む（「5.00」「5,00」「1,000」「1.000,50」「1 000」）。
 * 最後の区切りの後ろが3桁ちょうどなら桁区切り、それ以外は小数点とみなす。
 * 小数が3桁の通貨だけは、1つしか無い区切りの後ろの3桁を小数とみなす。
 * @param {string} raw
 * @param {string} [currency] ISO コード（分かっているとき）
 * @returns {number}
 */
export function localeAmountNumber(raw, currency = '') {
  const t = String(raw || '').replace(/[\s\u202f]/g, '');
  if (!/^\d[\d.,]*$/.test(t)) return Number.NaN;
  const last = Math.max(t.lastIndexOf(','), t.lastIndexOf('.'));
  if (last < 0) return Number(t);
  const tail = t.slice(last + 1);
  const head = t.slice(0, last).replace(/[.,]/g, '');
  const other = t[last] === ',' ? '.' : ',';
  // 後ろが3桁で、もう片方の区切りが前に無い: 「1,000」「1.000」「1,000,000」は桁区切り
  const onlyOneSeparator = !/[.,]/.test(t.slice(0, last));
  const threeDecimals = onlyOneSeparator && isThreeDecimalCurrency(currency);
  if (tail.length === 3 && !threeDecimals && !t.slice(0, last).includes(other)) return Number(head + tail);
  return Number(`${head}.${tail}`);
}

/**
 * スパチャ・ステッカー・スーパーサンクスの金額表記（例: `￥500`, `$10.00`, `NT$150.00`, `SGD 20.00`,
 * `1.234,56 €`, `500 JPY`）を数値と通貨コードに分解する。通貨換算は行わない。
 * 金額の文字を読むのはこの関数だけ（記号の表 CURRENCY_PREFIX_MAP を1か所で持つ）。
 *
 * @param {string} raw
 * @returns {{ amount: number, currency: string }}
 */
export function parsePurchaseAmount(raw) {
  // 右から左の言語(ヘブライ語・アラビア語)は金額と記号の前に向きの印(U+200F 等)が付く
  const s = String(raw || '').replace(/\u00a0/g, ' ').replace(/[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/g, '').trim();
  if (!s) return { amount: 0, currency: '' };

  let currency = '';
  let rest = s;

  // 1) ISO 3文字通貨コード（先頭: "SGD 20.00", "JPY 500" / 後ろ: "500 JPY", "20.00 SGD"）
  const isoMatch = rest.match(/^([A-Z]{3})\s*(\d[\d.,\s]*)$/) || rest.match(/^(\d[\d.,\s]*?)\s*([A-Z]{3})$/);
  if (isoMatch) {
    const headIsCode = /^[A-Z]/.test(isoMatch[1]);
    currency = headIsCode ? isoMatch[1] : isoMatch[2];
    rest = headIsCode ? isoMatch[2] : isoMatch[1];
  } else {
    // 2) 通貨記号プレフィックス。3) 欧州などの「1.000,00 €」のように後ろに付く記号
    for (const [symbol, code] of CURRENCY_PREFIX_MAP) {
      if (rest.startsWith(symbol)) {
        currency = code;
        rest = rest.slice(symbol.length).trim();
        break;
      }
      if (rest.endsWith(symbol) && /\d\s*$/.test(rest.slice(0, -symbol.length))) {
        currency = code;
        rest = rest.slice(0, -symbol.length).trim();
        break;
      }
    }
  }

  if (!currency) return { amount: 0, currency: '' };

  const amount = localeAmountNumber(rest, currency);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { amount: 0, currency: '' };
  }
  return { amount, currency };
}
