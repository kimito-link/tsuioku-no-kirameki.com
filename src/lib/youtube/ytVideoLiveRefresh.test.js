import { describe, it, expect } from 'vitest';
import {
  createYtVideoLiveRefresh,
  ytLikeCountFromNext,
  ytLiveFactsFromNext,
  ytNewestCommentTokenFromNext,
  YT_LIVE_REFRESH_BUSY_MS,
  YT_LIVE_REFRESH_MIN_GAP_MS,
} from './ytVideoLiveRefresh.js';
import { createYtCommentFeedPage } from './ytCommentFeedPage.js';
import { YT_NEXT_FIRST, YT_NEXT_APPEND } from './fixtures/ytNextComments2026-11-30.js';

const VID = 'dQw4w9WgXcQ';

// 2026-12-06 実ページで測った /next の形(必要な所だけ)
const NEXT = {
  contents: {
    twoColumnWatchNextResults: {
      results: {
        results: {
          contents: [
            {
              videoPrimaryInfoRenderer: {
                videoActions: {
                  menuRenderer: {
                    topLevelButtons: [
                      {
                        segmentedLikeDislikeButtonViewModel: {
                          likeButtonViewModel: { likeButtonViewModel: { toggleButtonViewModel: {} } },
                          likeCountEntity: { likeCountIfIndifferentNumber: '19530640', likeCountIfLikedNumber: '19530641' },
                        },
                      },
                    ],
                  },
                },
                viewCount: { videoViewCountRenderer: { originalViewCount: '1765432100', viewCount: { simpleText: '1,765,432,100 回視聴' } } },
              },
            },
            { videoSecondaryInfoRenderer: { owner: { videoOwnerRenderer: { subscriberCountText: { simpleText: 'チャンネル登録者数 432万人' } } } } },
          ],
        },
      },
    },
  },
  engagementPanels: [
    {
      engagementPanelSectionListRenderer: {
        panelIdentifier: 'engagement-panel-comments-section',
        header: {
          engagementPanelTitleHeaderRenderer: {
            contextualInfo: { runs: [{ text: '2,345' }] },
            menu: {
              sortFilterSubMenuRenderer: {
                subMenuItems: [
                  { title: '人気順', serviceEndpoint: { continuationCommand: { token: 'TOP-TOKEN' } } },
                  { title: '新しい順', serviceEndpoint: { continuationCommand: { token: 'NEWEST-TOKEN' } } },
                ],
              },
            },
          },
        },
      },
    },
  ],
};

/** @param {number} status @param {unknown} body */
const res = (status, body) => /** @type {any} */ ({ status, ok: status >= 200 && status < 300, json: async () => body });
const flush = () => new Promise((r) => setTimeout(r, 0));

function harness({ responses = [], vid = VID } = {}) {
  let t = 1_000_000;
  /** @type {any[]} */
  const calls = [];
  /** @type {any[]} */
  const facts = [];
  /** @type {any[]} */
  const comments = [];
  const state = { vid };
  const queue = [...responses];
  const r = createYtVideoLiveRefresh({
    fetchFn: async (url, init) => {
      calls.push({ url, body: JSON.parse(String(init.body)), credentials: init.credentials });
      return queue.length ? queue.shift() : res(200, {});
    },
    getVideoId: () => state.vid,
    getContext: () => ({ client: { clientName: 'WEB' } }),
    onFacts: (v, f) => facts.push([v, f]),
    onComments: (v, d) => comments.push([v, d]),
    setTimeoutFn: (fn) => {
      fn();
      return 0;
    },
    now: () => t,
  });
  return { r, calls, facts, comments, state, advance: (/** @type {number} */ ms) => { t += ms; } };
}

describe('ytVideoLiveRefresh: /next から読む値', () => {
  it('高評価・再生数・登録者数・コメント数・新しい順のトークンを読む', () => {
    const f = ytLiveFactsFromNext(NEXT, VID);
    expect(f.likes).toBe(19530640);
    expect(f.views).toBe(1765432100);
    expect(f.subscribersText).toContain('432万');
    expect(f.commentTotal).toBe(2345);
    expect(f.newestToken).toBe('NEWEST-TOKEN');
  });

  it('形が違えば null・空(0 を作らない)', () => {
    expect(ytLikeCountFromNext({})).toBeNull();
    expect(ytLikeCountFromNext({ likeCountEntity: { likeCountIfIndifferentNumber: '19万' } })).toBeNull();
    expect(ytNewestCommentTokenFromNext({ engagementPanels: [] })).toBe('');
    const f = ytLiveFactsFromNext(null, VID);
    expect(f).toEqual({ likes: null, views: null, subscribersText: '', commentTotal: null, newestToken: '' });
  });
});

