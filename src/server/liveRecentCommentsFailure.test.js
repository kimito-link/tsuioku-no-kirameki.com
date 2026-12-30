import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockUpstash,
  mockFetchWatchHtml,
  mockFetchViewUri,
  mockCrawlNdgrBackward,
} = vi.hoisted(() => ({
  mockUpstash: vi.fn(),
  mockFetchWatchHtml: vi.fn(),
  mockFetchViewUri: vi.fn(),
  mockCrawlNdgrBackward: vi.fn(),
}));

vi.mock('../../api/live-ranking.js', () => ({
  upstash: mockUpstash,
}));

vi.mock('./nicoliveGuest.js', () => ({
  fetchWatchHtml: mockFetchWatchHtml,
  fetchViewUri: mockFetchViewUri,
}));

vi.mock('../lib/ndgrBackfillCrawl.js', () => ({
  crawlNdgrBackward: mockCrawlNdgrBackward,
}));

import handler from '../../api/live-recent-comments.js';
import { clearReadCache } from './upstashReadCache.js';

function makeRes() {
  const out = { statusCode: 0, body: null, headers: {} };
  return {
    out,
    setHeader(k, v) { out.headers[k] = v; },
    status(code) {
      out.statusCode = code;
      return { json(payload) { out.body = payload; } };
    },
  };
}

const WATCH_HTML = `<script id="embedded-data" data-props="${JSON.stringify({ site: { relive: { webSocketUrl: "wss://example.test/ws" } }, program: { beginTime: 1700000000, status: "ON_AIR" } }).replace(/"/g, "&quot;")}"></script>`;

describe('/api/live-recent-comments: 巡回が1区画も読めず失敗したとき「コメントなし」に見せない', () => {
  beforeEach(() => {
    clearReadCache();
    vi.clearAllMocks();
    vi.stubGlobal('WebSocket', class {});
    mockUpstash.mockImplementation(async (cmd) => {
      if (cmd[0] === 'GET') {
        return JSON.stringify({
          byLive: {
            lv349999001: { rankers: [{ uid: '1001' }] },
            lv349999002: { rankers: [{ uid: '1002' }] },
            lv349999003: { rankers: [{ uid: '1003' }] },
            lv349999004: { rankers: [{ uid: '1004' }] },
          },
        });
      }
      if (cmd[0] === 'SET') return 'OK';
      if (cmd[0] === 'DEL') return 1;
      return null;
    });
    mockFetchWatchHtml.mockResolvedValue(WATCH_HTML);
    mockFetchViewUri.mockResolvedValue({ viewUri: 'https://ndgr.example.test/view', error: '' });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('1区画も読めず no_entry で終わったときは 502 を返し、空の結果をキャッシュしない', async () => {
    mockCrawlNdgrBackward.mockImplementation(() => ({ async next() { return { done: true, value: { stopReason: 'no_entry', segmentsFetched: 0, rowsSeen: 0, bytesFetched: 0, minVposReached: null } }; }, async return() { return { done: true, value: undefined }; } }));

    const res1 = makeRes();
    await handler({ method: 'POST', body: { lv: 'lv349999001', uid: '1001' } }, res1);
    expect(res1.out.statusCode).toBe(502);
    expect(res1.out.body).toEqual({ ok: false, error: 'upstream', reason: 'no_entry' });

    mockCrawlNdgrBackward.mockImplementation(async function* () {
      yield {
        chats: [{ rawUserId: 1001, content: 'こんにちは', no: 1 }],
        segmentsFetched: 1,
        rowsSeen: 1,
        bytesFetched: 100,
      };
      return { stopReason: 'reached_start', segmentsFetched: 1, rowsSeen: 1, bytesFetched: 100, minVposReached: 0 };
    });

    const res2 = makeRes();
    await handler({ method: 'POST', body: { lv: 'lv349999001', uid: '1001' } }, res2);
    expect(res2.out.statusCode).toBe(200);
    expect(res2.out.body.ok).toBe(true);
    expect(res2.out.body.byUid['1001']).toEqual(['こんにちは']);
  });

  it('巡回が例外で落ちて1区画も読めなかったときは 502 を返す', async () => {
    mockCrawlNdgrBackward.mockImplementation(() => ({ async next() { throw new Error('network boom'); }, async return() { return { done: true, value: undefined }; } }));

    const res = makeRes();
    await handler({ method: 'POST', body: { lv: 'lv349999002', uid: '1002' } }, res);
    expect(res.out.statusCode).toBe(502);
    expect(res.out.body).toEqual({ ok: false, error: 'upstream', reason: 'crawl_error' });
  });

  it('最後まで遡ってコメントが0件(reached_start)のときは 200 の空配列を返す', async () => {
    mockCrawlNdgrBackward.mockImplementation(() => ({ async next() { return { done: true, value: { stopReason: 'reached_start', segmentsFetched: 0, rowsSeen: 0, bytesFetched: 0, minVposReached: null } }; }, async return() { return { done: true, value: undefined }; } }));

    const res = makeRes();
    await handler({ method: 'POST', body: { lv: 'lv349999003', uid: '1003' } }, res);
    expect(res.out.statusCode).toBe(200);
    expect(res.out.body.ok).toBe(true);
    expect(res.out.body.byUid['1003']).toEqual([]);
    expect(res.out.body.partial).toBe(false);
  });

  it('backward_exhausted でも1区画も読めていなければ 502 を返す', async () => {
    mockCrawlNdgrBackward.mockImplementation(() => ({
      async next() { return { done: true, value: { stopReason: 'backward_exhausted', segmentsFetched: 0, rowsSeen: 0, bytesFetched: 0, minVposReached: null } }; },
      async return() { return { done: true, value: undefined }; },
    }));

    const res = makeRes();
    await handler({ method: 'POST', body: { lv: 'lv349999004', uid: '1004' } }, res);
    expect(res.out.statusCode).toBe(502);
    expect(res.out.body).toEqual({ ok: false, error: 'upstream', reason: 'backward_exhausted' });
  });
});
