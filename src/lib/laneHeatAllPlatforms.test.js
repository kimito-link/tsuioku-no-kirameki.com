import { describe, expect, it } from 'vitest';
import { laneHeatFromRows } from './laneHeatTracker.js';
import { ytRecordToNicoEntry } from '../../extension-youtube/src/ytNicoShim.js';
import { STREAM_PLATFORMS } from './platform/streamPlatform.js';

/**
 * 全サービスの「+N件」札(2026-12-07)。他サービスの横の欄は記録(ytIdbStore の行)を ytNicoShim でニコ生の形に直してから
 * ニコ生と同じ laneHeatFromRows で数える。サービスごとに、行が運ぶ時刻が札の決まりに合うことを固定する:
 *   開いたときに残っていた分(受け取ったのはいま・書いたのは昔)・開いたあとの読み足し(skipVoice)は札0、いま書いた人だけ札。
 * ニコ生の行(vpos)は laneHeatTracker.test.js、画面までのつなぎは tests/e2e/pop-lane-pulse-truth.spec.js。
 */
const NOW = 1_800_000_000_000;
const heads = [['youtube', 'UC'], ...Object.values(STREAM_PLATFORMS).map((p) => [p.id, p.personHead])];

describe('全サービス: 行の時刻から「+N件」札を数える', () => {
  it('対象のサービスが一覧から取れている(YouTube + 8サービス以上)', () => {
    expect(heads.length).toBeGreaterThanOrEqual(9);
  });
  for (const [plat, head] of heads) {
    it(`${plat}: 残っていた分・読み足しは札0、いま書いた人だけ札`, () => {
      const id = (n) => (head === 'UC' ? `UC${'x'.repeat(10)}${String(n).padStart(12, '0')}` : `${head}${n}`);
      const recs = [
        // 開いたときに残っていた分: 受け取ったのはいま、書いたのは20分前
        { channelId: id(1), name: 'kept', text: 'a', recordedAt: NOW, postedAtMs: NOW - 20 * 60_000 },
        // 開いたあとの読み足し
        { channelId: id(2), name: 'back', text: 'b', recordedAt: NOW, postedAtMs: NOW - 80 * 60_000, skipVoice: true },
        // いま書いた
        { channelId: id(3), name: 'live', text: 'c', recordedAt: NOW - 2_000, ts: '' },
        { channelId: id(3), name: 'live', text: 'd', recordedAt: NOW - 1_000, ts: '' }
      ];
      const rows = recs.map((r, i) => ytRecordToNicoEntry(r, i, 'lvbench'));
      const m = laneHeatFromRows(rows, NOW);
      expect([...m.values()].map((v) => v.heat)).toEqual([2]);
      expect(m.get(String(rows[2].userId))?.heat).toBe(2);
    });
  }
});
