import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { buildHtmlReportDocument } from './htmlReportDocument.js';
import {
  appendBroadcastSessionSummarySample,
  openBroadcastSessionSummaryDb
} from '../../../lib/broadcastSessionSummaryDb.js';

/**
 * 「きらめきの賞」かよい/はじまりの「過去の配信」は、同じ配信者の配信だけ(マーケ出力と同じ選び方)。
 * 直近 12 配信が他の人の配信でも、配信者 A のレポートは A の過去の配信(lv1)だけと照らす。
 */
function installChromeStub() {
  globalThis.chrome = /** @type {any} */ ({
    runtime: {
      getURL: (/** @type {string} */ p) => `chrome-extension://fake/${p}`,
      sendMessage: (/** @type {unknown} */ _msg, /** @type {unknown} */ cb) => {
        if (typeof cb === 'function') cb(null);
      },
      lastError: undefined
    },
    storage: { local: { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) } }
  });
  globalThis.fetch = /** @type {any} */ (vi.fn(async () => ({ ok: false })));
}

const A_UID = '111';
const B_UID = '222';
const CH_PAGE = 'https://ch.nicovideo.jp/foo-ch';
const OTHER_CH_PAGE = 'https://ch.nicovideo.jp/bar-ch';
const T0 = Date.parse('2026-12-01T12:00:00.000Z');

/**
 * lv1 = 配信者 A(いちばん古い)、lv2〜lv13 = 配信者 B。
 * @param {(n: number) => Record<string, string>} who
 */
async function seedSummaryDb(who) {
  const db = await openBroadcastSessionSummaryDb();
  for (let n = 1; n <= 13; n += 1) {
    await appendBroadcastSessionSummarySample(db, /** @type {any} */ ({
      liveId: `lv${n}`,
      capturedAt: T0 + n * 3_600_000,
      watchUrl: `https://live.nicovideo.jp/watch/lv${n}`,
      recording: true,
      commentStorageCount: 1,
      uniqueKnownCommenters: 1,
      giftUserCount: 0,
      peakConcurrentEstimate: null,
      officialCommentCount: null,
      officialViewerCount: null,
      officialCaptureRatio: null,
      ...who(n)
    }));
  }
  db.close();
}

/** 過去の配信のコメント: lv1 には常連 2001、lv2〜lv13 には 3001(B の配信でだけ見かけた人)。 */
function makeDeps() {
  return {
    readOfficialEventDomBundleFromStorage: vi.fn(async () => null),
    resolveBroadcasterProfileModel: vi.fn(async () => null),
    withTimeout: (/** @type {Promise<unknown>} */ p) => p,
    readAllCommentsForLive: vi.fn(async (/** @type {string} */ id) => {
      if (id === 'lv1') return [{ userId: '2001', text: '前回も', capturedAt: T0 }];
      if (/^lv([2-9]|1[0-3])$/.test(id)) return [{ userId: '3001', text: '別の配信', capturedAt: T0 }];
      return [];
    }),
    yieldToBrowserPaint: vi.fn(async () => {}),
    getCachedAnonymousIdenticonDataUrl: vi.fn(() => ''),
    watchMetaSnapshot: null,
    inlinePassive: false
  };
}

const currentComments = [
  { userId: '2001', nickname: 'じょうれんさん', text: 'こんばんは', capturedAt: T0 + 50 * 3_600_000, commentNo: 1 },
  { userId: '3001', nickname: 'よそのひと', text: 'はじめまして', capturedAt: T0 + 50 * 3_600_000 + 1000, commentNo: 2 }
];

/** @param {Record<string, unknown>} over */
const snapshotOf = (over) => ({
  url: 'https://live.nicovideo.jp/watch/lv14',
  title: 'A の配信',
  broadcastTitle: 'A の配信',
  broadcasterName: 'A',
  noopenerLinks: [],
  links: [],
  scripts: [],
  ...over
});

/**
 * @param {string} html
 * @param {string} awardId
 */
function awardBlock(html, awardId) {
  const at = html.indexOf(`data-award-id="${awardId}"`);
  expect(at, awardId).toBeGreaterThan(-1);
  const next = html.indexOf('data-award-id="', at + 10);
  return html.slice(at, next > -1 ? next : undefined);
}

/** @param {ReturnType<typeof makeDeps>} deps */
function pastIdsRead(deps) {
  return deps.readAllCommentsForLive.mock.calls.map((c) => c[0]).filter((id) => id !== 'lv14');
}

