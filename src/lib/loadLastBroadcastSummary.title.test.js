import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import {
  appendBroadcastSessionSummarySample,
  openBroadcastSessionSummaryDb
} from './broadcastSessionSummaryDb.js';
import { maybeFlushBroadcastSessionSummarySample } from './broadcastSessionSummaryFlush.js';
import {
  buildLastBroadcastReviewView,
  lastBroadcastSessionCounts,
  loadLastBroadcastSession,
  loadLastBroadcastSummary,
  summarizeLastBroadcastSession
} from './loadLastBroadcastSummary.js';
import { watchSnapshotFromPanelSummary } from './panelLiveSummary.js';

// 「前回の配信」カード(popup の空の状態)のタイトル。
//   60 秒ごとの sample(nls_broadcast_summary_v1)は popup の視聴スナップショットからタイトルを取る。
//   スナップショットが取れず、横の欄の要約(nls_panel_summary_<lv>)から作った代わりの値になった回は、
//   代わりの値にタイトルが無い(watchSnapshotFromPanelSummary は title: '' だけ)ので、その行にはタイトルが入らない。
//   カードは最新の 1 行のタイトルしか見ていなかったので、同じ配信の前の行にタイトルがあっても「lv…（タイトル未取得）」になっていた。

const T0 = new Date('2026-12-20T21:00:00').getTime();
const MIN = 60_000;
/** 書き手は配信ごとに 60 秒の間引きを持つ(モジュールの状態)ので、試験ごとに別の配信にする。 */
let LV = 'lv349876001';
let lvSeq = 349876000;
const TITLE = '【歌枠】クリスマス前のまったり歌配信';

/** popup の視聴スナップショット(content から取れた回)。 */
const liveSnapshot = () => ({
  liveId: LV,
  broadcastTitle: TITLE,
  broadcasterName: '配信者A',
  broadcasterUserId: '111',
  viewerCountFromDom: 820,
  officialCommentCount: 1500
});

/** 横の欄の要約(取れなかった回の代わり)。 */
const panelSummary = () => ({
  liveId: LV,
  officialCount: 1612,
  viewerCountFromDom: 865,
  recentActiveUsers: 12,
  updatedAt: T0 + 2 * MIN
});

/**
 * 本番の書き手(popup の 60 秒ごとのフラッシュ)で 1 行書く。
 * @param {number} min
 * @param {Record<string, unknown>|null} snapshot
 */
async function flushAt(min, snapshot) {
  vi.setSystemTime(T0 + min * MIN);
  await maybeFlushBroadcastSessionSummarySample({
    liveId: LV,
    watchUrl: `https://live.nicovideo.jp/watch/${LV}`,
    comments: [],
    snapshot,
    recording: true
  });
}

/** popup の applyLastBroadcastReviewToEmptyState と同じ順で読む。 */
async function readCardView() {
  const db = await openBroadcastSessionSummaryDb();
  const row = await loadLastBroadcastSummary(db, { nowMs: T0 + 60 * MIN });
  const view = /** @type {NonNullable<ReturnType<typeof buildLastBroadcastReviewView>>} */ (buildLastBroadcastReviewView(row));
  const session = await loadLastBroadcastSession(db, view.liveId, async () => ({}));
  db.close();
  Object.assign(view, lastBroadcastSessionCounts(view, session));
  return view;
}

