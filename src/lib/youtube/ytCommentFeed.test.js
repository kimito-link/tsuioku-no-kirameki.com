import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { parseYtCommentNextPage, ytFirstCommentTokenFromInitialData, ytFirstCommentContinuationFromInitialData, isYtCommentResponseUrl } from './ytCommentNextPage.js';
import { createYtCommentFeedStore, ytAuthorsFromCommentRows, mergeYtFeedAndDomComments, orderYtCommentThreads, YT_COMMENT_FEED_MSG } from './ytCommentFeedStore.js';
import { createYtCommentFeedPage } from './ytCommentFeedPage.js';
import { YT_NEXT_FIRST, YT_NEXT_APPEND, YT_NEXT_RELATED, YT_NEXT_LAST, YT_INITIAL_DATA_WITH_COMMENTS } from './fixtures/ytNextComments2026-11-30.js';

const NOW = Date.UTC(2026, 10, 30, 3, 0, 0);
const VID = 'UC_qla6FQwM';

describe('parseYtCommentNextPage(2026-11-30 実測の形)', () => {
  it('最初の1回: 並び順・件数・続きのトークン・本文・いいね・返信数', () => {
    const p = parseYtCommentNextPage(YT_NEXT_FIRST, { nowMs: NOW });
    expect(p.isComments).toBe(true);
    expect(p.total).toBe(7496);
    expect(p.nextToken).toBe('TOKEN-PAGE-2');
    // mutation の順(2,1,3)ではなく、並び(commentKey)の順(1,2,3)
    expect(p.comments.map((c) => c.commentId)).toEqual(['UgyMols1Mm0W4gQjL594AaABAg', 'Ugy_JyWlaQVtZA1V7Pl4AaABAg', 'UgzrHbaUOUWBG4askgl4AaABAg']);
    const c1 = p.comments[0];
    expect(c1.channelId).toBe('UC4uARFAceVMBgBz7Y23uiCg');
    expect(c1.handle).toBe('@rascal_7932');
    expect(c1.name).toBe('rascal_7932');
    expect(c1.text).toContain('初音ミク');
    expect(c1.likeCount).toBe(9812);
    expect(c1.replyCount).toBe(10);
    expect(c1.replyLevel).toBe(0);
    expect(c1.avatarUrl).toMatch(/^https:\/\/yt3\.ggpht\.com\//);
    expect(c1.postedAtMs).toBeGreaterThan(0);
    expect(c1.timeText).toBe('7 年前');
    expect(p.comments[2].edited).toBe(true);
    expect(p.comments[2].timeText).toBe('9 か月前');
  });

  it('ハートは状態(heartState)で決める。全部に付く説明文(heartActiveTooltip)では決めない', () => {
    const p = parseYtCommentNextPage(YT_NEXT_FIRST, { nowMs: NOW });
    expect(p.comments.map((c) => c.heart === true)).toEqual([true, false, false]);
  });

  it('2 回目以降: 件数は無い(null)・返信 0 件は replyCount を付けない(空文字を 0 にしない)', () => {
    const p = parseYtCommentNextPage(YT_NEXT_APPEND, { nowMs: NOW });
    expect(p.isComments).toBe(true);
    expect(p.total).toBeNull();
    expect(p.nextToken).toBe('TOKEN-PAGE-3');
    expect(p.comments).toHaveLength(3);
    expect(p.comments[2].replyCount).toBeUndefined();
    expect(p.comments[0].handle).toBe('@ホンドテン-r9g');
  });

  it('関連動画の続き(watch-next-feed)はコメントとして読まない', () => {
    const p = parseYtCommentNextPage(YT_NEXT_RELATED, { nowMs: NOW });
    expect(p.isComments).toBe(false);
    expect(p.nextToken).toBe('');
  });

  it('v0.1.2359 ショート: パネルの targetId でもコメントとして読む(失敗にして 0 件で止めない)', () => {
    const page = structuredClone(YT_NEXT_FIRST);
    for (const ep of page.onResponseReceivedEndpoints) {
      const cmd = ep.reloadContinuationItemsCommand || ep.appendContinuationItemsAction;
      if (cmd) cmd.targetId = 'shorts-engagement-panel-comments-section';
    }
    const p = parseYtCommentNextPage(page, { nowMs: NOW });
    expect(p.isComments).toBe(true);
    expect(p.comments.length).toBeGreaterThan(0);
    expect(p.nextToken).toBe('TOKEN-PAGE-2');
  });

  it('最後のページは続きのトークンが空', () => {
    const p = parseYtCommentNextPage(YT_NEXT_LAST, { nowMs: NOW });
    expect(p.isComments).toBe(true);
    expect(p.nextToken).toBe('');
    expect(p.comments).toHaveLength(1);
  });

  it('形が壊れた1件だけ捨て、残りは読む・中身が無い応答は isComments:false', () => {
    const broken = structuredClone(YT_NEXT_APPEND);
    broken.frameworkUpdates.entityBatchUpdate.mutations[1].payload.commentEntityPayload.properties = null;
    const p = parseYtCommentNextPage(broken, { nowMs: NOW });
    expect(p.comments.map((c) => c.commentId)).toEqual(['UgwlBnxzj4owWkr4fKF4AaABAg', 'UgzJMi6xw1HfllXxvH54AaABAg']);
    expect(parseYtCommentNextPage(null).isComments).toBe(false);
    expect(parseYtCommentNextPage({ foo: 1 }).isComments).toBe(false);
    expect(parseYtCommentNextPage('x').isComments).toBe(false);
  });

  it('ytInitialData からコメント欄の最初のトークンを探す', () => {
    expect(ytFirstCommentTokenFromInitialData(YT_INITIAL_DATA_WITH_COMMENTS)).toBe('FIRST-COMMENT-TOKEN');
    expect(ytFirstCommentTokenFromInitialData({})).toBe('');
    expect(ytFirstCommentTokenFromInitialData(null)).toBe('');
  });
});

describe('createYtCommentFeedStore(隔離された世界の入れ物)', () => {
  const page1 = parseYtCommentNextPage(YT_NEXT_FIRST, { nowMs: NOW });
  const page2 = parseYtCommentNextPage(YT_NEXT_APPEND, { nowMs: NOW });

  it('重複を除いて届いた順にためる・件数と状態を持つ', () => {
    const s = createYtCommentFeedStore();
    expect(s.accept({ source: YT_COMMENT_FEED_MSG, videoId: VID, comments: page1.comments, total: 7496 })).toBe(true);
    expect(s.accept({ source: YT_COMMENT_FEED_MSG, videoId: VID, comments: page1.comments })).toBe(true); // 上書き(順は保つ)
    s.accept({ source: YT_COMMENT_FEED_MSG, videoId: VID, comments: page2.comments, state: { loading: true, mode: 'all', hasMore: true } });
    expect(s.size()).toBe(6);
    expect(s.total()).toBe(7496);
    expect(s.state()).toMatchObject({ loading: true, mode: 'all', hasMore: true });
    expect(s.list()[0].commentId).toBe('UgyMols1Mm0W4gQjL594AaABAg');
    expect(s.list()[5].commentId).toBe('UgzJMi6xw1HfllXxvH54AaABAg');
  });

  it('同じコメントがアイコンの URL なしでもう一度来ても、前の URL を消さない', () => {
    const s = createYtCommentFeedStore();
    const send = (row) => s.accept({ source: YT_COMMENT_FEED_MSG, videoId: VID, comments: [{ commentId: 'c1', ...row }] });
    send({ avatarUrl: 'https://yt3.ggpht.com/a', likeCount: 1 });
    send({ avatarUrl: '', likeCount: 2 });
    expect(s.list()).toEqual([{ commentId: 'c1', avatarUrl: 'https://yt3.ggpht.com/a', likeCount: 2 }]);
  });

  it('別の動画の知らせが来たら前の動画は捨てる・印の違う知らせは無視', () => {
    const s = createYtCommentFeedStore();
    s.accept({ source: YT_COMMENT_FEED_MSG, videoId: VID, comments: page1.comments, total: 7496 });
    expect(s.accept({ source: 'other', videoId: VID, comments: page2.comments })).toBe(false);
    expect(s.accept({ source: YT_COMMENT_FEED_MSG, videoId: 'bad', comments: page2.comments })).toBe(false);
    s.accept({ source: YT_COMMENT_FEED_MSG, videoId: 'abcdefghijk', comments: page2.comments });
    expect(s.videoId()).toBe('abcdefghijk');
    expect(s.size()).toBe(3);
    expect(s.total()).toBeNull();
  });

  it('上限を超えては足さない', () => {
    const s = createYtCommentFeedStore({ max: 4 });
    s.accept({ source: YT_COMMENT_FEED_MSG, videoId: VID, comments: [...page1.comments, ...page2.comments] });
    expect(s.size()).toBe(4);
    expect(s.full()).toBe(true);
  });
});

describe('投稿者・DOM との合わせ方・返信の並び', () => {
  it('投稿者は1人1行・書いた回数は読めた行の数', () => {
    const rows = [
      { commentId: 'a1', channelId: 'UC1', name: 'x', replyLevel: 0, postedAtMs: 10 },
      { commentId: 'b1', channelId: 'UC2', name: 'y', replyLevel: 0 },
      { commentId: 'a1.r', parentId: 'a1', channelId: 'UC1', name: 'x', replyLevel: 1, postedAtMs: 20, avatarUrl: 'https://yt3.ggpht.com/x' },
    ];
    const authors = ytAuthorsFromCommentRows(rows);
    expect(authors.map((a) => a.channelId)).toEqual(['UC1', 'UC2']);
    expect(authors[0]).toMatchObject({ commentCount: 2, postedAtMs: 20, avatarUrl: 'https://yt3.ggpht.com/x', commentId: 'a1' });
  });

  it('ページのデータを先・DOM にしか無い行は後ろ・同じ行は DOM の項目だけ足す・返信は親の後ろ', () => {
    const feed = [
      { commentId: 'p1', replyLevel: 0, text: 'feed', likeCount: 5 },
      { commentId: 'p2', replyLevel: 0, text: 'two' },
    ];
    const dom = [
      { commentId: 'p1', replyLevel: 0, text: 'dom', member: 'メンバー（1 か月）' },
      { commentId: 'p1.r1', parentId: 'p1', replyLevel: 1, text: 'reply' },
    ];
    const out = mergeYtFeedAndDomComments(feed, dom);
    expect(out.map((r) => r.commentId)).toEqual(['p1', 'p1.r1', 'p2']);
    expect(out[0]).toMatchObject({ text: 'feed', likeCount: 5, member: 'メンバー（1 か月）' });
    expect(mergeYtFeedAndDomComments([], dom)).toEqual(dom);
    expect(orderYtCommentThreads([{ commentId: 'r', parentId: 'zz', replyLevel: 1 }])).toHaveLength(1);
  });
});

/** @param {any[]} responses */
function rig(responses, opts = {}) {
  const posts = /** @type {any[]} */ ([]);
  const calls = /** @type {any[]} */ ([]);
  const timers = /** @type {{ fn: () => void, ms: number }[]} */ ([]);
  let vid = VID;
  const feed = createYtCommentFeedPage({
    fetchFn: async (url, init) => {
      calls.push({ url, init });
      const r = responses.shift();
      if (r instanceof Error) throw r;
      if (typeof r === 'number') return { ok: false, status: r, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => r };
    },
    getVideoId: () => vid,
    getInitialData: () => YT_INITIAL_DATA_WITH_COMMENTS,
    getContext: () => ({ client: { clientName: 'WEB', clientVersion: '2.20261125.00.00', hl: 'ja' }, user: { lockedSafetyMode: false } }),
    post: (m) => posts.push(m),
    setTimeoutFn: (fn, ms) => {
      timers.push({ fn, ms });
      return timers.length;
    },
    clearTimeoutFn: () => {},
    now: () => NOW,
    ...opts,
  });
  const flush = () => new Promise((r) => setTimeout(r, 0));
  return { feed, posts, calls, timers, flush, setVid: (/** @type {string} */ v) => { vid = v; } };
}
describe('createYtCommentFeedPage(ページの世界・続きを読む)', () => {


  it('最初の続きを待つあいだに同じ動画の移動の知らせが来ても、届いたコメントを捨てない', async () => {
    const { feed, posts, flush } = rig([YT_NEXT_FIRST]);
    feed.onSignal(`all:${VID}`);
    feed.onNavigate();
    await flush();
    expect(posts.at(-1).comments.length).toBeGreaterThan(0);
  });

  it('開いただけ・YouTube 自身の応答を読むだけでは何も送らない(横読み)', async () => {
    const { feed, posts, calls } = rig([]);
    feed.onNextResponse(YT_NEXT_FIRST, '', VID);
    feed.onNextResponse(YT_NEXT_RELATED, '', VID);
    expect(calls).toHaveLength(0);
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ source: YT_COMMENT_FEED_MSG, videoId: VID, total: 7496 });
    expect(posts[0].comments).toHaveLength(3);
    expect(posts[0].state.hasMore).toBe(true);
  });

  it('URL の動画として渡されても、返事の続きの印が別の動画なら混ぜない', () => {
    const { feed, posts } = rig([]);
    const next = (/** @type {string} */ id) => JSON.parse(JSON.stringify(YT_NEXT_FIRST).replace('TOKEN-PAGE-2', btoa(`\x12\x0b${id}`)));
    feed.onNextResponse(next('otherVideo1'), '', VID);
    expect(posts).toHaveLength(0);
    feed.onNextResponse(next(VID), '', VID);
    expect(posts).toHaveLength(1);
  });

  it('more: YouTube の最後のトークンで 1 ページだけ・同じサイトの cookie を付ける・context は client だけ', async () => {
    const { feed, posts, calls, timers, flush } = rig([YT_NEXT_APPEND]);
    feed.onNextResponse(YT_NEXT_FIRST, '', VID);
    feed.onSignal(`more:${VID}`);
    feed.onSignal(`more:${VID}`); // 前の要求が終わるまで次は送らない
    await flush();
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('/youtubei/v1/next?prettyPrint=false');
    expect(calls[0].init.credentials).toBe('same-origin');
    const body = JSON.parse(calls[0].init.body);
    expect(body.continuation).toBe('TOKEN-PAGE-2');
    expect(Object.keys(body.context)).toEqual(['client']);
    expect(timers).toHaveLength(0);
    expect(posts.at(-1).comments).toHaveLength(3);
    expect(feed.snapshot()).toMatchObject({ token: 'TOKEN-PAGE-3', mode: '', loaded: 6 });
  });

  it('コメント欄まで送る前でも、ytInitialData のトークンで始められる', async () => {
    const { feed, calls, flush } = rig([YT_NEXT_FIRST]);
    feed.onSignal(`more:${VID}`);
    await flush();
    expect(JSON.parse(calls[0].init.body).continuation).toBe('FIRST-COMMENT-TOKEN');
  });

  it('v0.1.2354 ショート: 最初の続きが /browse なら /browse で取りに行き、2 ページ目以降も同じ先へ', async () => {
    const shorts = {
      engagementPanels: [{ engagementPanelSectionListRenderer: { content: { sectionListRenderer: { contents: [{ itemSectionRenderer: {
        sectionIdentifier: 'comment-item-section',
        contents: [{ continuationItemRenderer: { continuationEndpoint: {
          commandMetadata: { webCommandMetadata: { sendPost: true, apiUrl: '/youtubei/v1/browse' } },
          continuationCommand: { token: 'SHORTS-FIRST-TOKEN', request: 'CONTINUATION_REQUEST_TYPE_BROWSE' },
        } } }],
      } }] } } } }],
    };
    const { feed, calls, flush } = rig([YT_NEXT_FIRST, YT_NEXT_APPEND], { getInitialData: () => shorts });
    feed.onSignal(`more:${VID}`);
    await flush();
    expect(calls[0].url).toBe('/youtubei/v1/browse?prettyPrint=false');
    expect(JSON.parse(calls[0].init.body).continuation).toBe('SHORTS-FIRST-TOKEN');
    feed.onSignal(`more:${VID}`);
    await flush();
    expect(calls[1].url).toBe('/youtubei/v1/browse?prettyPrint=false');
    // 別の動画へ移ったら、通常の /next に戻る
    feed.onNavigate();
    expect(ytFirstCommentContinuationFromInitialData(YT_INITIAL_DATA_WITH_COMMENTS)).toEqual({ token: 'FIRST-COMMENT-TOKEN', api: 'next' });
    expect(ytFirstCommentContinuationFromInitialData(shorts)).toEqual({ token: 'SHORTS-FIRST-TOKEN', api: 'browse' });
  });

  it('v0.1.2359 ショート: /next と /browse の両方があるときは、ページ送りのある /next を使う', async () => {
    const both = {
      engagementPanels: [{ engagementPanelSectionListRenderer: { content: { sectionListRenderer: { contents: [
        { itemSectionRenderer: {
          sectionIdentifier: 'comment-item-section',
          targetId: 'shorts-engagement-panel-comments-section',
          contents: [{ continuationItemRenderer: { continuationEndpoint: {
            commandMetadata: { webCommandMetadata: { apiUrl: '/youtubei/v1/browse' } },
            continuationCommand: { token: 'SHORTS-BROWSE-TOKEN' },
          } } }],
        } },
        { itemSectionRenderer: {
          sectionIdentifier: 'comment-item-section',
          targetId: 'comments-section',
          contents: [{ continuationItemRenderer: { continuationEndpoint: {
            commandMetadata: { webCommandMetadata: { apiUrl: '/youtubei/v1/next' } },
            continuationCommand: { token: 'SHORTS-NEXT-TOKEN' },
          } } }],
        } },
      ] } } } }],
    };
    const { feed, calls, flush } = rig([YT_NEXT_APPEND], { getInitialData: () => both });
    feed.onSignal(`more:${VID}`);
    await flush();
    expect(calls[0].url).toBe('/youtubei/v1/next?prettyPrint=false');
    expect(JSON.parse(calls[0].init.body).continuation).toBe('SHORTS-NEXT-TOKEN');
    expect(feed.snapshot().error).toBe('');
    expect(feed.snapshot().loaded).toBeGreaterThan(0);
  });

  it('v0.1.2359 ショート: パネル応答を自分で読んでも失敗にしない', async () => {
    const page = structuredClone(YT_NEXT_FIRST);
    for (const ep of page.onResponseReceivedEndpoints) {
      const cmd = ep.reloadContinuationItemsCommand || ep.appendContinuationItemsAction;
      if (cmd) cmd.targetId = 'shorts-engagement-panel-comments-section';
    }
    const panelOnly = {
      engagementPanels: [{ engagementPanelSectionListRenderer: { content: { sectionListRenderer: { contents: [{ itemSectionRenderer: {
        sectionIdentifier: 'comment-item-section',
        targetId: 'shorts-engagement-panel-comments-section',
        contents: [{ continuationItemRenderer: { continuationEndpoint: {
          commandMetadata: { webCommandMetadata: { apiUrl: '/youtubei/v1/browse' } },
          continuationCommand: { token: 'SHORTS-PANEL-TOKEN' },
        } } }],
      } }] } } } }],
    };
    const { feed, calls, posts, flush } = rig([page], { getInitialData: () => panelOnly });
    feed.onSignal(`more:${VID}`);
    await flush();
    expect(calls[0].url).toBe('/youtubei/v1/browse?prettyPrint=false');
    expect(feed.snapshot().error).toBe('');
    expect(feed.snapshot().loaded).toBeGreaterThan(0);
    expect(posts.at(-1).state.error).toBe('');
    expect(posts.at(-1).comments.length).toBeGreaterThan(0);
  });

  it('投稿した人がコメントをオフにしている動画は、何も送らずオフだと知らせる(2026-12-29 本物のページの形)', async () => {
    const section = (url) => ({ contents: { twoColumnWatchNextResults: { results: { results: { contents: [{ itemSectionRenderer: { sectionIdentifier: 'comment-item-section', contents: [{ messageRenderer: { text: { runs: [{ text: 'Comments are turned off. ' }, { text: 'Learn more', navigationEndpoint: { urlEndpoint: { url } } }] } } }] } }] } } } } });
    const off = rig([], { getInitialData: () => section('https://support.google.com/youtube/answer/9706180?hl=en') });
    off.feed.onSignal(`all:${VID}`);
    await off.flush();
    expect(off.calls).toHaveLength(0);
    expect(off.posts.at(-1).state).toMatchObject({ error: 'comments-off', loading: false, done: false });
    // ほかの理由の知らせをオフと言わない
    const other = rig([], { getInitialData: () => section('https://support.google.com/youtube/answer/174084') });
    other.feed.onSignal(`all:${VID}`);
    await other.flush();
    expect(other.posts.at(-1).state.error).toBe('');
  });

  it('v0.1.2354: 最初の続きが見つからない(別のショートの応答しか無い)ときは送らず「これ以上ありません」', async () => {
    const { feed, calls, posts, flush } = rig([], { getInitialData: () => null });
    feed.onSignal(`more:${VID}`);
    await flush();
    expect(calls).toHaveLength(0);
    expect(posts.at(-1).state.done).toBe(true);
  });

  it('v0.1.2359: 横読みが 20 件だけで続きトークンを落としても、more は ytInitialData の続きを使う', async () => {
    const first = JSON.parse(JSON.stringify(YT_NEXT_FIRST));
    const dropTok = (/** @type {any} */ node) => {
      if (!node || typeof node !== 'object') return;
      if (node.continuationItemRenderer) delete node.continuationItemRenderer;
      for (const v of Object.values(node)) dropTok(v);
    };
    dropTok(first);
    const { feed, calls, flush } = rig([YT_NEXT_APPEND]);
    feed.onNextResponse(first, '', VID);
    expect(feed.snapshot().loaded).toBeGreaterThan(0);
    expect(feed.snapshot().token).toBe('');
    feed.onSignal(`more:${VID}`);
    await flush();
    expect(calls).toHaveLength(1);
    expect(JSON.parse(calls[0].init.body).continuation).toBe('FIRST-COMMENT-TOKEN');
  });

  it('all: 2 秒あけて続け、上の階と返信を交互に 1 ページずつ読む(上の階の続きは失わない)', async () => {
    const replyPage = JSON.parse(JSON.stringify(YT_NEXT_LAST));
    replyPage.onResponseReceivedEndpoints[0].appendContinuationItemsAction.targetId = 'comment-replies-item-UgyMols1Mm0W4gQjL594AaABAg';
    const { feed, calls, timers, flush } = rig([YT_NEXT_APPEND, replyPage, YT_NEXT_LAST]);
    feed.onNextResponse(YT_NEXT_FIRST, '', VID);
    feed.onSignal(`all:${VID}`);
    await flush();
    expect(JSON.parse(calls[0].init.body).continuation).toBe('TOKEN-PAGE-2');
    expect(timers[0].ms).toBe(2000);
    timers[0].fn();
    await flush();
    expect(calls).toHaveLength(2);
    // 2 回目は返信の列(上の階を読み終えるまで待たない)
    expect(JSON.parse(calls[1].init.body).continuation).toMatch(/^REPLYTOKEN-/);
    expect(calls[1].init.credentials).toBe('same-origin');
    expect(feed.snapshot().token).toBe('TOKEN-PAGE-3');
    expect(feed.snapshot().done).toBe(false);
    expect(timers.at(-1).ms).toBe(2000);
    timers.at(-1).fn();
    await flush();
    expect(calls).toHaveLength(3);
    expect(JSON.parse(calls[2].init.body).continuation).toBe('TOKEN-PAGE-3');
  });

  it('返信トークンの無い最後のページは終わる', async () => {
    const { feed, flush } = rig([YT_NEXT_LAST]);
    feed.onSignal(`all:${VID}`);
    await flush();
    expect(feed.snapshot()).toMatchObject({ done: true, mode: '', replyQueued: 0 });
  });

  it('more は返信を取りに行かない', async () => {
    const { feed, calls, timers, flush } = rig([YT_NEXT_LAST]);
    feed.onNextResponse(YT_NEXT_FIRST, '', VID);
    feed.onSignal(`more:${VID}`);
    await flush();
    expect(calls).toHaveLength(1);
    expect(JSON.parse(calls[0].init.body).continuation).toBe('TOKEN-PAGE-2');
    expect(calls[0].init.credentials).toBe('same-origin');
    expect(timers).toHaveLength(0);
    expect(feed.snapshot().mode).toBe('');
    expect(feed.snapshot().done).toBe(false);
    expect(feed.snapshot().replyQueued).toBe(3);
  });

  it('v0.1.2375: 上の階が尽きたあとの more は返信の列を 1 ページずつ読み、返信も尽きたら done', async () => {
    const replyLast = JSON.parse(JSON.stringify(YT_NEXT_LAST));
    replyLast.onResponseReceivedEndpoints[0].appendContinuationItemsAction.targetId = 'comment-replies-item-UgyMols1Mm0W4gQjL594AaABAg';
    // 返信のページには返信トークン(subThreads)を持たせない
    const strip = (/** @type {any} */ o) => JSON.parse(JSON.stringify(o, (k, v) => (k === 'subThreads' || k === 'replies' ? undefined : v)));
    const { feed, calls, posts, flush } = rig([YT_NEXT_LAST, strip(replyLast), strip(replyLast), strip(replyLast)]);
    feed.onNextResponse(YT_NEXT_FIRST, '', VID);
    feed.onSignal(`more:${VID}`);
    await flush();
    expect(feed.snapshot().replyQueued).toBe(3);
    expect(posts.at(-1).state.hasMore).toBe(true); // 上の階は尽きても返信が残っていれば「続きがある」
    for (let i = 0; i < 3; i++) {
      feed.onSignal(`more:${VID}`);
      await flush();
      expect(JSON.parse(calls[1 + i].init.body).continuation).toMatch(/^REPLYTOKEN-/);
    }
    expect(calls).toHaveLength(4);
    expect(feed.snapshot()).toMatchObject({ done: true, replyQueued: 0 });
    expect(posts.at(-1).state.hasMore).toBe(false);
  });

  it('自分で読み始めたあとは、YouTube 自身の古い続きでトークンを巻き戻さない', async () => {
    const { feed, flush } = rig([YT_NEXT_APPEND]);
    feed.onNextResponse(YT_NEXT_FIRST, '', VID);
    feed.onSignal(`more:${VID}`);
    await flush();
    feed.onNextResponse(YT_NEXT_APPEND, '', VID); // 人が YouTube のコメント欄を下に送った
    expect(feed.snapshot().token).toBe('TOKEN-PAGE-3');
  });

  it('429 はすぐ止める・失敗 2 回で止める', async () => {
    const a = rig([429]);
    a.feed.onNextResponse(YT_NEXT_FIRST, '', VID);
    a.feed.onSignal(`all:${VID}`);
    await a.flush();
    expect(a.feed.snapshot()).toMatchObject({ error: 'busy', mode: '' });
    expect(a.posts.at(-1).state.error).toBe('busy');
    expect(a.timers).toHaveLength(0);

    const b = rig([500, new Error('net')]);
    b.feed.onNextResponse(YT_NEXT_FIRST, '', VID);
    b.feed.onSignal(`all:${VID}`);
    await b.flush();
    expect(b.timers).toHaveLength(1); // 1 回目の失敗は待ってやり直す
    b.timers[0].fn();
    await b.flush();
    expect(b.feed.snapshot()).toMatchObject({ error: 'failed', mode: '' });
    expect(b.calls).toHaveLength(2);
  });

  it('止める・別の動画の合図は無視・動画が変わったら読みかけを捨てる', async () => {
    const { feed, posts, calls, timers, flush, setVid } = rig([YT_NEXT_APPEND, YT_NEXT_APPEND]);
    feed.onNextResponse(YT_NEXT_FIRST, '', VID);
    feed.onSignal('all:abcdefghijk');
    expect(calls).toHaveLength(0);
    feed.onSignal(`all:${VID}`);
    setVid('abcdefghijk');
    await flush();
    // 応答は前の動画のものなので捨てる(どの知らせにもコメントを載せない)・続きの予約もしない
    expect(posts.every((m) => m.videoId === VID && m.comments.length <= 3)).toBe(true);
    expect(posts.filter((m) => m.comments.length > 0)).toHaveLength(1); // 横読みの最初の1回だけ
    expect(feed.snapshot()).toMatchObject({ vid: 'abcdefghijk', loaded: 0, token: '', mode: '' });
    expect(timers).toHaveLength(0);
  });

  it('上限で止める', async () => {
    const { feed, flush } = rig([YT_NEXT_APPEND], { max: 4 });
    feed.onNextResponse(YT_NEXT_FIRST, '', VID);
    feed.onSignal(`all:${VID}`);
    await flush();
    expect(feed.snapshot()).toMatchObject({ loaded: 4, done: true, mode: '' });
  });
});

