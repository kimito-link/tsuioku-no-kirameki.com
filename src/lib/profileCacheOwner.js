/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】名前・顔の控えとフォロワー数の控えへ差分を当てる規則、裏方1本の書き込み列、画面側の送り口
 * 【この箱に入らないもの】fetch / DOM / chrome.*(呼び出し側が get/set/sendMessage を渡す)
 * 【書けるstorageキー】なし(渡された set だけ)
 * 【正本宣言】nls_user_comment_profile_v1・nls_user_comment_profile_new_v1 と nls_commenter_follow_v1 への書き込み規則はこのファイルのみ
 *
 * profileCacheOwner.js — 2つの控えの書き手を裏方(service worker)ただ1人にする入口。
 *
 * 真因: 横の欄は手元の控えを丸ごと書き、視聴ページは「読む→足す→丸ごと書く」をしていた。別の画面どうしは
 *   同じ列に並ばないので、読んでから書くまでの間に別の画面が覚えた名前・顔・フォロワー数が、上書きで消えた。
 * 直し方: 画面は覚えた人だけを差分で送り、裏方が1本の列で読み直してから当てる。画面は控えを読むだけ。
 */
import { KEY_COMMENTER_FOLLOW_CACHE, KEY_USER_COMMENT_PROFILE_CACHE, KEY_USER_COMMENT_PROFILE_NEW } from './storageKeys.js';
import { PROFILE_CACHE_KEYS, profileRawFromBag } from './profileCacheRaw.js';
import {
  normalizeUserCommentProfileMap,
  pruneUserCommentProfileMap,
  upsertUserCommentProfileFromEntry,
} from './userCommentProfileCache.js';
import { normalizeCommenterFollowEntry, normalizeCommenterFollowMap, upsertCommenterFollowEntry } from './commenterFollowCache.js';
import { sendToOwner } from './ownerMessage.js';

/** 裏方へ送るメッセージ type。 */
export const PROFILE_CACHE_WRITE_MSG = 'NLS_PROFILE_CACHE_WRITE';

/** 1回のメッセージで送る人数の上限(控えの上限と同じ)。裏方もこれより後ろは読まない。 */
export const PROFILE_CACHE_BATCH_MAX = 5000;

/** 同じ人・同じ中身を送り直さない時間(ms)。 */
const SENT_FORGET_MS = 10 * 60_000;

/**
 * @typedef {{ uid: string, nickname?: string, avatarUrl?: string, at?: number }} ProfileRow at = 最後に見た時刻
 * @typedef {{ uid: string, entry: import('./commenterFollowCache.js').CommenterFollowEntry }} FollowRow
 * @typedef {{ broadcasterUid?: string, broadcasterIconUrl?: string }} BroadcasterCtx
 * @typedef {{ profiles?: ProfileRow[], follows?: FollowRow[], keyPrefix?: string }} ProfileCacheWrite
 *   keyPrefix は、他サービスの画面の仕切り(ytMergedIsolation.js)が付ける控えの置き場
 */

/**
 * 差分を控えへ当てる(純関数)。変わったキーだけ返す。何も変わらなければ null。
 * @param {Record<string, unknown>} bag
 * @param {ProfileCacheWrite} write
 * @param {number} now
 * @param {boolean} [fold] 小さい鍵の分を、大きい控えへ移すか
 * @returns {Record<string, unknown> | null}
 */
export function applyProfileCacheWrite(bag, write, now, fold = false) {
  const prefix = write.keyPrefix || '';
  /** @type {Record<string, unknown>} */
  const out = {};
  if (write.profiles?.length) {
    const map = normalizeUserCommentProfileMap(profileRawFromBag(bag, prefix), { nowMs: now });
    const changed = new Set();
    for (const row of write.profiles) {
      const uid = String(row?.uid || '').trim();
      const isNew = !map[uid];
      if (!upsertUserCommentProfileFromEntry(map, { userId: uid, nickname: row.nickname, avatarUrl: row.avatarUrl })) continue;
      // 新しく入る人は「最後に見た時刻」で並べる。上限を超えた配信で、刈られた人が毎回いちばん新しい人として戻らないように
      const at = Number(row.at);
      if (isNew && at > 0) map[uid].updatedAt = Math.min(now, at);
      changed.add(uid);
    }
    const kept = pruneUserCommentProfileMap(map, undefined, { nowMs: now });
    const learned = [...changed].filter((uid) => kept[uid]);
    if (learned.length) {
      const old = bag[prefix + KEY_USER_COMMENT_PROFILE_NEW];
      const recent = { .../** @type {Record<string, unknown>} */ (old), ...Object.fromEntries(learned.map((uid) => [uid, kept[uid]])) };
      if (fold || Object.keys(kept).length <= PROFILE_WRITE_FREE_PEOPLE || Object.keys(recent).length > PROFILE_NEW_MAX) {
        out[prefix + KEY_USER_COMMENT_PROFILE_CACHE] = kept;
        if (old) out[prefix + KEY_USER_COMMENT_PROFILE_NEW] = {};
      } else {
        out[prefix + KEY_USER_COMMENT_PROFILE_NEW] = recent;
      }
    }
  }
  if (write.follows?.length) {
    const map = normalizeCommenterFollowMap(bag[prefix + KEY_COMMENTER_FOLLOW_CACHE], { nowMs: now });
    let changed = false;
    for (const row of write.follows) {
      if (upsertCommenterFollowEntry(map, row?.uid, normalizeCommenterFollowEntry(row?.entry, now))) changed = true;
    }
    if (changed) out[prefix + KEY_COMMENTER_FOLLOW_CACHE] = map;
  }
  return Object.keys(out).length ? out : null;
}

