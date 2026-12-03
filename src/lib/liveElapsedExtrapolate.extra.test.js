// src/lib/liveElapsedExtrapolate.extra.test.js
// extrapolateLiveForDisplay の境界値・異常系テスト（合成データのみ）
import { describe, it, expect } from 'vitest';
import { extrapolateLiveForDisplay, MAX_EXTRAPOLATE_MS } from './liveElapsedExtrapolate.js';

const GEN = 1_700_000_000_000; // 2023-11-14T22:13:20.000Z
const GEN_ISO = '2023-11-14T22:13:20.000Z';

describe('MAX_EXTRAPOLATE_MS', () => {
  it('10分（600000ms）である', () => {
    expect(MAX_EXTRAPOLATE_MS).toBe(600000);
    expect(MAX_EXTRAPOLATE_MS).toBe(10 * 60 * 1000);
  });
});

describe('extrapolateLiveForDisplay: 正常な進展', () => {
  it('generatedAt が epoch ms 数値のとき elapsedSec と lastIngestAgoMs を age 分進める', () => {
    const live = { id: 'synthetic-live-001', elapsedSec: 120, lastIngestAgoMs: 3000 };
    const out = extrapolateLiveForDisplay(live, GEN, GEN + 60_000);
    expect(out).not.toBe(live);
    expect(out.elapsedSec).toBe(180);
    expect(out.lastIngestAgoMs).toBe(63_000);
    expect(out.id).toBe('synthetic-live-001');
  });

  it('generatedAt が ISO 文字列のときも epoch ms と同じ結果になる', () => {
    const live = { id: 'synthetic-live-002', elapsedSec: 120, lastIngestAgoMs: 3000 };
    const out = extrapolateLiveForDisplay(live, GEN_ISO, GEN + 60_000);
    expect(out).not.toBe(live);
    expect(out.elapsedSec).toBe(180);
    expect(out.lastIngestAgoMs).toBe(63_000);
  });

  it('age が 1000ms 未満なら elapsedSec は増えず lastIngestAgoMs だけ増えるが、写しを返す', () => {
    const live = { elapsedSec: 45, lastIngestAgoMs: 100 };
    const out = extrapolateLiveForDisplay(live, GEN, GEN + 999);
    expect(out).not.toBe(live);
    expect(out.elapsedSec).toBe(45);
    expect(out.lastIngestAgoMs).toBe(1099);
  });

  it('age がちょうど 1000ms なら elapsedSec は 1 増える', () => {
    const live = { elapsedSec: 45, lastIngestAgoMs: 100 };
    const out = extrapolateLiveForDisplay(live, GEN, GEN + 1000);
    expect(out.elapsedSec).toBe(46);
    expect(out.lastIngestAgoMs).toBe(1100);
  });

  it('age が 1999ms なら elapsedSec は切り捨てで 1 だけ増える', () => {
    const live = { elapsedSec: 0, lastIngestAgoMs: 0 };
    const out = extrapolateLiveForDisplay(live, GEN, GEN + 1999);
    expect(out.elapsedSec).toBe(1);
    expect(out.lastIngestAgoMs).toBe(1999);
  });

  it('elapsedSec / lastIngestAgoMs が 0 でも数値として進める', () => {
    const live = { elapsedSec: 0, lastIngestAgoMs: 0 };
    const out = extrapolateLiveForDisplay(live, GEN, GEN + 5000);
    expect(out.elapsedSec).toBe(5);
    expect(out.lastIngestAgoMs).toBe(5000);
  });

  it('elapsedSec が小数ならそのまま age の秒（切り捨て）を足す', () => {
    const live = { elapsedSec: 12.5, lastIngestAgoMs: 10.5 };
    const out = extrapolateLiveForDisplay(live, GEN, GEN + 60_000);
    expect(out.elapsedSec).toBe(72.5);
    expect(out.lastIngestAgoMs).toBe(60_010.5);
  });

  it('elapsedSec が負数でも有限数なら足す', () => {
    const live = { elapsedSec: -100, lastIngestAgoMs: -5000 };
    const out = extrapolateLiveForDisplay(live, GEN, GEN + 60_000);
    expect(out.elapsedSec).toBe(-40);
    expect(out.lastIngestAgoMs).toBe(55_000);
  });

  it('nowMs が小数なら age は小数として扱い elapsedSec 側だけ切り捨てる', () => {
    const live = { elapsedSec: 10, lastIngestAgoMs: 100 };
    const out = extrapolateLiveForDisplay(live, GEN, GEN + 1500.7);
    expect(out.elapsedSec).toBe(11);
    // 浮動小数点の精度の問題により、toBeCloseTo を使用
    expect(out.lastIngestAgoMs).toBeCloseTo(1600.7, 1);
  });

  it('関係ないフィールド（全角文字・絵文字を含む）はそのまま保持する', () => {
    const live = {
      id: 'synthetic-live-emoji',
      title: 'テスト配信🎥✨　全角タイトル１２３',
      note: '合成メモ🟢🔴テスト',
      elapsedSec: 10,
      lastIngestAgoMs: 20,
    };
    const out = extrapolateLiveForDisplay(live, GEN, GEN + 2000);
    expect(out.title).toBe('テスト配信🎥✨　全角タイトル１２３');
    expect(out.note).toBe('合成メモ🟢🔴テスト');
    expect(out.elapsedSec).toBe(12);
    expect(out.lastIngestAgoMs).toBe(2020);
  });

  it('数値フィールドが無い live でも写しを返し、フィールドを新規追加しない', () => {
    const live = { id: 'synthetic-live-no-fields', title: 'テスト' };
    const out = extrapolateLiveForDisplay(live, GEN, GEN + 60_000);
    expect(out).not.toBe(live);
    expect(out).toEqual({ id: 'synthetic-live-no-fields', title: 'テスト' });
    expect(Object.prototype.hasOwnProperty.call(out, 'elapsedSec')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(out, 'lastIngestAgoMs')).toBe(false);
  });
});

