import { describe, it, expect } from 'vitest';
import {
  createKkVodCommentSeed, kickVodHistoryUrl, parseKickVideo, kickVodRowsFromHistory,
  kickChannelVideosUrl, parseKickChannelVideo,
  KK_VOD_WINDOW_SEC, KK_VOD_GAP_MS,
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
