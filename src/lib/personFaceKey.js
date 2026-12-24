/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】ニコ生以外の人の鍵(UC… / tw:… / login:…)と、画面で使う 10 桁の番号・ゆっくり顔の鍵の対応
 * 【この箱に入らないもの】番号がぶつかったときのずらし(画面の側の表・ytNicoShim.js)
 * 【書けるstorageキー】なし
 * 【正本宣言】人の鍵 → 10 桁の番号の計算はこのファイルのみ
 */

/**
 * 同じ人にはいつも同じ番号。
 * @param {string} key UC… / tw:… / login:… / name:…
 * @returns {string} 10 桁の数字(先頭は 8)。鍵が空なら ''
 */
export function panelNumberForPerson(key) {
  if (!key) return '';
  let h1 = 0x9e3779b1;
  let h2 = 0x85ebca77;
  for (let i = 0; i < key.length; i += 1) {
    const c = key.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0xc2b2ae3d) >>> 0;
  }
  return String(8000000000 + (((h1 % 100000) * 10000 + (h2 % 10000)) % 1000000000));
}

const SERVICE_PERSON_KEY_RE = /^(?:UC[\w-]{22}$|[a-z]{2}:|login:|name:)/;

/** 公式の順位表の行の鍵(__contrib_0_名前)。利用者 ID が無い人なので、順位が動いても同じ顔になるよう名前で決める。 */
const RANK_ROW_KEY_RE = /^__(?:ad|contrib|gift)_\d+_(?!(?:匿名|名無し)(?:さん)?$)(?=.)/;

/**
 * ゆっくり顔を決める鍵。横の欄・会場・コメビュは番号、レポートと動画の欄はサービスの ID で人を持つので、番号にそろえる。
 * @param {unknown} userId
 * @returns {string}
 */
export function personFaceKey(userId) {
  const s = String(userId || '').trim().replace(RANK_ROW_KEY_RE, 'name:');
  return SERVICE_PERSON_KEY_RE.test(s) ? panelNumberForPerson(s) : s;
}
