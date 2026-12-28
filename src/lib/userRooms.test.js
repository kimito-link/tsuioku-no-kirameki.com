import { describe, it, expect } from 'vitest';
import { formatNicknameWithUidFallback } from './giftDisplayNickname.js';
import { anonymousDisplayLabel } from './nicoUserPage.js';
import {
  UNKNOWN_USER_KEY,
  displayUserLabel,
  shortUserKeyDisplay,
  aggregateCommentsByUser,
  createLiveAggregateComments
} from './userRooms.js';

describe('shortUserKeyDisplay', () => {
  it('未取得・空は空', () => {
    expect(shortUserKeyDisplay('')).toBe('');
    expect(shortUserKeyDisplay(UNKNOWN_USER_KEY)).toBe('');
  });

  it('短いIDはそのまま', () => {
    expect(shortUserKeyDisplay('user12')).toBe('user12');
  });

  it('長いIDは省略', () => {
    expect(shortUserKeyDisplay('12345678901234567890')).toMatch(/…/);
  });
});

describe('displayUserLabel', () => {
  it('未取得キー', () => {
    expect(displayUserLabel(UNKNOWN_USER_KEY)).toContain('ID未取得');
  });

  it('空文字は未取得扱い', () => {
    expect(displayUserLabel('')).toContain('ID未取得');
  });

  it('短いIDはそのまま', () => {
    expect(displayUserLabel('user12')).toBe('user12');
  });

  it('長いIDは省略', () => {
    expect(displayUserLabel('12345678901234567890')).toMatch(/…/);
  });

  it('ニックネームがあれば名前（ID）形式', () => {
    expect(displayUserLabel('12345', 'たろう')).toBe('たろう（12345）');
  });

  it('ニックネーム + 長いID', () => {
    const label = displayUserLabel('12345678901234567890', 'はなこ');
    expect(label).toContain('はなこ');
    expect(label).toMatch(/…/);
  });

  it('ニックネーム空ならIDのみ', () => {
  expect(displayUserLabel('12345', '')).toBe('12345');
  expect(displayUserLabel('12345', undefined)).toBe('12345');
  expect(displayUserLabel('a:ab', '')).toBe(`${anonymousDisplayLabel('a:ab')}（a:ab）`);
  expect(displayUserLabel('a:ab', '匿名')).toBe(`${anonymousDisplayLabel('a:ab')}（a:ab）`);
  expect(displayUserLabel('a:ab', 'たぬ')).toBe('たぬ（a:ab）');
  });
});

