import { afterEach, expect, it, vi } from 'vitest';
import { createPcLiveEvents } from './liveEventsPublisher.js';
import { KEY_LIVE_EVENTS_TAIL, KEY_LIVE_EVENTS_WANTED } from '../lib/liveEvents.js';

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
  const publisher = createPcLiveEvents(() => ({ creds: { mode: 'device', headers: {} }, ingestUrl: '/api/status' }), () => true);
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

it('1日の上限で 429 かつ realtime:false のあとは、次のコメントを送らない', async () => {
  vi.useFakeTimers();
  const addListener = vi.fn();
  vi.stubGlobal('chrome', { storage: { onChanged: { addListener }, local: { set: async () => {} } } });
  const send = vi.fn()
    .mockResolvedValueOnce({ ok: false, status: 429, json: async () => ({ ok: false, error: 'events_quota', realtime: false }) })
    .mockResolvedValue({ ok: true, json: async () => ({ ok: true, realtime: true }) });
  vi.stubGlobal('fetch', send);
  const publisher = createPcLiveEvents(
    () => ({ creds: { mode: 'device', headers: {} }, ingestUrl: '/api/status' }),
    () => true
  );
  publisher.onAck({ realtime: true, viewingUntilMs: Date.now() + 60_000 });
  const change = addListener.mock.calls[0][0];
  const emit = (no) => change({ [KEY_LIVE_EVENTS_TAIL]: {
    newValue: { liveId: 'lv123456', rows: [{ no, text: 'こんにちは', at: Date.now() }] }
  } }, 'local');
  emit('1');
  emit('2');
  await vi.advanceTimersByTimeAsync(3000);
  expect(send).toHaveBeenCalledTimes(1);
  expect(publisher.stats().failed).toBe(1);
  emit('3');
  await vi.advanceTimersByTimeAsync(3000);
  expect(send).toHaveBeenCalledTimes(1);
});

it('同意を切ったあとは、視聴期限が残っていても次のコメントを送らない', async () => {
  vi.useFakeTimers();
  const addListener = vi.fn();
  const set = vi.fn(async () => {});
  vi.stubGlobal('chrome', { storage: { onChanged: { addListener }, local: { set } } });
  const send = vi.fn(async () => ({ ok: true, json: async () => ({ ok: true, realtime: true }) }));
  vi.stubGlobal('fetch', send);
  let optedIn = true;
  const publisher = createPcLiveEvents(
    () => ({ creds: { mode: 'device', headers: {} }, ingestUrl: '/api/status' }),
    () => optedIn
  );
  publisher.onAck({ realtime: true, viewingUntilMs: Date.now() + 60_000 });
  const change = addListener.mock.calls[0][0];
  const emit = (no) => change({ [KEY_LIVE_EVENTS_TAIL]: {
    newValue: { liveId: 'lv123456', rows: [{ no, text: 'こんにちは', at: Date.now() }] }
  } }, 'local');
  emit('1');
  emit('2');
  await vi.advanceTimersByTimeAsync(3000);
  expect(send).toHaveBeenCalledTimes(1);
  optedIn = false;
  emit('3');
  await vi.advanceTimersByTimeAsync(3000);
  expect(send).toHaveBeenCalledTimes(1);
  expect(set.mock.calls.some((c) => c[0][KEY_LIVE_EVENTS_WANTED] === 0)).toBe(true);
  expect(publisher.stats().sends).toBe(1);
});

it('上限で止まっても、サーバーが別の枠で数える鍵に替わったら送る。閲覧トークンだけの作り直しでは止まったまま', async () => {
  vi.useFakeTimers();
  const addListener = vi.fn();
  vi.stubGlobal('chrome', { storage: { onChanged: { addListener }, local: { set: async () => {} } } });
  const send = vi.fn()
    .mockResolvedValueOnce({ ok: false, status: 429, json: async () => ({ ok: false, error: 'events_quota', realtime: false }) })
    .mockResolvedValue({ ok: true, json: async () => ({ ok: true, realtime: true }) });
  vi.stubGlobal('fetch', send);
  let creds = { mode: 'device', viewToken: 'v1', headers: { 'x-device-id': 'd1' } };
  const publisher = createPcLiveEvents(() => ({ creds, ingestUrl: '/api/status' }), () => true);
  publisher.onAck({ realtime: true, viewingUntilMs: Date.now() + 60_000 });
  const change = addListener.mock.calls[0][0];
  const emit = async (no) => {
    change({ [KEY_LIVE_EVENTS_TAIL]: { newValue: { liveId: 'lv123456', rows: [{ no, text: 'こんにちは', at: Date.now() }] } } }, 'local');
    await vi.advanceTimersByTimeAsync(3000);
  };
  await emit('1');
  await emit('2');
  expect(send).toHaveBeenCalledTimes(1);
  creds = { ...creds, viewToken: 'v2' };
  await emit('3');
  expect(send).toHaveBeenCalledTimes(1);
  creds = { mode: 'device', viewToken: 'v3', headers: { 'x-device-id': 'd2' } };
  await emit('4');
  expect(send).toHaveBeenCalledTimes(2);
});
