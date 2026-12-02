import { describe, it, expect } from 'vitest';
import { formatDateTime } from './formatDateTime.js';

// 既存テストで扱っていない境界値・異常入力・型強制を固定する追加テスト。
// 期待値は実装（Number(value) → isFinite / <= 0 判定 → Date + ja-JP 整形）を
// 実際に実行して確認した結果に基づく。
// 有効な日時については TZ で年月日・時刻がずれるため、具体的な日時ではなく
// 形式（YYYY/MM/DD HH:MM:SS 相当）で検証する。

const DATE_TIME_PATTERN = /^\d{4,}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}$/;

describe('formatDateTime.extra（空文字・空白・文字列の異常入力）', () => {
  it('空文字 / 空白のみ / 全角スペースのみ → "-"（Number は 0）', () => {
    expect(formatDateTime('')).toBe('-');
    expect(formatDateTime('   ')).toBe('-');
    expect(formatDateTime('\t\n\r')).toBe('-');
    expect(formatDateTime('　')).toBe('-');
    expect(formatDateTime(' 　 ')).toBe('-');
  });

  it('文字列の "0" / "-0" / 負数 → "-"', () => {
    expect(formatDateTime('0')).toBe('-');
    expect(formatDateTime('-0')).toBe('-');
    expect(formatDateTime('-1')).toBe('-');
    expect(formatDateTime('-1767225600000')).toBe('-');
  });

  it('文字列の "Infinity" / "-Infinity" / "NaN" / "null" / "undefined" → "-"', () => {
    expect(formatDateTime('Infinity')).toBe('-');
    expect(formatDateTime('-Infinity')).toBe('-');
    expect(formatDateTime('NaN')).toBe('-');
    expect(formatDateTime('null')).toBe('-');
    expect(formatDateTime('undefined')).toBe('-');
  });

  it('非数値・区切り文字入り・全角・絵文字混じりの文字列 → "-"', () => {
    expect(formatDateTime('1,767,225,600,000')).toBe('-');
    expect(formatDateTime('1_767_225_600_000')).toBe('-');
    expect(formatDateTime('2026/01/01 09:00:00')).toBe('-');
    expect(formatDateTime('2026-01-01')).toBe('-');
    expect(formatDateTime('１７６７２２５６０００００')).toBe('-');
    expect(formatDateTime('１767225600000')).toBe('-');
    expect(formatDateTime('あいうえお')).toBe('-');
    expect(formatDateTime('📅')).toBe('-');
    expect(formatDateTime('🎉📅✨')).toBe('-');
    expect(formatDateTime('2026📅')).toBe('-');
    expect(formatDateTime('1767225600000🎉')).toBe('-');
  });

  it('前後の空白・改行・タブで囲まれた数値文字列は変換できる', () => {
    expect(formatDateTime('  1767225600000  ')).toMatch(DATE_TIME_PATTERN);
    expect(formatDateTime('\n1767225600000\n')).toMatch(DATE_TIME_PATTERN);
    expect(formatDateTime('\t1767225600000')).toMatch(DATE_TIME_PATTERN);
    expect(formatDateTime('+1767225600000')).toMatch(DATE_TIME_PATTERN);
    expect(formatDateTime('1767225600000.5')).toMatch(DATE_TIME_PATTERN);
  });

  it('指数表記・16進表記の文字列は Number として変換できる', () => {
    expect(formatDateTime('1e12')).toMatch(DATE_TIME_PATTERN);
    expect(formatDateTime('1E12')).toMatch(DATE_TIME_PATTERN);
    // 0x10 = 16ms。有効な日時として整形される（秒までは 0 のまま）
    expect(formatDateTime('0x10')).toMatch(DATE_TIME_PATTERN);
  });
});

