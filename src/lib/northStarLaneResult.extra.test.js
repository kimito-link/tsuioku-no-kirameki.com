import { describe, it, expect } from 'vitest';
import { makeLaneResult, classifyLaneResult } from './northStarLaneResult.js';

describe('makeLaneResult - default / nullish / empty inputs', () => {
  it('no argument returns all null', () => {
    expect(makeLaneResult()).toEqual({ ok: null, status: null, rows: null });
  });

  it('undefined uses the default and returns all null', () => {
    expect(makeLaneResult(undefined)).toEqual({ ok: null, status: null, rows: null });
  });

  it('null does not throw and returns all null', () => {
    expect(makeLaneResult(null)).toEqual({ ok: null, status: null, rows: null });
  });

  it('empty object returns all null', () => {
    expect(makeLaneResult({})).toEqual({ ok: null, status: null, rows: null });
  });

  it('object with all undefined fields returns all null', () => {
    expect(makeLaneResult({ ok: undefined, status: undefined, rows: undefined })).toEqual({
      ok: null,
      status: null,
      rows: null,
    });
  });

  it('object with all null fields returns all null', () => {
    expect(makeLaneResult({ ok: null, status: null, rows: null })).toEqual({
      ok: null,
      status: null,
      rows: null,
    });
  });

  it('non-object inputs do not throw and return all null', () => {
    expect(makeLaneResult('dummy')).toEqual({ ok: null, status: null, rows: null });
    expect(makeLaneResult('')).toEqual({ ok: null, status: null, rows: null });
    expect(makeLaneResult(0)).toEqual({ ok: null, status: null, rows: null });
    expect(makeLaneResult(200)).toEqual({ ok: null, status: null, rows: null });
    expect(makeLaneResult(true)).toEqual({ ok: null, status: null, rows: null });
    expect(makeLaneResult(false)).toEqual({ ok: null, status: null, rows: null });
  });

  it('array input returns all null', () => {
    expect(makeLaneResult([])).toEqual({ ok: null, status: null, rows: null });
    expect(makeLaneResult([{ ok: true, status: 200, rows: [] }])).toEqual({
      ok: null,
      status: null,
      rows: null,
    });
  });

  it('ignores unrelated extra fields', () => {
    expect(
      makeLaneResult({ ok: true, status: 200, rows: [], extra: 'dummy', note: 'テスト' }),
    ).toEqual({ ok: true, status: 200, rows: [] });
  });
});

describe('makeLaneResult - ok normalization', () => {
  it('keeps strict true and false only', () => {
    expect(makeLaneResult({ ok: true }).ok).toBe(true);
    expect(makeLaneResult({ ok: false }).ok).toBe(false);
  });

  it('string values become null', () => {
    expect(makeLaneResult({ ok: 'true' }).ok).toBeNull();
    expect(makeLaneResult({ ok: 'false' }).ok).toBeNull();
    expect(makeLaneResult({ ok: 'TRUE' }).ok).toBeNull();
    expect(makeLaneResult({ ok: '' }).ok).toBeNull();
    expect(makeLaneResult({ ok: '　' }).ok).toBeNull();
  });

  it('numeric values become null', () => {
    expect(makeLaneResult({ ok: 1 }).ok).toBeNull();
    expect(makeLaneResult({ ok: 0 }).ok).toBeNull();
    expect(makeLaneResult({ ok: -1 }).ok).toBeNull();
    expect(makeLaneResult({ ok: NaN }).ok).toBeNull();
    expect(makeLaneResult({ ok: Infinity }).ok).toBeNull();
  });

  it('objects, arrays and boxed booleans become null', () => {
    expect(makeLaneResult({ ok: [] }).ok).toBeNull();
    expect(makeLaneResult({ ok: [true] }).ok).toBeNull();
    expect(makeLaneResult({ ok: {} }).ok).toBeNull();
    expect(makeLaneResult({ ok: Object(true) }).ok).toBeNull();
  });

  it('full-width and emoji strings become null', () => {
    expect(makeLaneResult({ ok: 'ｔｒｕｅ' }).ok).toBeNull();
    expect(makeLaneResult({ ok: '✅' }).ok).toBeNull();
    expect(makeLaneResult({ ok: '🚀' }).ok).toBeNull();
  });
});

