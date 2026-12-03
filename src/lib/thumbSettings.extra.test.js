import { describe, it, expect } from 'vitest';
import {
  THUMB_INTERVAL_PRESET_MS,
  THUMB_INTERVAL_E2E_MS,
  normalizeThumbIntervalMs,
  normalizeThumbIntervalMsForHost,
  isThumbAutoEnabled,
} from './thumbSettings.js';

describe('THUMB_INTERVAL_PRESET_MS / THUMB_INTERVAL_E2E_MS', () => {
  it('preset は 0 / 30000 / 60000 / 300000 の順である', () => {
    expect(THUMB_INTERVAL_PRESET_MS).toEqual([0, 30_000, 60_000, 300_000]);
    expect(THUMB_INTERVAL_PRESET_MS.length).toBe(4);
    expect(THUMB_INTERVAL_PRESET_MS[0]).toBe(0);
    expect(THUMB_INTERVAL_PRESET_MS[1]).toBe(30_000);
    expect(THUMB_INTERVAL_PRESET_MS[2]).toBe(60_000);
    expect(THUMB_INTERVAL_PRESET_MS[3]).toBe(300_000);
  });

  it('preset は凍結されている', () => {
    expect(Object.isFrozen(THUMB_INTERVAL_PRESET_MS)).toBe(true);
  });

  it('E2E 用間隔は 2000 である', () => {
    expect(THUMB_INTERVAL_E2E_MS).toBe(2_000);
  });
});

describe('normalizeThumbIntervalMs - 許可値', () => {
  it('preset の数値はそのまま返す', () => {
    expect(normalizeThumbIntervalMs(0)).toBe(0);
    expect(normalizeThumbIntervalMs(30_000)).toBe(30_000);
    expect(normalizeThumbIntervalMs(60_000)).toBe(60_000);
    expect(normalizeThumbIntervalMs(300_000)).toBe(300_000);
  });

  it('preset と等しい数値表現もそのまま返す', () => {
    expect(normalizeThumbIntervalMs(30000.0)).toBe(30_000);
    expect(normalizeThumbIntervalMs(3e4)).toBe(30_000);
    expect(normalizeThumbIntervalMs(6e4)).toBe(60_000);
    expect(normalizeThumbIntervalMs(30000n)).toBe(30_000);
  });

  it('数字の文字列は数にして通す', () => {
    expect(normalizeThumbIntervalMs('0')).toBe(0);
    expect(normalizeThumbIntervalMs('30000')).toBe(30_000);
    expect(normalizeThumbIntervalMs('60000')).toBe(60_000);
    expect(normalizeThumbIntervalMs('300000')).toBe(300_000);
    expect(normalizeThumbIntervalMs(' 30000 ')).toBe(30_000);
    expect(normalizeThumbIntervalMs('30000.0')).toBe(30_000);
    expect(normalizeThumbIntervalMs('0x7530')).toBe(30_000);
  });

  it('Number で preset になる配列は通す', () => {
    expect(normalizeThumbIntervalMs([30000])).toBe(30_000);
    expect(normalizeThumbIntervalMs(['60000'])).toBe(60_000);
    expect(normalizeThumbIntervalMs([])).toBe(0);
  });
});

describe('normalizeThumbIntervalMs - 境界値と非許可値', () => {
  it('preset の前後の値は 0 になる', () => {
    expect(normalizeThumbIntervalMs(1)).toBe(0);
    expect(normalizeThumbIntervalMs(1999)).toBe(0);
    expect(normalizeThumbIntervalMs(2000)).toBe(0);
    expect(normalizeThumbIntervalMs(2001)).toBe(0);
    expect(normalizeThumbIntervalMs(29999)).toBe(0);
    expect(normalizeThumbIntervalMs(30001)).toBe(0);
    expect(normalizeThumbIntervalMs(59999)).toBe(0);
    expect(normalizeThumbIntervalMs(60001)).toBe(0);
    expect(normalizeThumbIntervalMs(299999)).toBe(0);
    expect(normalizeThumbIntervalMs(300001)).toBe(0);
  });

  it('小数や中途半端な値は 0 になる', () => {
    expect(normalizeThumbIntervalMs(0.5)).toBe(0);
    expect(normalizeThumbIntervalMs(30000.5)).toBe(0);
    expect(normalizeThumbIntervalMs('30000.5')).toBe(0);
  });

  it('負の値は 0 になる', () => {
    expect(normalizeThumbIntervalMs(-1)).toBe(0);
    expect(normalizeThumbIntervalMs(-30000)).toBe(0);
    expect(normalizeThumbIntervalMs('-30000')).toBe(0);
    expect(normalizeThumbIntervalMs(-0.1)).toBe(0);
  });

  it('巨大な値は 0 になる', () => {
    expect(normalizeThumbIntervalMs(1e5)).toBe(0);
    expect(normalizeThumbIntervalMs(1e308)).toBe(0);
    expect(normalizeThumbIntervalMs(Number.MAX_VALUE)).toBe(0);
    expect(normalizeThumbIntervalMs(Number.MAX_SAFE_INTEGER)).toBe(0);
    expect(normalizeThumbIntervalMs('999999999999999999999')).toBe(0);
    expect(normalizeThumbIntervalMs(300000n * 10n)).toBe(0);
  });
});

