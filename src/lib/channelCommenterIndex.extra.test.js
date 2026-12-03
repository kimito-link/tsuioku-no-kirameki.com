import { describe, it, expect } from 'vitest';
import {
  applyCommentsToChannelIndex,
  peopleInChannelCommenterIndex,
  CHANNEL_COMMENTER_INDEX_CAP,
} from './channelCommenterIndex.js';

const OWNER = 'owner-test-1';

function row(overrides = {}) {
  return {
    userId: 'user-1',
    name: 'テストユーザー1',
    postedAtMs: 1000,
    ...overrides,
  };
}

describe('CHANNEL_COMMENTER_INDEX_CAP', () => {
  it('5000である', () => {
    expect(CHANNEL_COMMENTER_INDEX_CAP).toBe(5000);
  });
});

describe('applyCommentsToChannelIndex: 基本と新規登録', () => {
  it('prevがnullで新規の人を登録し、updatedAt/streamCount/peopleを持つバケットを作る', () => {
    const result = applyCommentsToChannelIndex(null, OWNER, [row()], 2000);
    expect(result).toEqual({
      [OWNER]: {
        updatedAt: 2000,
        streamCount: 0,
        people: {
          'user-1': { n: 'テストユーザー1', c: 1, t: 1000, f: 1000 },
        },
      },
    });
  });

  it('prevがundefinedでも新規登録できる', () => {
    const result = applyCommentsToChannelIndex(undefined, OWNER, [row()], 2000);
    expect(Object.keys(result[OWNER].people)).toEqual(['user-1']);
  });

  it('ownerId前後の空白は取り除かれてキーになる', () => {
    const result = applyCommentsToChannelIndex(null, '  owner-test-1  ', [row()], 2000);
    expect(Object.keys(result)).toEqual(['owner-test-1']);
  });

  it('全角文字と絵文字を含むownerIdとuserIdをそのままキーにする', () => {
    const result = applyCommentsToChannelIndex(
      null,
      'オーナー😀',
      [row({ userId: 'ユーザー🎉', name: '絵文字😀名前' })],
      2000,
    );
    expect(result['オーナー😀'].people['ユーザー🎉']).toEqual({
      n: '絵文字😀名前',
      c: 1,
      t: 1000,
      f: 1000,
    });
  });

  it('数値のownerIdは文字列化されるが、0は空文字扱いで無効になる', () => {
    const ok = applyCommentsToChannelIndex(null, 123, [row()], 2000);
    expect(Object.keys(ok)).toEqual(['123']);
    const ng = applyCommentsToChannelIndex(null, 0, [row()], 2000);
    expect(ng).toEqual({});
  });

  it('他のオーナーのバケットは保持され、参照も維持される', () => {
    const other = { updatedAt: 111, streamCount: 3, people: { 'user-9': { n: '別', c: 1, t: 10, f: 10 } } };
    const prev = { 'owner-other': other };
    const result = applyCommentsToChannelIndex(prev, OWNER, [row()], 2000);
    expect(result).not.toBe(prev);
    expect(result['owner-other']).toBe(other);
    expect(result[OWNER].people['user-1'].c).toBe(1);
  });

  it('prevが文字列・数値・真偽値のときは空の索引から始める', () => {
    for (const bad of ['bad', 123, true]) {
      const result = applyCommentsToChannelIndex(bad, OWNER, [row()], 2000);
      expect(result[OWNER].people['user-1'].c).toBe(1);
    }
  });

  it('初回登録で名前が無い場合はnが空文字になる', () => {
    const result = applyCommentsToChannelIndex(null, OWNER, [{ userId: 'user-1', postedAtMs: 1000 }], 2000);
    expect(result[OWNER].people['user-1']).toEqual({ n: '', c: 1, t: 1000, f: 1000 });
  });
});

