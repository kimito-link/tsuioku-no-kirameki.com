import { videoLoadState, videoRecordedHowTo } from '../videoWatch/videoTopStats.js';
import { describe, it, expect, vi } from 'vitest';
import {
  createKkVodCommentSeed, kickVodHistoryUrl, parseKickVideo, kickVodRowsFromHistory,
  kickChannelVideosUrl, parseKickChannelVideo,
  KK_VOD_WINDOW_SEC, KK_VOD_GAP_MS, KK_VOD_STEADY_GAP_MS, KK_VOD_RETRY_GAP_MS, KK_VOD_AUTO_RETRY_MAX, kickVodFetchJson, kkVodRetryGapMs,
} from './kkVodCommentSeed.js';

const START = Date.parse('2026-12-01T10:00:00Z');
/** 実測の形(data.messages[])の 1 件 @param {string} id @param {number} sec @param {string} slug */
const msg = (id, sec, slug = `u${id}`) => ({
  id, chat_id: 1, user_id: 2, content: `こんにちは ${id}`, type: 'message',
  sender: { id: 2, slug, username: slug.toUpperCase(), identity: { color: '#fff', badges: [] } },
  created_at: new Date(START + sec * 1000).toISOString(),
});
/** start_time の窓(5 秒)に入るコメントだけ返す架空の口 @param {Record<string, any>[]} all */
const server = (all) => {
  const calls = [];
  const fetchJson = async (url) => {
    calls.push(url);
    const t = Date.parse(new URL(url).searchParams.get('start_time') || '');
    const win = all.filter((m) => { const c = Date.parse(m.created_at); return c >= t && c < t + KK_VOD_WINDOW_SEC * 1000; });
    return { data: { messages: win, cursor: 'x', pinned_message: null } };
  };
  return { calls, fetchJson };
};
const meta = (durationSec = 600, chatIds = ['111']) => async () => ({ startMs: START, durationSec, chatIds });

describe('Kick 録画のコメントの口(v0.1.2375)', () => {
  it('URL は chat/<id>/history?start_time=<ISO>。id が数字でない・時刻が無いなら空', () => {
    expect(kickVodHistoryUrl('111', START)).toBe('https://web.kick.com/api/v1/chat/111/history?start_time=2026-12-01T10%3A00%3A00.000Z');
    expect(kickVodHistoryUrl('abc', START)).toBe('');
    expect(kickVodHistoryUrl('111', 0)).toBe('');
  });
  it('録画の情報: livestream.start_time(UTC)・duration(ミリ秒)・チャンネル', () => {
    const v = parseKickVideo({ uuid: 'x', livestream: { start_time: '2026-12-01 10:00:00', duration: 3_600_000, channel: { id: 55, slug: 'someone', chatroom: { id: 66 } } } });
    expect(v).toEqual({ startMs: START, durationSec: 3600, channelSlug: 'someone', channelId: '55', chatroomId: '66' });
    expect(parseKickVideo({ livestream: {} })).toBeNull();
    expect(parseKickVideo(null)).toBeNull();
  });
  it('チャンネルの録画一覧(2026-12-04 実測の形: start_time ISO・duration 秒・channel.id)から同じ id の 1 件を読む', () => {
    expect(kickChannelVideosUrl(668)).toBe('https://web.kick.com/api/v1/channels/668/videos');
    expect(kickChannelVideosUrl('xqc')).toBe('');
    const list = { message: 'Success', data: [
      { id: '01a233fe-0840-76cf-9492-50c3ae1dc676', start_time: '2026-12-01T22:00:00Z', duration: 39601, channel: { id: 668, slug: 'xqc', username: 'xQc' } },
      { id: '01a23dec-9ab0-7c76-8848-3eebb6d3ec5f', start_time: '2026-12-03T22:00:46Z', duration: 35446, end_time: '2026-12-04T07:53:07Z', channel: { id: 668, slug: 'xqc', username: 'xQc' } },
    ] };
    expect(parseKickChannelVideo(list, '01A23DEC-9ab0-7c76-8848-3eebb6d3ec5f')).toEqual({
      startMs: Date.parse('2026-12-03T22:00:46Z'), durationSec: 35446, channelSlug: 'xqc', channelId: '668', chatroomId: '',
    });
    expect(parseKickChannelVideo(list, 'nope')).toBeNull();
    expect(parseKickChannelVideo({ data: 'x' }, '01a23dec-9ab0-7c76-8848-3eebb6d3ec5f')).toBeNull();
    expect(parseKickChannelVideo(null, 'a')).toBeNull();
  });
  it('応答 → 行(録画の頭からの秒)。形が違う・本文なしは捨てる', () => {
    const rows = kickVodRowsFromHistory({ data: { messages: [msg('a', 12), { id: 'b' }, { ...msg('c', 3), content: '  ' }, { ...msg('d', 4), type: 'celebration' }] } }, START);
    expect(rows.map((r) => [r.commentId, r.slug, r.offsetSec])).toEqual([['a', 'ua', 12]]);
    expect(kickVodRowsFromHistory(null, START)).toEqual([]);
  });
  it('絵文字の印 [emote:数字:名前] は名前にし、画像の URL を渡す。行には持たせない', async () => {
    const m = { ...msg('a', 1), content: '[emote:37226:KEKW] わこつ[emote:9:Clap]' };
    expect(kickVodRowsFromHistory({ data: { messages: [m] } }, START)[0].text).toBe('KEKW わこつ Clap');
    const got = [];
    const seed = createKkVodCommentSeed({ resolve: meta(5), fetchJson: server([m]).fetchJson, sleep: async () => {}, onEmotes: (e) => got.push(...e) });
    await seed.ensure('vid');
    expect(got).toEqual([
      { name: 'KEKW', url: 'https://files.kick.com/emotes/37226/fullsize' },
      { name: 'Clap', url: 'https://files.kick.com/emotes/9/fullsize' },
    ]);
    expect(seed.rows('vid')[0]).not.toHaveProperty('emotes');
  });
});