describe('aggregateCommentsByUser', () => {
  it('非配列は空結果', () => {
    expect(aggregateCommentsByUser(/** @type {any} */ (null))).toEqual([]);
    expect(aggregateCommentsByUser(/** @type {any} */ (undefined))).toEqual([]);
  });

  it('userId でルーム分け', () => {
    const rows = aggregateCommentsByUser([
      { userId: 'u1', text: 'a', capturedAt: 100 },
      { userId: 'u1', text: 'b', capturedAt: 200 },
      { userId: 'u2', text: 'c', capturedAt: 150 }
    ]);
    expect(rows).toHaveLength(2);
    const u1 = rows.find((r) => r.userKey === 'u1');
    expect(u1?.count).toBe(2);
    expect(u1?.lastText).toBe('b');
  });

  it('userId なしは unknown にまとめる', () => {
    const rows = aggregateCommentsByUser([
      { userId: null, text: 'x', capturedAt: 10 },
      { text: 'y', capturedAt: 20 }
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].userKey).toBe(UNKNOWN_USER_KEY);
    expect(rows[0].count).toBe(2);
  });

  it('userId が空白のみなら未取得キー', () => {
    const rows = aggregateCommentsByUser([
      { userId: '   ', text: 'a', capturedAt: 1 }
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].userKey).toBe(UNKNOWN_USER_KEY);
  });

  it('lastText は 60 文字で省略', () => {
    const long = 'あ'.repeat(70);
    const rows = aggregateCommentsByUser([
      { userId: 'u1', text: long, capturedAt: 100 }
    ]);
    expect(rows[0].lastText.length).toBeLessThanOrEqual(62);
    expect(rows[0].lastText).toMatch(/…$/);
  });

  it('同じ lastAt なら後勝ち（配列順の最後）', () => {
    const rows = aggregateCommentsByUser([
      { userId: 'u1', text: 'first', capturedAt: 50 },
      { userId: 'u1', text: 'second', capturedAt: 50 }
    ]);
    expect(rows[0].lastText).toBe('second');
  });

  it('nickname が集計に含まれる', () => {
    const rows = aggregateCommentsByUser([
      { userId: 'u1', nickname: 'たろう', text: 'a', capturedAt: 100 },
      { userId: 'u1', text: 'b', capturedAt: 200 }
    ]);
    expect(rows[0].nickname).toBe('たろう');
  });

  it('nickname なしは空文字', () => {
    const rows = aggregateCommentsByUser([
      { userId: 'u1', text: 'a', capturedAt: 100 }
    ]);
    expect(rows[0].nickname).toBe('');
  });

  it('avatarUrl は最新 capturedAt のコメントのもの（http/https のみ）', () => {
    const rows = aggregateCommentsByUser([
      {
        userId: 'u1',
        text: 'old',
        capturedAt: 100,
        avatarUrl: 'https://example.com/a.png'
      },
      {
        userId: 'u1',
        text: 'new',
        capturedAt: 200,
        avatarUrl: 'https://example.com/b.png'
      }
    ]);
    expect(rows[0].avatarUrl).toBe('https://example.com/b.png');
  });

  it('avatarUrl が不正なら空、最新行も不正なら空のまま', () => {
    const rows = aggregateCommentsByUser([
      {
        userId: 'u1',
        text: 'a',
        capturedAt: 100,
        avatarUrl: 'javascript:alert(1)'
      },
      { userId: 'u1', text: 'b', capturedAt: 200, avatarUrl: '' }
    ]);
    expect(rows[0].avatarUrl).toBe('');
  });

  it('最新コメントに avatar が無くても、過去の有効 avatarUrl は消さない', () => {
    const rows = aggregateCommentsByUser([
      {
        userId: 'u1',
        text: 'old',
        capturedAt: 100,
        avatarUrl: 'https://example.com/a.png'
      },
      { userId: 'u1', text: 'new', capturedAt: 200, avatarUrl: '' }
    ]);
    expect(rows[0].lastText).toBe('new');
    expect(rows[0].avatarUrl).toBe('https://example.com/a.png');
  });

  it('ID未取得ルームも avatarUrl キーは空文字', () => {
    const rows = aggregateCommentsByUser([
      { text: 'x', capturedAt: 10, avatarUrl: 'https://example.com/x.png' }
    ]);
    expect(rows[0].userKey).toBe(UNKNOWN_USER_KEY);
    expect(rows[0].avatarUrl).toBe('');
  });

  it('requireText: true で text 空の entry を除外（ギフト送信のみのユーザーが消える）', () => {
    const rows = aggregateCommentsByUser(
      [
        { userId: 'commenter', text: 'こんにちは', capturedAt: 100 },
        { userId: 'commenter', text: 'ww', capturedAt: 200 },
        { userId: 'gift_only_user', text: '', capturedAt: 300 },
        { userId: 'mixed', text: '', capturedAt: 400 },
        { userId: 'mixed', text: '応援！', capturedAt: 500 },
        { userId: 'whitespace_only', text: '   ', capturedAt: 600 }
      ],
      { requireText: true }
    );
    const keys = rows.map((r) => r.userKey).sort();
    expect(keys).toEqual(['commenter', 'mixed']);
    const commenter = rows.find((r) => r.userKey === 'commenter');
    expect(commenter?.count).toBe(2);
    const mixed = rows.find((r) => r.userKey === 'mixed');
    expect(mixed?.count).toBe(1); // 空 text の entry はカウントされない
  });

  it('requireText: true ではおすすめユーザー誤抽出行（ID / u/ID のみ）を除外', () => {
    const rows = aggregateCommentsByUser(
      [
        { userId: '137814833', text: '137814833', capturedAt: 100 },
        { userId: '137814833', text: 'u/137814833', capturedAt: 200 },
        { userId: '99999999', text: '普通のコメント', capturedAt: 300 }
      ],
      { requireText: true }
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].userKey).toBe('99999999');
  });

  it('requireText 未指定（旧 API）では従来どおり全 entry をカウント', () => {
    const rowsDefault = aggregateCommentsByUser([
      { userId: 'gift_only', text: '', capturedAt: 100 }
    ]);
    expect(rowsDefault.length).toBe(1);
    expect(rowsDefault[0].userKey).toBe('gift_only');
  });
});

