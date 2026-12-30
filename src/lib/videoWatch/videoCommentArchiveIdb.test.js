import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import 'fake-indexeddb/auto';
import { KEY_NICO_VIDEO_WATCH_CARD, KEY_VOD_VIDEO_WATCH_CARD } from '../storageKeys.js';

// この試験は chrome.storage の無い node で動く。拡張の中と同じく、保存の読み出しが空の結果を返す代わりを置く
// (同意も記録のスイッチも未設定 = 今までどおり控える)。読めないときは控えない、は recordingConsentGate の試験で見る。
// 前の試験や setup が置いた chrome があっても、毎回この代わりに置き換える
beforeEach(() => {
  vi.stubGlobal('chrome', { storage: { local: { get: async () => ({}) } } });
});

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

  it('書き込みが1回失敗しても、次の知らせを待たずに控えへ書き直す', async () => {
    const { arc, idb } = await fresh();
    const real = idb.appendYtStreamCommentsIdb.bind(idb);
    let n = 0;
    vi.spyOn(idb, 'appendYtStreamCommentsIdb').mockImplementation(async (...args) => {
      n += 1;
      if (n === 1) throw new Error('quota');
      return real(...args);
    });
    await arc.queueVideoCommentArchive('vc:sm1', rowsOf('a', 3));
    expect((await arc.readVideoCommentArchive('vc:sm1')).map((r) => r.commentId)).toEqual(rowsOf('a', 3).map((r) => r.commentId));
  });

  it('裏方の再起動のあと、storage に残ったカードを読んで控えに書き直す(別の動画は混ぜない)', async () => {
    const { arc, pol } = await fresh();
    const kickRows = [
      { id: 'v0', text: 'こんばんは0', name: '応援1', channelId: 'kk:2001', recordedAt: 10 },
      { id: 'v1', text: 'こんばんは1', name: '応援2', channelId: 'kk:2002', recordedAt: 20 },
    ];
    const kick = {
      identityKey: 'kkvod:testkick:abcd-1234',
      videoId: 'kkvod:testkick:abcd-1234',
      at: 10,
      card: { platform: 'kick', kind: 'live_replay', videoRows: kickRows },
    };
    const nico = {
      videoId: 'sm9',
      at: 10,
      card: {
        platform: 'niconico',
        videoId: 'sm9',
        behavior: { rows: [{ id: '123', name: 'A', comments: [{ id: '55', text: 'わこつ', at: 900 }] }] },
      },
    };
    const kickKey = pol.videoArchiveFromCardWrap(kick, { nowMs: 10 })?.key;
    const nicoKey = pol.videoArchiveFromCardWrap(nico, { nowMs: 10 })?.key;
    expect(kickKey).toBeTruthy();
    expect(nicoKey).toBe('vc:sm9');
    // 本物の Chrome と同じで、get だけ取り出して呼ぶと投げる
    const local = {
      async get(k) {
        if (this !== local) throw new TypeError('Illegal invocation');
        const all = { [KEY_VOD_VIDEO_WATCH_CARD]: kick, [KEY_NICO_VIDEO_WATCH_CARD]: nico };
        return { [k]: all[k] };
      },
    };
    globalThis.chrome = { storage: { local } };
    expect(await arc.readVideoCommentArchive(kickKey)).toHaveLength(2);
    expect((await arc.readVideoCommentArchive(nicoKey)).map((r) => r.commentId)).toEqual(['vid:sm9:55']);
    expect(await arc.readVideoCommentArchive('vc:sm1')).toEqual([]);
  });

  it('同意待ち(pending)のときは控えを書かない', async () => {
    const { arc } = await fresh();
    vi.stubGlobal('chrome', { storage: { local: { get: async () => ({ nls_recording_consent_v1: 'pending' }) } } });
    await arc.queueVideoCommentArchive('vc:sm1', rowsOf('a', 5));
    expect(await arc.readVideoCommentArchive('vc:sm1')).toEqual([]);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});
