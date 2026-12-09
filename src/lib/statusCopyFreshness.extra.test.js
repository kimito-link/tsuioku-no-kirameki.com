import { describe, it, expect } from 'vitest';
import {
  STATUS_COPY_STALE_SEC,
  buildStatusCopyStaleBanner,
  buildStatusCopyButtonLabel,
} from './statusCopyFreshness.js';

describe('STATUS_COPY_STALE_SEC', () => {
  it('is 20', () => {
    expect(STATUS_COPY_STALE_SEC).toBe(20);
  });
});

describe('buildStatusCopyStaleBanner - fresh cases return empty string', () => {
  it('returns "" for 0, 1 and 19', () => {
    expect(buildStatusCopyStaleBanner(0)).toBe('');
    expect(buildStatusCopyStaleBanner(1)).toBe('');
    expect(buildStatusCopyStaleBanner(19)).toBe('');
  });

  it('returns "" for 19.9 and 19.999 (floored to 19)', () => {
    expect(buildStatusCopyStaleBanner(19.9)).toBe('');
    expect(buildStatusCopyStaleBanner(19.999)).toBe('');
  });

  it('returns "" for negative values (clamped to 0)', () => {
    expect(buildStatusCopyStaleBanner(-1)).toBe('');
    expect(buildStatusCopyStaleBanner(-20)).toBe('');
    expect(buildStatusCopyStaleBanner(-100)).toBe('');
    expect(buildStatusCopyStaleBanner(-0.5)).toBe('');
  });

  it('returns "" for null / undefined / empty string', () => {
    expect(buildStatusCopyStaleBanner(null)).toBe('');
    expect(buildStatusCopyStaleBanner(undefined)).toBe('');
    expect(buildStatusCopyStaleBanner('')).toBe('');
    expect(buildStatusCopyStaleBanner()).toBe('');
  });

  it('returns "" for non-numeric strings, full-width digits and emoji', () => {
    expect(buildStatusCopyStaleBanner('x')).toBe('');
    expect(buildStatusCopyStaleBanner('abc')).toBe('');
    expect(buildStatusCopyStaleBanner('２０')).toBe('');
    expect(buildStatusCopyStaleBanner('１９')).toBe('');
    expect(buildStatusCopyStaleBanner('😀')).toBe('');
    expect(buildStatusCopyStaleBanner('⚠️')).toBe('');
    expect(buildStatusCopyStaleBanner(' ')).toBe('');
  });

  it('returns "" for NaN, false, empty array and plain object', () => {
    expect(buildStatusCopyStaleBanner(NaN)).toBe('');
    expect(buildStatusCopyStaleBanner(false)).toBe('');
    expect(buildStatusCopyStaleBanner([])).toBe('');
    expect(buildStatusCopyStaleBanner({})).toBe('');
  });

  it('returns "" for boolean true (Number(true) === 1)', () => {
    expect(buildStatusCopyStaleBanner(true)).toBe('');
  });
});

