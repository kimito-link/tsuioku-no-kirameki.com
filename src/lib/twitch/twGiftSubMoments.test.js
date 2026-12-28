// Twitch のギフトサブを、マーケ分析の「Bits・サブスク・レイドの時刻」にも出す。
//   前は Twitch の時刻の列が加入の行(membership)しか見ておらず、ギフトサブ(membership_gift)は
//   何件まとめて贈られても1行も出なかった(Kick「KICKs とサブスクの時刻」・YouTube「メンバーギフト」は出る)。
//   書き方は Kick と同じ「HH:MM ギフトサブ 5件（記録）」。まとめ贈りの内訳の行(giftPartOf)は親の行が件数を持つので出さない。
// 実際の道筋: 保存層の行 → exportCommentsFromStoredRows → aggregateMarketingReport → buildMarketingDashboardHtml
import { describe, it, expect } from 'vitest';
import { aggregateMarketingReport } from '../marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../marketingChartsHtml.js';
import { exportCommentsFromStoredRows } from '../youtube/exportStoredComments.js';

const T0 = Date.parse('2026-12-16T11:00:00Z');
const LV = 'tw.rinkch.981429131600';

/** 保存層の行の形(Twitch)。会話の行 + 応援の行 */
function stored(/** @type {any[]} */ support) {
  const rows = [];
  for (let i = 0; i < 30; i += 1) {
    rows.push({ id: `c${i}`, channelId: `tw:${100 + (i % 3)}`, name: `v${i % 3}`, text: ['こんばんは', 'www', 'がんばれ'][i % 3], kind: 'text', platform: 'twitch', recordedAt: T0 + i * 20_000 });
  }
  support.forEach((s, j) => rows.push({ id: `s${j}`, channelId: `tw:${900 + j}`, name: `g${j}`, platform: 'twitch', recordedAt: T0 + (2 + j) * 60_000, ...s }));
  return rows;
}

/** @param {any[]} rows */
async function momentsSection(rows) {
  const comments = await exportCommentsFromStoredRows(rows, LV);
  const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, LV), { platform: 'twitch', commentsForAnalytics: comments, programStartAtMs: T0 });
  const start = html.indexOf('id="mkt-streamer-moments"');
  return start < 0 ? '' : html.slice(start, html.indexOf('</section>', start));
}

const BUNDLE5 = { kind: 'membership_gift', giftCount: 5, subTier: 'Tier 1', text: 'ギフトサブを5件贈りました' };
const SUB = { kind: 'membership', subEvent: 'sub', subMonths: 1, subTier: 'Tier 1', text: 'サブスク' };

describe('Twitch「Bits・サブスク・レイドの時刻」: ギフトサブも件数つきで出す', () => {
  it('5件のまとめ贈りは「HH:MM ギフトサブ 5件（記録）」、ふつうのサブスクは「HH:MM 新しいサブスク（記録）」', async () => {
    const sec = await momentsSection(stored([BUNDLE5, SUB]));
    expect(sec).toContain('Bits・サブスク・レイドの時刻');
    expect(sec).toMatch(/\d{2}:\d{2} ギフトサブ 5件（記録）/);
    expect(sec.match(/\d{2}:\d{2} 新しいサブスク（記録）/g) || []).toHaveLength(1);
  });

  it('ギフトサブだけの配信でも章が出る', async () => {
    const sec = await momentsSection(stored([{ kind: 'membership_gift', giftCount: 1, subTier: 'Tier 1', text: 'r9さんにギフトサブを贈りました' }]));
    expect(sec).toMatch(/\d{2}:\d{2} ギフトサブ 1件（記録）/);
  });

  it('まとめ贈りの内訳の行(giftPartOf)は1行ずつ出さない', async () => {
    const recipients = Array.from({ length: 5 }, (_, i) => ({ kind: 'membership_gift', giftCount: 0, giftPartOf: 'cg1', subTier: 'Tier 1', text: `r${i}さんにギフトサブを贈りました` }));
    const sec = await momentsSection(stored([BUNDLE5, ...recipients]));
    expect(sec.match(/ギフトサブ/g) || []).toHaveLength(1);
    expect(sec).toMatch(/\d{2}:\d{2} ギフトサブ 5件（記録）/);
    expect(sec).not.toContain('ほかに');
  });
});
