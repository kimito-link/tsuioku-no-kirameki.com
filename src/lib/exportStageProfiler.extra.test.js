import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  formatMsShort,
  createExportStageProfiler,
  logExportStageProfileIfEnabled
} from './exportStageProfiler.js';

describe('formatMsShort', () => {
  it('0未満・数値化できない入力は 0ms になる', () => {
    expect(formatMsShort(0)).toBe('0ms');
    expect(formatMsShort(-0)).toBe('0ms');
    expect(formatMsShort(-5)).toBe('0ms');
    expect(formatMsShort(-999.9)).toBe('0ms');
    expect(formatMsShort('abc')).toBe('0ms');
    expect(formatMsShort('')).toBe('0ms');
    expect(formatMsShort('   ')).toBe('0ms');
    expect(formatMsShort(null)).toBe('0ms');
    expect(formatMsShort(undefined)).toBe('0ms');
    expect(formatMsShort(NaN)).toBe('0ms');
    expect(formatMsShort(-Infinity)).toBe('0ms');
    expect(formatMsShort({})).toBe('0ms');
    expect(formatMsShort([])).toBe('0ms');
    expect(formatMsShort(false)).toBe('0ms');
  });

  it('全角文字・絵文字の文字列は数値化できず 0ms になる', () => {
    expect(formatMsShort('１２３')).toBe('0ms');
    expect(formatMsShort('１５００')).toBe('0ms');
    expect(formatMsShort('あ')).toBe('0ms');
    expect(formatMsShort('🚀')).toBe('0ms');
    expect(formatMsShort('100ms')).toBe('0ms');
    expect(formatMsShort('1,500')).toBe('0ms');
  });

  it('1000未満は四捨五入して Nms になる', () => {
    expect(formatMsShort(1)).toBe('1ms');
    expect(formatMsShort(0.4)).toBe('0ms');
    expect(formatMsShort(0.5)).toBe('1ms');
    expect(formatMsShort(10)).toBe('10ms');
    expect(formatMsShort(999)).toBe('999ms');
    expect(formatMsShort(999.4)).toBe('999ms');
    expect(formatMsShort(999.49)).toBe('999ms');
    expect(formatMsShort('999.4')).toBe('999ms');
    expect(formatMsShort('500')).toBe('500ms');
    expect(formatMsShort(true)).toBe('1ms');
  });

  it('1000以上は0.1秒単位に丸めた秒になる', () => {
    expect(formatMsShort(1000)).toBe('1s');
    expect(formatMsShort(1049)).toBe('1s');
    expect(formatMsShort(999.5)).toBe('1s');
    expect(formatMsShort(999.9)).toBe('1s');
    expect(formatMsShort(1050)).toBe('1.1s');
    expect(formatMsShort(1049.5)).toBe('1.1s');
    expect(formatMsShort(1500)).toBe('1.5s');
    expect(formatMsShort('1500')).toBe('1.5s');
    expect(formatMsShort(' 1500 ')).toBe('1.5s');
    expect(formatMsShort(12345)).toBe('12.3s');
    expect(formatMsShort(59999)).toBe('60s');
    expect(formatMsShort(60000)).toBe('60s');
    expect(formatMsShort(60004)).toBe('60s');
  });

  it('Infinity と巨大な値はそのまま秒換算される', () => {
    expect(formatMsShort(Infinity)).toBe('Infinitys');
    expect(formatMsShort('Infinity')).toBe('Infinitys');
    expect(formatMsShort(3600000)).toBe('3600s');
    expect(formatMsShort(1000000000000)).toBe('1000000000s');
    expect(formatMsShort([1500])).toBe('1.5s');
  });
});

