import { describe, expect, it } from 'vitest';
import { detectOfficialEventRankChange } from './officialEventRankChange.js';

describe('detectOfficialEventRankChange (extra) — 1位境界と小数', () => {
  it('1位が絡む通常変動', () => {
    expect(detectOfficialEventRankChange(2, 1)).toBe('up');
    expect(detectOfficialEventRankChange(1, 2)).toBe('down');
    expect(detectOfficialEventRankChange(1, 1)).toBe('none');
    expect(detectOfficialEventRankChange(1, 100)).toBe('down');
    expect(detectOfficialEventRankChange(100, 1)).toBe('up');
  });

  it('小数はそのまま大小比較される（整数化されない）', () => {
    expect(detectOfficialEventRankChange(3.5, 2.5)).toBe('up');
    expect(detectOfficialEventRankChange(2.5, 3.5)).toBe('down');
    expect(detectOfficialEventRankChange(2.5, 2.5)).toBe('none');
    expect(detectOfficialEventRankChange(3, 2.999)).toBe('up');
    expect(detectOfficialEventRankChange(3, 3.001)).toBe('down');
    expect(detectOfficialEventRankChange(0.5, 0.1)).toBe('up');
    expect(detectOfficialEventRankChange(0.1, 0.5)).toBe('down');
    expect(detectOfficialEventRankChange(0.1, 0.1)).toBe('none');
  });
});

describe('detectOfficialEventRankChange (extra) — 0・負数・-0 の境界', () => {
  it('どちらかが 0 なら順位の組み合わせによらず none', () => {
    expect(detectOfficialEventRankChange(0, 0)).toBe('none');
    expect(detectOfficialEventRankChange(0, 1)).toBe('none');
    expect(detectOfficialEventRankChange(1, 0)).toBe('none');
    expect(detectOfficialEventRankChange(-0, 3)).toBe('none');
    expect(detectOfficialEventRankChange(3, -0)).toBe('none');
    expect(detectOfficialEventRankChange(-0, -0)).toBe('none');
  });

  it('負数は大きさによらず none', () => {
    expect(detectOfficialEventRankChange(-1, -2)).toBe('none');
    expect(detectOfficialEventRankChange(-2, -1)).toBe('none');
    expect(detectOfficialEventRankChange(-100, 1)).toBe('none');
    expect(detectOfficialEventRankChange(1, -100)).toBe('none');
    expect(detectOfficialEventRankChange(-0.5, 1)).toBe('none');
    expect(detectOfficialEventRankChange(1, -0.5)).toBe('none');
  });
});

describe('detectOfficialEventRankChange (extra) — null / undefined / 引数欠落', () => {
  it('片方だけ欠測でも none', () => {
    expect(detectOfficialEventRankChange(undefined, 1)).toBe('none');
    expect(detectOfficialEventRankChange(1, undefined)).toBe('none');
    expect(detectOfficialEventRankChange(null, null)).toBe('none');
    expect(detectOfficialEventRankChange(null, undefined)).toBe('none');
    expect(detectOfficialEventRankChange(undefined, null)).toBe('none');
  });

  it('引数なし・1つだけでも throw せず none', () => {
    expect(detectOfficialEventRankChange()).toBe('none');
    expect(detectOfficialEventRankChange(3)).toBe('none');
    expect(detectOfficialEventRankChange(null)).toBe('none');
  });
});

describe('detectOfficialEventRankChange (extra) — NaN / Infinity', () => {
  it('NaN はどちらの位置でも none', () => {
    expect(detectOfficialEventRankChange(3, NaN)).toBe('none');
    expect(detectOfficialEventRankChange(NaN, NaN)).toBe('none');
    expect(detectOfficialEventRankChange(Number.NaN, 1)).toBe('none');
    expect(detectOfficialEventRankChange(0 / 0, 1)).toBe('none');
  });

  it('Infinity / -Infinity は有限でないため none', () => {
    expect(detectOfficialEventRankChange(Infinity, 1)).toBe('none');
    expect(detectOfficialEventRankChange(1, Infinity)).toBe('none');
    expect(detectOfficialEventRankChange(-Infinity, 1)).toBe('none');
    expect(detectOfficialEventRankChange(1, -Infinity)).toBe('none');
    expect(detectOfficialEventRankChange(Infinity, Infinity)).toBe('none');
    expect(detectOfficialEventRankChange(Infinity, -Infinity)).toBe('none');
  });
});

