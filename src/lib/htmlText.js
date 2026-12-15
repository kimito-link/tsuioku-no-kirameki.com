/**
 * htmlText.js — HTML に文字列を流し込むときの最小の共有部品(純粋関数)。
 *
 * ★なぜ要るか(2026-09-14)
 *   escapeHtml は supportTimelineHtml.js / venueBar.js に、safeHttpUrl は
 *   eventRankingReportModel.js に、同じ本体の sanitizeHttpUrl が4ファイルに、
 *   と【同じ関数が7箇所】に散っていた。2026-09-06 にも別の5関数(esc / num /
 *   safeHttpUrl / retentionRate / freshnessText)を /live/ で重複実装した実害がある。
 *   web-ios-android/CLAUDE.md 基準⑥「2箇所目を書く前に1つ目を呼び出せないか」に
 *   従い、ここを正本(ESTABLISH_REHOME)にする。★新しく同じものを書かず、ここを import する。
 *
 * ■ この箱に入るもの: 「文字列 → HTML に安全に置ける文字列」の変換だけ。
 *   (短く切るときに絵文字を割らない safeSlice も、化けた文字を画面に置かないためにここに置く)
 *   URL の意味的な検疫(ニコ生ユーザーページだけ通す等)は各 API モジュールの責務で、ここには入れない。
 */

/**
 * HTML の特殊文字 5 種を実体参照にする。
 * ★これは「タグとして解釈されない」だけを保証する。href/src に入れる値は safeHttpUrl も通すこと
 *   (javascript: は < > " ' を含まないので、エスケープしても href として有効なまま)。
 * @param {unknown} s
 * @returns {string}
 */
export function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * http(s) で始まる URL だけ通す。それ以外(javascript: / data: / 相対 / 空)は '' に倒す。
 * @param {unknown} v
 * @returns {string}
 */
export function safeHttpUrl(v) {
  const s = String(v == null ? '' : v).trim();
  return /^https?:\/\//i.test(s) ? s : '';
}

/**
 * v0.1.2226: 桁区切りの整形係を1つだけ作って使い回す(出る文字は toLocaleString('ja-JP') と同じ=仕様上同じ整形係)。
 *   Chrome では toLocaleString('ja-JP') が呼ぶたびに整形係を作り直し、1回約9.5µs(使い回すと約0.26µs・箱の実測)。
 *   横の欄は描き直しのたびに全タイルの数字(🎁/📣/💬・+N件)を整形するので、遅い PC で積み上がっていた。
 */
const JA_NUMBER_FORMAT = typeof Intl !== 'undefined' && typeof Intl.NumberFormat === 'function' ? new Intl.NumberFormat('ja-JP') : null;

/**
 * 整数を日本語ロケールの桁区切りで(12757 → "12,757")。数にならないものは "0"。
 * @param {unknown} n
 * @returns {string}
 */
export function formatNumberJa(n) {
  const v = Number(n);
  const x = Number.isFinite(v) ? v : 0;
  return JA_NUMBER_FORMAT ? JA_NUMBER_FORMAT.format(x) : x.toLocaleString('ja-JP');
}

/**
 * `String(s).slice(0, end)` と同じ。ただし絵文字(2つで1文字)の途中で切らない。
 * `slice(0, n)` は、切れ目が絵文字の真ん中に来ると半分だけ残って「�」や □ に化ける。
 * 長さの数え方は slice と同じ(UTF-16 の単位)のまま、切れ目が真ん中なら 1 つ手前で切る。
 * @param {unknown} s
 * @param {number} end
 * @returns {string}
 */
export function safeSlice(s, end) {
  const t = String(s ?? '');
  const n = Math.max(0, Math.floor(Number(end) || 0));
  if (t.length <= n) return t;
  const code = t.charCodeAt(n - 1);
  // 切れ目のすぐ前が上位サロゲートなら、その対は残さない
  return code >= 0xd800 && code <= 0xdbff ? t.slice(0, n - 1) : t.slice(0, n);
}
