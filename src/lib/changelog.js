/**
 * 拡張の更新履歴データと semver 比較ヘルパ。
 * 直近20バージョンのみ同梱（旧版は changelog-archive.js）。
 *
 * 設計（0.1.12 D: 更新履歴 popup 表示）:
 *   ・version 文字列・日付・概要・項目配列を JSON-like なデータ構造で保持。
 *   ・popup-entry.js が <details id="changelogPanel"> の中身として描画する。
 *   ・各項目は HTML を含まずプレーンテキスト。
 *   ・platforms（任意・0.1.2286）: 特定のサービスだけの版に、そのサービスの ID（PLATFORM_METRIC_IDS）を並べる。
 *     全サービス共通の版には付けない。お知らせ・更新履歴の一言の出し分けは、まずこの印で決める（whatsNewNotice.js）。
 *     一言にサービス名が出るが中身は全サービス向けの版は ['all']（1つだけ・0.1.2290）。
 *
 * @typedef {{
 *   version: string,
 *   date: string,
 *   summary: string,
 *   items: readonly string[],
 *   platforms?: readonly string[]
 * }} ChangelogEntry
 */

/** @type {readonly ChangelogEntry[]} */
export const EXTENSION_CHANGELOG = Object.freeze([
  Object.freeze({
    version: '0.1.2368',
    date: '2026-12-04',
    summary: '公式の数字を横の欄・会場・レポートの既存チップにそろえました',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      '登録者・フォロワー・サポーター数を、横の欄と会場のいつもの数字の並びに出すようにしました（ライブと動画の両方・値が取れたときだけ表示）。',
      'YouTube ライブの高評価数、TikTok ライブのいいね数、ツイキャスの MP、ニコ生のタイムシフト予約数、TikTok 動画の保存数、ニコニコ動画のニコニ広告を同じ並びで読めるようにしました。',
      'SHOWROOM のイベント順位チップの中に、上の順位との差と残り日数を合わせて表示するようにしました。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2363',
    date: '2026-12-03',
    summary: 'ライブ会場の気持ちの色分けと、口コミのような1行の空気バーを整えました',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      'ライブ会場の吹き出し（全方向）と PICK UP に、色が近くても見分けやすい小さな印を添え、吹き出しが消えたあとも席の左端に控えめな色線を残すようにしました。',
      '会場のヘッダー下の「場の空気」を、いまの話題と雰囲気を一言で読める1行のスリムな帯にまとめました。横の欄を閉じているときも直近のコメントから更新されます。',
      'スマホの会場画面の吹き出しにも同じ気持ちの色分けを入れました。判定はこのPC・端末の中だけで行い、コメント本文を外へ送ることはありません。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2360',
    date: '2026-12-03',
    summary: '内部の検査を強化しました',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      '日々の更新で不具合が入りにくいよう、自動チェックを追加しました。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2358',
    date: '2026-12-03',
    summary: '品質の自動確認を足しました',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      '対応している配信のライブと動画のページを、ネットに出さずに見本で確かめるようにしました。画面や動きは変わりません。',
      '画面の文言と、文字の読みやすさを自動で確かめるようにしました。いまの文面と見た目はそのままです。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2357',
    date: '2026-12-03',
    summary: '内部テストの追加のみ。動作の変更はありません',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      '内部テストの追加のみです。動作の変更はありません。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2356',
    date: '2026-12-03',
    summary: '内部テストを追加しました',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      'テストの追加のみで、拡張の動きは変わりません。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2355',
    date: '2026-12-03',
    summary: 'テストの追加',
    items: Object.freeze([
      'テストの追加のみで、拡張の動きは変わりません。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2353',
    date: '2026-12-03',
    summary: '紹介ページの本文を更新しました',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      '紹介ページの本文に、動画・録画の会場と「記録」、場の空気、タブ切り替え時の表示、会場の吹き出しの色、マーケ分析の割合、TikTok LIVE の配信情報の取得についての説明を追記しました。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2352',
    date: '2026-12-03',
    summary: '内部テストを強化しました',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      '境界値や空の値、不正な入力、大きな値を使った自動テストを追加しました。画面や動きは変わりません（v0.1.2352）。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2351',
    date: '2026-12-03',
    summary: 'マーケ分析レポートの割合と記録時刻の計算を改善しました',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      '応援した人の割合や、未取得・極端な値があるときの計算を正しく扱うようにしました。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2350',
    date: '2026-12-03',
    summary: 'TikTok LIVE で配信情報やコメントが取れない不具合を修正',
    platforms: Object.freeze(['tiktok']),
    items: Object.freeze([
      'TikTok LIVE で配信情報の取得が 403 になり、コメント記録・横の欄・マーケHTML が動かない不具合を修正しました。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2349',
    date: '2026-12-03',
    summary: '視聴ページを離れたときの欄の終了判定を改善しました',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      '時刻に不正な値が混ざっても、正常な時刻で欄を閉じる判定を続けるようにしました。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2348',
    date: '2026-12-03',
    summary: '全サービスのギフト・メンバー・サブスク自動文の色分け除外を拡張',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      'ライブ会場の吹き出しで、ニコ生のアイテム贈呈、YouTube のメンバーシップ加入・ギフト、Twitch の Bits・サブスク・ギフトサブ、Kick の KICKs・サブスク自動文に感情の色が付かないようにしました。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2347',
    date: '2026-12-03',
    summary: '内部テストを強化しました',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      '境界値や空の値、不正な入力、大きな値を使った自動テストを追加しました。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2346',
    date: '2026-12-03',
    summary: '最新版への更新内容をそろえました',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      '安全な更新の仕組みを含む最新版に、版番号と更新内容をそろえました。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2345',
    date: '2026-12-03',
    summary: 'マーケ分析レポートに、全体の何%とギフトの割合を戻す',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      'マーケ分析レポートの先頭のまとめに、コメントした人が全体の何%かを戻しました。ニコ生では来場者数のうちの割合、来場が取れないサービスでは視聴者数の山（または再生数）のうちの割合です。分母が分からないときは「—」と出し、計算できない数字は出しません。',
      'ギフトやスパチャなどの応援は、コメントした人のうち何%が贈ったかを、同じまとめのカードと文に小さく出します。',
      '途中からしか記録できていない配信では、視聴維持率を番組の始まりではなく記録できた区間で見ます。記録が短いときは「—（記録が短いため判定できません）」とし、全部見たように見える100%と、ごく短い平均が同時に出ないようにしました。ライブでも動画でも、対応しているどのサービスでも同じです。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2344',
    date: '2026-12-03',
    summary: '内部テストを強化しました',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      '境界値や空の値、不正な入力、大きな値を使った自動テストを追加しました。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2343',
    date: '2026-12-03',
    summary: 'URL判定や統計表示など6件の不具合を修正しました',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      '公式ホスト判定の厳密化や、統計時刻の未取得表示（「—」）、異常値入力時の計算保護など6件の不具合を修正しました。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2342',
    date: '2026-12-03',
    summary: 'ギフトやスパチャの自動文には感情の色を付けないように調整',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      'ライブ会場の吹き出しで、ニコ生のアイテム名付きギフト自動文や YouTube のスーパーチャット・メンバー加入、Twitch の Bits 自動文に感情の色が付かないよう判定を広げました。',
      '通常コメントの色分けと PICK UP のオレンジバッジはそのままです。新しい許可・通信・監視は使いません。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2341',
    date: '2026-12-03',
    summary: '内部テストを強化しました',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      '境界値や空の値、不正な入力、大きな値を使った自動テストを追加しました。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2340',
    date: '2026-12-03',
    summary: '内部テストを強化しました',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      '境界値や空の値、不正な入力、大きな値を使った自動テストを追加しました。',
    ]),
  })
]);


/**
 * 先頭（最新）の changelog エントリを返す。
 * @returns {ChangelogEntry}
 */
export function getLatestChangelogEntry() {
  return EXTENSION_CHANGELOG[0];
}

/**
 * `MAJOR.MINOR.PATCH` の semver を数値として比較する。
 *   compareSemver('0.1.10', '0.1.9') > 0  // 文字列比較だと逆になるので注意
 * @param {string} a
 * @param {string} b
 * @returns {number} a > b で正、a < b で負、同値で 0
 */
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
