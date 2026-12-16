// Twitch のギフトサブを、マーケ分析の「この配信の記録」でも横の欄と同じ数(贈ったサブスクの数)で出す。
//   まとめ贈り(submysterygift)の後には受け取った人ごとの行(giftPartOf 付き・giftCount 0)が続く(twIrcParse.js)。
//   前はマーケだけその内訳の行も1件ずつ数え、5人へのまとめ贈りが「ギフトサブ 6件」「贈った件数（記録）5件」になっていた
//   (横の欄は「ギフトサブ 5人」)。
// YouTube の「スーパーチャットとメンバーの時刻」は、メンバーシップギフトを「メンバー（記録）」と書いていたので、
//   「メンバーギフト N件（記録）」と分ける。
import { describe, it, expect } from 'vitest';
import { aggregateMarketingReport } from '../marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../marketingChartsHtml.js';
import { exportCommentsFromStoredRows } from '../youtube/exportStoredComments.js';
import { tallySupportItems, panelExtraChips } from '../platform/platformMetrics.js';

const T0 = Date.parse('2026-12-16T11:00:00Z');
const LV = 'tw.rinkch.981429131600';

/** 保存層の行の形(Twitch)。会話の行 + 応援の行 */
function stored(/** @type {any[]} */ support, platform = 'twitch') {
  const rows = [];
  for (let i = 0; i < 30; i += 1) {
    rows.push({ id: `c${i}`, channelId: `tw:${100 + (i % 3)}`, name: `v${i % 3}`, text: ['こんばんは', 'www', 'がんばれ'][i % 3], kind: 'text', platform, recordedAt: T0 + i * 20_000 });
  }
  support.forEach((s, j) => rows.push({ id: `s${j}`, channelId: `tw:${900 + j}`, name: `g${j}`, platform, recordedAt: T0 + (2 + j) * 60_000, ...s }));
  return rows;
}

/** 5人へのまとめ贈り + 受け取った人ごとの5行(giftPartOf) */
function bundleWithRecipients(/** @type {string} */ id, /** @type {number} */ n) {
  const out = [{ kind: 'membership_gift', giftCount: n, subTier: 'Tier 1', text: `ギフトサブを${n}件贈りました` }];
  for (let i = 0; i < n; i += 1) {
    out.push({ kind: 'membership_gift', giftCount: 0, giftPartOf: id, subTier: 'Tier 1', text: `r${i}さんにギフトサブを贈りました` });
  }
  return out;
}
const SINGLE = { kind: 'membership_gift', giftCount: 1, subTier: 'Tier 1', text: 'r9さんにギフトサブを贈りました' };
/** 受け取った人の行を取りこぼしたまとめ贈り */
const BUNDLE_ONLY = { kind: 'membership_gift', giftCount: 3, subTier: 'Tier 1', text: 'ギフトサブを3件贈りました' };

/** 横の欄と同じ: 保存層の行を数えて、Twitch のチップにする */
function sidePanelChip(/** @type {any[]} */ rows) {
  const support = { ...tallySupportItems(rows), ready: true };
  return panelExtraChips('twitch', { support }).find((c) => c.key === 'gifts') || null;
}

/** マーケ分析と同じ: 書き出しの行 → マーケHTML 全体 */
async function marketingHtml(/** @type {any[]} */ rows, platform = 'twitch') {
  const comments = await exportCommentsFromStoredRows(rows, LV);
  return buildMarketingDashboardHtml(aggregateMarketingReport(comments, LV), { platform, commentsForAnalytics: comments, programStartAtMs: T0 });
}

/** @param {string} html */
function dedicated(html) {
  const start = html.indexOf('id="mkt-platform-dedicated"');
  return start < 0 ? '' : html.slice(start, html.indexOf('</section>', start));
}

/** @param {string} html @param {string} label */
function cardValue(html, label) {
  const m = dedicated(html).match(new RegExp(`mkt-kpi__val">([^<]*)</span><span class="mkt-kpi__label">${label}</span>`));
  return m ? m[1] : null;
}

describe('Twitch ギフトサブ: 横の欄とマーケ分析で同じ数(贈ったサブスクの数)', () => {
  it('5人へのまとめ贈り + 受け取った5行 → どちらも 5', async () => {
    const rows = stored(bundleWithRecipients('cg1', 5));
    const panel = sidePanelChip(rows);
    expect(panel).toMatchObject({ label: 'ギフトサブ', text: '5' });
    const html = await marketingHtml(rows);
    expect(cardValue(html, 'ギフトサブ')).toBe('5件');
    // 同じ数を別の言葉で2枚出さない
    expect(dedicated(html)).not.toContain('贈った件数（記録）');
  });

  it('[5人へのまとめ贈り(内訳あり), 1人への贈り, 内訳を取りこぼした3人へのまとめ贈り] → どちらも 9', async () => {
    const rows = stored([...bundleWithRecipients('cg1', 5), SINGLE, BUNDLE_ONLY]);
    const panel = sidePanelChip(rows);
    expect(panel?.text).toBe('9');
    const html = await marketingHtml(rows);
    expect(cardValue(html, 'ギフトサブ')).toBe(`${panel?.text}件`);
    expect(dedicated(html)).not.toContain('贈った件数（記録）');
  });

  it('1人ずつのまとめ贈り2回(内訳あり) → どちらも 2', async () => {
    const rows = stored([...bundleWithRecipients('cg1', 1), ...bundleWithRecipients('cg2', 1)]);
    expect(sidePanelChip(rows)?.text).toBe('2');
    expect(cardValue(await marketingHtml(rows), 'ギフトサブ')).toBe('2件');
  });

  it('Kick: 件数の無い以前の行も 1件(横の欄と同じ)', async () => {
    const rows = stored([{ kind: 'membership_gift', text: 'ギフトサブを贈りました' }, { kind: 'membership_gift', giftCount: 4, text: 'ギフトサブを4件贈りました' }], 'kick')
      .map((r) => ({ ...r, channelId: String(r.channelId).replace('tw:', 'kk:') }));
    const support = { ...tallySupportItems(rows), ready: true };
    const panel = panelExtraChips('kick', { support }).find((c) => c.key === 'gifts');
    expect(panel?.text).toBe('5');
    expect(cardValue(await marketingHtml(rows, 'kick'), 'ギフトサブ')).toBe('5件');
  });
});

describe('YouTube「スーパーチャットとメンバーの時刻」: メンバーギフトを加入と分ける', () => {
  it('10件まとめて贈った行は「メンバーギフト 10件（記録）」、加入は「メンバー（記録）」', async () => {
    const yt = [
      { kind: 'membership_gift', giftCount: 10, text: '10 件の「りんくちゃんねる」のメンバーシップ ギフトを贈りました' },
      { kind: 'membership', text: 'メンバーになりました' },
    ];
    const rows = stored(yt, 'youtube').map((r, i) => ({ ...r, channelId: `UC${String(i).padEnd(22, 'x')}` }));
    const comments = await exportCommentsFromStoredRows(rows, 'lv981429131600');
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, 'lv981429131600'), { platform: 'youtube', commentsForAnalytics: comments, programStartAtMs: T0 });
    const start = html.indexOf('id="mkt-streamer-moments"');
    expect(start).toBeGreaterThan(-1);
    const sec = html.slice(start, html.indexOf('</section>', start));
    expect(sec).toContain('スーパーチャットとメンバーの時刻');
    expect(sec).toMatch(/\d{2}:\d{2} メンバーギフト 10件（記録）/);
    expect(sec.match(/メンバー（記録）/g) || []).toHaveLength(1);
  });
});