describe('applyCommentsToChannelIndex: 無効なowner / comments / row', () => {
  it('ownerがnull/undefined/空文字/空白のみのときは空の索引を返し、人を登録しない', () => {
    for (const bad of [null, undefined, '', '   ', '\t\n']) {
      expect(applyCommentsToChannelIndex(null, bad, [row()], 2000)).toEqual({});
    }
  });

  it('ownerが無効なときはprevの浅いコピーを返し、中のバケット参照は維持される', () => {
    const bucket = { updatedAt: 5, people: {} };
    const prev = { [OWNER]: bucket };
    const result = applyCommentsToChannelIndex(prev, '', [row()], 2000);
    expect(result).not.toBe(prev);
    expect(result[OWNER]).toBe(bucket);
  });

  it('commentsが配列でない場合は変更なしとして空バケットを作る', () => {
    for (const bad of [null, undefined, 'text', 123, {}, true]) {
      const result = applyCommentsToChannelIndex(null, OWNER, bad, 2000);
      expect(result).toEqual({ [OWNER]: { updatedAt: 0, people: {} } });
    }
  });

  it('commentsが空配列の場合は変更なしとして空バケットを作る', () => {
    expect(applyCommentsToChannelIndex(null, OWNER, [], 2000)).toEqual({
      [OWNER]: { updatedAt: 0, people: {} },
    });
  });

  it('変更がない場合は既存バケットの参照をそのまま返す', () => {
    const bucket = { updatedAt: 777, streamCount: 2, people: { 'user-1': { n: '既存', c: 1, t: 10, f: 10 } } };
    const prev = { [OWNER]: bucket };
    const result = applyCommentsToChannelIndex(prev, OWNER, [], 9999);
    expect(result[OWNER]).toBe(bucket);
    expect(result[OWNER].updatedAt).toBe(777);
  });

  it('rowがnull/undefined/プリミティブ/配列のときはスキップされる', () => {
    const result = applyCommentsToChannelIndex(
      null,
      OWNER,
      [null, undefined, 'text', 42, true, [], row()],
      2000,
    );
    expect(Object.keys(result[OWNER].people)).toEqual(['user-1']);
  });

  it('userId等が欠けたrow、空・空白のidのrowはスキップされる', () => {
    const result = applyCommentsToChannelIndex(
      null,
      OWNER,
      [
        { name: 'idなし', postedAtMs: 1000 },
        { userId: '', name: '空', postedAtMs: 1000 },
        { userId: '   ', name: '空白', postedAtMs: 1000 },
        { userId: null, name: 'null', postedAtMs: 1000 },
      ],
      2000,
    );
    expect(result).toEqual({ [OWNER]: { updatedAt: 0, people: {} } });
  });

  it('owner本人と同じidのコメントはスキップされる', () => {
    const result = applyCommentsToChannelIndex(null, OWNER, [row({ userId: OWNER })], 2000);
    expect(result[OWNER].people).toEqual({});
  });

  it('channelIdが空白文字列のときはtruthyなのでuserIdへフォールバックしない', () => {
    const result = applyCommentsToChannelIndex(
      null,
      OWNER,
      [row({ channelId: '   ', userId: 'user-should-not-register' })],
      2000,
    );
    expect(result[OWNER].people).toEqual({});
  });
});

describe('applyCommentsToChannelIndex: id解決', () => {
  it('channelId > ytChannelId > userId の優先順位でidを取る', () => {
    const result = applyCommentsToChannelIndex(
      null,
      OWNER,
      [
        row({ channelId: 'chan-1', ytChannelId: 'yt-1', userId: 'user-a' }),
        row({ channelId: '', ytChannelId: 'yt-2', userId: 'user-b' }),
        row({ channelId: '', ytChannelId: '', userId: 'user-c' }),
      ],
      2000,
    );
    expect(Object.keys(result[OWNER].people).sort()).toEqual(['chan-1', 'user-c', 'yt-2']);
  });

  it('idの前後の空白は取り除かれる', () => {
    const result = applyCommentsToChannelIndex(null, OWNER, [row({ userId: '  user-trim  ' })], 2000);
    expect(Object.keys(result[OWNER].people)).toEqual(['user-trim']);
  });

  it('カスタムidFromRowが使われ、戻り値は文字列化とtrimをされる', () => {
    const result = applyCommentsToChannelIndex(null, OWNER, [{ anything: 1 }], 2000, {
      idFromRow: () => '  custom-42  ',
    });
    expect(Object.keys(result[OWNER].people)).toEqual(['custom-42']);
    const numeric = applyCommentsToChannelIndex(null, OWNER, [{ anything: 1 }], 2000, {
      idFromRow: () => 123,
    });
    expect(Object.keys(numeric[OWNER].people)).toEqual(['123']);
    const empty = applyCommentsToChannelIndex(null, OWNER, [{ anything: 1 }], 2000, {
      idFromRow: () => null,
    });
    expect(empty[OWNER].people).toEqual({});
  });

  it('カスタムisOwnerIdで弾かれたownerは登録されない', () => {
    const result = applyCommentsToChannelIndex(null, 'not-owner', [row()], 2000, {
      isOwnerId: (id) => id.startsWith('owner-'),
    });
    expect(result).toEqual({});
  });

  it('isPersonId未指定時はisOwnerIdがそのまま人の判定にも使われる', () => {
    const result = applyCommentsToChannelIndex(null, OWNER, [row()], 2000, {
      isOwnerId: (id) => id === OWNER,
    });
    expect(result[OWNER].people).toEqual({});
  });

  it('カスタムisPersonIdで特定の人だけを除外できる', () => {
    const result = applyCommentsToChannelIndex(
      null,
      OWNER,
      [row({ userId: 'blocked-1' }), row({ userId: 'user-2' })],
      2000,
      { isPersonId: (id) => id !== 'blocked-1' },
    );
    expect(Object.keys(result[OWNER].people)).toEqual(['user-2']);
  });
});