describe('createLiveAggregateComments', () => {
  const row = (id, userId, text) => ({ id, userId, text, capturedAt: 1 });

  it('全件を1回で数えた結果と、うしろに足した結果は同じ', () => {
    const live = createLiveAggregateComments({ requireText: true });
    const head = [row('a', 'u1', 'aa'), row('b', 'u2', 'bb')];
    live(head);
    const all = head.concat([row('c', 'u1', 'cc')]);
    const folded = live(all);
    const once = aggregateCommentsByUser(all, { requireText: true });
    expect(folded.map((r) => [r.userKey, r.count])).toEqual(once.map((r) => [r.userKey, r.count]));
    expect(live.diag.folded).toBe(1);
    expect(live.diag.rebuilt).toBe(1);
  });

  it('行オブジェクトが替わっても id が同じなら足された分だけ数える', () => {
    const live = createLiveAggregateComments({ requireText: true });
    live([row('a', 'u1', 'aa'), row('b', 'u2', 'bb')]);
    live([row('a', 'u1', 'aa'), row('b', 'u2', 'bb'), row('c', 'u1', 'cc')]);
    expect(live.diag.folded).toBe(1);
    expect(live.diag.rebuilt).toBe(1);
  });

  it('行が前回と同じ(同じ数・同じ id)なら数え直さず、同じ結果を返す', () => {
    const live = createLiveAggregateComments({ requireText: true });
    const first = live([row('a', 'u1', 'aa'), row('b', 'u2', 'bb'), row('c', 'u1', 'cc')]);
    const again = live([row('a', 'u1', 'aa'), row('b', 'u2', 'bb'), row('c', 'u1', 'cc')]);
    expect(again).toBe(first);
    expect(live.diag.reused).toBe(1);
    expect(live.diag.rebuilt).toBe(1);
  });

  it('同じ数でも id が違えば数え直す', () => {
    const live = createLiveAggregateComments({ requireText: true });
    live([row('a', 'u1', 'aa'), row('b', 'u2', 'bb')]);
    const out = live([row('a', 'u1', 'aa'), row('x', 'u3', 'xx')]);
    expect(out.map((r) => r.userKey).sort()).toEqual(['u1', 'u3']);
    expect(live.diag.reused).toBe(0);
    expect(live.diag.rebuilt).toBe(2);
  });
});

describe('ギフトや加入だけの人(keepSupportOnly)', () => {
  const rows = [
    { id: '1', userId: 'u1', nickname: 'はな', text: 'こんにちは', capturedAt: 1, ytKind: 'text' },
    { id: '2', userId: 'u2', nickname: 'くにじゅう', text: 'ギフト', capturedAt: 2, ytKind: 'superchat' },
    { id: '3', userId: 'u1', nickname: 'はな', text: 'ギフト', capturedAt: 3, ytKind: 'superchat' }
  ];

  it('件数 0 で残り、コメントした人の件数には足さない', () => {
    const live = createLiveAggregateComments({ requireText: true, keepSupportOnly: true });
    live(rows.slice(0, 1));
    expect(live(rows).map((r) => [r.nickname, r.count])).toEqual([['くにじゅう', 0], ['はな', 1]]);
  });

  it('コメントした人の最後の発言は、ギフトの行では替わらない', () => {
    const last = (/** @type {any[]} */ list) => aggregateCommentsByUser(list, { requireText: true, keepSupportOnly: true }).find((r) => r.userKey === 'u1');
    expect(last(rows)).toMatchObject({ lastText: 'こんにちは', lastAt: 1, count: 1 });
    expect(last([rows[2], rows[0]])).toMatchObject({ lastText: 'こんにちは', lastAt: 1, count: 1 });
  });

  it('付けなければ、今までどおり入らない', () => {
    expect(aggregateCommentsByUser(rows, { requireText: true }).map((r) => r.nickname)).toEqual(['はな']);
  });
});

describe('名前だけで届いたギフト・広告の人', () => {
  it('内部の番号(gift:ななみ)を表に出さず、名前だけ出す', () => {
    expect(displayUserLabel('gift:ななみ', 'ななみ')).toBe('ななみ');
    expect(displayUserLabel('sup:wis', '')).toBe('wis');
    expect(shortUserKeyDisplay('gift:ななみ')).toBe('');
    expect(formatNicknameWithUidFallback('gift:ななみ', '')).toBe('ななみ');
    expect(displayUserLabel('5428353', '○●丸')).toBe('○●丸（5428353）');
  });
});

describe('aggregateCommentsByUser trackCharTotals: 累計字数は絵文字を見た目の1文字で数える', () => {
  it('★「草🌱」+「がんばれ👍🏻」= 7字（UTF-16 の .length だと 11字になっていた）', () => {
    const rows = aggregateCommentsByUser(
      [
        { userId: 'u1', nickname: 'あ', text: '草🌱', capturedAt: 1 },
        { userId: 'u1', nickname: 'あ', text: 'がんばれ👍🏻', capturedAt: 2 },
        { userId: 'u2', nickname: 'い', text: 'こんばんは', capturedAt: 3 }
      ],
      { requireText: true, trackCharTotals: true }
    );
    const byKey = Object.fromEntries(rows.map((r) => [r.userKey, r.totalChars]));
    expect(byKey).toEqual({ u1: 7, u2: 5 });
  });
});
