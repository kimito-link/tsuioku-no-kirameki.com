/**
 * 1配信に届いたギフトを、種類ごとの「名前・個数・pt・絵」にまとめて描く部品の正本(純関数)。
 *
 * サイトの内訳の窓(/live/)と、拡張の「この番組へのギフト履歴」の中の内訳が、同じ集計と同じ HTML を使う。
 *   入力は nls_gift_subapp_history_<lv> の形(kokenGiftHistoryApi.js・ほかのサービスは ytGiftToNico.js が同じ形で作る)。
 *   個数は totalCounts(TikTok のバラ ×10 は 10 個)、pt は history の合計。金額の出ないギフトは pt を書かない。
 *
 * @module giftBreakdown
 */
import { escapeHtml, formatNumberJa, safeHttpUrl } from './htmlText.js';
import { buildGiftSubAppPayloadFromKokenJson, withTrustedGiftItemCounts } from './kokenGiftHistoryApi.js';

/** @typedef {{ name: string, count: number, points: number, img: string, atLeast?: boolean }} GiftBreakdownItem pt が一部の個数ぶんしか分からないとき atLeast */
/** @typedef {{ items: GiftBreakdownItem[], count: number, points: number, officialPoints: number }} GiftBreakdown */

/** @param {unknown} v */
const whole = (v) => Math.max(0, Math.floor(Number(v) || 0));

/**
 * @param {any} payload 保存の形のギフト履歴
 * @returns {GiftBreakdown|null} ギフトが無ければ null
 */
export function giftBreakdownOf(payload) {
  const p = withTrustedGiftItemCounts(payload);
  const history = Array.isArray(p?.history) ? p.history : [];
  /** @type {Map<string, GiftBreakdownItem>} */
  const byName = new Map();
  /** @param {any} row */
  const itemOf = (row) => {
    const name = String(row?.itemName || '').trim();
    if (!name) return null;
    const key = name.toLowerCase();
    const item = byName.get(key) || { name, count: 0, points: 0, img: '' };
    item.img ||= safeHttpUrl(row.thumbnailUrl);
    byName.set(key, item);
    return item;
  };
  /** pt がどの個数ぶんか。 @type {Map<GiftBreakdownItem, number>} */
  const covered = new Map();
  // 公式 API の行と画面から読んだ行は同じ投げを指すことがある。別々に数え、大きい方を使う(countGiftItems と同じ決まり)。
  for (const fromApi of [true, false]) {
    /** @type {Map<GiftBreakdownItem, { count: number, points: number }>} */
    const seen = new Map();
    for (const row of history) {
      if (Boolean(row?.kokenHistoryId) !== fromApi) continue;
      const item = itemOf(row);
      if (!item) continue;
      const sum = seen.get(item) || { count: 0, points: 0 };
      sum.count += 1;
      sum.points += whole(row.points);
      seen.set(item, sum);
    }
    for (const [item, sum] of seen) {
      item.count = Math.max(item.count, sum.count);
      if (sum.points < item.points) continue;
      covered.set(item, sum.points > item.points ? sum.count : Math.max(covered.get(item) || 0, sum.count));
      item.points = sum.points;
    }
  }
  for (const row of Array.isArray(p?.totalCounts) ? p.totalCounts : []) {
    const item = itemOf(row);
    if (item) item.count = Math.max(item.count, whole(/** @type {any} */ (row).count));
  }
  // ニコ生の1行は1個ぶんの pt なので、個数のほうが多ければ残りの pt は分からない。ほかのサービスの行(yt:)は個数ぶんの pt を持つ。
  if (!history.some((/** @type {any} */ row) => String(row?.kokenHistoryId || '').startsWith('yt:'))) {
    for (const item of byName.values()) if (item.points > 0 && item.count > (covered.get(item) || 0)) item.atLeast = true;
  }
  const items = [...byName.values()].filter((i) => i.count > 0)
    .sort((a, b) => b.points - a.points || b.count - a.count);
  if (!items.length) return null;
  const points = items.reduce((sum, i) => sum + i.points, 0);
  return {
    items,
    count: items.reduce((sum, i) => sum + i.count, 0),
    points,
    officialPoints: Math.max(points, whole(p.officialTotalPoint))
  };
}

/**
 * 公式のギフト履歴の応答から内訳を作る(サイトのサーバー用)。
 * @param {unknown} json
 * @returns {GiftBreakdown|null}
 */
export function giftBreakdownFromKokenJson(json) {
  return giftBreakdownOf(buildGiftSubAppPayloadFromKokenJson(json));
}

/** 「10種類・16個」 @param {GiftBreakdown} b */
export function giftBreakdownCountText(b) {
  return `${formatNumberJa(b.items.length)}種類・${formatNumberJa(b.count)}個`;
}

/** サイトの窓の合計と個数(公式の行だけで作った内訳に使う)。公式が古い分を返していないときは、個数がどこまでの分かを書く。 @param {GiftBreakdown} b */
export function giftBreakdownHeadHtml(b) {
  const total = `<b>${formatNumberJa(b.officialPoints)}pt</b>`;
  return b.officialPoints > b.points
    ? `<p class="gift-breakdown__sum">${total}</p><p>公式が出しているのは新しい分だけです。下は ${formatNumberJa(b.points)}pt ぶん（${giftBreakdownCountText(b)}）の内訳です。</p>`
    : `<p class="gift-breakdown__sum">${total} ${giftBreakdownCountText(b)}</p>`;
}

/**
 * 種類ごとの行。pt の文字は、ほかのサービスの単位(Bits・コイン)に直せるよう1つの文字の節にする。
 * @param {readonly GiftBreakdownItem[]} items
 */
export function giftBreakdownListHtml(items) {
  return `<ul class="gift-breakdown">${items.map((i) => '<li>'
    + (i.img
      ? `<img src="${escapeHtml(i.img)}" alt="" width="48" height="48" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-on-error-hide="1">`
      : '<span class="gift-breakdown__noimg"></span>')
    + `<span class="gift-breakdown__name">${escapeHtml(i.name)}<small>${formatNumberJa(i.count)}個</small></span>`
    + `<b>${i.points > 0 ? `${formatNumberJa(i.points)}pt${i.atLeast ? '以上' : ''}` : ''}</b></li>`).join('')}</ul>`;
}
