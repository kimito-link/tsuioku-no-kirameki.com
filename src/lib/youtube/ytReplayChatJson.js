// ytReplayChatJson.js — アーカイブのチャットのリプレイ(get_live_chat_replay の返事)を、
// チャット欄の画面から読んだ記録(parseYtChatElement)と同じ形にする純関数。
// 配信が終わったあと、開く前の分(記録の抜け)を埋めるのに使う。画面に出さずに読むので、
// 時刻は timestampUsec(書かれた本当の時刻)をそのまま postedAtMs に入れる。

import { parsePurchaseAmount } from './ytChatParse.js';
import { ytMembershipEventFromHeader } from './ytMembershipEvent.js';
import { parseYtMembershipGiftCount } from './ytMembershipGift.js';
import { parseYtJewelGiftText } from './ytJewelGift.js';

/** @param {any} t */
function plainText(t) {
  if (!t) return '';
  if (typeof t.simpleText === 'string') return t.simpleText;
  const runs = Array.isArray(t.runs) ? t.runs : [];
  return runs
    .map((/** @type {any} */ r) => {
      if (typeof r?.text === 'string') return r.text;
      const em = r?.emoji;
      if (em) {
        // ふつうの絵文字は emojiId がその字そのもの(🙏)。チャット欄の画面(img の alt)と同じく字で残す。
        //   名前(:folded_hands:)で残すと、あとから埋めた分だけ「folded_hands」と文字で出ていた
        const eid = typeof em.emojiId === 'string' ? em.emojiId.trim() : '';
        if (eid && em.isCustomEmoji !== true && !eid.includes('/') && !/^[\x20-\x7e]+$/.test(eid)) return eid;
        const sc = Array.isArray(em.shortcuts) && em.shortcuts[0] ? String(em.shortcuts[0]) : '';
        if (sc) return sc.replace(/^:|:$/g, '');
        const label = em.image?.accessibility?.accessibilityData?.label;
        return label ? String(label) : '';
      }
      return '';
    })
    .join('');
}

/** @param {any} thumbs */
function lastThumbUrl(thumbs) {
  const list = Array.isArray(thumbs?.thumbnails) ? thumbs.thumbnails : [];
  const url = String(list.length ? list[list.length - 1]?.url || '' : '');
  const full = url.startsWith('//') ? `https:${url}` : url;
  return /^https:\/\//.test(full) ? full : '';
}

/** @param {any} r */
function badgesOf(r) {
  const list = Array.isArray(r?.authorBadges) ? r.authorBadges : [];
  return list
    .map((/** @type {any} */ b) => String(b?.liveChatAuthorBadgeRenderer?.tooltip || b?.liveChatAuthorBadgeRenderer?.accessibility?.accessibilityData?.label || ''))
    .filter(Boolean);
}

/**
 * 1件の item(addChatItemAction.item)を記録の形にする。扱わない種類は null。
 * @param {any} item
 */
export function ytReplayItemToRecord(item) {
  if (!item || typeof item !== 'object') return null;
  /** @type {[string, string][]} */
  const kinds = [
    ['liveChatTextMessageRenderer', 'text'],
    ['liveChatPaidMessageRenderer', 'superchat'],
    ['liveChatPaidStickerRenderer', 'sticker'],
    ['liveChatMembershipItemRenderer', 'membership'],
    ['liveChatSponsorshipsGiftPurchaseAnnouncementRenderer', 'membership_gift'],
  ];
  for (const [key, kind] of kinds) {
    const r = item[key];
    if (!r) continue;
    // メンバーシップのギフトは中身が header の下にある
    const head = kind === 'membership_gift' ? r?.header?.liveChatSponsorshipsHeaderRenderer || {} : r;
    const id = String(r.id || '').trim();
    if (!id) return null;
    const usec = Number(r.timestampUsec || head.timestampUsec || 0);
    const postedAtMs = Number.isFinite(usec) && usec > 0 ? Math.floor(usec / 1000) : 0;
    const name = plainText(head.authorName).trim();
    const channelId = String(r.authorExternalChannelId || head.authorExternalChannelId || '').trim();
    let text = plainText(r.message);
    // 加入とメンバー歴は同じ renderer。headerPrimaryText(「Member for 6 months」)があればメンバー歴(ytMembershipEvent.js)
    const memberHead = kind === 'membership' ? plainText(r.headerPrimaryText).replace(/\s+/g, ' ').trim() : '';
    const memberEvent = kind === 'membership' ? ytMembershipEventFromHeader(memberHead) : {};
    // 一言の無いメンバー歴は「メンバー歴 N か月」(headerSubtext は段階の名前)。加入は歓迎の一文
    if (!text && kind === 'membership') text = memberHead || plainText(r.headerSubtext);
    if (!text && kind === 'membership_gift') text = plainText(head.primaryText);
    // まとめて贈った件数(「Sent 10 〇〇 gift memberships」)。読めなければ付けない=1件(ytMembershipGift.js)
    const giftCount = kind === 'membership_gift' ? parseYtMembershipGiftCount(plainText(head.primaryText)) : 0;
    if (!text && kind === 'sticker') {
      text = String(r.sticker?.accessibility?.accessibilityData?.label || '') || 'スーパーステッカー';
    }
    let amount = 0;
    let currency = '';
    if (kind === 'superchat' || kind === 'sticker') {
      const p = parsePurchaseAmount(plainText(r.purchaseAmountText));
      amount = p.amount;
      currency = p.currency;
    }
    if (!name && !text && amount <= 0) return null;
    return {
      id,
      channelId,
      name,
      iconUrl: lastThumbUrl(head.authorPhoto),
      text,
      kind,
      amount,
      currency,
      badges: badgesOf(head),
      ts: '',
      postedAtMs,
      backfill: true,
      ...memberEvent,
      ...(giftCount > 0 ? { giftCount } : {}),
    };
  }
  return null;
}

