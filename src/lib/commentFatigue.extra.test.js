import { describe, it, expect } from 'vitest';
import { computeCommentFatigue } from './commentFatigue.js';

const c = (userId, capturedAt) => ({ userId, capturedAt });
const emptyBucket = { minute: 0, activeUsers: 0, comments: 0, perUser: 0, retentionPct: 0 };

describe('computeCommentFatigue - 基本と例示ケース', () => {
  it('仕様の例: 失速判定と tenureBuckets が一致する', () => {
    const r = computeCommentFatigue(
      [
        c('a', 60000),
        c('a', 70000),
        c('a', 80000),
        c('a', 200000),
        c('b', 60000),
        c('', 60000),
        c('h', 60000),
        c('h', 70000),
        c('h', 80000),
      ],
      { broadcasterUserId: 'h', maxTenureMin: 5 },
    );
    expect(r.trackedUsers).toBe(2);
    expect(r.multiCommenterCount).toBe(1);
    expect(r.analyzedCount).toBe(1);
    expect(r.slowedCount).toBe(1);
    expect(r.slowedPct).toBe(100);
    expect(r.medianSlowdownRatio).toBe(12);
    expect(r.startUsers).toBe(2);
    expect(r.tenureBuckets).toEqual([
      { minute: 0, activeUsers: 2, comments: 4, perUser: 2, retentionPct: 100 },
      { minute: 1, activeUsers: 0, comments: 0, perUser: 0, retentionPct: 0 },
      { minute: 2, activeUsers: 1, comments: 1, perUser: 1, retentionPct: 50 },
    ]);
  });

  it('仕様の例: 比 1.05 は slowThreshold 1.1 で失速しない', () => {
    const r = computeCommentFatigue(
      [c('a', 1000), c('a', 2000), c('a', 3000), c('a', 4000), c('a', 5100)],
      { slowThreshold: 1.1 },
    );
    expect(r.analyzedCount).toBe(1);
    expect(r.slowedCount).toBe(0);
    expect(r.slowedPct).toBe(0);
    expect(r.medianSlowdownRatio).toBe(1.05);
  });

  it('仕様の例: 同時刻3件だけの人は analyzedCount に入らない', () => {
    const r = computeCommentFatigue([c('a', 5000), c('a', 5000), c('a', 5000)]);
    expect(r.trackedUsers).toBe(1);
    expect(r.multiCommenterCount).toBe(1);
    expect(r.analyzedCount).toBe(0);
    expect(r.slowedCount).toBe(0);
    expect(r.medianSlowdownRatio).toBe(0);
  });

  it('仕様の例: comments が null なら全部 0 でバケツは minute 0 の1本', () => {
    const r = computeCommentFatigue(null);
    expect(r).toEqual({
      trackedUsers: 0,
      multiCommenterCount: 0,
      analyzedCount: 0,
      slowedCount: 0,
      slowedPct: 0,
      medianSlowdownRatio: 0,
      startUsers: 0,
      tenureBuckets: [emptyBucket],
    });
  });

  it('comments が undefined / 空配列 / 非配列でも空レポートになる', () => {
    for (const input of [undefined, [], {}, 'text', 123, true]) {
      const r = computeCommentFatigue(input);
      expect(r.trackedUsers).toBe(0);
      expect(r.multiCommenterCount).toBe(0);
      expect(r.analyzedCount).toBe(0);
      expect(r.tenureBuckets).toEqual([emptyBucket]);
    }
  });

  it('opts 省略 / undefined / 空オブジェクトでも既定値で動く', () => {
    const rows = [c('u1', 1000), c('u1', 2000), c('u1', 4000)];
    for (const opts of [undefined, {}]) {
      const r = computeCommentFatigue(rows, opts);
      expect(r.medianSlowdownRatio).toBe(2);
      expect(r.slowedCount).toBe(1);
    }
    const r2 = computeCommentFatigue(rows);
    expect(r2.medianSlowdownRatio).toBe(2);
  });

  it('入力順がバラバラでも user ごとに時刻昇順で処理する', () => {
    const r = computeCommentFatigue([
      c('u1', 4000),
      c('u1', 1000),
      c('u1', 2000),
    ]);
    // gaps は 1000, 2000
    expect(r.medianSlowdownRatio).toBe(2);
    expect(r.tenureBuckets[0]).toEqual({
      minute: 0, activeUsers: 1, comments: 3, perUser: 3, retentionPct: 100,
    });
  });

  it('入力配列や行オブジェクトを変更しない', () => {
    const rows = [c('u1', 3000), c('u1', 1000), c('u1', 2000)];
    const snapshot = rows.map((x) => ({ ...x }));
    computeCommentFatigue(rows);
    expect(rows).toEqual(snapshot);
  });
});

