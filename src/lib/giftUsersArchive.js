/**
 * 送り主一覧(nls_gift_users_<lv>)の「古い人の置き場」(nls_giftusr_old_<lv>)。
 *
 * なぜ要るか:
 *   nls_gift_users_<lv> は 1 配信 2,000 人まで(MAX_GIFT_USERS_PER_LIVE)で、超えると最初に投げた人から
 *   黙って捨てていた。大きな配信では「アイテムを投げた人 N 人」(ポップアップ・HTML レポート・マーケ分析)、
 *   過去の配信と比べる表の「ギフト人数」、マーケ分析の送り主まわりの分析から最初の方の人が消えていた。
 *   匿名の人(ID 無し・名前ごとに1人)は個別ギフトから数え直せないので、消えると戻らなかった。
 *   2,000 人の上限そのものは残す: このキーはギフトのたびに読み直して書き直し(RMW)、変わるたびに
 *   会場・コメビュ・ポップアップへ値ごと届く(chrome.storage.onChanged)。ここを大きくすると毎ギフトの
 *   書き込みと配達が重くなる。そこで、あふれた古い人を 400 人ずつまとめてこの置き場へ移す
 *   (置き場の書き直しは新しい人 400 人に 1 回)。画面の一覧・演出は今までどおり新しい側だけを見る。
 *   人数・レポート・書き出しは置き場と合わせて全部を読む(readFullStoredGiftUsersFromBag)。
 *   個別ギフトの置き場(giftEventsArchive.js・nls_giftev_old_<lv>)と同じ作り。
 *
 * 置き場の鍵は nls_gift_users_ で始めない(配信 ID と取り違えない・ポップアップの描き直しの合図にしない)。
 *
 * 副作用なし。
 *
 * @module giftUsersArchive
 */
import { giftUsersStorageKey } from './storageKeys.js';
import { nicknameShouldReplaceExisting } from './giftDisplayNickname.js';

const USERS_PREFIX = 'nls_gift_users_';
const ARCHIVE_PREFIX = 'nls_giftusr_old_';

/**
 * @param {unknown} liveId
 * @returns {string}
 */
export function giftUsersArchiveKey(liveId) {
  return `${ARCHIVE_PREFIX}${String(liveId ?? '').trim().toLowerCase()}`;
}

/**
 * nls_gift_users_<lv> の鍵から置き場の鍵を返す(それ以外の鍵は '')。
 * @param {unknown} usersKey
 * @returns {string}
 */
export function giftUsersArchiveKeyForUsersKey(usersKey) {
  const k = String(usersKey ?? '');
  if (!k.startsWith(USERS_PREFIX) || k.length <= USERS_PREFIX.length) return '';
  return `${ARCHIVE_PREFIX}${k.slice(USERS_PREFIX.length)}`;
}

/**
 * 全部を読むときに get する鍵(新しい側と置き場)。
 * @param {unknown} liveId
 * @returns {string[]}
 */
export function giftUsersKeysWithArchive(liveId) {
  return [giftUsersStorageKey(String(liveId ?? '').trim().toLowerCase()), giftUsersArchiveKey(liveId)];
}

/**
 * 置き場へ移す人を足す(同じ userId が既に置き場にいれば足さない=最初に見た時刻を残す)。元の配列は書き換えない。
 * @param {unknown} existing 置き場の今の値
 * @param {unknown[]} moved 新しい側からあふれた人(古い順)
 * @returns {unknown[]}
 */
export function appendGiftUsersArchive(existing, moved) {
  const base = Array.isArray(existing) ? existing : [];
  const ids = new Set(base.map((u) => userIdOf(u)).filter(Boolean));
  const add = (Array.isArray(moved) ? moved : []).filter((u) => {
    const id = userIdOf(u);
    if (!id || ids.has(id)) return false;
    ids.add(id);
    return true;
  });
  return add.length ? base.concat(add) : base;
}

/**
 * 置き場と新しい側を古い順につないで読む(1人1行)。置き場へ移した人がまた投げて新しい側にも
 *   いるときは、置き場の行(最初に見た時刻)に1つにまとめ、名前は新しい側の方がよければ替える。
 * @param {unknown} hotRaw nls_gift_users_<lv> の値
 * @param {unknown} archiveRaw nls_giftusr_old_<lv> の値
 * @returns {any[]}
 */
export function readFullStoredGiftUsers(hotRaw, archiveRaw) {
  const hot = Array.isArray(hotRaw) ? hotRaw : [];
  const archive = Array.isArray(archiveRaw) ? archiveRaw : [];
  if (!archive.length) return hot;
  /** @type {Map<string, any>} */
  const byId = new Map();
  for (const u of archive) {
    const id = userIdOf(u);
    if (id && !byId.has(id)) byId.set(id, u);
  }
  for (const u of hot) {
    const id = userIdOf(u);
    if (!id) continue;
    const prev = byId.get(id);
    if (!prev) {
      byId.set(id, u);
      continue;
    }
    if (nicknameShouldReplaceExisting(prev.nickname, String(u?.nickname ?? '').trim(), id)) {
      byId.set(id, { ...prev, nickname: u.nickname });
    }
  }
  return [...byId.values()];
}

/**
 * chrome.storage.local.get(giftUsersKeysWithArchive(lv)) の結果から全部を読む。
 * @param {Record<string, unknown>|null|undefined} bag
 * @param {unknown} liveId
 * @returns {any[]}
 */
export function readFullStoredGiftUsersFromBag(bag, liveId) {
  const b = bag && typeof bag === 'object' ? bag : {};
  const [hotKey, archiveKey] = giftUsersKeysWithArchive(liveId);
  return readFullStoredGiftUsers(b[hotKey], b[archiveKey]);
}

/** @param {unknown} u */
function userIdOf(u) {
  return u && typeof u === 'object' ? String(/** @type {{ userId?: unknown }} */ (u).userId ?? '').trim() : '';
}