/**
 * 控えがこの人数を超えたら、書く間隔を空ける(influenceCacheOwner.js と同じ決め方)。
 * 控えは丸ごと書くので、1人足すたびに全員ぶんの新旧2つが、開いている画面と配信タブの全部へ配られる
 *   (2026-12-25 計測: 配信7本で、この控えだけで30秒に約341万文字)。
 */
export const PROFILE_WRITE_FREE_PEOPLE = 200;
/** 大きい控えを書く最短間隔(ms)。画面側があきらめる時間(OWNER_TIMEOUT_MS)より十分短くする。 */
export const PROFILE_WRITE_GAP_MS = 2000;
/** 大きい控えのあいだは、覚えた人を小さい鍵へ書く。この人数か時間を超えたら、大きい控えへ移す。 */
export const PROFILE_NEW_MAX = 200;
export const PROFILE_NEW_MAX_MS = 60_000;

/**
 * 裏方側: 届いた差分を1本の列で「読み直す→当てる→書く」。並んで待っている分は1回の読み書きにまとめる。
 * @param {{
 *   get: (keys: string[]) => Promise<Record<string, unknown>>,
 *   set: (items: Record<string, unknown>) => Promise<void>,
 *   now?: () => number,
 *   wait?: (ms: number) => Promise<unknown>
 * }} deps
 */
export function createProfileCacheOwner(deps) {
  const now = deps.now || (() => Date.now());
  const wait = deps.wait || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  /** @type {Promise<unknown>} */
  let tail = Promise.resolve();
  /** @type {Map<string, { profiles: ProfileRow[], follows: FollowRow[] }>} 置き場ごとの待ち */
  let waiting = new Map();
  /** @type {Promise<boolean> | null} */
  let scheduled = null;
  let nextWriteAt = 0;
  /** @type {Map<string, number>} 置き場ごとの、小さい鍵に足し始めた時刻 */
  const recentSince = new Map();

  const run = async () => {
    const restMs = Math.min(nextWriteAt - now(), PROFILE_WRITE_GAP_MS);
    if (restMs > 0) await wait(restMs);
    const batch = waiting;
    waiting = new Map();
    scheduled = null;
    const keys = [...batch.keys()].flatMap((p) => [...PROFILE_CACHE_KEYS.map((k) => p + k), p + KEY_COMMENTER_FOLLOW_CACHE]);
    const bag = (await deps.get(keys)) || {};
    /** @type {Record<string, unknown>} */
    const out = {};
    for (const [keyPrefix, rows] of batch) {
      const fold = now() - (recentSince.get(keyPrefix) ?? now()) > PROFILE_NEW_MAX_MS;
      Object.assign(out, applyProfileCacheWrite(bag, { ...rows, keyPrefix }, now(), fold));
    }
    if (!Object.keys(out).length) return false;
    await deps.set(out);
    let big = Object.values(out).some((map) => Object.keys(/** @type {object} */ (map)).length > PROFILE_WRITE_FREE_PEOPLE);
    for (const keyPrefix of batch.keys()) {
      if (out[keyPrefix + KEY_USER_COMMENT_PROFILE_CACHE]) recentSince.delete(keyPrefix);
      else if (out[keyPrefix + KEY_USER_COMMENT_PROFILE_NEW]) {
        big = true;
        if (!recentSince.has(keyPrefix)) recentSince.set(keyPrefix, now());
      }
    }
    nextWriteAt = big ? now() + PROFILE_WRITE_GAP_MS : 0;
    return true;
  };

  return {
    /**
     * @param {ProfileCacheWrite} write
     * @returns {Promise<boolean>} 控えが変わったら true
     */
    apply({ profiles = [], follows = [], keyPrefix = '' }) {
      const rows = waiting.get(keyPrefix) || { profiles: [], follows: [] };
      rows.profiles.push(...profiles.slice(0, PROFILE_CACHE_BATCH_MAX));
      rows.follows.push(...follows.slice(0, PROFILE_CACHE_BATCH_MAX));
      waiting.set(keyPrefix, rows);
      if (!scheduled) {
        scheduled = tail.then(run);
        tail = scheduled.catch(() => {});
      }
      return scheduled;
    },
  };
}

