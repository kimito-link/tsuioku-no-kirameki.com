// ふわっち・SHOWROOM・ミクチャのギフトは、記録ではコメントの行(本文=ギフトの名前)としても残る。
//   ニコ生版のコメビュはギフトをカード(gift_events)だけで出すので、同じギフトが「ギフト」だけの行と
//   カードの2行に見えていた(2026-11-08 PC 実測・ミクチャ)。本文がギフトの名前だけの有料の行は、
//   カードがあるのでコメビュの並びから外す。言葉が添えてある行(スパチャの本文など)は外さない。

import { stripCheermotes } from '../twitch/twIrcParse.js';
import { isSupportEventRow } from '../estimatedViewerSpend.js';

/**
 * @param {any} c ytNicoShim が作ったニコ生形のコメント行
 * @returns {boolean} カードと重なるだけの行なら true
 */
export function isYtGiftOnlyCommentRow(c) {
  if (!c || typeof c !== 'object') return false;
  if (String(c.ytKind || '') !== 'superchat') return false;
  if (!c.ytPlatform) return false;
  const name = String(c.ytGiftName || '').trim();
  if (!name) return false;
  const text = String(c.text || '').trim();
  if (text === name) return true;
  if (!text.startsWith(name)) return false;
  return /^\s*×\s*\d+$/.test(text.slice(name.length));
}

// 本文が金額の言い直しだけの有料の行(2026-12-23・#1866 の報告)。
//   Twitch のチアだけの行は記録の入口(twIrcParse.js)が本文を「100ビッツ」にし、Kick の Kicks は「Hell Yeahを贈りました」
//   「100 Kicks を贈りました」にする(吹き出し・読み上げが無音にならないように)。この本文は一言ではない。
//   会場の名簿の 1 行・コメビュの行とカード・カードの一言の読み上げは、みんなこの決まりで「一言があるか」を見る。
const BITS_ONLY_RE = /^\d[\d,]*\s*ビッツ$/;
// Kick の自動の文: 名前の無いときは「100 Kicks を贈りました」、名前のあるときは英数字のギフトの名前 + 「を贈りました」(空白なし)
const KICKS_ONLY_RE = /^(?:\d[\d,]* Kicks |[A-Za-z0-9][A-Za-z0-9 '’!.&-]{0,39})を贈りました$/;

/**
 * 有料の行に書かれた一言(無ければ '')。スーパーチャット等(ytKind/kind が 'superchat')だけ見る。それ以外の行は本文のまま。
 *   ・Twitch の Bits: 本文の「Cheer100」の印を外す。残りが空・自動の「◯ビッツ」なら ''
 *   ・Kick の Kicks: 自動の「〜を贈りました」なら ''
 *   ・名前つきのギフト: 本文がギフトの名前だけ(isYtGiftOnlyCommentRow)なら ''
 * 画面の行(ytNicoShim の形: ytKind/ytCurrency)と記録の行(kind/currency)のどちらでも答える。保存した行は書き換えない。
 * @param {any} c
 * @returns {string}
 */
export function paidRowMessage(c) {
  if (!c || typeof c !== 'object') return '';
  const text = String(c.text || '').trim();
  if (String(c.ytKind || c.kind || '') !== 'superchat') return text;
  if (!text || isYtGiftOnlyCommentRow(c)) return '';
  const cur = String(c.ytCurrency || c.currency || '').toUpperCase();
  if (cur === 'BITS') {
    const words = stripCheermotes(text);
    return words && !BITS_ONLY_RE.test(words) ? words : '';
  }
  if (cur === 'KICKS' && KICKS_ONLY_RE.test(text)) return '';
  return text;
}

/**
 * ニコ生以外のサービスで、一言の無い有料の行(本文が空・金額の言い直しだけのスーパーチャット・Bits・Kicks 等)。
 *   金額はギフトのカードに出るので、コメビュはこの行を出さない・読まない。ニコ生の行(ytKind なし)には当たらない。
 * @param {any} c
 * @returns {boolean}
 */
export function isPaidRowWithoutMessage(c) {
  if (!c || typeof c !== 'object') return false;
  if (String(c.ytKind || '') !== 'superchat') return false;
  if (paidRowMessage(c)) return false;
  return Number(c.ytAmount) > 0 || !!String(c.ytGiftName || '').trim();
}

/**
 * ニコ生以外のサービスで、一言のある応援の行(一言つきのスーパーチャット・「Cheer100 がんばれ」・一言つきの Kicks、
 *   メンバー加入・メンバー歴・メンバーシップギフト・サブスク/再サブ/ギフトサブ・スーパーステッカー 等)。
 *   ギフトのカードは同じ行から作られ(buildYtGiftBags・カードにする行の決まり isSupportEventRow)、一言は paidRowMessage でカードに載る。
 *   コメビュはこの行も並べない・読まない。並べると行の本文とカードの一言で同じ一言を 2 回出し、
 *   読み上げも「がんばれ」と「ギフト、100 Bitsを贈りました。がんばれ」の 2 回になっていた(2026-12-23・#1873 の報告)。
 *   2026-12-23(#1877 の報告に残った問題): スーパーチャットだけ見ていたので、メンバーの行(本人の一言のあるメンバー歴・
 *   「サブスク(3か月目)」のような自動の文)とスーパーステッカーは、行とカードの 2 回出て 2 回読まれていた。
 *   カードを作る決まり(isSupportEventRow)と同じ範囲にそろえる。文はカードの一言に 1 回だけ残る。
 *   ニコ生の行(ytKind なし)・ふつうのコメント(ytKind 'text')・レイド等の応援でない行には当たらない。保存した行は書き換えない。
 * @param {any} c
 * @returns {boolean}
 */
export function isPaidRowMessageOnGiftCard(c) {
  if (!c || typeof c !== 'object') return false;
  const kind = String(c.ytKind || '');
  if (!kind || kind === 'text') return false;
  return isSupportEventRow(c) && !!paidRowMessage(c);
}
