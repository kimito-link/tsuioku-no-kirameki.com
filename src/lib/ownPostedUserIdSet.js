// ownPostedUserIdSet.js
// v0.1.773: 「自分が投稿した userId」の集合を1パスで作る純関数。
//
// 背景(性能): renderStoryUserLane は集約(aggregate)ごとに hasOwnPostedEntryForUserId を呼び、
//   その中で保存コメント全件(N)を走査していた。集約数 U × N の O(U·N) が、表示が変わらない
//   refresh でも(描画ガードより手前で)毎回走り、長時間・大量コメントで「めちゃ遅い」原因に。
//   そこでループの外で own-posted な userId 集合を1回だけ作り、ループ内は O(1) の has() にする。
//
// own-posted 判定は popup の hasOwnPostedEntryForUserId と同一規則:
//   entry が selfPosted、または matchedIds(=自己投稿履歴と1対1照合済みの安定ID集合)に
//   entry の安定IDが含まれるなら、その entry.userId は own-posted。

import { createAppendOnlyRowsFold } from './appendOnlyRowsFold.js';

/** 大きな記録で使う控えの下限(小さい配信は今までどおり毎回数える)。 */
const SELF_POSTED_FOLD_MIN_ROWS = 5000;

/**
 * ★2026-12-06: selfPosted の行の数と、その人(userId)の集合。描き直しのたびに4万行を歩いていたので、
 *   うしろに足された行だけ数える(appendOnlyRowsFold.js)。答えは毎回数えたときと同じ。
 */
const selfPostedFold = createAppendOnlyRowsFold({
  init: () => ({ count: 0, uids: /** @type {Set<string>} */ (new Set()) }),
  step: (st, entry) => {
    if (!entry?.selfPosted) return;
    st.count += 1;
    const uid = String(entry?.userId ?? '').trim();
    if (uid) st.uids.add(uid);
  },
  sameRow: (a, b) => Boolean(a.selfPosted) === Boolean(b.selfPosted) && a.userId === b.userId,
  minRows: SELF_POSTED_FOLD_MIN_ROWS
});

/** 計器: 控えを使った回・足しただけの回・数え直した回。 */
export const selfPostedFoldDiag = selfPostedFold.diag;

/**
 * selfPosted の付いた行の数(保存済みの自分の投稿)。
 * @param {ReadonlyArray<{ selfPosted?: unknown }>|null|undefined} entries
 * @returns {number}
 */
export function countSelfPostedRows(entries) {
  const list = Array.isArray(entries) ? entries : [];
  if (!list.length) return 0;
  return selfPostedFold.fold(list).count;
}

/**
 * @param {ReadonlyArray<{ userId?: unknown, selfPosted?: unknown }>|null|undefined} entries
 *   保存コメント(当ライブ)。各 entry は userId / selfPosted を持ちうる。
 * @param {ReadonlySet<string>|null|undefined} matchedIds
 *   自己投稿履歴に1対1照合できた entry の安定ID集合(getOwnPostedMatchedIdSet 由来)。
 * @param {(entry: any) => string} stableIdOf
 *   entry → 安定ID を返す関数(popupEntryStableId(entry, lid) を束縛して渡す)。
 * @returns {Set<string>} own-posted な userId の集合(trim 済み・空 userId は含めない)。
 */
export function buildOwnPostedUserIdSet(entries, matchedIds, stableIdOf) {
  const set = new Set();
  const list = Array.isArray(entries) ? entries : [];
  if (!list.length) return set;
  const hasMatch = matchedIds instanceof Set && matchedIds.size > 0;
  const idOf = typeof stableIdOf === 'function' ? stableIdOf : null;
  // ★2026-12-06: 照合済みが無いとき(自分で送っていない配信がほとんど)は、selfPosted の行だけ見ればよい。
  //   全行の userId を文字列に直さない(4万行で描き直しのたびに走っていた・遅い PC の計測)。答えは同じ。
  //   2026-12-06: さらに、うしろに足された行だけ見る控え(selfPostedFold)から写して返す(呼ぶ側が足すので写す)。
  if (!hasMatch || !idOf) return new Set(selfPostedFold.fold(list).uids);
  for (const entry of list) {
    const uid = String(/** @type {any} */ (entry)?.userId ?? '').trim();
    if (!uid) continue;
    if (set.has(uid)) continue; // 既に own-posted 確定なら再判定不要
    if (/** @type {any} */ (entry)?.selfPosted) {
      set.add(uid);
      continue;
    }
    if (hasMatch && idOf && matchedIds.has(idOf(entry))) {
      set.add(uid);
    }
  }
  return set;
}
