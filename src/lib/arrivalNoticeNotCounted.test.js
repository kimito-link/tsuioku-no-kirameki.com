// 来場のお知らせを「コメント」「コメントした人」に数えない(2026-12-23 会社PC の本物の配信で見つけた)。
//   lv352069392: コメント 483・来場のお知らせ 210 のとき、メディアキットの累計が 693、
//   視聴維持率の章が「来場 209人のうち 116.75%」(コメントした 34人 + お知らせ 210行)と出た。
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createCommentEntry } from './commentRecord.js';
import { buildOperatorReportModel } from './marketingOperatorReport.js';
import { aggregateMarketingReport } from './marketingAggregate.js';
import { buildMarketingDashboardHtml } from './marketingChartsHtml.js';
import { buildMediaKitStats } from './mediaKitStats.js';
import { buildMediaKitDocument } from './mediaKitExport.js';

const NOW = Date.UTC(2026, 11, 23, 0, 0, 0);
const T0 = NOW - 3_600_000;
const LV = 'lv352069392';

const comments = Array.from({ length: 12 }, (_, i) =>
  createCommentEntry({ liveId: LV, commentNo: String(i + 1), text: `コメント${i}`, userId: `a:user${i % 3}`, capturedAt: T0 + i * 60_000 }));
const notices = Array.from({ length: 20 }, (_, i) =>
  createCommentEntry({ liveId: LV, commentNo: '', text: `「ゲーム${i}」が好きな1人が来場しました`, capturedAt: T0 + i * 30_000 }));
const rows = [...comments, ...notices];

const sample = (over) => ({ liveId: LV, capturedAt: T0, commentStorageCount: rows.length, uniqueKnownCommenters: 3, ...over });
const kitComments = (input) => buildMediaKitStats({ nowMs: NOW, windowsDays: [30], ...input }).windows[0].comments;

describe('来場のお知らせはコメントにもコメントした人にも数えない', () => {
  it('マーケのコメントした人(視聴維持率の章の割合の分子)', () => {
    const m = buildOperatorReportModel({ liveId: LV, platformId: 'niconico', comments: rows, visitorCount: 20 });
    expect(m.commenterCount).toBe(3);
    expect(m.commentShareSub).toBe('来場 20人のうち 15%');
  });

  it('マーケ分析の過去との比較と応援者の表(お知らせだけの「匿名応援」を作らない)', () => {
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(rows, LV), {
      commentsForAnalytics: rows,
      pastBroadcasts: [{ liveId: 'lv352069000', comments: rows.map((c) => ({ ...c, liveId: 'lv352069000' })) }]
    });
    expect(html).toContain(`${LV}: 12コメント`);
    expect(html).toContain('lv352069000: 12コメント');
    expect(html).not.toMatch(/\b32コメント/);
    expect(html).not.toMatch(/匿名応援[\s\S]{0,600}?class="mkt-num">32</);
    const table = html.slice(html.indexOf('id="mkt-supporter-chikuran"'));
    expect(table.slice(0, table.indexOf('</section>'))).toMatch(/data-label="コメント" class="mkt-num">12</);
  });

  it('メディアキットのコメント累計は、保存件数でなく視聴者のコメント数', () => {
    expect(kitComments({ summaryRows: [sample({ viewerCommentCount: 12 })] })).toBe(12);
  });

  it('書き出すときに数え直せた配信は、記録の行(最大1分古い・配信者本人を含むことがある)でなくその値を出す', () => {
    expect(kitComments({ summaryRows: [sample({ viewerCommentCount: 574 })], viewerCommentCountByLive: { [LV]: 601 } })).toBe(601);
    expect(kitComments({ summaryRows: [sample({ viewerCommentCount: 574 })], viewerCommentCountByLive: { [LV]: 570 } })).toBe(570);
  });

  it('視聴者のコメント数を持たない古い行は、読めた配信のコメントを数え直す。読めなければ保存件数', () => {
    expect(kitComments({ summaryRows: [sample({})], viewerCommentCountByLive: { [LV]: 12 } })).toBe(12);
    expect(kitComments({ summaryRows: [sample({})] })).toBe(32);
  });

  it('メディアキットの書き出しは、古い行だけの配信でもコメントを数え直した値を出す', async () => {
    const out = (readAllCommentsForLive) => buildMediaKitDocument({
      nowMs: NOW,
      openDb: async () => /** @type {any} */ ({ close() {} }),
      listLiveIds: async () => [LV],
      listSummaryForLive: async () => /** @type {any} */ ([sample({ commentStorageCount: 7032 })]),
      storageGet: async () => ({}),
      readAllCommentsForLive,
      withTimeout: async (p) => p,
      resolveProfileMap: async () => ({})
    });
    expect((await out(async () => [])).html).toContain('7,032');
    expect((await out(async () => rows)).html).not.toContain('7,032');
  });

  it('一部しか読めなかった配信は、控えた視聴者のコメント数より減らさない。全部読めたら数え直した値', async () => {
    const out = (/** @type {number} */ commentStorageCount) => buildMediaKitDocument({
      nowMs: NOW,
      openDb: async () => /** @type {any} */ ({ close() {} }),
      listLiveIds: async () => [LV],
      listSummaryForLive: async () => /** @type {any} */ ([sample({ commentStorageCount, viewerCommentCount: 6543 })]),
      storageGet: async () => ({}),
      readAllCommentsForLive: async () => rows,
      withTimeout: async (p) => p,
      resolveProfileMap: async () => ({})
    });
    expect((await out(7032)).html).toContain('6,543');
    expect((await out(rows.length)).html).not.toContain('6,543');
  });
});

describe('記録に残す来場は、開いた時の値のまま止まらない', () => {
  const src = readFileSync(new URL('../extension/content-entry.js', import.meta.url), 'utf8');
  it('視聴スナップショットとパネルの要約が、番組統計メニューのいまの来場と大きい方を取る', () => {
    expect(src.split('resolveSnapshotVisitorCount({ viewerCountFromDom }, lastOfficialEventDomBundle?.programStats)')).toHaveLength(3);
  });
});