describe('computeCommentFatigue - 行の絞り込み', () => {
  it('userId が空 / 空白のみ / null / undefined / 欠落の行は捨てる', () => {
    const r = computeCommentFatigue([
      c('', 1000),
      c('   ', 1000),
      c(null, 1000),
      c(undefined, 1000),
      { capturedAt: 1000 },
      c('ok', 1000),
    ]);
    expect(r.trackedUsers).toBe(1);
    expect(r.startUsers).toBe(1);
  });

  it('userId は trim され、前後の空白違いは同一人物になる', () => {
    const r = computeCommentFatigue([
      c('  user-a  ', 1000),
      c('user-a', 2000),
      c('\tuser-a\n', 4000),
    ]);
    expect(r.trackedUsers).toBe(1);
    expect(r.multiCommenterCount).toBe(1);
    expect(r.medianSlowdownRatio).toBe(2);
  });

  it('全角スペースで囲まれた userId も trim される', () => {
    const r = computeCommentFatigue([
      c('　user-z　', 1000),
      c('user-z', 2000),
      c('user-z', 3000),
    ]);
    expect(r.trackedUsers).toBe(1);
    expect(r.multiCommenterCount).toBe(1);
  });

  it('broadcasterUserId と同じ人は除外され、broadcaster 側も trim される', () => {
    const r = computeCommentFatigue(
      [c('host', 1000), c('host', 2000), c('host', 3000), c('guest', 1000)],
      { broadcasterUserId: '  host  ' },
    );
    expect(r.trackedUsers).toBe(1);
    expect(r.startUsers).toBe(1);
  });

  it('broadcasterUserId が空文字なら誰も除外しない', () => {
    const r = computeCommentFatigue([c('a', 1000), c('b', 1000)], { broadcasterUserId: '' });
    expect(r.trackedUsers).toBe(2);
  });

  it('capturedAt が 0 / 負 / NaN / Infinity / 非数値の行は捨てる', () => {
    const r = computeCommentFatigue([
      c('u1', 0),
      c('u1', -1000),
      c('u1', NaN),
      c('u1', Infinity),
      c('u1', -Infinity),
      c('u1', 'abc'),
      c('u1', null),
      c('u1', undefined),
      c('u1', ''),
      c('u1', 1000),
    ]);
    expect(r.trackedUsers).toBe(1);
    expect(r.tenureBuckets[0].comments).toBe(1);
  });

  it('capturedAt の数値文字列は数値として採用される', () => {
    const r = computeCommentFatigue([c('u1', '1000'), c('u1', '2000'), c('u1', '4000')]);
    expect(r.trackedUsers).toBe(1);
    expect(r.medianSlowdownRatio).toBe(2);
  });

  it('capturedAt の全角数字文字列は NaN として捨てられる', () => {
    const r = computeCommentFatigue([c('u1', '１０００'), c('u2', 1000)]);
    expect(r.trackedUsers).toBe(1);
    expect(r.tenureBuckets[0].comments).toBe(1);
  });

  it('null / undefined / プリミティブな行は無視される', () => {
    const r = computeCommentFatigue([null, undefined, 42, 'row', true, c('u1', 1000)]);
    expect(r.trackedUsers).toBe(1);
  });

  it('userId が数値 123 の行は文字列 "123" として追跡される', () => {
    const r = computeCommentFatigue([c(123, 1000), c('123', 2000), c(123, 4000)]);
    expect(r.trackedUsers).toBe(1);
    expect(r.medianSlowdownRatio).toBe(2);
  });

  it('userId が 0 の行は空として捨てられる', () => {
    const r = computeCommentFatigue([c(0, 1000), c('u1', 1000)]);
    expect(r.trackedUsers).toBe(1);
  });

  it('全角 userId と半角 userId は別人として扱われる', () => {
    const r = computeCommentFatigue([c('Ａ', 1000), c('A', 1000), c('あ', 1000)]);
    expect(r.trackedUsers).toBe(3);
  });

  it('絵文字を含む userId はそのまま識別子になる', () => {
    const r = computeCommentFatigue([
      c('😀-user', 1000),
      c('😀-user', 2000),
      c('😀-user', 4000),
      c('🎉-user', 1000),
    ]);
    expect(r.trackedUsers).toBe(2);
    expect(r.multiCommenterCount).toBe(1);
    expect(r.medianSlowdownRatio).toBe(2);
  });
});

