// ytSwitchLeakCleanup.js — 配信を切り替えた瞬間に、前の配信のチャット欄に残っていたコメントが
// 新しい配信の記録に入ってしまった分(0.1.35 まで)を見分ける純関数。
//
// 見分け方(3つ全部に当てはまるものだけ):
//   1. 新しい配信の記録の「最初の数秒」に入った
//   2. その人(チャンネルID・無ければ名前)が、前の配信の記録にもいる
//   3. その人は、最初の数秒より後には新しい配信で一度もコメントしていない(=本当にこの配信にいた人は消さない)

/** @param {any} it */
function authorKey(it) {
  const ch = String(it?.channelId || '').trim();
  if (ch) return `ch:${ch}`;
  const name = String(it?.name || it?.authorName || '').trim();
  return name ? `name:${name}` : '';
}

/**
 * @param {any[]} targetItems 新しい配信の記録
 * @param {any[]} prevItems 前の配信の記録
 * @param {number} [windowMs]
 * @returns {string[]} 消す記録の pk
 */
export function pickSwitchLeakPks(targetItems, prevItems, windowMs = 3000) {
  const target = Array.isArray(targetItems) ? targetItems : [];
  const prev = Array.isArray(prevItems) ? prevItems : [];
  if (!target.length || !prev.length) return [];
  let first = Infinity;
  for (const it of target) {
    const t = Number(it?.recordedAt);
    if (Number.isFinite(t) && t < first) first = t;
  }
  if (!Number.isFinite(first)) return [];
  const edge = first + windowMs;
  const prevAuthors = new Set(prev.map(authorKey).filter(Boolean));
  /** @type {Set<string>} */
  const laterAuthors = new Set();
  for (const it of target) {
    if (Number(it?.recordedAt) > edge) {
      const k = authorKey(it);
      if (k) laterAuthors.add(k);
    }
  }
  /** @type {string[]} */
  const out = [];
  for (const it of target) {
    if (!(Number(it?.recordedAt) <= edge)) continue;
    const k = authorKey(it);
    if (!k || !prevAuthors.has(k) || laterAuthors.has(k)) continue;
    if (it?.pk) out.push(String(it.pk));
  }
  return out;
}

/**
 * 片付け1件を走らせる(裏方 background-entry.js の runSwitchLeakCleanups から呼ぶ)。
 *
 * 2026-12-23: 片方でも記録が無い PC では印を付けずに抜けていたので、裏方が起きるたびに2つの配信の記録を
 *   丸ごと読み直していた(ほとんどの人は記録が無いので、ずっと終わらない)。さらに、あとからその2つの配信を
 *   記録すると、入口で混ざらなくなった後の本物のコメントまで消していた(控えも無し)。
 *   混ざったのは 0.1.35 までの記録だけなので、記録がそろっていなければ印を付けて終わる。
 *   消すときは、消す前に控え(`<key>_removed`)を残す(runCrossVideoCleanupOnce と同じ)。
 * @param {{ key: string, target: string, prev: string }} job
 * @param {{
 *   get: (key: string) => Promise<Record<string, unknown>>,
 *   set: (items: Record<string, unknown>) => Promise<unknown>,
 *   readComments: (videoId: string) => Promise<any[]>,
 *   deleteByPks: (videoId: string, pks: string[]) => Promise<number>,
 *   onTotal: (videoId: string, total: number) => Promise<unknown>,
 *   now?: () => number
 * }} deps
 * @returns {Promise<'done'|'no_records'|'cleaned'>}
 */
export async function runSwitchLeakCleanupJob(job, deps) {
  const now = deps.now || Date.now;
  const done = await deps.get(job.key);
  if (done && done[job.key]) return 'done';
  const target = await deps.readComments(job.target);
  const prev = await deps.readComments(job.prev);
  if (!target.length || !prev.length) {
    await deps.set({ [job.key]: { at: now(), removed: 0, total: target.length, reason: 'no_records' } });
    return 'no_records';
  }
  const pks = pickSwitchLeakPks(target, prev);
  if (pks.length) {
    const removing = new Set(pks);
    await deps.set({ [`${job.key}_removed`]: { at: now(), rows: target.filter((r) => removing.has(String(r?.pk))) } });
  }
  const total = pks.length ? await deps.deleteByPks(job.target, pks) : target.length;
  await deps.onTotal(job.target, total);
  await deps.set({ [job.key]: { at: now(), removed: pks.length, total } });
  return 'cleaned';
}