describe('createKkVodCommentSeed(v0.1.2375)', () => {
  it('開いたとき 2 分ぶん(24 窓)を順に読み、more() で続きを足す。窓の間は 200ms 以上', async () => {
    const all = [msg('1', 1), msg('2', 30), msg('3', 119), msg('4', 125), msg('5', 200)];
    const s = server(all);
    const sleeps = [];
    let loaded = 0;
    const seed = createKkVodCommentSeed({ resolve: meta(600), fetchJson: s.fetchJson, sleep: async (ms) => { sleeps.push(ms); }, onLoaded: () => { loaded += 1; } });
    await seed.ensure('vid');
    expect(s.calls.length).toBe(24);
    expect(seed.rows('vid').map((r) => r.commentId)).toEqual(['1', '2', '3']);
    expect(sleeps.every((ms) => ms >= KK_VOD_GAP_MS)).toBe(true);
    expect(seed.feedState('vid')).toMatchObject({ loaded: 3, loading: false, hasMore: true });
    await seed.ensure('vid'); // 開き直しで頭から読み直さない
    expect(s.calls.length).toBe(24);
    expect(await seed.more('vid')).toBe(true);
    expect(new URL(s.calls[24]).searchParams.get('start_time')).toBe('2026-12-01T10:02:00.000Z');
    expect(seed.rows('vid').map((r) => r.commentId)).toEqual(['1', '2', '3', '4', '5']);
    expect(loaded).toBe(2);
  });
  it('同じコメント(id)は 2 回足さない', async () => {
    const dup = { data: { messages: [msg('1', 1), msg('1', 1)] } };
    const seed = createKkVodCommentSeed({ resolve: meta(10), fetchJson: async () => dup, sleep: async () => {} });
    await seed.ensure('vid');
    expect(seed.rows('vid').length).toBe(1);
  });
  it('一覧が欠けた5秒間を飛ばさず同じ時刻から読み直す', async () => {
    const s = server([msg('1', 1), msg('2', 6)]);
    let calls = 0;
    const seed = createKkVodCommentSeed({
      resolve: meta(10), sleep: async () => {}, later: () => {},
      fetchJson: async (url) => ++calls === 2 ? { data: null } : s.fetchJson(url),
    });
    await seed.ensure('vid');
    expect(seed.feedState('vid')).toMatchObject({ loaded: 1, hasMore: true });
    await seed.more('vid');
    expect(seed.rows('vid').map((r) => r.commentId)).toEqual(['1', '2']);
  });
  it('録画の終わりで止まり、それ以上は頼まない', async () => {
    const s = server([msg('1', 1)]);
    const seed = createKkVodCommentSeed({ resolve: meta(30), fetchJson: s.fetchJson, sleep: async () => {} });
    await seed.ensure('vid');
    expect(s.calls.length).toBe(6); // 30 秒 / 5 秒
    expect(seed.feedState('vid')).toMatchObject({ hasMore: false, done: true });
    expect(await seed.more('vid')).toBe(false);
    expect(s.calls.length).toBe(6);
  });
  it('行の上限で止まる', async () => {
    const many = Array.from({ length: 30 }, (_, i) => msg(`m${i}`, 1));
    const seed = createKkVodCommentSeed({ resolve: meta(600), fetchJson: async () => ({ data: { messages: many } }), sleep: async () => {}, maxRows: 10 });
    await seed.ensure('vid');
    expect(seed.rows('vid').length).toBe(10);
    expect(seed.feedState('vid')).toMatchObject({ full: true, hasMore: false });
  });
  it('別の録画へ移ったら読みかけを止め、前の録画の行は捨てる', async () => {
    const s = server([msg('1', 1), msg('2', 60)]);
    let n = 0;
    /** @type {any} */
    const seed = createKkVodCommentSeed({
      resolve: meta(600),
      fetchJson: async (u) => { n += 1; if (n === 3) void seed.ensure('other'); return s.fetchJson(u); },
      sleep: async () => {},
    });
    await seed.ensure('vid');
    expect(n).toBeLessThan(24);
    expect(seed.rows('vid')).toEqual([]);
  });
  it('読み損ねは error を出し、同じ窓から読み直す。読んでいる最中は二重に頼まない', async () => {
    const s = server([msg('1', 1), msg('2', 125)]);
    let fail = false;
    const seed = createKkVodCommentSeed({ resolve: meta(600), fetchJson: async (u) => { if (fail) { fail = false; throw new Error('kk_vod_500'); } return s.fetchJson(u); }, sleep: async () => {} });
    await seed.ensure('vid');
    fail = true;
    expect(await seed.more('vid')).toBe(false);
    expect(seed.feedState('vid')).toMatchObject({ error: 'failed', hasMore: true });
    const at = s.calls.length;
    expect(await seed.more('vid')).toBe(true);
    expect(new URL(s.calls[at]).searchParams.get('start_time')).toBe('2026-12-01T10:02:00.000Z');
    /** @type {(v: any) => void} */
    let release = () => {};
    const slow = createKkVodCommentSeed({ resolve: meta(600), fetchJson: () => new Promise((r) => { release = r; }), sleep: async () => {} });
    const p = slow.ensure('vid');
    await Promise.resolve(); await Promise.resolve();
    expect(slow.feedState('vid').loading).toBe(true);
    expect(await slow.more('vid')).toBe(false);
    release({ data: { messages: [] } });
    void p;
  });
  it('最初の id が通らなければ次の候補(チャンネルの id)で同じ窓を読み、以後それを使う', async () => {
    const s = server([msg('1', 1)]);
    const seed = createKkVodCommentSeed({ resolve: meta(10, ['111', '222']), fetchJson: async (u) => { if (u.includes('/chat/111/')) throw new Error('kk_vod_404'); return s.fetchJson(u); }, sleep: async () => {} });
    await seed.ensure('vid');
    expect(seed.rows('vid').length).toBe(1);
    expect(s.calls.every((u) => u.includes('/chat/222/'))).toBe(true);
  });
  it('録画の情報が読めなければ何も読まず、error を出す', async () => {
    const s = server([msg('1', 1)]);
    const seed = createKkVodCommentSeed({ resolve: async () => null, fetchJson: s.fetchJson, sleep: async () => {} });
    await seed.ensure('vid');
    expect(s.calls.length).toBe(0);
    expect(seed.feedState('vid')).toMatchObject({ error: 'failed', loaded: 0 });
  });
});

