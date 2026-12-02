import { describe, it, expect } from 'vitest';
import { KEY_PREVIEW_RENDER_ACK, buildPreviewRenderAck } from './previewRenderAckKey.js';

describe('previewRenderAckKey.extra — キー定数', () => {
  it('キーは文字列で長さ 25', () => {
    expect(typeof KEY_PREVIEW_RENDER_ACK).toBe('string');
    expect(KEY_PREVIEW_RENDER_ACK.length).toBe(25);
  });
});

describe('buildPreviewRenderAck (extra) — 引数自体の異常系', () => {
  it('undefined は既定の {} 扱いで安全な既定を返す', () => {
    expect(buildPreviewRenderAck(undefined)).toEqual({
      ready: false, ts: 0, liveId: '', laneTiles: 0, supporterRows: 0, gen: 0,
    });
  });

  it('null は既定が効かず TypeError になる（現行実装の仕様）', () => {
    expect(() => buildPreviewRenderAck(null)).toThrow(TypeError);
  });

  it('文字列・数値・真偽値・配列は全フィールド既定になる', () => {
    const expected = { ready: false, ts: 0, liveId: '', laneTiles: 0, supporterRows: 0, gen: 0 };
    expect(buildPreviewRenderAck('lv123')).toEqual(expected);
    expect(buildPreviewRenderAck('')).toEqual(expected);
    expect(buildPreviewRenderAck(5000)).toEqual(expected);
    expect(buildPreviewRenderAck(0)).toEqual(expected);
    expect(buildPreviewRenderAck(true)).toEqual(expected);
    expect(buildPreviewRenderAck(false)).toEqual(expected);
    expect(buildPreviewRenderAck([])).toEqual(expected);
    expect(buildPreviewRenderAck(['lv123'])).toEqual(expected);
  });

  it('余分なプロパティは無視され、返却キーは6つだけ', () => {
    const result = buildPreviewRenderAck({
      ready: true, liveId: 'lv1', nowMs: 100, laneTiles: 1, supporterRows: 2, gen: 3,
      extra: 'x', foo: 999, ready2: true,
    });
    expect(result).toEqual({
      ready: true, ts: 100, liveId: 'lv1', laneTiles: 1, supporterRows: 2, gen: 3,
    });
    expect(Object.keys(result)).toEqual(['ready', 'ts', 'liveId', 'laneTiles', 'supporterRows', 'gen']);
  });
});

describe('buildPreviewRenderAck (extra) — ready の境界値', () => {
  it('ready は厳密に true のときだけ true', () => {
    expect(buildPreviewRenderAck({ ready: true }).ready).toBe(true);
  });

  it('truthy でも true 以外は false', () => {
    expect(buildPreviewRenderAck({ ready: 1 }).ready).toBe(false);
    expect(buildPreviewRenderAck({ ready: 'true' }).ready).toBe(false);
    expect(buildPreviewRenderAck({ ready: 'TRUE' }).ready).toBe(false);
    expect(buildPreviewRenderAck({ ready: [] }).ready).toBe(false);
    expect(buildPreviewRenderAck({ ready: {} }).ready).toBe(false);
    expect(buildPreviewRenderAck({ ready: Infinity }).ready).toBe(false);
  });

  it('falsy / null / undefined / NaN は false', () => {
    expect(buildPreviewRenderAck({ ready: false }).ready).toBe(false);
    expect(buildPreviewRenderAck({ ready: 0 }).ready).toBe(false);
    expect(buildPreviewRenderAck({ ready: '' }).ready).toBe(false);
    expect(buildPreviewRenderAck({ ready: null }).ready).toBe(false);
    expect(buildPreviewRenderAck({ ready: undefined }).ready).toBe(false);
    expect(buildPreviewRenderAck({ ready: NaN }).ready).toBe(false);
  });
});

