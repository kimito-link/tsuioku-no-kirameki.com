/**
 * @typedef {{
 *   open?: boolean,
 *   seats?: number,
 *   videoKey?: unknown,
 *   primedKey?: unknown,
 *   feed?: null | { loading?: unknown, done?: unknown, full?: unknown, error?: unknown, loaded?: unknown }
 * }} State
 */

/**
 * @param {State | null | undefined} state
 * @param {{ request?: (mode: 'more' | 'all' | 'stop') => void } | null | undefined} deps
 * @returns {{ primedKey: unknown, called: boolean }}
 */
export function primeVideoGridFirstPage(state, deps) {
  const s = state ?? /** @type {State} */ ({});
  const videoKey = s.videoKey;
  const incomingPrimedKey = s.primedKey;

  const hasKey =
    videoKey !== null && videoKey !== undefined && videoKey !== '';
  const alreadyPrimed = hasKey && incomingPrimedKey === videoKey;
  const primedKey = alreadyPrimed ? incomingPrimedKey : undefined;

  if (!hasKey) {
    return { primedKey, called: false };
  }
  if (alreadyPrimed) {
    return { primedKey, called: false };
  }
  if (!s.open) {
    return { primedKey, called: false };
  }
  if (s.seats !== 0) {
    return { primedKey, called: false };
  }

  const feed = s.feed;
  if (!feed || typeof feed !== 'object') {
    return { primedKey, called: false };
  }
  if (feed.loading || feed.done || feed.full || feed.error) {
    return { primedKey, called: false };
  }
  if ((Number(feed.loaded) || 0) !== 0) {
    return { primedKey, called: false };
  }
  if (!deps || typeof deps.request !== 'function') {
    return { primedKey, called: false };
  }

  deps.request('more');
  return { primedKey: videoKey, called: true };
}