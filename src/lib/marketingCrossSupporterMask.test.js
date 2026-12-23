// 「共有用に伏せる」(DLするHTMLのトップコメンター表示名を伏せ字)が、
// 「横断応援者ランキング（このPC内・β）」の表にも効くか。
//   直す前: 過去の配信を読み込んだマーケ書き出しで、伏せる設定 ON でもこの表だけ実名のまま出ていた
//   (同じ HTML のトップコメンター・応援者ちくらんは「さ•••」のように伏せていた)。
import { describe, expect, it } from 'vitest';
import { aggregateMarketingReport } from './marketingAggregate.js';
import { buildMarketingDashboardHtml } from './marketingChartsHtml.js';
import { maskLabelForShare } from './privacyDisplay.js';

const T0 = Date.parse('2026-12-04T11:00:00Z');
const NAMES = ['さくらんぼ', 'たろうまる', 'ぽんずさん', 'けいきゅう'];
const UIDS = ['11110001', '11110002', '11110003', '11110004'];

/** @param {string} lv @param {number} base @param {number} n */
function comments(lv, base, n) {
  return Array.from({ length: n }, (_, i) => ({
    id: `${lv}-${i}`,
    liveId: lv,
    commentNo: String(i + 1),
    text: ['わこつ', 'がんばれ', '888'][i % 3],
    userId: UIDS[i % UIDS.length],
    nickname: NAMES[i % NAMES.length],
    capturedAt: base + i * 7000
  }));
}

/** @param {string} html */
function crossSection(html) {
  const m = html.match(/<section class="mkt-section mkt-section--cross-supporter-ranking"[\s\S]*?<\/section>/);
  return m ? m[0] : '';
}

describe('共有用に伏せる: 横断応援者ランキング', () => {
  const lv = 'lv350000001';
  const now = comments(lv, T0, 80);
  const past = [1, 2, 3].map((k) => ({ liveId: `lv35000000${k + 1}`, comments: comments(`lv35000000${k + 1}`, T0 - k * 86_400_000, 40) }));
  /** @param {boolean} mask */
  const build = (mask) => buildMarketingDashboardHtml(aggregateMarketingReport(now, lv), {
    commentsForAnalytics: now, programStartAtMs: T0, pastBroadcasts: past, maskShareLabels: mask
  });

  it('伏せないときは名前が出る(この試験が本当にこの表を見ていることの確認)', () => {
    const open = crossSection(build(false));
    expect(open).not.toBe('');
    for (const n of NAMES) expect(open).toContain(n);
  });

  it('伏せるときは、トップコメンターと同じ伏せ字にし、実名を出さない', () => {
    const html = build(true);
    const masked = crossSection(html);
    expect(masked).not.toBe('');
    for (const n of NAMES) expect(masked, n).not.toContain(n);
    expect(masked).toContain(maskLabelForShare(NAMES[0]));
    // HTML 全体にも実名が残らない
    for (const n of NAMES) expect(html, n).not.toContain(n);
  });
});
