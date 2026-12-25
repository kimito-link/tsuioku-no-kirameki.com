import { describe, expect, it, beforeEach } from 'vitest';
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import {
  appendBroadcastSessionSummarySample,
  openBroadcastSessionSummaryDb
} from './broadcastSessionSummaryDb.js';
import {
  formatLastBroadcastIndicator,
  loadLastBroadcastSession,
  summarizeLastBroadcastSession
} from './loadLastBroadcastSummary.js';

const T0 = new Date('2026-05-01T22:10:00+09:00').getTime();
const MIN = 60_000;

/**
 * @param {number} min
 * @param {number|null} est
 * @param {number|null} [official]
 */
function row(min, est, official = null) {
  return {
    liveId: 'lv1',
    capturedAt: T0 + min * MIN,
    peakConcurrentEstimate: est,
    officialViewerCount: official
  };
}

describe('summarizeLastBroadcastSession（前回の配信カードのピーク）', () => {
  it('推定 [40, 85, 60, 12] なら最後の 12 ではなく山頂の 85', () => {
    const s = summarizeLastBroadcastSession([row(0, 40), row(1, 85), row(2, 60), row(3, 12)], { liveId: 'lv1' });
    expect(s.peakConcurrent).toBe(85);
  });

  it('公式の同時視聴数がある行は公式を優先し、その最大（マーケと同じ規則）', () => {
    const rows = [row(0, 40), row(1, 85, 120), row(2, 60, 90), row(3, 12)];
    expect(summarizeLastBroadcastSession(rows, { liveId: 'lv1' }).peakConcurrent).toBe(120);
  });

  it('開始は最初の行の時刻（新しい順で渡されても）、終わりは最後の行の時刻', () => {
    const rows = [row(3, 12), row(2, 60), row(1, 85), row(0, 40)];
    const s = summarizeLastBroadcastSession(rows, { liveId: 'lv1' });
    expect(s.startAt).toBe(T0);
    expect(s.endAt).toBe(T0 + 3 * MIN);
  });

  it('終了時刻が分かっていれば、終了より後の行は数えない', () => {
    const rows = [row(0, 40), row(1, 85), row(5, 300)];
    const s = summarizeLastBroadcastSession(rows, {
      liveId: 'lv1',
      endedFlag: { liveId: 'lv1', endedAt: T0 + 2 * MIN }
    });
    expect(s.peakConcurrent).toBe(85);
    expect(s.endAt).toBe(T0 + 2 * MIN);
  });

  it('最後の行が終了後で推定が取れていなくても（取得不可）にならない', () => {
    const rows = [row(0, 40), row(1, 85), row(2, null)];
    expect(summarizeLastBroadcastSession(rows, { liveId: 'lv1' }).peakConcurrent).toBe(85);
  });

  it('最初の行より前の終了の印（前の番組の印）は使わない', () => {
    const rows = [row(0, 40), row(1, 85)];
    const s = summarizeLastBroadcastSession(rows, {
      liveId: 'lv1',
      endedFlag: { liveId: 'lv1', endedAt: T0 - 7 * 24 * 60 * MIN }
    });
    expect(s.peakConcurrent).toBe(85);
    expect(s.endAt).toBe(T0 + MIN);
  });

  it('ch… の行は先週の番組の行を混ぜない（大きく間が空いたら別の配信）', () => {
    const lastWeek = { liveId: 'ch1', capturedAt: T0 - 7 * 24 * 60 * MIN, peakConcurrentEstimate: 500, officialViewerCount: null };
    const rows = [lastWeek, { ...row(0, 40), liveId: 'ch1' }, { ...row(1, 85), liveId: 'ch1' }];
    const s = summarizeLastBroadcastSession(rows, { liveId: 'ch1' });
    expect(s.peakConcurrent).toBe(85);
    expect(s.startAt).toBe(T0);
  });

  it('どの行にも数字が無ければ null（画面は（取得不可））', () => {
    const s = summarizeLastBroadcastSession([row(0, null), row(1, null)], { liveId: 'lv1' });
    expect(s.peakConcurrent).toBeNull();
    expect(summarizeLastBroadcastSession([], { liveId: 'lv1' })).toEqual({
      peakConcurrent: null,
      startAt: null,
      endAt: null,
      visitors: null,
      officialCommentCount: null
    });
  });
});

describe('formatLastBroadcastIndicator（開始〜終わり）', () => {
  const NOW = new Date('2026-05-01T23:59:00+09:00').getTime();

  it('終わりを渡すと「前回（開始 〜 終わり）」', () => {
    expect(formatLastBroadcastIndicator(T0, NOW, T0 + 108 * MIN)).toBe('前回（22:10 〜 23:58）');
  });

  it('開始と終わりが同じ（1 行だけ）なら従来どおり「前回（開始 〜）」', () => {
    expect(formatLastBroadcastIndicator(T0, NOW, T0)).toBe('前回（22:10 〜）');
  });

  it('日をまたいだ終わりは日付つき', () => {
    const now = new Date('2026-05-03T09:00:00+09:00').getTime();
    expect(formatLastBroadcastIndicator(T0, now, T0 + 150 * MIN)).toBe('前回（5/1 22:10 〜 5/2 00:40）');
  });
});

describe('loadLastBroadcastSession（IDB から同じ配信の行を全部読む）', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
  });

  it('同じ liveId の全行と終了の印からピークと開始〜終わりを出す', async () => {
    const db = await openBroadcastSessionSummaryDb();
    for (const r of [row(0, 40), row(1, 85), row(2, 60), row(3, 12)]) {
      await appendBroadcastSessionSummarySample(db, /** @type {any} */ ({ ...r, watchUrl: '', recording: true, commentStorageCount: 0, uniqueKnownCommenters: 0, giftUserCount: 0, officialCommentCount: null, officialCaptureRatio: null }));
    }
    /** @type {string[]} */
    const asked = [];
    const s = await loadLastBroadcastSession(db, 'lv1', async (key) => {
      asked.push(key);
      return { [key]: { liveId: 'lv1', endedAt: T0 + 2 * MIN + 30_000 } };
    });
    db.close();
    expect(asked).toEqual(['nls_live_ended_lv1']);
    expect(s).toEqual({ peakConcurrent: 85, startAt: T0, endAt: T0 + 2 * MIN + 30_000, visitors: null, officialCommentCount: null });
  });

  it('db が無い・読めないときは空', async () => {
    expect(await loadLastBroadcastSession(null, 'lv1')).toEqual({ peakConcurrent: null, startAt: null, endAt: null, visitors: null, officialCommentCount: null });
  });
});