describe('extrapolateLiveForDisplay: MAX_EXTRAPOLATE_MS で頭打ち', () => {
  it('age がちょうど MAX のときは MAX 分進める', () => {
    const live = { elapsedSec: 100, lastIngestAgoMs: 1000 };
    const out = extrapolateLiveForDisplay(live, GEN, GEN + MAX_EXTRAPOLATE_MS);
    expect(out.elapsedSec).toBe(700);
    expect(out.lastIngestAgoMs).toBe(601_000);
  });

  it('age が MAX + 1ms のときも MAX 分しか進めない', () => {
    const live = { elapsedSec: 100, lastIngestAgoMs: 1000 };
    const out = extrapolateLiveForDisplay(live, GEN, GEN + MAX_EXTRAPOLATE_MS + 1);
    expect(out.elapsedSec).toBe(700);
    expect(out.lastIngestAgoMs).toBe(601_000);
  });

  it('age が巨大（24時間分）でも MAX 分しか進めない', () => {
    const live = { elapsedSec: 0, lastIngestAgoMs: 0 };
    const out = extrapolateLiveForDisplay(live, GEN, GEN + 24 * 60 * 60 * 1000);
    expect(out.elapsedSec).toBe(600);
    expect(out.lastIngestAgoMs).toBe(600_000);
  });
});

describe('extrapolateLiveForDisplay: endedAt があるときは進めない', () => {
  it.each([
    ['ISO文字列', '2023-11-14T23:13:20.000Z'],
    ['epoch数値', 1_700_003_600_000],
    ['真値の数値 1', 1],
    ['空でない文字列', 'ended'],
    ['絵文字を含む文字列', '終了🎬'],
    ['全角文字列', '終了済み'],
    ['オブジェクト', {}],
    ['配列', []],
    ['true', true],
  ])('endedAt が %s のとき元の参照をそのまま返す', (_label, endedAt) => {
    const live = { elapsedSec: 120, lastIngestAgoMs: 3000, endedAt };
    const out = extrapolateLiveForDisplay(live, GEN, GEN + 60_000);
    expect(out).toBe(live);
    expect(out.elapsedSec).toBe(120);
    expect(out.lastIngestAgoMs).toBe(3000);
  });

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['0', 0],
    ['空文字', ''],
    ['false', false],
    ['NaN', NaN],
  ])('endedAt が falsy（%s）のときは進める', (_label, endedAt) => {
    const live = { elapsedSec: 120, lastIngestAgoMs: 3000, endedAt };
    const out = extrapolateLiveForDisplay(live, GEN, GEN + 60_000);
    expect(out).not.toBe(live);
    expect(out.elapsedSec).toBe(180);
    expect(out.lastIngestAgoMs).toBe(63_000);
  });

  it('endedAt プロパティ自体が無いときは進める', () => {
    const live = { elapsedSec: 1, lastIngestAgoMs: 2 };
    const out = extrapolateLiveForDisplay(live, GEN, GEN + 1000);
    expect(out.elapsedSec).toBe(2);
    expect(out.lastIngestAgoMs).toBe(1002);
  });
});

