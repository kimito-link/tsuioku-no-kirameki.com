import { describe, expect, it } from 'vitest';
import { isWatchSessionStatisticsMessage, pickProgramStatisticsFromWatchHtml } from './officialStatsSource.js';

const page = (props, before = '') =>
  `<html>${before}<script id="embedded-data" data-props="${JSON.stringify(props).replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"></script></html>`;

describe('公式の数の出どころ(#1705)', () => {
  it('別の番組の commentCount が先にあっても、その番組の数を読む', () => {
    const other = '<script>{"watchCount":9000,"commentCount":11857}</script>';
    const props = {
      recommend: [{ statistics: { watchCount: 9000, commentCount: 11857 } }],
      program: { title: 'A & "B"', statistics: { watchCount: 92, commentCount: 18 } }
    };
    expect(pickProgramStatisticsFromWatchHtml(page(props, other))).toEqual({ viewers: 92, comments: 18 });
  });

  it('その番組の数が無ければ、ほかの数で埋めない', () => {
    const none = { viewers: null, comments: null };
    expect(pickProgramStatisticsFromWatchHtml(page({ program: {} }, '{"commentCount":11857}'))).toEqual(none);
    expect(pickProgramStatisticsFromWatchHtml('<p>"commentCount":11857</p>')).toEqual(none);
    expect(pickProgramStatisticsFromWatchHtml('<script id="embedded-data" data-props="{壊れ"></script>')).toEqual(none);
    expect(pickProgramStatisticsFromWatchHtml(null)).toEqual(none);
  });

  it('0 件は 0 件として読む', () => {
    expect(pickProgramStatisticsFromWatchHtml(page({ program: { statistics: { watchCount: 0, commentCount: 0 } } }))).toEqual({ viewers: 0, comments: 0 });
  });

  it('視聴セッションの通知だけを公式のコメント数の元にする', () => {
    expect(isWatchSessionStatisticsMessage({ type: 'statistics', data: { viewers: 92, comments: 18 } })).toBe(true);
    expect(isWatchSessionStatisticsMessage({ data: { viewCount: 9000, commentCount: 11857 } })).toBe(false);
    expect(isWatchSessionStatisticsMessage(null)).toBe(false);
  });
});
