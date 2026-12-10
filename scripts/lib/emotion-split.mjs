/**
 * 先生役の印を3つに分ける決まり(学習と計器で同じものを使う)。
 * 文の中身から決めるので、何度動かしても同じ文は同じ側に入る。
 *   test  … 5件に1件。温度計の計器が使う。学習にも補正の表にも使わない
 *   calib … 5件に1件。補正の表(間違え方)を作る。学習には使わない
 *   train … 残り。判定器の学習に使う
 */
export function splitOf(text) {
  let h = 0x811c9dc5;
  const s = String(text).normalize('NFKC').trim();
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  const r = (h >>> 0) % 5;
  return r === 0 ? 'test' : r === 1 ? 'calib' : 'train';
}