/** @param {any} image 絵の一覧の最後(いちばん大きい絵) */
const lastSourceUrl = (image) => lastThumbUrl({ thumbnails: image?.sources });

/**
 * ジュエルのギフト。チャンネルの番号と書かれた時刻は入っていない(2026-12-25 会社PC・6TrC8f5NSSU の31件)。
 * @param {any} g giftMessageViewModel
 * @param {number} postedAtMs
 */
function jewelGiftToRecord(g, postedAtMs) {
  const id = String(g?.id || '').trim();
  const name = String(g?.authorName?.content || '').trim();
  const text = String(g?.text?.content || '').trim();
  if (!id || !name) return null;
  const { giftName, giftCount } = parseYtJewelGiftText(text);
  return {
    id,
    channelId: '',
    name,
    iconUrl: lastSourceUrl(g.authorAvatar?.avatarViewModel?.image),
    text,
    kind: 'yt_gift',
    amount: 0,
    currency: '',
    badges: /** @type {string[]} */ ([]),
    ts: '',
    postedAtMs,
    backfill: true,
    giftName,
    giftImageUrl: lastSourceUrl(g.giftImage),
    ...(giftCount > 0 ? { giftCount } : {}),
  };
}

/**
 * get_live_chat_replay の返事から、記録の形の配列と次の続き番号を取り出す。
 * startMs は再生位置 0 の時刻。ジュエルのギフトの時刻に使うので、続けて読むときは前の返事の答えを渡す
 * (分からない間のギフトは入れない)。
 * @param {any} json
 * @param {number} [knownStartMs]
 * @returns {{ items: any[], next: string, lastOffsetMs: number, startMs: number }}
 */
export function ytReplayResponseToRecords(json, knownStartMs = 0) {
  const cont = json?.continuationContents?.liveChatContinuation || {};
  const actions = Array.isArray(cont.actions) ? cont.actions : [];
  /** @type {any[]} */
  const items = [];
  let lastOffsetMs = 0;
  let startMs = knownStartMs;
  /** @type {Array<{ at: number, off: number, gift: any }>} */
  const jewels = [];
  for (const a of actions) {
    const rep = a?.replayChatItemAction;
    if (!rep) continue;
    const off = Number(rep.videoOffsetTimeMsec || 0);
    if (Number.isFinite(off) && off > lastOffsetMs) lastOffsetMs = off;
    for (const inner of Array.isArray(rep.actions) ? rep.actions : []) {
      const item = inner?.addChatItemAction?.item;
      if (item?.giftMessageViewModel) jewels.push({ at: items.length, off, gift: item.giftMessageViewModel });
      const rec = ytReplayItemToRecord(item);
      if (!rec) continue;
      items.push(rec);
      if (!startMs && off > 0 && rec.postedAtMs > 0) startMs = rec.postedAtMs - off;
    }
  }
  if (startMs > 0) {
    for (const { at, off, gift } of jewels.reverse()) {
      const rec = jewelGiftToRecord(gift, startMs + off);
      if (rec) items.splice(at, 0, rec);
    }
  }
  let next = '';
  for (const c of Array.isArray(cont.continuations) ? cont.continuations : []) {
    // 最初の返事のあとは「再生位置を指定して取り直す」種類(playerSeek)が来て、そこから頭から順に進む
    const v = c?.liveChatReplayContinuationData?.continuation || c?.playerSeekContinuationData?.continuation || '';
    if (v) {
      next = String(v);
      break;
    }
  }
  return { items, next, lastOffsetMs, startMs };
}
