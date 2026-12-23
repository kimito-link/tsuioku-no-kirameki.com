import { describe, expect, it, vi } from 'vitest';
import {
  buildMediaKitDocument,
  MEDIA_KIT_LIVE_LIMIT,
  MEDIA_KIT_SCAN_LIVE_LIMIT,
  pickLivesForBroadcaster
} from './mediaKitExport.js';
import { createCommentEntry } from './commentRecord.js';

const db = { close: vi.fn() };
const base = (over = {}) => ({
  nowMs: Date.UTC(2026, 9, 20, 3, 0, 0),
  openDb: async () => /** @type {any} */ (db),
  listLiveIds: async () => ['lv1', 'lv2'],
  listSummaryForLive: async () => [],
  storageGet: async () => ({}),
  readAllCommentsForLive: async () => [],
  withTimeout: async (p) => p,
  resolveProfileMap: async () => ({}),
  ...over
});

describe('buildMediaKitDocument', () => {
  it('HTML・日付つきファイル名・90日窓の配信数を返し、IDB を必ず閉じる', async () => {
    db.close.mockClear();
    const r = await buildMediaKitDocument(base());
    expect(r.html).toContain('<html');
    expect(r.filename).toBe('2026-10-20_tsuioku-media-kit.html');
    expect(typeof r.liveCount).toBe('number');
    expect(db.close).toHaveBeenCalledTimes(1);
  });

  it('IDB の取得に失敗しても閉じてから例外を伝える', async () => {
    db.close.mockClear();
    await expect(
      buildMediaKitDocument(base({ listLiveIds: async () => { throw new Error('boom'); } }))
    ).rejects.toThrow('boom');
    expect(db.close).toHaveBeenCalledTimes(1);
  });

  it('配信が0件なら storage を読まない', async () => {
    const storageGet = vi.fn(async () => ({}));
    await buildMediaKitDocument(base({ listLiveIds: async () => [], storageGet }));
    expect(storageGet).not.toHaveBeenCalled();
  });

  it('コメント読みは直近の上限配信だけ・配信ごとの失敗は空で続行', async () => {
    const ids = Array.from({ length: 20 }, (_, i) => `lv${i}`);
    const read = vi.fn(async (lid) => {
      if (lid === 'lv1') throw new Error('x');
      return [];
    });
    await buildMediaKitDocument(base({ listLiveIds: async () => ids, readAllCommentsForLive: read }));
    expect(read).toHaveBeenCalledTimes(12);
  });

  it('打ち切り(タイムアウト)でも HTML は出る', async () => {
    const r = await buildMediaKitDocument(
      base({ withTimeout: async () => { throw new Error('media_kit_supporter_scan_timeout'); } })
    );
    expect(r.html.length).toBeGreaterThan(100);
  });

  it('プロフィール辞書の解決が失敗しても HTML は出る', async () => {
    const r = await buildMediaKitDocument(
      base({ resolveProfileMap: async () => { throw new Error('nope'); } })
    );
    expect(r.html.length).toBeGreaterThan(100);
  });

  it('上限は 60 配信を取りに行く', async () => {
    const listLiveIds = vi.fn(async () => []);
    await buildMediaKitDocument(base({ listLiveIds }));
    expect(listLiveIds).toHaveBeenCalledWith(db, { limit: MEDIA_KIT_LIVE_LIMIT });
    expect(MEDIA_KIT_LIVE_LIMIT).toBe(60);
  });

  it('配信者を渡すと、その配信者の配信だけで集計する(他の配信者の配信を混ぜない)', async () => {
    const listLiveIds = vi.fn(async () => ['lvA1', 'lvB1', 'lvA2', 'lvB2']);
    const owner = { lvA1: '111', lvA2: '111', lvB1: '222', lvB2: '222' };
    const listSummaryForLive = vi.fn(async (_db, lid) => [
      { liveId: lid, broadcasterUserId: owner[lid], broadcasterName: owner[lid] === '111' ? 'A' : 'B', capturedAt: 1 }
    ]);
    const storageGet = vi.fn(async () => ({}));
    const read = vi.fn(async () => []);
    await buildMediaKitDocument(
      base({ listLiveIds, listSummaryForLive, storageGet, readAllCommentsForLive: read, broadcasterUserId: '111', currentLiveId: 'lvA1' })
    );
    expect(listLiveIds).toHaveBeenCalledWith(db, { limit: MEDIA_KIT_SCAN_LIVE_LIMIT });
    expect(read.mock.calls.map((c) => c[0])).toEqual(['lvA1', 'lvA2']);
    const keys = storageGet.mock.calls[0][0];
    expect(keys.some((k) => k.includes('lvB'))).toBe(false);
  });
});

