import { describe, it, expect } from 'vitest';
import {
  VIDEO_ROWS_CAP,
  videoCommentReadCount,
  videoCommentRowsForStore,
  recordedRowsOrVideoRows,
  recordedRowsOrAnyVideoCardRows,
} from './videoCommentRows.js';

const NOW = 1_700_000_000_000;

function makeComments(n, prefix = 'テスト本文') {
  return Array.from({ length: n }, (_, i) => ({
    text: `${prefix}${i}`,
    commentId: `cid-${i}`,
    postedAtMs: 1000 + i,
  }));
}

describe('VIDEO_ROWS_CAP', () => {
  it('200 である', () => {
    expect(VIDEO_ROWS_CAP).toBe(200);
  });
});

describe('videoCommentReadCount', () => {
  it('null / undefined / 非配列は 0', () => {
    expect(videoCommentReadCount(null)).toBe(0);
    expect(videoCommentReadCount(undefined)).toBe(0);
    expect(videoCommentReadCount([])).toBe(0);
    expect(videoCommentReadCount('テスト本文1')).toBe(0);
    expect(videoCommentReadCount(123)).toBe(0);
    expect(videoCommentReadCount({ text: 'テスト本文1' })).toBe(0);
    expect(videoCommentReadCount(true)).toBe(0);
  });

  it('本文のある行だけを数える', () => {
    expect(
      videoCommentReadCount([
        { text: 'テスト本文1' },
        { text: 'テスト本文2' },
        { text: '' },
        { text: '   ' },
        { text: '\t\n\r ' },
        { text: '　' },
        { text: null },
        { text: undefined },
        {},
        { commentId: 'cid-only' },
      ]),
    ).toBe(2);
  });

  it('null / 非オブジェクトの要素は数えない', () => {
    expect(
      videoCommentReadCount([
        null,
        undefined,
        'テスト本文1',
        42,
        true,
        [],
        { text: 'テスト本文1' },
      ]),
    ).toBe(1);
  });

  it('text が数値の場合は文字列化して判定し、0 は空扱いになる', () => {
    expect(
      videoCommentReadCount([
        { text: 123 },
        { text: 0 },
        { text: false },
        { text: '0' },
      ]),
    ).toBe(2);
  });

  it('同じ commentId は trim して 1 件に数える', () => {
    expect(
      videoCommentReadCount([
        { text: 'テスト本文1', commentId: 'id-1' },
        { text: 'テスト本文2', commentId: ' id-1 ' },
        { text: 'テスト本文3', commentId: 'id-1' },
        { text: 'テスト本文4', commentId: 'id-2' },
        { text: 'テスト本文5', commentId: ' id-2' },
      ]),
    ).toBe(2);
  });

  it('commentId が空 / 空白だけの行は重複扱いせずそれぞれ数える', () => {
    expect(
      videoCommentReadCount([
        { text: 'テスト本文1', commentId: '' },
        { text: 'テスト本文1', commentId: '' },
        { text: 'テスト本文1', commentId: '   ' },
        { text: 'テスト本文1' },
        { text: 'テスト本文1' },
      ]),
    ).toBe(5);
  });

  it('commentId が数値でも文字列化して重複判定する', () => {
    expect(
      videoCommentReadCount([
        { text: 'テスト本文1', commentId: 123 },
        { text: 'テスト本文2', commentId: '123' },
        { text: 'テスト本文3', commentId: 124 },
      ]),
    ).toBe(2);
  });

  it('本文が空白だけの重複 commentId は先に除外される', () => {
    expect(
      videoCommentReadCount([
        { text: '  ', commentId: 'id-1' },
        { text: 'テスト本文1', commentId: 'id-1' },
      ]),
    ).toBe(1);
  });

  it('全角文字と絵文字の本文を数える', () => {
    expect(
      videoCommentReadCount([
        { text: 'テスト本文１２３', commentId: 'a' },
        { text: '😀😀😀', commentId: 'b' },
        { text: '　テスト本文　', commentId: 'c' },
      ]),
    ).toBe(3);
  });

  it('上限なしで数える（201 件・1000 件）', () => {
    expect(videoCommentReadCount(makeComments(200))).toBe(200);
    expect(videoCommentReadCount(makeComments(201))).toBe(201);
    expect(videoCommentReadCount(makeComments(1000))).toBe(1000);
  });
});