describe('v0.1.2308: 実測の形の返信トークンを読む', () => {
  it('最初のページの subThreads から返信トークンを3つ取る', () => {
    const p = parseYtCommentNextPage(YT_NEXT_FIRST, { nowMs: NOW });
    expect(p.replyTokens).toEqual([
      'REPLYTOKEN-UgyMols1Mm0W4gQjL594AaABAg',
      'REPLYTOKEN-Ugy_JyWlaQVtZA1V7Pl4AaABAg',
      'REPLYTOKEN-UgzrHbaUOUWBG4askgl4AaABAg',
    ]);
    expect(p.nextToken).toBe('TOKEN-PAGE-2');
  });

  it('返信の取得に失敗しても、同じトークンを残す', async () => {
    const { feed, calls, timers, flush } = rig([YT_NEXT_LAST, 500, YT_NEXT_LAST]);
    feed.onNextResponse(YT_NEXT_FIRST, '', VID);
    feed.onSignal(`all:${VID}`);
    await flush();
    // 上の階の最後(LAST)のあと、返信の1件目が 500 で失敗する
    timers.at(-1).fn();
    await flush();
    const failed = JSON.parse(calls.at(-1).init.body).continuation;
    expect(failed).toMatch(/^REPLYTOKEN-/);
    expect(feed.snapshot().replyQueued).toBeGreaterThan(0);
    expect(feed.snapshot().error).toBe('');
    timers.at(-1).fn();
    await flush();
    expect(JSON.parse(calls.at(-1).init.body).continuation).toBe(failed);
  });
});

