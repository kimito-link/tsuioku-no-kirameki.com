import { describe, it, expect } from 'vitest';
import { buildSupportGrowthInsights, buildReportMemoPayload } from './supportGrowthInsights.js';
import { aggregateMarketingReport } from './marketingAggregate.js';
import fs from 'node:fs';

/** @returns {import('./commentRecord.js').StoredComment[]} */
function makeComments(n, startAt) {
  /** @type {import('./commentRecord.js').StoredComment[]} */
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push({
      id: `c${i}`,
      liveId: 'lvtest',
      commentNo: String(i),
      text: i % 5 === 0 ? 'わろたｗｗ' : i % 7 === 0 ? '楽しい' : `hello ${i}`,
      userId: `u${i % 15}`,
      nickname: '',
      capturedAt: startAt + i * 4000,
      vpos: null,
      is184: false,
      selfPosted: false
    });
  }
  return out;
}

describe('buildSupportGrowthInsights', () => {
  it('コメントが少ないときは控えめな提案になる', () => {
    const cs = makeComments(5, Date.now() - 20_000);
    const r = aggregateMarketingReport(cs, 'lvtest');
    const ins = buildSupportGrowthInsights({ report: r, comments: cs });
    expect(ins.nextActions.length).toBeGreaterThanOrEqual(1);
    expect(ins.adviceSlice.lowData).toBe(true);
    expect(ins.nextActions[0].because).toMatch(/少なく/);
  });

  it('ポジティブ寄りの語が多いと応援向きの時間帯メモが付きやすい', () => {
    const base = Date.now() - 600_000;
    /** @type {import('./commentRecord.js').StoredComment[]} */
    const cs = [];
    for (let i = 0; i < 80; i++) {
      cs.push({
        id: `p${i}`,
        liveId: 'lvtest',
        commentNo: String(i),
        text: i % 3 === 0 ? '最高ありがとう' : '楽しいね',
        userId: `u${i % 20}`,
        nickname: '',
        capturedAt: base + i * 3000,
        vpos: null,
        is184: false,
        selfPosted: false
      });
    }
    const r = aggregateMarketingReport(cs, 'lvtest');
    const ins = buildSupportGrowthInsights({ report: r, comments: cs });
    expect(ins.supportWindows.length).toBeGreaterThan(0);
    expect(ins.adviceSlice.positiveLean).toBe(true);
  });

  it('maskShareLabels でニックネームが伏せ字になる', () => {
    const base = Date.now() - 120_000;
    const cs = makeComments(40, base);
    const ins = buildSupportGrowthInsights({
      report: aggregateMarketingReport(cs, 'lvtest'),
      comments: cs,
      giftUsers: [{ userId: '111', nickname: '長いニックネームです', capturedAt: base + 60_000 }],
      maskShareLabels: true
    });
    expect(ins.giftFlow.length).toBeGreaterThan(0);
    const h = ins.giftFlow[0].headline;
    expect(h).not.toContain('長いニックネームです');
    expect(h).toMatch(/さん/);
  });

  it('ギフト行があると giftFlow が出る', () => {
    const base = Date.now() - 300_000;
    const cs = makeComments(50, base);
    const ins = buildSupportGrowthInsights({
      report: aggregateMarketingReport(cs, 'lvtest'),
      comments: cs,
      giftUsers: [{ userId: '99988877', nickname: 'ギフター', capturedAt: base + 100_000 }]
    });
    expect(ins.giftFlow.length).toBeGreaterThan(0);
    expect(ins.adviceSlice.hasGiftSignals).toBe(true);
  });

  it('ギフトがなくても nextActions は出る', () => {
    const cs = makeComments(45, Date.now() - 400_000);
    const ins = buildSupportGrowthInsights({
      report: aggregateMarketingReport(cs, 'lvtest'),
      comments: cs,
      giftUsers: []
    });
    expect(ins.nextActions.length).toBeGreaterThanOrEqual(3);
    expect(ins.giftFlow.length).toBe(0);
  });

  it('buildReportMemoPayload が軽量メモを返す', () => {
    const cs = makeComments(30, Date.now() - 200_000);
    const memo = buildReportMemoPayload({
      report: aggregateMarketingReport(cs, 'lvtest'),
      comments: cs
    });
    expect(memo.nextMemos.length).toBeLessThanOrEqual(3);
    expect(memo.highlights.length).toBeLessThanOrEqual(3);
  });
});