describe('applyCommentsToChannelIndex: 名前', () => {
  it('name > nickname > authorName の優先順位で名前を取る', () => {
    const result = applyCommentsToChannelIndex(
      null,
      OWNER,
      [
        row({ userId: 'u1', name: '名前1', nickname: 'ニック1', authorName: '著者1' }),
        row({ userId: 'u2', name: '', nickname: 'ニック2', authorName: '著者2' }),
        row({ userId: 'u3', name: '', nickname: '', authorName: '著者3' }),
      ],
      2000,
    );
    expect(result[OWNER].people.u1.n).toBe('名前1');
    expect(result[OWNER].people.u2.n).toBe('ニック2');
    expect(result[OWNER].people.u3.n).toBe('著者3');
  });

  it('連続する空白・タブ・改行・全角スペースは単一スペースに畳まれ、前後がtrimされる', () => {
    const result = applyCommentsToChannelIndex(
      null,
      OWNER,
      [row({ name: '  テスト　ユーザー\n\t名前  ' })],
      2000,
    );
    expect(result[OWNER].people['user-1'].n).toBe('テスト ユーザー 名前');
  });

  it('名前は40文字に切り詰められる（全角文字）', () => {
    const result = applyCommentsToChannelIndex(null, OWNER, [row({ name: 'あ'.repeat(41) })], 2000);
    expect(result[OWNER].people['user-1'].n).toBe('あ'.repeat(40));
  });

  it('名前は40文字に切り詰められる（巨大な入力）', () => {
    const result = applyCommentsToChannelIndex(null, OWNER, [row({ name: 'a'.repeat(10000) })], 2000);
    expect(result[OWNER].people['user-1'].n).toBe('a'.repeat(40));
  });

  it('絵文字の名前はUTF-16で40単位に切り詰められる（絵文字20個分）', () => {
    const result = applyCommentsToChannelIndex(null, OWNER, [row({ name: '😀'.repeat(25) })], 2000);
    expect(result[OWNER].people['user-1'].n).toBe('😀'.repeat(20));
    expect(result[OWNER].people['user-1'].n.length).toBe(40);
  });

  it('ちょうど40文字の名前はそのまま保持される', () => {
    const name = 'テスト'.repeat(13) + 'x';
    expect(name.length).toBe(40);
    const result = applyCommentsToChannelIndex(null, OWNER, [row({ name })], 2000);
    expect(result[OWNER].people['user-1'].n).toBe(name);
  });
});

describe('applyCommentsToChannelIndex: 時刻', () => {
  it('postedAtMsが0のときはrecordedAtへ、さらに無ければcapturedAtへフォールバックする', () => {
    const a = applyCommentsToChannelIndex(null, OWNER, [row({ postedAtMs: 0, recordedAt: 3000 })], 9000);
    expect(a[OWNER].people['user-1'].t).toBe(3000);
    const b = applyCommentsToChannelIndex(
      null,
      OWNER,
      [row({ postedAtMs: 0, recordedAt: 0, capturedAt: 4000 })],
      9000,
    );
    expect(b[OWNER].people['user-1'].t).toBe(4000);
  });

  it('時刻フィールドがすべて無ければnowMsが使われる', () => {
    const result = applyCommentsToChannelIndex(null, OWNER, [{ userId: 'user-1', name: 'x' }], 5555);
    expect(result[OWNER].people['user-1']).toEqual({ n: 'x', c: 1, t: 5555, f: 5555 });
  });

  it('nowMsも無ければtとfは0になる', () => {
    const result = applyCommentsToChannelIndex(null, OWNER, [{ userId: 'user-1', name: 'x' }]);
    expect(result[OWNER].people['user-1']).toEqual({ n: 'x', c: 1, t: 0, f: 0 });
    expect(result[OWNER].updatedAt).toBe(0);
  });

  it('ISO文字列の時刻はepoch msに変換される', () => {
    const result = applyCommentsToChannelIndex(
      null,
      OWNER,
      [row({ postedAtMs: '2026-01-01T00:00:00.000Z' })],
      2000,
    );
    expect(result[OWNER].people['user-1'].t).toBe(1767225600000);
  });

  it('数値文字列の時刻は数値として解釈される', () => {
    const result = applyCommentsToChannelIndex(null, OWNER, [row({ postedAtMs: '1700' })], 2000);
    expect(result[OWNER].people['user-1'].t).toBe(1700);
  });

  it('解釈できない時刻文字列は0になる', () => {
    const result = applyCommentsToChannelIndex(null, OWNER, [row({ postedAtMs: 'not-a-date' })], 0);
    expect(result[OWNER].people['user-1'].t).toBe(0);
    expect(result[OWNER].people['user-1'].f).toBe(0);
  });

  it('小数や巨大な時刻もそのまま保持される', () => {
    const a = applyCommentsToChannelIndex(null, OWNER, [row({ postedAtMs: 2000.5 })], 3000);
    expect(a[OWNER].people['user-1'].t).toBe(2000.5);
    const b = applyCommentsToChannelIndex(null, OWNER, [row({ postedAtMs: 9999999999999 })], 3000);
    expect(b[OWNER].people['user-1'].t).toBe(9999999999999);
  });
});