describe('前回の配信カードのタイトル', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    lvSeq += 1;
    LV = `lv${lvSeq}`;
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.stubGlobal('chrome', { storage: { local: { get: async () => ({}) } } });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('最新の行にタイトルが無くても、同じ配信の前の行のタイトルを出す', async () => {
    await flushAt(0, liveSnapshot());
    await flushAt(1, liveSnapshot());
    // 最後の回はスナップショットが取れず、横の欄の要約から作った代わりの値で書かれた
    await flushAt(2, /** @type {any} */ (watchSnapshotFromPanelSummary(panelSummary())));

    const view = await readCardView();
    expect(view.liveId).toBe(LV);
    // 直す前は undefined → 画面は「lv…（タイトル未取得）」
    expect(view.broadcastTitle).toBe(TITLE);
  });

  it('途中でタイトルが変わったら新しい方', async () => {
    await flushAt(0, liveSnapshot());
    await flushAt(1, { ...liveSnapshot(), broadcastTitle: '【歌枠】リクエスト受付中' });
    await flushAt(2, /** @type {any} */ (watchSnapshotFromPanelSummary(panelSummary())));
    expect((await readCardView()).broadcastTitle).toBe('【歌枠】リクエスト受付中');
  });

  it('最新の行にタイトルがあればそのまま(今までどおり)', async () => {
    await flushAt(0, { ...liveSnapshot(), broadcastTitle: '古いタイトル' });
    await flushAt(1, liveSnapshot());
    expect((await readCardView()).broadcastTitle).toBe(TITLE);
  });

  it('どの行にもタイトルが無ければ無いまま(画面は今までどおり「（タイトル未取得）」)', async () => {
    await flushAt(0, null);
    await flushAt(1, /** @type {any} */ (watchSnapshotFromPanelSummary(panelSummary())));
    expect((await readCardView()).broadcastTitle).toBeUndefined();
  });
});

describe('ch… は先週の番組のタイトルを使わない', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
  });

  it('今週の行にタイトルが無ければ、先週の行のタイトルは出さない', async () => {
    const CH = 'ch2600001';
    /** @param {number} at @param {string|undefined} title */
    const chRow = (at, title) => ({
      liveId: CH,
      capturedAt: at,
      watchUrl: `https://live.nicovideo.jp/watch/${CH}`,
      recording: true,
      commentStorageCount: 0,
      uniqueKnownCommenters: 0,
      giftUserCount: 0,
      peakConcurrentEstimate: null,
      officialCommentCount: null,
      officialViewerCount: null,
      officialCaptureRatio: null,
      ...(title ? { broadcastTitle: title } : {})
    });
    const db = await openBroadcastSessionSummaryDb();
    for (const r of [chRow(T0 - 7 * 24 * 60 * MIN, '先週の番組'), chRow(T0, undefined), chRow(T0 + MIN, undefined)]) {
      await appendBroadcastSessionSummarySample(db, /** @type {any} */ (r));
    }
    const row = await loadLastBroadcastSummary(db, { nowMs: T0 + 60 * MIN });
    const view = /** @type {NonNullable<ReturnType<typeof buildLastBroadcastReviewView>>} */ (buildLastBroadcastReviewView(row));
    const session = await loadLastBroadcastSession(db, view.liveId, async () => ({}));
    db.close();
    Object.assign(view, lastBroadcastSessionCounts(view, session));
    expect(view.broadcastTitle).toBeUndefined();
  });

  it('summarizeLastBroadcastSession は今の番組の行のタイトルだけを見る', () => {
    const rows = [
      { liveId: 'ch1', capturedAt: T0 - 7 * 24 * 60 * MIN, broadcastTitle: '先週' },
      { liveId: 'ch1', capturedAt: T0, broadcastTitle: '今週' },
      { liveId: 'ch1', capturedAt: T0 + MIN, broadcastTitle: '  ' }
    ];
    expect(summarizeLastBroadcastSession(rows, { liveId: 'ch1' }).broadcastTitle).toBe('今週');
  });
});

describe('配線: popup の前回の配信カードは重ねたあとの view のタイトルを描く', () => {
  it('lastBroadcastSessionCounts を view に重ねてから、タイトルの欄を描く', () => {
    const src = readFileSync(new URL('../extension/popup-entry.js', import.meta.url), 'utf8');
    const apply = src.indexOf('Object.assign(view, lastBroadcastSessionCounts(view, session))');
    const title = src.indexOf('const titleText = view.broadcastTitle ||', apply);
    expect(apply).toBeGreaterThan(0);
    expect(title).toBeGreaterThan(apply);
  });
});
