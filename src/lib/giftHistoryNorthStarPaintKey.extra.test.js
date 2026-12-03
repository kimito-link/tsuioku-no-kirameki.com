import { describe, it, expect } from 'vitest';
import { buildGiftHistoryNorthStarPaintKey } from './giftHistoryNorthStarPaintKey.js';

describe('buildGiftHistoryNorthStarPaintKey', () => {
  it('引数省略時は改行6つだけの文字列で7部分すべて空', () => {
    const key = buildGiftHistoryNorthStarPaintKey();
    expect(key).toBe('\n\n\n\n\n\n');
    expect(key.split('\n')).toHaveLength(7);
    expect(key.split('\n')).toEqual(['', '', '', '', '', '', '']);
  });

  it('{} を渡すと引数省略時と同じ', () => {
    expect(buildGiftHistoryNorthStarPaintKey({})).toBe('\n\n\n\n\n\n');
    expect(buildGiftHistoryNorthStarPaintKey({}).split('\n')).toHaveLength(7);
  });

  it('undefined を明示してもデフォルト {} として扱われる', () => {
    expect(buildGiftHistoryNorthStarPaintKey(undefined)).toBe('\n\n\n\n\n\n');
  });

  it('null / undefined / 空文字のフィールドは空部分になる', () => {
    const key = buildGiftHistoryNorthStarPaintKey({
      liveId: '',
      rooms: [],
      noteText: '',
      pointsSumAll: null,
      pointsSumDisplayed: undefined,
      officialProgramGiftPts: null,
      throwsTableHtml: '',
    });
    expect(key.split('\n')).toEqual(['', '', '', '', '', '', '']);
  });

  it('基本形: 7部分が順序どおり改行でつながる', () => {
    const key = buildGiftHistoryNorthStarPaintKey({
      liveId: 'syn-live-001',
      rooms: [
        { userKey: 'syn-user-a', count: 3 },
        { userKey: 'syn-user-b', count: 5 },
      ],
      noteText: 'syn-note',
      pointsSumAll: 100,
      pointsSumDisplayed: 80,
      officialProgramGiftPts: 20,
      throwsTableHtml: '<table>syn</table>',
    });
    const parts = key.split('\n');
    expect(parts).toHaveLength(7);
    expect(parts[0]).toBe('syn-live-001');
    expect(parts[1]).toBe('syn-user-a:3;syn-user-b:5');
    expect(parts[2]).toBe('syn-note');
    expect(parts[3]).toBe('100');
    expect(parts[4]).toBe('80');
    expect(parts[5]).toBe('20');
    expect(parts[6]).toBe('<table>syn</table>');
  });

  it('liveId は trim して小文字化される', () => {
    expect(buildGiftHistoryNorthStarPaintKey({ liveId: '  AbC-XyZ-123  ' }).split('\n')[0]).toBe('abc-xyz-123');
    expect(buildGiftHistoryNorthStarPaintKey({ liveId: '\t SYN-LIVE \n' }).split('\n')[0]).toBe('syn-live');
  });

  it('liveId の全角英字は小文字化され、全角文字は保持される', () => {
    expect(buildGiftHistoryNorthStarPaintKey({ liveId: 'ＡＢＣ１２３' }).split('\n')[0]).toBe('ａｂｃ１２３');
    expect(buildGiftHistoryNorthStarPaintKey({ liveId: '合成ライブＡ' }).split('\n')[0]).toBe('合成ライブａ');
  });

  it('liveId が falsy な数値 0 のときは空文字になる', () => {
    expect(buildGiftHistoryNorthStarPaintKey({ liveId: 0 }).split('\n')[0]).toBe('');
    expect(buildGiftHistoryNorthStarPaintKey({ liveId: null }).split('\n')[0]).toBe('');
    expect(buildGiftHistoryNorthStarPaintKey({ liveId: undefined }).split('\n')[0]).toBe('');
  });

  it('liveId が数値のときは文字列化される', () => {
    expect(buildGiftHistoryNorthStarPaintKey({ liveId: 12345 }).split('\n')[0]).toBe('12345');
  });

  it('liveId の絵文字は保持される', () => {
    expect(buildGiftHistoryNorthStarPaintKey({ liveId: 'SYN🎁LIVE' }).split('\n')[0]).toBe('syn🎁live');
  });

  it('rooms が配列でなければ空部分になる', () => {
    expect(buildGiftHistoryNorthStarPaintKey({ rooms: undefined }).split('\n')[1]).toBe('');
    expect(buildGiftHistoryNorthStarPaintKey({ rooms: null }).split('\n')[1]).toBe('');
    expect(buildGiftHistoryNorthStarPaintKey({ rooms: 'syn-user-a:3' }).split('\n')[1]).toBe('');
    expect(buildGiftHistoryNorthStarPaintKey({ rooms: 42 }).split('\n')[1]).toBe('');
    expect(buildGiftHistoryNorthStarPaintKey({ rooms: { userKey: 'syn-user-a', count: 3 } }).split('\n')[1]).toBe('');
  });

  it('rooms が空配列なら空部分になる', () => {
    expect(buildGiftHistoryNorthStarPaintKey({ rooms: [] }).split('\n')[1]).toBe('');
  });

  it('rooms の userKey が無ければ空文字として出力される', () => {
    expect(buildGiftHistoryNorthStarPaintKey({ rooms: [{ count: 7 }] }).split('\n')[1]).toBe(':7');
    expect(buildGiftHistoryNorthStarPaintKey({ rooms: [{}] }).split('\n')[1]).toBe(':0');
    expect(buildGiftHistoryNorthStarPaintKey({ rooms: [{ userKey: '', count: 2 }] }).split('\n')[1]).toBe(':2');
    expect(buildGiftHistoryNorthStarPaintKey({ rooms: [{ userKey: null, count: 2 }] }).split('\n')[1]).toBe(':2');
  });

  it('rooms の count は Math.floor され、小数は切り捨てられる', () => {
    const key = buildGiftHistoryNorthStarPaintKey({
      rooms: [
        { userKey: 'syn-a', count: 1.9 },
        { userKey: 'syn-b', count: 0.5 },
        { userKey: 'syn-c', count: -0.5 },
        { userKey: 'syn-d', count: -1.5 },
        { userKey: 'syn-e', count: -2 },
      ],
    });
    expect(key.split('\n')[1]).toBe('syn-a:1;syn-b:0;syn-c:-1;syn-d:-2;syn-e:-2');
  });

  it('rooms の count が数でない・NaN・欠落のときは 0 になる', () => {
    const key = buildGiftHistoryNorthStarPaintKey({
      rooms: [
        { userKey: 'syn-a', count: NaN },
        { userKey: 'syn-b', count: 'syn' },
        { userKey: 'syn-c', count: undefined },
        { userKey: 'syn-d', count: null },
        { userKey: 'syn-e' },
        { userKey: 'syn-f', count: '' },
      ],
    });
    expect(key.split('\n')[1]).toBe('syn-a:0;syn-b:0;syn-c:0;syn-d:0;syn-e:0;syn-f:0');
  });

  it('rooms の count が文字列数値なら数値化して floor される', () => {
    expect(buildGiftHistoryNorthStarPaintKey({ rooms: [{ userKey: 'syn-a', count: '2.7' }] }).split('\n')[1]).toBe('syn-a:2');
    expect(buildGiftHistoryNorthStarPaintKey({ rooms: [{ userKey: 'syn-a', count: '10' }] }).split('\n')[1]).toBe('syn-a:10');
  });

  it('rooms の count が巨大な値・Infinity のときの挙動', () => {
    expect(buildGiftHistoryNorthStarPaintKey({ rooms: [{ userKey: 'syn-a', count: 1e15 }] }).split('\n')[1]).toBe('syn-a:1000000000000000');
    expect(buildGiftHistoryNorthStarPaintKey({ rooms: [{ userKey: 'syn-a', count: Infinity }] }).split('\n')[1]).toBe('syn-a:Infinity');
    expect(buildGiftHistoryNorthStarPaintKey({ rooms: [{ userKey: 'syn-a', count: -Infinity }] }).split('\n')[1]).toBe('syn-a:-Infinity');
  });

  it('rooms の userKey に全角文字・絵文字があってもそのまま保持される', () => {
    const key = buildGiftHistoryNorthStarPaintKey({
      rooms: [
        { userKey: '合成ユーザーＡ', count: 1 },
        { userKey: 'syn🎁user', count: 2 },
      ],
    });
    expect(key.split('\n')[1]).toBe('合成ユーザーＡ:1;syn🎁user:2');
  });

  it('rooms が大量でも順序どおり ; でつながる', () => {
    const rooms = Array.from({ length: 100 }, (_, i) => ({ userKey: `syn-user-${i}`, count: i }));
    const part = buildGiftHistoryNorthStarPaintKey({ rooms }).split('\n')[1];
    const entries = part.split(';');
    expect(entries).toHaveLength(100);
    expect(entries[0]).toBe('syn-user-0:0');
    expect(entries[99]).toBe('syn-user-99:99');
  });

  it('points 系は ?? なので 0 は "0" のまま残る', () => {
    const parts = buildGiftHistoryNorthStarPaintKey({
      pointsSumAll: 0,
      pointsSumDisplayed: 0,
      officialProgramGiftPts: 0,
    }).split('\n');
    expect(parts[3]).toBe('0');
    expect(parts[4]).toBe('0');
    expect(parts[5]).toBe('0');
  });

  it('points 系が null / undefined のときは空部分になる', () => {
    const parts = buildGiftHistoryNorthStarPaintKey({
      pointsSumAll: null,
      pointsSumDisplayed: undefined,
      officialProgramGiftPts: null,
    }).split('\n');
    expect(parts[3]).toBe('');
    expect(parts[4]).toBe('');
    expect(parts[5]).toBe('');
  });

  it('points 系の負数・小数・巨大な値・NaN はそのまま文字列化される', () => {
    const parts = buildGiftHistoryNorthStarPaintKey({
      pointsSumAll: -123.45,
      pointsSumDisplayed: 1e15,
      officialProgramGiftPts: NaN,
    }).split('\n');
    expect(parts[3]).toBe('-123.45');
    expect(parts[4]).toBe('1000000000000000');
    expect(parts[5]).toBe('NaN');
  });

  it('noteText は 4000 文字までそのまま返る', () => {
    const s4000 = 'a'.repeat(4000);
    expect(buildGiftHistoryNorthStarPaintKey({ noteText: s4000 }).split('\n')[2]).toBe(s4000);
    const s3999 = 'a'.repeat(3999);
    expect(buildGiftHistoryNorthStarPaintKey({ noteText: s3999 }).split('\n')[2]).toBe(s3999);
  });

  it('noteText は 4001 文字で "長さ:先頭2000:末尾200" に畳まれる', () => {
    const input = 'a'.repeat(2000) + 'b'.repeat(1801) + 'c'.repeat(200);
    expect(input).toHaveLength(4001);
    const part = buildGiftHistoryNorthStarPaintKey({ noteText: input }).split('\n')[2];
    expect(part).toBe(`4001:${'a'.repeat(2000)}:${'c'.repeat(200)}`);
  });

  it('noteText が巨大な値でも畳み形式になる', () => {
    const input = 'x'.repeat(10000);
    const part = buildGiftHistoryNorthStarPaintKey({ noteText: input }).split('\n')[2];
    expect(part).toBe(`10000:${'x'.repeat(2000)}:${'x'.repeat(200)}`);
  });

  it('noteText の全角文字・絵文字は保持され、長さは UTF-16 単位で数える', () => {
    expect(buildGiftHistoryNorthStarPaintKey({ noteText: '合成メモ🎁✨' }).split('\n')[2]).toBe('合成メモ🎁✨');
    const emoji4000 = '🎁'.repeat(2000);
    expect(emoji4000).toHaveLength(4000);
    expect(buildGiftHistoryNorthStarPaintKey({ noteText: emoji4000 }).split('\n')[2]).toBe(emoji4000);
    const emoji4002 = '🎁'.repeat(2001);
    expect(emoji4002).toHaveLength(4002);
    expect(buildGiftHistoryNorthStarPaintKey({ noteText: emoji4002 }).split('\n')[2]).toBe(
      `4002:${'🎁'.repeat(1000)}:${'🎁'.repeat(100)}`
    );
  });

  it('noteText が null / undefined のときは空部分になる', () => {
    expect(buildGiftHistoryNorthStarPaintKey({ noteText: null }).split('\n')[2]).toBe('');
    expect(buildGiftHistoryNorthStarPaintKey({ noteText: undefined }).split('\n')[2]).toBe('');
  });

  it('throwsTableHtml は 4000 文字までそのまま、4001 文字で畳まれる', () => {
    const s4000 = 't'.repeat(4000);
    expect(buildGiftHistoryNorthStarPaintKey({ throwsTableHtml: s4000 }).split('\n')[6]).toBe(s4000);
    const input = 'h'.repeat(2000) + 'i'.repeat(1801) + 'j'.repeat(200);
    expect(input).toHaveLength(4001);
    expect(buildGiftHistoryNorthStarPaintKey({ throwsTableHtml: input }).split('\n')[6]).toBe(
      `4001:${'h'.repeat(2000)}:${'j'.repeat(200)}`
    );
  });

  it('throwsTableHtml が null / undefined のときは空部分になる', () => {
    expect(buildGiftHistoryNorthStarPaintKey({ throwsTableHtml: null }).split('\n')[6]).toBe('');
    expect(buildGiftHistoryNorthStarPaintKey({ throwsTableHtml: undefined }).split('\n')[6]).toBe('');
  });

  it('noteText と throwsTableHtml の畳みは独立している', () => {
    const long = 'z'.repeat(4001);
    const folded = `4001:${'z'.repeat(2000)}:${'z'.repeat(200)}`;
    const parts = buildGiftHistoryNorthStarPaintKey({ noteText: long, throwsTableHtml: 'syn-short' }).split('\n');
    expect(parts[2]).toBe(folded);
    expect(parts[6]).toBe('syn-short');
  });

  it('同じ入力なら同じキーになる（決定性）', () => {
    const input = {
      liveId: ' SYN-LIVE-777 ',
      rooms: [{ userKey: 'syn-user-x', count: 4.8 }],
      noteText: 'syn-note🎁',
      pointsSumAll: 42,
      pointsSumDisplayed: 0,
      officialProgramGiftPts: null,
      throwsTableHtml: '<table>syn-row</table>',
    };
    const a = buildGiftHistoryNorthStarPaintKey(input);
    const b = buildGiftHistoryNorthStarPaintKey({ ...input, rooms: [...input.rooms] });
    expect(a).toBe(b);
    expect(a.split('\n')).toEqual([
      'syn-live-777',
      'syn-user-x:4',
      'syn-note🎁',
      '42',
      '0',
      '',
      '<table>syn-row</table>',
    ]);
  });

  it('入力が1つでも違えばキーが変わる', () => {
    const base = { liveId: 'syn-live-1', pointsSumAll: 1 };
    expect(buildGiftHistoryNorthStarPaintKey(base)).not.toBe(
      buildGiftHistoryNorthStarPaintKey({ ...base, pointsSumAll: 2 })
    );
    expect(buildGiftHistoryNorthStarPaintKey(base)).not.toBe(
      buildGiftHistoryNorthStarPaintKey({ ...base, liveId: 'syn-live-2' })
    );
  });

  it('p に null を渡すと TypeError になる（ガードされない）', () => {
    expect(() => buildGiftHistoryNorthStarPaintKey(null)).toThrow(TypeError);
  });

  it('rooms の中に null があると TypeError になる（ガードされない）', () => {
    expect(() => buildGiftHistoryNorthStarPaintKey({ rooms: [null] })).toThrow(TypeError);
    expect(() =>
      buildGiftHistoryNorthStarPaintKey({ rooms: [{ userKey: 'syn-a', count: 1 }, null] })
    ).toThrow(TypeError);
  });

  it('rooms の中に undefined があると TypeError になる（ガードされない）', () => {
    expect(() => buildGiftHistoryNorthStarPaintKey({ rooms: [undefined] })).toThrow(TypeError);
  });
});