describe('applyCommentsToChannelIndex: 既存エントリの更新と重複', () => {
  it('同じ人の重複コメントはcを加算し、tは最大、fは最小を保持する', () => {
    const result = applyCommentsToChannelIndex(
      null,
      OWNER,
      [
        row({ postedAtMs: 1000, name: '最初' }),
        row({ postedAtMs: 500, name: '二回目' }),
        row({ postedAtMs: 1500, name: '' }),
      ],
      2000,
    );
    expect(result[OWNER].people['user-1']).toEqual({ n: '二回目', c: 3, t: 1500, f: 500 });
  });

  it('既存エントリを更新し、未知のフィールドは保持され、空の名前では上書きしない', () => {
    const prev = {
      [OWNER]: {
        updatedAt: 111,
        streamCount: 7,
        people: {
          'user-1': { n: '前の名前', c: 2, t: 1000, f: 900, g: 1, a: 100, s: 'stream-old', lv: 1, extra: 'keep' },
        },
      },
    };
    const result = applyCommentsToChannelIndex(
      prev,
      OWNER,
      [row({ postedAtMs: 800, name: '', isGift: true, amountJpy: 50 })],
      2000,
      { streamId: 'stream-new' },
    );
    expect(result[OWNER]).toEqual({
      updatedAt: 2000,
      streamCount: 7,
      people: {
        'user-1': { n: '前の名前', c: 3, t: 1000, f: 800, g: 2, a: 150, s: 'stream-new', lv: 2, extra: 'keep' },
      },
    });
  });

  it('非空の名前は既存の名前を上書きする', () => {
    const prev = { [OWNER]: { updatedAt: 0, people: { 'user-1': { n: '旧名', c: 1, t: 100, f: 100 } } } };
    const result = applyCommentsToChannelIndex(prev, OWNER, [row({ name: '新名', postedAtMs: 200 })], 300);
    expect(result[OWNER].people['user-1'].n).toBe('新名');
  });

  it('既存のtより古い時刻ではtは下がらず、fより新しい時刻ではfは変わらない', () => {
    const prev = { [OWNER]: { updatedAt: 0, people: { 'user-1': { n: 'x', c: 1, t: 1000, f: 900 } } } };
    const result = applyCommentsToChannelIndex(prev, OWNER, [row({ postedAtMs: 950 })], 2000);
    expect(result[OWNER].people['user-1'].t).toBe(1000);
    expect(result[OWNER].people['user-1'].f).toBe(900);
  });

  it('既存エントリにfが無い場合は正の時刻でfが補われる', () => {
    const prev = { [OWNER]: { updatedAt: 0, people: { 'user-1': { n: 'x', c: 1, t: 1000 } } } };
    const result = applyCommentsToChannelIndex(prev, OWNER, [row({ postedAtMs: 500 })], 2000);
    expect(result[OWNER].people['user-1'].f).toBe(500);
    expect(result[OWNER].people['user-1'].t).toBe(1000);
  });

  it('既存エントリのcが数値でない場合は0として加算される', () => {
    const prev = { [OWNER]: { updatedAt: 0, people: { 'user-1': { n: 'x', c: 'abc', t: 100, f: 100 } } } };
    const result = applyCommentsToChannelIndex(prev, OWNER, [row({ postedAtMs: 100 })], 2000);
    expect(result[OWNER].people['user-1'].c).toBe(1);
  });

  it('同じ人を100回重複させるとcは100になる', () => {
    const comments = Array.from({ length: 100 }, (_, i) => row({ postedAtMs: 1000 + i }));
    const result = applyCommentsToChannelIndex(null, OWNER, comments, 5000);
    expect(result[OWNER].people['user-1'].c).toBe(100);
    expect(result[OWNER].people['user-1'].t).toBe(1099);
    expect(result[OWNER].people['user-1'].f).toBe(1000);
  });

  it('変更時はupdatedAtにnowMsが使われ、nowMsが無効なら既存updatedAtへフォールバックする', () => {
    const prev = { [OWNER]: { updatedAt: 4321, people: {} } };
    const a = applyCommentsToChannelIndex(prev, OWNER, [row()], 0);
    expect(a[OWNER].updatedAt).toBe(4321);
    const b = applyCommentsToChannelIndex(prev, OWNER, [row()], '2026-01-01T00:00:00.000Z');
    expect(b[OWNER].updatedAt).toBe(1767225600000);
  });

  it('変更時はstreamCountが保持され、数値化できない場合は0になる', () => {
    const a = applyCommentsToChannelIndex(
      { [OWNER]: { updatedAt: 0, streamCount: '4', people: {} } },
      OWNER,
      [row()],
      2000,
    );
    expect(a[OWNER].streamCount).toBe(4);
    const b = applyCommentsToChannelIndex(
      { [OWNER]: { updatedAt: 0, streamCount: 'abc', people: {} } },
      OWNER,
      [row()],
      2000,
    );
    expect(b[OWNER].streamCount).toBe(0);
  });

  it('prevBucketのpeopleがオブジェクトでない場合は空として扱う', () => {
    const prev = { [OWNER]: { updatedAt: 100, streamCount: 1, people: 'broken' } };
    const result = applyCommentsToChannelIndex(prev, OWNER, [row()], 2000);
    expect(result[OWNER].people).toEqual({ 'user-1': { n: 'テストユーザー1', c: 1, t: 1000, f: 1000 } });
    expect(result[OWNER].streamCount).toBe(1);
  });
});

