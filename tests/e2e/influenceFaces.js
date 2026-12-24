/**
 * 計器: 人数の控えがある人の顔に、どの場所でも札が出ているか(src/lib/influenceFaceAudit.js)。
 * 横の欄・会場の拡張ページで呼ぶ。札が抜けた顔・人数を取りに行けていない顔があれば、その人の鍵と場所の数で赤になる。
 * @param {import('@playwright/test').Page} ext 拡張のページ(yt-sidepanel.html など)
 * @param {import('@playwright/test').Expect} expect
 * @param {{ label: string, counted?: boolean, unread?: boolean }} opts counted: 人数のある顔が1つ以上あるはずのとき true / unread: false で「人数を取りに行けていない顔」を見ない(人数の問い合わせ先を作っていない試験)
 */
export async function expectInfluenceFacesShown(ext, expect, { label, counted = false, unread = true }) {
  await expect
    .poll(async () => {
      const r = await ext.evaluate(() => /** @type {any} */ (globalThis).__nlsInfluenceFaceAudit?.());
      if (!r) return null;
      return { faces: r.faces > 0, counted: counted ? r.withCount > 0 : true, missing: r.missing, missingKeys: r.missingKeys, unread: unread ? r.unread : 0, unreadKeys: unread ? r.unreadKeys : [], unregisteredAt: r.unregisteredAt };
    }, { timeout: 20_000, message: `${label}: 人数の控えがある顔に札が出て、人数を取りに行けていない顔・札の部品を通っていない顔が無い` })
    .toEqual({ faces: true, counted: true, missing: 0, missingKeys: [], unread: 0, unreadKeys: [], unregisteredAt: [] });
}
