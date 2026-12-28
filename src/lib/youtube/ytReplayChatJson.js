// ytReplayChatJson.js — アーカイブのチャットのリプレイ(get_live_chat_replay の返事)を、
// チャット欄の画面から読んだ記録(parseYtChatElement)と同じ形にする純関数。
// 配信が終わったあと、開く前の分(記録の抜け)を埋めるのに使う。画面に出さずに読むので、
// 時刻は timestampUsec(書かれた本当の時刻)をそのまま postedAtMs に入れる。

import { parsePurchaseAmount } from './ytChatParse.js';
import { ytMembershipEventFromHeader } from './ytMembershipEvent.js';
import { parseYtMembershipGiftCount } from './ytMembershipGift.js';
import { parseYtJewelGiftText } from './ytJewelGift.js';
import { joinYtMessage, ytPartFromRun } from './ytChatEmote.js';

/** 本文と、絵の絵文字(名前 → 画像) @param {any} t @returns {ReturnType<typeof joinYtMessage>} */
function readMessage(t) {
  if (typeof t?.simpleText === 'string') return { text: t.simpleText, emotes: [] };
  return joinYtMessage((Array.isArray(t?.runs) ? t.runs : []).map(ytPartFromRun));
}

/** @param {any} t */
const plainText = (t) => readMessage(t).text;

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
    const { text: message, emotes } = readMessage(r.message);
    let text = message;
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
      ...(emotes.length ? { emotes } : {}),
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
 * 時刻は再生位置から出す(ytReplayAllChatContinuation.js)。
 * @param {any} g giftMessageViewModel
 */
function jewelGiftToRecord(g) {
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
    backfill: true,
    giftName,
    giftImageUrl: lastSourceUrl(g.giftImage),
    ...(giftCount > 0 ? { giftCount } : {}),
  };
}

/**
 * get_live_chat_replay の返事から、記録の形の配列と次の続き番号を取り出す。
 * ジュエルのギフトは時刻が入っていないので、再生位置と一緒に gifts で返す。startMs は再生位置 0 の時刻(分からなければ 0)。
 * @param {any} json
 * next は順番に読む続き、seek は「再生位置を指定して取り直す」種類。途中の返事には両方あり、最後の返事には seek だけが残る
 *   (2026-12-28 会社PC・終わった配信7本。seek を送ると頭へ戻る)。
 * @returns {{ items: any[], gifts: Array<{ offsetMs: number, record: any }>, next: string, seek: string, lastOffsetMs: number, startMs: number }}
 */
export function ytReplayResponseToRecords(json) {
  const cont = json?.continuationContents?.liveChatContinuation || {};
  const actions = Array.isArray(cont.actions) ? cont.actions : [];
  /** @type {any[]} */
  const items = [];
  let lastOffsetMs = 0;
  let startMs = 0;
  /** @type {Array<{ offsetMs: number, record: any }>} */
  const gifts = [];
  for (const a of actions) {
    const rep = a?.replayChatItemAction;
    if (!rep) continue;
    const off = Number(rep.videoOffsetTimeMsec || 0);
    if (Number.isFinite(off) && off > lastOffsetMs) lastOffsetMs = off;
    for (const inner of Array.isArray(rep.actions) ? rep.actions : []) {
      const item = inner?.addChatItemAction?.item;
      if (item?.giftMessageViewModel) {
        const record = jewelGiftToRecord(item.giftMessageViewModel);
        if (record) gifts.push({ offsetMs: off, record });
        continue;
      }
      const rec = ytReplayItemToRecord(item);
      if (!rec) continue;
      items.push(rec);
      if (!startMs && off > 0 && rec.postedAtMs > 0) startMs = rec.postedAtMs - off;
    }
  }
  const conts = Array.isArray(cont.continuations) ? cont.continuations : [];
  const pick = (/** @type {string} */ kind) => String(conts.find((/** @type {any} */ c) => c?.[kind]?.continuation)?.[kind].continuation || '');
  return { items, gifts, next: pick('liveChatReplayContinuationData'), seek: pick('playerSeekContinuationData'), lastOffsetMs, startMs };
}
