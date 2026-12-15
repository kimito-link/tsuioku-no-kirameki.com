import { describe, it, expect, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import 'fake-indexeddb/auto';
import {
  createYtVoiceAssignLru,
  ytVoiceLruResolve,
  ytVoiceLruTakeWrites,
} from './ytVoiceAssignLru.js';

// 前の版で保存した割り当て(IndexedDB yt_split_persist_v1 の voice)を読んで、上限つきの控えで書き戻す一巡。

async function freshStore() {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  return import('./ytSplitPersistStore.js');
}

describe('yt_split_persist_v1 の voice と上限つきの控え', () => {
  it('前の版の保存は上げても消えず、声も変わらない。忘れた人だけ消え、新しい人と来た人は書かれる', async () => {
    const store = await freshStore();
    /** @type {Record<string, any>} */
    const legacy = {};
    for (let i = 0; i < 5; i++) legacy[`yt:L${i}`] = { styleId: 200 + i, pitchOffset: 0, speedOffset: 0 };
    await store.putVoicePeople(legacy);

    const st = createYtVoiceAssignLru(await store.readAllVoices(), { cap: 3 });
    expect(ytVoiceLruResolve(st, 'L4', [1, 2, 3], 10).styleId).toBe(204);
    ytVoiceLruResolve(st, 'N1', [1, 2, 3], 20);
    const w = ytVoiceLruTakeWrites(st);
    await store.putVoicePeople(w.put);
    await store.deleteVoicePeople(w.remove);

    const after = await store.readAllVoices();
    expect(Object.keys(after).sort()).toEqual(['yt:L2', 'yt:L3', 'yt:L4', 'yt:N1']);
    expect(after['yt:L4']).toMatchObject({ styleId: 204, seenAt: 10 });
    // 次の起動でも同じ控えになる
    const again = createYtVoiceAssignLru(after, { cap: 3 });
    expect(ytVoiceLruResolve(again, 'L4', [1, 2, 3], 11).styleId).toBe(204);
  });

  it('deleteVoicePeople は空・壊れたキーで投げない', async () => {
    const store = await freshStore();
    expect(await store.deleteVoicePeople([])).toBe(0);
    // @ts-expect-error
    expect(await store.deleteVoicePeople(null)).toBe(0);
    expect(await store.deleteVoicePeople(['yt:none'])).toBe(1);
  });
});
