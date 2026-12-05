/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】画像の src を「同じかどうか比べる鍵」に短く畳む
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】見た目の鍵(storyLaneTileKey 等)に長い data: URL を入れない判断根拠はこのファイルのみ
 *
 * srcKeyFingerprint.js — 長い data: URL(SVG の顔 約2.5KB)を、比べるための短い鍵に置き換える。
 *
 * ■ なぜ(2026-12-05・遅い PC で会場が重い件)
 *   席・応援マスの「見た目の鍵」は1人ごとに displaySrc をそのまま連結していた。顔の無い人の displaySrc は
 *   SVG の data: URL(約2.5KB)なので、500席の鍵は1回 約1.5MB、段の鍵(join)でさらに同じだけ作る。
 *   会場は記録が届くたびに作り直すので、30秒で約190MB の捨て文字列になり、ごみ集め(GC)で止まっていた
 *   (scripts/measure-venue-load.mjs の MEASURE_ALLOC=1)。
 *
 * ■ どうする
 *   data: で始まる長い src だけ「長さ+2つのハッシュ」の短い鍵にする。同じ文字列なら同じ鍵(比べる用途は変わらない)。
 *   同じ文字列の物は使い回す(上限つき)。http(s) の URL など短い物はそのまま返す。
 */

const LONG_SRC_MIN = 200;
const MEMO_MAX = 8000;
/** @type {Map<string, string>} */
const memo = new Map();

/**
 * @param {string} s
 * @returns {string}
 */
function fingerprint(s) {
  let h1 = 2166136261;
  let h2 = 5381;
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 16777619);
    h2 = (Math.imul(h2, 33) + c) | 0;
  }
  return `data#${s.length}#${(h1 >>> 0).toString(36)}#${(h2 >>> 0).toString(36)}`;
}

/**
 * 比べるための src の鍵。長い data: URL は短い鍵、それ以外はそのまま。
 * @param {unknown} src
 * @returns {string}
 */
export function srcCompareKey(src) {
  const s = typeof src === 'string' ? src : String(src ?? '');
  if (s.length < LONG_SRC_MIN || !s.startsWith('data:')) return s;
  const hit = memo.get(s);
  if (hit !== undefined) return hit;
  const k = fingerprint(s);
  memo.set(s, k);
  if (memo.size > MEMO_MAX) {
    const oldest = memo.keys().next().value;
    if (oldest !== undefined) memo.delete(oldest);
  }
  return k;
}
