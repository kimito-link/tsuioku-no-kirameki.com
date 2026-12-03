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
  }),
  Object.freeze({
    version: '0.1.2335',
    date: '2026-12-02',
    summary: '会場の表示が軽くなりました',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      'コメントや視聴者が多い配信・動画でも、会場の表示と読み取りが固まりにくくなりました（見た目・並び順・数字はこれまでと同じです）。',
      '新しい許可・外部通信・監視（MutationObserver）は追加していません。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2334',
    date: '2026-12-02',
    summary: 'タブや動画の切り替えで「記録」や会場が一瞬 0 や空にならないように',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      '横の欄でタブや窓を切り替えたときや別の動画・配信へ移ったときに、読み込みが終わる前のあいだ「記録」の数字や会場の顔が一瞬 0 や空に見えていました。全サービス共通で、読み込み前は前の値または「読み込み中」を出し、古い読み取り結果が新しい表示を上書きしないようにしました。',
      '見た目・並び順はこれまでと同じです。新しい許可・外部通信・監視（MutationObserver）は追加していません。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2333',
    date: '2026-12-02',
    summary: '混んでいる配信でも横の欄が固まりにくくする',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      'コメントが多い配信で、横の欄の顔の並びを毎回作り直し・寸法の再計測をしていて重くなっていました。変わった顔だけ更新し、寸法が変わったときだけ測るようにして、連続更新は1フレームに1回へまとめました。',
      '話題の集計と場の空気（気持ちの色）も、毎回全件を数え直さず新しく来たコメントの分だけ足すようにしました。',
      '見た目・並び順・表示する項目はこれまでと完全に同じです。新しい許可や通信、新しい監視やタイマーは使いません。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2332',
    date: '2026-12-02',
    summary: '録画の記録件数が途中で減らないように修正',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      'Twitchなどの録画・動画で、チャットの古い行が画面から消えると「記録」の数字が減っていました。読み込んだコメントを動画ごとに貯め、同じコメントを重複して数えないようにしました。',
      'タブやページを開き直しても保存済みのコメントへ足します。会場の参加者は保存した記録から戻し、人数の上限を設けません。',
      'コメントはこのPC内に記録します。新しい許可・外部通信・監視は追加していません。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2331',
    date: '2026-12-02',
    summary: 'YouTube のスクショと、ツイキャス録画の「記録」を直す',
    platforms: Object.freeze(['youtube', 'twitcasting']),
    items: Object.freeze([
      'YouTube の「📷 スクショ」が、どんな理由でも「キャプチャに失敗しました。」としか出ませんでした。映像がまだ映っていないとき（開いた直後・広告の切り替わり・配信の開始待ち）は、すぐ失敗にせず、映像が出るのを最大2秒ほど待つようにしました。映っている動画が複数あるときは、映っているほうを選びます。',
      '撮れなかったときは、「映像がまだ出ていません」「動画のページと通信できません」など、理由と次にすることを日本語で出します。',
      'ツイキャスの録画ページでは、公式のコメント欄が最初は数件しか出ないため、「記録」が 0 や — のままのことがありました。ページ自身がコメント欄に使っているコメント一覧を、0.35秒ずつあけて最後まで読み足し、記録に入れます。録画ページを開いたときに、ツイキャスのコメント一覧を読む通信が増えます（ページが使うのと同じ口で、新しい許可はありません）。',
      'ツイキャスが見せるコメントは、新しい方から約1,000件までです。それより前のコメントは、ページにも出ていないので入りません。ログインが必要な録画は、ログインしていないとコメントが読めません。',
      '会場・横の欄・ポップアップ・内訳の動きは変えていません。新しい監視や常駐のタイマーは使いません。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2330',
    date: '2026-12-02',
    summary: '会場の顔タップで詳細を開きやすくし、SHOWROOMの重なりを直す',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      '会場モードで顔をタッチでタップしたとき、指が少し動いただけでスクロール扱いになって詳細が開かないことがありました。短いタップは詳細が開くようにし、IDが無い席でも名前とコメントから詳細を開けるようにしました（どのサービスでも同じです）。',
      'SHOWROOMの視聴ページで、右下の「🏟 会場モード」ボタンが公式のギフト・コメントボタンに重なっていました。重ならない位置へ少し上にずらしました（ほかのサービスの位置は変えていません）。',
      '新しい許可や通信、新しい監視やタイマーは使いません。',
    ]),
  }),
  Object.freeze({
    version: '0.1.2329',
    date: '2026-12-02',
    summary: '動画の会場を、ボタンを押さずにスクロールだけで最後まで見られるように',
    platforms: Object.freeze(['all']),
    items: Object.freeze([
      '動画の会場で、下までスクロールすると続きの人が自動で並ぶようにしました。「続きを見る」を押さなくても増えます（押しても同じです）。YouTube はコメントの続きも、会場をスクロールした分だけ読みます。開いて見ているだけでは読みに行きません。',
      '動画の会場が80人で止まっていたのを直しました。横の欄と同じ記録から、読めた人を全員並べます。',
      'YouTube で、会場で読んだあとにページを普通にスクロールしても、記録が増えるようにしました。同じコメントを二重に数えません。',
      '記録の札の小さな文字を、サービスごとに「下へスクロールで増える」「💬を開くと増える」「再生すると増える」「読める分は読み込み済み」「この動画はまだ読めません」に分けました。空の会場の案内も、何をすれば並ぶかを書きました。',
      'YouTube のミックスで曲を送った直後に別のタブや窓へ移って戻ると、横の欄が「記録 0」と「同時視聴者数」の形になったまま数秒止まることがありました。動画の形のままにし、動画のページで同時視聴者数の札に再生数が入るときは「再生数」と出します。',
      '新しい許可は使いません。会場の下端が見えたかどうかを見る仕組みを1つだけ使い、通信は2秒に1回までです。',
    ]),
  }),
  
  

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
