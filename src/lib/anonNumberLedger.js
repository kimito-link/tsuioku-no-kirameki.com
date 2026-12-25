/**
 * 匿名の「匿名N」番号の台帳(放送ごと・登場順)の純関数。
 *
 * 2026-12-05 りんく選択「登場順に番号を振る」: ハッシュで番号を作る方式(nicoUserPage.js#anonymousDisplayLabel の
 *   予備)だと、匿名が数百人いる放送で別の人に同じ番号が付く(実測 647人中17組)。放送ごとに台帳を持ち、
 *   初めて記録された順に 1,2,3… と振れば、同じ放送の中では必ず重ならない。
 *
 * ■ 形
 *   台帳 `nls_anon_numbers_v1_<lv>` = { v: 1, ids: ['a:xxx', 'a:yyy', …] }。番号 = 配列の位置 + 1。
 *   ★追記だけ(並べ替え・削除をしない)= 一度付いた番号は変わらない。
 *   新しい人の分 `nls_anon_numbers_new_v1_<lv>` = { v: 1, at: 台帳の人数, ids }。storage に書くと鍵の全文が開いている
 *   全部の画面へ配られるので、1人増えるたびに台帳を書き直さず、ここへ足す。ANON_NUMBER_NEW_MAX 人たまったら台帳へ移す。
 *   目次 `nls_anon_numbers_index_v1` = 最近の放送 lv の並び(新しい順・最大 ANON_NUMBER_KEEP_LIVES)。
 *   目次から外れた放送の台帳は消す(storage を増やし続けない)。消えた放送は予備のハッシュ番号に戻る。
 * ■ 書き手は SW 1 か所(src/extension/anon-number-sw.js)。各画面は読むだけ(src/extension/anonNumberClient.js)。
 */

export const ANON_NUMBER_KEY_PREFIX = 'nls_anon_numbers_v1_';
export const ANON_NUMBER_NEW_KEY_PREFIX = 'nls_anon_numbers_new_v1_';
/** 新しい人の分がこの人数になったら台帳へ移す。 */
export const ANON_NUMBER_NEW_MAX = 200;
export const KEY_ANON_NUMBER_INDEX = 'nls_anon_numbers_index_v1';
export const ANON_NUMBER_MESSAGE_TYPE = 'NLS_ANON_NUMBER_ASSIGN';
/** 台帳を残す放送の数(最近のもの)。 */
export const ANON_NUMBER_KEEP_LIVES = 10;
/** 1放送の台帳に載せる人数の上限(壊れた入力で storage を膨らませない)。 */
export const ANON_NUMBER_MAX_IDS = 20000;

/**
 * @param {unknown} liveId
 * @returns {string} 'lv123' 形式(小文字)。不正なら ''
 */
export function normalizeAnonNumberLiveId(liveId) {
  const s = String(liveId == null ? '' : liveId).trim().toLowerCase();
  return /^lv\d{1,15}$/.test(s) ? s : '';
}

/**
 * @param {unknown} liveId
 * @returns {string} 台帳の storage キー。不正な lv なら ''
 */
export function anonNumberStorageKey(liveId) {
  const lid = normalizeAnonNumberLiveId(liveId);
  return lid ? `${ANON_NUMBER_KEY_PREFIX}${lid}` : '';
}

/**
 * @param {unknown} liveId
 * @returns {string} 新しい人の分の storage キー。不正な lv なら ''
 */
export function anonNumberNewStorageKey(liveId) {
  const lid = normalizeAnonNumberLiveId(liveId);
  return lid ? `${ANON_NUMBER_NEW_KEY_PREFIX}${lid}` : '';
}

/**
 * 台帳か新しい人の分のキーから lv を取り出す。どちらでもなければ ''。
 * @param {unknown} key
 */
export function liveIdFromAnonNumberKey(key) {
  const s = String(key || '');
  const prefix = [ANON_NUMBER_KEY_PREFIX, ANON_NUMBER_NEW_KEY_PREFIX].find((p) => s.startsWith(p));
  return prefix ? normalizeAnonNumberLiveId(s.slice(prefix.length)) : '';
}

/**
 * 新しい人の分から、先頭 held 人を持っている側に足りない ID を出す。
 * @param {unknown} rawNew
 * @param {number} held 持っている人数
 * @returns {string[]|null} 足す ID(登場順)。間が抜けていて足せないなら null
 */
export function anonIdsAfter(rawNew, held) {
  const src = /** @type {any} */ (rawNew);
  if (!src || typeof src !== 'object' || !Array.isArray(src.ids)) return [];
  const at = Number(src.at);
  if (!Number.isInteger(at) || at < 0 || at > held) return null;
  return src.ids.slice(held - at);
}

