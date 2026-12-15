import { describe, expect, it } from 'vitest';
import {
  formatKokenGiftStreamTimeLabel
} from './kokenGiftHistoryApi.js';

describe('配信開始時刻が無いギフト履歴の時刻', () => {
  it('開始時刻が無いときは、epoch 秒を経過時間として出さず「—」にする', () => {
    const { timeLabel } = formatKokenGiftStreamTimeLabel(1780320114, undefined);
    expect(timeLabel).toBe('—');
  });

  it('開始時刻が 0 や null でも同じ', () => {
    expect(formatKokenGiftStreamTimeLabel(1780320114, 0).timeLabel).toBe('—');
    expect(formatKokenGiftStreamTimeLabel(1780320114, null).timeLabel).toBe('—');
  });

  it('開始時刻が無くても、新しいものが上に来る並び順は保つ', () => {
    const a = formatKokenGiftStreamTimeLabel(1780320114, undefined);
    const b = formatKokenGiftStreamTimeLabel(1780320200, undefined);
    expect(b.sortKey).toBeGreaterThan(a.sortKey);
  });

  it('開始時刻があるときは、これまでどおり経過時間を出す', () => {
    expect(formatKokenGiftStreamTimeLabel(1780313433 + 3725, 1780313433).timeLabel).toBe('1:02:05');
  });
});
