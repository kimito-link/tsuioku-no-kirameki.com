import { expect, it } from 'vitest';
import { summarizeTrace } from './venue-trace-summary.mjs';

it('GPU の RunTask が長くても DOM の描画スレッドを集計する', () => {
  const event = (pid, name, dur, args = {}) => ({ pid, tid: 1, ph: 'X', name, dur, args });
  const result = summarizeTrace([
    event(10, 'RunTask', 100000),
    event(20, 'RunTask', 50000),
    event(20, 'Layout', 10000, { beginData: { stackTrace: [{ functionName: 'placeVenueBubble' }] } }),
    event(20, 'Paint', 5000),
  ]);
  expect(result.byName.RunTask.ms).toBe(50);
  expect(result.byName.Layout.ms).toBe(10);
  expect(result.byName.Paint.ms).toBe(5);
  expect(result.forcedLayoutMs).toBe(10);
  expect(result.forcedBy).toEqual([['Layout<-placeVenueBubble', 10]]);
});

it('DOM の描画が無い記録を GPU の時間で埋めない', () => {
  expect(summarizeTrace([{ pid: 1, tid: 1, ph: 'X', name: 'RunTask', dur: 90000 }]).byName.RunTask).toBeUndefined();
});
