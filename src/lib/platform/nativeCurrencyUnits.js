/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】各サービス固有の「円ではない単位」(コードと読み方)の表
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】円ではない単位のコード・読み方の判断根拠はこのファイルのみ
 *
 * nativeCurrencyUnits.js — Bits・KICKs・ふわっちの点・SHOWROOM の pt などの正本。
 */
//
// ★2026-12-05: ふわっちのアイテムが「(500点)」なのに 1pt と出ていた。単位の表が
//   estimatedViewerSpend / platformMetrics / ytGiftToNico / マーケの章 にばらばらにあり、
//   新しい単位を足すと1か所だけ抜ける作りだった。単位コードと読み方はここにだけ書き、
//   ほかの所はここから引く(nativeCurrencyUnits.test.js が全部の所で使えるかを確かめる)。
//
//   code      … 記録の currency に入る値
//   unit      … 数のあとに付ける言葉(「500 点」の「点」)
//   platform  … どのサービスの単位か
//   nativeTotal … そのサービスの単位のまま合計して数字のチップに出すか(円にしない)
//   legacy    … 以前の版の記録だけに残る単位(新しい記録では作らない)

/** @typedef {{ code: string, unit: string, platform: string, nativeTotal: boolean, legacy?: boolean, note: string }} NativeCurrencyUnit */

/** @type {Readonly<Record<string, Readonly<NativeCurrencyUnit>>>} */
export const NATIVE_CURRENCY_UNITS = Object.freeze({
  BITS: Object.freeze({ code: 'BITS', unit: 'Bits', platform: 'twitch', nativeTotal: false, note: 'Twitch の Bits(1 Bit = 1)' }),
  KICKS: Object.freeze({ code: 'KICKS', unit: 'KICKs', platform: 'kick', nativeTotal: false, note: 'Kick の KICKs(1 = 1)' }),
  // ふわっちのアイテムの点。コメントの本文の終わりに「(500点)」「(2,500点)」と出る(2026-12-05 api.whowatch.tv/lives/<番号> で確認)。
  //   個数ぶんの合計が出る(スロット4個 → 40点)。点が出るのは一部のアイテムだけ(2026-12-05 実配信80本: 1,190件中166件)。
//   点の出ないアイテム(表彰状・ガラスの靴など)の点は作らない。
  WWPT: Object.freeze({ code: 'WWPT', unit: '点', platform: 'whowatch', nativeTotal: true, note: 'ふわっちのアイテムの点(本文の「(N点)」)' }),
  // 0.1.2374 までのふわっちの記録(アイテムの個数)。値段ではないので点とは足さない
  WWITEM: Object.freeze({ code: 'WWITEM', unit: '個', platform: 'whowatch', nativeTotal: true, legacy: true, note: 'ふわっちのアイテムの個数(以前の版の記録)' }),
  SRPT: Object.freeze({ code: 'SRPT', unit: 'pt', platform: 'showroom', nativeTotal: true, note: 'SHOWROOM のギフトの pt(point × 個数)' }),
  MXCOIN: Object.freeze({ code: 'MXCOIN', unit: 'コイン', platform: 'mixch', nativeTotal: true, note: 'ミクチャのギフトのコイン(price × 個数)' }),
  TTCOIN: Object.freeze({ code: 'TTCOIN', unit: 'コイン', platform: 'tiktok', nativeTotal: true, note: 'TikTok のギフトのコイン(diamondCount × 個数)' }),
  TCSCORE: Object.freeze({ code: 'TCSCORE', unit: 'スコア', platform: 'twitcasting', nativeTotal: false, note: 'ツイキャスの🍡スコア' }),
});

/** 円にしない単位のコード(為替に通さない) */
export const NON_FIAT_CURRENCY_CODES = Object.freeze(Object.keys(NATIVE_CURRENCY_UNITS));

/** そのサービスの単位のまま合計する単位のコード */
export const NATIVE_TOTAL_CURRENCY_CODES = Object.freeze(
  Object.values(NATIVE_CURRENCY_UNITS).filter((u) => u.nativeTotal).map((u) => u.code),
);

/**
 * @param {unknown} code
 * @returns {Readonly<NativeCurrencyUnit> | null}
 */
export function nativeCurrencyUnitOf(code) {
  const c = String(code ?? '').trim().toUpperCase();
  return Object.prototype.hasOwnProperty.call(NATIVE_CURRENCY_UNITS, c) ? NATIVE_CURRENCY_UNITS[c] : null;
}

/**
 * 単位の言葉(「点」「pt」「コイン」)。知らないコードは ''。
 * @param {unknown} code
 */
export function nativeCurrencyUnitWord(code) {
  return nativeCurrencyUnitOf(code)?.unit || '';
}

/**
 * そのサービスの応援の単位の言葉(ミクチャ・TikTok は「コイン」、ふわっちは「点」、ツイキャスは「スコア」)。
 *   以前の版の記録だけの単位(legacy)は使わない。表に無いサービス(ニコ生など)は ''。
 * @param {unknown} platformId
 */
export function nativeUnitWordOfPlatform(platformId) {
  const id = String(platformId ?? '').trim().toLowerCase();
  if (!id) return '';
  return Object.values(NATIVE_CURRENCY_UNITS).find((u) => u.platform === id && !u.legacy)?.unit || '';
}
