import { it, expect } from 'vitest';

it('声を変更した人物の未再生音声だけ破棄し、作りかけの依頼は切らない', async () => {
  const { invalidateVoiceAssignmentPrefetches } = await import('./voiceAssignmentPrefetch.js');
  let aborted = 0;
  const a = { userKey: 'A' }, b = { userKey: 'B' };
  const map = new Map([[a, { abort: { abort() { aborted++; } } }], [b, {}]]);
  invalidateVoiceAssignmentPrefetches(map, { A: { styleId: 3 } }, { A: { styleId: 7 } });
  expect(map.has(a)).toBe(false);
  expect(map.has(b)).toBe(true);
  expect(aborted).toBe(0);
});