describe('makeLaneResult - status normalization (numbers)', () => {
  it('keeps finite numbers as-is', () => {
    expect(makeLaneResult({ status: 200 }).status).toBe(200);
    expect(makeLaneResult({ status: 0 }).status).toBe(0);
    expect(makeLaneResult({ status: 404 }).status).toBe(404);
    expect(makeLaneResult({ status: 500 }).status).toBe(500);
    expect(makeLaneResult({ status: -1 }).status).toBe(-1);
    expect(makeLaneResult({ status: 200.5 }).status).toBe(200.5);
    expect(makeLaneResult({ status: -0 }).status).toBe(-0);
  });

  it('keeps huge finite numbers as-is', () => {
    expect(makeLaneResult({ status: Number.MAX_SAFE_INTEGER }).status).toBe(
      Number.MAX_SAFE_INTEGER,
    );
    expect(makeLaneResult({ status: Number.MAX_VALUE }).status).toBe(Number.MAX_VALUE);
    expect(makeLaneResult({ status: 1e308 }).status).toBe(1e308);
    expect(makeLaneResult({ status: Number.MIN_VALUE }).status).toBe(Number.MIN_VALUE);
  });

  it('NaN and infinities become null', () => {
    expect(makeLaneResult({ status: NaN }).status).toBeNull();
    expect(makeLaneResult({ status: Infinity }).status).toBeNull();
    expect(makeLaneResult({ status: -Infinity }).status).toBeNull();
  });
});

describe('makeLaneResult - status normalization (strings and other types)', () => {
  it('numeric strings are converted with Number', () => {
    expect(makeLaneResult({ status: '200' }).status).toBe(200);
    expect(makeLaneResult({ status: '404' }).status).toBe(404);
    expect(makeLaneResult({ status: '0' }).status).toBe(0);
    expect(makeLaneResult({ status: '-404' }).status).toBe(-404);
    expect(makeLaneResult({ status: '+200' }).status).toBe(200);
    expect(makeLaneResult({ status: '200.5' }).status).toBe(200.5);
    expect(makeLaneResult({ status: '.5' }).status).toBe(0.5);
    expect(makeLaneResult({ status: '1e3' }).status).toBe(1000);
    expect(makeLaneResult({ status: '  200  ' }).status).toBe(200);
    expect(makeLaneResult({ status: '0x10' }).status).toBe(16);
    expect(makeLaneResult({ status: '0b101' }).status).toBe(5);
  });

  it('empty and whitespace-only strings become 0', () => {
    expect(makeLaneResult({ status: '' }).status).toBe(0);
    expect(makeLaneResult({ status: '   ' }).status).toBe(0);
    expect(makeLaneResult({ status: '\t\n' }).status).toBe(0);
  });

  it('non-numeric strings become null', () => {
    expect(makeLaneResult({ status: 'abc' }).status).toBeNull();
    expect(makeLaneResult({ status: '200abc' }).status).toBeNull();
    expect(makeLaneResult({ status: 'abc200' }).status).toBeNull();
    expect(makeLaneResult({ status: 'NaN' }).status).toBeNull();
    expect(makeLaneResult({ status: '--200' }).status).toBeNull();
  });

  it('infinity strings become null because the converted value is not finite', () => {
    expect(makeLaneResult({ status: 'Infinity' }).status).toBeNull();
    expect(makeLaneResult({ status: '-Infinity' }).status).toBeNull();
    expect(makeLaneResult({ status: '1e999' }).status).toBeNull();
    expect(makeLaneResult({ status: '-1e999' }).status).toBeNull();
  });

  it('full-width numeric strings become null', () => {
    expect(makeLaneResult({ status: '２００' }).status).toBeNull();
    expect(makeLaneResult({ status: '４０４' }).status).toBeNull();
    expect(makeLaneResult({ status: '２００円' }).status).toBeNull();
  });

  it('emoji and Japanese strings become null', () => {
    expect(makeLaneResult({ status: '🚀' }).status).toBeNull();
    expect(makeLaneResult({ status: 'テスト' }).status).toBeNull();
    expect(makeLaneResult({ status: '成功' }).status).toBeNull();
  });

  it('null and undefined become null', () => {
    expect(makeLaneResult({ status: null }).status).toBeNull();
    expect(makeLaneResult({ status: undefined }).status).toBeNull();
  });

  it('booleans are converted with Number', () => {
    expect(makeLaneResult({ status: true }).status).toBe(1);
    expect(makeLaneResult({ status: false }).status).toBe(0);
  });

  it('arrays are converted with Number', () => {
    expect(makeLaneResult({ status: [] }).status).toBe(0);
    expect(makeLaneResult({ status: [200] }).status).toBe(200);
    expect(makeLaneResult({ status: ['200'] }).status).toBe(200);
    expect(makeLaneResult({ status: [1, 2] }).status).toBeNull();
  });

  it('plain objects become null, valueOf objects and BigInt and boxed numbers are converted', () => {
    expect(makeLaneResult({ status: {} }).status).toBeNull();
    expect(makeLaneResult({ status: { valueOf: () => 201 } }).status).toBe(201);
    expect(makeLaneResult({ status: 200n }).status).toBe(200);
    expect(makeLaneResult({ status: Object(200) }).status).toBe(200);
  });

  it('Symbol status throws because Number(Symbol) throws', () => {
    expect(() => makeLaneResult({ status: Symbol('dummy') })).toThrow(TypeError);
  });
});

