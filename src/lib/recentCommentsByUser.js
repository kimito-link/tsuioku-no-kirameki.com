/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】ユーザー別の応援件数(ルーム一覧)の「直近 N 分に何件書いたか」を人ごとに数える
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】ルーム一覧の直近件数の数え方はこのファイルのみ(popup-entry.js renderUserRooms から呼ぶ)
 *
 * recentCommentsByUser.js — 最新の行から windowMs 以内の行を、人ごとに数える。
 *
 * ★2026-12-06(遅い PC の計測): ルーム一覧は描き直しのたびに4万行を2回歩いていた(いちばん新しい時刻を探す・
 *   直近5分の行を数える)。記録はふつう時刻順なので、いちばん新しい時刻と「並んでいるか」はうしろに足された行だけ
 *   見て覚えておき(appendOnlyRowsFold.js)、並んでいれば直近の行の始まりを二分探索して、そこから先だけ数える。
 *   並んでいなければ今までどおり全部数える。答え(件数・人の並び)は前と同じ(recentCommentsByUser.test.js)。
 */
import { createAppendOnlyRowsFold } from './appendOnlyRowsFold.js';
import { CANONICAL_TIME_FIELD } from './timeAuthority.js';

/** 行の時刻(記録した時刻・正本の欄名は timeAuthority)。 @param {any} e */
function rowAt(e) {
  return Number(e?.[CANONICAL_TIME_FIELD] || 0);
}

const latestFold = createAppendOnlyRowsFold({
  init: () => ({ latestAt: 0, sorted: true, prevAt: -Infinity }),
  step: (st, e) => {
    const at = rowAt(e);
    if (at > st.latestAt) st.latestAt = at;
    if (!st.sorted) return;
    // NaN も「並んでいない」に倒す(全部数える道へ)。
    if (at >= st.prevAt) st.prevAt = at;
    else st.sorted = false;
  },
  sameRow: (a, b) => a[CANONICAL_TIME_FIELD] === b[CANONICAL_TIME_FIELD],
  minRows: 5000
});

/** 計器 */
export const recentCommentsByUserFoldDiag = latestFold.diag;

/**
 * @param {readonly any[]} entries
 * @param {number} windowMs
 * @param {string} unknownKey userId の無い行をまとめる鍵
 * @returns {{ latestAt: number, recentMap: Map<string, number> }}
 */
export function countRecentCommentsByUser(entries, windowMs, unknownKey) {
  const list = Array.isArray(entries) ? entries : [];
  /** @type {Map<string, number>} */
  const recentMap = new Map();
  if (!list.length) return { latestAt: 0, recentMap };
  const st = latestFold.fold(list);
  const latestAt = st.latestAt;
  const recentThreshold = latestAt > 0 ? latestAt - windowMs : Infinity;
  let start = 0;
  if (st.sorted && latestAt > 0) {
    // 時刻の昇順に並んでいる: at >= recentThreshold になる最初の行を探す(それより前は数えない行だけ)。
    let lo = 0;
    let hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (rowAt(list[mid]) < recentThreshold) lo = mid + 1;
      else hi = mid;
    }
    start = lo;
  }
  for (let i = start; i < list.length; i += 1) {
    const e = list[i];
    const at = rowAt(e);
    if (at <= 0 || at < recentThreshold) continue;
    const uid = e?.userId ? String(e.userId).trim() : '';
    const userKey = uid || unknownKey;
    recentMap.set(userKey, (recentMap.get(userKey) || 0) + 1);
  }
  return { latestAt, recentMap };
}
