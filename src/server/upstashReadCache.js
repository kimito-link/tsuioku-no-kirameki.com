// @ts-nocheck
/**
 * Upstash 読み取りの「関数インスタンス内メモリキャッシュ」(2026-12-19・Upstash 無料枠 月10GB 超過の対策)。
 *
 * ■ なぜ要るか
 *   /api/live-ranking などは閲覧者のリクエストごとに Upstash から同じ大きな値を読んでいた
 *   (応答が no-store なので Vercel の CDN も効かない)。同じインスタンスに来た読み取りは
 *   ttlMs のあいだ前回の値を返し、Upstash を叩かない。
 *
 * ■ 決まり
 *   - 同時に来た読み取りは 1 本にまとめる(in-flight 共有)。
 *   - 置き場が失敗(403/5xx など)したら、staleMs 以内の前回値があればそれを返す(画面を 500 にしない)。
 *     前回値が無ければ例外をそのまま投げる(呼び出し側の従来の扱いを変えない)。
 *   - キーごとに最後の値だけ持つ(上限 maxEntries・古い順に捨てる)。
 *   - ★書き込みには使わない。鍵つきの読み取り(state など)にも使わない。
 */

/** @type {Map<string, { value: any, at: number }>} */
const entries = new Map();
/** @type {Map<string, Promise<any>>} */
const inflight = new Map();

export const READ_CACHE_MAX_ENTRIES = 200;

/**
 * @param {string} key キャッシュのキー(Redis キー + 読み方)
 * @param {() => Promise<any>} loader 実際に Upstash を読む関数
 * @param {{ ttlMs?: number, staleMs?: number, now?: () => number, maxEntries?: number }} [opts]
 * @returns {Promise<{ value: any, cached: boolean, stale: boolean }>}
 */
export async function cachedRead(key, loader, opts = {}) {
  const ttlMs = Number(opts.ttlMs) > 0 ? Number(opts.ttlMs) : 30_000;
  const staleMs = Number(opts.staleMs) >= 0 ? Number(opts.staleMs) : 30 * 60_000;
  const now = opts.now || Date.now;
  const maxEntries = Number(opts.maxEntries) > 0 ? Number(opts.maxEntries) : READ_CACHE_MAX_ENTRIES;
  const hit = entries.get(key);
  if (hit && now() - hit.at < ttlMs) return { value: hit.value, cached: true, stale: false };
  let p = inflight.get(key);
  if (!p) {
    p = (async () => {
      const value = await loader();
      entries.delete(key);
      entries.set(key, { value, at: now() });
      while (entries.size > maxEntries) {
        const oldest = entries.keys().next().value;
        entries.delete(oldest);
      }
      return value;
    })();
    inflight.set(key, p);
    p.finally(() => { if (inflight.get(key) === p) inflight.delete(key); }).catch(() => {});
  }
  try {
    const value = await p;
    return { value, cached: false, stale: false };
  } catch (e) {
    const prev = entries.get(key);
    if (prev && now() - prev.at < staleMs) return { value: prev.value, cached: true, stale: true };
    throw e;
  }
}

/** 試験用: 全部捨てる。 */
export function clearReadCache() {
  entries.clear();
  inflight.clear();
}
