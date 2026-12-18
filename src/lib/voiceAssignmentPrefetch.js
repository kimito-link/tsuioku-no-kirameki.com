/**
 * 未再生の作り置きだけ捨てる。再生中の音声はこの表から既に外れている。
 * @param {Map<any, { abort?: AbortController }>} prefetches
 * @param {Record<string, any>} previous
 * @param {Record<string, any>} next
 */
export function invalidateVoiceAssignmentPrefetches(prefetches, previous, next) {
  for (const [item, entry] of prefetches) {
    const key = item.userKey;
    if (JSON.stringify(previous?.[key]) === JSON.stringify(next?.[key])) continue;
    entry.abort?.abort();
    prefetches.delete(item);
  }
}
