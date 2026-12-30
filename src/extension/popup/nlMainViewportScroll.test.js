/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createNlMainScrollGuard } from './nlMainScrollGuard.js';

/** @type {Array<() => void>} */
let observers = [];
beforeEach(() => {
  observers = [];
  vi.stubGlobal('ResizeObserver', class {
    /** @param {() => void} cb */
    constructor(cb) { observers.push(cb); }
    observe() {}
    disconnect() {}
  });
});
afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

function setup() {
  const main = document.createElement('main');
  main.append(document.createElement('div'));
  document.body.append(main);
  let top = 0;
  let content = 2000;
  let visible = 728;
  Object.defineProperties(main, {
    scrollHeight: { configurable: true, get: () => content },
    clientHeight: { configurable: true, get: () => visible },
    scrollTop: {
      configurable: true,
      get: () => top,
      set: (v) => { top = Math.max(0, Math.min(v, content - visible)); }
    }
  });
  const guard = createNlMainScrollGuard();
  guard.attach(main);
  return {
    main,
    shrink: () => { visible = 680; },
    grow: (px = 400) => { content += px; },
    resize: () => { for (const cb of observers) cb(); },
    scroll: (y = top) => { main.scrollTop = y; main.dispatchEvent(new Event('scroll')); },
    shiftUp: (px) => { top -= px; }, fromBottom: () => content - visible - top
  };
}

describe('表示領域が縮んだときのスクロール位置', () => {
  it.each(['before', 'after'])('最下部へ動いたときに縮んでも、その後の伸びも底まで追う（%s）', (order) => {
    const t = setup();
    t.main.dispatchEvent(new Event('pointerdown'));
    if (order === 'before') {
      t.main.scrollTop = 2000 - 728;
      t.shrink();
      t.scroll();
    } else {
      t.scroll(2000 - 728);
      t.shrink();
      t.resize();
    }
    expect(t.fromBottom()).toBe(0);
    t.grow();
    t.resize();
    expect(t.fromBottom()).toBe(0);
    t.scroll();
    t.grow();
    t.resize();
    expect(t.fromBottom()).toBe(0);
  });

  it('途中を見ているときは、表示領域が縮んでも位置を動かさない', () => {
    const t = setup();
    t.main.scrollTop = 600;
    t.shrink();
    t.scroll();
    t.resize();
    expect(t.main.scrollTop).toBe(600);
    t.grow();
    t.resize();
    expect(t.main.scrollTop).toBe(600);
  });

  it('最下部から上へ動かしたときは、表示領域が縮んでいても底へ戻さない', () => {
    const t = setup();
    t.scroll(2000 - 728);
    t.main.dispatchEvent(new Event('wheel'));
    t.shrink();
    t.scroll(600);
    t.resize();
    expect(t.main.scrollTop).toBe(600);
  });
});

describe('最下部を見ている間の描き直し', () => {
  it.each(['scroll', 'resize'])('操作なしでブラウザが位置を合わせても最下部を保つ（%s）', (how) => {
    const t = setup();
    t.scroll(2000 - 728);
    t.shiftUp(25);
    t.grow(48);
    if (how === 'scroll') t.scroll();
    else t.resize();
    expect(t.fromBottom()).toBe(0);
  });

  it.each(['main', 'outside'])('読み手が上へ動かしたときは、中身が変わっても戻さない（%s）', (where) => {
    const t = setup();
    t.scroll(2000 - 728);
    const target = where === 'main' ? t.main : document.body;
    target.dispatchEvent(new Event('wheel', { bubbles: true }));
    t.shiftUp(100);
    t.grow(48);
    t.scroll();
    t.resize();
    expect(t.main.scrollTop).toBe(2000 - 728 - 100);
  });

  it('一番上へ戻ったときは最下部へ戻さない', () => {
    const t = setup();
    t.scroll(2000 - 728);
    t.grow(48);
    t.scroll(0);
    t.resize();
    expect(t.main.scrollTop).toBe(0);
  });
it.each(['main', 'outside', 'touch'])('スクロールしない操作の後でも、後からブラウザが位置を合わせたら最下部を保つ（%s）', (where) => {
    vi.useFakeTimers();
    const t = setup();
    t.scroll(2000 - 728);
    if (where === 'outside') document.body.dispatchEvent(new Event('keydown', { bubbles: true }));
    else {
      t.main.dispatchEvent(new Event(where === 'touch' ? 'touchstart' : 'pointerdown'));
      document.body.dispatchEvent(new Event('pointerup', { bubbles: true }));
    }
    vi.advanceTimersByTime(1500);
    t.shiftUp(25);
    t.grow(48);
    t.scroll();
    expect(t.fromBottom()).toBe(0);
  });

  it('つまみを長くつかんで上へ動かしたときは最下部へ戻さない', () => {
    vi.useFakeTimers();
    const t = setup();
    t.scroll(2000 - 728);
    t.main.dispatchEvent(new Event('pointerdown'));
    vi.advanceTimersByTime(3000);
    t.shiftUp(100);
    t.grow(48);
    t.scroll();
    t.resize();
    expect(t.main.scrollTop).toBe(2000 - 728 - 100);
    document.body.dispatchEvent(new Event('pointerup', { bubbles: true }));
  });
});