describe('v0.1.2359 ショートの画面読みは 200 件で切らない', () => {
  it('横の欄と書き出しは、画面に既にある分を続きと同じ上限まで読む', () => {
    const chat = readFileSync(new URL('../../../extension-youtube/src/content-chat-entry.js', import.meta.url), 'utf8');
    const boot = readFileSync(new URL('../../../src/extension/yt-page-boot.js', import.meta.url), 'utf8');
    expect(chat).toContain('ytVideoCommentsFromDom(document, { videoId, nowMs, limit: room, start: hold.cNext, budget: YT_DOM_SCAN_CHUNK, progress })');
    expect(chat).toContain('ytVideoCommentAuthorsFromDom(document, { videoId, nowMs, limit: YT_COMMENT_FEED_MAX, start: hold.aNext, budget: YT_DOM_SCAN_CHUNK, progress, into: hold.authorMap })');
    expect(chat).toContain('yieldToMainThread');
    expect(chat).not.toContain('${commentFeed.version()}');
    expect(boot).toContain('budget: YT_DOM_SCAN_CHUNK');
    expect(boot).toContain('yieldToMainThread');
  });
});

describe('v0.1.2359(レビュー⑤) YouTube 本体の通信の横読み: ショートは /browse も拾う', () => {
  it('通常動画は /next だけ。ショートのページでは /browse も見る。ほかのページの /browse は見ない', () => {
    expect(isYtCommentResponseUrl('https://www.youtube.com/youtubei/v1/next?prettyPrint=false', '/watch')).toBe(true);
    expect(isYtCommentResponseUrl('/youtubei/v1/browse?prettyPrint=false', '/shorts/abcDEF12345')).toBe(true);
    expect(isYtCommentResponseUrl('/youtubei/v1/next', '/shorts/abcDEF12345')).toBe(true);
    expect(isYtCommentResponseUrl('/youtubei/v1/browse?prettyPrint=false', '/watch')).toBe(false);
    expect(isYtCommentResponseUrl('/youtubei/v1/browse', '/')).toBe(false);
    expect(isYtCommentResponseUrl('/youtubei/v1/player', '/shorts/x')).toBe(false);
    expect(isYtCommentResponseUrl('', '/shorts/x')).toBe(false);
  });

  it('ページの世界の fetch/XHR フックは、この判定に今のパスを渡している', () => {
    const src = readFileSync(new URL('./ytPageViewerReader.js', import.meta.url), 'utf8');
    expect(src).toContain('const isNextUrl = (url) => isYtCommentResponseUrl(url, location.pathname);');
    expect(src).not.toContain("const isNextUrl = (url) => url.includes('/youtubei/v1/next');");
    expect(src).toContain("commentFeed.onNextResponse(data, url.includes('/youtubei/v1/browse') ? 'browse' : 'next', askedVid)");
  });
});

