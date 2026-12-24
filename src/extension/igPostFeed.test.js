// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createIgPostFeed } from './igPostFeed.js';

const row = (commentId, over = {}) => ({ commentId, parentId: '', username: `u${commentId}`, name: '', avatarUrl: '', text: 'あ', postedAtMs: 1, likeCount: null, replyCount: null, verified: false, ...over });
const send = (msg) => window.dispatchEvent(new MessageEvent('message', { source: window, data: { source: 'nl-ig-main', ...msg } }));
const comments = (mediaId, rows, over = {}) => send({ t: 'comments', page: { mediaId, rows, hasMore: true, total: 9, ...over } });

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

it('投稿ごとにためる。番号の無い返信は、親コメントのある投稿に入る', () => {
  const onChange = vi.fn();
  const feed = createIgPostFeed({ onChange });
  expect(feed.feedState('100')).toMatchObject({ loaded: 0, done: false, auto: false });
  comments('100', [row('1')]);
  comments('200', [row('2')], { hasMore: false, total: 1 });
  comments('', [row('3', { parentId: '2' })], { hasMore: null, total: null });
  comments('', [row('4', { parentId: '知らない親' })], { hasMore: null, total: null });
  expect(feed.rows('100').map((r) => r.commentId)).toEqual(['1']);
  expect(feed.rows('200').map((r) => r.commentId)).toEqual(['2', '3']);
  expect(feed.feedState('200')).toMatchObject({ loaded: 2, total: 1, done: true });
  expect(onChange).toHaveBeenCalled();
});

it('続きはページのボタンを押して、届いたら true', async () => {
  const feed = createIgPostFeed({ onChange: () => {} });
  document.body.innerHTML = '<div role="dialog">会場の枠</div><button id="more"><svg aria-label="他のコメントを見る"></svg></button>';
  const click = vi.fn(() => setTimeout(() => comments('100', [row('2')], { hasMore: false }), 200));
  document.getElementById('more')?.addEventListener('click', click);
  comments('100', [row('1')]);
  const more = feed.more('100');
  expect(feed.feedState('100').loading).toBe(true);
  await vi.runAllTimersAsync();
  expect(await more).toBe(true);
  expect(feed.feedState('100')).toMatchObject({ loaded: 2, loading: false, done: true });
  expect(await feed.more('100')).toBe(false);
  expect(click).toHaveBeenCalledTimes(1);
});

it('ボタンが無いとき、何も押さずに終わる', async () => {
  const feed = createIgPostFeed({ onChange: () => {} });
  comments('100', [row('1')]);
  const more = feed.more('100');
  await vi.runAllTimersAsync();
  expect(await more).toBe(false);
  expect(feed.feedState('100')).toMatchObject({ loading: false, hasMore: true });
});
