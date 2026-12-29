/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】終わった YouTube の配信のうち、次にチャットのリプレイを読むものを選ぶこと
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*(読むのは content-chat-entry.js、控えを書くのは background-entry.js)
 * 【書けるstorageキー】なし
 */

/** 読み方の版。上げると、前の読み方で済み・打ち切りにした配信(1週間以内)も読み直す。2 = 「全部」とジュエルのギフトを読む(2026-12-25)。3 = 最後まで読めたときだけ済みにする(2026-12-28) */
export const BACKFILL_READER = 3;
/** @param {Record<string, any>} state @param {string} vid */
export const backfillStateOf = (state, vid) => (state[vid]?.reader === BACKFILL_READER ? state[vid] : {});
/**
 * 次に埋める配信を1つ選ぶ。終わって2分以上たち、まだ埋め終わっていない配信のうち、いちばん最近見たもの。
 * アーカイブの処理が終わるまでチャットが出ないので、出ていなければ15分あけて試し直す(最大48回=約12時間)。
 * 走っている途中で止まったもの(running のまま10分)も試し直す。
 * @param {Record<string, any>} summaries
 * @param {Record<string, any>} state
 * @param {number} now
 * @returns {string} 無ければ ''
 */
export function pickBackfillVideo(summaries, state, now) {
  let best = '';
  let bestSeen = 0;
  for (const [vid, sum] of Object.entries(summaries)) {
    if (!/^[A-Za-z0-9_-]{11}$/.test(vid)) continue;
    // 終わった時刻が分かっている配信。分からなくても、20分以上コメントが来ていない配信は終わったかもしれないので
    //   試す(まだ配信中なら、読みに行った側がアーカイブのチャットが無いと返し、15分あけて試し直す)。
    const endedAt = Number(sum?.endedAt || 0) || (now - Number(sum?.updatedAt || now) > 20 * 60_000 ? Number(sum.updatedAt) : 0);
    if (!(endedAt > 0) || now - endedAt < 120_000) continue;
    // 1週間さわっていない配信は追わない。古い配信の録画でも、開いて見ていれば読む(updatedAt はページを開いている間進む)
    const seenAt = Math.max(endedAt, Number(sum?.updatedAt) || 0);
    if (now - seenAt > 7 * 24 * 3600_000) continue;
    const st = backfillStateOf(state, vid);
    if (st.status === 'done') continue;
    if (Number(st.tries || 0) >= 48) continue;
    const wait = st.status === 'running' ? 600_000 : 900_000;
    if (st.lastTryAt && now - Number(st.lastTryAt) < wait) continue;
    if (seenAt > bestSeen) {
      best = vid;
      bestSeen = seenAt;
    }
  }
  return best;
}
