import { describe, it, expect } from 'vitest';
import { createNicoVideoCommentWalk, nicoNvCommentFromWatchData, nicoWatchApiUrl } from './nicoVideoCommentWalk.js';
import { videoRecordedHowTo, videoLoadState } from '../videoWatch/videoTopStats.js';

const T0 = Date.parse('2026-12-01T00:00:00Z');

function watchData({ loggedIn = true, premium = true, channel = false } = {}) {
  // チャンネルの動画は main が 2 つ(default は空・community に全部)。so47062888 実測の形
  const targets = channel
    ? [{ id: '1', fork: 'owner' }, { id: '1', fork: 'main' }, { id: '2', fork: 'main' }, { id: '2', fork: 'easy' }]
    : [{ id: '2', fork: 'owner' }, { id: '2', fork: 'main' }, { id: '2', fork: 'easy' }];
  return {
    video: { count: { comment: 1200 } },
    viewer: loggedIn ? { isPremium: premium } : null,
    comment: { nvComment: { server: 'https://public.nvcomment.nicovideo.jp', threadKey: 'k', params: { language: 'ja-jp', targets } } },
  };
}

/** main は no 1..1000(1 秒に 1 件)、easy は no 1..10。when より前の新しい方から max 件 */
function fakeServer({ data = watchData(), errorCode = '', mainCount = 1000 } = {}) {
  const calls = [];
  const all = {
    main: Array.from({ length: mainCount }, (_, i) => ({ no: i + 1, userId: `u${i % 37}`, body: `c${i + 1}`, postedAt: new Date(T0 + (i + 1) * 1000).toISOString(), vposMs: 0 })),
    easy: Array.from({ length: 10 }, (_, i) => ({ no: i + 1, userId: 'e', body: `e${i + 1}`, postedAt: new Date(T0 + (i + 1) * 1000).toISOString() })),
  };
  return {
    calls,
    fetchJson: async (url, init) => {
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null });
      if (url.includes('/api/watch/v3/')) return { status: 200, json: { data } };
      if (errorCode) return { status: 400, json: { meta: { status: 400, errorCode } } };
      const b = JSON.parse(String(init.body));
      const { id, fork } = b.params.targets[0];
      const when = b.additionals.when * 1000;
      const before = id === '2' ? all[fork].filter((c) => Date.parse(c.postedAt) < when) : [];
      const take = before.slice(Math.max(0, before.length - (fork === 'main' ? 500 : 125)));
      return { status: 200, json: { meta: { status: 200 }, data: { threads: [{ id: '1', fork, comments: [] }, { id, fork, comments: take }] } } };
    },
  };
}

