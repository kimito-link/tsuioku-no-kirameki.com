/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】影響力ランキングの並べ方と順位
 * 【この箱に入らないもの】人数の読み出し(画面は src/extension/influenceMarks.js・レポートは reportInfluence.js)・HTML・storage
 * 【書けるstorageキー】なし
 * 【正本宣言】影響力の順位はこのファイルだけで付ける(レポート・横の欄・会場で同じ順になる)
 */

import { followerCountMark } from './influentialViewer.js';

/** @param {{ uid?: string }} a @param {{ uid?: string }} b */
const compareUid = (a, b) => (String(a.uid || '') < String(b.uid || '') ? -1 : String(a.uid || '') > String(b.uid || '') ? 1 : 0);

/**
 * 人数の多い順に並べて順位を付ける。人数を読めなかった人(null など)は入れない。同じ人数は同じ順位で、コメントの多い順・ID の順に並べる(渡された順のままだと画面ごとに変わる)。
 * @template {{ followerCount?: number | null, commentCount?: number, uid?: string }} P
 * @param {readonly P[]} people
 * @param {unknown} streamerCount 配信者の人数。不明なら gold は全員 false
 * @returns {Array<P & { followerCount: number, rank: number, gold: boolean, countLabel: string }>}
 */
export function rankByInfluence(people, streamerCount) {
  /** @type {Array<P & { followerCount: number, rank: number, gold: boolean, countLabel: string }>} */
  const out = [];
  for (const p of people) {
    const mark = followerCountMark(p.followerCount, streamerCount);
    if (mark) out.push({ ...p, followerCount: Number(p.followerCount), rank: 0, gold: mark.gold, countLabel: mark.label });
  }
  out.sort((a, b) => b.followerCount - a.followerCount || (b.commentCount || 0) - (a.commentCount || 0) || compareUid(a, b));
  out.forEach((p, i) => { p.rank = i > 0 && out[i - 1].followerCount === p.followerCount ? out[i - 1].rank : i + 1; });
  return out;
}