describe('createExportStageProfiler', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('mark はひとつ前の mark（最初は生成時刻）からの差を ms に入れる', () => {
    vi.setSystemTime(1000);
    const profiler = createExportStageProfiler();

    vi.setSystemTime(1010);
    profiler.mark('a');
    vi.setSystemTime(2510);
    profiler.mark('b');
    vi.setSystemTime(2510);
    profiler.mark('c');

    expect(profiler.rows()).toEqual([
      { stage: 'a', ms: 10 },
      { stage: 'b', ms: 1500 },
      { stage: 'c', ms: 0 }
    ]);
  });

  it('finish の summary は区切りが " · " で計が全角かっこになる', () => {
    vi.setSystemTime(1000);
    const profiler = createExportStageProfiler();

    vi.setSystemTime(1010);
    profiler.mark('a');
    vi.setSystemTime(2510);
    profiler.mark('b');

    const result = profiler.finish();
    expect(result.summary).toBe('export a 10ms · b 1.5s（計 1.5s）');
    expect(result.rows).toEqual([
      { stage: 'a', ms: 10 },
      { stage: 'b', ms: 1500 }
    ]);
  });

  it('mark が無いときは export（計 0ms） の形になり、label を差し替えられる', () => {
    vi.setSystemTime(5000);
    const profiler = createExportStageProfiler();

    expect(profiler.finish().summary).toBe('export（計 0ms）');
    expect(profiler.finish('dummy-label').summary).toBe('dummy-label（計 0ms）');
    expect(profiler.finish(undefined).summary).toBe('export（計 0ms）');

    vi.setSystemTime(6500);
    expect(profiler.finish().summary).toBe('export（計 1.5s）');
    expect(profiler.finish('').summary).toBe('（計 1.5s）');
  });

  it('mark ありで label に全角文字・絵文字を使える', () => {
    vi.setSystemTime(100);
    const profiler = createExportStageProfiler();
    vi.setSystemTime(110);
    profiler.mark('あ');
    vi.setSystemTime(120);
    profiler.mark('🚀');

    expect(profiler.finish('書き出し🚀').summary).toBe(
      '書き出し🚀 あ 10ms · 🚀 10ms（計 20ms）'
    );
  });

  it("stage が ''・null・undefined・0・false・NaN なら 'stage' になる", () => {
    vi.setSystemTime(1000);
    const profiler = createExportStageProfiler();

    profiler.mark('');
    profiler.mark(null);
    profiler.mark(undefined);
    profiler.mark(0);
    profiler.mark(false);
    profiler.mark(NaN);
    profiler.mark();
    profiler.mark(123);
    profiler.mark('　');

    expect(profiler.rows().map((r) => r.stage)).toEqual([
      'stage',
      'stage',
      'stage',
      'stage',
      'stage',
      'stage',
      'stage',
      '123',
      '　'
    ]);
  });

  it('時計が戻っても ms と合計は 0 になる', () => {
    vi.setSystemTime(2000);
    const profiler = createExportStageProfiler();

    vi.setSystemTime(1500);
    profiler.mark('a');
    expect(profiler.rows()).toEqual([{ stage: 'a', ms: 0 }]);
    expect(profiler.finish().summary).toBe('export a 0ms（計 0ms）');

    vi.setSystemTime(1600);
    profiler.mark('b');
    expect(profiler.rows()).toEqual([
      { stage: 'a', ms: 0 },
      { stage: 'b', ms: 100 }
    ]);
  });

  it('rows() と finish().rows は毎回コピーで、書き換えても中に響かない', () => {
    vi.setSystemTime(1000);
    const profiler = createExportStageProfiler();
    vi.setSystemTime(1010);
    profiler.mark('a');

    const first = profiler.rows();
    const second = profiler.rows();
    expect(first).not.toBe(second);
    expect(first).toEqual(second);

    first.push({ stage: 'dummy', ms: 999 });
    first.length = 0;
    expect(profiler.rows()).toEqual([{ stage: 'a', ms: 10 }]);

    const finished = profiler.finish();
    finished.rows.push({ stage: 'dummy2', ms: 1 });
    finished.rows.length = 0;
    expect(profiler.rows()).toEqual([{ stage: 'a', ms: 10 }]);
    expect(profiler.finish().rows).toEqual([{ stage: 'a', ms: 10 }]);
    expect(profiler.finish().rows).not.toBe(profiler.finish().rows);
  });

  it('finish しても rows は消えず、その後の mark も続けて数える', () => {
    vi.setSystemTime(0);
    const profiler = createExportStageProfiler();
    vi.setSystemTime(10);
    profiler.mark('a');
    expect(profiler.finish().rows).toHaveLength(1);

    vi.setSystemTime(30);
    profiler.mark('b');
    expect(profiler.rows()).toEqual([
      { stage: 'a', ms: 10 },
      { stage: 'b', ms: 20 }
    ]);
    expect(profiler.finish().summary).toBe('export a 10ms · b 20ms（計 30ms）');
  });

  it('複数の profiler は互いに影響しない', () => {
    vi.setSystemTime(1000);
    const first = createExportStageProfiler();
    vi.setSystemTime(2000);
    const second = createExportStageProfiler();

    vi.setSystemTime(2100);
    first.mark('a');
    second.mark('x');

    expect(first.rows()).toEqual([{ stage: 'a', ms: 1100 }]);
    expect(second.rows()).toEqual([{ stage: 'x', ms: 100 }]);
  });
});