describe('computeCommentFatigue - minComments', () => {
  const three = [c('u1', 1000), c('u1', 2000), c('u1', 3000)];
  const four = [...three, c('u1', 4000)];

  it('既定は 3 件から multiCommenter になる', () => {
    expect(computeCommentFatigue(three).multiCommenterCount).toBe(1);
    expect(computeCommentFatigue(three.slice(0, 2)).multiCommenterCount).toBe(0);
  });

  it('minComments 2 を渡しても 3 に切り上げられる（採用されない）', () => {
    const r = computeCommentFatigue(three.slice(0, 2), { minComments: 2 });
    expect(r.multiCommenterCount).toBe(0);
  });

  it('minComments 4 のとき 3 件は数えず 4 件は数える', () => {
    expect(computeCommentFatigue(three, { minComments: 4 }).multiCommenterCount).toBe(0);
    expect(computeCommentFatigue(four, { minComments: 4 }).multiCommenterCount).toBe(1);
  });

  it('minComments 4.9 は floor で 4 として採用される', () => {
    expect(computeCommentFatigue(four, { minComments: 4.9 }).multiCommenterCount).toBe(1);
    expect(computeCommentFatigue(three, { minComments: 4.9 }).multiCommenterCount).toBe(0);
  });

  it('minComments が NaN / Infinity / 文字列 / 0 / 負なら既定 3', () => {
    for (const v of [NaN, Infinity, -Infinity, '5', 0, -3, null]) {
      expect(computeCommentFatigue(three, { minComments: v }).multiCommenterCount).toBe(1);
      expect(computeCommentFatigue(three.slice(0, 2), { minComments: v }).multiCommenterCount).toBe(0);
    }
  });

  it('minComments を大きくしても analyzedCount は 3 件基準のまま', () => {
    const rows = [c('u1', 1000), c('u1', 2000), c('u1', 4000)];
    const r = computeCommentFatigue(rows, { minComments: 10 });
    expect(r.multiCommenterCount).toBe(0);
    expect(r.analyzedCount).toBe(1);
    expect(r.medianSlowdownRatio).toBe(2);
  });
});

