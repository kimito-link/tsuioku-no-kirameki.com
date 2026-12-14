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
    version: '0.1.2469',
    date: '2026-12-14',
    summary: '1回のギフトが2回分に数えられる不具合を直しました',
    platforms: Object.freeze(['niconico']),
    items: Object.freeze([
      'ギフトを1回贈ると回数とptが2回分になっていたのを、1回分で数えるようにしました',
      'コメビュにギフトの行が2行出ていたのを、本当のギフト名の1行だけにしました',
      '会場の投げ演出・効果音・読み上げが1回のギフトで2回出ていたのを1回にしました',
      '同じ人が続けて2回贈ったときは、今までどおり2回として数えます',
    ]),
  }),
  Object.freeze({
    version: '0.1.2468',
    date: '2026-12-14',
    summary: '連投しても自分のコメントの印が消えにくく',
    platforms: Object.freeze(['niconico']),
    items: Object.freeze([
      '横の欄やポップアップから続けてコメントを送ったとき、届いた自分のコメントに「自分のコメント」の印が付かないことがあったのを直しました',
      'ページの入力欄と横の欄から同時に送ったときや、2つの配信を同時に記録しているときも、自分の投稿の控えが上書きで消えないようにしました',
    ]),
  }),
  Object.freeze({
    version: '0.1.2467',
    date: '2026-12-14',
    summary: '別の窓で変えた名前読みにコメビュが追従',
    platforms: Object.freeze(['niconico']),
    items: Object.freeze([
      '会場やもう1つのコメビュで名前読みを切り替えると、開いたままのコメビュも次の声からその設定で読むようにしました',
      'コメビュの「名前読み」ボタンの表示も、別の窓で変えた設定に合わせて描き直すようにしました',
    ]),
  }),
  Object.freeze({
    version: '0.1.2466',
    date: '2026-12-14',
    summary: '海外通貨のスパチャ額の読み取りと並び順を直しました',
    platforms: Object.freeze(['youtube']),
    items: Object.freeze([
      '動画のスーパーサンクスで NT$・HK$・CA$・A$・R$・₩・₹ などの金額が消えていたのを、ライブのスパチャと同じ表で読むようにしました',
      '応援者のアイコン列（ギフト段）で、ウォンなど違う通貨の数字をそのまま円と比べていたのを、円のめやすで並べるようにしました',
    ]),
  }),
  Object.freeze({
    version: '0.1.2465',
    date: '2026-12-14',
    summary: '同じギフトの2回投げが1回になるのを直しました',
    platforms: Object.freeze(['niconico']),
    items: Object.freeze([
      '同じ人が同じギフトを続けて2回贈ったとき、コメント欄の文が同じでも2回として数えるようにしました',
      '同じコメントを2回読んだときは、これまでどおり1回だけ数えます',
      '会場で、1回のギフトの投げ演出・効果音・読み上げが2回出ることがあったのを1回にしました',
      'コメビュで、1回のギフトが2行出て2回読まれることがあったのを1回にしました',
      '同じ人が本当にもう一度贈ったときは、これまでどおりもう一度出ます',
    ]),
  }),
  Object.freeze({
    version: '0.1.2464',
    date: '2026-12-14',
    summary: 'チャンネル放送でも数字が速く変わり、コメントも流れます',
    items: Object.freeze([
      'チャンネル放送(watch/ch…)でも、パネルの数字カードが通常の放送と同じ速さで更新されるようになりました',
      'チャンネル放送でも、ポップアップを開いている間にプレビューへコメントが流れるようになりました',
      '同じ人が同じギフトを3分以内に2回投げたとき、届く順によって1回しか数えられないことがあったのを直しました',
      '2回目のギフトが別の人の投げとして分かれて数えられることがあったのを直し、同じ人の回数とptにまとめるようにしました',
      '「www笑」「8888w」の後ろの w や 笑 も、まとめて「わら」と読むようになりました',
      '絵文字や顔文字をはさんで同じ言葉が3回続いても、2回までに縮めて読むようになりました',
    ]),
  }),
  Object.freeze({
    version: '0.1.2463',
    date: '2026-12-14',
    summary: 'チャンネル放送でも応援演出が watch 画面に出ます',
    platforms: Object.freeze(['niconico']),
    items: Object.freeze([
      'チャンネル放送(ch…)で watch 画面に埋め込んだパネルから、応援の演出が watch 画面側にも届くようになりました',
    ]),
  }),
  Object.freeze({
    version: '0.1.2462',
    date: '2026-12-14',
    summary: 'チャンネル放送でも応援ライブビューを開けます',
    platforms: Object.freeze(['niconico']),
    items: Object.freeze([
      'チャンネル放送(ch…)の配信でも、応援ライブビューが開いて記録が表示されるようになりました',
      '状態ページの配信カードに、チャンネル放送でも「応援ライブビューを開く」ボタンが出るようになりました',
    ]),
  }),
  Object.freeze({
    version: '0.1.2461',
    date: '2026-12-14',
    summary: 'チャンネル放送のタブでもサイドパネルが配信を見つけます',
    platforms: Object.freeze(['niconico']),
    items: Object.freeze([
      'チャンネル放送（watch/ch…）のタブを前面にすると、サイドパネルがその配信に切り替わるようにしました',
      'チャンネル放送のタブを見ているのに、別のタブの配信がサイドパネルに出ることがなくなりました',
      'チャンネル放送（watch/ch…）だけを開いているときも、状態ページの視聴中の一覧に載るようにしました',
      'チャンネル放送でも、状態ページに埋め込みのポップアップと会場が出るようにしました',
    ]),
  }),
  Object.freeze({
    version: '0.1.2460',
    date: '2026-12-14',
    summary: 'チャンネル放送でもコメント数が戻らなくなりました',
    platforms: Object.freeze(['niconico']),
    items: Object.freeze([
      'チャンネル放送で、記録したコメント数の表示が一瞬少なく戻ることがなくなりました',
      'チャンネル放送でも、ポップアップを閉じている間に応援プレビューのコメントが流れ続けるようになりました',
      'チャンネル放送でも、応援ライブビューに応援者ランキングと投げ一覧が出るようになりました',
      'チャンネル放送でも、応援ライブビューに室温と記録サマリの推移が出るようになりました',
    ]),
  }),
  Object.freeze({
    version: '0.1.2459',
    date: '2026-12-14',
    summary: 'チャンネル放送でも過去コメントを遡って取得',
    platforms: Object.freeze(['niconico']),
    items: Object.freeze([
      'チャンネル放送のページを途中から開いたとき、配信開始までの過去コメントを遡って取り込まなかったのを直しました',
      'チャンネル放送で、取りこぼしたコメントを後から追いかけて取る処理が動いていなかったのを直しました',
      'チャンネル放送のHTMLレポートで、ギフトや広告で応援した人の数が数えられていなかったのを直しました',
      'チャンネル放送のHTMLレポートで、公式の来場者数・コメント数と来場の推移を読まずに出していたのを直しました',
    ]),
  }),
  Object.freeze({
    version: '0.1.2458',
    date: '2026-12-14',
    summary: 'チャンネル放送でもパネルのレーンと数字が更新',
    platforms: Object.freeze(['niconico']),
    items: Object.freeze([
      'チャンネル放送のページで、パネルの応援レーンやランキングの列が自動で更新されなかったのを直しました',
      'チャンネル放送のページで、パネル上段の記録・同接・来場の数字が「—」のまま残ることがあったのを直しました',
    ]),
  }),
  Object.freeze({
    version: '0.1.2457',
    date: '2026-12-14',
    summary: 'チャンネル放送の裏タブで別の配信を出さない',
    platforms: Object.freeze(['niconico']),
    items: Object.freeze([
      'チャンネル放送のページを裏のタブで開いていると、ページ内パネルが前面のタブの別の配信を表示することがあったのを直しました',
      'チャンネル放送のページで別の配信へ移ったときも、パネルが新しい配信へ切り替わるようにしました',
    ]),
  }),
  Object.freeze({
    version: '0.1.2456',
    date: '2026-12-14',
    summary: 'ページで送った自分のコメントの印が消えないように',
    platforms: Object.freeze(['niconico']),
    items: Object.freeze([
      '記録中にページの入力欄から送ったコメントが、届いても自分のコメントだと分からなくなることがあったのを直しました',
    ]),
  }),
  Object.freeze({
    version: '0.1.2455',
    date: '2026-12-14',
    summary: '会場やパネルのアイコンが白いまま残るのを直しました',
    platforms: Object.freeze(['niconico']),
    items: Object.freeze([
      '名前とアイコンを調べ終えた直後に、コメントの記録が古い一覧で上書きして、アイコンが白い丸のまま一日ほど埋まらないことがあったのを直しました',
      '入室した人や新しくコメントした人の名前・アイコンが、同時に届いた別の更新で消えることがあったのを直しました',
      'フォロー数を調べた結果の一部が、同時に調べていた別の結果で上書きされて消えることがあったのを直しました',
    ]),
  }),
  Object.freeze({
    version: '0.1.2454',
    date: '2026-12-14',
    summary: 'ギフトが消えたり二重に数えられるのを直しました',
    platforms: Object.freeze(['niconico']),
    items: Object.freeze([
      'ギフトが続けて届いたとき、先に届いた分が上書きされて記録から消えることがあったのを直しました',
      '通信がつながり直したときに、同じギフトが二重に記録されて回数やptが増えることがあったのを直しました',
    ]),
  }),
  Object.freeze({
    version: '0.1.2453',
    date: '2026-12-14',
    summary: '同じギフトが2回数えられないように',
    platforms: Object.freeze(['niconico']),
    items: Object.freeze([
      '同じ1回のギフトが、送り主別の一覧で2人に分かれて回数とポイントが倍になることがあったのを直しました',
      'コメント欄の「〜さんがギフトを贈りました」と配信の受信データの両方から届いても、1回として数えます',
    ]),
  }),
  Object.freeze({
    version: '0.1.2452',
    date: '2026-12-14',
    summary: '会場の読み上げが名前読みの切り替えに追従します',
    items: Object.freeze([
      'コメビュで名前読みを切り替えると、開いたままの会場の声も次のコメントから切り替わるようになりました',
      'コメビュで人ごとの声を変えたときも、会場を開き直さずに次のコメントから新しい声で読むようになりました',
      '「w w w w」のように空白で区切った笑いも、続けて書いた「www」と同じく「わらわら」と読むようになりました',
    ]),
  }),
  Object.freeze({
    version: '0.1.2451',
    date: '2026-12-14',
    summary: '名前読みでニックネームを読むようにしました',
    items: Object.freeze([
      'コメビュでその人に付けたニックネームが、名前読みをONにしたときの声には使われず、元の名前のまま読まれていたのを直しました',
      '読みにくい名前に読み仮名のニックネームを付けたり、匿名さんに名前を付けたりすると、一覧と同じ名前で読み上げます',
    ]),
  }),
  Object.freeze({
    version: '0.1.2450',
    date: '2026-12-14',
    summary: 'YouTubeの保存ファイル名の化けを直しました',
    platforms: Object.freeze(['youtube']),
    items: Object.freeze([
      'YouTubeの配信の記録やマーケ分析を保存するとき、配信タイトルの40字目にかかる絵文字が半分に切れて、ファイル名の最後に「�」が出ていたのを直しました',
      '半分に切れてしまう絵文字はファイル名に入れないようにしたので、保存したファイルの名前が化けずに読めます',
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
