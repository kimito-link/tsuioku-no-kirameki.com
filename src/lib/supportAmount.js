/**
 * サイト(/live/・/live/total/・シェアのカード)に出すニコ生の「支えた量」の単位の正本(純関数)。
 *
 * ギフトの順位表(koken)が返す contribution は【貢献度】で、pt ではない。
 *   多くのギフトは pt の10倍、牛丼のように1倍のものもあり(2026-12-24 実測: 貢献度 58,500 の配信の公式合計は 5,850pt)、
 *   割り算で pt には戻せない。だから換算せず「貢献度」と書く。広告は pt、コメントは件。
 *
 * @module supportAmount
 */
import { formatNumberJa } from './htmlText.js';

/** @typedef {'gift'|'ad'|'comment'} SupportKind */

/** 数の前に付ける言葉と、後ろに付ける単位。 @type {Readonly<Record<SupportKind, { before: string, after: string }>>} */
const UNITS = Object.freeze({
  gift: { before: '貢献度 ', after: '' },
  ad: { before: '', after: 'pt' },
  comment: { before: '', after: '件' }
});

/** 見出しや合計に出す形。「貢献度 58,500」「4,900pt」「12件」。 @param {SupportKind} kind @param {unknown} value */
export function supportAmountText(kind, value) {
  const u = UNITS[kind];
  return `${u.before}${formatNumberJa(Number(value) || 0)}${u.after}`;
}

/** 順位表の行に出す形。ギフトは見出しに「貢献度」があるので数だけ。 @param {SupportKind} kind @param {unknown} value */
export function supportRowText(kind, value) {
  return `${formatNumberJa(Number(value) || 0)}${UNITS[kind].after}`;
}

/** 増えた分。「+1,200」「+300pt」「+12件」。増えていなければ空文字。 @param {SupportKind} kind @param {unknown} delta */
export function supportDeltaText(kind, delta) {
  const n = Math.floor(Number(delta) || 0);
  return n > 0 ? `+${supportRowText(kind, n)}` : '';
}
