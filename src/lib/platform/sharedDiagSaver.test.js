import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createSharedDiagSaver } from '../../../extension-youtube/src/sharedDiagSaver.js';

const KEY = 'yt_diag_ww_chat';
let bag;
beforeEach(() => {
  vi.useFakeTimers();
  bag = {};
  vi.stubGlobal('chrome', { storage: { local: { get: async (k) => ({ [k]: bag[k] }), set: async (o) => { Object.assign(bag, o); } } } });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('記録していないタブは、記録中の別のタブの計器を消さない', async () => {
  const recording = { streamKey: 'ww.1', items: 5, updatedAt: 0 };
  createSharedDiagSaver(KEY, recording)();
  await vi.advanceTimersByTimeAsync(2000);
  createSharedDiagSaver(KEY, { streamKey: '', items: 0, updatedAt: 0 })();
  await vi.advanceTimersByTimeAsync(2000);
  expect(bag[KEY]).toMatchObject({ streamKey: 'ww.1', items: 5 });
});

it('続けて呼ばれても2秒に1回だけ書き、拡張が入れ替わったあとは書かない', async () => {
  const set = vi.spyOn(chrome.storage.local, 'set');
  let gone = false;
  const save = createSharedDiagSaver(KEY, { streamKey: 'ww.1', updatedAt: 0 }, () => gone);
  save();
  save();
  await vi.advanceTimersByTimeAsync(2000);
  expect(set).toHaveBeenCalledTimes(1);
  save();
  gone = true;
  await vi.advanceTimersByTimeAsync(2000);
  expect(set).toHaveBeenCalledTimes(1);
});
