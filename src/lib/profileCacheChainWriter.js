import { KEY_PROFILE_RESOLVE_STATE } from './storageKeys.js';
import { applyUserCommentProfileMapToEntries, upsertUserCommentProfileFromEntry } from './userCommentProfileCache.js';
import { commenterFollowEntryFromProfile } from './commenterFollowCache.js';
import { profileRowsFromEntries } from './profileCacheOwner.js';
import { pruneProfileResolveMap, recordProfileResult } from './profileResolveState.js';

/**
 * nvapi で名前・顔・フォロワー数を取った結果(maybeResolveNamedUserProfilesOnce)の書き分け。
 *   名前・顔の控えとフォロワー数の控えは裏方が書く(profileCacheOwner.js)= resolvedProfileRows で差分にして送る。
 *   視聴ページが自分で書くのは、解決状態(24時間は取り直さない印)と、チャンク化前の配信の記録の行だけ。
 *   どちらも通信のあとに読み直し、記録チェーンの中で足す(通信の前に読んだ古い中身で、間に入った記録を消さないため)。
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

  return { rmw };
}

/**
 * @typedef {{ userId?: string|null, nickname?: string, avatarUrl?: string|null }} ProfileUpsertEntry
 * @typedef {{ uid: string, status: number|null, at: number, profile: (ProfileUpsertEntry & Record<string, unknown>)|null }} ResolvedProfile
 * @typedef {import('./profileCacheOwner.js').BroadcasterCtx} BroadcasterCtx
 */

/**
 * 取れた結果を、裏方へ送る差分にする。
 * @param {ResolvedProfile[]} results
 * @param {BroadcasterCtx} ctx
 * @returns {{ profiles: import('./profileCacheOwner.js').ProfileRow[], follows: import('./profileCacheOwner.js').FollowRow[] }}
 */
export function resolvedProfileRows(results, ctx) {
  /** @type {import('./profileCacheOwner.js').FollowRow[]} */
  const follows = [];
  const profiles = [];
  for (const { uid, at, profile } of results) {
    if (!profile) continue;
    profiles.push(profile);
    const entry = commenterFollowEntryFromProfile(profile, at);
    if (entry) follows.push({ uid, entry });
  }
  return { profiles: profileRowsFromEntries(profiles, ctx), follows };
}

/**
 * 解決状態と、チャンク化前の配信の記録の行へ、取れた結果を足す。
 * @param {Record<string, unknown>} bag KEY_PROFILE_RESOLVE_STATE(と commentsKey があればそのコメント配列)を読んだもの
 * @param {{ results: ResolvedProfile[], ctx: BroadcasterCtx, commentsKey?: string|null, now: number }} input
 *   commentsKey は本体キーへ書き戻してよい配信(チャンク化前)だけ渡す
 * @returns {Record<string, unknown>|null}
 */
export function applyResolvedProfilesToBag(bag, input) {
  const results = Array.isArray(input?.results) ? input.results : [];
  if (!results.length) return null;
  const rawState = bag?.[KEY_PROFILE_RESOLVE_STATE];
  let stateMap = rawState && typeof rawState === 'object' ? /** @type {any} */ (rawState) : {};
  /** @type {Record<string, import('./userCommentProfileCache.js').UserCommentProfileCacheEntry>} */
  const got = {};
  for (const r of results) {
    stateMap = recordProfileResult(stateMap, r.uid, r.status, r.at);
    if (r.profile) upsertUserCommentProfileFromEntry(got, r.profile, input.ctx);
  }
  /** @type {Record<string, unknown>} */
  const save = { [KEY_PROFILE_RESOLVE_STATE]: pruneProfileResolveMap(stateMap, input.now) };
  const ck = input.commentsKey;
  const comments = ck ? bag?.[ck] : null;
  if (ck && Array.isArray(comments)) {
    const applied = applyUserCommentProfileMapToEntries(comments, got);
    if (applied.patched > 0) save[ck] = applied.next;
  }
  return save;
}
