import { describe, expect, it } from 'vitest';
import { createMotionTrack } from './liveMotion.js';

const s = (at, comment, watch = 100) => ({ at, comment, watch, gift: 0, ad: 0 });

describe('数字が取れなかった回(0 で届く)で、数が戻ったり嘘の速さが出たりしない', () => {
  it('前に数があったのに 0 が来たら、その数を 0 に向けて減らしていかない', () => {
    const t = createMotionTrack();
    t.push(s(0, 5000), 0);
    t.push(s(60_000, 5100), 60_000);
    t.push(s(120_000, 0), 120_000); // 取れなかった回
    expect(t.valueAt('comment', 120_000 + 30_000)).toBeGreaterThanOrEqual(5100);
  });

  it('取れなかった回の次に数が戻っても、「+5000/分」のような速さを出さない', () => {
    const t = createMotionTrack();
    t.push(s(0, 5000), 0);
    t.push(s(60_000, 0), 60_000); // 取れなかった回
    t.push(s(120_000, 5060), 120_000);
    const r = t.ratePerMin('comment');
    expect(r === null || r <= 100).toBe(true);
  });

  it('本当に 0 件から始まった配信は、そのまま 0 から数える', () => {
    const t = createMotionTrack();
    t.push(s(0, 0), 0);
    t.push(s(60_000, 30), 60_000);
    expect(t.ratePerMin('comment')).toBe(30);
  });
});