describe('logExportStageProfileIfEnabled', () => {
  let tableSpy;
  let logSpy;

  beforeEach(() => {
    tableSpy = vi.spyOn(console, 'table').mockImplementation(() => {});
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    delete globalThis.__nlsExportProfile;
    vi.restoreAllMocks();
  });

  it('フラグが true のときだけ console.table と console.log を呼ぶ', () => {
    const rows = [
      { stage: 'a', ms: 10 },
      { stage: 'ｂ', ms: 1500 },
      { stage: '🚀', ms: 0 }
    ];
    globalThis.__nlsExportProfile = true;

    logExportStageProfileIfEnabled('export', rows);

    expect(tableSpy).toHaveBeenCalledTimes(1);
    expect(tableSpy).toHaveBeenCalledWith([
      { stage: 'a', ms: 10 },
      { stage: 'ｂ', ms: 1500 },
      { stage: '🚀', ms: 0 }
    ]);
    expect(logSpy).toHaveBeenCalledTimes(1);
    expect(logSpy).toHaveBeenCalledWith('[nls export] export', rows);
  });

  it('table には stage と ms だけを渡し、余分な項目は渡さない', () => {
    globalThis.__nlsExportProfile = true;
    const rows = [{ stage: 'a', ms: 10, extra: 'dummy' }];

    logExportStageProfileIfEnabled('dummy-label', rows);

    expect(tableSpy).toHaveBeenCalledWith([{ stage: 'a', ms: 10 }]);
    expect(logSpy).toHaveBeenCalledWith('[nls export] dummy-label', rows);
  });

  it('空配列でもフラグ true なら呼ぶ', () => {
    globalThis.__nlsExportProfile = true;

    logExportStageProfileIfEnabled('export', []);

    expect(tableSpy).toHaveBeenCalledTimes(1);
    expect(tableSpy).toHaveBeenCalledWith([]);
    expect(logSpy).toHaveBeenCalledWith('[nls export] export', []);
  });

  it.each([false, undefined, null, 0, 1, 'true', 'TRUE', {}, []])(
    'フラグが true 以外（%s）のときは呼ばない',
    (value) => {
      globalThis.__nlsExportProfile = value;

      logExportStageProfileIfEnabled('export', [{ stage: 'a', ms: 10 }]);

      expect(tableSpy).not.toHaveBeenCalled();
      expect(logSpy).not.toHaveBeenCalled();
    }
  );

  it('フラグが未設定のときは呼ばない', () => {
    delete globalThis.__nlsExportProfile;

    logExportStageProfileIfEnabled('export', [{ stage: 'a', ms: 10 }]);

    expect(tableSpy).not.toHaveBeenCalled();
    expect(logSpy).not.toHaveBeenCalled();
  });

  it.each([null, undefined, 'not-array', 123, true, {}, NaN])(
    'フラグ true で rows が配列でないもの（%s）でも投げない',
    (rows) => {
      globalThis.__nlsExportProfile = true;

      expect(() => logExportStageProfileIfEnabled('export', rows)).not.toThrow();
      expect(tableSpy).not.toHaveBeenCalled();
      expect(logSpy).not.toHaveBeenCalled();
    }
  );

  it('フラグ true で rows の要素が null を含んでも投げない', () => {
    globalThis.__nlsExportProfile = true;

    expect(() =>
      logExportStageProfileIfEnabled('export', [null])
    ).not.toThrow();
  });
});