describe('HTML レポート「きらめきの賞」: 過去の配信は同じ配信者だけ', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    installChromeStub();
  });

  it('A の lv14 のレポートは A の lv1 だけを読む: lv1 の人はかよい、B の配信でだけ見た人ははじまり', async () => {
    await seedSummaryDb((n) => ({ broadcasterUserId: n === 1 ? A_UID : B_UID }));
    const deps = makeDeps();
    const html = await buildHtmlReportDocument(
      currentComments, snapshotOf({ broadcasterUserId: A_UID }), '', 'lv14',
      'https://live.nicovideo.jp/watch/lv14', null, deps
    );
    expect(pastIdsRead(deps)).toEqual(['lv1']);
    const kayoi = awardBlock(html, 'kayoi');
    const hajimari = awardBlock(html, 'hajimari');
    expect(kayoi).toContain('じょうれんさん');
    expect(kayoi).not.toContain('よそのひと');
    expect(hajimari).toContain('よそのひと');
    expect(hajimari).not.toContain('じょうれんさん');
  });

  it('チャンネル放送(配信者 userId が無い)は配信者ページで同じチャンネルの過去の番組を見つける', async () => {
    await seedSummaryDb((n) => ({ broadcasterPageUrl: n === 1 ? CH_PAGE : OTHER_CH_PAGE }));
    const deps = makeDeps();
    const html = await buildHtmlReportDocument(
      currentComments, snapshotOf({ broadcasterUserId: '', broadcasterPageUrl: `${CH_PAGE}/` }), '', 'lv14',
      'https://live.nicovideo.jp/watch/ch77', null, deps
    );
    expect(pastIdsRead(deps)).toEqual(['lv1']);
    expect(awardBlock(html, 'kayoi')).toContain('じょうれんさん');
    expect(awardBlock(html, 'hajimari')).toContain('よそのひと');
  });

  it('配信者が分からないときは過去の配信を読まず、かよい/はじまりを付けない(他の人の常連を混ぜない)', async () => {
    await seedSummaryDb((n) => ({ broadcasterUserId: n === 1 ? A_UID : B_UID }));
    const deps = makeDeps();
    const html = await buildHtmlReportDocument(
      currentComments, snapshotOf({ broadcasterUserId: '' }), '', 'lv14',
      'https://live.nicovideo.jp/watch/lv14', null, deps
    );
    expect(pastIdsRead(deps)).toEqual([]);
    for (const id of ['kayoi', 'hajimari']) {
      const b = awardBlock(html, id);
      expect(b, id).not.toContain('じょうれんさん');
      expect(b, id).not.toContain('よそのひと');
    }
  });

  it('同じ配信者の過去の配信が見つからないときも、全員をはじまりにしない', async () => {
    await seedSummaryDb(() => ({ broadcasterUserId: B_UID }));
    const deps = makeDeps();
    const html = await buildHtmlReportDocument(
      currentComments, snapshotOf({ broadcasterUserId: A_UID }), '', 'lv14',
      'https://live.nicovideo.jp/watch/lv14', null, deps
    );
    expect(pastIdsRead(deps)).toEqual([]);
    expect(awardBlock(html, 'hajimari')).not.toContain('じょうれんさん');
    expect(awardBlock(html, 'hajimari')).not.toContain('よそのひと');
  });
});

describe('HTML レポート「きらめきの賞」: 匿名(184)の ID は過去の配信と突き合わせない', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    installChromeStub();
  });

  // 保存行そのままの形: 184 は userId が a:… か a: の無い hashed ID で、raw の数値 ID が無い。番組ごとに ID が変わる。
  const ANON_PAST = 'a:Qx7pPast184';
  const ANON_NOW = 'a:Zk3mNow184';
  const HASHED_SAME = 'sIEHqCaHKR_Pe1v1ZU61TnVABv8';

  it('184 の人は「はじまり」にも「かよい」にも入らない。名前のある人は今までどおり', async () => {
    await seedSummaryDb((n) => ({ broadcasterUserId: n === 1 ? A_UID : B_UID }));
    const deps = makeDeps();
    deps.readAllCommentsForLive = vi.fn(async (/** @type {string} */ id) => {
      if (id !== 'lv1') return [];
      return [
        { userId: '2001', nickname: 'じょうれんさん', text: '前回も', capturedAt: T0 },
        { userId: ANON_PAST, nickname: '', is184: true, text: '前回の匿名', capturedAt: T0 + 1000 },
        { userId: HASHED_SAME, nickname: '', text: '前回の匿名2', capturedAt: T0 + 2000 }
      ];
    });
    const at = T0 + 50 * 3_600_000;
    const comments = [
      { userId: '2001', nickname: 'じょうれんさん', text: 'こんばんは', capturedAt: at, commentNo: 1 },
      { userId: '3001', nickname: 'はじめてさん', text: 'はじめまして', capturedAt: at + 1000, commentNo: 2 },
      // 今回の 184 の人は前回と別の ID。同じ人かは分からない。
      { userId: ANON_NOW, nickname: '', is184: true, text: '匿名です', capturedAt: at + 2000, commentNo: 3 },
      { userId: ANON_NOW, nickname: '', is184: true, text: '匿名です2', capturedAt: at + 3000, commentNo: 4 },
      // 前回と同じ文字列の hashed ID でも、184 の ID は配信をまたぐ鍵にしない。
      { userId: HASHED_SAME, nickname: '', text: '匿名3', capturedAt: at + 4000, commentNo: 5 }
    ];
    const html = await buildHtmlReportDocument(
      comments, snapshotOf({ broadcasterUserId: A_UID }), '', 'lv14',
      'https://live.nicovideo.jp/watch/lv14', null, deps
    );
    const kayoi = awardBlock(html, 'kayoi');
    const hajimari = awardBlock(html, 'hajimari');
    expect(kayoi).toContain('じょうれんさん');
    expect(hajimari).toContain('はじめてさん');
    // 賞の人数は名前を出さない人も数える。184 の2人が入ると、どちらも「2人」になっていた。
    /** @param {string} block */
    const text = (block) => block.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(text(kayoi)).toMatch(/かよいのきらめき 1人/);
    expect(text(hajimari)).toMatch(/はじまりのきらめき 1人/);
    for (const [name, block] of [['kayoi', kayoi], ['hajimari', hajimari]]) {
      expect(block, name).not.toContain(ANON_NOW);
      expect(block, name).not.toContain(HASHED_SAME.slice(0, 6));
    }
  });
});