describe('computeCommentFatigue - ペース鈍化の計算', () => {
  it('2件だけの人は analyzed にならない', () => {
    const r = computeCommentFatigue([c('u1', 1000), c('u1', 9000)]);
    expect(r.analyzedCount).toBe(0);
    expect(r.medianSlowdownRatio).toBe(0);
  });

  it('3件: 比は gap2 / gap1', () => {
    const r = computeCommentFatigue([c('u1', 1000), c('u1', 3000), c('u1', 4000)]);
    expect(r.medianSlowdownRatio).toBe(0.5);
    expect(r.slowedCount).toBe(0);
  });

  it('比が既定 slowThreshold 1.2 ちょうどなら slowed になる', () => {
    const r = computeCommentFatigue([c('u1', 1000), c('u1', 2000), c('u1', 3200)]);
    expect(r.medianSlowdownRatio).toBe(1.2);
    expect(r.slowedCount).toBe(1);
    expect(r.slowedPct).toBe(100);
  });

  it('比 1.19 は既定閾値では slowed にならない', () => {
    const r = computeCommentFatigue([c('u1', 1000), c('u1', 2000), c('u1', 3190)]);
    expect(r.medianSlowdownRatio).toBe(1.19);
    expect(r.slowedCount).toBe(0);
  });

  it('gap 数が奇数のとき中央の1本は前半・後半どちらからも除外される', () => {
    // gaps: 10000, 10000, 120000 -> 中央の 10000 を使わない
    const r = computeCommentFatigue([
      c('u1', 60000), c('u1', 70000), c('u1', 80000), c('u1', 200000),
    ]);
    expect(r.medianSlowdownRatio).toBe(12);
  });

  it('前半・後半はそれぞれソートして中央値を取る', () => {
    // gaps: 3000, 1000, 2000(中央・除外), 5000, 4000
    // 前半 [3000,1000] 中央値 2000 / 後半 [5000,4000] 中央値 4500 -> 2.25
    const r = computeCommentFatigue([
      c('u1', 100000), c('u1', 103000), c('u1', 104000),
      c('u1', 106000), c('u1', 111000), c('u1', 115000),
    ]);
    expect(r.medianSlowdownRatio).toBe(2.25);
    expect(r.slowedCount).toBe(1);
  });

  it('前半中央値が 0 の人は後半が大きくても analyzed にならない', () => {
    const r = computeCommentFatigue([
      c('u1', 5000), c('u1', 5000), c('u1', 5000), c('u1', 99999),
    ]);
    expect(r.multiCommenterCount).toBe(1);
    expect(r.analyzedCount).toBe(0);
  });

  it('後半中央値が 0 なら比は 0 で analyzed には入る', () => {
    const r = computeCommentFatigue([
      c('u1', 1000), c('u1', 3000), c('u1', 3000), c('u1', 3000),
    ]);
    // gaps: 2000, 0, 0 -> half 1, 前半 2000, 後半 0
    expect(r.analyzedCount).toBe(1);
    expect(r.medianSlowdownRatio).toBe(0);
    expect(r.slowedCount).toBe(0);
  });

  it('複数人の比の中央値（偶数人は平均）を小数2桁で返す', () => {
    const r = computeCommentFatigue([
      c('u1', 10000), c('u1', 11000), c('u1', 13000), // 比 2
      c('u2', 10000), c('u2', 11000), c('u2', 15000), // 比 4
    ]);
    expect(r.analyzedCount).toBe(2);
    expect(r.medianSlowdownRatio).toBe(3);
    expect(r.slowedPct).toBe(100);
  });

  it('複数人の比の中央値（奇数人は真ん中）を返す', () => {
    const r = computeCommentFatigue([
      c('u1', 10000), c('u1', 11000), c('u1', 13000), // 2
      c('u2', 10000), c('u2', 11000), c('u2', 15000), // 4
      c('u3', 10000), c('u3', 11000), c('u3', 21000), // 10
    ]);
    expect(r.medianSlowdownRatio).toBe(4);
  });

  it('比の中央値は小数2桁に丸められる', () => {
    // gaps 900, 1000 -> 比 1.111...
    const r = computeCommentFatigue([c('u1', 1000), c('u1', 1900), c('u1', 2900)]);
    expect(r.medianSlowdownRatio).toBe(1.11);
  });

  it('加速した人（比 < 1）は slowed にならない', () => {
    const r = computeCommentFatigue([c('u1', 1000), c('u1', 5000), c('u1', 6000)]);
    expect(r.medianSlowdownRatio).toBe(0.25);
    expect(r.slowedCount).toBe(0);
  });

  it('一定ペースの人は比 1 で slowed にならない', () => {
    const rows = Array.from({ length: 5 }, (_, i) => c('u1', 1000 + i * 1000));
    const r = computeCommentFatigue(rows);
    expect(r.medianSlowdownRatio).toBe(1);
    expect(r.slowedCount).toBe(0);
  });
});

describe('computeCommentFatigue - slowThreshold', () => {
  const rowsWithRatio11 = [c('u1', 1000), c('u1', 2000), c('u1', 3100)]; // 比 1.1
  const rowsWithRatio13 = [c('u1', 1000), c('u1', 2000), c('u1', 3300)]; // 比 1.3

  it('slowThreshold は 1 より大きい有限数のときだけ採用される', () => {
    expect(computeCommentFatigue(rowsWithRatio11, { slowThreshold: 1.05 }).slowedCount).toBe(1);
    expect(computeCommentFatigue(rowsWithRatio13, { slowThreshold: 2 }).slowedCount).toBe(0);
  });

  it('slowThreshold が 1 / 0 / 負 / NaN / Infinity / 文字列なら既定 1.2', () => {
    for (const v of [1, 0, -2, NaN, Infinity, '1.05', null]) {
      expect(computeCommentFatigue(rowsWithRatio11, { slowThreshold: v }).slowedCount).toBe(0);
      expect(computeCommentFatigue(rowsWithRatio13, { slowThreshold: v }).slowedCount).toBe(1);
    }
  });

  it('比がカスタム閾値ちょうどなら slowed になる', () => {
    const rows = [c('u1', 1000), c('u1', 2000), c('u1', 3500)]; // 比 1.5
    expect(computeCommentFatigue(rows, { slowThreshold: 1.5 }).slowedCount).toBe(1);
    expect(computeCommentFatigue(rows, { slowThreshold: 1.51 }).slowedCount).toBe(0);
  });
});

