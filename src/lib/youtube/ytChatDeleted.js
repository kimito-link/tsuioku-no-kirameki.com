// ytChatDeleted.js — YouTube のチャットで消されたコメント(本人の取り消し・モデレーターの削除・投稿者の非表示)の扱い。
// @layer L0 — 純粋計算（渡された要素・行・控えだけを扱う）
//
// 消されたコメントは、チャット欄の行の要素に is-deleted が付き、本文(#message)は隠れて
//   #deleted-state に「[メッセージが削除されました]」などが出る(要素は残る)。
//   根拠: YouTube の CSS を写した xfgryujk/blivechat の yt-live-chat-text-message-renderer.css と、
//   steveseguin/social_stream の sources/youtube.js(is-deleted が付いたら消す)。
// 決まり(100年後も安心できるように、記録は消さない):
//   - 消された行は新しいコメントとして記録しない。
//   - もう記録した行は消さずに印(deletedAt = 消されたのを見た時刻)を付ける。本文などはそのまま残す。
//   - 印の付いた行は、数・ランキング・レポート・書き出しの読み出しから外す。
//     ただしスパチャ・ステッカーなど受け取ったお金のある行は、お金は受け取り済みなので残す。
//   - 印の無い古い行は今までどおり。
//   - 「記録 N 件」の速い数(行を読まずに索引で数える)は、裏方が控え(印を付けて外した行の pk の一覧)を
//     storage に残し、数えるときにその pk の行だけを記録で確かめて引く(ytIsHiddenDeletedRow で読み出しと同じ決まり)。
//   - 印を付けたら裏方が画面へ YT_CHAT_DELETED_ROWS を知らせ、画面はもう出している行から外す(全件を読み直さない)。

/**
 * チャット欄の行の要素が「消された」状態か。
 * @param {any} el
 * @returns {boolean}
 */
export function ytChatElementIsDeleted(el) {
  try {
    return Boolean(el && typeof el.hasAttribute === 'function' && el.hasAttribute('is-deleted'));
  } catch {
    return false;
  }
}

/**
 * 記録の行に「消された」印があるか。
 * @param {any} row
 * @returns {boolean}
 */
export function ytIsDeletedRow(row) {
  return Number(row?.deletedAt) > 0;
}

/**
 * 読み出しから印の付いた行を外す(お金のある行は残す)。外す行が無ければ同じ配列を返す。
 * @param {any[]} rows
 * @returns {any[]}
 */
export function ytRowsWithoutDeleted(rows) {
  if (!Array.isArray(rows)) return [];
  if (!rows.some(ytIsHiddenDeletedRow)) return rows;
  return rows.filter((r) => !ytIsHiddenDeletedRow(r));
}

/**
 * 読み出し・数・画面から外す行か(印があり、受け取ったお金の無い行)。外す決まりはここ1つ。
 * @param {any} row
 * @returns {boolean}
 */
export function ytIsHiddenDeletedRow(row) {
  return ytIsDeletedRow(row) && !(Number(row?.amount) > 0);
}

/** 裏方が画面へ送る知らせ(印を付けて外した行の pk)。 */
export const YT_CHAT_DELETED_ROWS = 'YT_CHAT_DELETED_ROWS';
/** 控え(印を付けて外した行の pk の一覧)の storage キーの頭。配信ごとに1つ。 */
export const YT_CHAT_DELETED_HINT_PREFIX = 'yt_chat_deleted_';
/** 控えに残す pk の数の上限(超えたら古い方から落とす=その分だけ速い数が多めに出る)。 */
export const YT_CHAT_DELETED_HINT_MAX = 2000;

/** @param {string} videoId */
export function ytChatDeletedHintKey(videoId) {
  return `${YT_CHAT_DELETED_HINT_PREFIX}${String(videoId || '')}`;
}

/**
 * 控えの値から pk の一覧を取り出す(壊れた値は空)。
 * @param {any} value
 * @returns {string[]}
 */
