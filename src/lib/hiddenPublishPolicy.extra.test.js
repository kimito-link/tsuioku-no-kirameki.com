import { describe, it, expect } from 'vitest';
import { decideHiddenWork } from './hiddenPublishPolicy.js';

const VISIBLE = { paint: true, publish: true, reason: 'visible' };
const HIDDEN_VENUE_OPEN = {
  paint: false,
  publish: true,
  reason: 'hidden-but-venue-open',
};
const HIDDEN_NO_READER = {
  paint: false,
  publish: false,
  reason: 'hidden-and-no-reader',
};

describe('decideHiddenWork extra: 基本の3分岐', () => {
  it('docHidden=false / venueOpen=false は visible', () => {
    expect(decideHiddenWork({ docHidden: false, venueOpen: false })).toEqual(VISIBLE);
  });

  it('docHidden=false / venueOpen=true でも visible（描画も publish もする）', () => {
    expect(decideHiddenWork({ docHidden: false, venueOpen: true })).toEqual(VISIBLE);
  });

  it('docHidden=true / venueOpen=true は hidden-but-venue-open（paint のみ止める）', () => {
    expect(decideHiddenWork({ docHidden: true, venueOpen: true })).toEqual(HIDDEN_VENUE_OPEN);
  });

  it('docHidden=true / venueOpen=false は hidden-and-no-reader（両方止める）', () => {
    expect(decideHiddenWork({ docHidden: true, venueOpen: false })).toEqual(HIDDEN_NO_READER);
  });

  it('返り値は paint / publish / reason の3キーだけを持つ', () => {
    expect(Object.keys(decideHiddenWork({ docHidden: true, venueOpen: true })).sort()).toEqual([
      'paint',
      'publish',
      'reason',
    ]);
    expect(Object.keys(decideHiddenWork({ docHidden: false, venueOpen: false })).sort()).toEqual([
      'paint',
      'publish',
      'reason',
    ]);
    expect(Object.keys(decideHiddenWork(null)).sort()).toEqual(['paint', 'publish', 'reason']);
  });

  it('呼び出すたびに新しいオブジェクトを返す（同一参照ではない）', () => {
    const a = decideHiddenWork({ docHidden: true, venueOpen: true });
    const b = decideHiddenWork({ docHidden: true, venueOpen: true });
    expect(a).toEqual(b);
    expect(a).not.toBe(b);
  });

  it('入力オブジェクトを変更しない', () => {
    const input = { docHidden: true, venueOpen: true, id: 'synthetic-room-001' };
    decideHiddenWork(input);
    expect(input).toEqual({ docHidden: true, venueOpen: true, id: 'synthetic-room-001' });
  });

  it('余分なプロパティは無視する', () => {
    expect(
      decideHiddenWork({
        docHidden: true,
        venueOpen: true,
        id: 'synthetic-venue-999',
        label: 'テスト用の会場',
        extra: 12345,
        nested: { paint: true, publish: false, reason: 'visible' },
      }),
    ).toEqual(HIDDEN_VENUE_OPEN);
    expect(
      decideHiddenWork({ docHidden: false, venueOpen: false, paint: false, publish: false, reason: 'x' }),
    ).toEqual(VISIBLE);
  });
});

describe('decideHiddenWork extra: input 自体が null / undefined / 非オブジェクト', () => {
  it('input=null は hidden=false 扱いで visible', () => {
    expect(decideHiddenWork(null)).toEqual(VISIBLE);
  });

  it('input=undefined は visible', () => {
    expect(decideHiddenWork(undefined)).toEqual(VISIBLE);
  });

  it('引数なし（undefined）は visible', () => {
    expect(decideHiddenWork()).toEqual(VISIBLE);
  });

  it('input が空オブジェクト {} は visible', () => {
    expect(decideHiddenWork({})).toEqual(VISIBLE);
  });

  it('docHidden だけあり venueOpen が無い場合は hidden-and-no-reader', () => {
    expect(decideHiddenWork({ docHidden: true })).toEqual(HIDDEN_NO_READER);
  });

  it('venueOpen だけあり docHidden が無い場合は visible', () => {
    expect(decideHiddenWork({ venueOpen: true })).toEqual(VISIBLE);
    expect(decideHiddenWork({ venueOpen: false })).toEqual(VISIBLE);
  });

  it.each([
    ['空文字', ''],
    ['文字列 true', 'true'],
    ['文字列 false', 'false'],
    ['全角文字列', 'ひどぅん'],
    ['絵文字文字列', '🙈🎁'],
    ['数値 0', 0],
    ['数値 1', 1],
    ['巨大な数値', Number.MAX_SAFE_INTEGER],
    ['Number.MAX_VALUE', Number.MAX_VALUE],
    ['Infinity', Infinity],
    ['-Infinity', -Infinity],
    ['NaN', NaN],
    ['boolean true 自体', true],
    ['boolean false 自体', false],
    ['空配列', []],
    ['配列', [{ docHidden: true, venueOpen: true }]],
  ])('input 自体が %s のときはプロパティを読めず visible', (_name, input) => {
    expect(decideHiddenWork(input)).toEqual(VISIBLE);
  });
});

