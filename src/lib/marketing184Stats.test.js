import { describe, it, expect } from 'vitest';
import { aggregateMarketingReport } from './marketingAggregate.js';
import { createCommentEntry } from './commentRecord.js';
import { buildMarketingDashboardHtml } from './marketingChartsHtml.js';

const BASE = Date.now() - 600_000;

/**
 * 保存される実際の形(createCommentEntry)で行を作る。is184 は true のときだけ保存され、false は残らない。
 * @param {number} no
 * @param {string|null} userId
 * @param {{ is184?: boolean }} [extra]
 */
function row(no, userId, extra = {}) {
  return createCommentEntry({
    liveId: 'lv1',
    commentNo: String(no),
    text: `コメント${no}`,
    userId,
    capturedAt: BASE + no * 1000,
    ...extra
  });
}

describe('マーケ「コメント本文・属性の傾向」の 184 割合(保存の形のまま数える)', () => {
  it('前提: is184 は true のときだけ保存され、false の行には is184 が無い', () => {
    expect(row(1, 'a:AbCdEfGhIjKlMnOp', { is184: true }).is184).toBe(true);
    expect('is184' in row(2, '123', { is184: false })).toBe(false);
  });

  it('★a: の匿名 1 件と数値 ID 2 件 → 184 は 1/3 件(33.3%)。100% にならない', () => {
    const comments = [
      row(1, 'a:AbCdEfGhIjKlMnOp', { is184: true }),
      row(2, '123'),
      row(3, '456')
    ];
    const r = aggregateMarketingReport(comments, 'lv1');
    expect(r.is184.count184).toBe(1);
    expect(r.is184.knownCount).toBe(3);
    expect(r.is184.pctOfKnown).toBe(33.3);
  });

  it('★184 が 1 件も無い配信(ID はある)→ 0%(データなし にしない)', () => {
    const comments = [row(1, '123'), row(2, '456'), row(3, '789')];
    const r = aggregateMarketingReport(comments, 'lv1');
    expect(r.is184.count184).toBe(0);
    expect(r.is184.knownCount).toBe(3);
    expect(r.is184.pctOfKnown).toBe(0);
  });

  it('★is184 の印が無くても、HTML レポートと同じ匿名 ID の判定(a: 付き・タイムシフトの a: 無し hashed 形)で数える', () => {
    const comments = [
      row(1, 'a:AbCdEfGhIjKlMnOp'),
      row(2, 'sIEHqCaHKR_Pe1v1ZU61TnVABv8'),
      row(3, '123'),
      row(4, '456')
    ];
    const r = aggregateMarketingReport(comments, 'lv1');
    expect(r.is184.count184).toBe(2);
    expect(r.is184.knownCount).toBe(4);
    expect(r.is184.pctOfKnown).toBe(50);
  });

  it('★userId の無い行は母数に入れない(184 かどうか分からないため)。ID の無い行だけなら 0 件(データなし)', () => {
    const mixed = aggregateMarketingReport(
      [row(1, 'a:AbCdEfGhIjKlMnOp', { is184: true }), row(2, '123'), row(3, null), row(4, null)],
      'lv1'
    );
    expect(mixed.is184.count184).toBe(1);
    expect(mixed.is184.knownCount).toBe(2);
    expect(mixed.is184.pctOfKnown).toBe(50);

    const noIds = aggregateMarketingReport([row(1, null), row(2, null)], 'lv1');
    expect(noIds.is184.count184).toBe(0);
    expect(noIds.is184.knownCount).toBe(0);
    expect(noIds.is184.pctOfKnown).toBe(0);
  });
});

describe('旧い取り込みで付いた is184:true(表示位置の読み違い)を 184 と数えない', () => {
  it('★数値 ID の行は is184:true が残っていても 184 に入れない。a: の行は印が無くても 184', () => {
    const r = aggregateMarketingReport(
      [row(1, '12345', { is184: true }), row(2, '67890', { is184: true }), row(3, 'a:abc'), row(4, '111')],
      'lv1'
    );
    expect(r.is184.count184).toBe(1);
    expect(r.is184.knownCount).toBe(4);
    expect(r.is184.pctOfKnown).toBe(25);
  });
});

describe('マーケ出力のカード「184（ID のある行のみ）」の表示', () => {
  it('★a: の匿名 1 件と数値 ID 2 件 → 「33.3%（1/3件）」(100% にならない)', () => {
    const r = aggregateMarketingReport(
      [row(1, 'a:AbCdEfGhIjKlMnOp', { is184: true }), row(2, '123'), row(3, '456')],
      'lv1'
    );
    const html = buildMarketingDashboardHtml(r);
    expect(html).toContain('184（ID のある行のみ）');
    expect(html).toContain('33.3%（1/3件）');
    expect(html).not.toContain('184（既知のみ）');
  });

  it('★184 が無い配信は「0%（0/3件）」(データなし にしない)', () => {
    const r = aggregateMarketingReport([row(1, '123'), row(2, '456'), row(3, '789')], 'lv1');
    const html = buildMarketingDashboardHtml(r);
    expect(html).toContain('0%（0/3件）');
  });
});
