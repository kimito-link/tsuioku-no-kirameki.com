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
    version: '0.1.2359',
    date: '2026-12-03',
    summary: '動画の会場が開いてすぐ並び、最後まで増えるように',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      '動画・録画のページで会場モードを開いたとき、コメント欄を開いたり「全部読む」を押したりしなくても、最初のコメントした人がすぐ並ぶようにしました。YouTube ショート・通常動画・ニコニコ動画・Twitch／Kick の録画で同じです。',
      '会場や横の欄の一覧を下までスクロールすると、続きのコメントを自動で読み込んで席が増えていくようにしました。途中で読み込みに失敗したり 0 件だったときは少し間をあけて自動でやり直し（5 回続けて読めなければ止まり、押せばまた読みます）、全部読み終わったら止まります。',
      '横の欄の「続きを見る（あと N 人）」は色の付いた「▼ 続きを見る」ボタンになり、全部出し終わると「すべて表示しました」と表示します。',
      '一度にたくさん読みに行かないので、低スペックの PC でも固まりにくいままです。新しい許可・監視（MutationObserver）は追加していません。',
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
  }),
  Object.freeze({
    version: '0.1.2339',
    date: '2026-12-03',
    summary: '内部テストを強化しました',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      '境界値や空の値、不正な入力、大きな値を使った自動テストを追加しました。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2338',
    date: '2026-12-03',
    summary: 'ミックスや再生リストの曲送りでも「記録」が一瞬 0 にならないように',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      'YouTube のミックスや再生リストで次の動画へ移るとき、スナップショット未着やコメント読み込み待ちのあいだに「記録」が一瞬 0 と点滅することがありました。全サービス共通の判定で、読み込み完了までは「読み込み中」または前の値を維持するようにしました。',
      '本当に 0 件の動画は、読み込みが終わって数秒たつと 0 と表示されます。新しい許可・通信・監視（MutationObserver）は追加していません。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2337',
    date: '2026-12-03',
    summary: '内部テストを強化しました',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      '境界値や空の値、不正な入力、大きな値を使った自動テストを追加しました。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2336',
    date: '2026-12-02',
    summary: 'ライブ会場の吹き出しとPICK UPも気持ちの色で分かりやすく',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      'ライブ配信の会場モードで流れる席の吹き出しと PICK UP 枠に、動画モードと同じ感情の色分け（枠と薄い背景色）を全サービス共通で付けました。',
      '文字の読みやすさと PICK UP のオレンジバッジはこれまでと同じです。本文が空のコメントやギフトの自動文には色を付けません。新しい許可・通信・監視は使いません。',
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