describe('applyCommentsToChannelIndex: ギフトと金額', () => {
  it('isGift / gift非null / kindの大文字小文字をギフトとして数える', () => {
    const result = applyCommentsToChannelIndex(
      null,
      OWNER,
      [
        row({ userId: 'u1', isGift: true }),
        row({ userId: 'u2', gift: 0 }),
        row({ userId: 'u3', kind: 'SUPERCHAT' }),
        row({ userId: 'u4', kind: 'Gift' }),
        row({ userId: 'u5', kind: 'superthanks' }),
        row({ userId: 'u6', kind: 'message', isGift: false, gift: null }),
        row({ userId: 'u7' }),
      ],
      2000,
    );
    const people = result[OWNER].people;
    expect(people.u1.g).toBe(1);
    expect(people.u2.g).toBe(1);
    expect(people.u3.g).toBe(1);
    expect(people.u4.g).toBe(1);
    expect(people.u5.g).toBe(1);
    expect(people.u6.g).toBeUndefined();
    expect(people.u7.g).toBeUndefined();
  });

  it('amountJpyは正の値のみ・小数切り捨てで記録される', () => {
    const result = applyCommentsToChannelIndex(
      null,
      OWNER,
      [
        row({ userId: 'u1', amountJpy: 1500.9 }),
        row({ userId: 'u2', amountJpy: 0 }),
        row({ userId: 'u3', amountJpy: -100 }),
        row({ userId: 'u4', amountJpy: 'abc' }),
        row({ userId: 'u5', amountJpy: 1000000000 }),
      ],
      2000,
    );
    const people = result[OWNER].people;
    expect(people.u1.a).toBe(1500);
    expect(people.u2.a).toBeUndefined();
    expect(people.u3.a).toBeUndefined();
    expect(people.u4.a).toBeUndefined();
    expect(people.u5.a).toBe(1000000000);
  });

  it('amountJpyが使えない場合はcurrency=JPYのamountへフォールバックし、それ以外は無視する', () => {
    const result = applyCommentsToChannelIndex(
      null,
      OWNER,
      [
        row({ userId: 'u1', amountJpy: 0, currency: ' jpy ', amount: '250.7' }),
        row({ userId: 'u2', currency: 'JPY', amount: 300 }),
        row({ userId: 'u3', currency: 'USD', amount: 300 }),
        row({ userId: 'u4', currency: 'JPY', amount: 0 }),
        row({ userId: 'u5', currency: 'JPY', amount: -50 }),
      ],
      2000,
    );
    const people = result[OWNER].people;
    expect(people.u1.a).toBe(250);
    expect(people.u2.a).toBe(300);
    expect(people.u3.a).toBeUndefined();
    expect(people.u4.a).toBeUndefined();
    expect(people.u5.a).toBeUndefined();
  });

  it('金額は既存エントリへ加算され、金額なしのコメントでは保持される', () => {
    const prev = { [OWNER]: { updatedAt: 0, people: { 'user-1': { n: 'x', c: 1, t: 100, f: 100, a: 100 } } } };
    const a = applyCommentsToChannelIndex(prev, OWNER, [row({ amountJpy: 50, postedAtMs: 200 })], 300);
    expect(a[OWNER].people['user-1'].a).toBe(150);
    const b = applyCommentsToChannelIndex(prev, OWNER, [row({ postedAtMs: 200 })], 300);
    expect(b[OWNER].people['user-1'].a).toBe(100);
  });
});

