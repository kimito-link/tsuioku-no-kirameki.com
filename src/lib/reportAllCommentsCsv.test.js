import { describe, expect, it, vi } from 'vitest';
import { REPORT_ALL_COMMENTS_CSV_CHUNK_ROWS, buildReportAllCommentsCsvHtml } from './reportAllCommentsCsv.js';
import { buildReportCommentsCsv } from './reportCommentsCsv.js';
import { escapeHtml } from '../shared/html/escape.js';

/** @param {number} n */
function rows(n) {
  return Array.from({ length: n }, (_, i) => ({
    commentNo: String(i + 1),
    userId: i % 9 === 0 ? null : String(5000 + (i % 30)),
    nickname: `<b>名前${i % 30}</b>`,
    text: i % 4 === 0 ? `"A&B", '引用'\nと改行 ${i}` : `+${i}`,
    vpos: i,
    capturedAt: 1_767_000_000_000 + i * 1000,
    ...(i % 50 === 0 ? { ytKind: 'paid', ytAmount: 300, ytCurrency: 'USD', ytPlatform: 'youtube' } : {})
  }));
}

describe('buildReportAllCommentsCsvHtml(2,500 件を超える配信の全件 CSV)', () => {
  it('escapeHtml(buildReportCommentsCsv(…)) と1字も違わない(列・# の通し番号・行末の改行まで)', async () => {
    for (const n of [0, 1, 3, 7, 10]) {
      const list = rows(n);
      const html = await buildReportAllCommentsCsvHtml(list, { yieldFn: async () => {}, chunkRows: 3 });
      expect(html).toBe(escapeHtml(buildReportCommentsCsv(list)));
    }
  });

  it('5,000 行ずつ作り、1回ごとに手を返す(1回に作る行は 5,000 行まで)', async () => {
    const n = REPORT_ALL_COMMENTS_CSV_CHUNK_ROWS * 2 + 1;
    const list = rows(n);
    /** @type {number[]} */
    const seenAtYield = [];
    // 手を返すたびに、それまでに読まれた行(何番目か)の数を数える
    const touched = new Set();
    const watched = list.map((r, i) => new Proxy(r, { get(t, k) { touched.add(i); return Reflect.get(t, k); } }));
    const yieldFn = vi.fn(async () => { seenAtYield.push(touched.size); });
    const html = await buildReportAllCommentsCsvHtml(watched, { yieldFn });
    expect(yieldFn).toHaveBeenCalledTimes(3);
    expect(seenAtYield).toEqual([0, REPORT_ALL_COMMENTS_CSV_CHUNK_ROWS, REPORT_ALL_COMMENTS_CSV_CHUNK_ROWS * 2]);
    expect(touched.size).toBe(n);
    expect(html).toBe(escapeHtml(buildReportCommentsCsv(list)));
  });
});
