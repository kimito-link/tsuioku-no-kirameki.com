// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { igMediaIdFromShortcode } from '../lib/instagram/igParse.js';
import { createIgPostFeed } from './igPostFeed.js';
import { rememberInfluenceCounts, scheduleInfluenceRead } from './influenceCacheClient.js';

vi.mock('./influenceCacheClient.js', () => ({ rememberInfluenceCounts: vi.fn(), scheduleInfluenceRead: vi.fn() }));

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

it('コメントをオフにした投稿は、オフだと知らせる。0件なだけの投稿では言わない', () => {
  const code = 'DSampleAb1_';
  const mediaId = igMediaIdFromShortcode(code);
  for (const disabled of [true, null]) {
    document.body.innerHTML = `<script type="application/json">${JSON.stringify({ code, pk: mediaId, comment_count: 0, comments_disabled: disabled, user: { username: 'owner.san' } })}</script>`;
    const feed = createIgPostFeed({ onChange: () => {} });
    feed.post(code);
    expect(feed.feedState(mediaId).error).toBe(disabled ? 'comments-off' : undefined);
  }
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

it('まだ届いていない返信の数を出す', () => {
  const feed = createIgPostFeed({ onChange: () => {} });
  comments('100', [row('1', { replyCount: 3 }), row('2', { parentId: '1' })], { hasMore: false, total: 4 });
  expect(feed.feedState('100')).toMatchObject({ done: false, hasMore: true, auto: true, unreadReplies: 2 });
});

it('親コメントを読み終えたら、たたまれた返信を1つずつ開く。開くボタンが無くなったら終わる', async () => {
  const feed = createIgPostFeed({ onChange: () => {} });
  comments('100', [row('1', { replyCount: 2 }), row('2', { replyCount: 1 })], { hasMore: false, total: 9 });
  document.body.innerHTML = '<a href="/u1/">u1</a><button id="a">返信2件を見る</button><button id="b">1件の返信をすべて見る</button><button id="c">返信する</button>';
  const pressed = [];
  for (const id of ['a', 'b', 'c']) document.getElementById(id)?.addEventListener('click', () => pressed.push(id));
  document.getElementById('a')?.addEventListener('click', () => setTimeout(() => comments('', [row('3', { parentId: '1' })], { hasMore: null, total: null }), 100));
  for (let i = 0; i < 3; i += 1) {
    const more = feed.more('100');
    await vi.runAllTimersAsync();
    await more;
  }
  expect(pressed).toEqual(['a', 'b']);
  expect(feed.feedState('100')).toMatchObject({ loaded: 3, hasMore: false, done: true, unreadReplies: 2 });
});

it('自分から続けるのは1投稿40回まで。超えたら人が押したときだけ読む', async () => {
  const feed = createIgPostFeed({ onChange: () => {} });
  comments('100', [row('1')], { total: 9999 });
  document.body.innerHTML = '<button id="more"><svg aria-label="他のコメントを見る"></svg></button>';
  let n = 1;
  document.getElementById('more')?.addEventListener('click', () => { n += 1; const id = String(n); setTimeout(() => comments('100', [row(id)], { total: 9999 }), 100); });
  let turns = 0;
  while (feed.feedState('100').auto && turns < 60) {
    const more = feed.more('100');
    await vi.runAllTimersAsync();
    await more;
    turns += 1;
  }
  expect(n - 1).toBeGreaterThanOrEqual(40);
  expect(n - 1).toBeLessThanOrEqual(42);
  expect(feed.feedState('100')).toMatchObject({ hasMore: true, auto: false });
});

it('コメント欄を下まで送ったあと、人が読んでいた場所へ戻す', async () => {
  const feed = createIgPostFeed({ onChange: () => {} });
  document.body.innerHTML = '<div id="box" style="overflow-y:auto"><ul><li><a href="/u1/">x</a></li></ul></div>';
  const box = /** @type {HTMLElement} */ (document.getElementById('box'));
  Object.defineProperty(box, 'scrollHeight', { value: 900 });
  Object.defineProperty(box, 'clientHeight', { value: 300 });
  box.scrollTop = 120;
  comments('100', [row('1')]);
  const more = feed.more('100');
  await vi.advanceTimersByTimeAsync(50);
  expect(box.scrollTop).toBeGreaterThan(120);
  await vi.runAllTimersAsync();
  await more;
  expect(box.scrollTop).toBe(120);
});

it('重いページが下に着いたことに気づくのが遅くても、続きが届く', async () => {
  const feed = createIgPostFeed({ onChange: () => {} });
  document.body.innerHTML = '<div id="box" style="overflow-y:auto"><ul><li><a href="/u1/">x</a></li></ul></div>';
  const box = /** @type {HTMLElement} */ (document.getElementById('box'));
  Object.defineProperty(box, 'scrollHeight', { value: 900 });
  Object.defineProperty(box, 'clientHeight', { value: 300 });
  comments('100', [row('1')]);
  // ページは600msおきにしか自分の位置を見ない。下にいたら続きを読む
  const page = setInterval(() => {
    if (box.scrollTop < 600) return;
    clearInterval(page);
    setTimeout(() => comments('100', [row('2')], { hasMore: false }), 300);
  }, 600);
  const more = feed.more('100');
  await vi.advanceTimersByTimeAsync(1000);
  expect(feed.feedState('100').loaded).toBe(2);
  expect(box.scrollTop).toBe(0); // 届いたら待たずに戻す
  await vi.advanceTimersByTimeAsync(9000);
  clearInterval(page);
  expect(await more).toBe(true);
});

it('ページが受け取ったフォロワー数を控える。名前の形でない物は捨てる', () => {
  document.body.innerHTML = `<script type="application/json">${JSON.stringify({ data: { xig_user_by_username: { username: 'Owner.San', follower_count: 113_000 } } })}</script>`;
  createIgPostFeed({ onChange: () => {} });
  expect(rememberInfluenceCounts).toHaveBeenLastCalledWith([{ key: 'ig:owner.san', count: 113_000 }]);
  send({ t: 'followers', people: [{ username: 'hana', count: 20 }, { username: '<b>', count: 9 }] });
  expect(rememberInfluenceCounts).toHaveBeenLastCalledWith([{ key: 'ig:hana', count: 20 }]);
});

it('「影響力」を選んだら、名前に触れた合図で1人ずつ読む。会場を閉じたら読まない。案内が来なければもう読まない', async () => {
  const id = igMediaIdFromShortcode('DSampleAb1_');
  window.happyDOM?.setURL?.('https://www.instagram.com/p/DSampleAb1_/');
  const feed = createIgPostFeed({ onChange: () => {} });
  comments(id, Array.from({ length: 30 }, (_, i) => row(String(i))));
  document.body.innerHTML = '<a href="/u0/">u0</a><a href="/u1/">u1</a><a href="/u2/">u2</a>';
  const touched = [];
  document.body.addEventListener('mouseover', (ev) => {
    touched.push(ev.target.textContent);
    if (ev.target.textContent === 'u0') setTimeout(() => send({ t: 'followers', people: [{ username: 'u0', count: 70 }] }), 100);
  });
  vi.mocked(scheduleInfluenceRead).mockClear();
  feed.readInfluence(id);
  const jobs = vi.mocked(scheduleInfluenceRead).mock.calls;
  expect(jobs).toHaveLength(20);
  expect(jobs[0][0]).toBe('ig:u0');
  const run = async (i) => { const p = jobs[i][1](); await vi.runAllTimersAsync(); return p; };

  expect(await run(0)).toBeUndefined();
  expect(touched).toEqual([]);
  document.documentElement.classList.add('nlsb-venue-open');
  expect(await run(0)).toBe(70);
  expect(await run(1)).toBeUndefined();
  expect(await run(2)).toBeUndefined();
  expect(touched).toEqual(['u0', 'u1']);
  document.documentElement.classList.remove('nlsb-venue-open');
});
