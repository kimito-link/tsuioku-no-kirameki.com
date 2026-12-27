// 「共有用に伏せる」(DLするHTMLのトップコメンター表示名を伏せ字・サムネを出さない。
// HTML の JSON 欄にも「JSON 内のトップコメンターの表示名・ID も伏せ」と書いている)が、
// 埋め込み JSON の「フォロー情報の控え」にも効くか。
//   直す前: マーケ書き出しはフォロー情報の控え(人の ID ごとの表)をレポートに付けてから HTML を作るので、
//   伏せる設定 ON でも JSON に commenterFollowPriorEntries(このPCに控えた全員の ID。この配信に居ない人も)と
//   commenterFollowingListCache(人の ID と、その人がフォローしている人の ID)がそのまま残っていた。
import { describe, expect, it } from 'vitest';
import { aggregateMarketingReport } from './marketingAggregate.js';
import { buildMarketingDashboardHtml } from './marketingChartsHtml.js';
import { buildMarketingEmbedScriptInnerText } from './marketingReportEmbed.js';

const T0 = Date.parse('2026-12-04T11:00:00Z');
const NAMES = ['さくらんぼ', 'たろうまる', 'ぽんずさん', 'けいきゅう'];
const UIDS = ['11110001', '11110002', '11110003', '11110004'];
/** このPCの控えには居るが、この配信には居ない人 */
const OTHER_UID = '22220009';
/** 視聴者がフォローしている人 */
const FOLLOWEE_UIDS = ['33330001', '33330002'];

function reportWithFollowCache() {
  const lv = 'lv350000001';
  const comments = Array.from({ length: 120 }, (_, i) => ({
    id: `c${i}`,
    liveId: lv,
    commentNo: String(i + 1),
    text: 'わこつ',
    userId: UIDS[i % 4],
    nickname: NAMES[i % 4],
    capturedAt: T0 + i * 7000
  }));
  const r = /** @type {any} */ (aggregateMarketingReport(comments, lv));
  // attachCommenterFollowToReport(書き出しの前に呼ばれる)が付けるのと同じ形
  r.commenterFollowPriorEntries = {
    ...Object.fromEntries(UIDS.map((u, j) => [u, { followerCount: 100 * (j + 1), followeeCount: 10, fetchedAt: T0 }])),
    [OTHER_UID]: { followerCount: 5, fetchedAt: T0 }
  };
  r.commenterFollowingListCache = Object.fromEntries(
    UIDS.map((u) => [u, { userIds: [...FOLLOWEE_UIDS], totalCount: 2, fetchedAt: T0, status: 'ok', truncated: false, pageCount: 1 }])
  );
  r.followingListCoverage = { attempted: 4, ok: 4, forbidden: 0, loginRequired: 0, error: 0, notAttempted: 0 };
  return { r, comments };
}

const ALL_IDS = [...UIDS, OTHER_UID, ...FOLLOWEE_UIDS];

describe('共有用に伏せる: 埋め込み JSON のフォロー情報の控え', () => {
  it('伏せなくても、人ごとのフォロー一覧は JSON に入れない(前の配信の数の控えは残す)', () => {
    const { r } = reportWithFollowCache();
    const json = JSON.parse(buildMarketingEmbedScriptInnerText(r, { maskShareLabels: false }));
    expect(Object.keys(json.report.commenterFollowPriorEntries)).toContain(OTHER_UID);
    expect(json.report.commenterFollowingListCache).toBeUndefined();
    expect(r.commenterFollowingListCache[UIDS[0]].userIds).toEqual(FOLLOWEE_UIDS);
  });

  it('伏せるときは、人の ID の表を JSON に入れない(数の集計は残す)', () => {
    const { r } = reportWithFollowCache();
    const text = buildMarketingEmbedScriptInnerText(r, { maskShareLabels: true });
    for (const id of ALL_IDS) expect(text, id).not.toContain(id);
    const json = JSON.parse(text);
    expect(json.report.commenterFollowPriorEntries).toBeUndefined();
    expect(json.report.commenterFollowingListCache).toBeUndefined();
    expect(json.report.followingListCoverage).toEqual(r.followingListCoverage);
    // 元のレポート(画面の組み立てに使う)は書き換えない
    expect(Object.keys(r.commenterFollowPriorEntries)).toContain(OTHER_UID);
    expect(r.commenterFollowingListCache[UIDS[0]].userIds).toEqual(FOLLOWEE_UIDS);
  });

  it('書き出す HTML 全体にも、伏せるときは ID が残らない', () => {
    const { r, comments } = reportWithFollowCache();
    const html = buildMarketingDashboardHtml(r, { commentsForAnalytics: comments, programStartAtMs: T0, maskShareLabels: true });
    expect(html).toContain('id="nl-marketing-export-v1"');
    for (const id of ALL_IDS) expect(html, id).not.toContain(id);
    for (const n of NAMES) expect(html, n).not.toContain(n);
  });
});
