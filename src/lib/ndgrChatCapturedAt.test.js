import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  resolveNdgrChatCapturedAt,
  stampNdgrRowsCapturedAt,
  NDGR_VPOS_FUTURE_TOLERANCE_MS,
  NDGR_VPOS_LIVE_MAX_PAST_MS
} from './ndgrChatCapturedAt.js';
import { ndgrChatsToMergeRows } from './ndgrChatRows.js';
import { createCommentEntry } from './commentRecord.js';
import { selectNewTailRows } from './commentTailBuffer.js';

// タイムシフト/終了済みの番組で、プレイヤーの NDGR から来た通常コメントが
// 「見た時刻」で保存され、何千件も同じ時刻に固まる不具合の回帰テスト。
// 書いた時刻 = 配信の基準時刻 + vpos(1/100 秒)。式は backfill と同じ deriveBackfillCapturedAt。

const T0 = Date.UTC(2026, 11, 1, 11, 0, 0); // 番組の基準時刻
const DAY = 24 * 60 * 60 * 1000;

afterEach(() => {
  vi.useRealTimers();
});

describe('resolveNdgrChatCapturedAt', () => {
  it('終了済み: vpos=60000・基準 T0・今 T0+3日 → T0+600000（見た時刻ではない）', () => {
    expect(
      resolveNdgrChatCapturedAt({ vpos: 60000, programStartMs: T0, programEnded: true, nowMs: T0 + 3 * DAY })
    ).toBe(T0 + 600000);
  });

  it('生放送で基準時刻が分からない → null（呼び出し側は今の時刻のまま）', () => {
    expect(
      resolveNdgrChatCapturedAt({ vpos: 60000, programStartMs: null, programEnded: false, nowMs: T0 + 600000 })
    ).toBeNull();
  });

  it('生放送で計算が今に近い → 計算した時刻', () => {
    const now = T0 + 600000 + 3000; // 3 秒の遅れ
    expect(
      resolveNdgrChatCapturedAt({ vpos: 60000, programStartMs: T0, programEnded: false, nowMs: now })
    ).toBe(T0 + 600000);
  });

  it('生放送で計算が未来（基準時刻が違う）→ null', () => {
    const now = T0 + 600000;
    expect(
      resolveNdgrChatCapturedAt({
        vpos: 60000,
        programStartMs: T0 + NDGR_VPOS_FUTURE_TOLERANCE_MS + 1000,
        programEnded: false,
        nowMs: now
      })
    ).toBeNull();
  });

  it('生放送で計算が今から遠い過去（よその番組の基準時刻など）→ null', () => {
    const now = T0 + 600000 + NDGR_VPOS_LIVE_MAX_PAST_MS + 1000;
    expect(
      resolveNdgrChatCapturedAt({ vpos: 60000, programStartMs: T0, programEnded: false, nowMs: now })
    ).toBeNull();
  });

  it('終了済みでも計算が未来なら null', () => {
    expect(
      resolveNdgrChatCapturedAt({ vpos: 60000, programStartMs: T0 + DAY, programEnded: true, nowMs: T0 + DAY / 2 })
    ).toBeNull();
  });

  it('vpos が無い・負・壊れている → null', () => {
    const base = { programStartMs: T0, programEnded: true, nowMs: T0 + DAY };
    expect(resolveNdgrChatCapturedAt({ ...base, vpos: null })).toBeNull();
    expect(resolveNdgrChatCapturedAt({ ...base, vpos: -5 })).toBeNull();
    expect(resolveNdgrChatCapturedAt({ ...base, vpos: 'abc' })).toBeNull();
    expect(resolveNdgrChatCapturedAt()).toBeNull();
  });
});

describe('stampNdgrRowsCapturedAt', () => {
  it('capturedAt の無い vpos 付き行だけに時刻を入れる（来場の時刻・vpos 無しの行はそのまま）', () => {
    const rows = [
      { commentNo: '1', text: 'a', userId: 'u1', vpos: 60000 },
      { commentNo: '', text: 'x さんが来場しました', userId: null, capturedAt: T0 + 5, arrivalCapture: 'ndgr' },
      { commentNo: '2', text: 'b', userId: 'u2' },
      { commentNo: '3', text: 'c', userId: 'u3', vpos: 1000, capturedAt: T0 + 7 }
    ];
    const out = stampNdgrRowsCapturedAt(rows, { programStartMs: T0, programEnded: true, nowMs: T0 + 3 * DAY });
    expect(out[0].capturedAt).toBe(T0 + 600000);
    expect(out[1].capturedAt).toBe(T0 + 5);
    expect(out[2].capturedAt).toBeUndefined();
    expect(out[3].capturedAt).toBe(T0 + 7);
    // 入力は書き換えない
    expect(rows[0].capturedAt).toBeUndefined();
  });

  it('時刻が決められないときは同じ行を返す（生放送・基準時刻不明）', () => {
    const rows = [{ commentNo: '1', text: 'a', userId: 'u1', vpos: 60000 }];
    const out = stampNdgrRowsCapturedAt(rows, { programStartMs: null, programEnded: false, nowMs: T0 });
    expect(out[0]).toBe(rows[0]);
  });

  it('配列でなければ空配列', () => {
    expect(stampNdgrRowsCapturedAt(null, { nowMs: T0 })).toEqual([]);
  });
});

describe('NDGR 行 → 保存（タイムシフト）', () => {
  it('vpos=60000・基準 T0・時計 T0+3日 → 保存される capturedAt は T0+600000', () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0 + 3 * DAY);
    const rows = ndgrChatsToMergeRows(
      [{ no: 7, rawUserId: 123, hashedUserId: '', name: 'n', content: 'こんにちは', vpos: 60000 }],
      Date.now()
    );
    const stamped = stampNdgrRowsCapturedAt(rows, {
      programStartMs: T0,
      programEnded: true,
      nowMs: Date.now()
    });
    const { fresh } = selectNewTailRows('lv1', stamped, new Set(), Date.now());
    const entry = createCommentEntry({ liveId: 'lv1', ...fresh[0] });
    expect(entry.capturedAt).toBe(T0 + 600000);
  });

  it('生放送で基準時刻が分からない → 保存は今の時刻', () => {
    vi.useFakeTimers();
    const now = T0 + 600000;
    vi.setSystemTime(now);
    const rows = ndgrChatsToMergeRows(
      [{ no: 8, rawUserId: 123, hashedUserId: '', name: 'n', content: 'やあ', vpos: 60000 }],
      Date.now()
    );
    const stamped = stampNdgrRowsCapturedAt(rows, { programStartMs: null, programEnded: false, nowMs: now });
    const { fresh } = selectNewTailRows('lv1', stamped, new Set(), now);
    const entry = createCommentEntry({ liveId: 'lv1', ...fresh[0] });
    expect(entry.capturedAt).toBe(now);
  });
});