describe('buildStatusCopyStaleBanner - stale threshold at 20', () => {
  it('returns the exact full text for 20 seconds', () => {
    const expected =
      '⚠️ この状態速報は【20秒前の値】です(ストレージ混雑で更新が追いついていません)。\n' +
      '   「今どうなっているか」の判断には使えません。特に次は誤読しやすいので注意:\n' +
      '     ・「間引きN件」「検知N件」等の累計値は配信開始からの合計で、直近の勢いではない\n' +
      '   → 判定し直すには、混雑が引いてからもう一度コピーしてください。\n\n';
    expect(buildStatusCopyStaleBanner(20)).toBe(expected);
  });

  it('floors fractional seconds: 20.9 shows 20', () => {
    expect(buildStatusCopyStaleBanner(20.9)).toContain('【20秒前の値】');
    expect(buildStatusCopyStaleBanner(25.7)).toContain('【25秒前の値】');
  });

  it('accepts numeric strings', () => {
    expect(buildStatusCopyStaleBanner('20')).toContain('【20秒前の値】');
    expect(buildStatusCopyStaleBanner(' 20 ')).toContain('【20秒前の値】');
    expect(buildStatusCopyStaleBanner('20.9')).toContain('【20秒前の値】');
    expect(buildStatusCopyStaleBanner('0x14')).toContain('【20秒前の値】');
    expect(buildStatusCopyStaleBanner([20])).toContain('【20秒前の値】');
  });

  it('starts with the warning line and ends with a blank line', () => {
    const banner = buildStatusCopyStaleBanner(20);
    expect(banner.startsWith('⚠️ この状態速報は【20秒前の値】です')).toBe(true);
    expect(banner.endsWith('\n\n')).toBe(true);
    expect(banner.endsWith('\n\n\n')).toBe(false);
  });

  it('has 6 elements when split by \\n for 20 to 89 seconds', () => {
    expect(buildStatusCopyStaleBanner(20).split('\n')).toHaveLength(6);
    expect(buildStatusCopyStaleBanner(89).split('\n')).toHaveLength(6);
    expect(buildStatusCopyStaleBanner(89.9).split('\n')).toHaveLength(6);
  });

  it('does not include the voice-diag line below 90 seconds', () => {
    expect(buildStatusCopyStaleBanner(20)).not.toContain('読み上げ追従');
    expect(buildStatusCopyStaleBanner(89)).not.toContain('読み上げ追従');
    expect(buildStatusCopyStaleBanner(89)).not.toContain('会場休止中');
  });

  it('includes the cumulative-count caution line for any stale age', () => {
    expect(buildStatusCopyStaleBanner(20)).toContain(
      '     ・「間引きN件」「検知N件」等の累計値は配信開始からの合計で、直近の勢いではない',
    );
    expect(buildStatusCopyStaleBanner(45)).toContain(
      '   → 判定し直すには、混雑が引いてからもう一度コピーしてください。',
    );
  });
});

describe('buildStatusCopyStaleBanner - voice diag line at 90 seconds', () => {
  it('has 7 elements when split by \\n at 90 seconds', () => {
    expect(buildStatusCopyStaleBanner(90).split('\n')).toHaveLength(7);
    expect(buildStatusCopyStaleBanner(90.0).split('\n')).toHaveLength(7);
    expect(buildStatusCopyStaleBanner(91).split('\n')).toHaveLength(7);
  });

  it('includes the exact voice-diag line at 90 seconds', () => {
    const banner = buildStatusCopyStaleBanner(90);
    expect(banner).toContain('【90秒前の値】');
    expect(banner).toContain(
      '     ・読み上げ追従「会場休止中」= 会場が止まったのではなく、計器が90秒より古いという意味',
    );
  });

  it('places the voice-diag line before the cumulative-count line', () => {
    const lines = buildStatusCopyStaleBanner(90).split('\n');
    expect(lines[0]).toBe(
      '⚠️ この状態速報は【90秒前の値】です(ストレージ混雑で更新が追いついていません)。',
    );
    expect(lines[1]).toBe(
      '   「今どうなっているか」の判断には使えません。特に次は誤読しやすいので注意:',
    );
    expect(lines[2]).toBe(
      '     ・読み上げ追従「会場休止中」= 会場が止まったのではなく、計器が90秒より古いという意味',
    );
    expect(lines[3]).toBe(
      '     ・「間引きN件」「検知N件」等の累計値は配信開始からの合計で、直近の勢いではない',
    );
    expect(lines[4]).toBe(
      '   → 判定し直すには、混雑が引いてからもう一度コピーしてください。',
    );
    expect(lines[5]).toBe('');
    expect(lines[6]).toBe('');
  });

  it('keeps the voice-diag line for huge ages', () => {
    const banner = buildStatusCopyStaleBanner(1000000);
    expect(banner).toContain('【1000000秒前の値】');
    expect(banner).toContain('読み上げ追従「会場休止中」');
    expect(banner.split('\n')).toHaveLength(7);
  });

  it('handles very large finite numbers', () => {
    expect(buildStatusCopyStaleBanner(1e9)).toContain('【1000000000秒前の値】');
    expect(buildStatusCopyStaleBanner(Number.MAX_SAFE_INTEGER)).toContain(
      `【${Number.MAX_SAFE_INTEGER}秒前の値】`,
    );
  });

  it('handles Infinity as an infinitely old value', () => {
    const banner = buildStatusCopyStaleBanner(Infinity);
    expect(banner).toContain('【Infinity秒前の値】');
    expect(banner.split('\n')).toHaveLength(7);
  });
});