describe('applyCommentsToChannelIndex: streamId / contentKind', () => {
  it('streamIdがある新規登録はliveでlv、videoでvvが付き、sにstreamIdが入る', () => {
    const live = applyCommentsToChannelIndex(null, OWNER, [row()], 2000, { streamId: 'stream-1' });
    expect(live[OWNER].people['user-1']).toEqual({
      n: 'テストユーザー1', c: 1, t: 1000, f: 1000, s: 'stream-1', lv: 1,
    });
    const video = applyCommentsToChannelIndex(null, OWNER, [row()], 2000, {
      streamId: 'video-1',
      contentKind: 'video',
    });
    expect(video[OWNER].people['user-1']).toEqual({
      n: 'テストユーザー1', c: 1, t: 1000, f: 1000, s: 'video-1', vv: 1,
    });
  });

  it('streamIdの前後の空白は取り除かれ、空の場合はs/lv/vvが付かない', () => {
    const trimmed = applyCommentsToChannelIndex(null, OWNER, [row()], 2000, { streamId: '  stream-9  ' });
    expect(trimmed[OWNER].people['user-1'].s).toBe('stream-9');
    const empty = applyCommentsToChannelIndex(null, OWNER, [row()], 2000, { streamId: '   ' });
    expect(empty[OWNER].people['user-1']).toEqual({ n: 'テストユーザー1', c: 1, t: 1000, f: 1000 });
  });

  it("contentKindが'veideo'以外（大文字含む）はlive扱いになる", () => {
    const result = applyCommentsToChannelIndex(null, OWNER, [row()], 2000, {
      streamId: 'stream-1',
      contentKind: 'VIDEO',
    });
    expect(result[OWNER].people['user-1'].lv).toBe(1);
    expect(result[OWNER].people['user-1'].vv).toBeUndefined();
  });

  it('同じstreamIdではlvは増えず、別のstreamIdで増えてsが更新される', () => {
    const prev = {
      [OWNER]: {
        updatedAt: 0,
        people: { 'user-1': { n: 'x', c: 1, t: 100, f: 100, s: 'stream-1', lv: 1 } },
      },
    };
    const same = applyCommentsToChannelIndex(prev, OWNER, [row({ postedAtMs: 200 })], 300, { streamId: 'stream-1' });
    expect(same[OWNER].people['user-1'].lv).toBe(1);
    expect(same[OWNER].people['user-1'].s).toBe('stream-1');
    const diff = applyCommentsToChannelIndex(prev, OWNER, [row({ postedAtMs: 200 })], 300, { streamId: 'stream-2' });
    expect(diff[OWNER].people['user-1'].lv).toBe(2);
    expect(diff[OWNER].people['user-1'].s).toBe('stream-2');
    const video = applyCommentsToChannelIndex(prev, OWNER, [row({ postedAtMs: 200 })], 300, {
      streamId: 'video-2',
      contentKind: 'video',
    });
    expect(video[OWNER].people['user-1'].vv).toBe(1);
    expect(video[OWNER].people['user-1'].lv).toBe(1);
  });

  it('streamIdなしの更新では既存のs/lvは保持される', () => {
    const prev = {
      [OWNER]: {
        updatedAt: 0,
        people: { 'user-1': { n: 'x', c: 1, t: 100, f: 100, s: 'stream-1', lv: 3 } },
      },
    };
    const result = applyCommentsToChannelIndex(prev, OWNER, [row({ postedAtMs: 200 })], 300);
    expect(result[OWNER].people['user-1'].s).toBe('stream-1');
    expect(result[OWNER].people['user-1'].lv).toBe(3);
  });
});

