import { afterEach, expect, it, vi } from 'vitest';
import { createPcLiveEvents } from './liveEventsPublisher.js';
import { KEY_LIVE_EVENTS_TAIL } from '../lib/liveEvents.js';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('新着の返事が壊れても次のコメントを送る。明示的な停止の返事では止まる', async () => {
  vi.useFakeTimers();
  const addListener = vi.fn();
  vi.stubGlobal('chrome', { storage: { onChanged: { addListener }, local: { set: async () => {} } } });
  const send = vi.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => { throw new SyntaxError(); } })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, realtime: false }) });
  vi.stubGlobal('fetch', send);
  const publisher = createPcLiveEvents(() => ({ creds: { mode: 'device', headers: {} }, ingestUrl: '/api/status' }));
  publisher.onAck({ realtime: true, viewingUntilMs: Date.now() + 60_000 });
  const change = addListener.mock.calls[0][0];
  const emit = (no) => change({ [KEY_LIVE_EVENTS_TAIL]: {
    newValue: { liveId: 'lv123456', rows: [{ no, text: 'こんにちは', at: Date.now() }] }
  } }, 'local');
  emit('1');
  emit('2');
  await vi.advanceTimersByTimeAsync(3000);
  emit('3');
  await vi.advanceTimersByTimeAsync(3000);
  expect(send).toHaveBeenCalledTimes(2);
  expect(JSON.parse(send.mock.calls[1][1].body).events.map((e) => e.no)).toEqual(['3']);
  expect(publisher.stats().failed).toBe(1);
  emit('4');
  await vi.advanceTimersByTimeAsync(3000);
  expect(send).toHaveBeenCalledTimes(2);
});