describe('extrapolateLiveForDisplay: live 自体が異常な入力のとき', () => {
  it.each([
    ['null', null],
    ['undefined', undefined],
    ['数値 0', 0],
    ['数値 42', 42],
    ['空文字', ''],
    ['文字列', 'テスト文字列🎥'],
    ['全角文字列', 'テスト'],
    ['true', true],
    ['false', false],
  ])('live が %s のときはそのまま返す', (_label, live) => {
    expect(extrapolateLiveForDisplay(live, GEN, GEN + 60_000)).toBe(live);
  });

  it('live が空オブジェクトで age が 0 のときは元の参照を返す', () => {
    const live = {};
    expect(extrapolateLiveForDisplay(live, GEN, GEN)).toBe(live);
  });

  it('live が空オブジェクトで age > 0 のときは空の写しを返す', () => {
    const live = {};
    const out = extrapolateLiveForDisplay(live, GEN, GEN + 1000);
    expect(out).not.toBe(live);
    expect(out).toEqual({});
  });
});

describe('extrapolateLiveForDisplay: generatedAt が異常なときは進めない', () => {
  it.each([
    ['null', null],
    ['undefined', undefined],
    ['空文字', ''],
    ['空白のみ', '   '],
    ['数値 0', 0],
    ['負数', -1_700_000_000_000],
    ['NaN', NaN],
    ['Infinity', Infinity],
    ['-Infinity', -Infinity],
    ['壊れた文字列', 'not-a-date'],
    ['壊れたISO風文字列', '2023-13-99T99:99:99.000Z'],
    ['全角数字の日時文字列', '２０２３-１１-１４Ｔ２２：１３：２０'],
    ['全角数字のみ', '１７００００００００００'],
    ['絵文字のみ', '🎥🔴✨'],
    ['絵文字混じり文字列', 'generated🎥123'],
    ['通常の日本語文字列', 'テスト時刻'],
    ['true', true],
    ['false', false],
    ['空オブジェクト', {}],
    ['空配列', []],
  ])('generatedAt が %s のとき元の参照を返す', (_label, generatedAt) => {
    const live = { elapsedSec: 120, lastIngestAgoMs: 3000 };
    const out = extrapolateLiveForDisplay(live, generatedAt, GEN + 60_000);
    expect(out).toBe(live);
  });

  it('generatedAt がごく小さい正数（1）のときは age が MAX で頭打ちになる', () => {
    const live = { elapsedSec: 0, lastIngestAgoMs: 0 };
    const out = extrapolateLiveForDisplay(live, 1, GEN);
    expect(out.elapsedSec).toBe(600);
    expect(out.lastIngestAgoMs).toBe(600_000);
  });

  it('generatedAt が巨大な正数のとき now との差で決まる', () => {
    const gen = 1_000_000_000_000_000;
    const live = { elapsedSec: 10, lastIngestAgoMs: 10 };
    const out = extrapolateLiveForDisplay(live, gen, gen + 5000);
    expect(out.elapsedSec).toBe(15);
    expect(out.lastIngestAgoMs).toBe(5010);
  });
});

