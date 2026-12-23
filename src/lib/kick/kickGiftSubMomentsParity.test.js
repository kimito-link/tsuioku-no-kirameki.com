// Kick のギフトサブを、マーケ分析の「KICKs とサブスクの時刻」でも加入と分けて件数つきで書く。
//   前はまとめ贈り(5件)の行も「HH:MM サブスク（記録）」と、ふつうのサブスクと同じ言葉だった。
//   YouTube の「メンバーギフト 10件（記録）」(twGiftSubMarketingParity.test.js)と同じ書き方にする。
// ギフトサブの単位: 数は贈ったサブスクの数(5人へのまとめ贈り=5)。横の欄のチップは「人」、マーケは「件」だったので、
//   メンバーギフト・マーケと同じ「件」にそろえる。
// 実際の道筋: 保存層の行 → exportCommentsFromStoredRows → aggregateMarketingReport → buildMarketingDashboardHtml
//   / 横の欄: tallySupportItems → panelExtraChips
import { describe, it, expect } from 'vitest';
import { aggregateMarketingReport } from '../marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../marketingChartsHtml.js';
import { exportCommentsFromStoredRows } from '../youtube/exportStoredComments.js';
import { tallySupportItems, panelExtraChips } from '../platform/platformMetrics.js';

const T0 = Date.parse('2026-12-16T11:00:00Z');
const LV = { kick: 'kk.rinkch.981429131600', twitch: 'tw.rinkch.981429131600' };

/** 保存層の行の形。会話の行 + 応援の行 */
function stored(/** @type {any[]} */ support, /** @type {'kick' | 'twitch'} */ platform) {
  const p = platform === 'kick' ? 'kk' : 'tw';
  const rows = [];
  for (let i = 0; i < 30; i += 1) {
    rows.push({ id: `c${i}`, channelId: `${p}:${100 + (i % 3)}`, name: `v${i % 3}`, text: ['こんばんは', 'www', 'がんばれ'][i % 3], kind: 'text', platform, recordedAt: T0 + i * 20_000 });
  }
  support.forEach((s, j) => rows.push({ id: `s${j}`, channelId: `${p}:${900 + j}`, name: `g${j}`, platform, recordedAt: T0 + (2 + j) * 60_000, ...s }));
  return rows;
}

/** @param {any[]} rows @param {'kick' | 'twitch'} platform */
async function marketingHtml(rows, platform) {
  const comments = await exportCommentsFromStoredRows(rows, LV[platform]);
  return buildMarketingDashboardHtml(aggregateMarketingReport(comments, LV[platform]), { platform, commentsForAnalytics: comments, programStartAtMs: T0 });
}

/** @param {string} html @param {string} id */
function section(html, id) {
  const start = html.indexOf(`id="${id}"`);
  return start < 0 ? '' : html.slice(start, html.indexOf('</section>', start));
}

/** @param {string} html */
function giftCard(html) {
  const m = section(html, 'mkt-platform-dedicated').match(/mkt-kpi__val">([^<]*)<\/span><span class="mkt-kpi__label">ギフトサブ<\/span>/);
  return m ? m[1] : null;
}

/** @param {any[]} rows @param {'kick' | 'twitch'} platform */
function panelGift(rows, platform) {
  const support = { ...tallySupportItems(rows), ready: true };
  const c = panelExtraChips(platform, { support }).find((x) => x.key === 'gifts');
  return c ? `${c.text}${c.unit || ''}` : null;
}

const KK_BUNDLE5 = { kind: 'membership_gift', giftCount: 5, text: 'ギフトサブを5件贈りました' };
const KK_SUB = { kind: 'membership', subMonths: 1, text: 'サブスク' };

describe('Kick「KICKs とサブスクの時刻」: ギフトサブを加入と分けて件数つきで書く', () => {
  // ふつうのサブスク(1か月目)は「HH:MM 新しいサブスク（記録）」(Twitch と同じ言葉・kickSubEventParity.test.js)
  it('5件のまとめ贈りは「HH:MM ギフトサブ 5件（記録）」、ふつうのサブスクは「HH:MM 新しいサブスク（記録）」', async () => {
    const sec = section(await marketingHtml(stored([KK_BUNDLE5, KK_SUB], 'kick'), 'kick'), 'mkt-streamer-moments');
    expect(sec).toContain('KICKs とサブスクの時刻');
    expect(sec).toMatch(/\d{2}:\d{2} ギフトサブ 5件（記録）/);
    expect(sec.match(/\d{2}:\d{2} 新しいサブスク（記録）/g) || []).toHaveLength(1);
  });

  it('件数の無い以前の行は「ギフトサブ 1件（記録）」(横の欄と同じく1件)', async () => {
    const sec = section(await marketingHtml(stored([{ kind: 'membership_gift', text: 'ギフトサブを贈りました' }], 'kick'), 'kick'), 'mkt-streamer-moments');
    expect(sec).toMatch(/\d{2}:\d{2} ギフトサブ 1件（記録）/);
    expect(sec).not.toContain('サブスク（記録）');
  });
});

describe('ギフトサブの単位: 横の欄のチップとマーケのカードを同じ「件」にする', () => {
  it('Kick: 5件のまとめ贈り → 横の欄「5件」・マーケ「5件」', async () => {
    const rows = stored([KK_BUNDLE5, KK_SUB], 'kick');
    expect(panelGift(rows, 'kick')).toBe('5件');
    expect(giftCard(await marketingHtml(rows, 'kick'))).toBe(panelGift(rows, 'kick'));
  });

  it('Twitch: 5人へのまとめ贈り(受け取った人の行つき) → 横の欄「5件」・マーケ「5件」', async () => {
    const rows = stored([
      { kind: 'membership_gift', giftCount: 5, subTier: 'Tier 1', text: 'ギフトサブを5件贈りました' },
      ...Array.from({ length: 5 }, (_, i) => ({ kind: 'membership_gift', giftCount: 0, giftPartOf: 'cg1', subTier: 'Tier 1', text: `r${i}さんにギフトサブを贈りました` })),
    ], 'twitch');
    expect(panelGift(rows, 'twitch')).toBe('5件');
    expect(giftCard(await marketingHtml(rows, 'twitch'))).toBe(panelGift(rows, 'twitch'));
  });

  it('サブスクのチップは今まで通り「人」', () => {
    const rows = stored([KK_SUB], 'kick');
    const support = { ...tallySupportItems(rows), ready: true };
    expect(panelExtraChips('kick', { support }).find((x) => x.key === 'subs')).toMatchObject({ text: '1', unit: '人' });
  });
});