describe('buildPreviewRenderAck (extra) — ts / nowMs の境界値', () => {
  it('正の小数は floor される', () => {
    expect(buildPreviewRenderAck({ nowMs: 1.9 }).ts).toBe(1);
    expect(buildPreviewRenderAck({ nowMs: 5000.999 }).ts).toBe(5000);
    expect(buildPreviewRenderAck({ nowMs: 999.1 }).ts).toBe(999);
  });

  it('0 < nowMs < 1 は floor で 0 になる', () => {
    expect(buildPreviewRenderAck({ nowMs: 0.5 }).ts).toBe(0);
    expect(buildPreviewRenderAck({ nowMs: 0.999 }).ts).toBe(0);
  });

  it('0 / -0 / 負値は 0', () => {
    expect(buildPreviewRenderAck({ nowMs: 0 }).ts).toBe(0);
    expect(buildPreviewRenderAck({ nowMs: -0 }).ts).toBe(0);
    expect(buildPreviewRenderAck({ nowMs: -1 }).ts).toBe(0);
    expect(buildPreviewRenderAck({ nowMs: -5000.5 }).ts).toBe(0);
    expect(buildPreviewRenderAck({ nowMs: -Infinity }).ts).toBe(0);
  });

  it('数値文字列は数値として扱われる', () => {
    expect(buildPreviewRenderAck({ nowMs: '5000' }).ts).toBe(5000);
    expect(buildPreviewRenderAck({ nowMs: '5000.7' }).ts).toBe(5000);
    expect(buildPreviewRenderAck({ nowMs: ' 5000 ' }).ts).toBe(5000);
    expect(buildPreviewRenderAck({ nowMs: '0' }).ts).toBe(0);
    expect(buildPreviewRenderAck({ nowMs: '-100' }).ts).toBe(0);
  });

  it('空文字・空白・非数文字列・null・undefined・NaN は 0', () => {
    expect(buildPreviewRenderAck({ nowMs: '' }).ts).toBe(0);
    expect(buildPreviewRenderAck({ nowMs: '   ' }).ts).toBe(0);
    expect(buildPreviewRenderAck({ nowMs: 'x' }).ts).toBe(0);
    expect(buildPreviewRenderAck({ nowMs: '５０００' }).ts).toBe(0);
    expect(buildPreviewRenderAck({ nowMs: '🎉' }).ts).toBe(0);
    expect(buildPreviewRenderAck({ nowMs: null }).ts).toBe(0);
    expect(buildPreviewRenderAck({ nowMs: undefined }).ts).toBe(0);
    expect(buildPreviewRenderAck({ nowMs: NaN }).ts).toBe(0);
  });

  it('真偽値・配列は Number 変換される', () => {
    expect(buildPreviewRenderAck({ nowMs: true }).ts).toBe(1);
    expect(buildPreviewRenderAck({ nowMs: false }).ts).toBe(0);
    expect(buildPreviewRenderAck({ nowMs: [] }).ts).toBe(0);
    expect(buildPreviewRenderAck({ nowMs: [5000] }).ts).toBe(5000);
    expect(buildPreviewRenderAck({ nowMs: [1, 2] }).ts).toBe(0);
    expect(buildPreviewRenderAck({ nowMs: {} }).ts).toBe(0);
  });

  it('Infinity はそのまま Infinity になる', () => {
    expect(buildPreviewRenderAck({ nowMs: Infinity }).ts).toBe(Infinity);
    expect(buildPreviewRenderAck({ nowMs: 'Infinity' }).ts).toBe(Infinity);
  });

  it('巨大な値はそのまま保持される', () => {
    expect(buildPreviewRenderAck({ nowMs: 9007199254740991 }).ts).toBe(9007199254740991);
    expect(buildPreviewRenderAck({ nowMs: 1e15 }).ts).toBe(1000000000000000);
  });
});