describe('applyCommentsToChannelIndex: 入力を書き換えない', () => {
  it('prevとcommentsと各rowの内容を変更しない', () => {
    const prev = {
      [OWNER]: {
        updatedAt: 111,
        streamCount: 1,
        people: { 'user-1': { n: '既存', c: 1, t: 100, f: 100 } },
      },
      'owner-other': { updatedAt: 1, people: {} },
    };
    const comments = [row({ postedAtMs: 200 }), row({ userId: 'user-2', postedAtMs: 300 })];
    const prevSnapshot = JSON.parse(JSON.stringify(prev));
    const commentsSnapshot = JSON.parse(JSON.stringify(comments));
    const result = applyCommentsToChannelIndex(prev, OWNER, comments, 400, { streamId: 'stream-1' });
    expect(prev).toEqual(prevSnapshot);
    expect(comments).toEqual(commentsSnapshot);
    expect(result[OWNER].people['user-1']).not.toBe(prev[OWNER].people['user-1']);
    expect(result[OWNER]).not.toBe(prev[OWNER]);
  });

  it('凍結されたprevでも更新でき、元のエントリは変わらない', () => {
    const entry = Object.freeze({ n: '既存', c: 1, t: 100, f: 100 });
    const people = Object.freeze({ 'user-1': entry });
    const bucket = Object.freeze({ updatedAt: 0, streamCount: 0, people });
    const prev = Object.freeze({ [OWNER]: bucket });
    const result = applyCommentsToChannelIndex(prev, OWNER, [row({ postedAtMs: 200 })], 300);
    expect(result[OWNER].people['user-1'].c).toBe(2);
    expect(entry.c).toBe(1);
  });
});

describe('applyCommentsToChannelIndex: CAP', () => {
  it('カスタムcapちょうどの人数は全員保持される', () => {
    const comments = [
      row({ userId: 'u1', postedAtMs: 1000 }),
      row({ userId: 'u2', postedAtMs: 2000 }),
    ];
    const result = applyCommentsToChannelIndex(null, OWNER, comments, 3000, { cap: 2 });
    expect(Object.keys(result[OWNER].people).sort()).toEqual(['u1', 'u2']);
  });

  it('カスタムcapを超えるとtが最も古い人から削除される', () => {
    const comments = [
      row({ userId: 'u-old', postedAtMs: 1000 }),
      row({ userId: 'u-mid', postedAtMs: 2000 }),
      row({ userId: 'u-new', postedAtMs: 3000 }),
    ];
    const result = applyCommentsToChannelIndex(null, OWNER, comments, 4000, { cap: 2 });
    expect(Object.keys(result[OWNER].people).sort()).toEqual(['u-mid', 'u-new']);
  });

  it('capは既存の人も含めて数え、既存の古い人が新規より先に削除される', () => {
    const prev = {
      [OWNER]: {
        updatedAt: 0,
        people: {
          'u-very-old': { n: 'x', c: 1, t: 10, f: 10 },
          'u-old': { n: 'x', c: 1, t: 20, f: 20 },
        },
      },
    };
    const result = applyCommentsToChannelIndex(prev, OWNER, [row({ userId: 'u-new', postedAtMs: 3000 })], 4000, { cap: 2 });
    expect(Object.keys(result[OWNER].people).sort()).toEqual(['u-new', 'u-old']);
  });

  it('tが無い・0の人は最も古いものとして削除対象になる', () => {
    const prev = {
      [OWNER]: {
        updatedAt: 0,
        people: {
          'u-no-time': { n: 'x', c: 1, t: 0, f: 0 },
          'u-timed': { n: 'x', c: 1, t: 5000, f: 5000 },
        },
      },
    };
    const result = applyCommentsToChannelIndex(prev, OWNER, [row({ userId: 'u-new', postedAtMs: 6000 })], 7000, { cap: 2 });
    expect(Object.keys(result[OWNER].people).sort()).toEqual(['u-new', 'u-timed']);
  });

  it('capの小数は切り捨てられ、文字列のcapも数値化される', () => {
    const comments = [
      row({ userId: 'u1', postedAtMs: 1000 }),
      row({ userId: 'u2', postedAtMs: 2000 }),
      row({ userId: 'u3', postedAtMs: 3000 }),
    ];
    const fractional = applyCommentsToChannelIndex(null, OWNER, comments, 4000, { cap: 2.9 });
    expect(Object.keys(fractional[OWNER].people)).toHaveLength(2);
    const stringCap = applyCommentsToChannelIndex(null, OWNER, comments, 4000, { cap: '2' });
    expect(Object.keys(stringCap[OWNER].people)).toHaveLength(2);
  });

  it('capが0・負数・NaN・Infinityの場合は既定の5000が使われて少数では削除されない', () => {
    const comments = [
      row({ userId: 'u1', postedAtMs: 1000 }),
      row({ userId: 'u2', postedAtMs: 2000 }),
      row({ userId: 'u3', postedAtMs: 3000 }),
    ];
    for (const cap of [0, -1, NaN, Infinity, 'abc', null, undefined]) {
      const result = applyCommentsToChannelIndex(null, OWNER, comments, 4000, { cap });
      expect(Object.keys(result[OWNER].people)).toHaveLength(3);
    }
  });

  it('既定CAPちょうど5000人は全員保持される', () => {
    const comments = Array.from({ length: CHANNEL_COMMENTER_INDEX_CAP }, (_, i) =>
      row({ userId: `user-${String(i).padStart(4, '0')}`, postedAtMs: 10000 + i }),
    );
    const result = applyCommentsToChannelIndex(null, OWNER, comments, 99999);
    const people = result[OWNER].people;
    expect(Object.keys(people)).toHaveLength(5000);
    expect(people['user-0000']).toBeDefined();
    expect(people['user-4999']).toBeDefined();
  });

  it('既定CAPを1人超えると最も古い1人だけが削除される', () => {
    const comments = Array.from({ length: CHANNEL_COMMENTER_INDEX_CAP + 1 }, (_, i) =>
      row({ userId: `user-${String(i).padStart(4, '0')}`, postedAtMs: 10000 + i }),
    );
    const result = applyCommentsToChannelIndex(null, OWNER, comments, 99999);
    const people = result[OWNER].people;
    expect(Object.keys(people)).toHaveLength(5000);
    expect(people['user-0000']).toBeUndefined();
    expect(people['user-0001']).toBeDefined();
    expect(people['user-5000']).toBeDefined();
  });
});

