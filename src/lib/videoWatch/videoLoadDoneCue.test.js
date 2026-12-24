import { describe, it, expect } from 'vitest';
import { createVideoLoadDoneCue } from './videoLoadDoneCue.js';
import { videoLoadState, videoLoadProgressText } from './videoTopStats.js';

describe('videoLoadDoneCue', () => {
  it('読み込み中を見てから完了したときだけ1回鳴らす', () => {
    const cue = createVideoLoadDoneCue();
    expect(cue.observe('v1', 'loading')).toBe(false);
    expect(cue.observe('v1', 'waiting')).toBe(false);
    expect(cue.observe('v1', 'done')).toBe(true);
    expect(cue.observe('v1', 'done')).toBe(false);
    expect(cue.observe('v1', 'loading')).toBe(false);
    expect(cue.observe('v1', 'done')).toBe(false);
  });
  it('開いた時点で完了していた動画・止まった動画では鳴らさない', () => {
    const cue = createVideoLoadDoneCue();
    expect(cue.observe('v2', 'done')).toBe(false);
    expect(cue.observe('v3', 'loading')).toBe(false);
    expect(cue.observe('v3', 'stopped')).toBe(false);
    expect(cue.observe('v4', 'none')).toBe(false);
  });
  it('動画ごとに別々に覚える', () => {
    const cue = createVideoLoadDoneCue();
    cue.observe('a', 'loading');
    expect(cue.observe('b', 'done')).toBe(false);
    expect(cue.observe('a', 'done')).toBe(true);
  });
});

describe('videoLoadState', () => {
  it('コメント欄を読む仕組みの状態から決める', () => {
    expect(videoLoadState({}).state).toBe('none');
    expect(videoLoadState({ commentFeed: { loading: true } })).toEqual({ state: 'loading', label: '読み込み中…' });
    expect(videoLoadState({ commentFeed: { loading: false } }).state).toBe('waiting');
    expect(videoLoadState({ commentFeed: { done: true } })).toEqual({ state: 'done', label: '✓ 読み込み完了' });
    expect(videoLoadState({ commentFeed: { full: true } }).state).toBe('done');
    expect(videoLoadState({ commentFeed: { error: 'x', loading: true } }).state).toBe('stopped');
  });
});

describe('videoLoadProgressText', () => {
  it('読み込み中は進み具合(%)を出し、コメントが多い動画は数分かかることと音を言う', () => {
    const loading = { commentFeed: { loading: true } };
    expect(videoLoadProgressText(loading, { recorded: 1005, officialComments: 3080 })).toEqual({
      label: '読み込み中… 32%',
      hint: '数分かかります。終わると音が鳴ります',
    });
    expect(videoLoadProgressText(loading, { recorded: 40, officialComments: 120 })).toEqual({ label: '読み込み中… 33%', hint: '' });
  });
  it('読むのを止めた動画は、読み込み中と言わない', () => {
    const paused = { commentFeed: { loading: false, mode: '', hasMore: true } };
    expect(videoLoadProgressText(paused, { recorded: 1005, officialComments: 3080 })).toEqual({ label: '途中まで読みました 32%', hint: '' });
  });
  it('公式の件数が無い・読み終わったときは%を足さない(100%を超えない)', () => {
    expect(videoLoadProgressText({ commentFeed: { loading: true } }, { recorded: 10, officialComments: null }).label).toBe('読み込み中…');
    expect(videoLoadProgressText({ commentFeed: { loading: true } }, { recorded: 500, officialComments: 400 }).label).toBe('読み込み中… 99%');
    expect(videoLoadProgressText({ commentFeed: { done: true } }, { recorded: 2125, officialComments: 3080 })).toEqual({ label: '✓ 読み込み完了', hint: '' });
  });
});