describe('buildPreviewRenderAck (extra) — liveId の正規化', () => {
  it('大文字は小文字化、前後空白は trim される', () => {
    expect(buildPreviewRenderAck({ liveId: '  LV123  ' }).liveId).toBe('lv123');
    expect(buildPreviewRenderAck({ liveId: '\t\nLv_AbC-123\r\n' }).liveId).toBe('lv_abc-123');
    expect(buildPreviewRenderAck({ liveId: 'ABC' }).liveId).toBe('abc');
  });

  it('内部の空白は残る', () => {
    expect(buildPreviewRenderAck({ liveId: 'lv 123' }).liveId).toBe('lv 123');
    expect(buildPreviewRenderAck({ liveId: 'a b' }).liveId).toBe('a b');
  });

  it('空文字・空白のみは空文字', () => {
    expect(buildPreviewRenderAck({ liveId: '' }).liveId).toBe('');
    expect(buildPreviewRenderAck({ liveId: '   ' }).liveId).toBe('');
    expect(buildPreviewRenderAck({ liveId: '\n\t ' }).liveId).toBe('');
  });

  it('falsy な値は空文字になる（0 / false / NaN を含む）', () => {
    expect(buildPreviewRenderAck({ liveId: null }).liveId).toBe('');
    expect(buildPreviewRenderAck({ liveId: undefined }).liveId).toBe('');
    expect(buildPreviewRenderAck({ liveId: 0 }).liveId).toBe('');
    expect(buildPreviewRenderAck({ liveId: false }).liveId).toBe('');
    expect(buildPreviewRenderAck({ liveId: NaN }).liveId).toBe('');
  });

  it('数値・真偽値は文字列化される', () => {
    expect(buildPreviewRenderAck({ liveId: 123 }).liveId).toBe('123');
    expect(buildPreviewRenderAck({ liveId: -1 }).liveId).toBe('-1');
    expect(buildPreviewRenderAck({ liveId: 1.5 }).liveId).toBe('1.5');
    expect(buildPreviewRenderAck({ liveId: true }).liveId).toBe('true');
  });

  it('配列・オブジェクトは String 変換される', () => {
    expect(buildPreviewRenderAck({ liveId: [] }).liveId).toBe('');
    expect(buildPreviewRenderAck({ liveId: ['LV1'] }).liveId).toBe('lv1');
    expect(buildPreviewRenderAck({ liveId: ['A', 'B'] }).liveId).toBe('a,b');
    expect(buildPreviewRenderAck({ liveId: {} }).liveId).toBe('[object object]');
  });

  it('全角英字は全角小文字になる・全角数字はそのまま', () => {
    expect(buildPreviewRenderAck({ liveId: 'ＡＢＣ１２３' }).liveId).toBe('ａｂｃ１２３');
    expect(buildPreviewRenderAck({ liveId: 'ＬＶ１２３' }).liveId).toBe('ｌｖ１２３');
  });

  it('絵文字は保持され、英字だけ小文字化される', () => {
    expect(buildPreviewRenderAck({ liveId: '🎉LV🎉' }).liveId).toBe('🎉lv🎉');
    expect(buildPreviewRenderAck({ liveId: '  🎉  ' }).liveId).toBe('🎉');
  });

  it('長い文字列も切り捨てられない', () => {
    const long = 'A'.repeat(10000);
    expect(buildPreviewRenderAck({ liveId: long }).liveId).toBe('a'.repeat(10000));
  });
});