/**
 * storage から読んだ2つの鍵を1つの台帳にする。
 * @param {Record<string, unknown>|null|undefined} bag
 * @param {unknown} liveId
 * @returns {{ v: 1, ids: string[] }}
 */
export function anonLedgerFromBag(bag, liveId) {
  const base = normalizeAnonNumberLedger(bag?.[anonNumberStorageKey(liveId)]);
  return appendAnonIds(base, anonIdsAfter(bag?.[anonNumberNewStorageKey(liveId)], base.ids.length) || []).ledger;
}

/**
 * 台帳に載せる匿名 ID か。数値 ID(本登録)・空・長すぎ・記号混じりは載せない。
 * @param {unknown} id
 */
export function isLedgerAnonId(id) {
  const s = String(id == null ? '' : id).trim();
  if (!s || /^\d+$/.test(s)) return false;
  return /^[A-Za-z0-9:_-]{4,64}$/.test(s);
}

/**
 * 壊れた値でも使える形にそろえる(重複は最初の位置だけ残す=番号が変わらない)。
 * @param {unknown} raw
 * @returns {{ v: 1, ids: string[] }}
 */
export function normalizeAnonNumberLedger(raw) {
  const src = raw && typeof raw === 'object' && Array.isArray(/** @type {any} */ (raw).ids)
    ? /** @type {any} */ (raw).ids
    : [];
  const seen = new Set();
  /** @type {string[]} */
  const ids = [];
  for (const x of src) {
    if (ids.length >= ANON_NUMBER_MAX_IDS) break;
    const s = String(x == null ? '' : x).trim();
    if (!isLedgerAnonId(s) || seen.has(s)) continue;
    seen.add(s);
    ids.push(s);
  }
  return { v: 1, ids };
}

/**
 * 新しく来た ID を登場順で末尾に足す。既にある ID は足さない(番号は変わらない)。
 * @param {unknown} raw 今の台帳
 * @param {readonly unknown[]} incoming 来た順の ID
 * @returns {{ ledger: { v: 1, ids: string[] }, added: string[] }}
 */
export function appendAnonIds(raw, incoming) {
  const ledger = normalizeAnonNumberLedger(raw);
  const seen = new Set(ledger.ids);
  /** @type {string[]} */
  const added = [];
  for (const x of Array.isArray(incoming) ? incoming : []) {
    if (ledger.ids.length >= ANON_NUMBER_MAX_IDS) break;
    const s = String(x == null ? '' : x).trim();
    if (!isLedgerAnonId(s) || seen.has(s)) continue;
    seen.add(s);
    ledger.ids.push(s);
    added.push(s);
  }
  return { ledger, added };
}

/**
 * 台帳 → ID から番号への表。
 * @param {unknown} raw
 * @returns {Map<string, number>}
 */
export function anonNumberMapFromLedger(raw) {
  const { ids } = normalizeAnonNumberLedger(raw);
  /** @type {Map<string, number>} */
  const map = new Map();
  ids.forEach((id, i) => map.set(id, i + 1));
  return map;
}

/**
 * @param {unknown} raw
 * @returns {string[]} 新しい順の lv(重複なし・不正は捨てる)
 */
export function normalizeAnonNumberIndex(raw) {
  const out = [];
  const seen = new Set();
  for (const x of Array.isArray(raw) ? raw : []) {
    const lid = normalizeAnonNumberLiveId(x);
    if (!lid || seen.has(lid)) continue;
    seen.add(lid);
    out.push(lid);
  }
  return out;
}

/**
 * 放送を目次の先頭へ。あふれた古い放送は dropped に返す(呼び手が台帳を消す)。
 * @param {unknown} rawIndex
 * @param {unknown} liveId
 * @param {number} [keep]
 * @returns {{ index: string[], dropped: string[], changed: boolean }}
 */
export function touchAnonNumberIndex(rawIndex, liveId, keep = ANON_NUMBER_KEEP_LIVES) {
  const before = normalizeAnonNumberIndex(rawIndex);
  const lid = normalizeAnonNumberLiveId(liveId);
  if (!lid) return { index: before, dropped: [], changed: false };
  const all = [lid, ...before.filter((x) => x !== lid)];
  const n = Math.max(1, Math.floor(Number(keep) || ANON_NUMBER_KEEP_LIVES));
  const index = all.slice(0, n);
  const dropped = all.slice(n);
  const changed = index.length !== before.length || index.some((x, i) => x !== before[i]) ||
    !Array.isArray(rawIndex) || rawIndex.length !== before.length;
  return { index, dropped, changed };
}
