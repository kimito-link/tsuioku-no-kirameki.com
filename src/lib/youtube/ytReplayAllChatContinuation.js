// ytReplayAllChatContinuation.js — 終わった配信の視聴ページの HTML から、アーカイブのチャットを「全部」読む。
//
// ★なぜ: 配信が終わったあとの抜け埋め(content-chat-entry.js setupArchiveBackfillRunner)は、
//   liveChatRenderer の中で最初に出てくる reloadContinuationData を使っていた。それは YouTube が最初に選んでいる
//   「上位のチャットのリプレイ」(Top chat replay)の続きで、YouTube が隠したメッセージは読まれず埋まらなかった。
//   ライブの記録係はわざわざ「チャット」(すべて)に切り替えている(setupAutoAllChat)ので、抜け埋めもそろえる。
// 【この箱に入るもの】続きの文字列を選ぶことと、読む順番。
// 【この箱に入らないもの】ページの取得・get_live_chat_replay の送信(呼び出し側)・リプレイの中身の読み取り(ytReplayChatJson.js)。
// 形: 視聴ページの liveChatRenderer と、get_live_chat_replay の最初の返事の両方に、同じ切り替えの一覧がある。
//   header.liveChatHeaderRenderer.viewSelector.sortFilterSubMenuRenderer.subMenuItems に
//   [{ title:'上位のチャットのリプレイ', selected:true, continuation:{ reloadContinuationData:{ continuation } } }, { title:'チャットのリプレイ', … }]
//   名前で「全部」を選び、知らない言葉なら YouTube の並び(上位→全部)の 2 つ目。
// ★視聴ページの一覧の続きは短く、動画の番号が入っていない。送ると 400 で断られる(2026-12-25 会社PC・FST6y_b9j68。
//   12/16 からここを使い、終わった配信の抜けが1件も埋まっていなかった)。視聴ページからは最初の続きだけを取り、
//   「全部」の続きは最初の返事の一覧から取る。

import { ytReplayResponseToRecords } from './ytReplayChatJson.js';

const ALL_TITLES = new Set(['チャットのリプレイ', 'Live chat replay', 'チャット', 'Live chat']);
const TOP_TITLES = new Set(['上位のチャットのリプレイ', 'Top chat replay', '上位のチャット', 'Top chat']);
const ANCHOR = '"liveChatRenderer":{';
const WINDOW = 20000;

/** @param {any} it @returns {string} */
const contOf = (it) => {
  const c = it?.continuation?.reloadContinuationData?.continuation;
  return typeof c === 'string' ? c : '';
};

/** @param {any} it @returns {string} */
const titleOf = (it) => String(it?.title ?? '').trim();

/**
 * @param {any[]} items
 * @returns {string}
 */
function pickFromItems(items) {
  for (const it of items) {
    if (ALL_TITLES.has(titleOf(it)) && contOf(it)) return contOf(it);
  }
  const second = items[1];
  if (second && !TOP_TITLES.has(titleOf(second)) && contOf(second)) return contOf(second);
  return '';
}

/**
 * 視聴ページの HTML から、リプレイを読み始める最初の続きを返す。チャットが無ければ ''。
 * @param {string} html
 * @returns {string}
 */
export function firstYtReplayContinuation(html) {
  const s = typeof html === 'string' ? html : '';
  const at = s.indexOf(ANCHOR);
  if (at < 0) return '';
  return (s.slice(at, at + WINDOW).match(/"reloadContinuationData":\{"continuation":"([^"]+)"/) || [])[1] || '';
}

/**
 * get_live_chat_replay の返事から、チャットを全部読むための続きを返す。一覧が無ければ ''。
 * @param {any} json
 * @returns {string}
 */
export function allYtReplayContinuation(json) {
  const items = json?.continuationContents?.liveChatContinuation?.header?.liveChatHeaderRenderer
    ?.viewSelector?.sortFilterSubMenuRenderer?.subMenuItems;
  return Array.isArray(items) ? pickFromItems(items) : '';
}

const MAX_CALLS = 3000;
const MAX_EMPTY = 20;

/**
 * アーカイブのチャットを最初から最後まで読む。最初の返事に「全部」の続きがあれば、そちらで頭から読み直す。
 * 「全部」が断られたら(HTTP 400)、最初の返事(上位)の続きをそのまま読む。ほかの失敗は投げて、あとで試し直してもらう。
 * ジュエルのギフトは、配信中の記録と1つずつ照らし合わせるので、最後にまとめて1回で渡す。
 * @param {string} first firstYtReplayContinuation の答え
 * @param {{ send: (continuation: string) => Promise<any>, onItems: (items: any[]) => Promise<void>, onCall?: () => void }} io
 * @returns {Promise<void>}
 */
export async function readYtReplayChat(first, { send, onItems, onCall }) {
  const seen = new Set();
  const call = (/** @type {string} */ c) => {
    seen.add(c);
    onCall?.();
    return send(c);
  };
  let json = await call(first);
  const all = allYtReplayContinuation(json);
  if (all && !seen.has(all)) {
    try {
      json = await call(all);
    } catch (err) {
      if (!/http_400/.test(String(err))) throw err;
    }
  }
  let empty = 0;
  let start = 0;
  /** @type {Map<string, { offsetMs: number, record: any }>} */
  const allGifts = new Map();
  for (;;) {
    const { items, gifts, next, startMs } = ytReplayResponseToRecords(json);
    start ||= startMs;
    for (const g of gifts) allGifts.set(g.record.id, g);
    if (items.length) await onItems(items);
    empty = items.length || gifts.length ? 0 : empty + 1;
    if (empty > MAX_EMPTY || !next || seen.has(next) || seen.size >= MAX_CALLS) break;
    json = await call(next);
  }
  // コメントが1件も無い配信は始まりの時刻が分からないので、ギフトも入れられない
  if (start && allGifts.size) await onItems([...allGifts.values()].map((g) => ({ ...g.record, postedAtMs: start + g.offsetMs })));
}

/** 保存できなかった束を送り直すまでの間 */
const SAVE_RETRY_WAITS_MS = [1000, 5000, 15_000];

/**
 * 読んだ束を1つ保存する。保存できたと返ってくるまで、同じ束を間をあけて送り直す(同じ id は保存側が飛ばすので二重にならない)。
 * 最後までだめなら投げる。呼んだ側は「済み」にせず、15分あけた次の見回りで読み直す。
 * @param {() => Promise<any>} save 裏方の返事({ added } / 失敗は { error } / 記録OFFは { recording: false } / 届かなければ null)
 * @param {(ms: number) => Promise<unknown>} sleep
 * @returns {Promise<number>} 足せた件数
 */
export async function saveYtReplayItems(save, sleep) {
  for (let i = 0; ; i += 1) {
    const res = await save();
    if (res?.recording === false) throw new Error('recording_off');
    if (res && !res.error) return Number(res.added) || 0;
    if (i >= SAVE_RETRY_WAITS_MS.length) throw new Error(`save_failed: ${res?.error || 'no_reply'}`);
    await sleep(SAVE_RETRY_WAITS_MS[i]);
  }
}
