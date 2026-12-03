import { describe, it, expect, vi } from 'vitest';
import { primeVideoGridFirstPage } from './primeVideoGridFirstPage.js';

const baseState = (overrides = {}) => ({
  open: true,
  seats: 0,
  videoKey: 'yt:video_aaa',
  primedKey: undefined,
  feed: {
    loading: false,
    done: false,
    full: false,
    error: null,
    loaded: 0,
  },
  ...overrides,
});

const makeDeps = () => ({ request: vi.fn() });

describe('primeVideoGridFirstPage', () => {
  it('条件がそろったとき more を1回だけ呼んで primedKey を返す', () => {
    const deps = makeDeps();
    const result = primeVideoGridFirstPage(baseState(), deps);

    expect(deps.request).toHaveBeenCalledTimes(1);
    expect(deps.request).toHaveBeenCalledWith('more');
    expect(result).toEqual({ primedKey: 'yt:video_aaa', called: true });
  });

  it('2回目は呼ばない', () => {
    const deps = makeDeps();
    const first = primeVideoGridFirstPage(baseState(), deps);
    const second = primeVideoGridFirstPage(
      baseState({ primedKey: first.primedKey }),
      deps,
    );

    expect(deps.request).toHaveBeenCalledTimes(1);
    expect(second).toEqual({ primedKey: 'yt:video_aaa', called: false });
  });

  it('videoKey が変わったらリセットして再実行する', () => {
    const deps = makeDeps();
    const first = primeVideoGridFirstPage(baseState(), deps);
    const second = primeVideoGridFirstPage(
      baseState({ videoKey: 'yt:video_bbb', primedKey: first.primedKey }),
      deps,
    );

    expect(deps.request).toHaveBeenCalledTimes(2);
    expect(deps.request).toHaveBeenNthCalledWith(2, 'more');
    expect(second).toEqual({ primedKey: 'yt:video_bbb', called: true });
  });

  it('videoKey が変わって条件を満たさないとき primedKey をリセットする', () => {
    const deps = makeDeps();
    const result = primeVideoGridFirstPage(
      baseState({
        videoKey: 'yt:video_bbb',
        primedKey: 'yt:video_aaa',
        feed: { loading: true, done: false, full: false, error: null, loaded: 0 },
      }),
      deps,
    );

    expect(deps.request).not.toHaveBeenCalled();
    expect(result).toEqual({ primedKey: undefined, called: false });
  });

  it('条件を満たさず videoKey が変わっていなければ primedKey はそのまま返す', () => {
    const deps = makeDeps();
    const result = primeVideoGridFirstPage(
      baseState({
        primedKey: 'yt:video_aaa',
        feed: { loading: true, done: false, full: false, error: null, loaded: 0 },
      }),
      deps,
    );

    expect(deps.request).not.toHaveBeenCalled();
    expect(result).toEqual({ primedKey: 'yt:video_aaa', called: false });
  });

  it('seats > 0 では呼ばない', () => {
    const deps = makeDeps();
    const result = primeVideoGridFirstPage(baseState({ seats: 1 }), deps);

    expect(deps.request).not.toHaveBeenCalled();
    expect(result.called).toBe(false);
  });

  it('feed が無いときは呼ばない', () => {
    for (const feed of [null, undefined]) {
      const deps = makeDeps();
      const result = primeVideoGridFirstPage(baseState({ feed }), deps);
      expect(deps.request).not.toHaveBeenCalled();
      expect(result.called).toBe(false);
    }
  });

  it('loading / done / full / error のときは呼ばない', () => {
    const feeds = [
      { loading: true, done: false, full: false, error: null, loaded: 0 },
      { loading: false, done: true, full: false, error: null, loaded: 0 },
      { loading: false, done: false, full: true, error: null, loaded: 0 },
      { loading: false, done: false, full: false, error: 'error', loaded: 0 },
    ];
    for (const feed of feeds) {
      const deps = makeDeps();
      const result = primeVideoGridFirstPage(baseState({ feed }), deps);
      expect(deps.request).not.toHaveBeenCalled();
      expect(result.called).toBe(false);
    }
  });

  it('loaded > 0 では呼ばない', () => {
    const deps = makeDeps();
    const result = primeVideoGridFirstPage(
      baseState({
        feed: { loading: false, done: false, full: false, error: null, loaded: 1 },
      }),
      deps,
    );

    expect(deps.request).not.toHaveBeenCalled();
    expect(result.called).toBe(false);
  });

  it('open が偽のときは呼ばない', () => {
    const deps = makeDeps();
    const result = primeVideoGridFirstPage(baseState({ open: false }), deps);

    expect(deps.request).not.toHaveBeenCalled();
    expect(result.called).toBe(false);
  });

  it("'all' と 'stop' は一度も呼ばない", () => {
    const deps = makeDeps();
    primeVideoGridFirstPage(baseState(), deps);
    primeVideoGridFirstPage(
      baseState({ videoKey: 'yt:video_bbb' }),
      deps,
    );
    primeVideoGridFirstPage(baseState({ seats: 3 }), deps);
    primeVideoGridFirstPage(baseState({ open: false }), deps);

    const modes = deps.request.mock.calls.map((call) => call[0]);
    expect(modes.length).toBeGreaterThan(0);
    expect(modes.every((mode) => mode === 'more')).toBe(true);
    expect(modes).not.toContain('all');
    expect(modes).not.toContain('stop');
  });

  it('null や空文字の異常入力で投げない', () => {
    const deps = makeDeps();

    expect(() => primeVideoGridFirstPage(null, deps)).not.toThrow();
    expect(() => primeVideoGridFirstPage(undefined, deps)).not.toThrow();
    expect(() => primeVideoGridFirstPage({}, deps)).not.toThrow();
    expect(() =>
      primeVideoGridFirstPage(
        { open: true, seats: 0, videoKey: '', primedKey: undefined, feed: { loaded: 0 } },
        deps,
      ),
    ).not.toThrow();
    expect(() =>
      primeVideoGridFirstPage(baseState({ videoKey: null }), deps),
    ).not.toThrow();
    expect(() => primeVideoGridFirstPage(baseState(), null)).not.toThrow();
    expect(() => primeVideoGridFirstPage(baseState(), {})).not.toThrow();

    expect(primeVideoGridFirstPage(null, deps)).toEqual({
      primedKey: undefined,
      called: false,
    });
    expect(
      primeVideoGridFirstPage(
        { open: true, seats: 0, videoKey: '', primedKey: undefined, feed: { loaded: 0 } },
        deps,
      ).called,
    ).toBe(false);
    expect(deps.request).not.toHaveBeenCalled();
  });
});