export function ytChatDeletedHintPks(value) {
  const pks = value && Array.isArray(value.pks) ? value.pks : [];
  return pks.filter((/** @type {any} */ k) => typeof k === 'string' && k.length > 0);
}

/**
 * 配信のまとめの記録件数(itemCount)は、印の付いた行も数えている。画面に出す前に、読み出しから外した行の分を引く。
 * @template {Record<string, any>} T
 * @param {T} summary
 * @param {any} hint 控えの値
 * @returns {T}
 */
export function ytSummaryWithoutDeleted(summary, hint) {
  const hidden = ytChatDeletedHintPks(hint).length;
  const count = Number(summary?.itemCount);
  return hidden && count > 0 ? { ...summary, itemCount: Math.max(0, count - hidden) } : summary;
}

/**
 * 控えの値から、コメントを消された人の鍵(UC… / handle:… / name:…)を取り出す。
 * @param {any} value
 * @returns {string[]}
 */
export function ytChatDeletedHintPeople(value) {
  const people = value && Array.isArray(value.people) ? value.people : [];
  return people.filter((/** @type {any} */ k) => typeof k === 'string' && k.length > 0);
}

/**
 * 記録の行を書いた人の鍵。
 * @param {any} row
 * @returns {string}
 */
export function ytPersonKeyOfRow(row) {
  const channelId = String(row?.channelId || '').trim();
  const name = String(row?.name || '').trim();
  return channelId || (name ? `name:${name}` : '');
}

/**
 * 一覧の末尾へ足す(同じ物は1つ・上限を超えたら古い方から落とす)。
 * @param {string[]} prev
 * @param {string[]} added
 */
function appendRecent(prev, added) {
  const seen = new Set(prev);
  for (const k of Array.isArray(added) ? added : []) {
    if (typeof k !== 'string' || !k) continue;
    seen.delete(k);
    seen.add(k);
  }
  return [...seen].slice(-YT_CHAT_DELETED_HINT_MAX);
}

/**
 * 控えに pk と人を足す。
 * @param {any} prev
 * @param {string[]} pks
 * @param {number} at
 * @param {string[]} [people]
 * @returns {{ pks: string[], people: string[], at: number }}
 */
export function ytMergeChatDeletedHint(prev, pks, at, people = []) {
  return {
    pks: appendRecent(ytChatDeletedHintPks(prev), pks),
    people: appendRecent(ytChatDeletedHintPeople(prev), people),
    at: Number(at) || 0
  };
}

/**
 * 画面がもう持っている記録の控え(byPk・並べた配列)から、知らせの pk の行を外す。
 *   外したら番号(ver)を進め、並べ直し(sorted を捨てる)と応援の集計の数え直し(replaceSeq)を促す。
 * @param {{ byPk?: Map<string, any>, ver?: number, sorted?: any[], sortedVer?: number, pending?: any[], replaced?: boolean, replaceSeq?: number } | null | undefined} cache
 * @param {string[]} pks
 * @returns {number} 外した行の数
 */
export function ytDropRowsFromLiveCache(cache, pks) {
  if (!cache || !(cache.byPk instanceof Map) || !Array.isArray(pks)) return 0;
  let dropped = 0;
  for (const k of pks) {
    if (typeof k === 'string' && cache.byPk.delete(k)) dropped += 1;
  }
  if (!dropped) return 0;
  cache.ver = (Number(cache.ver) || 0) + 1;
  cache.replaceSeq = (Number(cache.replaceSeq) || 0) + 1;
  cache.sorted = undefined;
  cache.sortedVer = undefined;
  cache.pending = [];
  cache.replaced = false;
  return dropped;
}

/**
 * 行に印を付けた写しを返す。もう印がある行は null(最初に見た時刻を残す)。
 * @param {any} row
 * @param {number} at
 * @returns {any | null}
 */
export function ytMarkRowDeleted(row, at) {
  if (!row || ytIsDeletedRow(row)) return null;
  const when = Number(at) > 0 ? Number(at) : 1;
  return { ...row, deletedAt: when };
}