describe('最初の回の途中で読み損ねたら、自分で続きを読み直す(2026-12-05 PC 実測)', () => {
  it('2 回目の窓が 1 回失敗 → 10 秒あけた次の ensure で失敗した窓から続け、エラーが消える', async () => {
    const all = [msg('1', 1), msg('2', 6), msg('3', 30)];
    const s = server(all);
    let t = 0;
    let failOnce = true;
    const fetchJson = async (url) => {
      if (failOnce && s.calls.length === 1) { failOnce = false; s.calls.push(url); throw new Error('kk_vod_timeout'); }
      return s.fetchJson(url);
    };
    const timers = [];
    const seed = createKkVodCommentSeed({ resolve: meta(600), fetchJson, sleep: async () => {}, now: () => t, later: (fn, ms) => timers.push({ fn, ms }) });
    await seed.ensure('vid');
    expect(seed.rows('vid').map((r) => r.commentId)).toEqual(['1']);
    // ページ側の合図が来なくても、10 秒後に 1 回だけ読み直しの合図を自分で置く
    expect(timers.map((x) => x.ms)).toEqual([KK_VOD_RETRY_GAP_MS]);
    // 自分で読み直す間は「止まりました・失敗しました」と言わない
    const card = () => ({ platform: 'kick', commentFeed: seed.feedState('vid') });
    expect(videoLoadState(card()).state).toBe('waiting');
    expect(videoRecordedHowTo(card(), 1)).toBe('少し待って続きを読みます');
    expect(seed.feedState('vid').error).toBe('failed');
    t += KK_VOD_RETRY_GAP_MS - 1;
    await seed.ensure('vid'); // まだ 10 秒たっていない
    expect(seed.rows('vid').length).toBe(1);
    t += 1;
    await seed.ensure('vid');
    expect(seed.rows('vid').map((r) => r.commentId)).toEqual(['1', '2', '3']);
    expect(seed.feedState('vid').error).toBeUndefined();
  });
  it('ずっと失敗するなら上限回数で止め、あとは「もう一度読む」に任せる', async () => {
    let t = 0;
    let calls = 0;
    const ok = server([msg('1', 1)]);
    const fetchJson = async (url) => { calls += 1; if (calls === 1) return ok.fetchJson(url); throw new Error('kk_vod_500'); };
    const timers = [];
    const seed = createKkVodCommentSeed({ resolve: meta(600), fetchJson, sleep: async () => {}, now: () => t, later: (fn) => timers.push(fn) });
    await seed.ensure('vid');
    const after1 = calls;
    for (let i = 0; i < KK_VOD_AUTO_RETRY_MAX + 3; i += 1) { t += kkVodRetryGapMs(i); await seed.ensure('vid'); }
    expect(calls - after1).toBe(KK_VOD_AUTO_RETRY_MAX);
    expect(seed.feedState('vid').error).toBe('failed');
    const card = { platform: 'kick', commentFeed: seed.feedState('vid') };
    expect(videoLoadState(card).state).toBe('stopped');
    expect(videoRecordedHowTo(card, 1)).toBe('続きの取得に失敗しました');
    expect(timers.length).toBe(KK_VOD_AUTO_RETRY_MAX); // 合図も上限まで(続けて回らない)
  });
  it('失敗していなければ 2 回目の ensure は何もしない(続きは下まで送ったとき)', async () => {
    const s = server([msg('1', 1), msg('2', 200)]);
    let t = 0;
    const timers = [];
    const seed = createKkVodCommentSeed({ resolve: meta(600), fetchJson: s.fetchJson, sleep: async () => {}, now: () => t, later: (fn) => timers.push(fn) });
    await seed.ensure('vid');
    const n = s.calls.length;
    expect(timers.length).toBe(0);
    t += KK_VOD_RETRY_GAP_MS * 2;
    await seed.ensure('vid');
    expect(s.calls.length).toBe(n);
  });
});

