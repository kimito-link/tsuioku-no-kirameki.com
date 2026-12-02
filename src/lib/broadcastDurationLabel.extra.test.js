import { describe, it, expect } from 'vitest';
import { formatBroadcastDurationLabel } from './broadcastDurationLabel.js';

/*
 * 追加 characterization テスト: 既存テストで扱っていない境界値・異常入力を固定する。
 * 期待値は実装をそのまま実行した結果に合わせている（推測ではない）。
 *
 * 実装の要点:
 *   - min = timing?.durationMinutes; !min || min <= 0 なら '-'
 *   - ms が number でなければ 0 として扱う
 *   - totalSeconds = Math.round(ms / 1000) から h / m / s を分解する
 */

describe('formatBroadcastDurationLabel (extra)', () => {
  it('timing がオブジェクトでないプリミティブでも throw せず "-"', () => {
    expect(formatBroadcastDurationLabel('作り物の文字列')).toBe('-');
    expect(formatBroadcastDurationLabel(123)).toBe('-');
    expect(formatBroadcastDurationLabel(true)).toBe('-');
    expect(formatBroadcastDurationLabel(false)).toBe('-');
    expect(formatBroadcastDurationLabel([])).toBe('-');
    expect(formatBroadcastDurationLabel(0)).toBe('-');
  });

  it('durationMinutes の falsy な異常値でも "-"', () => {
    expect(formatBroadcastDurationLabel({ durationMinutes: NaN, durationMs: 5000 })).toBe('-');
    expect(formatBroadcastDurationLabel({ durationMinutes: false, durationMs: 5000 })).toBe('-');
    expect(formatBroadcastDurationLabel({ durationMinutes: '', durationMs: 5000 })).toBe('-');
    expect(formatBroadcastDurationLabel({ durationMinutes: undefined, durationMs: 5000 })).toBe('-');
  });

  it('durationMinutes が負の小数でも "-"', () => {
    expect(formatBroadcastDurationLabel({ durationMinutes: -0.5, durationMs: 60000 })).toBe('-');
    expect(formatBroadcastDurationLabel({ durationMinutes: -0.1, durationMs: 60000 })).toBe('-');
  });

  it('durationMinutes が正の小数ならガードを通り durationMs で決まる', () => {
    expect(formatBroadcastDurationLabel({ durationMinutes: 0.1, durationMs: 0 })).toBe('0秒');
    expect(formatBroadcastDurationLabel({ durationMinutes: 0.5, durationMs: 30000 })).toBe('30秒');
    expect(
      formatBroadcastDurationLabel({ durationMinutes: Number.MIN_VALUE, durationMs: 1000 })
    ).toBe('1秒');
  });

  it('durationMinutes が文字列の場合は型変換で判定される（既存挙動の固定）', () => {
    // "5" は truthy で "5" <= 0 は false のためガードを通る
    expect(formatBroadcastDurationLabel({ durationMinutes: '5', durationMs: 60000 })).toBe('1分0秒');
    // "0" は truthy だが "0" <= 0 が true のため "-"
    expect(formatBroadcastDurationLabel({ durationMinutes: '0', durationMs: 5000 })).toBe('-');
  });

  it('durationMinutes が Infinity ならガードを通る', () => {
    expect(
      formatBroadcastDurationLabel({ durationMinutes: Infinity, durationMs: 60000 })
    ).toBe('1分0秒');
  });

  it('durationMs が number でない場合は 0 として扱われ "0秒"', () => {
    expect(formatBroadcastDurationLabel({ durationMinutes: 1, durationMs: '60000' })).toBe('0秒');
    expect(formatBroadcastDurationLabel({ durationMinutes: 1, durationMs: null })).toBe('0秒');
    expect(formatBroadcastDurationLabel({ durationMinutes: 1, durationMs: undefined })).toBe('0秒');
    expect(formatBroadcastDurationLabel({ durationMinutes: 1, durationMs: true })).toBe('0秒');
    expect(formatBroadcastDurationLabel({ durationMinutes: 1, durationMs: {} })).toBe('0秒');
    expect(formatBroadcastDurationLabel({ durationMinutes: 1, durationMs: [] })).toBe('0秒');
  });

  it('durationMs が NaN / Infinity / -Infinity の場合の既存挙動', () => {
    expect(formatBroadcastDurationLabel({ durationMinutes: 1, durationMs: NaN })).toBe('NaN秒');
    expect(formatBroadcastDurationLabel({ durationMinutes: 1, durationMs: Infinity })).toBe(
      'Infinity時間NaN分NaN秒'
    );
    expect(formatBroadcastDurationLabel({ durationMinutes: 1, durationMs: -Infinity })).toBe('NaN秒');
  });

  it('durationMs が負の場合の既存挙動', () => {
    expect(formatBroadcastDurationLabel({ durationMinutes: 1, durationMs: -1000 })).toBe('-1秒');
    expect(formatBroadcastDurationLabel({ durationMinutes: 1, durationMs: -61000 })).toBe('-1秒');
    expect(formatBroadcastDurationLabel({ durationMinutes: 1, durationMs: -1500 })).toBe('-1秒');
    // Math.round(-0.5) は -0 になるため "0秒"
    expect(formatBroadcastDurationLabel({ durationMinutes: 1, durationMs: -500 })).toBe('0秒');
    expect(formatBroadcastDurationLabel({ durationMinutes: 1, durationMs: -499 })).toBe('0秒');
    // -60 秒は h / m が負で分岐に入らず、s が -0 のため "0秒"
    expect(formatBroadcastDurationLabel({ durationMinutes: 1, durationMs: -60000 })).toBe('0秒');
  });

  it('秒の丸め境界: 499ms / 500ms / 999ms', () => {
    expect(formatBroadcastDurationLabel({ durationMinutes: 1, durationMs: 0 })).toBe('0秒');
    expect(formatBroadcastDurationLabel({ durationMinutes: 1, durationMs: 499 })).toBe('0秒');
    expect(formatBroadcastDurationLabel({ durationMinutes: 1, durationMs: 500 })).toBe('1秒');
    expect(formatBroadcastDurationLabel({ durationMinutes: 1, durationMs: 999 })).toBe('1秒');
  });

  it('durationMs が小数の場合も Math.round で丸められる', () => {
    expect(formatBroadcastDurationLabel({ durationMinutes: 1, durationMs: 1234.56 })).toBe('1秒');
    expect(formatBroadcastDurationLabel({ durationMinutes: 1, durationMs: 1500.5 })).toBe('2秒');
  });

  it('分への繰り上がり境界', () => {
    expect(formatBroadcastDurationLabel({ durationMinutes: 1, durationMs: 59999 })).toBe('1分0秒');
    expect(formatBroadcastDurationLabel({ durationMinutes: 10, durationMs: 599499 })).toBe('9分59秒');
    expect(formatBroadcastDurationLabel({ durationMinutes: 10, durationMs: 599500 })).toBe('10分0秒');
    expect(formatBroadcastDurationLabel({ durationMinutes: 59, durationMs: 3540000 })).toBe('59分0秒');
    expect(formatBroadcastDurationLabel({ durationMinutes: 59, durationMs: 3599000 })).toBe('59分59秒');
  });

  it('時間への繰り上がり境界', () => {
    expect(formatBroadcastDurationLabel({ durationMinutes: 60, durationMs: 3599499 })).toBe('59分59秒');
    expect(formatBroadcastDurationLabel({ durationMinutes: 60, durationMs: 3599500 })).toBe('1時間0分0秒');
    expect(formatBroadcastDurationLabel({ durationMinutes: 60, durationMs: 3600500 })).toBe('1時間0分1秒');
    expect(formatBroadcastDurationLabel({ durationMinutes: 61, durationMs: 3659000 })).toBe('1時間0分59秒');
    expect(formatBroadcastDurationLabel({ durationMinutes: 61, durationMs: 3661000 })).toBe('1時間1分1秒');
  });

  it('24時間境界とその直前', () => {
    expect(formatBroadcastDurationLabel({ durationMinutes: 1440, durationMs: 86399499 })).toBe(
      '23時間59分59秒'
    );
    expect(formatBroadcastDurationLabel({ durationMinutes: 1440, durationMs: 86399999 })).toBe(
      '24時間0分0秒'
    );
    expect(formatBroadcastDurationLabel({ durationMinutes: 1440, durationMs: 86400000 })).toBe(
      '24時間0分0秒'
    );
  });

  it('巨大な durationMs でも分解される', () => {
    // 1e12 ms = 1,000,000,000 秒 = 277777時間46分40秒
    expect(formatBroadcastDurationLabel({ durationMinutes: 1, durationMs: 1e12 })).toBe(
      '277777時間46分40秒'
    );
    expect(
      formatBroadcastDurationLabel({ durationMinutes: 1, durationMs: Number.MAX_SAFE_INTEGER })
    ).toBe('2501999792時間59分1秒');
  });
});
