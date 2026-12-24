// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { syncSeatingBackdrop, syncSeatingBackdropSoon } from './venueSeatingBackdropDom.js';

describe('席の箱の濃い面を合わせ直す', () => {
  /** @type {Array<(() => void) | null>} */
  let frames = [];
  beforeEach(() => {
    frames = [];
    vi.stubGlobal('requestAnimationFrame', (/** @type {() => void} */ fn) => frames.push(fn));
    vi.stubGlobal('cancelAnimationFrame', (/** @type {number} */ id) => { if (id) frames[id - 1] = null; });
  });
  afterEach(() => vi.unstubAllGlobals());

  const setup = () => {
    const seating = document.createElement('div');
    const read = vi.spyOn(seating, 'getBoundingClientRect');
    syncSeatingBackdrop(seating, true);
    read.mockClear();
    return { seating, read };
  };

  it('席を続けて書いても、測るのは次に描く直前の1回だけ', () => {
    const { seating, read } = setup();
    for (let i = 0; i < 5; i += 1) syncSeatingBackdropSoon(seating, true);
    expect(read).not.toHaveBeenCalled();
    frames.splice(0).forEach((fn) => fn?.());
    expect(read).toHaveBeenCalledTimes(1);
    syncSeatingBackdropSoon(seating, true);
    expect(frames).toHaveLength(1);
  });

  it('会場を閉じたら、待っていた合わせ直しをしない', () => {
    const { seating, read } = setup();
    syncSeatingBackdropSoon(seating, true);
    syncSeatingBackdrop(seating, false);
    frames.splice(0).forEach((fn) => fn?.());
    expect(read).not.toHaveBeenCalled();
  });
});