describe('nicoVideoCommentWalk(過去ログを時刻をさかのぼって読む)', () => {
  it('視聴データから口と鍵を読む・ログインとプレミアムを分ける', () => {
    const nv = nicoNvCommentFromWatchData(watchData({ premium: false }));
    expect(nv?.server).toBe('https://public.nvcomment.nicovideo.jp');
    expect(nv?.loggedIn).toBe(true);
    expect(nv?.premium).toBe(false);
    expect(nicoNvCommentFromWatchData({ comment: { nvComment: { server: 'https://evil.example.com', threadKey: 'k', params: { targets: [{ id: 1, fork: 'main' }] } } } })).toBeNull();
    expect(nicoWatchApiUrl('sm9', 1)).toMatch(/^https:\/\/www\.nicovideo\.jp\/api\/watch\/v3\/sm9\?/);
    expect(nicoWatchApiUrl('lv1', 1)).toBe('');
  });

  it('今からさかのぼり、ページが読んだ分と重ならずに最後(no 1)まで読む', async () => {
    const srv = fakeServer();
    const walk = createNicoVideoCommentWalk({ fetchJson: srv.fetchJson, now: () => T0 + 2_000_000 });
    // ページは main の新しい 200 件(801..1000)を読んでいる
    const pageRows = Array.from({ length: 200 }, (_, i) => ({ fork: 'main', no: 801 + i, postedAtMs: T0 + (801 + i) * 1000 }));
    let guard = 0;
    while (walk.feedState('sm1', pageRows.length).hasMore && guard < 20) { await walk.more('sm1', pageRows); guard += 1; }
    const rows = walk.rows('sm1');
    const mainNos = rows.filter((r) => r.fork === 'main').map((r) => r.no);
    expect(new Set(mainNos).size).toBe(800);
    expect(Math.min(...mainNos)).toBe(1);
    expect(Math.max(...mainNos)).toBe(800);
    expect(rows.filter((r) => r.fork === 'easy').length).toBe(10);
    const st = walk.feedState('sm1', pageRows.length);
    expect(st).toMatchObject({ loaded: 1010, done: true, full: false, hasMore: false, total: 1200 });
    // 1 回の合図で 1 回だけ(視聴データ 1 回 + main 2 回 + easy 1 回)
    expect(srv.calls.filter((c) => c.url.includes('/v1/threads')).length).toBeLessThanOrEqual(6);
    expect(srv.calls[1].body.additionals.when).toBe(Math.floor((T0 + 2_000_000) / 1000));
  });

  it('最初の500件がすべて記録済みでも、直前の秒のコメントを飛ばさない', async () => {
    const srv = fakeServer();
    const walk = createNicoVideoCommentWalk({ fetchJson: srv.fetchJson, now: () => T0 + 2_000_000 });
    const pageRows = Array.from({ length: 500 }, (_, i) => ({ fork: 'main', no: 501 + i, postedAtMs: T0 + (501 + i) * 1000 }));
    for (let i = 0; i < 8 && walk.feedState('sm1', pageRows.length).hasMore; i += 1) await walk.more('sm1', pageRows);
    const main = walk.rows('sm1').filter((r) => r.fork === 'main');
    expect(main.map((r) => r.no)).toContain(500);
    expect(main).toHaveLength(500);
    expect(walk.feedState('sm1', 500)).toMatchObject({ loaded: 1010, done: true });
  });

  it('記録済みのページが続いても、時刻が進む間は古いコメントを探す', async () => {
    const srv = fakeServer({ mainCount: 1100 });
    const walk = createNicoVideoCommentWalk({ fetchJson: srv.fetchJson, now: () => T0 + 2_000_000 });
    const pageRows = Array.from({ length: 1001 }, (_, i) => ({ fork: 'main', no: i + 100, postedAtMs: T0 + (i + 100) * 1000 }));
    for (let i = 0; i < 8 && walk.feedState('sm1', pageRows.length).hasMore; i += 1) await walk.more('sm1', pageRows);
    expect(walk.rows('sm1').filter((r) => r.fork === 'main')).toHaveLength(99);
  });

  it.each([
    ['スレッドなし', { data: { threads: [] } }],
    ['別のスレッド', { data: { threads: [{ id: '9', fork: 'main', comments: [] }] } }],
    ['コメント欄が配列でない', { data: { threads: [{ id: '2', fork: 'main', comments: {} }] } }],
    ['全行が読めない', { data: { threads: [{ id: '2', fork: 'main', comments: [null] }] } }],
  ])('過去ログの応答異常（%s）を完了扱いせず同じ位置から読み直せる', async (_, json) => {
    const srv = fakeServer();
    let broken = false;
    const walk = createNicoVideoCommentWalk({
      fetchJson: async (url, init) => broken ? { status: 200, json } : srv.fetchJson(url, init),
      now: () => T0 + 2_000_000,
    });
    await walk.more('sm1', []);
    broken = true;
    await walk.more('sm1', []);
    expect(walk.feedState('sm1', 0)).toMatchObject({ loaded: 500, hasMore: true, done: false, error: 'failed' });
    broken = false;
    walk.clearFailure('sm1');
    await walk.more('sm1', []);
    expect(walk.rows('sm1').filter((r) => r.fork === 'main')).toHaveLength(999);
  });

  it('ページの行が飛び飛び(新しい側と古い側)でも、間を読み飛ばさない', async () => {
    const srv = fakeServer();
    const walk = createNicoVideoCommentWalk({ fetchJson: srv.fetchJson, now: () => T0 + 2_000_000 });
    // ページの最初の分は新しい 100 件(901..1000)と古い 5 件(1..5)。so47062888 で見た形
    const pageRows = [...Array.from({ length: 100 }, (_, i) => 901 + i), 1, 2, 3, 4, 5]
      .map((no) => ({ fork: 'main', no, postedAtMs: T0 + no * 1000 }));
    let guard = 0;
    while (walk.feedState('sm1', pageRows.length).hasMore && guard < 20) { await walk.more('sm1', pageRows); guard += 1; }
    const mainNos = new Set([...pageRows.map((r) => r.no), ...walk.rows('sm1').filter((r) => r.fork === 'main').map((r) => r.no)]);
    expect(mainNos.size).toBe(1000);
    expect(walk.feedState('sm1', pageRows.length)).toMatchObject({ loaded: 1010, done: true });
  });

  it('チャンネルの動画(main が 2 つ・片方は空)でも、コメントのある方を最後まで読む', async () => {
    const srv = fakeServer({ data: watchData({ channel: true }) });
    const walk = createNicoVideoCommentWalk({ fetchJson: srv.fetchJson, now: () => T0 + 2_000_000 });
    let guard = 0;
    while (walk.feedState('so1', 0).hasMore && guard < 20) { await walk.more('so1', []); guard += 1; }
    expect(walk.rows('so1').filter((r) => r.fork === 'main').length).toBe(1000);
    expect(walk.feedState('so1', 0)).toMatchObject({ done: true, loaded: 1010 });
  });

  it('上限に届いたら止めて「上限」と言う', async () => {
    const srv = fakeServer();
    const walk = createNicoVideoCommentWalk({ fetchJson: srv.fetchJson, now: () => T0 + 2_000_000, maxRows: 300 });
    await walk.more('sm1', []);
    expect(await walk.more('sm1', [])).toBe(false);
    expect(walk.feedState('sm1', 0)).toMatchObject({ full: true, hasMore: false });
  });

  it('ログインしていない・プレミアムでないときは理由を残し、読みに行かない', async () => {
    const out = createNicoVideoCommentWalk({ fetchJson: fakeServer({ data: watchData({ loggedIn: false }) }).fetchJson });
    await out.more('sm1', []);
    expect(out.feedState('sm1', 5)).toMatchObject({ error: 'login', hasMore: false, loaded: 5 });
    const free = createNicoVideoCommentWalk({ fetchJson: fakeServer({ data: watchData({ premium: false }), errorCode: 'INVALID_TOKEN' }).fetchJson });
    await free.more('sm1', []);
    expect(free.feedState('sm1', 5).error).toBe('premium');
    expect(await free.more('sm1', [])).toBe(false);
  });
});

