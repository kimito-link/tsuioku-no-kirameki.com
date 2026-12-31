import { describe, expect, it, vi } from 'vitest';
import { wireSupportTimelineOpen } from './supportTimelineOpen.js';

/** ブラウザの details と同じく、open を変えると toggle が後から届き、続けて変えた分は1回にまとまる */
class FakeDetails extends EventTarget {
  #open = false;
  #queued = false;
  get open() { return this.#open; }
  set open(value) {
    if (value === this.#open) return;
    this.#open = value;
    if (this.#queued) return;
    this.#queued = true;
    setTimeout(() => { this.#queued = false; this.dispatchEvent(new Event('toggle')); });
  }
}
const toggled = () => new Promise((resolve) => { setTimeout(resolve, 5); });

/** @param {unknown} saved @param {boolean} defaultOpen */
function wire(saved, defaultOpen) {
  const details = /** @type {HTMLDetailsElement} */ (/** @type {unknown} */ (new FakeDetails()));
  const save = vi.fn();
  const onToggle = vi.fn();
  wireSupportTimelineOpen(details, { saved, defaultOpen, save, onToggle });
  return { details, save, onToggle };
}

describe('応援タイムラインの開閉の保存', () => {
  it('別ウィンドウで自動で開いただけでは保存しない。中身は読む', async () => {
    const { details, save, onToggle } = wire(undefined, true);
    await toggled();
    expect(details.open).toBe(true);
    expect(save).not.toHaveBeenCalled();
    expect(onToggle).toHaveBeenCalledWith(true);
  });

  it('保存してある開閉に戻しただけでは保存し直さない', async () => {
    const { details, save } = wire(true, false);
    await toggled();
    expect(details.open).toBe(true);
    expect(save).not.toHaveBeenCalled();
  });

  it('閉じたと保存してあれば、別ウィンドウでも閉じたまま', async () => {
    const { details, save } = wire(false, true);
    await toggled();
    expect(details.open).toBe(false);
    expect(save).not.toHaveBeenCalled();
  });

  it('自動で開いた後に人が閉じ、また開くと、そのたびに保存する', async () => {
    const { details, save } = wire(undefined, true);
    await toggled();
    details.open = false;
    await toggled();
    details.open = true;
    await toggled();
    expect(save.mock.calls).toEqual([[false], [true]]);
  });

  it('自動で開いた直後、知らせが届く前に人が閉じても保存する', async () => {
    const { details, save } = wire(undefined, true);
    details.open = false;
    await toggled();
    expect(save.mock.calls).toEqual([[false]]);
  });
});
