import { describe, expect, it, vi } from 'vitest';
import { createNicoReloadBuffer } from './nicoReloadBuffer.js';
import { createPersistRowLiveIdTags } from './persistRowLiveIdRoute.js';
import { isRecordingConsentSettled } from '../extension/recordingConsentGate.js';
import { foldNdgrFlushRows } from './ndgrFlushDedupKey.js';
import { selectNewTailRows } from './commentTailBuffer.js';
import { CHAT_PENDING_MAX_AGE_MS } from './platform/chatPendingSnapshot.js';

const row = n => ({ commentNo: String(n), text: 'コメント' + n, userId: null, vpos: n * 100 });

function tab() {
  const data = new Map();
  const storage = vi.fn(() => ({
    getItem: key => data.get(key), setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key)
  }));
  const tags = createPersistRowLiveIdTags();
  const state = { live: 'lv123', recording: true, consent: 'agreed', alive: true, now: 1800000000000, ndgr: [] };
  const open = () => createNicoReloadBuffer({
    enabled: () => state.recording && isRecordingConsentSettled(state.consent),
    liveId: () => state.live, lidOf: tags.lidOf, ndgr: () => state.ndgr,
    alive: () => state.alive, now: () => state.now, storage
  });
  const buffer = open();
  function enqueue(...rows) {
    tags.tag(rows, state.live);
    buffer.track(rows);
  }
  return { state, data, storage, open, buffer, enqueue };
}

describe('ニコ生の保存待ちを同じタブで引き継ぐ', () => {
  it('書き込み中・順番待ち・受信直後を退避し、保存済みは除く。再送も1回だけ残る', async () => {
    const { state, buffer, enqueue, open, data } = tab();
    const saved = row(1);
    const writing = row(2);
    enqueue(saved, writing);
    await buffer.settle([saved], Promise.resolve());
    const done = buffer.settle([writing], Promise.resolve());
    enqueue(row(3));
    state.ndgr = [{ ...row(4), capturedLid: state.live }];
    expect(data.size).toBe(0);
    buffer.save();
    await done;
    const next = open();
    const recovered = next.take();
    expect(recovered).toEqual([row(2), row(3), row(4)]);
    expect(next.take()).toEqual([]);
    expect(data.size).toBe(0);
    const { fresh } = selectNewTailRows(state.live, [...foldNdgrFlushRows(recovered), row(4), row(5)], new Set());
    expect(fresh.map(r => r.commentNo)).toEqual(['2', '3', '4', '5']);
  });

  it('無効化の例外でも、書かずに戻った場合でも退避し、続く pagehide で前の行を失わない', async () => {
    const { state, buffer, enqueue, open } = tab();
    const a = row(3);
    const b = row(4);
    enqueue(a);
    const error = new Error('Extension context invalidated.');
    await expect(buffer.settle([a], Promise.reject(error))).rejects.toBe(error);
    expect(open().take()).toEqual([a]);
    state.alive = false;
    enqueue(b);
    await buffer.settle([b], Promise.resolve());
    expect(open().take()).toEqual([a, b]);
    buffer.save();
    expect(open().take()).toEqual([a, b]);
  });

  it.each([{ recording: false }, { consent: 'pending' }, { consent: 'unknown' }])(
    '記録できない間は退避も取り込みもしない %o', denied => {
      const { state, buffer, enqueue, open, storage } = tab();
      enqueue(row(1));
      buffer.save();
      storage.mockClear();
      Object.assign(state, denied);
      enqueue(row(2));
      buffer.save();
      expect(open().take()).toEqual([]);
      expect(storage).not.toHaveBeenCalled();
    }
  );

  it('別の番組の行を混ぜず、期限切れの控えも読み戻さない', () => {
    const { state, buffer, enqueue, open, data } = tab();
    enqueue(row(1));
    state.ndgr = [{ ...row(2), capturedLid: state.live }];
    state.live = 'lv456';
    enqueue(row(3));
    buffer.save();
    state.live = 'lv123';
    expect(open().take()).toEqual([]);
    state.live = 'lv456';
    expect(open().take()).toEqual([row(3)]);
    buffer.save();
    state.now += CHAT_PENDING_MAX_AGE_MS + 1;
    expect(open().take()).toEqual([]);
    expect(data.size).toBe(0);
  });

  it('ページが書き換えた不正な行だけを除き、番号なしの匿名コメントも残す', () => {
    const { buffer, enqueue, open, data } = tab();
    const anon = { ...row(3), commentNo: '', userId: 'a:abc', is184: true };
    enqueue(row(1), row(2), { ...anon, extra: 'private' });
    buffer.save();
    const [[key, value]] = data;
    expect(value).not.toContain('private');
    const snapshot = JSON.parse(value);
    snapshot.rows[0].commentNo = 'x';
    snapshot.rows[1].vpos = {};
    snapshot.rows[2].extra = 'untrusted';
    data.set(key, JSON.stringify(snapshot));
    expect(open().take()).toEqual([anon]);
  });

  it('タブの保存領域が使えなくても通常の保存を妨げない', () => {
    const { buffer, enqueue, storage } = tab();
    storage.mockImplementation(() => { throw new Error('denied'); });
    enqueue(row(1));
    expect(() => buffer.save()).not.toThrow();
    expect(buffer.take()).toEqual([]);
  });
});
