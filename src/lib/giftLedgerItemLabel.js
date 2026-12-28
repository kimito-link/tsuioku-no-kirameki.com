/**
 * マーケHTMLの贈り物の一覧(「Bits・サブスクの履歴」・「応援者とギフト」)に出すアイテムの名前(表示だけ)。
 *
 * 【この箱に入るもの】記録のアイテム名 → 一覧の文字の言い換え
 * 【この箱に入らないもの】保存の名前・台帳の数(marketingGiftThrowLedger.js / ytGiftToNico.js は変えない)
 *
 * Twitch のまとめ贈りのギフトサブは、記録の名前が「ギフトサブ ×5」(ytGiftToNico.js が件数を「×5」で付ける)。
 *   一覧はそのうしろに回数「×1」を足すので「ギフトサブ ×5 ×1」と × が2つ並んでいた。
 *   同じレポートの「Bits・サブスク・レイドの時刻」と同じ「ギフトサブ 5件」に言い換える(→「ギフトサブ 5件 ×1」)。
 *   ツイキャスの「お茶ｘ10」のように、サービス自身のギフトの名前に × が入るものは言い換えない。
 */

/** 言い換えるサービスと、ytGiftToNico.js が「名前 ×件数」で作るまとめ贈りの名前 */
const BUNDLED_GIFT_NAME_BY_PLATFORM = Object.freeze({
  twitch: /^(ギフトサブ) ×(\d{1,6})$/,
});

/**
 * @param {unknown} itemName 記録のアイテム名
 * @param {{ id?: string } | null | undefined} view marketingViewFor の結果(ニコ生は null)
 * @returns {string}
 */
export function giftLedgerItemLabel(itemName, view) {
  const name = String(itemName ?? '');
  const id = String(view?.id || '');
  const re = Object.prototype.hasOwnProperty.call(BUNDLED_GIFT_NAME_BY_PLATFORM, id)
    ? BUNDLED_GIFT_NAME_BY_PLATFORM[/** @type {keyof typeof BUNDLED_GIFT_NAME_BY_PLATFORM} */ (id)]
    : null;
  const m = re ? re.exec(name) : null;
  return m ? `${m[1]} ${Number(m[2]).toLocaleString('ja-JP')}件` : name;
}