describe('peopleInChannelCommenterIndex', () => {
  it('対象オーナーのpeopleオブジェクトをそのまま（同じ参照で）返す', () => {
    const people = { 'user-1': { n: 'x', c: 1, t: 100, f: 100 } };
    const index = { [OWNER]: { updatedAt: 1, people } };
    expect(peopleInChannelCommenterIndex(index, OWNER)).toBe(people);
  });

  it('ownerId前後の空白は取り除かれる', () => {
    const people = { 'user-1': { n: 'x', c: 1, t: 100, f: 100 } };
    const index = { [OWNER]: { updatedAt: 1, people } };
    expect(peopleInChannelCommenterIndex(index, '  owner-test-1  ')).toBe(people);
  });

  it('indexがnull/undefined/オブジェクトでない場合は空オブジェクトを返す', () => {
    for (const bad of [null, undefined, 'text', 123, true]) {
      expect(peopleInChannelCommenterIndex(bad, OWNER)).toEqual({});
    }
  });

  it('オーナーが存在しない・空文字の場合は空オブジェクトを返す', () => {
    const index = { [OWNER]: { updatedAt: 1, people: { 'user-1': { n: 'x', c: 1, t: 1, f: 1 } } } };
    expect(peopleInChannelCommenterIndex(index, 'owner-missing')).toEqual({});
    expect(peopleInChannelCommenterIndex(index, '')).toEqual({});
    expect(peopleInChannelCommenterIndex(index, '   ')).toEqual({});
    expect(peopleInChannelCommenterIndex(index, null)).toEqual({});
    expect(peopleInChannelCommenterIndex(index, undefined)).toEqual({});
  });

  it('バケットやpeopleがオブジェクトでない場合は空オブジェクトを返す', () => {
    expect(peopleInChannelCommenterIndex({ [OWNER]: 'broken' }, OWNER)).toEqual({});
    expect(peopleInChannelCommenterIndex({ [OWNER]: null }, OWNER)).toEqual({});
    expect(peopleInChannelCommenterIndex({ [OWNER]: { people: 'broken' } }, OWNER)).toEqual({});
    expect(peopleInChannelCommenterIndex({ [OWNER]: { people: null } }, OWNER)).toEqual({});
    expect(peopleInChannelCommenterIndex({ [OWNER]: {} }, OWNER)).toEqual({});
  });

  it('空のpeopleはそのまま返し、存在しない場合は毎回新しい空オブジェクトになる', () => {
    const people = {};
    const index = { [OWNER]: { updatedAt: 1, people } };
    expect(peopleInChannelCommenterIndex(index, OWNER)).toBe(people);
    const a = peopleInChannelCommenterIndex(null, OWNER);
    const b = peopleInChannelCommenterIndex(null, OWNER);
    expect(a).toEqual({});
    expect(a).not.toBe(b);
  });

  it('applyCommentsToChannelIndexの結果からpeopleを取り出せる', () => {
    const index = applyCommentsToChannelIndex(null, OWNER, [row()], 2000);
    expect(peopleInChannelCommenterIndex(index, OWNER)).toEqual({
      'user-1': { n: 'テストユーザー1', c: 1, t: 1000, f: 1000 },
    });
    expect(peopleInChannelCommenterIndex(index, 'owner-other')).toEqual({});
  });
});