describe('ytVideoLiveRefresh: 送り方', () => {
  it('新しい順の続きが別の動画ならそのコメントを取りに行かない', async () => {
    const old = JSON.parse(JSON.stringify(NEXT).replace('NEWEST-TOKEN', btoa('\x12\x0botherVideo1')));
    const h = harness({ responses: [res(200, old), res(200, YT_NEXT_FIRST)] });
    h.r.onSignal('fresh:' + VID);
    await flush();
    await flush();
    expect(h.calls).toHaveLength(1);
    expect(h.comments).toHaveLength(0);
  });

  it('合図 1 回で /next を 2 回(動画の情報→新しい順のコメント)。ログインなし', async () => {
    const h = harness({ responses: [res(200, NEXT), res(200, YT_NEXT_FIRST)] });
    expect(h.r.onSignal(`fresh:${VID}`)).toBe(true);
    await flush();
    await flush();
    expect(h.calls).toHaveLength(2);
    expect(h.calls[0].body.videoId).toBe(VID);
    expect(h.calls[1].body.continuation).toBe('NEWEST-TOKEN');
    expect(h.calls.every((c) => c.credentials === 'omit')).toBe(true);
    expect(h.facts[0][1].likes).toBe(19530640);
    expect(h.comments).toHaveLength(1);
  });

  it('150 秒より短い間隔・別の動画・形の違う合図では送らない', async () => {
    const h = harness({ responses: [res(200, {}), res(200, {})] });
    expect(h.r.onSignal(`fresh:${VID}`)).toBe(true);
    await flush();
    h.advance(YT_LIVE_REFRESH_MIN_GAP_MS - 1);
    expect(h.r.onSignal(`fresh:${VID}`)).toBe(false);
    expect(h.r.onSignal('fresh:AAAAAAAAAAA')).toBe(false);
    expect(h.r.onSignal(`all:${VID}`)).toBe(false);
    h.advance(1);
    expect(h.r.onSignal(`fresh:${VID}`)).toBe(true);
  });

  it('429 が来たら 15 分止める', async () => {
    const h = harness({ responses: [res(429, null)] });
    h.r.onSignal(`fresh:${VID}`);
    await flush();
    h.advance(YT_LIVE_REFRESH_MIN_GAP_MS);
    expect(h.r.onSignal(`fresh:${VID}`)).toBe(false);
    h.advance(YT_LIVE_REFRESH_BUSY_MS);
    expect(h.r.onSignal(`fresh:${VID}`)).toBe(true);
  });

  it('読んでいる間に別の動画へ移ったら値を渡さない', async () => {
    const h = harness({ responses: [res(200, NEXT)] });
    h.r.onSignal(`fresh:${VID}`);
    h.state.vid = 'AAAAAAAAAAA';
    await flush();
    await flush();
    expect(h.facts).toHaveLength(0);
    expect(h.comments).toHaveLength(0);
  });
});

describe('ytCommentFeedPage.onFreshResponse', () => {
  it('まだ読んでいないコメントだけ足し、続きのトークンは変えない', () => {
    /** @type {any[]} */
    const posted = [];
    const feed = createYtCommentFeedPage({
      fetchFn: async () => res(200, {}),
      getVideoId: () => VID,
      getInitialData: () => null,
      getContext: () => null,
      post: (m) => posted.push(m),
    });
    feed.onNextResponse(YT_NEXT_FIRST, 'next', VID);
    const before = feed.snapshot();
    expect(before.token).toBe('TOKEN-PAGE-2');
    // 同じページを読み直しても 0 件
    expect(feed.onFreshResponse(YT_NEXT_FIRST)).toBe(0);
    // 新しいコメントは足す・トークンと読み終わりの印はそのまま
    expect(feed.onFreshResponse(YT_NEXT_APPEND)).toBe(3);
    const after = feed.snapshot();
    expect(after.token).toBe('TOKEN-PAGE-2');
    expect(after.done).toBe(before.done);
    expect(after.loaded).toBe(before.loaded + 3);
    expect(posted.at(-1).comments).toHaveLength(3);
  });
});
