import { describe, it, expect } from 'vitest';
import {
  streamerRankingShareText, streamerRankingShareUrl, streamerTotalPageUrl, periodFromQuery,
  SHARE_SUPPORTER_NAME_MAX
} from './streamerRankingShare.js';

/** @param {string} name */
const row = (name, uid = '1') => ({ rank: 1, uid, name, value: 100 });
const board = (rows) => ({ key: '2026-12-07', people: rows.length, rows });
const sample = {
  streamer: { id: '12345', name: '配信者A' },
  boards: {
    gift: { week: board([row('たろう')]), month: board([]), all: board([]) },
    ad: { week: board([]), month: board([]), all: board([]) },
    comment: { week: board([row('はなこ')]), month: board([]), all: board([]) }
  }
};

describe('streamerRankingShare', () => {
  it('本文は配信者名と期間、いる欄だけの 1 位(数値は入れない)', () => {
    const t = streamerRankingShareText(sample, 'week');
    expect(t).toBe('配信者Aの応援者（今週）\nギフト1位 たろうさん\nコメント1位 はなこさん');
    expect(t).not.toMatch(/\d+pt|100/);
  });

  it('誰もいない期間は見出しだけ', () => {
    expect(streamerRankingShareText(sample, 'month')).toBe('配信者Aの応援者（今月）');
  });

  it('名前が無ければ uid / ID で埋め、長い名前は切り詰める', () => {
    const long = 'あ'.repeat(30);
    const t = streamerRankingShareText({
      streamer: { id: '9', name: '' },
      boards: { gift: { all: board([{ rank: 1, uid: '77', name: long, value: 1 }]) } }
    }, 'all');
    const [head, line] = t.split('\n');
    expect(head).toBe('9の応援者（全期間）');
    expect(Array.from(line.replace('ギフト1位 ', '').replace(/さん$/, '')).length).toBe(SHARE_SUPPORTER_NAME_MAX);
  });

  it('壊れた入力でも落ちない', () => {
    expect(streamerRankingShareText(null, 'week')).toBe('配信の応援者（今週）');
    expect(streamerRankingShareText({ streamer: { id: '1', name: 'x' }, boards: null }, 'zzz')).toBe('xの応援者（今週）');
  });

  it('ページ URL は数字の ID のときだけ ?streamer= を付ける', () => {
    expect(streamerTotalPageUrl('12345')).toBe('https://tsuioku-no-kirameki.com/live/total/?streamer=12345');
    expect(streamerTotalPageUrl('abc"><')).toBe('https://tsuioku-no-kirameki.com/live/total/');
    expect(streamerTotalPageUrl('')).toBe('https://tsuioku-no-kirameki.com/live/total/');
  });

  it('intent URL は X の投稿画面で、本文・ページ・ハッシュタグが入る', () => {
    const u = new URL(streamerRankingShareUrl(sample, 'week'));
    expect(u.origin + u.pathname).toBe('https://x.com/intent/post');
    expect(u.searchParams.get('url')).toBe('https://tsuioku-no-kirameki.com/live/total/?streamer=12345');
    expect(u.searchParams.get('text')).toContain('配信者Aの応援者（今週）');
    expect(u.searchParams.get('hashtags')).toBe('ニコ生');
  });

  it('今月・全期間のシェアは、開いたページも同じ期間になる(?period=)', () => {
    expect(streamerTotalPageUrl('12345', 'month')).toBe('https://tsuioku-no-kirameki.com/live/total/?streamer=12345&period=month');
    expect(streamerTotalPageUrl('12345', 'week')).toBe('https://tsuioku-no-kirameki.com/live/total/?streamer=12345');
    expect(streamerTotalPageUrl('', 'all')).toBe('https://tsuioku-no-kirameki.com/live/total/?period=all');
    expect(streamerTotalPageUrl('12345', 'x"><')).toBe('https://tsuioku-no-kirameki.com/live/total/?streamer=12345');
    const u = new URL(streamerRankingShareUrl(sample, 'all'));
    expect(u.searchParams.get('url')).toBe('https://tsuioku-no-kirameki.com/live/total/?streamer=12345&period=all');
    expect(u.searchParams.get('text')).toContain('（全期間）');
  });

  it('?period= の読み取りは知らない値なら今週', () => {
    expect(periodFromQuery('month')).toBe('month');
    expect(periodFromQuery('all')).toBe('all');
    expect(periodFromQuery('week')).toBe('week');
    expect(periodFromQuery('')).toBe('week');
    expect(periodFromQuery(null)).toBe('week');
    expect(periodFromQuery('ALL')).toBe('week');
  });
});