describe('ログインしていないときの本物の応答(2026-12-22 sm9 で実測)', () => {
  it('api/watch/v3 が 400 UNAUTHORIZED なら「失敗」でなくログインの壁と言う', async () => {
    const walk = createNicoVideoCommentWalk({ fetchJson: async () => ({ status: 400, json: { meta: { status: 400, errorCode: 'UNAUTHORIZED' } } }) });
    expect(await walk.more('sm9', [])).toBe(false);
    const feed = walk.feedState('sm9', 1004);
    expect(feed).toMatchObject({ error: 'login', hasMore: false, loaded: 1004 });
    expect(videoRecordedHowTo({ platform: 'niconico', commentFeed: feed }, 1004)).toBe('ログインすると古いコメントも読めます');
  });

  it('ほかの理由で読めないときは「失敗」のまま', async () => {
    const walk = createNicoVideoCommentWalk({ fetchJson: async () => ({ status: 500, json: null }) });
    await walk.more('sm9', []);
    expect(walk.feedState('sm9', 5).error).toBe('failed');
  });

  it('途中で失敗しても続きは残っている。「もう一度読む」で鍵から取り直して読める', async () => {
    const server = fakeServer();
    let down = false;
    const walk = createNicoVideoCommentWalk({ fetchJson: async (url, init) => (down ? { status: 500, json: null } : server.fetchJson(url, init)), now: () => T0 + 2_000_000 });
    await walk.more('sm1', []);
    const before = walk.feedState('sm1', 0);
    down = true;
    await walk.more('sm1', []);
    expect(walk.feedState('sm1', 0)).toMatchObject({ error: 'failed', hasMore: true, loaded: before.loaded });
    down = false;
    expect(await walk.more('sm1', [])).toBe(false); // 自動では読み直さない
    walk.clearFailure('sm1');
    await walk.more('sm1', []);
    expect(walk.feedState('sm1', 0).error).toBeUndefined();
    expect(walk.feedState('sm1', 0).loaded).toBeGreaterThan(before.loaded);
  });
});

describe('記録の札の一言(全サービス共通の commentFeed)', () => {
  it('ニコ動も読み込み中・最後まで・ログインの壁を言う', () => {
    expect(videoRecordedHowTo({ platform: 'niconico', commentFeed: { loading: true } }, 10)).toBe('続きを読み込み中…');
    expect(videoRecordedHowTo({ platform: 'niconico', commentFeed: { done: true } }, 10)).toBe('最後まで読み込み済み');
    expect(videoRecordedHowTo({ platform: 'niconico', commentFeed: { done: true }, facts: { commentTotal: 20 } }, 10)).toBe('残り 10 件はページに出ていません');
    expect(videoRecordedHowTo({ platform: 'niconico', commentFeed: { error: 'login' } }, 10)).toBe('ログインすると古いコメントも読めます');
    expect(videoRecordedHowTo({ platform: 'niconico', commentFeed: { error: 'premium' } }, 10)).toBe('古いコメントはプレミアム会員だけ読めます');
    expect(videoRecordedHowTo({ platform: 'niconico' }, 10)).toBe('ニコニコ動画が返すのはここまでです');
    expect(videoLoadState({ platform: 'niconico', commentFeed: { done: true } }).label).toBe('✓ 読み込み完了');
  });

  it('Twitch・Kick・TikTok・ツイキャスの録画も同じ言葉(読み手の状態がカードにあるとき)', () => {
    for (const platform of ['twitch', 'kick', 'tiktok', 'twitcasting']) {
      expect(videoRecordedHowTo({ platform, commentFeed: {} }, 5)).toBe('待っていると自動で増える');
      expect(videoRecordedHowTo({ platform, commentFeed: { done: true } }, 5)).toBe('最後まで読み込み済み');
    }
    expect(videoRecordedHowTo({ platform: 'twitcasting', commentFeed: { full: true } }, 1000)).toBe('ツイキャスが出すのは新しい約1,000件までです');
    expect(videoRecordedHowTo({ platform: 'twitch' }, 5)).toBe('再生すると増える');
  });
});