describe('decideHiddenWork extra: docHidden は厳密に true のときだけ隠れている', () => {
  it.each([
    ["文字列 'true'", 'true'],
    ["文字列 'TRUE'", 'TRUE'],
    ["文字列 'True'", 'True'],
    ['数値 1', 1],
    ['数値 -1', -1],
    ['巨大な数値', 999999999999],
    ['Infinity', Infinity],
    ['NaN', NaN],
    ['null', null],
    ['undefined', undefined],
    ['空文字', ''],
    ["文字列 'false'", 'false'],
    ['数値 0', 0],
    ['空配列', []],
    ['空オブジェクト', {}],
    ['配列 [true]', [true]],
    ['オブジェクト { value: true }', { value: true }],
    ['Boolean オブジェクト new Boolean(true)', new Boolean(true)],
    ['全角文字列 ｔｒｕｅ', 'ｔｒｕｅ'],
    ['全角文字列 真', '真'],
    ['絵文字 👀', '👀'],
    ['絵文字文字列 true👀', 'true👀'],
    ['空白付き文字列 " true "', ' true '],
    ['巨大な文字列', 'true'.repeat(5000)],
  ])('docHidden=%s（venueOpen=true でも）は true ではないので visible', (_name, docHidden) => {
    expect(decideHiddenWork({ docHidden, venueOpen: true })).toEqual(VISIBLE);
    expect(decideHiddenWork({ docHidden, venueOpen: false })).toEqual(VISIBLE);
  });

  it('docHidden=false は venueOpen の値によらず visible', () => {
    expect(decideHiddenWork({ docHidden: false, venueOpen: true })).toEqual(VISIBLE);
    expect(decideHiddenWork({ docHidden: false, venueOpen: 'true' })).toEqual(VISIBLE);
    expect(decideHiddenWork({ docHidden: false, venueOpen: null })).toEqual(VISIBLE);
  });
});

describe('decideHiddenWork extra: venueOpen は厳密に true のときだけ開いている（docHidden=true 前提）', () => {
  it.each([
    ["文字列 'true'", 'true'],
    ["文字列 'TRUE'", 'TRUE'],
    ["文字列 'True'", 'True'],
    ['数値 1', 1],
    ['数値 -1', -1],
    ['巨大な数値', 999999999999],
    ['Infinity', Infinity],
    ['NaN', NaN],
    ['null', null],
    ['undefined', undefined],
    ['空文字', ''],
    ["文字列 'false'", 'false'],
    ['数値 0', 0],
    ['空配列', []],
    ['空オブジェクト', {}],
    ['配列 [true]', [true]],
    ['Boolean オブジェクト new Boolean(true)', new Boolean(true)],
    ['全角文字列 ｔｒｕｅ', 'ｔｒｕｅ'],
    ['全角文字列 開いている', '開いている'],
    ['日本語文字列 開', '開'],
    ['絵文字 🎁', '🎁'],
    ['絵文字文字列 open🎁', 'open🎁'],
    ['空白付き文字列 " true "', ' true '],
    ['巨大な文字列', 'open'.repeat(5000)],
  ])('venueOpen=%s は true ではないので hidden-and-no-reader', (_name, venueOpen) => {
    expect(decideHiddenWork({ docHidden: true, venueOpen })).toEqual(HIDDEN_NO_READER);
  });

  it('venueOpen が欠けている場合は hidden-and-no-reader', () => {
    expect(decideHiddenWork({ docHidden: true, venueOpen: undefined })).toEqual(HIDDEN_NO_READER);
  });
});

describe('decideHiddenWork extra: 組み合わせの境界', () => {
  it.each([
    [{ docHidden: null, venueOpen: null }, VISIBLE],
    [{ docHidden: undefined, venueOpen: undefined }, VISIBLE],
    [{ docHidden: '', venueOpen: '' }, VISIBLE],
    [{ docHidden: 'true', venueOpen: 'true' }, VISIBLE],
    [{ docHidden: 1, venueOpen: 1 }, VISIBLE],
    [{ docHidden: true, venueOpen: null }, HIDDEN_NO_READER],
    [{ docHidden: true, venueOpen: undefined }, HIDDEN_NO_READER],
    [{ docHidden: true, venueOpen: '' }, HIDDEN_NO_READER],
    [{ docHidden: null, venueOpen: true }, VISIBLE],
    [{ docHidden: '', venueOpen: true }, VISIBLE],
    [{ docHidden: 0, venueOpen: true }, VISIBLE],
  ])('decideHiddenWork(%o) は期待どおり', (input, expected) => {
    expect(decideHiddenWork(input)).toEqual(expected);
  });

  it('paint と publish の型は常に boolean、reason は常に string', () => {
    const cases = [
      null,
      undefined,
      {},
      { docHidden: true, venueOpen: true },
      { docHidden: true, venueOpen: false },
      { docHidden: false, venueOpen: true },
      { docHidden: '🎁', venueOpen: '🎁' },
      { docHidden: 123456789, venueOpen: 987654321 },
    ];
    for (const input of cases) {
      const result = decideHiddenWork(input);
      expect(typeof result.paint).toBe('boolean');
      expect(typeof result.publish).toBe('boolean');
      expect(typeof result.reason).toBe('string');
      expect(['visible', 'hidden-but-venue-open', 'hidden-and-no-reader']).toContain(result.reason);
    }
  });

  it('hidden のとき paint は必ず false、visible のとき paint と publish は両方 true', () => {
    expect(decideHiddenWork({ docHidden: true, venueOpen: true }).paint).toBe(false);
    expect(decideHiddenWork({ docHidden: true, venueOpen: false }).paint).toBe(false);
    const visible = decideHiddenWork({ docHidden: false, venueOpen: false });
    expect(visible.paint).toBe(true);
    expect(visible.publish).toBe(true);
  });
});