import { describe, expect, it } from 'vitest';
import { addSupportTallyRow, createSupportTally, tallySupportItems } from './platformMetrics.js';

/** いろいろなサービス・種類の行を混ぜた記録(順番も答えに効く丸めがあるので、足す順は同じにする) */
function mixedRows() {
  const rows = [];
  for (let i = 0; i < 400; i += 1) {
    const m = i % 13;
    if (m === 0) rows.push({ kind: 'superchat', amount: 120.5 + i, currency: 'JPY', recordedAt: 1000 + i });
    else if (m === 1) rows.push({ kind: 'sticker', amount: 90, currency: 'usd', recordedAt: 1000 + i });
    else if (m === 2) rows.push({ kind: 'membership', subTier: i % 2 ? 'Tier 2' : 'Prime', recordedAt: 1000 + i });
    else if (m === 3) rows.push({ kind: 'membership_gift', giftCount: 5, subTier: '1000', recordedAt: 1000 + i });
    else if (m === 4) rows.push({ kind: 'superchat', amount: 3, currency: 'SRPT', giftCount: 2, channelId: 'sr:1' });
    else if (m === 5) rows.push({ kind: 'superchat', amount: 4, currency: 'WWITEM', channelId: 'ww:1' });
    else if (m === 6) rows.push({ kind: 'text', giftName: 'バラ', channelId: 'tt:abc', ytPlatform: 'tiktok' });
    else if (m === 7) rows.push({ kind: 'text', giftName: 'ハート', channelId: 'mx:9' });
    else if (m === 8) rows.push({ kind: 'tw_raid', amount: 30 });
    else if (m === 9) rows.push({ kind: 'kk_host', amount: 12 });
    else if (m === 10) rows.push({ kind: 'yt_gift', recordedAt: 50 + i });
    else if (m === 11) rows.push({ kind: 'follow' });
    else rows.push({ kind: 'text', text: `こんにちは ${i}`, channelId: `UC${i}` });
  }
  rows.push(null, 'x', { kind: 'mx_fan' }, { kind: 'superchat', amount: 1000, currency: 'TCSCORE', channelId: 'tc:z', giftName: 'お茶' });
  return rows;
}

describe('応援の集計を届いた分だけ足す(2026-12-05・遅い PC で会場が重い件)', () => {
  it('全部まとめて数えた答えと、途中から足していった答えが同じ', () => {
    const rows = mixedRows();
    const whole = tallySupportItems(rows);
    for (const cut of [0, 1, 57, 200, rows.length]) {
      const t = tallySupportItems(rows.slice(0, cut));
      for (const r of rows.slice(cut)) addSupportTallyRow(t, r);
      expect(t).toEqual(whole);
    }
  });

  it('空の入れ物に1行ずつ足しても同じ', () => {
    const rows = mixedRows();
    const t = createSupportTally();
    for (const r of rows) addSupportTallyRow(t, r);
    expect(t).toEqual(tallySupportItems(rows));
  });
});
