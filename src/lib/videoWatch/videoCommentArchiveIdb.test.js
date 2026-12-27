import { describe, it, expect, beforeEach, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import 'fake-indexeddb/auto';

// v0.1.2310: 動画・録画のコメントの控え(記録の箱・鍵の頭 vc:)。上限を超えたら前に控えた動画から消し、ライブの記録には触らない。

async function fresh() {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  const idb = await import('../../../extension-youtube/src/ytIdbStore.js');
  const arc = await import('../../../extension-youtube/src/ytVideoCommentArchive.js');
  const pol = await import('./videoCommentArchive.js');
  return { idb, arc, pol };
}

/** @param {string} tag @param {number} n @param {number} [start] */
const rowsOf = (tag, n, start = 0) => Array.from({ length: n }, (_, i) => ({
  id: `vc:${tag}${i + start}`, commentId: `${tag}${i + start}`, text: `t${i + start}`, name: 'A', recordedAt: 1000 + i + start,
}));

describe('ytVideoCommentArchive(記録の箱)', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
  });

  it('控えを足して読める・同じ番号は二度書かない', async () => {
    const { arc, idb } = await fresh();
    await arc.queueVideoCommentArchive('vc:sm1', rowsOf('a', 5));
    await arc.queueVideoCommentArchive('vc:sm1', rowsOf('a', 8));
    const got = await arc.readVideoCommentArchive('vc:sm1');
    expect(got.map((r) => r.commentId)).toEqual(rowsOf('a', 8).map((r) => r.commentId));
    expect((await idb.scanYtCommentsByVideoIdPrefix('vc:')).counts).toEqual({ 'vc:sm1': 8 });
  });

  it('控えが無ければ空・読み取りに失敗したら投げる(0件と取り違えない)', async () => {
    const { arc } = await fresh();
    expect(await arc.readVideoCommentArchive('vc:sm1')).toEqual([]);
    await arc.queueVideoCommentArchive('vc:sm1', rowsOf('a', 5));
    const broken = vi.spyOn(IDBIndex.prototype, 'getAll').mockImplementation(() => { throw new Error('read failed'); });
    await expect(arc.readVideoCommentArchive('vc:sm1')).rejects.toThrow('read failed');
    broken.mockRestore();
    expect(await arc.readVideoCommentArchive('vc:sm1')).toHaveLength(5);
  });

  it('先に入った行へ、あとから届いたアイコンの URL を書き足す(空で消さない)', async () => {
    const { arc } = await fresh();
    const withIcon = rowsOf('a', 2).map((r) => ({ ...r, iconUrl: `https://yt3.ggpht.com/${r.commentId}` }));
    const icons = async () => (await arc.readVideoCommentArchive('vc:sm1')).map((r) => r.iconUrl || '');
    await arc.queueVideoCommentArchive('vc:sm1', rowsOf('a', 2));
    expect(await icons()).toEqual(['', '']);
    await arc.queueVideoCommentArchive('vc:sm1', withIcon);
    expect(await icons()).toEqual(withIcon.map((r) => r.iconUrl));
    await arc.queueVideoCommentArchive('vc:sm1', rowsOf('a', 2));
    expect(await icons()).toEqual(withIcon.map((r) => r.iconUrl));
  });

  it('上限を超えたら前に控えた動画から消し、ライブの記録は残す', async () => {
    const { arc, idb } = await fresh();
    await idb.appendYtStreamCommentsIdb('dQw4w9WgXcQ', [{ id: 'live1', text: 'ライブ' }]);
    // 試験の速さのため上限を小さくする(決まりの 20,000 / 18,000 と同じ比べ方)
    const L = { cap: 200, target: 180 };
    const half = 100;
    await arc.queueVideoCommentArchive('vc:sm1', rowsOf('a', half), L);
    await arc.queueVideoCommentArchive('vc:sm2', rowsOf('b', half), L);
    await arc.queueVideoCommentArchive('vc:sm3', rowsOf('c', 30), L);
    const { counts } = await idb.scanYtCommentsByVideoIdPrefix('vc:');
    expect(counts['vc:sm1']).toBeUndefined();
    expect(counts['vc:sm2']).toBe(half);
    expect(counts['vc:sm3']).toBe(30);
    const total = Object.values(counts).reduce((s, n) => s + n, 0);
    expect(total).toBeLessThanOrEqual(L.target);
    expect((await idb.getYtStreamCommentsByVideoId('dQw4w9WgXcQ')).map((r) => r.id)).toEqual(['live1']);
    expect(arc.videoCommentArchiveDiag.lastDropped).toBe(half);
  }, 60_000);

  it('1本だけで上限を超えたら、その動画の古いコメントから削る', async () => {
    const { arc, idb } = await fresh();
    const L = { cap: 200, target: 180 };
    await arc.queueVideoCommentArchive('vc:sm9', rowsOf('z', L.cap), L);
    await arc.queueVideoCommentArchive('vc:sm9', rowsOf('z', 10, L.cap), L);
    const left = await arc.readVideoCommentArchive('vc:sm9');
    expect(left).toHaveLength(L.target);
    // 古い分が消え、いちばん新しいコメントは残る
    expect(left[left.length - 1].commentId).toBe(`z${L.cap + 9}`);
    expect(left[0].commentId).toBe(`z${L.cap + 10 - L.target}`);
    expect((await idb.scanYtCommentsByVideoIdPrefix('vc:')).counts).toEqual({ 'vc:sm9': L.target });
  }, 60_000);
  it('決まりの上限は 20,000 件・戻す先は 18,000 件', async () => {
    const { pol } = await fresh();
    expect(pol.VIDEO_ARCHIVE_CAP).toBe(20000);
    expect(pol.VIDEO_ARCHIVE_PRUNE_TO).toBe(18000);
  });

  it('控えの鍵でないものは書かない・読まない', async () => {
    const { arc, idb } = await fresh();
    await arc.queueVideoCommentArchive('dQw4w9WgXcQ', rowsOf('a', 3));
    expect(await arc.readVideoCommentArchive('dQw4w9WgXcQ')).toEqual([]);
    expect(await idb.getYtStreamCommentsByVideoId('dQw4w9WgXcQ')).toEqual([]);
  });
});
