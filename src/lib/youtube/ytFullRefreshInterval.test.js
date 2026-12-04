import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { ytFullRefreshIntervalMs, ytInPageReadPlan, YT_FULL_REFRESH_BASE_MS, YT_FULL_REFRESH_MAX_MS } from './ytFullRefreshInterval.js';

describe('ytFullRefreshIntervalMs', () => {
  it('5,000行までは従来どおり30秒', () => {
    expect(ytFullRefreshIntervalMs(0)).toBe(YT_FULL_REFRESH_BASE_MS);
    expect(ytFullRefreshIntervalMs(5000)).toBe(YT_FULL_REFRESH_BASE_MS);
  });
  it('行数に比例して延び、上限5分', () => {
    expect(ytFullRefreshIntervalMs(10000)).toBe(60_000);
    expect(ytFullRefreshIntervalMs(25000)).toBe(150_000);
    expect(ytFullRefreshIntervalMs(55000)).toBe(YT_FULL_REFRESH_MAX_MS);
  });
  it('おかしな値は30秒', () => {
    expect(ytFullRefreshIntervalMs(NaN)).toBe(YT_FULL_REFRESH_BASE_MS);
    // @ts-expect-error
    expect(ytFullRefreshIntervalMs(undefined)).toBe(YT_FULL_REFRESH_BASE_MS);
  });
  it('shim が行数に応じた間隔を使っている(配線)', () => {
    const src = readFileSync(new URL('../../../extension-youtube/src/ytNicoShim.js', import.meta.url), 'utf8');
    expect(src).toContain('ytInPageReadPlan(cur, vid, now, inPageSkipFetchUntil.get(vid))');
    expect(src).not.toMatch(/now - cur\.fullAt > IN_PAGE_FULL_REFRESH_MS/);
  });
});

describe('ytInPageReadPlan(視聴ページの中の控えの読み方)', () => {
  const vid = 'tw.example.123';
  const now = 1_000_000;
  it('直接届いた行だけで作られた控えは、新着が続いていても記録を全件読む(会場を開いた直後に記録済みのコメントを渡す)', () => {
    const fromLiveRows = { pending: [], byPk: new Map([['a', {}]]), ver: 1 };
    expect(ytInPageReadPlan(fromLiveRows, vid, now, now + 1000)).toBe('full');
  });
  it('同じチャンネルの仮キーの控えを引き継いだときも、本物のキーで全件読む', () => {
    const placeholder = { byPk: new Map(), fullAt: now - 1000, fullFor: 'tw.example.00000' };
    expect(ytInPageReadPlan(placeholder, vid, now, now + 1000)).toBe('full');
  });
  it('全件読んだあとは、直接届いた行の作り直しでは background へ聞かない', () => {
    const read = { byPk: new Map(), fullAt: now - 1000, fullFor: vid };
    expect(ytInPageReadPlan(read, vid, now, now + 1000)).toBe('cached');
    expect(ytInPageReadPlan(read, vid, now, undefined)).toBe('since');
  });
  it('全件の読み直しは行数に応じた間隔を過ぎてから', () => {
    const old = { byPk: new Map(), fullAt: now - YT_FULL_REFRESH_BASE_MS - 1, fullFor: vid };
    expect(ytInPageReadPlan(old, vid, now, undefined)).toBe('full');
    expect(ytInPageReadPlan(undefined, vid, now, undefined)).toBe('full');
  });
});