describe('normalizeThumbIntervalMs - 異常な入力', () => {
  it('NaN / Infinity は 0 になる', () => {
    expect(normalizeThumbIntervalMs(NaN)).toBe(0);
    expect(normalizeThumbIntervalMs(Infinity)).toBe(0);
    expect(normalizeThumbIntervalMs(-Infinity)).toBe(0);
    expect(normalizeThumbIntervalMs('NaN')).toBe(0);
    expect(normalizeThumbIntervalMs('Infinity')).toBe(0);
  });

  it('null / undefined / 空文字は 0 になる', () => {
    expect(normalizeThumbIntervalMs(null)).toBe(0);
    expect(normalizeThumbIntervalMs(undefined)).toBe(0);
    expect(normalizeThumbIntervalMs()).toBe(0);
    expect(normalizeThumbIntervalMs('')).toBe(0);
    expect(normalizeThumbIntervalMs('   ')).toBe(0);
    expect(normalizeThumbIntervalMs('\t\n')).toBe(0);
  });

  it('真偽値は preset にならないので 0 になる', () => {
    expect(normalizeThumbIntervalMs(true)).toBe(0);
    expect(normalizeThumbIntervalMs(false)).toBe(0);
    expect(normalizeThumbIntervalMs('true')).toBe(0);
    expect(normalizeThumbIntervalMs('false')).toBe(0);
  });

  it('オブジェクトは原則 0 になる', () => {
    expect(normalizeThumbIntervalMs({})).toBe(0);
    expect(normalizeThumbIntervalMs({ value: 30000 })).toBe(0);
    expect(normalizeThumbIntervalMs([2000])).toBe(0);
    expect(normalizeThumbIntervalMs([30000, 60000])).toBe(0);
  });

  it('数値として読めない文字列は 0 になる', () => {
    expect(normalizeThumbIntervalMs('abc')).toBe(0);
    expect(normalizeThumbIntervalMs('30,000')).toBe(0);
    expect(normalizeThumbIntervalMs('30000ms')).toBe(0);
    expect(normalizeThumbIntervalMs('30 000')).toBe(0);
    expect(normalizeThumbIntervalMs('--30000')).toBe(0);
  });

  it('全角文字は 0 になる', () => {
    expect(normalizeThumbIntervalMs('３００００')).toBe(0);
    expect(normalizeThumbIntervalMs('６００００')).toBe(0);
    expect(normalizeThumbIntervalMs('３００００円')).toBe(0);
    expect(normalizeThumbIntervalMs('　')).toBe(0);
  });

  it('絵文字を含む文字列は 0 になる', () => {
    expect(normalizeThumbIntervalMs('🍣')).toBe(0);
    expect(normalizeThumbIntervalMs('🍣30000')).toBe(0);
    expect(normalizeThumbIntervalMs('30000🍣')).toBe(0);
    expect(normalizeThumbIntervalMs('✨')).toBe(0);
  });
});

describe('normalizeThumbIntervalMsForHost - ローカルホストでの E2E 許可', () => {
  it('localhost では 2000 を数でも文字列でも許す', () => {
    expect(normalizeThumbIntervalMsForHost(2000, 'localhost')).toBe(2_000);
    expect(normalizeThumbIntervalMsForHost('2000', 'localhost')).toBe(2_000);
    expect(normalizeThumbIntervalMsForHost(2000.0, 'localhost')).toBe(2_000);
    expect(normalizeThumbIntervalMsForHost(' 2000 ', 'localhost')).toBe(2_000);
  });

  it('hostname の大文字小文字は区別しない', () => {
    expect(normalizeThumbIntervalMsForHost(2000, 'LOCALHOST')).toBe(2_000);
    expect(normalizeThumbIntervalMsForHost(2000, 'LocalHost')).toBe(2_000);
    expect(normalizeThumbIntervalMsForHost('2000', 'LoCaLhOsT')).toBe(2_000);
  });

  it('127.0.0.1 では 2000 を許す', () => {
    expect(normalizeThumbIntervalMsForHost(2000, '127.0.0.1')).toBe(2_000);
    expect(normalizeThumbIntervalMsForHost('2000', '127.0.0.1')).toBe(2_000);
  });

  it('ローカルでも他の値は normalizeThumbIntervalMs と同じ結果になる', () => {
    expect(normalizeThumbIntervalMsForHost(0, 'localhost')).toBe(0);
    expect(normalizeThumbIntervalMsForHost(30_000, 'localhost')).toBe(30_000);
    expect(normalizeThumbIntervalMsForHost('30000', 'localhost')).toBe(30_000);
    expect(normalizeThumbIntervalMsForHost(60_000, '127.0.0.1')).toBe(60_000);
    expect(normalizeThumbIntervalMsForHost(300_000, 'localhost')).toBe(300_000);
    expect(normalizeThumbIntervalMsForHost(1999, 'localhost')).toBe(0);
    expect(normalizeThumbIntervalMsForHost(2001, 'localhost')).toBe(0);
    expect(normalizeThumbIntervalMsForHost(29999, 'localhost')).toBe(0);
    expect(normalizeThumbIntervalMsForHost(-1, 'localhost')).toBe(0);
    expect(normalizeThumbIntervalMsForHost(NaN, 'localhost')).toBe(0);
    expect(normalizeThumbIntervalMsForHost(Infinity, 'localhost')).toBe(0);
    expect(normalizeThumbIntervalMsForHost(true, 'localhost')).toBe(0);
    expect(normalizeThumbIntervalMsForHost(null, 'localhost')).toBe(0);
    expect(normalizeThumbIntervalMsForHost(undefined, 'localhost')).toBe(0);
    expect(normalizeThumbIntervalMsForHost('', 'localhost')).toBe(0);
    expect(normalizeThumbIntervalMsForHost({}, 'localhost')).toBe(0);
    expect(normalizeThumbIntervalMsForHost('２０００', 'localhost')).toBe(0);
    expect(normalizeThumbIntervalMsForHost('🍣', 'localhost')).toBe(0);
    expect(normalizeThumbIntervalMsForHost(1e308, 'localhost')).toBe(0);
  });
});