// 生放送を途中から開いたとき、レポートの「次回メモ」の「開始から約 N分」は番組の開始から数える(記録の最初からではない)。
//   番組の値は実測(lv342383970: beginTime=1695034800・vposBaseTime=1695034200)。行の形は記録の行(capturedAt = vposBaseTime + vpos×10ms)。
describe('途中から記録した配信の「開始から約 N分」', () => {
  const BEGIN_MS = 1695034800 * 1000;
  const VPOS_BASE_MS = 1695034200 * 1000;
  const JOIN_MS = BEGIN_MS + 40 * 60_000; // 配信開始から40分たって開いた

  /** 40分目から10分ぶん(5秒おき)。45分00秒〜45分30秒だけ笑いのコメント。 */
  function joinedMidwayComments() {
    /** @type {import('./commentRecord.js').StoredComment[]} */
    const out = [];
    for (let i = 0; i < 120; i++) {
      const at = JOIN_MS + i * 5000;
      out.push({
        id: `j${i}`,
        liveId: 'lv342383970',
        commentNo: String(5000 + i),
        text: i >= 60 && i < 66 ? 'ｗｗｗ' : `いいね${i}`,
        userId: String(14087594 + (i % 12)),
        nickname: '',
        capturedAt: at,
        vpos: (at - VPOS_BASE_MS) / 10,
        is184: false,
        selfPosted: false
      });
    }
    return out;
  }
  const laughLabel = (/** @type {{ highlights: { atLabel: string, reason: string }[] }} */ memo) =>
    memo.highlights.find((h) => h.reason === 'ここは笑いやリアクションが集中')?.atLabel;

  it('番組の開始が分かれば、笑いの場面は「開始から約 45分」(記録の最初からの「約 5分」ではない)', () => {
    const cs = joinedMidwayComments();
    const memo = buildReportMemoPayload({ report: aggregateMarketingReport(cs, 'lv342383970'), comments: cs, programStartAtMs: BEGIN_MS });
    expect(laughLabel(memo)).toBe('開始から約 45分');
  });

  it('40分目からの記録の山は「開始直後の山」と言わない', () => {
    const cs = joinedMidwayComments();
    const memo = buildReportMemoPayload({ report: aggregateMarketingReport(cs, 'lv342383970'), comments: cs, programStartAtMs: BEGIN_MS });
    expect(memo.nextMemos[0]).toBe('冒頭: 今日の目的を 10 秒で言い切ってから雑談に入る');
  });

  it('番組の開始が分からない・記録より後の値は使わず、今までどおり記録の最初から数える', () => {
    const cs = joinedMidwayComments();
    const r = aggregateMarketingReport(cs, 'lv342383970');
    expect(laughLabel(buildReportMemoPayload({ report: r, comments: cs }))).toBe('開始から約 5分');
    expect(laughLabel(buildReportMemoPayload({ report: r, comments: cs, programStartAtMs: JOIN_MS + 60_000 }))).toBe('開始から約 5分');
  });
});

describe('HTML レポートの次回メモに番組の開始を渡す(配線)', () => {
  it('htmlReportDocument の buildReportMemoPayload に、マーケの書き出しと同じ番組の開始を渡している', () => {
    const src = fs.readFileSync(new URL('../extension/popup/report/htmlReportDocument.js', import.meta.url), 'utf8');
    const start = src.indexOf('buildReportMemoPayload({');
    expect(start).toBeGreaterThan(-1);
    expect(src.slice(start, src.indexOf('});', start))).toMatch(/programStartAtMs: Number\(snapshot\?\.programStartAtMs \|\| snapshot\?\.startAtMs\) \|\| undefined/);
  });
});