describe('extrapolateLiveForDisplay: nowMs が異常／generatedAt より前・同時のとき', () => {
  it.each([
    ['0', 0],
    ['NaN', NaN],
    ['undefined', undefined],
    ['null', null],
    ['空文字', ''],
    ['数値でない文字列', 'テスト'],
    ['絵文字文字列', '🎥'],
    ['false', false],
  ])('nowMs が %s のとき元の参照を返す', (_label, nowMs) => {
    const live = { elapsedSec: 120, lastIngestAgoMs: 3000 };
    expect(extrapolateLiveForDisplay(live, GEN, nowMs)).toBe(live);
  });

  it('now が generatedAt と同時刻のとき age 0 で元の参照を返す', () => {
    const live = { elapsedSec: 120, lastIngestAgoMs: 3000 };
    expect(extrapolateLiveForDisplay(live, GEN, GEN)).toBe(live);
    expect(extrapolateLiveForDisplay(live, GEN_ISO, GEN)).toBe(live);
  });

  it('now が generatedAt より 1ms 前のとき元の参照を返す', () => {
    const live = { elapsedSec: 120, lastIngestAgoMs: 3000 };
    expect(extrapolateLiveForDisplay(live, GEN, GEN - 1)).toBe(live);
  });

  it('now が generatedAt より大幅に前（巨大な差）のときも元の参照を返す', () => {
    const live = { elapsedSec: 120, lastIngestAgoMs: 3000 };
    expect(extrapolateLiveForDisplay(live, GEN, GEN - 10 ** 15)).toBe(live);
  });

  it('nowMs が負数のときは age が 0 に丸められ元の参照を返す', () => {
    const live = { elapsedSec: 120, lastIngestAgoMs: 3000 };
    expect(extrapolateLiveForDisplay(live, GEN, -5000)).toBe(live);
  });

  it('nowMs が数値文字列のときは Number 変換されて進む', () => {
    const live = { elapsedSec: 10, lastIngestAgoMs: 10 };
    const out = extrapolateLiveForDisplay(live, GEN, String(GEN + 3000));
    expect(out).not.toBe(live);
    expect(out.elapsedSec).toBe(13);
    expect(out.lastIngestAgoMs).toBe(3010);
  });

  it('nowMs が Infinity のとき age は MAX で頭打ちになる', () => {
    const live = { elapsedSec: 0, lastIngestAgoMs: 0 };
    const out = extrapolateLiveForDisplay(live, GEN, Infinity);
    expect(out.elapsedSec).toBe(600);
    expect(out.lastIngestAgoMs).toBe(600_000);
  });
});

describe('extrapolateLiveForDisplay: elapsedSec / lastIngestAgoMs が数値でないとき', () => {
  it.each([
    ['数値文字列', '120'],
    ['全角数値文字列', '１２０'],
    ['空文字', ''],
    ['絵文字文字列', '🎥120'],
    ['null', null],
    ['undefined', undefined],
    ['NaN', NaN],
    ['Infinity', Infinity],
    ['-Infinity', -Infinity],
    ['true', true],
    ['オブジェクト', {}],
    ['配列', []],
  ])('elapsedSec が %s のとき elapsedSec は変えず lastIngestAgoMs だけ進める', (_label, elapsedSec) => {
    const live = { elapsedSec, lastIngestAgoMs: 3000 };
    const out = extrapolateLiveForDisplay(live, GEN, GEN + 60_000);
    expect(out).not.toBe(live);
    expect(out.elapsedSec).toBe(elapsedSec);
    expect(out.lastIngestAgoMs).toBe(63_000);
  });

  it.each([
    ['数値文字列', '3000'],
    ['全角数値文字列', '３０００'],
    ['空文字', ''],
    ['絵文字文字列', '⏱️3000'],
    ['null', null],
    ['undefined', undefined],
    ['NaN', NaN],
    ['Infinity', Infinity],
    ['-Infinity', -Infinity],
    ['false', false],
    ['オブジェクト', {}],
    ['配列', []],
  ])('lastIngestAgoMs が %s のとき lastIngestAgoMs は変えず elapsedSec だけ進める', (_label, lastIngestAgoMs) => {
    const live = { elapsedSec: 120, lastIngestAgoMs };
    const out = extrapolateLiveForDisplay(live, GEN, GEN + 60_000);
    expect(out).not.toBe(live);
    expect(out.elapsedSec).toBe(180);
    expect(out.lastIngestAgoMs).toBe(lastIngestAgoMs);
  });

  it('両方とも数値でないときは値が変わらない写しを返す', () => {
    const live = { elapsedSec: '１２０', lastIngestAgoMs: '🎥', title: 'テスト' };
    const out = extrapolateLiveForDisplay(live, GEN, GEN + 60_000);
    expect(out).not.toBe(live);
    expect(out).toEqual({ elapsedSec: '１２０', lastIngestAgoMs: '🎥', title: 'テスト' });
  });

  it('片方だけ存在し数値ならその片方だけ進め、欠けた方は追加しない', () => {
    const onlyElapsed = { elapsedSec: 10 };
    const out1 = extrapolateLiveForDisplay(onlyElapsed, GEN, GEN + 2000);
    expect(out1.elapsedSec).toBe(12);
    expect(Object.prototype.hasOwnProperty.call(out1, 'lastIngestAgoMs')).toBe(false);

    const onlyIngest = { lastIngestAgoMs: 10 };
    const out2 = extrapolateLiveForDisplay(onlyIngest, GEN, GEN + 2000);
    expect(out2.lastIngestAgoMs).toBe(2010);
    expect(Object.prototype.hasOwnProperty.call(out2, 'elapsedSec')).toBe(false);
  });
});