describe('buildStatusCopyButtonLabel - clipboard / execCommand', () => {
  it('returns the fresh label for clipboard when fresh', () => {
    expect(buildStatusCopyButtonLabel('clipboard', 0)).toEqual({
      label: 'コピーしました ✓ そのまま貼ってください',
      stale: false,
    });
    expect(buildStatusCopyButtonLabel('clipboard', 19)).toEqual({
      label: 'コピーしました ✓ そのまま貼ってください',
      stale: false,
    });
    expect(buildStatusCopyButtonLabel('clipboard', 19.9)).toEqual({
      label: 'コピーしました ✓ そのまま貼ってください',
      stale: false,
    });
  });

  it('returns the fresh label for execCommand when fresh', () => {
    expect(buildStatusCopyButtonLabel('execCommand', 0)).toEqual({
      label: 'コピーしました ✓ そのまま貼ってください',
      stale: false,
    });
    expect(buildStatusCopyButtonLabel('execCommand', 10)).toEqual({
      label: 'コピーしました ✓ そのまま貼ってください',
      stale: false,
    });
  });

  it('returns the stale label with floored seconds at and above 20', () => {
    expect(buildStatusCopyButtonLabel('clipboard', 20)).toEqual({
      label: '⚠ 20秒前の値をコピーしました(古い可能性)',
      stale: true,
    });
    expect(buildStatusCopyButtonLabel('clipboard', 25.7)).toEqual({
      label: '⚠ 25秒前の値をコピーしました(古い可能性)',
      stale: true,
    });
    expect(buildStatusCopyButtonLabel('execCommand', 25.7)).toEqual({
      label: '⚠ 25秒前の値をコピーしました(古い可能性)',
      stale: true,
    });
    expect(buildStatusCopyButtonLabel('execCommand', 100)).toEqual({
      label: '⚠ 100秒前の値をコピーしました(古い可能性)',
      stale: true,
    });
  });

  it('treats negative, null, undefined and non-numeric ages as 0 / fresh', () => {
    const fresh = {
      label: 'コピーしました ✓ そのまま貼ってください',
      stale: false,
    };
    expect(buildStatusCopyButtonLabel('clipboard', -1)).toEqual(fresh);
    expect(buildStatusCopyButtonLabel('clipboard', -100)).toEqual(fresh);
    expect(buildStatusCopyButtonLabel('clipboard', null)).toEqual(fresh);
    expect(buildStatusCopyButtonLabel('clipboard', undefined)).toEqual(fresh);
    expect(buildStatusCopyButtonLabel('clipboard', '')).toEqual(fresh);
    expect(buildStatusCopyButtonLabel('clipboard', 'x')).toEqual(fresh);
    expect(buildStatusCopyButtonLabel('clipboard', '２０')).toEqual(fresh);
    expect(buildStatusCopyButtonLabel('clipboard', '😀')).toEqual(fresh);
    expect(buildStatusCopyButtonLabel('clipboard', NaN)).toEqual(fresh);
  });

  it('accepts numeric string ages', () => {
    expect(buildStatusCopyButtonLabel('clipboard', '20')).toEqual({
      label: '⚠ 20秒前の値をコピーしました(古い可能性)',
      stale: true,
    });
    expect(buildStatusCopyButtonLabel('clipboard', '19')).toEqual({
      label: 'コピーしました ✓ そのまま貼ってください',
      stale: false,
    });
  });

  it('handles huge and infinite ages', () => {
    expect(buildStatusCopyButtonLabel('clipboard', 1000000)).toEqual({
      label: '⚠ 1000000秒前の値をコピーしました(古い可能性)',
      stale: true,
    });
    expect(buildStatusCopyButtonLabel('clipboard', Infinity)).toEqual({
      label: '⚠ Infinity秒前の値をコピーしました(古い可能性)',
      stale: true,
    });
  });
});

