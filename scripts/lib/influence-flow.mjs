// 重さの計器(measure-*-load.mjs)で共用: コメントした人の人数(フォロワー数)が次々届く配信を再現する。
//   実際の配信では、控え(nls_influence_v1)に数千人ぶん入った状態で、1人ずつ人数が足されていく。
//   chars は、画面1つに届いた知らせの文字数(前と後の全文)。
//
//   MEASURE_INFLUENCE       先に控えておく人数(既定 0 = 再現しない)
//   MEASURE_PROFILES        名前と顔の控えに先に入れておく人数(既定 0)。1人以上なら、流す間も同じ速さで名前を足す
//   MEASURE_INFLUENCE_RATE  1秒あたりに足す人数(既定 3)
const known = Math.max(0, Number(process.env.MEASURE_INFLUENCE || 0));
const profiles = Math.max(0, Number(process.env.MEASURE_PROFILES || 0));
const perSec = Math.max(0.1, Number(process.env.MEASURE_INFLUENCE_RATE || 3));

/**
 * @param {import('playwright').Page} page 拡張の画面(書き込みを頼む側)
 * @param {string} kind 'yt' | 'kk' | 'nico'(種まきの人の番号に合わせる)
 */
export async function seedInfluence(page, kind) {
  if (profiles) {
    await page.evaluate(async (n) => {
      const key = 'nls_user_comment_profile_v1';
      const map = (await chrome.storage.local.get(key))[key] || {};
      for (let i = 0; i < n; i += 1) map[`${70000000 + i}`] = { nickname: `控え${i}`, avatarUrl: `https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/7000/${70000000 + i}.jpg`, updatedAt: Date.now() - 60000 };
      await chrome.storage.local.set({ [key]: map });
    }, profiles);
  }
  if (!known) return null;
  return page.evaluate(async ({ n, k }) => {
    const keyOf = (/** @type {number} */ u) => k === 'yt' ? `yt:UC${String(u).padStart(22, 'a')}` : k === 'kk' ? `kk:${100000 + u}` : `nico:${10000000 + u}`;
    /** @type {Record<string, { count: number, at: number }>} */
    const map = {};
    // 1人おきに控えておく(残りは後から届く)
    for (let i = 0; i < n; i += 1) map[keyOf(i * 2)] = { count: (i * 7919) % 60000, at: Date.now() };
    await chrome.storage.local.set({ nls_influence_v1: map });
    return { known: n };
  }, { n: known, k: kind });
}

/**
 * @param {import('playwright').Page} page
 * @param {string} kind
 * @param {number} ms
 */
export async function flowInfluence(page, kind, ms) {
  if (!known) return null;
  return page.evaluate(async ({ k, dur, rate, names }) => {
    const keyOf = (/** @type {number} */ u) => k === 'yt' ? `yt:UC${String(u).padStart(22, 'a')}` : k === 'kk' ? `kk:${100000 + u}` : `nico:${10000000 + u}`;
    let writes = 0;
    let chars = 0;
    chrome.storage.onChanged.addListener((c) => {
      const mine = [c.nls_influence_v1, c.nls_influence_new_v1].filter(Boolean);
      if (!mine.length) return;
      writes += 1;
      chars += JSON.stringify(mine).length;
    });
    let sent = 0;
    const end = performance.now() + dur;
    while (performance.now() < end) {
      const u = sent * 2 + 1;
      sent += 1;
      void chrome.runtime.sendMessage({ type: 'NLS_INFLUENCE_CACHE_WRITE', pairs: [{ key: keyOf(u), count: (u * 7919) % 60000 }] }).catch(() => null);
      if (names) void chrome.runtime.sendMessage({ type: 'NLS_PROFILE_CACHE_WRITE', profiles: [{ uid: `${80000000 + sent}`, nickname: `来た人${sent}` }] }).catch(() => null);
      await new Promise((r) => setTimeout(r, 1000 / rate));
    }
    await new Promise((r) => setTimeout(r, 4000));
    const bag = await chrome.storage.local.get(['nls_influence_v1', 'nls_influence_new_v1']);
    const map = { ...bag.nls_influence_v1, ...bag.nls_influence_new_v1 };
    let saved = 0;
    for (let i = 0; i < sent; i += 1) if (map[keyOf(i * 2 + 1)]) saved += 1;
    const prof = await chrome.storage.local.get(['nls_user_comment_profile_v1', 'nls_user_comment_profile_new_v1']);
    const people = { ...prof.nls_user_comment_profile_v1, ...prof.nls_user_comment_profile_new_v1 };
    const savedNames = names ? Array.from({ length: sent }, (_, i) => people[`${80000001 + i}`]).filter(Boolean).length : null;
    return { sent, saved, savedNames, writes, chars };
  }, { k: kind, dur: ms, rate: perSec, names: profiles > 0 });
}
