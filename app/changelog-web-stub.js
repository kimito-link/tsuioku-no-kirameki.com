// @ts-nocheck
/**
 * 純Web版 応援ライブビュー(app/dist/live-view.js)用の changelog 差し替え。
 *   拡張の更新履歴(src/lib/changelog.js・約25KB)は拡張の利用者向けの表示で、スマホの閲覧画面では出さない。
 *   これを束に入れると、拡張だけの版上げ/履歴追記でも live-view の中身が変わり Vercel の再ビルドが走る。
 *   scripts/build.mjs の live-view ターゲットだけが changelog.js をこのファイルへ差し替える。
 *   export の形は changelog.js と同じ(呼び出し側は空・undefined に耐える)。
 */
export const EXTENSION_CHANGELOG = Object.freeze([]);
export function getLatestChangelogEntry() {
  return undefined;
}
export function compareSemver(a, b) {
  const pa = String(a || '0.0.0').split('.').map((n) => Number(n) || 0);
  const pb = String(b || '0.0.0').split('.').map((n) => Number(n) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va !== vb) return va - vb;
  }
  return 0;
}