it('置いた合図が来れば、ページ側の合図が無くても続きを読む', async () => {
  const s = server([msg('1', 1), msg('2', 6)]);
  let t = 0;
  let failOnce = true;
  const fetchJson = async (url) => { if (failOnce && s.calls.length === 1) { failOnce = false; s.calls.push(url); throw new Error('x'); } return s.fetchJson(url); };
  const timers = [];
  const seed = createKkVodCommentSeed({ resolve: meta(600), fetchJson, sleep: async () => {}, now: () => t, later: (fn) => timers.push(fn) });
  await seed.ensure('vid');
  t += KK_VOD_RETRY_GAP_MS;
  timers.shift()();
  await new Promise((r) => setTimeout(r, 0));
  await new Promise((r) => setTimeout(r, 0));
  expect(seed.rows('vid').map((r) => r.commentId)).toEqual(['1', '2']);
});

it('続けて読む口には独自のヘッダーを付けない(事前確認が窓ごとに増えて Kick に断られる)', async () => {
  const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({}) }));
  vi.stubGlobal('fetch', fetchMock);
  try {
    const seed = createKkVodCommentSeed({ resolve: meta(5) });
    await seed.ensure('vid');
    expect(fetchMock.mock.calls.length).toBe(1);
    expect(Object.keys(fetchMock.mock.calls[0][1].headers)).toEqual(['accept']);
    await kickVodFetchJson('https://web.kick.com/api/v1/channels/1/videos', { 'x-app-platform': 'web' });
    expect(fetchMock.mock.calls[1][1].headers['x-app-platform']).toBe('web');
  } finally {
    vi.unstubAllGlobals();
  }
});

