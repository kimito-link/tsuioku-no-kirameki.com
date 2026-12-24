import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSaveAck } from './saveAck.js';

describe('createSaveAck', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('自分の行を含む束の返事が来るまで待ち、後から待った人は次の束の返事を待つ', async () => {
    const ack = createSaveAck(1000);
    const log = /** @type {string[]} */ ([]);
    void ack.wait().then(() => log.push('a'));
    const first = ack.take();
    void ack.wait().then(() => log.push('b'));
    first();
    await vi.advanceTimersByTimeAsync(0);
    expect(log).toEqual(['a']);
    ack.take()();
    await vi.advanceTimersByTimeAsync(0);
    expect(log).toEqual(['a', 'b']);
  });

  it('返事が来なくても、上限で先へ進む', async () => {
    const ack = createSaveAck(1000);
    let done = false;
    void ack.wait().then(() => { done = true; });
    ack.take();
    await vi.advanceTimersByTimeAsync(999);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toBe(true);
  });
});
