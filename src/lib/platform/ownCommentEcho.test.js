import { describe, expect, it } from 'vitest';
import { createOwnCommentEcho } from './ownCommentEcho.js';

describe('自分が送ったコメントは1件だけ記録する', () => {
  it('受信に返ってこなければ足す・あとから返ってきたら足さない', () => {
    const e = createOwnCommentEcho();
    expect(e.shouldAdd('tt:1', 'やあ', 0)).toBe(true);
    expect(e.isEcho('tt:1', 'やあ', 100)).toBe(true);
    expect(e.isEcho('tt:1', 'やあ', 200)).toBe(false);
  });
  it('受信が先に来たら足さない', () => {
    const e = createOwnCommentEcho();
    expect(e.isEcho('tt:1', 'やあ', 0)).toBe(false);
    expect(e.shouldAdd('tt:1', 'やあ', 100)).toBe(false);
  });
  it('同じ文を2回送れば2件・ほかの人の同じ文は消さない', () => {
    const e = createOwnCommentEcho();
    expect(e.shouldAdd('tt:1', 'w', 0)).toBe(true);
    expect(e.shouldAdd('tt:1', 'w', 10)).toBe(true);
    expect(e.isEcho('tt:2', 'w', 20)).toBe(false);
  });
  it('時間がたった分は突き合わせない', () => {
    const e = createOwnCommentEcho({ windowMs: 1000 });
    e.shouldAdd('tt:1', 'w', 0);
    expect(e.isEcho('tt:1', 'w', 1001)).toBe(false);
  });
});
