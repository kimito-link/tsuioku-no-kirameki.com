import {
  KEY_COMMENTER_FOLLOW_CACHE,
  KEY_PROFILE_RESOLVE_STATE,
  KEY_USER_COMMENT_PROFILE_CACHE
} from './storageKeys.js';
import {
  applyUserCommentProfileMapToEntries,
  normalizeUserCommentProfileMap,
  pruneUserCommentProfileMap,
  upsertUserCommentProfileFromEntry
} from './userCommentProfileCache.js';
import {
  commenterFollowEntryFromProfile,
  normalizeCommenterFollowMap,
  upsertCommenterFollowEntry
} from './commenterFollowCache.js';
import { pruneProfileResolveMap, recordProfileResult } from './profileResolveState.js';

/**
 * 名前・アイコンの横断キャッシュ(nls_user_comment_profile_v1)と、それと一緒に書くフォロー/解決状態の
 * キャッシュを「書く直前に読み直して足す」ための入口(content-entry から移設)。
 *
 * 真因: このキャッシュは content の中だけで3か所が書いていた。
 *   ① コメント記録(persistCommentRowsImpl・記録チェーンで直列)
 *   ② 視聴者入室(flushInterceptViewerJoin・postMessage ごとに void で並走)
 *   ③ nvapi のプロフィール解決(maybeResolveNamedUserProfilesOnce・最大8人を順に問い合わせてから書く)
 *   ②③ は記録チェーンの外で get→(待ち)→set していたので、間に入った書き込みを古い地図で上書きしていた。
 *   特に③は数秒の通信の前に読んだ地図をそのまま書き戻すので、その間に①が覚えた名前・アイコンが毎回消え、
 *   逆に③が取ったアイコンを①が上書きで消すと「解決済み(24時間は取り直さない)」だけが残り、
 *   会場の席やパネルが白い丸のまま埋まらなかった。
 * 直し方: ②③(とフォローの取得)も①と同じ記録チェーンに並べ、チェーンの中で storage を読み直して
 *   自分の分だけ足して書く。通信は今までどおりチェーンの外で済ませる(記録を待たせない)。
 *
 * @param {{
 *   get: (keys: string[]) => Promise<Record<string, unknown>>,
 *   set: (items: Record<string, unknown>) => Promise<void>,
 *   enqueue: <T>(job: () => Promise<T>) => Promise<T>
 * }} deps enqueue は記録チェーンへ1件並べて、その結果を返す
 */
export function createProfileCacheChainWriter(deps) {
  /**
   * keys を読み直し、apply が返した分だけ書く(チェーンの中で1回)。
   * @param {string[]} keys
   * @param {(bag: Record<string, unknown>) => Record<string, unknown>|null|undefined} apply
   * @returns {Promise<Record<string, unknown>|null>} 書いた中身(書かなければ null)
   */
  const rmw = (keys, apply) =>
    deps.enqueue(async () => {
      const bag = (await deps.get(keys)) || {};
      const save = apply(bag);
      if (!save || Object.keys(save).length === 0) return null;
      await deps.set(save);
      return save;
    });

  /** @type {{ entries: ProfileUpsertEntry[], ctx: BroadcasterCtx }[]} */
  let pending = [];
  /** @type {Promise<Record<string, unknown>|null>|null} */
  let scheduled = null;

  /**
   * 名前・アイコンを足す(視聴者入室用)。入室は1秒に何通も来るので、チェーンにまだ並んでいる分へ
   * 相乗りさせる(storage が詰まっても入室の数だけ記録チェーンが伸びない)。
   * @param {ProfileUpsertEntry[]} entries
   * @param {BroadcasterCtx} ctx
   */
  const upsertProfiles = (entries, ctx) => {
    if (Array.isArray(entries) && entries.length) pending.push({ entries, ctx });
    if (scheduled) return scheduled;
    const job = rmw([KEY_USER_COMMENT_PROFILE_CACHE], (bag) => {
      const batch = pending;
      pending = [];
      if (scheduled === job) scheduled = null;
      return applyProfileUpsertsToBag(bag, batch);
    });
    scheduled = job;
    // 読む前に失敗(timeout 等)したら相乗り口を開け直す。足し損ねた分は pending に残り次の回で書く。
    const reopen = () => {
      if (scheduled === job) scheduled = null;
    };
    void job.then(reopen, reopen);
    return job;
  };

  return { rmw, upsertProfiles };
}

