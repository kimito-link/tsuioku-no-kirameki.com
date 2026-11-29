/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】録画(ツイキャス・Kick)の人の id からハンドルを取り出すこと
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】録画の人の id(tc:screen / kk:@slug)→ハンドルの変換はこのファイルだけ(v0.1.2280)
 */

/**
 * 録画の人の id(tc:aqua2207 / kk:@slug)から、@ を外したハンドル(小文字)。名前だけの id(kk:名前)は ''。
 * @param {unknown} id
 * @returns {string}
 */
export function vodHandleOfId(id) {
  const m = /^(?:tc:|kk:@)(\S+)$/.exec(String(id || '').trim());
  return m ? m[1].toLowerCase() : '';
}