describe('videoCommentRowsForStore', () => {
  it('null / undefined / 非配列は空配列', () => {
    expect(videoCommentRowsForStore(null)).toEqual([]);
    expect(videoCommentRowsForStore(undefined)).toEqual([]);
    expect(videoCommentRowsForStore([])).toEqual([]);
    expect(videoCommentRowsForStore('テスト')).toEqual([]);
    expect(videoCommentRowsForStore(42)).toEqual([]);
    expect(videoCommentRowsForStore({ text: 'テスト本文1' })).toEqual([]);
  });

  it('opts が null のときは TypeError になる', () => {
    expect(() => videoCommentRowsForStore([{ text: 'テスト本文1' }], null)).toThrow(TypeError);
  });

  it('基本形: 形・既定値・trim・pk / id を作る', () => {
    const rows = videoCommentRowsForStore(
      [
        {
          text: '  テスト本文1  ',
          commentId: ' cid-1 ',
          name: ' user-a ',
          channelId: ' ch-1 ',
          handle: ' @user-a ',
          avatarUrl: 'https://example.com/a.png',
          replayTimeText: ' 1:23 ',
          postedAtMs: 5000,
        },
      ],
      { videoId: ' vid-1 ', platform: ' youtube ', nowMs: NOW },
    );
    expect(rows).toEqual([
      {
        pk: 'vid:vid-1:cid-1',
        replayTimeText: ' 1:23 ',
        id: 'cid-1',
        videoId: 'vid-1',
        text: 'テスト本文1',
        name: 'user-a',
        channelId: 'ch-1',
        handle: '@user-a',
        iconUrl: 'https://example.com/a.png',
        recordedAt: 5000,
        postedAtMs: 5000,
        kind: 'text',
        skipVoice: true,
        videoComment: true,
        platform: 'youtube',
      },
    ]);
  });

  it('commentId が無い行は pk を vid:<videoId>:<元の index> にし id にも使う', () => {
    const rows = videoCommentRowsForStore(
      [
        { text: '', commentId: 'x' },
        { text: 'テスト本文1' },
        { text: 'テスト本文2', commentId: '  ' },
      ],
      { videoId: 'vid-1', nowMs: 10000 },
    );
    // recordedAt = nowMs - index でソートされるため、index が大きいほど古くなり先に来る
    expect(rows.map((r) => r.pk)).toEqual(['vid:vid-1:2', 'vid:vid-1:1']);
    expect(rows.map((r) => r.id)).toEqual(['vid:vid-1:2', 'vid:vid-1:1']);
  });

  it('videoId が空なら pk は vid::<cid> になり videoId は空文字', () => {
    const rows = videoCommentRowsForStore(
      [{ text: 'テスト本文1', commentId: 'cid-1', postedAtMs: 1000 }],
      { nowMs: NOW },
    );
    expect(rows[0].pk).toBe('vid::cid-1');
    expect(rows[0].videoId).toBe('');
    expect('platform' in rows[0]).toBe(false);
  });

  it('本文が空白だけ（半角・タブ・全角スペース）の行と非オブジェクトを除外する', () => {
    const rows = videoCommentRowsForStore(
      [
        null,
        undefined,
        'テスト本文',
        42,
        { text: '' },
        { text: '   ' },
        { text: '　' },
        { text: '\n\t' },
        { text: 'テスト本文1', postedAtMs: 1000 },
      ],
      { videoId: 'v', nowMs: NOW },
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].text).toBe('テスト本文1');
  });

  it('同じ commentId は重複を除外する（trim 後で判定）', () => {
    const rows = videoCommentRowsForStore(
      [
        { text: 'テスト本文1', commentId: 'cid-1', postedAtMs: 1000 },
        { text: 'テスト本文2', commentId: ' cid-1 ', postedAtMs: 2000 },
        { text: 'テスト本文3', commentId: 'cid-2', postedAtMs: 3000 },
      ],
      { videoId: 'v', nowMs: NOW },
    );
    expect(rows.map((r) => r.text)).toEqual(['テスト本文1', 'テスト本文3']);
  });

  it('本文は 600 文字で切り、名前は 80 文字で切る', () => {
    const rows = videoCommentRowsForStore(
      [
        {
          text: 'あ'.repeat(601),
          name: 'な'.repeat(81),
          commentId: 'cid-1',
          postedAtMs: 1000,
        },
        {
          text: 'あ'.repeat(600),
          name: 'な'.repeat(80),
          commentId: 'cid-2',
          postedAtMs: 2000,
        },
      ],
      { videoId: 'v', nowMs: NOW },
    );
    expect(rows[0].text).toBe('あ'.repeat(600));
    expect(rows[0].name).toBe('な'.repeat(80));
    expect(rows[1].text).toBe('あ'.repeat(600));
    expect(rows[1].name).toBe('な'.repeat(80));
  });

  it('絵文字と全角文字の本文・名前を保持する', () => {
    const rows = videoCommentRowsForStore(
      [{ text: '😀テスト本文ＡＢＣ', name: 'user-😀', commentId: 'cid-1', postedAtMs: 1000 }],
      { videoId: 'v', nowMs: NOW },
    );
    expect(rows[0].text).toBe('😀テスト本文ＡＢＣ');
    expect(rows[0].name).toBe('user-😀');
  });

  it('avatarUrl は https: のときだけ残し http: / 空 / その他は空文字にする', () => {
    const mk = (avatarUrl, i) => ({
      text: `テスト本文${i}`,
      commentId: `cid-${i}`,
      avatarUrl,
      postedAtMs: 1000 + i,
    });
    const rows = videoCommentRowsForStore(
      [
        mk('https://example.com/a.png', 0),
        mk('HTTPS://example.com/a.png', 1),
        mk('http://example.com/a.png', 2),
        mk('', 3),
        mk(undefined, 4),
        mk(null, 5),
        mk(' https://example.com/a.png', 6),
        mk('//example.com/a.png', 7),
        mk('https://', 8),
        mk(123, 9),
      ],
      { videoId: 'v', nowMs: NOW },
    );
    expect(rows.map((r) => r.iconUrl)).toEqual([
      'https://example.com/a.png',
      'HTTPS://example.com/a.png',
      '',
      '',
      '',
      '',
      '',
      '',
      'https://',
      '',
    ]);
  });

  it('name が空なら handle を名前と channelId に使い、handle プロパティを付ける', () => {
    const rows = videoCommentRowsForStore(
      [{ text: 'テスト本文1', handle: ' @h-1 ', postedAtMs: 1000 }],
      { videoId: 'v', nowMs: NOW },
    );
    expect(rows[0].name).toBe('@h-1');
    expect(rows[0].channelId).toBe('@h-1');
    expect(rows[0].handle).toBe('@h-1');
  });

  it('name が空白文字列のときは handle にフォールバックせず空になる', () => {
    const rows = videoCommentRowsForStore(
      [{ text: 'テスト本文1', name: '   ', handle: '@h-1', postedAtMs: 1000 }],
      { videoId: 'v', nowMs: NOW },
    );
    expect(rows[0].name).toBe('');
    expect(rows[0].channelId).toBe('@h-1');
    expect(rows[0].handle).toBe('@h-1');
  });

  it('channelId が空白なら handle にフォールバックし、handle が無ければ空文字で handle プロパティは付けない', () => {
    const rows = videoCommentRowsForStore(
      [
        { text: 'テスト本文1', channelId: '  ', handle: '@h-1', postedAtMs: 1000 },
        { text: 'テスト本文2', postedAtMs: 2000 },
      ],
      { videoId: 'v', nowMs: NOW },
    );
    expect(rows[0].channelId).toBe('@h-1');
    expect(rows[1].channelId).toBe('');
    expect('handle' in rows[1]).toBe(false);
    expect(rows[1].name).toBe('');
  });

  it('replayTimeText は trim せず、欠落時は空文字にする', () => {
    const rows = videoCommentRowsForStore(
      [
        { text: 'テスト本文1', replayTimeText: ' 0:01 ', postedAtMs: 1000 },
        { text: 'テスト本文2', postedAtMs: 2000 },
        { text: 'テスト本文3', replayTimeText: 0, postedAtMs: 3000 },
      ],
      { videoId: 'v', nowMs: NOW },
    );
    expect(rows.map((r) => r.replayTimeText)).toEqual([' 0:01 ', '', '']);
  });

  it('postedAtMs を優先し at にフォールバックし、小数は切り捨て、at は base - index', () => {
    const rows = videoCommentRowsForStore(
      [
        { text: 'テスト本文1', postedAtMs: 5000.9, at: 9999 },
        { text: 'テスト本文2', postedAtMs: null, at: 6000 },
        { text: 'テスト本文3', at: 7000 },
        { text: 'テスト本文4', postedAtMs: undefined, at: undefined },
      ],
      { videoId: 'v', nowMs: 10000 },
    );
    expect(rows.map((r) => r.recordedAt)).toEqual([5000, 5999, 6998, 9997]);
    expect(rows.map((r) => r.postedAtMs)).toEqual([5000, 5999, 6998, 9997]);
  });

  it('postedAtMs が 0 / 負 / NaN / 文字列以外なら nowMs を base にする', () => {
    const rows = videoCommentRowsForStore(
      [
        { text: 'テスト本文1', postedAtMs: 0 },
        { text: 'テスト本文2', postedAtMs: -100 },
        { text: 'テスト本文3', postedAtMs: Number.NaN },
        { text: 'テスト本文4', postedAtMs: 'abc' },
      ],
      { videoId: 'v', nowMs: 8000 },
    );
    // recordedAt = nowMs - index でソートされるため、index が大きいほど古くなり先に来る
    expect(rows.map((r) => r.recordedAt)).toEqual([7997, 7998, 7999, 8000]);
  });

  it('postedAtMs が数字文字列なら数値として使う', () => {
    const rows = videoCommentRowsForStore(
      [{ text: 'テスト本文1', postedAtMs: '2500' }],
      { videoId: 'v', nowMs: NOW },
    );
    expect(rows[0].recordedAt).toBe(2500);
  });

  it('nowMs が不正なら Date.now() を base にする', () => {
    for (const nowMs of [0, -1, Number.NaN, 'abc', undefined]) {
      const before = Date.now();
      const rows = videoCommentRowsForStore(
        [{ text: 'テスト本文1' }, { text: 'テスト本文2' }],
        { videoId: 'v', nowMs },
      );
      const after = Date.now();
      expect(rows).toHaveLength(2);
      expect(rows[0].recordedAt).toBeGreaterThanOrEqual(before - 1);
      expect(rows[0].recordedAt).toBeLessThanOrEqual(after - 1);
      expect(rows[1].recordedAt).toBeGreaterThanOrEqual(before);
      expect(rows[1].recordedAt).toBeLessThanOrEqual(after);
    }
  });

  it('nowMs が数字文字列なら数値として使う', () => {
    const rows = videoCommentRowsForStore(
      [{ text: 'テスト本文1' }],
      { videoId: 'v', nowMs: '9000' },
    );
    expect(rows[0].recordedAt).toBe(9000);
  });

  it('recordedAt の昇順に並べ替える', () => {
    const rows = videoCommentRowsForStore(
      [
        { text: 'テスト本文1', postedAtMs: 3000 },
        { text: 'テスト本文2', postedAtMs: 1000 },
        { text: 'テスト本文3', postedAtMs: 2000 },
      ],
      { videoId: 'v', nowMs: NOW },
    );
    expect(rows.map((r) => r.text)).toEqual(['テスト本文2', 'テスト本文3', 'テスト本文1']);
    expect(rows.map((r) => r.recordedAt)).toEqual([999, 1998, 3000]);
  });

  it('同じ postedAtMs では index の大きい行ほど at が小さくなり昇順で前に来る', () => {
    const rows = videoCommentRowsForStore(
      [
        { text: 'テスト本文1', postedAtMs: 5000 },
        { text: 'テスト本文2', postedAtMs: 5000 },
        { text: 'テスト本文3', postedAtMs: 5000 },
      ],
      { videoId: 'v', nowMs: NOW },
    );
    expect(rows.map((r) => r.recordedAt)).toEqual([4998, 4999, 5000]);
    expect(rows.map((r) => r.text)).toEqual(['テスト本文3', 'テスト本文2', 'テスト本文1']);
  });

  it('既定 cap は VIDEO_ROWS_CAP ちょうどで止まる', () => {
    expect(videoCommentRowsForStore(makeComments(199), { videoId: 'v', nowMs: NOW })).toHaveLength(199);
    expect(videoCommentRowsForStore(makeComments(200), { videoId: 'v', nowMs: NOW })).toHaveLength(200);
    expect(videoCommentRowsForStore(makeComments(201), { videoId: 'v', nowMs: NOW })).toHaveLength(200);
    expect(videoCommentRowsForStore(makeComments(1000), { videoId: 'v', nowMs: NOW })).toHaveLength(200);
  });

  it('cap の指定: 1 / 小数は切り捨て / 数字文字列', () => {
    const comments = makeComments(10);
    expect(videoCommentRowsForStore(comments, { cap: 1, nowMs: NOW })).toHaveLength(1);
    expect(videoCommentRowsForStore(comments, { cap: 2.9, nowMs: NOW })).toHaveLength(2);
    expect(videoCommentRowsForStore(comments, { cap: '3', nowMs: NOW })).toHaveLength(3);
    expect(videoCommentRowsForStore(comments, { cap: 10, nowMs: NOW })).toHaveLength(10);
    expect(videoCommentRowsForStore(comments, { cap: 11, nowMs: NOW })).toHaveLength(10);
  });

  it('cap が 0 / 負 / NaN / 不正なら既定 200 になる', () => {
    const comments = makeComments(201);
    for (const cap of [0, -5, Number.NaN, 'abc', null, undefined, '']) {
      expect(videoCommentRowsForStore(comments, { cap, nowMs: NOW })).toHaveLength(200);
    }
  });

  it('cap は除外・重複行を数えず、出力件数に対して効く', () => {
    const rows = videoCommentRowsForStore(
      [
        { text: '' },
        { text: 'テスト本文1', commentId: 'cid-1', postedAtMs: 1000 },
        { text: 'テスト本文2', commentId: 'cid-1', postedAtMs: 2000 },
        { text: 'テスト本文3', commentId: 'cid-2', postedAtMs: 3000 },
        { text: 'テスト本文4', commentId: 'cid-3', postedAtMs: 4000 },
      ],
      { videoId: 'v', cap: 2, nowMs: NOW },
    );
    expect(rows.map((r) => r.text)).toEqual(['テスト本文1', 'テスト本文3']);
  });

  it('isCreator は厳密に true のときだけ付く', () => {
    const rows = videoCommentRowsForStore(
      [
        { text: 'テスト本文1', isCreator: true, postedAtMs: 1000 },
        { text: 'テスト本文2', isCreator: 1, postedAtMs: 2000 },
        { text: 'テスト本文3', isCreator: 'true', postedAtMs: 3000 },
        { text: 'テスト本文4', isCreator: false, postedAtMs: 4000 },
      ],
      { videoId: 'v', nowMs: NOW },
    );
    expect(rows[0].isCreator).toBe(true);
    expect('isCreator' in rows[1]).toBe(false);
    expect('isCreator' in rows[2]).toBe(false);
    expect('isCreator' in rows[3]).toBe(false);
  });

  it('返信情報: replyLevel は常に 1 になり parentId / replyToName を整える', () => {
    const rows = videoCommentRowsForStore(
      [
        { text: 'テスト本文1', postedAtMs: 1000 },
        { text: 'テスト本文2', replyLevel: 5, parentId: 'p-1', postedAtMs: 2000 },
        { text: 'テスト本文3', replyLevel: 0, replyToName: 'user-a', postedAtMs: 3000 },
        { text: 'テスト本文4', replyTo: 'user-b', postedAtMs: 4000 },
        { text: 'テスト本文5', replyToName: 'user-c', replyTo: 'user-d', parentId: 123, postedAtMs: 5000 },
        { text: 'テスト本文6', replyLevel: '2', postedAtMs: 6000 },
      ],
      { videoId: 'v', nowMs: NOW },
    );
    expect('replyLevel' in rows[0]).toBe(false);
    expect(rows[1]).toMatchObject({ replyLevel: 1, parentId: 'p-1' });
    expect('replyToName' in rows[1]).toBe(false);
    expect(rows[2]).toMatchObject({ replyLevel: 1, parentId: '', replyToName: 'user-a' });
    expect(rows[3]).toMatchObject({ replyLevel: 1, parentId: '', replyToName: 'user-b' });
    expect(rows[4]).toMatchObject({ replyLevel: 1, parentId: '123', replyToName: 'user-c' });
    expect(rows[5]).toMatchObject({ replyLevel: 1, parentId: '' });
  });

  it('有料情報: paid / giftName / amount のいずれかがあるときだけ paid を付ける', () => {
    const rows = videoCommentRowsForStore(
      [
        { text: 'テスト本文1', postedAtMs: 1000 },
        { text: 'テスト本文2', amount: 500, postedAtMs: 2000 },
        { text: 'テスト本文3', amount: '300', postedAtMs: 3000 },
        { text: 'テスト本文4', giftName: 'ギフト1', postedAtMs: 4000 },
        { text: 'テスト本文5', paid: true, giftName: 'ギフト2', amount: 0, postedAtMs: 5000 },
        { text: 'テスト本文6', amount: -100, postedAtMs: 6000 },
        { text: 'テスト本文7', amount: Number.NaN, giftName: '', paid: false, postedAtMs: 7000 },
        { text: 'テスト本文8', amount: 1e15, postedAtMs: 8000 },
      ],
      { videoId: 'v', nowMs: NOW },
    );
    expect('paid' in rows[0]).toBe(false);
    expect(rows[1]).toMatchObject({ paid: true, giftName: '', amount: 500 });
    expect(rows[2]).toMatchObject({ paid: true, giftName: '', amount: 300 });
    expect(rows[3]).toMatchObject({ paid: true, giftName: 'ギフト1', amount: 0 });
    expect(rows[4]).toMatchObject({ paid: true, giftName: 'ギフト2', amount: 0 });
    expect('paid' in rows[5]).toBe(false);
    expect('paid' in rows[6]).toBe(false);
    expect(rows[7]).toMatchObject({ paid: true, giftName: '', amount: 1e15 });
  });

  it('platform は trim して付与し、空 / 空白なら付けない', () => {
    const base = [{ text: 'テスト本文1', postedAtMs: 1000 }];
    expect(videoCommentRowsForStore(base, { platform: ' twitch ', nowMs: NOW })[0].platform).toBe('twitch');
    expect('platform' in videoCommentRowsForStore(base, { platform: '', nowMs: NOW })[0]).toBe(false);
    expect('platform' in videoCommentRowsForStore(base, { platform: '   ', nowMs: NOW })[0]).toBe(false);
    expect('platform' in videoCommentRowsForStore(base, { nowMs: NOW })[0]).toBe(false);
  });

  it('kind / skipVoice / videoComment は常に固定値', () => {
    const rows = videoCommentRowsForStore(makeComments(3), { videoId: 'v', nowMs: NOW });
    for (const r of rows) {
      expect(r.kind).toBe('text');
      expect(r.skipVoice).toBe(true);
      expect(r.videoComment).toBe(true);
    }
  });
});