describe('v0.1.2364 ショートの続きは、拾ったトークンの送り先へ出す', () => {
  /** @param {any} page @param {string} token @param {string} apiUrl */
  function withCont(page, token, apiUrl) {
    const copy = JSON.parse(JSON.stringify(page));
    const items = copy.onResponseReceivedEndpoints[1].reloadContinuationItemsCommand.continuationItems;
    const item = items[items.length - 1].continuationItemRenderer;
    item.continuationEndpoint.continuationCommand.token = token;
    item.continuationEndpoint.commandMetadata = { webCommandMetadata: { apiUrl } };
    return copy;
  }

  it('応答の apiUrl が /browse なら、続きは /browse へそのトークンを送る', async () => {
    const page = withCont(YT_NEXT_FIRST, 'BROWSE-TOKEN-0123456789', '/youtubei/v1/browse');
    const parsed = parseYtCommentNextPage(page, { nowMs: NOW });
    expect(parsed.nextApi).toBe('browse');
    expect(parsed.nextToken).toBe('BROWSE-TOKEN-0123456789');
    const { feed, calls, flush } = rig([YT_NEXT_LAST]);
    feed.onNextResponse(page, 'browse', VID);
    expect(feed.snapshot()).toMatchObject({ api: 'browse', token: 'BROWSE-TOKEN-0123456789' });
    feed.onSignal(`more:${VID}`);
    await flush();
    expect(calls[0].url).toBe('/youtubei/v1/browse?prettyPrint=false');
    expect(JSON.parse(calls[0].init.body).continuation).toBe('BROWSE-TOKEN-0123456789');
  });

  it('トークンに apiUrl が無くても、横読みした /browse 応答なら /browse へ送る', async () => {
    const { feed, calls, flush } = rig([YT_NEXT_LAST]);
    feed.onNextResponse(YT_NEXT_FIRST, 'browse', VID);
    expect(feed.snapshot().api).toBe('browse');
    feed.onSignal(`more:${VID}`);
    await flush();
    expect(calls[0].url).toBe('/youtubei/v1/browse?prettyPrint=false');
    expect(JSON.parse(calls[0].init.body).continuation).toBe('TOKEN-PAGE-2');
  });
});

