/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】「1万2345」「1億2000万」のように万・億と下の位が続く数の読み方
 * 【この箱に入らないもの】DOM / fetch / storage / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】万・億と下の位が続く数の読み方はこのファイル。単位 1 つの数(「1.2万」)は各読み取りのまま
 */

// jaCompoundCount.js — 「1万2345」「1億2000万」のように万・億と下の位が続く数を読む(純関数・通信なし)。
// 各サービスのページの数(フォロワー・再生・高評価・コメント)を読む所が、この形を
// 頭の「1万」や下の「2345」だけで読んで少なく記録していたため、正本をここに 1 つ置く。
//   ・下の位(万の前・一の位)は 4 桁まで。「1万12345」のように 4 桁を超えるものはこの形とみなさない。
//   ・途中に空白は挟まない。「1万 2345件」は別々の数として扱い、つなげない(呼ぶ側の今までの読み方に任せる)。
//   ・「1億」「1.2万」のような単位 1 つの数はこの形ではない(呼ぶ側の今までの読み方に任せる)。

// 下の位: 0〜9999。「2,345」のような桁区切りも 1 つだけ許す。
const LOW4 = '(?:[0-9],[0-9]{3}|[0-9]{1,4})';
// 億の前は桁区切りも長い数も許す。
const OKU_HEAD = '(?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)';
// 万の前(億が無いとき)は 4 桁まで。
const MAN_HEAD = '[0-9]{1,4}';
// 数の直前が数字・小数点・桁区切りでない(「12345万6789」の途中から読まない)。
const HEAD_GUARD = '(?<![0-9.,])';
// 一の位の直後に数字・小数・桁区切りの続き・単位が無い(「1万12345」「1万2345.6」「1万2345万」を読まない)。
const TAIL_GUARD = '(?![0-9万億兆]|[.,][0-9])';
// 「1億2000万」で終わるときは、直後に数字や単位が続かない。
const MAN_END_GUARD = '(?![0-9万億兆])';

/**
 * 他の正規表現に埋め込める形(捕まえる括弧なし)。全角数字は呼ぶ側で半角にしておくこと。
 * 合う形: 「A億B万」「A億B万C」「A万C」(B・C は 4 桁まで)。
 */
export const JA_COMPOUND_COUNT_SOURCE =
  `${HEAD_GUARD}(?:${OKU_HEAD}億${LOW4}万(?:${LOW4}${TAIL_GUARD}|${MAN_END_GUARD})|${MAN_HEAD}万${LOW4}${TAIL_GUARD})`;

const FULL_RE = new RegExp(
  `^(?:(${OKU_HEAD})億(${LOW4})万(${LOW4})?|(${MAN_HEAD})万(${LOW4}))$`,
);

/** @param {string} s */
function toInt(s) {
  return Number(String(s).replace(/,/g, ''));
}

/**
 * 「1万2345」「1億2000万」などの 1 つの数(前後に他の文字なし)を数にする。この形でなければ null。
 * exact: 一の位まで書いてある(「1万2345」)なら true、万で終わる(「1億2000万」)なら false。
 * @param {unknown} token
 * @returns {{ value: number, exact: boolean } | null}
 */
export function parseJaCompoundCount(token) {
  if (typeof token !== 'string') return null;
  const m = FULL_RE.exec(token.trim());
  if (!m) return null;
  /** @type {number} */
  let value;
  /** @type {boolean} */
  let exact;
  if (m[1] !== undefined) {
    value = toInt(m[1]) * 100_000_000 + toInt(m[2]) * 10_000 + (m[3] !== undefined ? toInt(m[3]) : 0);
    exact = m[3] !== undefined;
  } else {
    value = toInt(m[4]) * 10_000 + toInt(m[5]);
    exact = true;
  }
  if (!Number.isSafeInteger(value) || value < 0) return null;
  return { value, exact };
}