describe('formatDateTime.extra（数値の境界値）', () => {
  it('-0 / -Infinity → "-"', () => {
    expect(formatDateTime(-0)).toBe('-');
    expect(formatDateTime(-Infinity)).toBe('-');
  });

  it('0 より大きい最小級の値（1 / 0.1 / 0.5 / 999）は "-" ではなく整形される', () => {
    expect(formatDateTime(1)).toMatch(DATE_TIME_PATTERN);
    expect(formatDateTime(0.1)).toMatch(DATE_TIME_PATTERN);
    expect(formatDateTime(0.5)).toMatch(DATE_TIME_PATTERN);
    expect(formatDateTime(999)).toMatch(DATE_TIME_PATTERN);
    expect(formatDateTime(1000)).toMatch(DATE_TIME_PATTERN);
  });

  it('巨大な負数 → "-"', () => {
    expect(formatDateTime(-8640000000000000)).toBe('-');
    expect(formatDateTime(-Number.MAX_SAFE_INTEGER)).toBe('-');
    expect(formatDateTime(-1e21)).toBe('-');
  });

  it('Date の有効範囲上限 8640000000000000 は整形され、上限+1 は "Invalid Date"', () => {
    // new Date(8640000000000000) は有効な最大日時。try/catch では落ちない。
    expect(formatDateTime(8640000000000000)).toMatch(DATE_TIME_PATTERN);
    expect(formatDateTime('8640000000000000')).toMatch(DATE_TIME_PATTERN);
    // 範囲を超えると Invalid Date になり、toLocaleString は throw せず
    // 文字列 "Invalid Date" を返すため、"-" にはならない。
    expect(formatDateTime(8640000000000001)).toBe('Invalid Date');
    expect(formatDateTime(Number.MAX_SAFE_INTEGER)).toBe('Invalid Date');
    expect(formatDateTime(1e21)).toBe('Invalid Date');
    expect(formatDateTime('1e21')).toBe('Invalid Date');
  });
});

describe('formatDateTime.extra（数値以外の型）', () => {
  it('boolean: false → "-"（0）、true は 1ms として整形される', () => {
    expect(formatDateTime(false)).toBe('-');
    expect(formatDateTime(true)).toMatch(DATE_TIME_PATTERN);
  });

  it('配列: [] / [0] / [1, 2] → "-"、要素1つの数値配列は変換できる', () => {
    expect(formatDateTime([])).toBe('-');
    expect(formatDateTime([0])).toBe('-');
    expect(formatDateTime([1, 2])).toBe('-');
    expect(formatDateTime(['abc'])).toBe('-');
    expect(formatDateTime([1767225600000])).toMatch(DATE_TIME_PATTERN);
  });

  it('オブジェクト: {} → "-"、valueOf で数値を返すもの / Date は変換できる', () => {
    expect(formatDateTime({})).toBe('-');
    expect(formatDateTime({ valueOf: () => 1767225600000 })).toMatch(
      DATE_TIME_PATTERN,
    );
    expect(formatDateTime(new Date(1767225600000))).toMatch(DATE_TIME_PATTERN);
    expect(formatDateTime(new Date(NaN))).toBe('-');
  });

  it('BigInt は Number に変換でき、正なら整形され、0n / 負なら "-"', () => {
    expect(formatDateTime(0n)).toBe('-');
    expect(formatDateTime(-10n)).toBe('-');
    expect(formatDateTime(10n)).toMatch(DATE_TIME_PATTERN);
    expect(formatDateTime(1767225600000n)).toMatch(DATE_TIME_PATTERN);
  });

  it('Symbol は Number 変換で TypeError を投げる（try/catch の範囲外）', () => {
    expect(() => formatDateTime(Symbol('x'))).toThrow(TypeError);
    expect(() => formatDateTime(Symbol())).toThrow(TypeError);
  });
});

describe('formatDateTime.extra（形式の確認）', () => {
  it('有効な値は YYYY/MM/DD HH:MM:SS 形式で、"-" でも "Invalid Date" でもない', () => {
    const result = formatDateTime(1767225600000);
    expect(result).toMatch(DATE_TIME_PATTERN);
    expect(result).not.toBe('-');
    expect(result).not.toBe('Invalid Date');
  });

  it('同じ入力では同じ出力が返る（純粋関数）', () => {
    expect(formatDateTime(1767225600000)).toBe(formatDateTime(1767225600000));
    expect(formatDateTime('abc')).toBe(formatDateTime('abc'));
  });
});
