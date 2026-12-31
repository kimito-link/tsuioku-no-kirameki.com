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
    refresh: () => guard.applyAfterRefresh(main, { inlineMode: true, wasInitialRefresh: false }),
    shrink: () => { visible = 680; },
    grow: (px = 400) => { content += px; },
    resize: () => { for (const cb of observers) cb(); },
    scroll: (y = top) => { main.scrollTop = y; main.dispatchEvent(new Event('scroll')); },
    shiftUp: (px) => { top -= px; }, fromBottom: () => content - visible - top
  };
}

describe('最下部から上へ戻る操作と新着が重なったとき', () => {
  it.each(['main', 'nlPopTopBtn', 'composeQuickOpenBtn'])('上向きホイールの直後に位置が同じでも底へ戻さない（%s）', (where) => {
    const t = setup();
    t.scroll(2000 - 728);
    const target = where === 'main' ? t.main : document.body.appendChild(document.createElement('button'));
    target.id = where;
    target.dispatchEvent(new WheelEvent('wheel', { deltaY: -300, bubbles: true }));
    t.grow(300);
    t.scroll();
    t.resize();
    t.refresh();
    expect(t.fromBottom()).toBe(300);
  });

  it('小さく上へ戻っても固定を外し、下向きで底へ戻ると再び追う', () => {
    const t = setup();
    t.scroll(1272);
    t.main.dispatchEvent(new WheelEvent('wheel', { deltaY: -10 }));
    t.scroll(1262);
    t.grow();
    t.refresh();
    expect(t.main.scrollTop).toBe(1262);
    t.main.dispatchEvent(new WheelEvent('wheel', { deltaY: 500 }));
    t.scroll(1672);
    t.grow();
    t.resize();
    expect(t.fromBottom()).toBe(0);
  });

  it('底で下へ回して scroll が来なくても次の新着を追う', () => {
    const t = setup();
    t.scroll(1272);
    t.main.dispatchEvent(new WheelEvent('wheel', { deltaY: 300 }));
    t.grow();
    t.resize();
    expect(t.fromBottom()).toBe(0);
  });

  it('拡大操作や入力欄でのキー操作では固定を外さない', () => {
    const t = setup();
    t.scroll(1272);
    // happy-dom の WheelEvent は ctrlKey を受け取らないので、後から付ける
    t.main.dispatchEvent(Object.defineProperty(new WheelEvent('wheel', { deltaY: -300 }), 'ctrlKey', { value: true }));
    const input = t.main.appendChild(document.createElement('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    t.grow();
    t.refresh();
    expect(t.fromBottom()).toBe(0);
  });

  it.each(['PageUp', 'Home', 'ArrowUp'])('%s の直後に描き直しても底へ戻さない', (key) => {
    const t = setup();
    t.scroll(1272);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    t.grow();
    t.refresh();
    expect(t.main.scrollTop).toBe(1272);
  });

  it('指を下へ動かしたら scroll より先に固定を外す', () => {
    const t = setup();
    t.scroll(1272);
    const touch = (type, clientY) => t.main.dispatchEvent(Object.assign(new Event(type), { touches: [{ clientY }] }));
    touch('touchstart', 100);
    touch('touchmove', 150);
    t.grow();
    t.refresh();
    expect(t.main.scrollTop).toBe(1272);
  });

  it('内側の欄が上へ動ける間は固定を保ち、先頭からさらに上へ回すと外す', () => {
    const t = setup();
    t.scroll(1272);
    const inner = t.main.firstElementChild;
    inner.style.overflowY = 'auto';
    Object.defineProperties(inner, { scrollHeight: { value: 200 }, clientHeight: { value: 100 } });
    const wheelUp = () => inner.dispatchEvent(new WheelEvent('wheel', { deltaY: -50, bubbles: true }));
    inner.scrollTop = 80;
    wheelUp();
    t.grow();
    t.resize();
    expect(t.fromBottom()).toBe(0);
    inner.scrollTop = 0;
    wheelUp();
    t.grow();
    t.refresh();
    expect(t.fromBottom()).toBe(400);
  });
});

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
