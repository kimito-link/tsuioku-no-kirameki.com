import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSummaryChromeWriter } from './summaryChromeWriter.js';

describe('createSummaryChromeWriter', () => {
  /** @type {[string, unknown][]} */
  let written;
  /** @type {ReturnType<typeof createSummaryChromeWriter>} */
  let writer;
  beforeEach(() => {
    vi.useFakeTimers({ now: 1_000_000 });
    written = [];
    writer = createSummaryChromeWriter({ write: async (id, slim) => { written.push([id, slim.itemCount]); } });
  });
  afterEach(() => { vi.useRealTimers(); });

  it('0件のまとめの直後に届いた件数は、そのあと静かでも1秒以内に書く', async () => {
    await writer.publish('tt.a.1', { itemCount: 0 });
    await vi.advanceTimersByTimeAsync(400);
    await writer.publish('tt.a.1', { itemCount: 6 });
    expect(written).toEqual([['tt.a.1', 0]]);
    await vi.advanceTimersByTimeAsync(600);
    expect(written).toEqual([['tt.a.1', 0], ['tt.a.1', 6]]);
  });

  it('続けて届いても1秒に1回までで、最後の件数が残る', async () => {
    for (let n = 0; n <= 30; n += 1) {
      await writer.publish('tt.a.1', { itemCount: n });
      await vi.advanceTimersByTimeAsync(100);
    }
    await vi.advanceTimersByTimeAsync(2000);
    expect(written.length).toBeLessThanOrEqual(5);
    expect(written.at(-1)).toEqual(['tt.a.1', 30]);
  });

  it('再生数が変わったらすぐ書き、待っていた古い件数で上書きしない', async () => {
    await writer.publish('v', { itemCount: 1 });
    await writer.publish('v', { itemCount: 2 });
    await writer.publish('v', { itemCount: 3, slotViewCount: 50 });
    await vi.advanceTimersByTimeAsync(3000);
    expect(written).toEqual([['v', 1], ['v', 3]]);
  });

  it('配信ごとに別々に数える', async () => {
    await writer.publish('a', { itemCount: 1 });
    await writer.publish('b', { itemCount: 2 });
    expect(written).toEqual([['a', 1], ['b', 2]]);
  });
});