/**
 * @typedef {{ userId?: string|null, nickname?: string, avatarUrl?: string|null }} ProfileUpsertEntry
 * @typedef {{ broadcasterUid?: string, broadcasterIconUrl?: string }} BroadcasterCtx
 */

/**
 * @param {Record<string, unknown>} bag
 * @param {{ entries: ProfileUpsertEntry[], ctx: BroadcasterCtx }[]} batch
 * @returns {Record<string, unknown>|null}
 */
export function applyProfileUpsertsToBag(bag, batch) {
  const map = normalizeUserCommentProfileMap(bag?.[KEY_USER_COMMENT_PROFILE_CACHE]);
  let touched = false;
  for (const { entries, ctx } of batch) {
    for (const e of entries) {
      if (upsertUserCommentProfileFromEntry(map, e, ctx)) touched = true;
    }
  }
  return touched ? { [KEY_USER_COMMENT_PROFILE_CACHE]: map } : null;
}

/**
 * nvapi で解決した結果を、読み直した最新の地図へ足す。
 * @param {Record<string, unknown>} bag KEY_USER_COMMENT_PROFILE_CACHE / KEY_COMMENTER_FOLLOW_CACHE /
 *   KEY_PROFILE_RESOLVE_STATE(と commentsKey があればそのコメント配列)を読んだもの
 * @param {{
 *   results: { uid: string, status: number|null, at: number, profile: (ProfileUpsertEntry & Record<string, unknown>)|null }[],
 *   ctx: BroadcasterCtx,
 *   commentsKey?: string|null,
 *   now: number
 * }} input commentsKey は本体キーへ書き戻してよい配信(チャンク化前)だけ渡す
 * @returns {Record<string, unknown>|null}
 */
export function applyResolvedProfilesToBag(bag, input) {
  const results = Array.isArray(input?.results) ? input.results : [];
  if (!results.length) return null;
  const map = normalizeUserCommentProfileMap(bag?.[KEY_USER_COMMENT_PROFILE_CACHE]);
  const followMap = normalizeCommenterFollowMap(bag?.[KEY_COMMENTER_FOLLOW_CACHE]);
  const rawState = bag?.[KEY_PROFILE_RESOLVE_STATE];
  let stateMap = rawState && typeof rawState === 'object' ? /** @type {any} */ (rawState) : {};
  let cacheTouched = false;
  let followTouched = false;
  for (const r of results) {
    stateMap = recordProfileResult(stateMap, r.uid, r.status, r.at);
    const p = r.profile;
    if (!p) continue;
    if (upsertUserCommentProfileFromEntry(map, p, input.ctx)) cacheTouched = true;
    const followEntry = commenterFollowEntryFromProfile(p, r.at);
    if (followEntry && upsertCommenterFollowEntry(followMap, r.uid, followEntry)) followTouched = true;
  }
  /** @type {Record<string, unknown>} */
  const save = { [KEY_PROFILE_RESOLVE_STATE]: pruneProfileResolveMap(stateMap, input.now) };
  if (cacheTouched) {
    const pruned = pruneUserCommentProfileMap(map);
    save[KEY_USER_COMMENT_PROFILE_CACHE] = pruned;
    const ck = input.commentsKey;
    const comments = ck ? bag?.[ck] : null;
    if (ck && Array.isArray(comments)) {
      const applied = applyUserCommentProfileMapToEntries(comments, pruned);
      if (applied.patched > 0) save[ck] = applied.next;
    }
  }
  if (followTouched) save[KEY_COMMENTER_FOLLOW_CACHE] = followMap;
  return save;
}

/**
 * フォローの取得結果を、読み直した最新のフォローキャッシュへ足す。
 * @param {Record<string, unknown>} bag
 * @param {{ uid: string, entry: import('./commenterFollowCache.js').CommenterFollowEntry }[]} fetched
 * @returns {Record<string, unknown>|null}
 */
export function applyFollowEntriesToBag(bag, fetched) {
  const followMap = normalizeCommenterFollowMap(bag?.[KEY_COMMENTER_FOLLOW_CACHE]);
  let touched = false;
  for (const { uid, entry } of Array.isArray(fetched) ? fetched : []) {
    if (upsertCommenterFollowEntry(followMap, uid, entry)) touched = true;
  }
  return touched ? { [KEY_COMMENTER_FOLLOW_CACHE]: followMap } : null;
}