describe('detectOfficialEventRankChange (extra) — 文字列・空文字・全角・絵文字', () => {
  it('数値文字列でも文字列は変換されず none（Number.isFinite は型を見る）', () => {
    expect(detectOfficialEventRankChange('5', 3)).toBe('none');
    expect(detectOfficialEventRankChange(5, '3')).toBe('none');
    expect(detectOfficialEventRankChange('3', '5')).toBe('none');
    expect(detectOfficialEventRankChange(' 3 ', 1)).toBe('none');
    expect(detectOfficialEventRankChange('1e2', 1)).toBe('none');
  });

  it('空文字・空白文字は none', () => {
    expect(detectOfficialEventRankChange('', 3)).toBe('none');
    expect(detectOfficialEventRankChange(3, '')).toBe('none');
    expect(detectOfficialEventRankChange('', '')).toBe('none');
    expect(detectOfficialEventRankChange(' ', 3)).toBe('none');
    expect(detectOfficialEventRankChange(3, '　')).toBe('none');
  });

  it('全角数字・全角文字は none', () => {
    expect(detectOfficialEventRankChange('３', 1)).toBe('none');
    expect(detectOfficialEventRankChange(3, '１')).toBe('none');
    expect(detectOfficialEventRankChange('５', '３')).toBe('none');
    expect(detectOfficialEventRankChange('三', 1)).toBe('none');
    expect(detectOfficialEventRankChange('１位', 1)).toBe('none');
  });

  it('絵文字を含む入力は none', () => {
    expect(detectOfficialEventRankChange('🥇', 2)).toBe('none');
    expect(detectOfficialEventRankChange(2, '🥇')).toBe('none');
    expect(detectOfficialEventRankChange('🎉', '📉')).toBe('none');
    expect(detectOfficialEventRankChange('3️⃣', 1)).toBe('none');
  });
});

describe('detectOfficialEventRankChange (extra) — boolean / オブジェクト / 配列', () => {
  it('boolean は数値として扱われず none', () => {
    expect(detectOfficialEventRankChange(true, 1)).toBe('none');
    expect(detectOfficialEventRankChange(1, true)).toBe('none');
    expect(detectOfficialEventRankChange(false, 1)).toBe('none');
    expect(detectOfficialEventRankChange(1, false)).toBe('none');
    expect(detectOfficialEventRankChange(true, false)).toBe('none');
  });

  it('オブジェクト・配列は valueOf があっても none', () => {
    expect(detectOfficialEventRankChange({}, 1)).toBe('none');
    expect(detectOfficialEventRankChange(1, {})).toBe('none');
    expect(detectOfficialEventRankChange([], 1)).toBe('none');
    expect(detectOfficialEventRankChange([3], 1)).toBe('none');
    expect(detectOfficialEventRankChange(3, [1])).toBe('none');
    expect(detectOfficialEventRankChange({ valueOf: () => 3 }, 1)).toBe('none');
  });

  it('BigInt は有限数チェックを通らず none', () => {
    expect(detectOfficialEventRankChange(3n, 1)).toBe('none');
    expect(detectOfficialEventRankChange(3, 1n)).toBe('none');
    expect(detectOfficialEventRankChange(3n, 1n)).toBe('none');
  });
});

describe('detectOfficialEventRankChange (extra) — 巨大な値・極小の正数', () => {
  it('大きな順位でも大小比較は通常どおり', () => {
    expect(detectOfficialEventRankChange(1_000_000, 999_999)).toBe('up');
    expect(detectOfficialEventRankChange(999_999, 1_000_000)).toBe('down');
    expect(detectOfficialEventRankChange(1_000_000, 1_000_000)).toBe('none');
    expect(detectOfficialEventRankChange(1e9, 1)).toBe('up');
    expect(detectOfficialEventRankChange(1, 1e9)).toBe('down');
  });

  it('MAX_SAFE_INTEGER 付近', () => {
    const max = Number.MAX_SAFE_INTEGER;
    expect(detectOfficialEventRankChange(max, max - 1)).toBe('up');
    expect(detectOfficialEventRankChange(max - 1, max)).toBe('down');
    expect(detectOfficialEventRankChange(max, max)).toBe('none');
  });

  it('MAX_VALUE でも有限なら比較される', () => {
    expect(detectOfficialEventRankChange(Number.MAX_VALUE, 1)).toBe('up');
    expect(detectOfficialEventRankChange(1, Number.MAX_VALUE)).toBe('down');
    expect(detectOfficialEventRankChange(Number.MAX_VALUE, Number.MAX_VALUE)).toBe('none');
    expect(detectOfficialEventRankChange(1e308, 1e307)).toBe('up');
    expect(detectOfficialEventRankChange(1e307, 1e308)).toBe('down');
  });

  it('MIN_VALUE（最小の正数）は 0 より大きいため有効な順位として比較される', () => {
    expect(detectOfficialEventRankChange(2, Number.MIN_VALUE)).toBe('up');
    expect(detectOfficialEventRankChange(Number.MIN_VALUE, 2)).toBe('down');
    expect(detectOfficialEventRankChange(Number.MIN_VALUE, Number.MIN_VALUE)).toBe('none');
  });
});