describe('buildPreviewRenderAck (extra) — laneTiles / supporterRows / gen の境界値', () => {
  it('正の小数は floor される', () => {
    expect(buildPreviewRenderAck({ laneTiles: 1.9, supporterRows: 2.1, gen: 3.999 })).toMatchObject({
      laneTiles: 1, supporterRows: 2, gen: 3,
    });
    expect(buildPreviewRenderAck({ laneTiles: 0.9, supporterRows: 0.5, gen: 0.1 })).toMatchObject({
      laneTiles: 0, supporterRows: 0, gen: 0,
    });
  });

  it('負値は整数・小数とも 0 に丸められる', () => {
    expect(buildPreviewRenderAck({ laneTiles: -1, supporterRows: -100, gen: -1 })).toMatchObject({
      laneTiles: 0, supporterRows: 0, gen: 0,
    });
    expect(buildPreviewRenderAck({ laneTiles: -0.5, supporterRows: -0.9, gen: -0.1 })).toMatchObject({
      laneTiles: 0, supporterRows: 0, gen: 0,
    });
    expect(buildPreviewRenderAck({ laneTiles: -Infinity, supporterRows: -Infinity, gen: -Infinity })).toMatchObject({
      laneTiles: 0, supporterRows: 0, gen: 0,
    });
  });

  it('数値文字列は数値として扱われる', () => {
    expect(buildPreviewRenderAck({ laneTiles: '48', supporterRows: '10', gen: '7' })).toMatchObject({
      laneTiles: 48, supporterRows: 10, gen: 7,
    });
    expect(buildPreviewRenderAck({ laneTiles: '48.9', supporterRows: ' 10 ', gen: ' 7 ' })).toMatchObject({
      laneTiles: 48, supporterRows: 10, gen: 7,
    });
    expect(buildPreviewRenderAck({ laneTiles: '-5', supporterRows: '-1', gen: '-3' })).toMatchObject({
      laneTiles: 0, supporterRows: 0, gen: 0,
    });
  });

  it('空文字・非数文字列・全角数字・絵文字は 0', () => {
    expect(buildPreviewRenderAck({ laneTiles: '', supporterRows: '', gen: '' })).toMatchObject({
      laneTiles: 0, supporterRows: 0, gen: 0,
    });
    expect(buildPreviewRenderAck({ laneTiles: 'x', supporterRows: 'abc', gen: 'v1' })).toMatchObject({
      laneTiles: 0, supporterRows: 0, gen: 0,
    });
    expect(buildPreviewRenderAck({ laneTiles: '１２３', supporterRows: '４５', gen: '６' })).toMatchObject({
      laneTiles: 0, supporterRows: 0, gen: 0,
    });
    expect(buildPreviewRenderAck({ laneTiles: '🎉', supporterRows: '🎉', gen: '🎉' })).toMatchObject({
      laneTiles: 0, supporterRows: 0, gen: 0,
    });
  });

  it('null / undefined / NaN / false は 0、true は 1', () => {
    expect(buildPreviewRenderAck({ laneTiles: null, supporterRows: undefined, gen: NaN })).toMatchObject({
      laneTiles: 0, supporterRows: 0, gen: 0,
    });
    expect(buildPreviewRenderAck({ laneTiles: false, supporterRows: false, gen: false })).toMatchObject({
      laneTiles: 0, supporterRows: 0, gen: 0,
    });
    expect(buildPreviewRenderAck({ laneTiles: true, supporterRows: true, gen: true })).toMatchObject({
      laneTiles: 1, supporterRows: 1, gen: 1,
    });
  });

  it('配列・オブジェクトは Number 変換の結果に従う', () => {
    expect(buildPreviewRenderAck({ laneTiles: [], supporterRows: [], gen: [] })).toMatchObject({
      laneTiles: 0, supporterRows: 0, gen: 0,
    });
    expect(buildPreviewRenderAck({ laneTiles: [5], supporterRows: [6], gen: [7] })).toMatchObject({
      laneTiles: 5, supporterRows: 6, gen: 7,
    });
    expect(buildPreviewRenderAck({ laneTiles: [5, 6], supporterRows: {}, gen: {} })).toMatchObject({
      laneTiles: 0, supporterRows: 0, gen: 0,
    });
  });

  it('Infinity はそのまま Infinity になる', () => {
    expect(buildPreviewRenderAck({ laneTiles: Infinity, supporterRows: Infinity, gen: Infinity })).toMatchObject({
      laneTiles: Infinity, supporterRows: Infinity, gen: Infinity,
    });
  });

  it('巨大な値はそのまま保持される', () => {
    expect(buildPreviewRenderAck({
      laneTiles: 1000000, supporterRows: 999999, gen: 9007199254740991,
    })).toMatchObject({
      laneTiles: 1000000, supporterRows: 999999, gen: 9007199254740991,
    });
  });

  it('3フィールドは互いに独立している', () => {
    expect(buildPreviewRenderAck({ laneTiles: 5 })).toMatchObject({
      laneTiles: 5, supporterRows: 0, gen: 0,
    });
    expect(buildPreviewRenderAck({ supporterRows: 6 })).toMatchObject({
      laneTiles: 0, supporterRows: 6, gen: 0,
    });
    expect(buildPreviewRenderAck({ gen: 7 })).toMatchObject({
      laneTiles: 0, supporterRows: 0, gen: 7,
    });
  });
});

describe('buildPreviewRenderAck (extra) — 組み合わせ', () => {
  it('全フィールドを同時に正規化する', () => {
    expect(buildPreviewRenderAck({
      ready: true, nowMs: 12345.6, liveId: '  LV999 ', laneTiles: '12.8', supporterRows: 3.2, gen: '9',
    })).toEqual({
      ready: true, ts: 12345, liveId: 'lv999', laneTiles: 12, supporterRows: 3, gen: 9,
    });
  });

  it('全フィールド異常値でも既定に落ちる', () => {
    expect(buildPreviewRenderAck({
      ready: 'yes', nowMs: 'x', liveId: null, laneTiles: NaN, supporterRows: -1, gen: 'x',
    })).toEqual({
      ready: false, ts: 0, liveId: '', laneTiles: 0, supporterRows: 0, gen: 0,
    });
  });

  it('入力オブジェクトは変更されない', () => {
    const input = { ready: true, nowMs: 5000.5, liveId: 'LV1', laneTiles: 1.5, supporterRows: 2, gen: 3 };
    buildPreviewRenderAck(input);
    expect(input).toEqual({
      ready: true, nowMs: 5000.5, liveId: 'LV1', laneTiles: 1.5, supporterRows: 2, gen: 3,
    });
  });

  it('呼び出しごとに新しいオブジェクトを返す', () => {
    const a = buildPreviewRenderAck({ ready: true });
    const b = buildPreviewRenderAck({ ready: true });
    expect(a).toEqual(b);
    expect(a).not.toBe(b);
  });
});
