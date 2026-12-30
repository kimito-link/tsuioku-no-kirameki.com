/**
 * マーケHTMLの贈り物の一覧(「Bits・サブスクの履歴」・「応援者とギフト」)に出すアイテムの名前(表示だけ)。
 *
 * 【この箱に入るもの】記録のアイテム名 → 一覧の文字の言い換え
 * 【この箱に入らないもの】保存の名前・台帳の数(marketingGiftThrowLedger.js / ytGiftToNico.js は変えない)
 *
 * Twitch のまとめ贈りのギフトサブは、記録の名前が「ギフトサブ ×5」(ytGiftToNico.js が件数を「×5」で付ける)。
 *   一覧はそのうしろに回数「×1」を足すので「ギフトサブ ×5 ×1」と × が2つ並んでいた。
 *   同じレポートの「Bits・サブスク・レイドの時刻」と同じ「ギフトサブ 5件」に言い換える(送り主別は回数を付けて「ギフトサブ 5件 1回」)。
 *   Kick の「ギフトサブ ×5」・YouTube の「メンバーシップギフト ×5」も同じ(→「ギフトサブ 5件」「メンバーシップギフト 5件」)。
 *   ツイキャスの「お茶ｘ10」のように、サービス自身のギフトの名前に × が入るものは言い換えない。
 *
 * YouTube の「スーパーチャット ￥5,000」は「スーパーチャット 5,000円」にする(reportMoneyText.js)。
 *
 * 数の書き方(ニコ生以外の一覧と「この配信の記録」の「ギフトの内訳」・giftCountText):
 *   「×N」は個数(TikTok のバラ30個の連打は「バラ ×30」)、「N回」は投げた回数(送り主別はいつも回数)。
 *   名前にもう個数が入っているもの(「お茶ｘ10」「ギフトサブ 5件」)は、× を重ねると掛け算に見えるので回数で書く。
 */

import { reportMoneyText } from './reportMoneyText.js';

/** 言い換えるサービスと、ytGiftToNico.js が「名前 ×件数」で作るまとめ贈りの名前 */
const BUNDLED_GIFT_NAME_BY_PLATFORM = Object.freeze({
  twitch: /^(ギフトサブ) ×(\d{1,6})$/,
  kick: /^(ギフトサブ) ×(\d{1,6})$/,
  youtube: /^(メンバーシップギフト) ×(\d{1,6})$/,
});

/** 名前の終わりに個数が入っている(ツイキャス「お茶ｘ10」・tcGiftCountOfName と同じ字、言い換えた「ギフトサブ 5件」) */
const COUNT_IN_NAME_RE = /(?:[xｘ×✕]\s*[0-9０-９]{1,6}|\d{1,6}件)\s*$/;

/**
 * @param {unknown} itemName 記録のアイテム名
 * @param {{ id?: string, giftWord?: string } | null | undefined} view marketingViewFor の結果(ニコ生は null)
 * @returns {string}
 */
export function giftLedgerItemLabel(itemName, view) {
  const name = String(itemName ?? '');
  const id = String(view?.id || '');
  const re = Object.prototype.hasOwnProperty.call(BUNDLED_GIFT_NAME_BY_PLATFORM, id)
    ? BUNDLED_GIFT_NAME_BY_PLATFORM[/** @type {keyof typeof BUNDLED_GIFT_NAME_BY_PLATFORM} */ (id)]
    : null;
  const m = re ? re.exec(name) : null;
  return m ? `${m[1]} ${Number(m[2]).toLocaleString('ja-JP')}件` : id === 'youtube' ? reportMoneyText(name) : name;
}

/** 投げた回数の文字(「2回」) @param {number} times */
export function giftTimesText(times) {
  return `${Number(times || 0).toLocaleString('ja-JP')}回`;
}

/**
 * アイテムの数の文字。個数は「×N」。名前(言い換えたあと)に個数が入っていれば、× を重ねず回数「N回」。
 * 回数が分からない(0)ときは個数のまま。
 * @param {string} label giftLedgerItemLabel の結果
 * @param {number} pieces 個数
 * @param {number} times 投げた回数
 * @returns {string}
 */
export function giftCountText(label, pieces, times) {
  return COUNT_IN_NAME_RE.test(String(label || '')) && times > 0
    ? giftTimesText(times)
    : `×${Number(pieces || 0).toLocaleString('ja-JP')}`;
}

/** 一覧の注記(ニコ生以外)。数の書き方の決まり */
export const GIFT_COUNT_WORDING_NOTE = '「×」のあとの数は個数、「回」は投げた回数です（名前に数が入っているものは回数で書きます）。';