describe('recordedRowsOrVideoRows', () => {
  const recorded = [{ pk: 'r-1', text: 'テスト本文1' }];
  const videoRows = [{ pk: 'v-1', text: 'テスト本文2' }];

  it('記録が 1 件でもあればそのまま（同一参照で）返す', () => {
    const wrap = { videoId: 'vid-1', card: { videoRows } };
    expect(recordedRowsOrVideoRows(recorded, wrap, 'vid-1')).toBe(recorded);
    expect(recordedRowsOrVideoRows(recorded, null, 'vid-1')).toBe(recorded);
    expect(recordedRowsOrVideoRows(recorded, wrap, 'other')).toBe(recorded);
  });

  it('記録が空で鍵が合えば card.videoRows を（同一参照で）返す', () => {
    expect(
      recordedRowsOrVideoRows([], { videoId: 'vid-1', card: { videoRows } }, 'vid-1'),
    ).toBe(videoRows);
    expect(
      recordedRowsOrVideoRows([], { identityKey: 'vid-1', card: { videoRows } }, 'vid-1'),
    ).toBe(videoRows);
    expect(
      recordedRowsOrVideoRows(null, { videoId: ' vid-1 ', card: { videoRows } }, ' vid-1 '),
    ).toBe(videoRows);
  });

  it('identityKey が優先され、videoId が合っていても identityKey が違えば使わない', () => {
    const wrap = { identityKey: 'other', videoId: 'vid-1', card: { videoRows } };
    expect(recordedRowsOrVideoRows([], wrap, 'vid-1')).toEqual([]);
    const wrap2 = { identityKey: 'vid-1', videoId: 'other', card: { videoRows } };
    expect(recordedRowsOrVideoRows([], wrap2, 'vid-1')).toBe(videoRows);
  });

  it('identityKey が空白文字列のときは trim 後空になり videoId へフォールバックしない', () => {
    const wrap = { identityKey: '   ', videoId: 'vid-1', card: { videoRows } };
    expect(recordedRowsOrVideoRows([], wrap, 'vid-1')).toEqual([]);
  });

  it('videoId が空 / 空白、cardWrap が不正なら記録（空配列）を返す', () => {
    const wrap = { videoId: 'vid-1', card: { videoRows } };
    expect(recordedRowsOrVideoRows([], wrap, '')).toEqual([]);
    expect(recordedRowsOrVideoRows([], wrap, '   ')).toEqual([]);
    expect(recordedRowsOrVideoRows([], wrap, null)).toEqual([]);
    expect(recordedRowsOrVideoRows([], null, 'vid-1')).toEqual([]);
    expect(recordedRowsOrVideoRows([], undefined, 'vid-1')).toEqual([]);
    expect(recordedRowsOrVideoRows([], 'vid-1', 'vid-1')).toEqual([]);
    expect(recordedRowsOrVideoRows([], 42, 'vid-1')).toEqual([]);
  });

  it('recorded が非配列なら空配列として扱う', () => {
    const wrap = { videoId: 'vid-1', card: { videoRows } };
    expect(recordedRowsOrVideoRows(null, wrap, 'vid-1')).toBe(videoRows);
    expect(recordedRowsOrVideoRows(undefined, null, 'vid-1')).toEqual([]);
    expect(recordedRowsOrVideoRows('x', null, 'vid-1')).toEqual([]);
  });

  it('鍵が違う / card が無い / videoRows が空・非配列なら空配列を返す', () => {
    expect(recordedRowsOrVideoRows([], { videoId: 'other', card: { videoRows } }, 'vid-1')).toEqual([]);
    expect(recordedRowsOrVideoRows([], { videoId: 'vid-1' }, 'vid-1')).toEqual([]);
    expect(recordedRowsOrVideoRows([], { videoId: 'vid-1', card: null }, 'vid-1')).toEqual([]);
    expect(recordedRowsOrVideoRows([], { videoId: 'vid-1', card: {} }, 'vid-1')).toEqual([]);
    expect(recordedRowsOrVideoRows([], { videoId: 'vid-1', card: { videoRows: [] } }, 'vid-1')).toEqual([]);
    expect(recordedRowsOrVideoRows([], { videoId: 'vid-1', card: { videoRows: 'x' } }, 'vid-1')).toEqual([]);
  });
});

