/**
 * 【この箱の仕事】YouTube のタブが隠れている間も、チャットのコメントを記録係へ渡す(ページの世界で読む側と、受け取って読む側)。
 * 【理由】タブが隠れると、YouTube はコメントを受け取り続けるのに、チャット欄に行を足すのを止める(2026-12-27 会社PC:
 *   60秒で74件届き、足された行は0件)。記録係は行を読むので、別ウィンドウの会場の後ろに元のタブが隠れるとコメントが止まっていた。
 * 【この箱に入らないもの】送る・重複を除く(content-chat-entry.js)。見えている間は今までどおり行から読む。
 */
import { flatYtChatActions } from './ytChatRemoval.js';
import { ytJewelGiftToRecord, ytReplayItemToRecord } from './ytReplayChatJson.js';

/** 隔離された世界へ渡す DOM イベントの名前(detail は JSON の文字) */
export const YT_CHAT_HIDDEN_ROWS_EVENT = 'nl-yt-chat-hidden-rows';
/** 隠れる直前に受け取って、行になる前に止まった分を渡し直すために持つ数 */
const KEEP_ACTIONS = 100;
const MAX_ROWS = 500;

/**
 * 操作の並びから、行を読んだとき(parseYtChatElement)と同じ形のコメントを作る。
 *   clientId は自分が送ったコメントの仮の行の id。仮の行を記録していたら、同じコメントなので数えない。
 * @param {any} actions
 * @returns {{ row: any, clientId: string }[]}
 */
export function ytChatRowsFromActions(actions) {
  /** @type {{ row: any, clientId: string }[]} */
  const out = [];
  for (const a of flatYtChatActions(actions)) {
    const item = a.addChatItemAction?.item;
    const rec = item?.giftMessageViewModel ? ytJewelGiftToRecord(item.giftMessageViewModel) : ytReplayItemToRecord(item);
    if (!rec) continue;
    // 埋め直しの印と書かれた時刻は付けない(行を読んだときと同じく、届いた時刻で記録する)
    const row = /** @type {any} */ ({ ...rec });
    delete row.backfill;
    delete row.postedAtMs;
    if (row.kind === 'superchat' && !row.text && row.amount > 0) {
      const amount = String(item.liveChatPaidMessageRenderer?.purchaseAmountText?.simpleText || '').replace(/\s+/g, '');
      if (amount) row.text = `${amount}のスーパーチャット`;
    }
    out.push({ row, clientId: String(a.addChatItemAction.clientId || '') });
  }
  return out;
}

/**
 * チャット欄のページの世界で、隠れている間に届いた操作を記録係へ渡す。
 * @param {Document} doc
 */
export function createYtChatHiddenRowsRelay(doc) {
  /** @type {any[]} */
  let recent = [];
  const send = (/** @type {any[]} */ actions) => {
    const rows = ytChatRowsFromActions(actions).slice(-MAX_ROWS);
    if (rows.length) doc.dispatchEvent(new CustomEvent(YT_CHAT_HIDDEN_ROWS_EVENT, { detail: JSON.stringify(rows) }));
  };
  doc.addEventListener('visibilitychange', () => {
    if (!doc.hidden) return;
    send(recent);
    recent = [];
  });
  return (/** @type {any} */ actions) => {
    if (!Array.isArray(actions)) return;
    if (doc.hidden) send(actions);
    else recent = [...recent, ...actions].slice(-KEEP_ACTIONS);
  };
}

/**
 * ライブのチャット欄で、YouTube 自身が受け取った返事を横から読む(こちらからは取りに行かない)。
 * @param {any} win
 */
export function installYtChatHiddenRowsRelay(win) {
  if (win?.location?.pathname !== '/live_chat' || win.__nlYtChatHiddenRowsRelay) return;
  win.__nlYtChatHiddenRowsRelay = true;
  const onActions = createYtChatHiddenRowsRelay(win.document);
  const origFetch = win.fetch;
  win.fetch = function (/** @type {any} */ input) {
    const ret = origFetch.apply(this, arguments);
    if (/\/live_chat\/get_live_chat(\?|$)/.test(String(input?.url || input))) {
      ret
        .then((/** @type {Response} */ res) => res.clone().json())
        .then((/** @type {any} */ data) => onActions(data?.continuationContents?.liveChatContinuation?.actions))
        .catch(() => {}); // 読めない返事は飛ばす(YouTube 側の fetch には影響しない)
    }
    return ret;
  };
}

/**
 * @param {unknown} detail
 * @returns {{ row: any, clientId: string }[]}
 */
export function parseYtChatHiddenRows(detail) {
  try {
    const list = JSON.parse(String(detail));
    return Array.isArray(list) ? list.filter((x) => typeof x?.row?.id === 'string' && x.row.id) : [];
  } catch {
    return [];
  }
}