describe('buildStatusCopyButtonLabel - selected', () => {
  it('returns the fresh selected label when fresh', () => {
    expect(buildStatusCopyButtonLabel('selected', 0)).toEqual({
      label: '選択しました→Ctrl+C',
      stale: false,
    });
    expect(buildStatusCopyButtonLabel('selected', 19.9)).toEqual({
      label: '選択しました→Ctrl+C',
      stale: false,
    });
    expect(buildStatusCopyButtonLabel('selected', -5)).toEqual({
      label: '選択しました→Ctrl+C',
      stale: false,
    });
    expect(buildStatusCopyButtonLabel('selected', null)).toEqual({
      label: '選択しました→Ctrl+C',
      stale: false,
    });
  });

  it('returns the stale selected label at and above 20', () => {
    expect(buildStatusCopyButtonLabel('selected', 20)).toEqual({
      label: '⚠ 20秒前の値を選択→Ctrl+C',
      stale: true,
    });
    expect(buildStatusCopyButtonLabel('selected', 25.7)).toEqual({
      label: '⚠ 25秒前の値を選択→Ctrl+C',
      stale: true,
    });
    expect(buildStatusCopyButtonLabel('selected', 90)).toEqual({
      label: '⚠ 90秒前の値を選択→Ctrl+C',
      stale: true,
    });
  });
});

describe('buildStatusCopyButtonLabel - other outcomes', () => {
  it('returns the failure label for "failed", keeping stale from the age', () => {
    expect(buildStatusCopyButtonLabel('failed', 0)).toEqual({
      label: 'コピーできませんでした',
      stale: false,
    });
    expect(buildStatusCopyButtonLabel('failed', 19)).toEqual({
      label: 'コピーできませんでした',
      stale: false,
    });
    expect(buildStatusCopyButtonLabel('failed', 100)).toEqual({
      label: 'コピーできませんでした',
      stale: true,
    });
    expect(buildStatusCopyButtonLabel('failed', 20)).toEqual({
      label: 'コピーできませんでした',
      stale: true,
    });
  });

  it('returns the failure label for unknown, empty and non-string outcomes', () => {
    const freshFail = { label: 'コピーできませんでした', stale: false };
    expect(buildStatusCopyButtonLabel('unknown', 0)).toEqual(freshFail);
    expect(buildStatusCopyButtonLabel('', 0)).toEqual(freshFail);
    expect(buildStatusCopyButtonLabel(null, 0)).toEqual(freshFail);
    expect(buildStatusCopyButtonLabel(undefined, 0)).toEqual(freshFail);
    expect(buildStatusCopyButtonLabel(0, 0)).toEqual(freshFail);
    expect(buildStatusCopyButtonLabel(123, 0)).toEqual(freshFail);
    expect(buildStatusCopyButtonLabel({}, 0)).toEqual(freshFail);
    expect(buildStatusCopyButtonLabel([], 0)).toEqual(freshFail);
  });

  it('is case- and whitespace-sensitive for outcome', () => {
    const freshFail = { label: 'コピーできませんでした', stale: false };
    expect(buildStatusCopyButtonLabel('CLIPBOARD', 0)).toEqual(freshFail);
    expect(buildStatusCopyButtonLabel('Clipboard', 0)).toEqual(freshFail);
    expect(buildStatusCopyButtonLabel(' clipboard', 0)).toEqual(freshFail);
    expect(buildStatusCopyButtonLabel('clipboard ', 0)).toEqual(freshFail);
    expect(buildStatusCopyButtonLabel('SELECTED', 0)).toEqual(freshFail);
    expect(buildStatusCopyButtonLabel('ｃｌｉｐｂｏａｒｄ', 0)).toEqual(freshFail);
    expect(buildStatusCopyButtonLabel('😀', 0)).toEqual(freshFail);
  });

  it('still reports stale true for unknown outcomes with a stale age', () => {
    expect(buildStatusCopyButtonLabel('unknown', 100)).toEqual({
      label: 'コピーできませんでした',
      stale: true,
    });
    expect(buildStatusCopyButtonLabel('', 25.7)).toEqual({
      label: 'コピーできませんでした',
      stale: true,
    });
    expect(buildStatusCopyButtonLabel(null, 90)).toEqual({
      label: 'コピーできませんでした',
      stale: true,
    });
    expect(buildStatusCopyButtonLabel('failed', -10)).toEqual({
      label: 'コピーできませんでした',
      stale: false,
    });
  });
});