describe('extrapolateLiveForDisplay: 巨大な値', () => {
  it('elapsedSec が巨大でも age の秒を足す', () => {
    const live = { elapsedSec: 1_000_000_000_000, lastIngestAgoMs: 1_000_000_000_000_000 };
    const out = extrapolateLiveForDisplay(live, GEN, GEN + 60_000);
    expect(out.elapsedSec).toBe(1_000_000_000_060);
    expect(out.lastIngestAgoMs).toBe(1_000_000_000_060_000);
  });

  it('elapsedSec が Number.MAX_SAFE_INTEGER のときも計算式どおり足す', () => {
    const live = { elapsedSec: Number.MAX_SAFE_INTEGER, lastIngestAgoMs: 0 };
    const out = extrapolateLiveForDisplay(live, GEN, GEN + 60_000);
    expect(out.elapsedSec).toBe(Number.MAX_SAFE_INTEGER + 60);
    expect(out.lastIngestAgoMs).toBe(60_000);
  });
});

describe('extrapolateLiveForDisplay: 元のオブジェクトを書き換えない', () => {
  it('進めた場合でも元の elapsedSec / lastIngestAgoMs は変わらない', () => {
    const live = { id: 'synthetic-live-immutable', elapsedSec: 120, lastIngestAgoMs: 3000 };
    const snapshot = { ...live };
    const out = extrapolateLiveForDisplay(live, GEN, GEN + 60_000);
    expect(out).not.toBe(live);
    expect(live).toEqual(snapshot);
    expect(live.elapsedSec).toBe(120);
    expect(live.lastIngestAgoMs).toBe(3000);
  });

  it('頭打ちの場合でも元のオブジェクトは変わらない', () => {
    const live = { elapsedSec: 1, lastIngestAgoMs: 2 };
    extrapolateLiveForDisplay(live, GEN, GEN + 10 ** 12);
    expect(live).toEqual({ elapsedSec: 1, lastIngestAgoMs: 2 });
  });

  it('進めない場合に返るのは元の参照そのもので、コピーではない', () => {
    const live = { elapsedSec: 120, lastIngestAgoMs: 3000, endedAt: GEN_ISO };
    expect(extrapolateLiveForDisplay(live, GEN, GEN + 60_000)).toBe(live);
  });

  it('浅いコピーであり、入れ子のオブジェクトは参照を共有する', () => {
    const nested = { label: 'テスト🎥' };
    const live = { elapsedSec: 10, lastIngestAgoMs: 10, nested };
    const out = extrapolateLiveForDisplay(live, GEN, GEN + 1000);
    expect(out).not.toBe(live);
    expect(out.nested).toBe(nested);
    expect(live.elapsedSec).toBe(10);
    expect(live.lastIngestAgoMs).toBe(10);
  });

  it('同じ入力で2回呼んでも元は変わらず、結果同士も独立したオブジェクトになる', () => {
    const live = { elapsedSec: 10, lastIngestAgoMs: 10 };
    const out1 = extrapolateLiveForDisplay(live, GEN, GEN + 1000);
    const out2 = extrapolateLiveForDisplay(live, GEN, GEN + 1000);
    expect(out1).not.toBe(out2);
    expect(out1).toEqual(out2);
    expect(live).toEqual({ elapsedSec: 10, lastIngestAgoMs: 10 });
  });
});