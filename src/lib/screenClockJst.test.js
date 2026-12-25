import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { giftThrowWhenLabel } from './venueGiftThrowsForUser.js';
import { adObservationNote } from './adObservationLog.js';
import { formatComeviewTime } from './comeviewUserNotes.js';
import { buildMarketingGiftThrowLedger } from './marketingGiftThrowLedger.js';
import { panelExtraChips, tallySupportItems } from './platform/platformMetrics.js';
import { speechLineClock } from '../extension/speechTranscriptPanel.js';

/**
 * 画面に出す配信の時刻は日本時間(#1858・#2112・#2114 と同じ決まり)。
 * 日本時間 12/22 23:30 に始まり 12/23 01:10 に終わる配信を、日本以外(UTC・アメリカ西海岸)の PC で見ても、
 * 会場のギフトの「いつ投げたか」・広告に気づいた時刻・コメビュのコメント時刻・ギフト一覧(受信分)の時刻・
 * 横の欄の「記録の開始」・話した内容の時刻が、日本時間の時刻を出すことを確かめる。
 * 日本時間の PC では直す前の書き方と1文字も変わらないことも、下の「同じ文字」で確かめる。
 */
const START = Date.parse('2026-12-22T23:30:00+09:00');
const MID = Date.parse('2026-12-23T00:05:09+09:00');
const END = Date.parse('2026-12-23T01:10:00+09:00');
const MIN = 60_000;
const PREV_TZ = process.env.TZ;

afterAll(() => {
  if (PREV_TZ === undefined) delete process.env.TZ;
  else process.env.TZ = PREV_TZ;
});

/** @param {number} at */
function ledgerWithEvent(at) {
  return buildMarketingGiftThrowLedger({
    giftEvents: [{ userId: '100001', nickname: 'viewer-1', itemName: '花', point: 100, capturedAt: at }]
  });
}

describe.each(['UTC', 'America/Los_Angeles', 'Asia/Tokyo'])('画面の配信の時刻は日本時間 (TZ=%s)', (tz) => {
  beforeEach(() => {
    process.env.TZ = tz;
  });

  it('会場: ギフトの「いつ投げたか」', () => {
    expect(giftThrowWhenLabel({ time: '0:00:00', at: START }, START + 12 * MIN)).toBe('23:30(12分前) ・ 配信0:00:00');
    expect(giftThrowWhenLabel({ time: '1:40:00', at: END }, END + 3 * MIN)).toBe('01:10(3分前) ・ 配信1:40:00');
  });

  it('会場: 広告に気づいた時刻', () => {
    const note = adObservationNote({ firstAt: START, firstTotal: 500, lastAt: MID, lastDelta: 300, lastTotal: 800, n: 1 }, MID + 2 * MIN);
    expect(note).toContain('初めて検知 23:30(');
    expect(note).toContain('最後に増えたのを検知 00:05(2分前)');
  });

  it('コメビュ: コメントの時刻', () => {
    expect(formatComeviewTime(START)).toBe('23:30:00');
    expect(formatComeviewTime(MID)).toBe('00:05:09');
    expect(formatComeviewTime(END)).toBe('01:10:00');
  });

  it('ギフトの一覧: 配信中に受信したギフトの時刻', () => {
    expect(ledgerWithEvent(START).rows[0].timeLabel).toBe('23:30:00');
    expect(ledgerWithEvent(MID).rows[0].timeLabel).toBe('00:05:09');
  });

  it('横の欄: 記録の開始', () => {
    const since = panelExtraChips('tiktok', { support: tallySupportItems([{ kind: 'text', recordedAt: MID }]) })
      .find((c) => c.key === 'countSince');
    expect(since.text).toBe('0:05〜');
    expect(since.title).toContain('12月23日 0:05 にこのPCで記録を始めました');
  });

  it('横の欄: 話した内容の時刻', () => {
    expect(speechLineClock(START)).toBe('23:30:00');
    expect(speechLineClock(END)).toBe('01:10:00');
  });
});

describe('日本時間の PC では直す前と同じ文字 (TZ=Asia/Tokyo)', () => {
  beforeEach(() => {
    process.env.TZ = 'Asia/Tokyo';
  });

  const p2 = (/** @type {number} */ n) => String(n).padStart(2, '0');
  /** 2024〜2027 年の、年・月・日・時の変わり目をまたぐ点 */
  const samples = [];
  for (let y = 2024; y <= 2027; y++) {
    for (const [mo, d, h, mi, s] of [[0, 1, 0, 0, 0], [1, 29, 23, 59, 59], [2, 31, 9, 0, 1], [5, 30, 12, 34, 56], [11, 31, 23, 30, 0], [6, 15, 1, 5, 9]]) {
      samples.push(new Date(y, mo, d, h, mi, s).getTime());
    }
  }
  for (let k = 0; k < 48; k++) samples.push(START + k * 37 * MIN + k * 1_013);

  it('同じ文字(会場のギフト・広告・コメビュ・ギフト一覧・記録の開始・話した内容)', () => {
    for (const ms of samples) {
      const d = new Date(ms);
      const hm = `${p2(d.getHours())}:${p2(d.getMinutes())}`;
      const hms = `${hm}:${p2(d.getSeconds())}`;
      expect(giftThrowWhenLabel({ time: '', at: ms }, ms + 5 * MIN)).toBe(`${hm}(5分前)`);
      expect(adObservationNote({ firstAt: ms, firstTotal: 1, lastAt: 0, lastDelta: 0, lastTotal: 1, n: 0 }, ms + 3 * 86_400_000))
        .toContain(`初めて検知 ${hm}・`);
      expect(formatComeviewTime(ms)).toBe(hms);
      expect(speechLineClock(ms)).toBe(hms);
      expect(ledgerWithEvent(ms).rows[0].timeLabel)
        .toBe(d.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      const since = panelExtraChips('tiktok', { support: tallySupportItems([{ kind: 'text', recordedAt: ms }]) })
        .find((c) => c.key === 'countSince');
      const oldHm = `${d.getHours()}:${p2(d.getMinutes())}`;
      expect(since.text).toBe(`${oldHm}〜`);
      expect(since.title).toContain(`${d.getMonth() + 1}月${d.getDate()}日 ${oldHm} に`);
    }
  });

  it('時刻が無いときも同じ(空・「—」)', () => {
    expect(giftThrowWhenLabel({ time: '—', at: 0 }, START)).toBe('');
    expect(formatComeviewTime(0)).toBe('');
    expect(formatComeviewTime(null)).toBe('');
    expect(ledgerWithEvent(0).rows[0].timeLabel).toBe('—');
  });
});
