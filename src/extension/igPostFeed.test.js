// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

it('続きのボタンが2つあるとき、この投稿のコメントのそばの物を押す', async () => {
  const feed = createIgPostFeed({ onChange: () => {} });
  const list = (id, user) => `<ul><li><a href="/${user}/">x</a></li><li><button id="${id}"><svg aria-label="他のコメントを見る"></svg></button></li></ul>`;
  document.body.innerHTML = `<div>${list('mine', 'u1')}</div><div>${list('other', 'someone')}</div>`;
  const pressed = [];
  for (const id of ['mine', 'other']) document.getElementById(id)?.addEventListener('click', () => pressed.push(id));
  comments('100', [row('1')]);
  const more = feed.more('100');
  await vi.runAllTimersAsync();
  await more;
  expect(pressed).toEqual(['mine']);
});

it('番号の無い応答では、親を知っている返信だけを足す', () => {
  const feed = createIgPostFeed({ onChange: () => {} });
  comments('100', [row('1')]);
  comments('', [row('2', { parentId: '1' }), row('3', { parentId: '999' })], { hasMore: null, total: null });
  expect(feed.rows('100').map((r) => r.commentId)).toEqual(['1', '2']);
});

it('埋め込みの JSON が壊れていても落ちない', () => {
  const feed = createIgPostFeed({ onChange: () => {} });
  document.body.innerHTML = '<script type="application/json">{"code":"DSampleAb1_",</script>';
  expect(feed.post('DSampleAb1_')).toBeNull();
});

it('直接開いた投稿は、埋め込みの最初のコメントを出す。通信で続きが届いたら、続きの有無はそちらを使う', () => {
  const node = (pk) => ({ pk, text: 'いい', created_at: 1_798_000_000, user: { username: `u${pk}` } });
  document.body.innerHTML = `<script type="application/json">${JSON.stringify({ a: { comments_media: { id: 'POLARIS_1000001', comments_connection: { edges: [{ node: node('18000001') }], page_info: { has_next_page: true } } } } })}</script>`;
  const opened = createIgPostFeed({ onChange: () => {} });
  expect(opened.rows('1000001').map((r) => r.commentId)).toEqual(['18000001']);
  expect(opened.feedState('1000001').hasMore).toBe(true);

  const late = createIgPostFeed({ onChange: () => {} });
  comments('1000001', [row('18000002')], { hasMore: false });
  expect(late.rows('1000001')).toHaveLength(2);
  expect(late.feedState('1000001').hasMore).toBe(false);
});

it('返信だけの通信が先に届いても、埋め込みの「続きあり」を捨てない', () => {
  document.body.innerHTML = `<script type="application/json">${JSON.stringify({ comments_media: { id: 'POLARIS_1000001', comments_connection: { edges: [{ node: { pk: '18000001', text: 'いい', created_at: 1_798_000_000, user: { username: 'aoi' } } }], page_info: { has_next_page: true } } } })}</script>`;
  const feed = createIgPostFeed({ onChange: () => {} });
  comments('1000001', [row('18000009', { parentId: '18000001' })], { hasMore: null, total: null });
  expect(feed.rows('1000001')).toHaveLength(2);
  expect(feed.feedState('1000001')).toMatchObject({ hasMore: true, done: false });
});

it('ログインしていない投稿で続きが届かなければ、ログインが要ると伝えて、もう押さない', async () => {
  const list = { id: 'x', pk: '1000001', comments_connection: { edges: [{ node: { pk: '18000001', text: 'いい', created_at: 1_798_000_000, user: { username: 'aoi' } } }], page_info: { has_next_page: true } } };
  const open = async (key) => {
    document.body.innerHTML = `<script type="application/json">${JSON.stringify({ data: { [key]: list } })}</script><button id="more"><svg aria-label="他のコメントを見る"></svg></button>`;
    const click = vi.fn();
    document.getElementById('more')?.addEventListener('click', click);
    const feed = createIgPostFeed({ onChange: () => {} });
    feed.rows('1000001');
    for (let i = 0; i < 2; i += 1) {
      const more = feed.more('1000001');
      await vi.runAllTimersAsync();
      expect(await more).toBe(false);
    }
    return { error: feed.feedState('1000001').error, clicks: click.mock.calls.length };
  };
  expect(await open('xig_polaris_media')).toEqual({ error: 'signed-out', clicks: 1 });
  expect(await open('comments_media')).toEqual({ error: undefined, clicks: 2 });
});

it('公式の件数まで届いたら、応答が「続きあり」でも続きは無い', async () => {
  const feed = createIgPostFeed({ onChange: () => {} });
  document.body.innerHTML = '<button id="more"><svg aria-label="他のコメントを見る"></svg></button>';
  const click = vi.fn();
  document.getElementById('more')?.addEventListener('click', click);
  comments('100', [row('1'), row('2'), row('3')], { total: 3 });
  expect(feed.feedState('100')).toMatchObject({ loaded: 3, hasMore: false, done: true });
  expect(await feed.more('100')).toBe(false);
  expect(click).not.toHaveBeenCalled();
});

describe('リール(コメントボタンを押すまでコメントが来ない)', () => {
  /** @param {string} id @param {number} top */
  const reelButton = (id, top) => {
    const b = document.createElement('div');
    b.id = id;
    b.setAttribute('role', 'button');
    b.innerHTML = '<svg aria-label="コメント"></svg>';
    b.getBoundingClientRect = () => /** @type {any} */ ({ width: 24, height: 24, top, bottom: top + 24 });
    document.body.append(b);
    return b;
  };
  beforeEach(() => /** @type {any} */ (window).happyDOM.setURL('https://www.instagram.com/reels/DSampleAb2_/'));
  afterEach(() => /** @type {any} */ (window).happyDOM.setURL('about:blank'));

  it('見えているリールのコメント欄を開いて、届いた分を並べる', async () => {
    const feed = createIgPostFeed({ onChange: () => {} });
    const pressed = [];
    reelButton('prev', -400).addEventListener('click', () => pressed.push('prev'));
    reelButton('now', window.innerHeight / 2).addEventListener('click', () => { pressed.push('now'); setTimeout(() => comments('200', [row('1')]), 200); });
    reelButton('next', window.innerHeight + 300).addEventListener('click', () => pressed.push('next'));
    const more = feed.more('200');
    expect(feed.feedState('200').loading).toBe(true);
    await vi.runAllTimersAsync();
    expect(await more).toBe(true);
    expect(pressed).toEqual(['now']);
    expect(feed.feedState('200')).toMatchObject({ loaded: 1, loading: false });
  });

  it('開いても届かなければ、読み込み中のまま待たせない', async () => {
    const feed = createIgPostFeed({ onChange: () => {} });
    reelButton('now', 100);
    const more = feed.more('200');
    await vi.runAllTimersAsync();
    expect(await more).toBe(false);
    expect(feed.feedState('200')).toMatchObject({ loading: false, needsOpen: true });
  });
});