describe('computeCommentFatigue - slowedPct', () => {
  it('slowedPct は小数1桁に丸められる（1/3）', () => {
    const r = computeCommentFatigue([
      c('s1', 1000), c('s1', 2000), c('s1', 4000), // 比 2 slowed
      c('n1', 1000), c('n1', 2000), c('n1', 3000), // 比 1
      c('n2', 1000), c('n2', 2000), c('n2', 3000), // 比 1
    ]);
    expect(r.analyzedCount).toBe(3);
    expect(r.slowedCount).toBe(1);
    expect(r.slowedPct).toBe(33.3);
  });

  it('slowedPct は小数1桁に丸められる（2/3）', () => {
    const r = computeCommentFatigue([
      c('s1', 1000), c('s1', 2000), c('s1', 4000),
      c('s2', 1000), c('s2', 2000), c('s2', 5000),
      c('n1', 1000), c('n1', 2000), c('n1', 3000),
    ]);
    expect(r.slowedPct).toBe(66.7);
  });

  it('analyzedCount が 0 なら slowedPct は 0', () => {
    const r = computeCommentFatigue([c('u1', 1000)]);
    expect(r.slowedPct).toBe(0);
  });
});

describe('computeCommentFatigue - tenureBuckets', () => {
  it('初コメからの経過分は floor で、59.999秒は 0 分になる', () => {
    const r = computeCommentFatigue([
      c('u1', 60000), c('u1', 119999), c('u1', 120000),
    ], { maxTenureMin: 5 });
    expect(r.tenureBuckets[0].comments).toBe(2);
    expect(r.tenureBuckets[1].comments).toBe(1);
    expect(r.tenureBuckets).toHaveLength(2);
  });

  it('perUser は小数2桁、retentionPct は小数1桁に丸められる', () => {
    const r = computeCommentFatigue([
      c('u1', 1000), c('u1', 2000), c('u1', 3000),
      c('u2', 1000),
      c('u3', 1000),
      c('u1', 61000),
    ], { maxTenureMin: 5 });
    expect(r.startUsers).toBe(3);
    expect(r.tenureBuckets[0]).toEqual({
      minute: 0, activeUsers: 3, comments: 5, perUser: 1.67, retentionPct: 100,
    });
    expect(r.tenureBuckets[1]).toEqual({
      minute: 1, activeUsers: 1, comments: 1, perUser: 1, retentionPct: 33.3,
    });
    expect(r.tenureBuckets).toHaveLength(2);
  });

  it('途中の空バケツは残り、末尾の空バケツだけ削られる', () => {
    const r = computeCommentFatigue([
      c('u1', 60000), c('u1', 60000 + 3 * 60000),
    ], { maxTenureMin: 10 });
    expect(r.tenureBuckets).toHaveLength(4);
    expect(r.tenureBuckets[1]).toEqual({
      minute: 1, activeUsers: 0, comments: 0, perUser: 0, retentionPct: 0,
    });
    expect(r.tenureBuckets[3].comments).toBe(1);
  });

  it('maxTenureMin ちょうどの分は含まれ、それを超える分は tenure から外れる', () => {
    const r = computeCommentFatigue([
      c('u1', 60000),
      c('u1', 60000 + 5 * 60000),
      c('u1', 60000 + 6 * 60000),
    ], { maxTenureMin: 5 });
    expect(r.tenureBuckets).toHaveLength(6);
    expect(r.tenureBuckets[5]).toEqual({
      minute: 5, activeUsers: 1, comments: 1, perUser: 1, retentionPct: 100,
    });
    const total = r.tenureBuckets.reduce((s, b) => s + b.comments, 0);
    expect(total).toBe(2);
  });

  it('maxTenureMin を超えたコメントもペース鈍化の計算には使われる', () => {
    const r = computeCommentFatigue([
      c('u1', 60000),
      c('u1', 60000 + 5 * 60000),
      c('u1', 60000 + 6 * 60000),
    ], { maxTenureMin: 5 });
    // gaps: 300000, 60000 -> 比 0.2
    expect(r.analyzedCount).toBe(1);
    expect(r.medianSlowdownRatio).toBe(0.2);
  });

  it('maxTenureMin 2.9 は floor で 2 になる', () => {
    const r = computeCommentFatigue([
      c('u1', 60000), c('u1', 60000 + 3 * 60000),
    ], { maxTenureMin: 2.9 });
    expect(r.tenureBuckets.reduce((s, b) => s + b.comments, 0)).toBe(1);
  });

  it('maxTenureMin が 0 / 負 / NaN / Infinity / 文字列なら既定 30 になる', () => {
    const rows = [c('u1', 60000), c('u1', 60000 + 10 * 60000)];
    for (const v of [0, -5, NaN, Infinity, '5', null]) {
      const r = computeCommentFatigue(rows, { maxTenureMin: v });
      expect(r.tenureBuckets).toHaveLength(11);
      expect(r.tenureBuckets[10].comments).toBe(1);
    }
  });

  it('既定 maxTenureMin 30 を超えるコメントは tenure から外れる', () => {
    const r = computeCommentFatigue([
      c('u1', 60000), c('u1', 60000 + 31 * 60000),
    ]);
    expect(r.tenureBuckets).toHaveLength(1);
    expect(r.tenureBuckets[0].comments).toBe(1);
  });

  it('startUsers は trackedUsers と一致する（全員が minute 0 で発話する）', () => {
    const r = computeCommentFatigue([
      c('u1', 500000), c('u2', 1000), c('u3', 999999),
    ]);
    expect(r.trackedUsers).toBe(3);
    expect(r.startUsers).toBe(3);
  });

  it('同じ人が同じ分に複数回発話しても activeUsers は 1 人と数える', () => {
    const r = computeCommentFatigue([
      c('u1', 60000), c('u1', 61000), c('u1', 62000), c('u1', 63000),
    ]);
    expect(r.tenureBuckets[0]).toEqual({
      minute: 0, activeUsers: 1, comments: 4, perUser: 4, retentionPct: 100,
    });
  });
});

