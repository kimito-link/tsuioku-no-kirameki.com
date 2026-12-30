/**
 * 【層】L0 判定層(I/O は get の注入だけ)
 * 【この箱に入るもの】前の画面が残したテール(nls_ctail_<lv>)を読み、「無かった」と「読めなかった」を分けて返す処理
 * 【この箱に入らないもの】テールへ足す・畳み込む(commentTailBuffer.js)・読めなかった束を持ち直す(content-entry.js)
 * 【書けるstorageキー】なし
 *
 * ■ なぜ要るか(2026-12-27)
 *   時間切れを「テールは空」として始めていたので、次の1束がテールを新しい行だけで上書きし、
 *   まだ畳み込んでいない前の行(ふつう200行まで・畳み込みの失敗が続くと1万行まで)が記録から消えた。
 */

/**
 * @param {string} key テールの storage キー
 * @param {(key: string) => Promise<Record<string, unknown> | undefined>} get
 * @returns {Promise<{ ok: true, rows: any[] } | { ok: false, error: unknown }>} ok:false のときは、テールを書いてはいけない
 */
export async function readPersistedTail(key, get) {
  try {
    const bag = await get(key);
    if (!bag || typeof bag !== 'object') return { ok: false, error: new Error('tail read returned nothing') };
    const rows = bag[key];
    return { ok: true, rows: Array.isArray(rows) ? rows : [] };
  } catch (error) {
    return { ok: false, error };
  }
}