/**
 * 記録の行・入室・取得した名前を、送れる形にする。配信者の顔が別の人に付くのを防ぐ決まりもここで当てる。
 * @param {Iterable<{ userId?: string | null, nickname?: string, avatarUrl?: string | null }>} entries
 * @param {BroadcasterCtx} [ctx]
 * @returns {ProfileRow[]}
 */
export function profileRowsFromEntries(entries, ctx) {
  /** @type {Record<string, import('./userCommentProfileCache.js').UserCommentProfileCacheEntry>} */
  const map = {};
  for (const e of entries) upsertUserCommentProfileFromEntry(map, e, ctx);
  return profileRowsChanged(map, null);
}

/**
 * 手元の控えのうち、保存されている控えと違う人だけを送れる形にする。
 * @param {Record<string, import('./userCommentProfileCache.js').UserCommentProfileCacheEntry> | null | undefined} local
 * @param {unknown} stored 保存されている控え(生のまま)
 * @returns {ProfileRow[]}
 */
export function profileRowsChanged(local, stored) {
  const old = /** @type {Record<string, any>} */ (stored && typeof stored === 'object' ? stored : {});
  return Object.entries(local || {})
    .filter(([uid, e]) => (e.nickname || '') !== (old[uid]?.nickname || '') || (e.avatarUrl || '') !== (old[uid]?.avatarUrl || ''))
    .map(([uid, e]) => ({ uid, nickname: e.nickname, avatarUrl: e.avatarUrl, at: e.updatedAt }));
}

/**
 * 画面側の送り口。送っている間に増えた分は次の1回にまとめ、送れなかった分は次に足すときに一緒に送る。
 * @param {{ sendMessage: (msg: any) => Promise<unknown> | unknown, now?: () => number, retryDelaysMs?: readonly number[], timeoutMs?: number }} deps
 */
export function createProfileCacheClient(deps) {
  const now = deps.now || (() => Date.now());
  /** @type {Map<string, ProfileRow>} */
  let profiles = new Map();
  /** @type {Map<string, FollowRow>} */
  let follows = new Map();
  /** @type {Map<string, string>} 受け取ってもらえた中身 */
  const sent = new Map();
  let sentSince = now();
  /** @type {Promise<unknown>} */
  let tail = Promise.resolve();
  /** @type {Promise<boolean> | null} */
  let scheduled = null;
  const sig = (/** @type {ProfileRow} */ p) => `${p.nickname || ''}\n${p.avatarUrl || ''}`;

  /** 名前と顔は別々に届くので、空いている方は前の行で埋める @param {Map<string, ProfileRow>} into @param {ProfileRow} row */
  const putProfile = (into, row) => {
    const prev = into.get(row.uid);
    into.set(row.uid, { ...row, at: row.at ?? prev?.at, nickname: row.nickname || prev?.nickname, avatarUrl: row.avatarUrl || prev?.avatarUrl });
  };
  /** 控えを消した回数。送っている間に消されたら、送れなかった分も送った覚えも戻さない */
  let resets = 0;

  const flush = async () => {
    const p = profiles;
    const f = follows;
    const resetsAtSend = resets;
    profiles = new Map();
    follows = new Map();
    scheduled = null;
    const ok = await sendToOwner(deps.sendMessage, {
      type: PROFILE_CACHE_WRITE_MSG, profiles: [...p.values()], follows: [...f.values()],
    }, deps.retryDelaysMs, deps.timeoutMs);
    if (resets !== resetsAtSend) return ok;
    if (ok) {
      for (const [uid, row] of p) sent.set(uid, sig(row));
    } else {
      const back = new Map(p);
      for (const row of profiles.values()) putProfile(back, row); // 送っている間に届いた「名前だけ」の行で、先の顔を消さない
      profiles = new Map([...back].slice(-PROFILE_CACHE_BATCH_MAX));
      follows = new Map([...f, ...follows].slice(-PROFILE_CACHE_BATCH_MAX));
    }
    return ok;
  };

  return {
    /**
     * @param {{ profiles?: ProfileRow[], follows?: FollowRow[] }} rows
     * @returns {Promise<boolean>} 裏方が受け取ったら true(送る物が無いときも true)
     */
    add(rows) {
      if (now() - sentSince > SENT_FORGET_MS) {
        sent.clear();
        sentSince = now();
      }
      let added = false;
      for (const row of rows.profiles || []) {
        if (sent.get(row.uid) === sig(row)) continue;
        putProfile(profiles, row);
        added = true;
      }
      for (const row of rows.follows || []) {
        follows.set(row.uid, row);
        added = true;
      }
      if (!added) return Promise.resolve(true);
      if (!scheduled) {
        scheduled = tail.then(flush);
        tail = scheduled;
      }
      return scheduled;
    },
    /** 控えを消したとき: 待っている分も、送った覚えも捨てる */
    reset() {
      resets += 1;
      profiles.clear();
      follows.clear();
      sent.clear();
    },
  };
}
