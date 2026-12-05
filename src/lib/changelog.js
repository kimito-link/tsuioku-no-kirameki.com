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
    version: '0.1.2374',
    date: '2026-12-04',
    summary: 'YouTube のハイプと関連欄のライブ件数を出せるようにしました',
    platforms: Object.freeze(['youtube']),
    items: Object.freeze([
      'YouTube の通常動画でハイプポイントが出ているとき、横の欄・会場・マーケ分析レポートの「ハイプ」に自動で反映されるようにしました。',
      'YouTube の関連欄でライブ配信中の動画があるとき、横の欄と会場の統計チップに「関連でライブ中 N件」、マーケ分析レポートの関連欄にも1行で出るようにしました。',
      '新しい監視やタイマーは増やさず、値が取れないときは表示しないようにしています。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2373',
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
    version: '0.1.2372',
    date: '2026-12-04',
    summary: 'YouTube など大人数の会場が固まりにくくなりました',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      '会場に人が千人以上並んでいるとき、新しいコメントが届くたびに、すでに表示したコメントまで絵文字を調べ直していた無駄を省きました。YouTube の大人数の配信で、画面が一瞬止まる原因の一つでした。',
      '吹き出しや読み上げに出るコメントは今までと変わりません。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2369',
    date: '2026-12-04',
    summary: 'Twitch録画の続き読み込みと、コメントごとの話題の印',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      'Twitch の録画で、会場や横の欄を下まで送ると、続きのコメントを少しずつ読み足して、人数とコメント件数がどんどん増えていくようにしました（これまでは最初の約50件で止まっていました）。YouTube・ショート・ふわっち・ツイキャスは今までどおり、読める分がすべて出ます。',
      'コメントの1件ごとに「何の話題か」を小さな印で出すようにしました。会場で人をタップしたときの発言一覧、横の欄の「この動画で書いたこと」、ライブの応援タイムライン、コメビュで、同じ言葉を2件以上のコメントが使っているときだけ付きます。',
      '話題の判定はこのPCの中だけで行い、コメント本文を外へ送ることはありません。新しい見張りや定期的な読み直しは足していないので、低スペックのPCでも重くなりにくいままです。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2366',
    date: '2026-12-04',
    summary: 'ふわっちの配信履歴でも、会場にコメントした人が並ぶように',
    platforms: Object.freeze(['whowatch']),
    items: Object.freeze([
      'ふわっちの配信履歴（過去の配信）を開いたとき、会場と横の欄が「0人・この動画のコメントは、まだ読めません」のままになっていたのを直しました。ライブのときと同じ公開の情報から、コメントした人と本文を読んで並べます。ログインは要りません。',
      '読むのは配信履歴1本につき1回だけで、新しい見張りや定期的な読み直しは足していません。話題の1行バーも出ます。コメント本文は外へ送りません。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2365',
    date: '2026-12-04',
    summary: 'Twitch の録画で会場にすぐ人が並び、動画の会場にも話題の1行バー',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      'Twitch の録画を開いたとき、再生がコメントの場所まで進むのを待たずに、最初にコメントした人たちがすぐ会場と横の欄に並ぶようにしました（これまでは 7〜12 秒ほどかかっていました）。',
      '動画・録画の会場（YouTube・ショート・ニコニコ動画・Twitch／Kick の録画など）にも、ライブと同じ「場の空気」の1行バーを出し、いまの話題と雰囲気がひと目で分かるようにしました。',
      '話題と空気の判定はこのPCの中だけで行い、コメント本文を外へ送ることはありません。会場の帯が記録を何度も読み直さないようにしたので、低スペックの PC でも重くなりにくいままです。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2364',
    date: '2026-12-03',
    summary: '失敗のあと続きを読み直し、画面の読み取りを小分けに',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      '横の欄で続きが読めなかったあと、同じ失敗を数え直すのではなく、少し待つかボタンを押すと続きを読み直します。',
      'ショートの続きは、ページが使っている送り先へ送ります。',
      '画面にたくさんのコメントがあるときは、少しずつ読んでから次を読むようにしました。新しい見張りは足していません。',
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
    version: '0.1.2359',
    date: '2026-12-03',
    summary: '動画の会場が開いてすぐ並び、最後まで増えるように',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      '動画・録画のページで会場モードを開いたとき、コメント欄を開いたり「全部読む」を押したりしなくても、最初のコメントした人がすぐ並ぶようにしました。YouTube ショート・通常動画・ニコニコ動画・Twitch／Kick の録画で同じです。',
      '会場や横の欄の一覧を下までスクロールすると、続きのコメントを自動で読み込んで席が増えていくようにしました。途中で読み込みに失敗したり 0 件だったときは少し間をあけて自動でやり直し（5 回続けて読めなければ止まり、押せばまた読みます）、全部読み終わったら止まります。',
      '横の欄の「続きを見る（あと N 人）」は色の付いた「▼ 続きを見る」ボタンになり、全部出し終わると「すべて表示しました」と表示します。',
      'YouTube ショートも通常の動画と同じように、コメントの続きを読み続けます。画面に出ているコメントが 200 件・80 人で止まったり、「続きを読めませんでした」と出て止まることがなくなります。',
      '会場の見出しは、読み込んだ人数のままです。画面に出している60人には戻りません。記録の数は、このPCが読み込んだ件数で、ページに出ているコメントの合計とは別に出します。録画を初めて開いたときも、人が出るまで短い間隔で読み直します。',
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
