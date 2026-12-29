import { describe, it, expect } from 'vitest';
import { createVideoLoadDoneCue } from './videoLoadDoneCue.js';
import { videoLoadState, videoLoadProgressText, videoRecordedHowTo } from './videoTopStats.js';
import { videoCommentFeedLine, videoFeedEndLine } from './videoCommentFeedBar.js';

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
    expect(videoLoadState({ commentFeed: { full: true } })).toEqual({ state: 'partial', label: '上限まで読み込みました' });
    expect(videoLoadState({ commentFeed: { error: 'x' } }).state).toBe('stopped');
  });
  it('上限で止まったときは、読み終わりの印も一緒に付いていても「完了」と言わない(記録の札の説明・会場の下の行と同じ)', () => {
    const card = { platform: 'tiktok', facts: { commentTotal: 90000 }, commentFeed: { loaded: 20000, hasMore: false, done: true, full: true } };
    expect(videoLoadState(card)).toEqual({ state: 'partial', label: '上限まで読み込みました' });
    expect(videoRecordedHowTo(card, 20000)).toBe('読み込み上限まで到達');
    expect(videoCommentFeedLine(card.commentFeed, { pageTotal: 90000 })?.status).toBe('1 本の動画で読み込めるのはここまでです');
  });
  it('未読の返信が残っているときは「完了」と言わず、会場の一番下の行も同じ理由を言う', () => {
    const card = { platform: 'youtube', unreadReplies: 3, commentFeed: { loaded: 20, done: true, hasMore: false } };
    expect(videoLoadState(card)).toEqual({ state: 'partial', label: '返信があと 3 件' });
    expect(videoRecordedHowTo(card, 20)).toBe('未読の返信を開くと増える');
    expect(videoFeedEndLine({ ...card.commentFeed, unreadReplies: 3 }).text).toBe('返信があと 3 件残っています（ページで開くと読みます）');
  });
  it('一覧の最後まで読んでも公式の件数に足りないときは「読み込み完了」と言わない', () => {
    // 会社PC 実測 2026-12-28: ツイキャスの録画。22 件読んで一覧が終わり、ページの表示は全 32,806 件
    const card = { platform: 'twitcasting', readComments: 22, facts: { commentTotal: 32806 }, commentFeed: { loaded: 12, done: true, hasMore: false } };
    expect(videoLoadState(card)).toEqual({ state: 'partial', label: 'ページに出る分は読みました' });
    expect(videoRecordedHowTo(card, 22)).toBe('残り 32,784 件はページに出ていません');
    // 同じ録画がのちに1件も出さなくなった(0.1.2669 で実測)。行もカードに入らない
    const none = { platform: 'twitcasting', facts: { commentTotal: 32806 }, commentFeed: { loaded: 0, done: true, hasMore: false } };
    expect(videoLoadState(none)).toEqual({ state: 'partial', label: 'コメントを読めませんでした' });
    expect(videoRecordedHowTo(none, null)).toBe('ページにコメントが出ていません');
    // 少しの差でも「完了」と言わない(2026-12-29 りんく)
    expect(videoLoadState({ ...card, readComments: 204, facts: { commentTotal: 207 } }).label).toBe('ページに出る分は読みました');
    expect(videoLoadState({ ...card, readComments: 207, facts: { commentTotal: 207 } }).label).toBe('✓ 読み込み完了');
  });
  it.each(['login', 'premium', 'signed-out'])('サービスの決まりで続きが出ない(%s)ときは「止まりました」と言わず、理由だけ言う', (error) => {
    const commentFeed = { loaded: 983, hasMore: false, done: false, error };
    expect(videoLoadState({ platform: 'niconico', commentFeed })).toEqual({ state: 'none', label: '' });
    const line = videoCommentFeedLine(commentFeed, { pageTotal: 5714841 });
    expect(line?.status).toBe(videoRecordedHowTo({ platform: 'niconico', commentFeed }, 983));
    expect(line?.action).toBe('');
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
  it('公式の件数が無い・読み終わったときは%を足さない(100%を超えない)', () => {
    expect(videoLoadProgressText({ commentFeed: { loading: true } }, { recorded: 10, officialComments: null }).label).toBe('読み込み中…');
    expect(videoLoadProgressText({ commentFeed: { loading: true } }, { recorded: 500, officialComments: 400 }).label).toBe('読み込み中… 99%');
    expect(videoLoadProgressText({ commentFeed: { done: true } }, { recorded: 2125, officialComments: 3080 })).toEqual({ label: '✓ 読み込み完了', hint: '' });
  });
});
