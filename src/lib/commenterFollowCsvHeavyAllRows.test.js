import { describe, expect, it } from 'vitest';
import { aggregateMarketingReport } from './marketingAggregate.js';
import { buildCommenterFollowCsvText } from './commenterFollowAnalytics.js';
import { buildMarketingDashboardHtml } from './marketingChartsHtml.js';
import { MARKETING_EMBED_NUMERIC_COMMENTERS_CAP } from './marketingReportEmbed.js';

// コメントの多い配信(heavy)のマーケ分析では、埋め込み JSON の allNumericCommenters を上位だけに縮める。
// それでも画面の「数値IDコメンター N名（CSV は全員分）」のとおり、CSV ボタンは N 人ぶんの行を出すこと。
const PEOPLE = MARKETING_EMBED_NUMERIC_COMMENTERS_CAP + 60;
const BROADCASTER = '1000';
const comments = [];
for (let i = 0; i < PEOPLE; i += 1) {
  // コメント数を人ごとに変え(1〜3件)、並び順も確かめられるようにする
  for (let k = 0; k <= i % 3; k += 1) {
    comments.push({
      id: `c-${i}-${k}`, liveId: 'lv123', commentNo: String(comments.length + 1), text: 'すごい',
      userId: String(1000 + i), nickname: `応援${i}`,
      capturedAt: 1700000000000 + comments.length * 1000, vpos: comments.length * 100, is184: false
    });
  }
}

/**
 * HTML に埋め込まれた「CSV をダウンロード」のスクリプトを、偽の document で動かして CSV を返す。
 * @param {string} html
 */
function runCsvButton(html) {
  const buttonId = 'mkt-commenter-follow-csv';
  const json = html.match(/<script type="application\/json" id="nl-marketing-export-v1">([\s\S]*?)<\/script>/);
  expect(json).toBeTruthy();
  const scripts = [...html.matchAll(/<script>\n(\(function\(\)\{[\s\S]*?\}\)\(\);)\n<\/script>/g)].map((m) => m[1]);
  const src = scripts.find((s) => s.includes(JSON.stringify(buttonId)));
  expect(src).toBeTruthy();
  /** @type {(() => void)|null} */
  let onClick = null;
  /** @type {string[]} */
  const blobs = [];
  const btn = { textContent: 'CSV をダウンロード', addEventListener: (_t, fn) => { onClick = fn; } };
  const doc = {
    getElementById: (id) =>
      id === buttonId ? btn : id === 'nl-marketing-export-v1' ? { textContent: json[1] } : null,
    createElement: () => ({ click() {}, remove() {} }),
    body: { appendChild() {} }
  };
  class FakeBlob {
    constructor(parts) { blobs.push(parts.join('')); }
  }
  const url = { createObjectURL: () => 'blob:x', revokeObjectURL() {} };
  new Function('document', 'Blob', 'URL', 'setTimeout', src)(doc, FakeBlob, url, () => {});
  expect(onClick).toBeTruthy();
  onClick();
  expect(blobs).toHaveLength(1);
  return blobs[0].replace(/^\ufeff/, '');
}

/** @param {string} html */
function labelCount(html) {
  const m = html.match(/<div class="mkt-cfa-stat"><span>数値IDコメンター<\/span><strong>([\d,]+)名<\/strong><small>CSV は全員分<\/small><\/div>/);
  expect(m).toBeTruthy();
  return Number(m[1].replace(/,/g, ''));
}

describe('応援者 CSV: heavy の書き出しでも画面の人数ぶん全員が入る', () => {
  const report = aggregateMarketingReport(comments, 'lv123');
  report.allNumericCommenters = report.allNumericCommenters.map((u, i) =>
    i % 7 === 0 ? { ...u, followerCount: i * 3, followeeCount: i, userLevel: 10 + (i % 5) } : u
  );
  const opts = { platform: 'niconico', contentKind: 'live', commentsForAnalytics: comments, broadcasterUserId: BROADCASTER };
  const heavyHtml = buildMarketingDashboardHtml(report, { ...opts, slimForHeavyExport: true });

  it('前提: 埋め込み JSON の allNumericCommenters は上位だけに縮んでいる', () => {
    const json = heavyHtml.match(/id="nl-marketing-export-v1">([\s\S]*?)<\/script>/);
    const payload = JSON.parse(json[1]);
    expect(payload.slimForHeavyExport).toBe(true);
    expect(payload.report.allNumericCommenters).toHaveLength(MARKETING_EMBED_NUMERIC_COMMENTERS_CAP);
  });

  it('CSV の行数が「数値IDコメンター N名」の N と同じ', () => {
    const n = labelCount(heavyHtml);
    expect(n).toBe(PEOPLE - 1); // 配信者本人は数えない
    const lines = runCsvButton(heavyHtml).split('\r\n').slice(1);
    expect(lines).toHaveLength(n);
  });

  it('heavy の CSV が lib の CSV(全員分)と1文字も違わない', () => {
    const lib = buildCommenterFollowCsvText(report.allNumericCommenters, {
      commenterFollowDataset: report.commenterFollowDataset,
      excludeUserId: BROADCASTER,
      includeBom: false
    });
    expect(runCsvButton(heavyHtml)).toBe(lib);
  });

  it('heavy でない書き出しの CSV とも同じ', () => {
    const lightHtml = buildMarketingDashboardHtml(report, opts);
    expect(runCsvButton(heavyHtml)).toBe(runCsvButton(lightHtml));
  });
});