describe('makeLaneResult - rows normalization', () => {
  it('keeps an array by the same reference', () => {
    const rows = [{ id: 'dummy-1' }, { id: 'dummy-2' }];
    const result = makeLaneResult({ ok: true, status: 200, rows });
    expect(result.rows).toBe(rows);
  });

  it('keeps an empty array by the same reference', () => {
    const rows = [];
    expect(makeLaneResult({ rows }).rows).toBe(rows);
  });

  it('keeps arrays containing null, undefined, emoji and full-width text as-is', () => {
    const rows = [null, undefined, '🚀🌕', 'テスト　全角', 0, false, { label: 'ダミー' }];
    expect(makeLaneResult({ rows }).rows).toBe(rows);
    expect(makeLaneResult({ rows })).toEqual({ ok: null, status: null, rows });
  });

  it('keeps a huge array by the same reference', () => {
    const rows = Array.from({ length: 10000 }, (_, i) => ({ id: `dummy-${i}` }));
    const result = makeLaneResult({ rows });
    expect(result.rows).toBe(rows);
    expect(result.rows).toHaveLength(10000);
  });

  it('keeps nested arrays as-is', () => {
    const rows = [[1, 2], ['a', 'b'], []];
    expect(makeLaneResult({ rows }).rows).toBe(rows);
  });

  it('non-arrays become null', () => {
    expect(makeLaneResult({ rows: 'dummy' }).rows).toBeNull();
    expect(makeLaneResult({ rows: '' }).rows).toBeNull();
    expect(makeLaneResult({ rows: 0 }).rows).toBeNull();
    expect(makeLaneResult({ rows: 1 }).rows).toBeNull();
    expect(makeLaneResult({ rows: true }).rows).toBeNull();
    expect(makeLaneResult({ rows: {} }).rows).toBeNull();
    expect(makeLaneResult({ rows: { length: 1, 0: 'dummy' } }).rows).toBeNull();
    expect(makeLaneResult({ rows: null }).rows).toBeNull();
    expect(makeLaneResult({ rows: undefined }).rows).toBeNull();
  });
});

describe('classifyLaneResult - unknown', () => {
  it('null and undefined are unknown', () => {
    expect(classifyLaneResult(null)).toBe('unknown');
    expect(classifyLaneResult(undefined)).toBe('unknown');
    expect(classifyLaneResult()).toBe('unknown');
  });

  it('strings, numbers, booleans and other non-objects are unknown', () => {
    expect(classifyLaneResult('')).toBe('unknown');
    expect(classifyLaneResult('has_rows')).toBe('unknown');
    expect(classifyLaneResult('テスト')).toBe('unknown');
    expect(classifyLaneResult(0)).toBe('unknown');
    expect(classifyLaneResult(200)).toBe('unknown');
    expect(classifyLaneResult(NaN)).toBe('unknown');
    expect(classifyLaneResult(true)).toBe('unknown');
    expect(classifyLaneResult(false)).toBe('unknown');
    expect(classifyLaneResult(Symbol('dummy'))).toBe('unknown');
    expect(classifyLaneResult(() => {})).toBe('unknown');
  });
});

describe('classifyLaneResult - ok true', () => {
  it('rows with one or more items is has_rows', () => {
    expect(classifyLaneResult({ ok: true, rows: [{ id: 'dummy-1' }] })).toBe('has_rows');
    expect(classifyLaneResult({ ok: true, rows: [null] })).toBe('has_rows');
    expect(classifyLaneResult({ ok: true, rows: ['🚀'] })).toBe('has_rows');
    expect(classifyLaneResult({ ok: true, rows: ['テスト　全角'] })).toBe('has_rows');
  });

  it('huge rows is has_rows', () => {
    const rows = Array.from({ length: 10000 }, (_, i) => i);
    expect(classifyLaneResult({ ok: true, rows })).toBe('has_rows');
  });

  it('empty array, null, missing or non-array rows is empty_ok', () => {
    expect(classifyLaneResult({ ok: true, rows: [] })).toBe('empty_ok');
    expect(classifyLaneResult({ ok: true, rows: null })).toBe('empty_ok');
    expect(classifyLaneResult({ ok: true, rows: undefined })).toBe('empty_ok');
    expect(classifyLaneResult({ ok: true })).toBe('empty_ok');
    expect(classifyLaneResult({ ok: true, rows: 'dummy' })).toBe('empty_ok');
    expect(classifyLaneResult({ ok: true, rows: {} })).toBe('empty_ok');
    expect(classifyLaneResult({ ok: true, rows: 1 })).toBe('empty_ok');
  });

  it('status does not affect classification', () => {
    expect(classifyLaneResult({ ok: true, status: 404, rows: [] })).toBe('empty_ok');
    expect(classifyLaneResult({ ok: true, status: null, rows: [{ id: 'dummy-1' }] })).toBe(
      'has_rows',
    );
  });
});

