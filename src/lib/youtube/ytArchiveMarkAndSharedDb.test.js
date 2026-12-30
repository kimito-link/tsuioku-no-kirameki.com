import { it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { IDBFactory } from 'fake-indexeddb';
import 'fake-indexeddb/auto';
import { mergeYtStreamSummary } from './ytStreamStorePolicy.js';
import { slimSummaryForStorage } from './ytSplitPersist.js';
import { backfillStateOf } from './ytBackfillPick.js';
import { recordedRowsOrAnyVideoCardRows } from '../videoWatch/videoCommentRows.js';

// この試験は chrome.storage の無い node で動く。拡張の中と同じく、保存の読み出しが空の結果を返す代わりを置く
// (同意も記録のスイッチも未設定 = 今までどおり控える)。読めないときは控えない、は recordingConsentGate の試験で見る。
// 前の試験や setup が置いた chrome があっても、毎回この代わりに置き換える
beforeEach(() => {
  vi.stubGlobal('chrome', { storage: { local: { get: async () => ({}) } } });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const src = readFileSync('extension-youtube/src/background-entry.js', 'utf8');
const a = src.indexOf('const backfilledWithoutMark');
const b = src.indexOf('// 0.1.37 一回きりの片付け');
const withoutMark = new Function('backfillStateOf', `${src.slice(a, b)}; return backfilledWithoutMark;`)(backfillStateOf);

it('前の版で済みになった録画にも、チャットを読めた印を付けて live_replay にする', () => {
  const now = Date.now();
  const vid = 'archive0001';
  const s = mergeYtStreamSummary(null, { videoId: vid, contentKind: 'video', slotViewCount: 9, itemCount: 11126, endedAt: now - 10 * 86400000 }, now - 3600000);
  const state = { [vid]: { reader: 3, status: 'done' }, archive0002: { reader: 2, status: 'done' }, archive0003: { reader: 3, status: 'not_ready' } };
  const summaries = { [vid]: s, archive0002: { ...s, videoId: 'archive0002' }, archive0003: { ...s, videoId: 'archive0003' } };
  expect(withoutMark(summaries, state)).toEqual([vid]);
  const after = mergeYtStreamSummary(s, { videoId: vid, chatReplay: true }, now);
  expect(withoutMark({ [vid]: after }, state)).toEqual([]);
  const rows = Array.from({ length: 11126 }, (_, i) => ({ id: String(i) }));
  expect(recordedRowsOrAnyVideoCardRows(rows, [], vid, slimSummaryForStorage(after).contentKind)).toHaveLength(11126);
});

it('動画の控えの書き込みが1回失敗しても、読んでいる途中のライブの記録は読み切れる', async () => {
  globalThis.indexedDB = new IDBFactory(); vi.resetModules();
  const idb = await import('../../../extension-youtube/src/ytIdbStore.js');
  const arc = await import('../../../extension-youtube/src/ytVideoCommentArchive.js');
  await idb.appendYtStreamCommentsIdb('dQw4w9WgXcQ', Array.from({ length: 1000 }, (_, i) => ({ id: `l${i}`, text: 'x', recordedAt: 1000 + i })));
  const real = IDBObjectStore.prototype.put; let failed = false;
  IDBObjectStore.prototype.put = function (r, ...x) {
    if (!failed && String(r?.videoId).startsWith('vc:')) { failed = true; throw new DOMException('q', 'QuotaExceededError'); }
    return real.call(this, r, ...x);
  };
  try {
    const reading = idb.getYtStreamCommentsByVideoId('dQw4w9WgXcQ', 20).then((r) => r.length, (e) => `${e.name}: ${e.message}`);
    await new Promise((r) => setTimeout(r, 5));
    await arc.queueVideoCommentArchive('vc:sm1', [{ id: 'vc:a', commentId: 'a', text: 't', recordedAt: 1 }]);
    const got = await reading;
    expect(failed).toBe(true);
    expect(got).toBe(1000);
    expect(await arc.readVideoCommentArchive('vc:sm1')).toHaveLength(1);
  } finally { IDBObjectStore.prototype.put = real; }
});

it('同意待ち(pending)のときは動画の控えを書かない', async () => {
  globalThis.indexedDB = new IDBFactory(); vi.resetModules();
  const arc = await import('../../../extension-youtube/src/ytVideoCommentArchive.js');
  vi.stubGlobal('chrome', { storage: { local: { get: async () => ({ nls_recording_consent_v1: 'pending' }) } } });
  await arc.queueVideoCommentArchive('vc:sm1', [{ id: 'vc:a', commentId: 'a', text: 't', recordedAt: 1 }]);
  expect(await arc.readVideoCommentArchive('vc:sm1')).toEqual([]);
});
