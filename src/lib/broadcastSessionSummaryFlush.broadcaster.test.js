import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** @type {any[]} */
const appended = [];
vi.mock('./broadcastSessionSummaryDb.js', () => ({
  openBroadcastSessionSummaryDb: async () => ({ close() {} }),
  appendBroadcastSessionSummarySample: async (_db, row) => { appended.push(row); }
}));

const { maybeFlushBroadcastSessionSummarySample } = await import('./broadcastSessionSummaryFlush.js');
const { createCommentEntry } = await import('./commentRecord.js');

describe('maybeFlushBroadcastSessionSummarySample の既知の投稿者数', () => {
  beforeEach(() => {
    appended.length = 0;
    vi.stubGlobal('indexedDB', {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // 記録の行(createCommentEntry の形)。配信者本人(uid 111)のコメントも同じ形で記録に入る。
  const t0 = Date.UTC(2026, 9, 18, 12, 0, 0);
  const rows = (lid) => [
    createCommentEntry({ liveId: lid, commentNo: '1', text: '始めます', userId: '111', nickname: '配信者A', capturedAt: t0 }),
    createCommentEntry({ liveId: lid, commentNo: '2', text: 'わこつ', userId: '501', nickname: 'たろう', capturedAt: t0 + 1000 }),
    createCommentEntry({ liveId: lid, commentNo: '3', text: '8888', userId: '502', nickname: 'はなこ', capturedAt: t0 + 2000 })
  ];

  it('配信者本人を「既知の投稿者」に数えない(メディアキットの応援者数の元)', async () => {
    await maybeFlushBroadcastSessionSummarySample({
      liveId: 'lv900001',
      watchUrl: 'https://live.nicovideo.jp/watch/lv900001',
      comments: rows('lv900001'),
      snapshot: { broadcasterUserId: '111', broadcasterName: '配信者A' },
      recording: true
    });
    expect(appended).toHaveLength(1);
    expect(appended[0].uniqueKnownCommenters).toBe(2);
    // 保存した件数(記録の数)は今までどおり全部
    expect(appended[0].commentStorageCount).toBe(3);
  });

  it('配信者が分からないときは誰も除かない(今までどおり)', async () => {
    await maybeFlushBroadcastSessionSummarySample({
      liveId: 'lv900002',
      watchUrl: 'https://live.nicovideo.jp/watch/lv900002',
      comments: rows('lv900002'),
      snapshot: {},
      recording: true
    });
    expect(appended[0].uniqueKnownCommenters).toBe(3);
  });

  it('本文が空の行の人・来場のお知らせは「既知の投稿者」に数えない。保存した件数は今までどおり全部', async () => {
    await maybeFlushBroadcastSessionSummarySample({
      liveId: 'lv900003',
      watchUrl: 'https://live.nicovideo.jp/watch/lv900003',
      comments: [
        ...rows('lv900003'),
        createCommentEntry({ liveId: 'lv900003', commentNo: '4', text: '', userId: '503', capturedAt: t0 + 3000 }),
        createCommentEntry({ liveId: 'lv900003', commentNo: '5', text: '「ゲーム」が好きな1人が来場しました', capturedAt: t0 + 4000 })
      ],
      snapshot: { broadcasterUserId: '111', broadcasterName: '配信者A' },
      recording: true
    });
    expect(appended[0].uniqueKnownCommenters).toBe(2);
    expect(appended[0].commentStorageCount).toBe(5);
    // メディアキットのコメント数の元。お知らせ・空の行・配信者本人を入れない
    expect(appended[0].viewerCommentCount).toBe(2);
  });
});