describe('normalizeThumbIntervalMsForHost - ローカル以外のホスト', () => {
  it('他のホストでは 2000 は 0 になる', () => {
    expect(normalizeThumbIntervalMsForHost(2000, 'example.com')).toBe(0);
    expect(normalizeThumbIntervalMsForHost('2000', 'example.com')).toBe(0);
    expect(normalizeThumbIntervalMsForHost(2000, 'tsuioku-no-kirameki.com')).toBe(0);
    expect(normalizeThumbIntervalMsForHost(2000, '192.168.0.1')).toBe(0);
    expect(normalizeThumbIntervalMsForHost(2000, '::1')).toBe(0);
    expect(normalizeThumbIntervalMsForHost(2000, 'localhost.example.com')).toBe(0);
    expect(normalizeThumbIntervalMsForHost(2000, 'mylocalhost')).toBe(0);
  });

  it('前後に空白やポートが付いたホスト名はローカル扱いにならない', () => {
    expect(normalizeThumbIntervalMsForHost(2000, ' localhost')).toBe(0);
    expect(normalizeThumbIntervalMsForHost(2000, 'localhost ')).toBe(0);
    expect(normalizeThumbIntervalMsForHost(2000, 'localhost:5173')).toBe(0);
    expect(normalizeThumbIntervalMsForHost(2000, '127.0.0.1:5173')).toBe(0);
    expect(normalizeThumbIntervalMsForHost(2000, '127.0.0.2')).toBe(0);
  });

  it('null / undefined / 空のホストでは 2000 は 0 になる', () => {
    expect(normalizeThumbIntervalMsForHost(2000, null)).toBe(0);
    expect(normalizeThumbIntervalMsForHost(2000, undefined)).toBe(0);
    expect(normalizeThumbIntervalMsForHost(2000)).toBe(0);
    expect(normalizeThumbIntervalMsForHost(2000, '')).toBe(0);
    expect(normalizeThumbIntervalMsForHost('2000', null)).toBe(0);
  });

  it('他のホストでも preset は通常どおり通る', () => {
    expect(normalizeThumbIntervalMsForHost(0, 'example.com')).toBe(0);
    expect(normalizeThumbIntervalMsForHost(30_000, 'example.com')).toBe(30_000);
    expect(normalizeThumbIntervalMsForHost('60000', 'example.com')).toBe(60_000);
    expect(normalizeThumbIntervalMsForHost(300_000, null)).toBe(300_000);
    expect(normalizeThumbIntervalMsForHost(29999, 'example.com')).toBe(0);
    expect(normalizeThumbIntervalMsForHost(-1, 'example.com')).toBe(0);
    expect(normalizeThumbIntervalMsForHost('🍣', 'example.com')).toBe(0);
  });
});

describe('isThumbAutoEnabled', () => {
  it('厳密に true のときだけ true を返す', () => {
    expect(isThumbAutoEnabled(true)).toBe(true);
  });

  it('true 以外はすべて false を返す', () => {
    expect(isThumbAutoEnabled(false)).toBe(false);
    expect(isThumbAutoEnabled('true')).toBe(false);
    expect(isThumbAutoEnabled('TRUE')).toBe(false);
    expect(isThumbAutoEnabled(1)).toBe(false);
    expect(isThumbAutoEnabled(0)).toBe(false);
    expect(isThumbAutoEnabled(-1)).toBe(false);
    expect(isThumbAutoEnabled(null)).toBe(false);
    expect(isThumbAutoEnabled(undefined)).toBe(false);
    expect(isThumbAutoEnabled()).toBe(false);
    expect(isThumbAutoEnabled('')).toBe(false);
    expect(isThumbAutoEnabled('🍣')).toBe(false);
    expect(isThumbAutoEnabled({})).toBe(false);
    expect(isThumbAutoEnabled([])).toBe(false);
    expect(isThumbAutoEnabled(NaN)).toBe(false);
  });
});