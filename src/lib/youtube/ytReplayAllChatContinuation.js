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

/** 1回の見回りで読む上限(1回約50件・700ms あけるので約35分)。超えたら控えた所から次の見回りで続きを読む */
const MAX_CALLS = 3000;
/** 読んだ所を控える間隔(呼び出しの回数) */
const KEEP_EVERY = 20;

/**
 * 途中まで読んだ所の控え。ギフトは最後にまとめて渡すので、まだ渡していない分も一緒に持つ。
 * @typedef {{ next: string, startMs: number, gifts: Array<{ offsetMs: number, record: any }> }} YtReplayResume
 */

/**
 * アーカイブのチャットを最初から最後まで読む。最初の返事に「全部」の続きがあれば、そちらで頭から読み直す。
 * 「全部」が断られたら(HTTP 400)、最初の返事(上位)の続きをそのまま読む。ほかの失敗は投げて、あとで試し直してもらう。
 * ジュエルのギフトは、配信中の記録と1つずつ照らし合わせるので、最後にまとめて1回で渡す。
 * ★戻ったときは最後まで読めている。返事の形が違う・続きが前と同じ・上限まで読んでもまだ続く・ギフトの時刻が分からない、は
 *   投げる(呼んだ側は「済み」にせず、控えた所から読み直す)。
 * @param {string} first firstYtReplayContinuation の答え
 * @param {{ send: (continuation: string) => Promise<any>, onItems: (items: any[]) => Promise<void>, onCall?: () => void,
 *   resume?: YtReplayResume | null, onProgress?: (at: YtReplayResume) => Promise<void>, pageStartMs?: number, maxCalls?: number }} io
 *   resume=前に読んだ所の控え / onProgress=読んだ所を控える / pageStartMs=配信ページにある始まりの時刻(コメントから分からないときに使う)
 * @returns {Promise<void>}
 */
export async function readYtReplayChat(first, { send, onItems, onCall, resume, onProgress, pageStartMs = 0, maxCalls = MAX_CALLS }) {
  const seen = new Set();
  const call = async (/** @type {string} */ c) => {
    seen.add(c);
    onCall?.();
    const json = await send(c);
    const chat = json?.continuationContents?.liveChatContinuation;
    // 投稿がない区間は続きだけでも読める。壊れた配列を最終ページと取り違えない。
    if ((!Array.isArray(chat?.actions) && !Array.isArray(chat?.continuations))
      || (chat.actions !== undefined && !Array.isArray(chat.actions))
      || (chat.continuations !== undefined && !Array.isArray(chat.continuations))) throw new Error('bad_response');
    return json;
  };
  const callUnlessRefused = (/** @type {string} */ c) =>
    call(c).catch((/** @type {unknown} */ err) => {
      if (!/http_400/.test(String(err))) throw err;
      return /** @type {any} */ (null);
    });
  let json = resume?.next ? await callUnlessRefused(resume.next) : null;
  // 控えた続きがもう使えなければ、頭から読む
  const from = json ? resume : null;
  if (!json) {
    json = await call(first);
    const all = allYtReplayContinuation(json);
    if (all && !seen.has(all)) json = (await callUnlessRefused(all)) || json;
  }
  let start = from?.startMs || 0;
  /** @type {Map<string, { offsetMs: number, record: any }>} */
  const allGifts = new Map((from?.gifts || []).map((g) => [g.record.id, g]));
  let inOrder = !!from;
  for (let n = 1; ; n += 1) {
    const { items, gifts, next, seek, startMs } = ytReplayResponseToRecords(json);
    start ||= startMs;
    for (const g of gifts) allGifts.set(g.record.id, g);
    if (items.length) await onItems(items);
    // 順番に読む続きが無くなったら最後。最初の返事だけは、seek から頭へ進むことがある
    const to = next || (inOrder ? '' : seek);
    if (!to || (!next && seen.has(to))) break;
    inOrder ||= !!next;
    if (seen.has(to)) throw new Error('same_continuation');
    const full = seen.size >= maxCalls;
    if (next && (full || n % KEEP_EVERY === 0)) await onProgress?.({ next, startMs: start, gifts: [...allGifts.values()] });
    if (full) throw new Error('too_many_calls');
    json = await call(to);
  }
  if (!allGifts.size) return;
  start ||= pageStartMs;
  if (!start) throw new Error('gift_start_unknown');
  await onItems([...allGifts.values()].map((g) => ({ ...g.record, postedAtMs: start + g.offsetMs })));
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
