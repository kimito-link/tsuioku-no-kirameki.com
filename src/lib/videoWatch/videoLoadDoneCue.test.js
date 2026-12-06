import { describe, it, expect } from 'vitest';
import { createVideoLoadDoneCue } from './videoLoadDoneCue.js';
import { videoLoadState } from './videoTopStats.js';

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