describe('computeCommentFatigue - 巨大な値と大量データ', () => {
  it('非常に大きな capturedAt でも比を計算できる', () => {
    const base = 1e15;
    const r = computeCommentFatigue([
      c('big', base), c('big', base + 1000), c('big', base + 3000),
    ]);
    expect(r.medianSlowdownRatio).toBe(2);
    expect(r.tenureBuckets[0].comments).toBe(3);
  });

  it('Number.MAX_SAFE_INTEGER 付近の時刻でも tenure は 0 分に収まる', () => {
    const base = Number.MAX_SAFE_INTEGER - 10000;
    const r = computeCommentFatigue([
      c('big', base), c('big', base + 1000), c('big', base + 2000),
    ]);
    expect(r.trackedUsers).toBe(1);
    expect(r.tenureBuckets[0].comments).toBe(3);
  });

  it('大量コメント（1000件・一定ペース）でも比は 1 になる', () => {
    const rows = Array.from({ length: 1000 }, (_, i) => c('busy', 1000 + i * 1000));
    const r = computeCommentFatigue(rows);
    expect(r.trackedUsers).toBe(1);
    expect(r.multiCommenterCount).toBe(1);
    expect(r.analyzedCount).toBe(1);
    expect(r.medianSlowdownRatio).toBe(1);
    expect(r.slowedCount).toBe(0);
  });

  it('大量ユーザー（200人・各1件）では analyzed は 0 で startUsers は 200', () => {
    const rows = Array.from({ length: 200 }, (_, i) => c(`user-${i}`, 1000));
    const r = computeCommentFatigue(rows);
    expect(r.trackedUsers).toBe(200);
    expect(r.startUsers).toBe(200);
    expect(r.multiCommenterCount).toBe(0);
    expect(r.analyzedCount).toBe(0);
    expect(r.tenureBuckets[0]).toEqual({
      minute: 0, activeUsers: 200, comments: 200, perUser: 1, retentionPct: 100,
    });
  });

  it('非常に長い userId でも追跡できる', () => {
    const longId = 'x'.repeat(5000);
    const r = computeCommentFatigue([c(longId, 1000), c(longId, 2000), c(longId, 4000)]);
    expect(r.trackedUsers).toBe(1);
    expect(r.medianSlowdownRatio).toBe(2);
  });
});
