// 汎用: ニコ生ユーザーの公開ページ URL / 表示名 を作る純関数。
// 「サムネ・ハンドルネーム・アカウントID アンカーテキストは分かる限りセットで出す」原則の
// 共有部品。会場モード(venueBar / venue.html)・コメビュ(comeview)・パネルから再利用する。
//
// 元は comeviewActions.js の comeviewUserPageUrl にあった実装を、画面非依存の汎用 lib へ
// 切り出したもの。匿名(a:…)・数値でない ID には公開ページが無いので '' を返す。

import { lookupAnonNumber } from './anonNumberRegistry.js';

/**
 * 数値 userId のみ公開ユーザーページ URL を作る。匿名(a:…)や ID なしは ''。
 * @param {string|number|null|undefined} userId
 * @returns {string} 'https://www.nicovideo.jp/user/<id>' または ''
 */
export function nicoUserPageUrl(userId) {
  const uid = String(userId == null ? '' : userId).trim();
  if (!/^\d{1,18}$/.test(uid)) return '';
  return `https://www.nicovideo.jp/user/${uid}`;
}

/**
 * 数値 userId かどうか(=公開ページ・アンカーを作れる本物のアカウント)。
 * 匿名(a:… や空)は false。
 * @param {string|number|null|undefined} userId
 * @returns {boolean}
 */
export function isLinkableNicoUserId(userId) {
  return nicoUserPageUrl(userId) !== '';
}

/** 名前がまだ分からない人の呼び名(ニコ生以外の画面) */
export const NAME_UNKNOWN_LABEL = '名前未取得';

let anonymousNumbersEnabled = true;
/** nicoAnonymousDisplay.js の setNicoAnonymousEnabled だけが呼ぶ @param {boolean} on */
export function setAnonymousNumbersEnabled(on) {
  anonymousNumbersEnabled = on !== false;
}
/** 番号の付く匿名の人がいる画面(ニコ生)か */
export const isNicoAnonymousScreen = () => anonymousNumbersEnabled;

/**
 * ニコニ広告・動画ギフトの、ID を持たず名前だけで届く人の内部の番号(`gift:ななみ`・`sup:ななみ`)か。
 *   画面の ID ではないので、ID の行や重ねたときの文字に出さない(名前は名前の行に出る)。
 * @param {unknown} userId
 */
export const isNameOnlyPersonKey = (userId) => /^(gift|sup):/.test(String(userId ?? ''));

/**
 * 匿名ユーザーの安定した表示ラベルを作る。userId が無い/匿名でも「匿名NNNN」のように
 * 人ごとに一定の番号を振り、原則(誰が誰か分かる)を顔だけの観客席でも満たす。
 * ★全画面(会場・横の欄・コメビュ・レポート)の匿名番号の正本。ここだけで決める。
 *
 * 2026-12-05 作り直し(りんく選択「作り直す」): キー全体から決定的なハッシュ(FNV-1a 32bit)で 1〜9999。
 *   旧方式「数字があれば末尾3桁・無ければ 31進ハッシュで 1〜999」は、実機の匿名 ID
 *   (a: + 英数字16字・数字はまばら)だと番号が偏り、実配信で 40人中2組が同じ番号になった
 *   (匿名37 が2人)。乱数 ID での試算(各2000回の平均・同じ番号になった人数):
 *     40人 旧 3.77 → 新 0.08 / 100人 旧 18.17 → 新 0.47 / 300人 旧 96.54 → 新 4.42
 *   状態を持たないので、どの画面でも同じ人は同じ番号のまま(画面ごとの並び順に左右されない)。
 * 番号の付く匿名の人がいるのはニコ生だけ。ほかのサービスの画面では、名前か「名前未取得」を返す
 *   (2026-12-25 本物の YouTube 動画で、名前のある人のカードが「匿名7688」になっていた)。
 * 数値 ID の人と、名前だけで届く人は匿名ではない。番号は付けず、名前か「ID 123456」を返す(呼ぶ側の確かめ忘れをここで止める)。
 * @param {string|number|null|undefined} anonKey 匿名キー(a:… や name など)
 * @param {string} [name] 分かっている名前(匿名でない人にだけ使う)
 * @returns {string} '匿名1234'
 */
export function anonymousDisplayLabel(anonKey, name = '') {
  if (!anonymousNumbersEnabled) return name || NAME_UNKNOWN_LABEL;
  const key = String(anonKey == null ? '' : anonKey).trim();
  if (/^\d{5,14}$/.test(key)) return name || `ID ${key}`;
  if (isNameOnlyPersonKey(key)) return name || key.replace(/^\w+:/, '') || NAME_UNKNOWN_LABEL;
  // 2026-12-05 りんく選択「登場順に番号を振る」: 放送ごとの台帳(anonNumberLedger.js)に載っている人は
  //   登場順の番号(同じ放送の中で重ならない)。台帳に無い人(古い記録・台帳がまだ届く前)だけ下のハッシュ番号。
  const ledgerNo = lookupAnonNumber(key);
  if (ledgerNo > 0) return `匿名${ledgerNo}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i += 1) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `匿名${(h % 9999) + 1}`;
}