describe('pickLivesForBroadcaster', () => {
  const rows = new Map([
    ['lv1', [{ broadcasterUserId: '1' }]],
    ['lv2', [{ broadcasterUserId: '2' }]],
    ['lv3', [{}, { broadcasterUserId: '1' }]],
    ['lv4', []]
  ]);
  it('どれか1行でも一致すれば残す・上限で止める', () => {
    expect(pickLivesForBroadcaster(['lv1', 'lv2', 'lv3', 'lv4'], rows, { broadcasterUserId: '1', limit: 60 })).toEqual(['lv1', 'lv3']);
    expect(pickLivesForBroadcaster(['lv1', 'lv2', 'lv3'], rows, { broadcasterUserId: '1', limit: 1 })).toEqual(['lv1']);
  });
  it('今の配信は行に配信者が無くても残す', () => {
    expect(pickLivesForBroadcaster(['lv4', 'lv1'], rows, { broadcasterUserId: '1', currentLiveId: 'lv4', limit: 60 })).toEqual(['lv4', 'lv1']);
  });
  it('配信者が分からないときは今の配信だけ', () => {
    expect(pickLivesForBroadcaster(['lv1', 'lv2', 'lv4'], rows, { broadcasterUserId: '', currentLiveId: 'lv4', limit: 60 })).toEqual(['lv4']);
  });
});

describe('buildMediaKitDocument の応援者に配信者本人を入れない', () => {
  // 記録の行は createCommentEntry が作る形(liveId・commentNo・text・userId・nickname・capturedAt)。
  //   配信者本人のコメントも同じ形で記録に入る(userId=配信者の uid・excludeBroadcasterFromCommentEntries の対象)。
  const t0 = Date.UTC(2026, 9, 18, 12, 0, 0);
  const rowsFor = (lid) => [
    createCommentEntry({ liveId: lid, commentNo: '1', text: 'こんばんはー始めます', userId: '111', nickname: '配信者A', capturedAt: t0 }),
    createCommentEntry({ liveId: lid, commentNo: '2', text: 'わこつ', userId: '501', nickname: 'たろう', capturedAt: t0 + 1000 }),
    createCommentEntry({ liveId: lid, commentNo: '3', text: 'ありがとう〜', userId: '111', nickname: '配信者A', capturedAt: t0 + 2000 }),
    createCommentEntry({ liveId: lid, commentNo: '4', text: '今日も見てます', userId: '111', nickname: '配信者A', capturedAt: t0 + 3000 }),
    createCommentEntry({ liveId: lid, commentNo: '5', text: '8888', userId: '502', nickname: 'はなこ', capturedAt: t0 + 4000 })
  ];
  const deps = () => base({
    listLiveIds: async () => ['lvA1', 'lvA2'],
    listSummaryForLive: async (_db, lid) => [
      { liveId: lid, broadcasterUserId: '111', broadcasterName: '配信者A', capturedAt: t0 }
    ],
    readAllCommentsForLive: async (lid) => rowsFor(lid),
    broadcasterUserId: '111',
    currentLiveId: 'lvA1'
  });

  it('「💬 コメント応援」に配信者本人が出ない', async () => {
    const { html } = await buildMediaKitDocument(deps());
    const col = html.slice(html.indexOf('💬 コメント応援'), html.indexOf('</div>', html.indexOf('💬 コメント応援')));
    expect(col).toContain('たろう');
    expect(col).not.toContain('配信者A');
    expect(col).not.toContain('user/111');
  });

  it('「常連さん」と「集計できた応援者」に配信者本人を数えない', async () => {
    const { html } = await buildMediaKitDocument(deps());
    expect(html).toContain('🔁 常連さん(2配信以上): <strong>2人</strong> / 集計できた応援者 2人');
  });

  it('裏で控えた行の人数が 0 のとき(YouTube)は、数え直した人数を出す。読めなければ 0 人でなく「-」', async () => {
    const people = (html) => html.match(/応援者数（ユニーク目安）<\/th>\s*<td>([^<]*)</)?.[1];
    const zeroRow = async (_db, lid) => [{ liveId: lid, broadcasterUserId: '111', capturedAt: t0, uniqueKnownCommenters: 0, commentStorageCount: 5, peakConcurrentEstimate: 0, officialViewerCount: null }];
    const counted = await buildMediaKitDocument({ ...deps(), listLiveIds: async () => ['lv1', 'lv2'], currentLiveId: 'lv1', listSummaryForLive: zeroRow });
    expect(people(counted.html)).toBe('2 人');
    expect(counted.html).toMatch(/最大同時視聴者数<\/th>\s*<td>-</);
    const unread = await buildMediaKitDocument({ ...deps(), listLiveIds: async () => ['lv1', 'lv2'], currentLiveId: 'lv1', listSummaryForLive: zeroRow, readAllCommentsForLive: async () => [] });
    expect(people(unread.html)).toBe('-');
  });

  it('記録の配信者が分からない配信は誰も除かない(今までどおり)', async () => {
    const { html } = await buildMediaKitDocument({
      ...deps(),
      listSummaryForLive: async (_db, lid) => [{ liveId: lid, capturedAt: t0 }],
      broadcasterUserId: undefined,
      currentLiveId: undefined
    });
    expect(html).toContain('集計できた応援者 3人');
  });
});
