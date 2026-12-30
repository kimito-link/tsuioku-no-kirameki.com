// ytMembershipGift.js — YouTube のメンバーシップギフト(贈った人のお知らせ)の件数を読む純関数。
// @layer L0 — 純粋計算（副作用・ブラウザ API なし）
//
// 1件のお知らせ(yt-live-chat-sponsorships-gift-purchase-announcement-renderer /
//   liveChatSponsorshipsGiftPurchaseAnnouncementRenderer)で、10件まとめて贈っても届くのは1行。
//   以前は件数を読まずに1行=1件と数えていたので、「メンバーギフト N件」はお知らせの数だった。
// 書き方の出典(2026-12-15 確認):
//   - 日本語のチャット欄: 「5 件の「りんくちゃんねる」のメンバーシップ ギフトを贈りました」(ytChatParse.test.js の実物の形)
//   - 別の日本語: 「メンバーシップ ギフトを 5 個贈りました」(2026-12-22 実配信 hjnSVPcBCCo で確認)
//   - 英語: 「Sent 5 Channel Name gift memberships」(sifyfy/liscov の docs/specs/02_chat.md・2026-10 の実データ。
//     件数の拾い方は日本語「(\d+)\s*人に」、英語「[Gg]ifted\s+(\d+)」「(\d+)\s+membership」・読めなければ 1)
//   - 以前の英語: runs が「Gifted 」「5」「 」チャンネル名「 memberships」(holodata/masterchat の
//     parseLiveChatSponsorshipsGiftPurchaseAnnouncementRenderer は runs[1] を件数にしている)
// 受け取った人のお知らせ(…GiftRedemptionAnnouncementRenderer・1人に1件)は読み取っていない。
//   贈った人の件数と同じメンバーシップなので、読むようにしても数に足すと二重になる。

/** これより大きい数は読み違いとみなす(YouTube のまとめ贈りは数十件) */
const MAX_GIFT_COUNT = 100000;

/** @param {string} raw */
function toCount(raw) {
  const n = Number(String(raw).replace(/[,，]/g, ''));
  return Number.isInteger(n) && n > 0 && n <= MAX_GIFT_COUNT ? n : 0;
}

/**
 * お知らせの文(「10 件の「〇〇」のメンバーシップ ギフトを贈りました」「Sent 10 〇〇 gift memberships」)→ 件数。
 * 読めなければ 0(数えるときは 1 件として扱う)。
 * @param {unknown} text
 * @returns {number}
 */
export function parseYtMembershipGiftCount(text) {
  const s = String(text ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (!s) return 0;
  const num = '(\\d{1,3}(?:,\\d{3})+|\\d+)';
  // 英語は先頭の「Sent N」「Gifted N」を先に見る(チャンネル名の数字を拾わない)
  const en = s.match(new RegExp(`^(?:sent|gifted)\\s+${num}\\b`, 'i'));
  if (en) return toCount(en[1]);
  if (/メンバーシップ|ギフト/.test(s)) {
    // 「…」の中(チャンネル名)の数字は拾わない
    const ja = s.replace(/「[^」]*」/g, '').match(new RegExp(`${num}\\s*(?:件|個|人に)`));
    return ja ? toCount(ja[1]) : 0;
  }
  const tail = s.match(new RegExp(`(?:^|\\s)${num}\\s+(?:gift\\s+)?memberships?\\b`, 'i'));
  return tail ? toCount(tail[1]) : 0;
}

/**
 * メンバーシップギフトの行が何件のメンバーシップか。giftCount の無い以前の行は 1。
 * Twitch のまとめ贈りの内訳(giftPartOf)は親の行が件数を持つので 0(platformMetrics.js と同じ決まり)。
 * @param {unknown} row
 * @returns {number}
 */
export function ytMembershipGiftUnits(row) {
  if (!row || typeof row !== 'object') return 0;
  const r = /** @type {{ giftCount?: unknown, giftPartOf?: unknown }} */ (row);
  if (r.giftPartOf) return 0;
  if (r.giftCount === undefined || r.giftCount === null) return 1;
  const gc = Number(r.giftCount);
  return Number.isFinite(gc) ? Math.max(0, Math.floor(gc)) : 1;
}

/**
 * 応援の 1 行が何個ぶんか(個数の正本)。送った回数は行の数で数える。
 * 記録の行(giftCount)・ニコ生形の行(ytGiftCount)のどちらでも同じ答えになる。
 * ギフトサブ・メンバーシップギフトは贈った件数(配信中の応援者の並びと同じ ytMembershipGiftUnits)。
 * それ以外は記録の個数 ytGiftCount(TikTok のバラ ×10 なら 10・無ければ 1)。
 * マーケの「お礼」の欄(marketingOperatorReport.js)・ギフト履歴の種類別の合計(ytGiftToNico.js)・録画の人ごとと全体の個数(vodCommentsFromDom.js)が同じ数え方を使う。
 * @param {any} r
 * @returns {number}
 */
export function giftRowUnits(r) {
  const giftCount = r?.ytGiftCount ?? r?.giftCount;
  if ((r?.ytKind ?? r?.kind) === 'membership_gift') return ytMembershipGiftUnits({ giftCount, giftPartOf: r.giftPartOf });
  const gc = Number(giftCount);
  return Number.isFinite(gc) && gc > 0 ? gc : 1;
}
