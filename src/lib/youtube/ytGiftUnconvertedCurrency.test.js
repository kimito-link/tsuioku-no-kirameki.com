// 円に直せない通貨(₫ の VND など)のスーパーチャットを、円の pt に数のまま足さない。
//   ytGiftToNico.js の pt は「円にしたおよその額」。ECB 基準為替にも目安の表にも無い通貨を数のまま pt にすると、
//   ₫50,000(約300円)が 50,000 pt になり、¥10,000 の人より上に並び、ギフトの合計も 60,000円 になっていた。
//   行は本物の返事の形(get_live_chat_replay の liveChatPaidMessageRenderer)を ytReplayItemToRecord で読み、
//   ytNicoShim.js がニコ生形の行に直すときと同じ項目(ytKind・ytAmount・ytCurrency)で渡す。
import { describe, it, expect } from 'vitest';
import { buildYtGiftBags, ytAmountToPoints } from '../../../extension-youtube/src/ytGiftToNico.js';
import { ytReplayItemToRecord } from './ytReplayChatJson.js';
import { estimateYoutubeSpendFromComments, jpyPerCurrencyUnit } from '../estimatedViewerSpend.js';
import { aggregateGiftSubAppHistoryBySender } from '../kokenGiftHistoryApi.js';
import { buildZeroPtSenderLabels } from './ytZeroPtGiftLabel.js';
import { aggregateMarketingReport } from '../marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../marketingChartsHtml.js';

const T = Date.parse('2026-12-20T12:00:00.000Z');

/**
 * @param {string} id
 * @param {string} name
 * @param {string} amountText
 * @param {number} atMs
 */
function paidItem(id, name, amountText, atMs) {
  return {
    liveChatPaidMessageRenderer: {
      id,
      authorName: { simpleText: name },
      authorExternalChannelId: `UC${id.padEnd(22, 'x')}`,
      purchaseAmountText: { simpleText: amountText },
      message: { runs: [{ text: '応援しています' }] },
      timestampUsec: String(atMs * 1000),
    },
  };
}

/**
 * ytNicoShim.js の行の形(使う項目だけ)。
 * @param {any} rec
 * @param {string} userId
 */
function shimRow(rec, userId) {
  return {
    id: rec.id,
    liveId: 'lv900000000001',
    text: rec.text,
    userId,
    nickname: rec.name,
    name: rec.name,
    avatarUrl: rec.iconUrl,
    capturedAt: rec.postedAtMs,
    ytPostedAt: rec.postedAtMs,
    ytKind: rec.kind,
    ytAmount: Number(rec.amount || 0),
    ytCurrency: String(rec.currency || ''),
  };
}

const yenRec = ytReplayItemToRecord(paidItem('Y1', '@yen_fan', '￥10,000', T));
const vndRec = ytReplayItemToRecord(paidItem('V1', '@vnd_fan', '₫50,000', T + 60_000));
const rows = [shimRow(yenRec, '8000000001'), shimRow(vndRec, '8000000002')];

describe('円に直せない通貨のスーパーチャット(ytGiftToNico)', () => {
  it('前提: ₫ は VND と読め、VND は ECB 基準為替に無い', () => {
    expect(vndRec).toMatchObject({ kind: 'superchat', amount: 50000, currency: 'VND' });
    expect(jpyPerCurrencyUnit('VND')).toBeNull();
  });

  it('VND は円の pt に入れない(0 pt)。円の通貨・数の単位は今まで通り', () => {
    expect(ytAmountToPoints(50000, 'VND')).toBe(0);
    expect(ytAmountToPoints(10000, 'JPY')).toBe(10000);
    expect(ytAmountToPoints(100, 'TWD')).toBe(470);
    expect(ytAmountToPoints(100, 'BITS')).toBe(100);
  });

  it('ギフト貢献度は ¥10,000 の人が上。合計は推定(視聴者の購入額)と同じ円になる', () => {
    const g = buildYtGiftBags(rows, 'lv900000000001', { startedAt: T - 60_000, now: T + 600_000 });
    expect(g.koken?.rows.map((r) => [r.name, r.contribution])).toEqual([
      ['@yen_fan', 10000],
      ['@vnd_fan', 0],
    ]);
    expect(g.totalPoints).toBe(10000);
    expect(g.totalPoints).toBe(estimateYoutubeSpendFromComments(rows)?.jpy);
    // カードには元の金額が残る(何を送ったかは分かる)
    expect(g.giftEvents.map((e) => e.itemName)).toEqual(['スーパーチャット ￥10,000', 'スーパーチャット ₫50,000']);
    expect(g.throws?.find((u) => u.nickname === '@vnd_fan')?.throwCount).toBe(1);
  });

  it('ギフト履歴の送り主の並びも ¥10,000 の人が先頭で、合計に VND の数が入らない', () => {
    const g = buildYtGiftBags(rows, 'lv900000000001', { startedAt: T - 60_000, now: T + 600_000 });
    const agg = aggregateGiftSubAppHistoryBySender(g.subApp);
    expect(agg?.rooms[0]).toMatchObject({ nickname: '@yen_fan', count: 10000 });
    expect(agg?.pointsSumAll).toBe(10000);
    // 円に直せない通貨だけの人も、0 pt のまま後ろに並ぶ(送り主から消えない)
    expect(agg?.rooms.map((r) => [r.nickname, r.count])).toEqual([['@yen_fan', 10000], ['@vnd_fan', 0]]);
    const vndOnly = buildYtGiftBags([rows[1]], 'lv900000000001', { now: T + 600_000 });
    expect(aggregateGiftSubAppHistoryBySender(vndOnly.subApp)?.rooms.map((r) => r.nickname)).toEqual(['@vnd_fan']);
    expect(buildZeroPtSenderLabels(g.subApp?.history ?? []).get('@vnd_fan')?.label).toBe('スーパーチャット ₫50,000');
  });

  it('マーケ分析「応援者とギフト」: ギフト合計は 10,000円 で、#1 は ¥10,000 の人', () => {
    const g = buildYtGiftBags(rows, 'lv900000000001', { startedAt: T - 60_000, now: T + 600_000 });
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(rows, 'lv900000000001'), {
      platform: 'youtube',
      contentKind: 'live',
      commentsForAnalytics: rows,
      giftSubAppHistory: g.subApp,
      giftEvents: g.giftEvents,
    });
    const start = html.indexOf('id="mkt-supporters-gifts"');
    const section = html.slice(start, html.indexOf('</section>', start));
    const text = section.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(text).toContain('ギフト合計 10,000円');
    expect(text).not.toContain('60,000円');
    expect(text).not.toContain('50,000円');
    const first = section.indexOf('data-sg="0"');
    expect(section.slice(first, section.indexOf('</summary>', first))).toContain('@yen_fan');
  });
});