describe('recordedRowsOrAnyVideoCardRows', () => {
  const recorded = [{ pk: 'r-1', text: 'テスト本文1' }];
  const rowsA = [{ pk: 'v-a', text: 'テスト本文A' }];
  const rowsB = [{ pk: 'v-b', text: 'テスト本文B' }];
  const wrapA = { videoId: 'vid-1', card: { videoRows: rowsA } };
  const wrapB = { identityKey: 'vid-1', card: { videoRows: rowsB } };
  const wrapOther = { videoId: 'other', card: { videoRows: rowsB } };

  it('contentKind が live なら記録だけを返し、空でもカードへ落とさない', () => {
    expect(recordedRowsOrAnyVideoCardRows(recorded, [wrapA], 'vid-1', 'live')).toBe(recorded);
    expect(recordedRowsOrAnyVideoCardRows([], [wrapA], 'vid-1', 'live')).toEqual([]);
    expect(recordedRowsOrAnyVideoCardRows(null, [wrapA], 'vid-1', 'live')).toEqual([]);
  });

  it('記録があり contentKind が live / video 以外なら記録をそのまま返す', () => {
    expect(recordedRowsOrAnyVideoCardRows(recorded, [wrapA], 'vid-1')).toBe(recorded);
    expect(recordedRowsOrAnyVideoCardRows(recorded, [wrapA], 'vid-1', '')).toBe(recorded);
    expect(recordedRowsOrAnyVideoCardRows(recorded, [wrapA], 'vid-1', 'live_replay')).toBe(recorded);
    expect(recordedRowsOrAnyVideoCardRows(recorded, [wrapA], 'vid-1', 'LIVE')).toBe(recorded);
    expect(recordedRowsOrAnyVideoCardRows(recorded, [wrapA], 'vid-1', 'unknown-kind')).toBe(recorded);
  });

  it('記録が空なら最初に鍵が合い行のあるカードを使う（null や鍵違いを飛ばす）', () => {
    expect(recordedRowsOrAnyVideoCardRows([], [null, undefined, wrapOther, wrapA, wrapB], 'vid-1')).toBe(rowsA);
    expect(recordedRowsOrAnyVideoCardRows([], [wrapB, wrapA], 'vid-1')).toBe(rowsB);
    expect(recordedRowsOrAnyVideoCardRows(null, [wrapA], 'vid-1')).toBe(rowsA);
    expect(recordedRowsOrAnyVideoCardRows([], [wrapA], ' vid-1 ', '')).toBe(rowsA);
  });

  it('記録が空で合うカードが無ければ記録（空配列）を返す（video 以外）', () => {
    expect(recordedRowsOrAnyVideoCardRows([], [wrapOther], 'vid-1')).toEqual([]);
    expect(recordedRowsOrAnyVideoCardRows([], [], 'vid-1')).toEqual([]);
    expect(recordedRowsOrAnyVideoCardRows([], null, 'vid-1')).toEqual([]);
    expect(recordedRowsOrAnyVideoCardRows([], undefined, 'vid-1', 'live_replay')).toEqual([]);
    expect(recordedRowsOrAnyVideoCardRows([], 'not-array', 'vid-1')).toEqual([]);
    expect(recordedRowsOrAnyVideoCardRows([], [wrapA], '')).toEqual([]);
    expect(recordedRowsOrAnyVideoCardRows([], [wrapA], '   ')).toEqual([]);
  });

  it('live_replay は記録が空ならカードへ落とし、記録があれば記録を残す', () => {
    expect(recordedRowsOrAnyVideoCardRows([], [wrapA], 'vid-1', 'live_replay')).toBe(rowsA);
    expect(recordedRowsOrAnyVideoCardRows(recorded, [wrapA], 'vid-1', 'live_replay')).toBe(recorded);
    expect(recordedRowsOrAnyVideoCardRows([], [wrapOther], 'vid-1', 'live_replay')).toEqual([]);
  });

  it('contentKind が video のときは記録があってもカードを優先し、無ければ空配列を返す', () => {
    expect(recordedRowsOrAnyVideoCardRows(recorded, [wrapA], 'vid-1', 'video')).toBe(rowsA);
    expect(recordedRowsOrAnyVideoCardRows([], [wrapA], 'vid-1', 'video')).toBe(rowsA);
    expect(recordedRowsOrAnyVideoCardRows(recorded, [wrapOther], 'vid-1', 'video')).toEqual([]);
    expect(recordedRowsOrAnyVideoCardRows(recorded, [], 'vid-1', 'video')).toEqual([]);
    expect(recordedRowsOrAnyVideoCardRows(recorded, null, 'vid-1', 'video')).toEqual([]);
  });

  it('videoRows が空のカードは飛ばして次のカードを見る', () => {
    const emptyWrap = { videoId: 'vid-1', card: { videoRows: [] } };
    expect(recordedRowsOrAnyVideoCardRows([], [emptyWrap, wrapB], 'vid-1')).toBe(rowsB);
    expect(recordedRowsOrAnyVideoCardRows([], [emptyWrap], 'vid-1', 'video')).toEqual([]);
  });
});