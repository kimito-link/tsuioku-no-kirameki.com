/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】「1万2345」「1億2000万」「1兆2000億」のように兆・億・万と下の位が続く数の読み方
 * 【この箱に入らないもの】DOM / fetch / storage / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】万・億と下の位が続く数の読み方はこのファイル。単位 1 つの数(「1.2万」)は各読み取りのまま
 */

// jaCompoundCount.js — 「1万2345」「1億2000万」のように兆・億・万と下の位が続く数を読む(純関数・通信なし)。
// 各サービスのページの数(フォロワー・再生・高評価・コメント)を読む所が、この形を
// 頭の「1万」や下の「2345」だけで読んで少なく記録していたため、正本をここに 1 つ置く。
//   ・下の位(万の前・一の位)は 4 桁まで。「1万12345」のように 4 桁を超えるものはこの形とみなさない。
//   ・途中に空白は挟まない。「1万 2345件」は別々の数として扱い、つなげない(呼ぶ側の今までの読み方に任せる)。
//   ・「1億」「1.2万」のような単位 1 つの数はこの形ではない(呼ぶ側の今までの読み方に任せる)。
//   ・2026-12-22: 万の位が 0 の「1億2345」(=1億と2345)もこの形。前は読まず、呼ぶ側が下の「2345」だけで読んでいた
//     (「1億2345 回視聴」を 2345 回)。
//   ・2026-12-22: 兆の付く数(「1兆2000億」「1兆2億3万4」)もこの形。兆は呼ぶ側のほとんどが知らないので、
//     単位 1 つの「3兆」もここで読む(前は「3兆」を 3、「1兆2000億」を 1 や 2000億 と読んでいた)。小数の「1.5兆」は読まない。

// 下の位: 0〜9999。「2,345」のような桁区切りも 1 つだけ許す。
const LOW4 = '(?:[0-9],[0-9]{3}|[0-9]{1,4})';
// 一番上の兆・億の前は桁区切りも長い数も許す。
const BIG_HEAD = '(?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)';
// 万の前(兆・億が無いとき)は 4 桁まで。
const MAN_HEAD = '[0-9]{1,4}';
// 数の直前が数字・小数点・桁区切りでない(「12345万6789」の途中から読まない)。
const HEAD_GUARD = '(?<![0-9.,])';
// 一の位の直後に数字・小数・桁区切りの続き・単位が無い(「1万12345」「1万2345.6」「1万2345万」を読まない)。
const TAIL_GUARD = '(?![0-9万億兆]|[.,][0-9])';
// 「1億2000万」「1兆2000億」「3兆」のように単位で終わるときは、直後に数字や単位が続かない。
const UNIT_END_GUARD = '(?![0-9万億兆])';
// 万の下: 一の位があってもなくてもよい。
const AFTER_MAN = `(?:${LOW4}${TAIL_GUARD}|${UNIT_END_GUARD})`;
// 億の下: 万の位(と一の位)か、一の位だけ(「1億2345」)。億だけで終わる「1億」はこの形ではない。
const AFTER_OKU = `(?:${LOW4}万${AFTER_MAN}|${LOW4}${TAIL_GUARD})`;
// 兆の下: 億の位(とその下)・万の位・一の位のどれか、または兆だけで終わる(「3兆」)。
const AFTER_CHO = `(?:${LOW4}億(?:${AFTER_OKU}|${UNIT_END_GUARD})|${AFTER_OKU}|${UNIT_END_GUARD})`;

/**
 * 他の正規表現に埋め込める形(捕まえる括弧なし)。全角数字は呼ぶ側で半角にしておくこと。
 * 合う形: 「A兆…」(兆の下は何でも・兆だけも)「A億B万」「A億B万C」「A億C」「A万C」(B・C と兆の下の億は 4 桁まで)。
 */
export const JA_COMPOUND_COUNT_SOURCE =
  `${HEAD_GUARD}(?:${BIG_HEAD}兆${AFTER_CHO}|${BIG_HEAD}億${AFTER_OKU}|${MAN_HEAD}万${LOW4}${TAIL_GUARD})`;

const FULL_RE = new RegExp(`^(?:${JA_COMPOUND_COUNT_SOURCE})$`);
/** 1 つの位(数字と、あれば兆・億・万)。 */
const GROUP_RE = /([0-9][0-9,]*)(兆|億|万)?/g;
const UNIT_SCALE = /** @type {Record<string, number>} */ ({ 兆: 1_000_000_000_000, 億: 100_000_000, 万: 10_000 });

/** @param {string} s */
function toInt(s) {
  return Number(String(s).replace(/,/g, ''));
}

/**
 * 「1万2345」「1億2000万」「1兆2000億」などの 1 つの数(前後に他の文字なし)を数にする。この形でなければ null。
 * exact: 一の位まで書いてある(「1万2345」「1億2345」)なら true、単位で終わる(「1億2000万」「3兆」)なら false。
 * @param {unknown} token
 * @returns {{ value: number, exact: boolean } | null}
 */
export function parseJaCompoundCount(token) {
  if (typeof token !== 'string') return null;
  const t = token.trim();
  if (!FULL_RE.test(t)) return null;
  let value = 0;
  let exact = false;
  for (const g of t.matchAll(GROUP_RE)) {
    value += toInt(g[1]) * (g[2] ? UNIT_SCALE[g[2]] : 1);
    // 最後の位に単位が無い(一の位まで書いてある)なら正確
    exact = !g[2];
  }
  if (!Number.isSafeInteger(value) || value < 0) return null;
  return { value, exact };
}
