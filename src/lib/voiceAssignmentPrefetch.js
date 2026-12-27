/**
 * 声を替えた人の、未再生の作り置きだけ捨てる(次は新しい声で作り直す)。再生中の音声はこの表から既に外れている。
 * 作りかけの依頼は切らない。切るとエンジンがいつ空くか分からず、会場は75秒ほど次を頼めない(voicePlayer.js の stop と同じ)。
 * @param {Map<any, unknown>} prefetches
 * @param {Record<string, any>} previous
 * @param {Record<string, any>} next
 */
export function invalidateVoiceAssignmentPrefetches(prefetches, previous, next) {
  for (const item of prefetches.keys()) {
    const key = item.userKey;
    if (JSON.stringify(previous?.[key]) === JSON.stringify(next?.[key])) continue;
    prefetches.delete(item);
  }
}