it('断られたら、だんだん長く待って読み直す(最後は 60 秒)。続きを頼んだときの読み損ねも自分で読み直す', async () => {
  const s = server([]);
  let t = 0;
  let fail = false;
  const timers = [];
  const seed = createKkVodCommentSeed({
    resolve: meta(600), sleep: async () => {}, now: () => t, later: (fn, ms) => timers.push(ms),
    fetchJson: async (url) => { if (fail) throw new Error('429'); return s.fetchJson(url); },
  });
  await seed.ensure('vid');
  fail = true;
  await seed.more('vid');
  for (const ms of [10_000, 30_000, 60_000]) {
    expect(timers.at(-1)).toBe(ms);
    t += ms;
    await seed.ensure('vid');
  }
  expect(timers).toEqual([10_000, 30_000, 60_000]);
  expect(seed.feedState('vid').retrying).toBeUndefined();
});

it('コメントの無い区間が続く長い録画で時々断られても、最後まで読む', async () => {
  const s = server([msg('1', 3595)]);
  let t = 0;
  let calls = 0;
  const seed = createKkVodCommentSeed({
    resolve: meta(3600), sleep: async () => {}, now: () => t, later: () => {},
    fetchJson: async (url) => { calls += 1; if (calls % 90 === 0) throw new Error('429'); return s.fetchJson(url); },
  });
  await seed.ensure('vid');
  for (let i = 0; i < 100 && !seed.feedState('vid').done; i += 1) {
    t += 60_000;
    if (seed.feedState('vid').error) await seed.ensure('vid');
    else await seed.more('vid');
  }
  expect(seed.feedState('vid')).toMatchObject({ done: true, loaded: 1 });
});

it('最初の 1 回分のあとは 1 秒ずつあけて読む(続けて読むと Kick のページ自身のチャットまで断られる)', async () => {
  const s = server([]);
  const gaps = [];
  const seed = createKkVodCommentSeed({ resolve: meta(600), fetchJson: s.fetchJson, sleep: async (ms) => { gaps.push(ms); }, windowsPerMore: 3 });
  await seed.ensure('vid');
  await seed.more('vid');
  expect(KK_VOD_STEADY_GAP_MS).toBeGreaterThanOrEqual(1000);
  expect(gaps).toEqual([KK_VOD_GAP_MS, KK_VOD_GAP_MS, ...Array(2).fill(KK_VOD_STEADY_GAP_MS)]);
});