describe('次の動画へ移ったとき、前の動画のコメントを混ぜない(2026-12-25)', () => {
  const oldToken = btoa('\x12\x0botherVideo1');
  const oldPage = JSON.parse(JSON.stringify(YT_NEXT_FIRST).replace('TOKEN-PAGE-2', oldToken));

  it('前の動画の最初の続きは送らず、今の動画の続きが届いたら読める', async () => {
    const oldData = JSON.parse(JSON.stringify(YT_INITIAL_DATA_WITH_COMMENTS).replace('FIRST-COMMENT-TOKEN', oldToken));
    const { feed, calls, flush } = rig([YT_NEXT_LAST], { getInitialData: () => oldData });
    feed.onSignal('more:' + VID);
    await flush();
    expect(calls).toHaveLength(0);
    expect(feed.snapshot().done).toBe(false);
    feed.onNextResponse(YT_NEXT_FIRST, 'next', VID);
    feed.onSignal('more:' + VID);
    await flush();
    expect(JSON.parse(calls[0].init.body).continuation).toBe('TOKEN-PAGE-2');
    expect(feed.snapshot().loaded).toBe(4);
  });

  it('続きを読むの応答が別の動画なら件数も続きを書き換えずに再試行する', async () => {
    const { feed, timers, flush } = rig([oldPage, YT_NEXT_LAST]);
    feed.onSignal('more:' + VID);
    await flush();
    expect(feed.snapshot()).toMatchObject({ loaded: 0, total: null, token: 'FIRST-COMMENT-TOKEN' });
    timers[0].fn();
    await flush();
    expect(feed.snapshot()).toMatchObject({ loaded: 1, done: true });
  });

  it('新しい順の読み直しでも別の動画のコメントは足さない', () => {
    const { feed, posts } = rig([]);
    expect(feed.onFreshResponse(oldPage)).toBe(0);
    expect(posts).toHaveLength(0);
    expect(feed.onFreshResponse(YT_NEXT_FIRST)).toBe(3);
  });

  it('前の動画で頼んだ返事が、移ったあとに届いても数えない', () => {
    const { feed, posts, setVid } = rig([]);
    feed.onNextResponse(YT_NEXT_FIRST, 'next', VID);
    setVid('NEXTvideo01');
    posts.length = 0;
    feed.onNextResponse(YT_NEXT_APPEND, 'next', VID);
    expect(posts).toEqual([]);
    expect(feed.snapshot()).toMatchObject({ vid: 'NEXTvideo01', loaded: 0, token: '' });
    feed.onNextResponse(YT_NEXT_FIRST, 'next', 'NEXTvideo01');
    expect(posts.every((m) => m.videoId === 'NEXTvideo01')).toBe(true);
    expect(feed.snapshot().loaded).toBeGreaterThan(0);
  });
});

describe('保存した TikTok の行の数字だけのユーザー名', () => {
  it('保存した TikTok の行でも、数字だけのユーザー名の人と uid がその数字の別人を1人にまとめない', () => {
    const authors = ytAuthorsFromCommentRows([
      { channelId: 'tt:12345', login: '12345', name: 'A', text: 'a' },
      { channelId: 'tt:12345', name: 'B', text: 'b' },
      { channelId: 'tt:@12345', login: '12345', name: 'A', text: 'a2' },
    ]);
    expect(authors).toHaveLength(2);
    const a = authors.find((p) => p.login === '12345');
    expect(a?.channelId).toBe('tt:@12345');
    expect(a?.commentCount).toBe(2);
  });
});
