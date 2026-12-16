/**
 * 個別ギフト(nls_gift_events_<lv>)の「古い分の置き場」(nls_giftev_old_<lv>)。
 *
 * なぜ要るか:
 *   nls_gift_events_<lv> は 1 配信 500 件までで、超えた古い分は黙って捨てていた。大きな配信では
 *   ギフトの前半が記録から消え、HTML レポートのギフト明細・送り主ごとの合計・書き出しが欠けていた。
 *   500 件の上限そのものは残す: このキーはギフトのたびに読み直して書き直し(RMW)、変わるたびに
 *   会場・コメビュ・ポップアップへ値ごと届く(chrome.storage.onChanged)。ここを大きくすると毎ギフトの
 *   書き込みと配達が重くなる。そこで、あふれた分を 100 件ずつまとめてこの置き場へ移す
 *   (置き場の書き直しは 100 件に 1 回)。画面の一覧・演出は今までどおり新しい 500 件だけを見る。
 *   合計・レポート・書き出しは置き場と合わせて全部を読む(readFullStoredGiftEventsFromBag)。
 *
 * 副作用なし。
 *
 * @module giftEventsArchive
 */
import { readStoredGiftEvents } from './giftItemlessCollapse.js';

const EVENTS_PREFIX = 'nls_gift_events_';
const ARCHIVE_PREFIX = 'nls_giftev_old_';

/**
 * @param {unknown} liveId
 * @returns {string}
 */
export function giftEventsStorageKey(liveId) {
  return `${EVENTS_PREFIX}${String(liveId ?? '').trim().toLowerCase()}`;
}

/**
 * @param {unknown} liveId
 * @returns {string}
 */
export function giftEventsArchiveKey(liveId) {
  return `${ARCHIVE_PREFIX}${String(liveId ?? '').trim().toLowerCase()}`;
}

/**
 * nls_gift_events_<lv> の鍵から置き場の鍵を返す(それ以外の鍵は '')。
 * @param {unknown} eventsKey
 * @returns {string}
 */
export function giftEventsArchiveKeyForEventsKey(eventsKey) {
  const k = String(eventsKey ?? '');
  if (!k.startsWith(EVENTS_PREFIX) || k.length <= EVENTS_PREFIX.length) return '';
  return `${ARCHIVE_PREFIX}${k.slice(EVENTS_PREFIX.length)}`;
}

/**
 * 全部を読むときに get する鍵(新しい 500 件と置き場)。
 * @param {unknown} liveId
 * @returns {string[]}
 */
export function giftEventsKeysWithArchive(liveId) {
  return [giftEventsStorageKey(liveId), giftEventsArchiveKey(liveId)];
}

/**
 * 置き場へ移す分を足す(番号 messageId が既にある投げは足さない)。元の配列は書き換えない。
 * @param {unknown} existing 置き場の今の値
 * @param {unknown[]} moved 新しい 500 件からあふれた分(古い順)
 * @returns {unknown[]}
 */
export function appendGiftEventsArchive(existing, moved) {
  const base = Array.isArray(existing) ? existing : [];
  const ids = new Set(base.map((e) => messageIdOf(e)).filter(Boolean));
  const add = (Array.isArray(moved) ? moved : []).filter((e) => {
    const id = messageIdOf(e);
    if (!id) return true;
    if (ids.has(id)) return false;
    ids.add(id);
    return true;
  });
  return add.length ? base.concat(add) : base;
}

/**
 * 置き場と新しい 500 件を古い順につないで、画面・合計・書き出しに渡せる形で読む(readStoredGiftEvents)。
 *   置き場へ移した投げが再送で新しい側にもう一度入っていたら、新しい側の写しは数えない。
 * @param {unknown} hotRaw nls_gift_events_<lv> の値
 * @param {unknown} archiveRaw nls_giftev_old_<lv> の値
 * @returns {any[]}
 */
export function readFullStoredGiftEvents(hotRaw, archiveRaw) {
  const hot = Array.isArray(hotRaw) ? hotRaw : [];
  const archive = Array.isArray(archiveRaw) ? archiveRaw : [];
  if (!archive.length) return readStoredGiftEvents(hot);
  const archived = new Set(archive.map((e) => messageIdOf(e)).filter(Boolean));
  const fresh = hot.filter((e) => {
    const id = messageIdOf(e);
    return !id || !archived.has(id);
  });
  return readStoredGiftEvents(archive.concat(fresh));
}

/**
 * chrome.storage.local.get(giftEventsKeysWithArchive(lv)) の結果から全部を読む。
 * @param {Record<string, unknown>|null|undefined} bag
 * @param {unknown} liveId
 * @returns {any[]}
 */
export function readFullStoredGiftEventsFromBag(bag, liveId) {
  const b = bag && typeof bag === 'object' ? bag : {};
  return readFullStoredGiftEvents(b[giftEventsStorageKey(liveId)], b[giftEventsArchiveKey(liveId)]);
}

/** @param {unknown} e */
function messageIdOf(e) {
  return e && typeof e === 'object' ? String(/** @type {{ messageId?: unknown }} */ (e).messageId ?? '').trim() : '';
}
