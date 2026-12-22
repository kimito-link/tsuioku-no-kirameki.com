import { describe, it, expect } from 'vitest';
import { commentLikeCount, likeCountLabel, parseLikeText, sumCommentLikes } from './likeText.js';

describe('parseLikeText (v0.1.2270)', () => {
  it('reads plain numbers', () => {
    expect(parseLikeText('4')).toEqual({ value: 4, exact: true, state: 'ok' });
    expect(parseLikeText('1,234')).toEqual({ value: 1234, exact: true, state: 'ok' });
    expect(parseLikeText('１２')).toEqual({ value: 12, exact: true, state: 'ok' });
  });
  it('reads rounded units', () => {
    expect(parseLikeText('1.2万')).toEqual({ value: 12000, exact: false, state: 'ok' });
    expect(parseLikeText('3億')).toEqual({ value: 300000000, exact: false, state: 'ok' });
    expect(parseLikeText('1.5K')).toEqual({ value: 1500, exact: false, state: 'ok' });
    expect(parseLikeText('2m')).toEqual({ value: 2000000, exact: false, state: 'ok' });
  });
  it('zero is zero, junk is unknown', () => {
    expect(parseLikeText('0').state).toBe('zero');
    expect(parseLikeText('').state).toBe('unknown');
    expect(parseLikeText('高評価').state).toBe('unknown');
    expect(parseLikeText(null).state).toBe('unknown');
    expect(parseLikeText(12).state).toBe('unknown');
    expect(parseLikeText('1.2.3').state).toBe('unknown');
  });
});

describe('コメントのいいねの数', () => {
  it('likeCount が無ければ「1.3万」「2.4K」の表示から読む・分からなければ null', () => {
    expect(commentLikeCount({ likeCount: 46, likes: '46' })).toBe(46);
    expect(commentLikeCount({ likes: '1.3万' })).toBe(13000);
    expect(commentLikeCount({ likeCount: null, likes: '2.4K' })).toBe(2400);
    expect(commentLikeCount({ likeCount: 0 })).toBe(0);
    expect(commentLikeCount({ likeCount: '' })).toBeNull();
    expect(commentLikeCount(null)).toBeNull();
  });

  it('合計は分かる数だけ足す・1 件も分からなければ null', () => {
    expect(sumCommentLikes([{ likes: '1.3万' }, { likeCount: 5 }, {}])).toBe(13005);
    expect(sumCommentLikes([{}, { likeCount: null }])).toBeNull();
    expect(sumCommentLikes(undefined)).toBeNull();
  });

  it('札は 1 万以上を短く出す', () => {
    expect([9999, 13005, 100000].map(likeCountLabel)).toEqual(['9999', '1.3万', '10万']);
  });
});
