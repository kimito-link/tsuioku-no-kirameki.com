import { describe, expect, it, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import {
  appendBroadcastSessionSummarySample,
  openBroadcastSessionSummaryDb
} from './broadcastSessionSummaryDb.js';
import {
  buildLastBroadcastReviewView,
  lastBroadcastSessionCounts,
  loadLastBroadcastSession,
  loadLastBroadcastSummary,
  summarizeLastBroadcastSession
} from './loadLastBroadcastSummary.js';
import { analyzeAudienceEngagementGap } from './audienceEngagementGap.js';
import { buildMediaKitStats } from './mediaKitStats.js';

// 「前回の配信」カード(popup)の来場者数・公式コメント数を、HTML レポート・メディアキットと同じ数にする。
//   60 秒ごとの sample(nls_broadcast_summary_v1)は、配信中は WS の累計来場(5,164)を記録し、終了後は WS が古くなって
//   ページを開いたときの埋め込みの watchCount(5,088)や null に落ちる(content-entry の ws → embedded → DOM の順)。
//   resolveVisitorCount.js の「5,088 vs 5,164」と同じ食い違いが、前回の配信カードだけに残っていた。

const T0 = new Date('2026-12-20T21:00:00').getTime();
const MIN = 60_000;

/**
 * @param {number} min
 * @param {number|null} visitors
 * @param {number|null} official
 */
function row(min, visitors, official) {
  return {
    liveId: 'lv349876543',
    capturedAt: T0 + min * MIN,
    watchUrl: 'https://live.nicovideo.jp/watch/lv349876543',
    recording: true,
    commentStorageCount: 3600 + min,
    uniqueKnownCommenters: 120,
    giftUserCount: 0,
    officialCommentCount: official,
    officialCaptureRatio: null,
    peakConcurrentEstimate: null,
    officialViewerCount: null,
    viewerCountFromDom: visitors
  };
}

// 配信中 → 終わり際(WS が止まって埋め込みの値) → 終了後(何も読めない)
const ROWS = [row(0, 4210, 2950), row(30, 5164, 3653), row(31, 5088, 3610), row(32, null, null)];

describe('前回の配信カードの来場者数・公式コメント数', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
  });

  it('最新の 1 行ではなく、同じ配信の全 sample の一番大きい値(累計)', () => {
    const s = summarizeLastBroadcastSession(ROWS, { liveId: 'lv349876543' });
    expect(s.visitors).toBe(5164);
    expect(s.officialCommentCount).toBe(3653);
  });

  it('popup の表示する値が HTML レポート・メディアキットと同じになる(IDB から読む本番の順)', async () => {
    const db = await openBroadcastSessionSummaryDb();
    for (const r of ROWS) await appendBroadcastSessionSummarySample(db, /** @type {any} */ (r));
    const latest = await loadLastBroadcastSummary(db, { nowMs: T0 + 60 * MIN });
    const view = /** @type {NonNullable<ReturnType<typeof buildLastBroadcastReviewView>>} */ (buildLastBroadcastReviewView(latest));
    // 直す前の popup はこの値(最新の 1 行)をそのまま出していた
    expect(view.viewerCount).toBeNull();
    expect(view.officialCommentCount).toBeNull();
    const session = await loadLastBroadcastSession(db, view.liveId, async () => ({}));
    db.close();
    Object.assign(view, lastBroadcastSessionCounts(view, session));

    const report = analyzeAudienceEngagementGap({ liveId: 'lv349876543', comments: [], samples: ROWS, snapshot: null }, { liveId: 'lv349876543' });
    const kit = buildMediaKitStats({ summaryRows: ROWS, nowMs: T0 + 60 * MIN }).windows[0];

    expect(view.viewerCount).toBe(5164);
    expect(view.viewerCount).toBe(report.totalVisitors);
    expect(view.viewerCount).toBe(kit.visitors?.total);
    expect(view.officialCommentCount).toBe(3653);
    expect(view.officialCommentCount).toBe(report.officialCommentCount);
  });

  it('全 sample が読めなかった(空の session)ときは最新 1 行の値のまま', () => {
    const view = { viewerCount: 5088, officialCommentCount: 3610 };
    expect(lastBroadcastSessionCounts(view, { visitors: null, officialCommentCount: null })).toEqual(view);
    expect(lastBroadcastSessionCounts(view, null)).toEqual(view);
  });

  it('記録した 0 は 0 人のまま(作らない)。どこにも無ければ null(（取得不可）)', () => {
    expect(lastBroadcastSessionCounts({ viewerCount: 0, officialCommentCount: 0 }, { visitors: null, officialCommentCount: null })).toEqual({ viewerCount: 0, officialCommentCount: 0 });
    expect(lastBroadcastSessionCounts({ viewerCount: null, officialCommentCount: null }, { visitors: null, officialCommentCount: null })).toEqual({ viewerCount: null, officialCommentCount: null });
  });

  it('ch… は先週の番組の行を混ぜない(来場も今週の配信の値)', () => {
    const lastWeek = { ...row(0, 9999, 8888), liveId: 'ch2600001', capturedAt: T0 - 7 * 24 * 60 * MIN };
    const rows = [lastWeek, { ...row(0, 300, 100), liveId: 'ch2600001' }, { ...row(1, 320, 110), liveId: 'ch2600001' }];
    const s = summarizeLastBroadcastSession(rows, { liveId: 'ch2600001' });
    expect(s.visitors).toBe(320);
    expect(s.officialCommentCount).toBe(110);
  });
});

describe('配線: popup の前回の配信カードが全 sample の値を使う', () => {
  it('loadLastBroadcastSession の後、来場者数・本家コメを描く前に lastBroadcastSessionCounts を当てる', () => {
    const src = readFileSync(new URL('../extension/popup-entry.js', import.meta.url), 'utf8');
    const load = src.indexOf('const session = await loadLastBroadcastSession(db, view.liveId');
    const apply = src.indexOf('Object.assign(view, lastBroadcastSessionCounts(view, session))');
    const official = src.indexOf('view.officialCommentCount >= 0', load);
    const visitors = src.indexOf('viewerDom.textContent = view.viewerCount', load);
    expect(load).toBeGreaterThan(0);
    expect(apply).toBeGreaterThan(load);
    expect(official).toBeGreaterThan(apply);
    expect(visitors).toBeGreaterThan(apply);
  });
});