describe('classifyLaneResult - ok false and pending', () => {
  it('ok false is failed regardless of rows', () => {
    expect(classifyLaneResult({ ok: false, rows: [{ id: 'dummy-1' }] })).toBe('failed');
    expect(classifyLaneResult({ ok: false, rows: [] })).toBe('failed');
    expect(classifyLaneResult({ ok: false, rows: null })).toBe('failed');
    expect(classifyLaneResult({ ok: false })).toBe('failed');
  });

  it('ok null, undefined or any other value is pending', () => {
    expect(classifyLaneResult({ ok: null, rows: [] })).toBe('pending');
    expect(classifyLaneResult({ ok: null, rows: [{ id: 'dummy-1' }] })).toBe('pending');
    expect(classifyLaneResult({ ok: undefined, rows: [] })).toBe('pending');
    expect(classifyLaneResult({ rows: [] })).toBe('pending');
    expect(classifyLaneResult({ ok: 'true', rows: [{ id: 'dummy-1' }] })).toBe('pending');
    expect(classifyLaneResult({ ok: 1, rows: [{ id: 'dummy-1' }] })).toBe('pending');
    expect(classifyLaneResult({ ok: 0, rows: [] })).toBe('pending');
    expect(classifyLaneResult({ ok: NaN, rows: [] })).toBe('pending');
  });

  it('empty object and empty array are pending', () => {
    expect(classifyLaneResult({})).toBe('pending');
    expect(classifyLaneResult([])).toBe('pending');
    expect(classifyLaneResult([{ ok: true, rows: [{ id: 'dummy-1' }] }])).toBe('pending');
  });
});

describe('makeLaneResult + classifyLaneResult combined', () => {
  it('success with rows is has_rows', () => {
    expect(classifyLaneResult(makeLaneResult({ ok: true, status: 200, rows: [{ id: 'dummy-1' }] }))).toBe(
      'has_rows',
    );
    expect(classifyLaneResult(makeLaneResult({ ok: true, status: '200', rows: ['🌕'] }))).toBe(
      'has_rows',
    );
  });

  it('success with no rows is empty_ok', () => {
    expect(classifyLaneResult(makeLaneResult({ ok: true, status: 200, rows: [] }))).toBe('empty_ok');
    expect(classifyLaneResult(makeLaneResult({ ok: true, status: 200, rows: null }))).toBe('empty_ok');
    expect(classifyLaneResult(makeLaneResult({ ok: true, status: 200 }))).toBe('empty_ok');
    expect(classifyLaneResult(makeLaneResult({ ok: true, status: '', rows: 'dummy' }))).toBe(
      'empty_ok',
    );
  });

  it('failure is failed even when rows are present', () => {
    expect(
      classifyLaneResult(makeLaneResult({ ok: false, status: 500, rows: [{ id: 'dummy-1' }] })),
    ).toBe('failed');
    expect(classifyLaneResult(makeLaneResult({ ok: false, status: 'abc', rows: [] }))).toBe('failed');
  });

  it('not yet fetched is pending, not unknown', () => {
    expect(classifyLaneResult(makeLaneResult())).toBe('pending');
    expect(classifyLaneResult(makeLaneResult(null))).toBe('pending');
    expect(classifyLaneResult(makeLaneResult({}))).toBe('pending');
    expect(classifyLaneResult(makeLaneResult({ ok: 'true', status: '200', rows: [{ id: 'dummy-1' }] }))).toBe(
      'pending',
    );
    expect(classifyLaneResult(makeLaneResult({ ok: 1, status: 200, rows: [{ id: 'dummy-1' }] }))).toBe(
      'pending',
    );
  });

  it('raw null is unknown while the normalized null result is pending', () => {
    expect(classifyLaneResult(null)).toBe('unknown');
    expect(classifyLaneResult(makeLaneResult(null))).toBe('pending');
  });
});