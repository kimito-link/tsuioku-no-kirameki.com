// 「共有用に伏せる」(DLするHTMLの表示名を伏せ字・サムネを出さない)が、YouTube・Twitch など他サービスの章と
// 「ギフト深掘り」の代表の行にも効くか(fullcheck 2026-12-05)。
//   実機の再現(拡張を読み込んだ Chromium で書き出し): 伏せる設定 ON でも
//   ① 「登録・応援してくれた人の流れ」に実名 ② 「ギフト深掘り」の「代表: 名前 / ギフト」に実名(ニコ生も)
//   ③ 埋め込み JSON の report.supportRows に名前・チャンネル ID ④ idAliases にチャンネル ID が出ていた。
import { describe, expect, it } from 'vitest';
import { aggregateMarketingReport } from './marketingAggregate.js';
import { buildMarketingDashboardHtml } from './marketingChartsHtml.js';
import { exportCommentsFromStoredRows } from './youtube/exportStoredComments.js';

const T0 = Date.parse('2026-12-04T11:00:00Z');
const NAMES = ['さくらんぼ', 'たろうまる', 'ぽんずさん', 'kei_9999'];

/** 保存層(yt_kirameki_db)の行の形 */
function stored(/** @type {string} */ head, /** @type {string} */ platform, /** @type {any[]} */ support) {
  const rows = [];
  for (let i = 0; i < 40; i += 1) {
    const u = i % NAMES.length;
    rows.push({ id: `c${i}`, channelId: `${head}${1000 + u}`, name: NAMES[u], text: ['わこつ', 'www', 'がんばれ'][i % 3], kind: 'text', recordedAt: T0 + i * 15_000, platform });
  }
  support.forEach((s, j) => {
    const u = j % NAMES.length;
    rows.push({ id: `s${j}`, channelId: `${head}${1000 + u}`, name: NAMES[u], recordedAt: T0 + (2 + j) * 60_000, platform, ...s });
  });
  return rows;
}

const CASES = /** @type {const} */ ([
  ['youtube', 'UCxxxxxxxxxxxxxxxxxxxx', '', [{ kind: 'superchat', amount: 500, currency: 'JPY', text: 'いつも応援' }, { kind: 'membership', text: 'メンバー加入' }]],
  ['twitch', 'tw:', 'twitch', [{ kind: 'superchat', amount: 100, currency: 'BITS', text: 'Cheer100' }, { kind: 'membership', subEvent: 'sub', text: 'サブスク' }]],
  ['tiktok', 'tt:70000000000000000', 'tiktok', [{ kind: 'superchat', amount: 3, currency: 'TTCOIN', giftName: 'バラ', giftCount: 3, text: 'バラを贈りました' }]],
]);

describe('共有用に伏せる: 他サービスのマーケHTMLに実名・チャンネル ID を残さない', () => {
  for (const [platform, head, rowPlatform, support] of CASES) {
    it(`${platform}`, async () => {
      const lv = 'lv981429131583';
      const comments = await exportCommentsFromStoredRows(stored(head, rowPlatform, [...support]), lv);
      const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, lv), {
        platform, commentsForAnalytics: comments, programStartAtMs: T0, maskShareLabels: true,
      });
      for (const n of NAMES) expect(html, n).not.toContain(n);
      expect(html).not.toContain(`${head}1000`);
      expect(html).not.toContain('"idAliases"');
      // 伏せないときは今までどおり名前が出る(この試験が本当に名前を見ていることの確認)
      const open = buildMarketingDashboardHtml(aggregateMarketingReport(comments, lv), { platform, commentsForAnalytics: comments, programStartAtMs: T0 });
      expect(open).toContain(NAMES[0]);
    });
  }
});

describe('共有用に伏せる: ギフト深掘りの「代表」', () => {
  it('ニコ生でも送り主の名前を伏せ、ギフト名は残す', () => {
    const lv = 'lv350000001';
    const comments = Array.from({ length: 60 }, (_, i) => ({ id: `n${i}`, liveId: lv, commentNo: String(i + 1), text: 'わこつ', userId: String(10000000 + (i % 4)), nickname: NAMES[i % 4], capturedAt: T0 + i * 10_000 }));
    const giftEvents = [{ userId: '10000001', nickname: 'たろうまる', itemName: 'マカロン', point: 300, capturedAt: T0 + 200_000 }];
    const giftUsers = [{ userId: '10000001', nickname: 'たろうまる', capturedAt: T0 + 200_000 }];
    const build = (/** @type {boolean} */ mask) => buildMarketingDashboardHtml(aggregateMarketingReport(comments, lv), {
      commentsForAnalytics: comments, programStartAtMs: T0, giftEvents, giftUsers, maskShareLabels: mask,
    });
    const open = build(false);
    const sample = open.match(/mkt-gift-window__sample">([^<]*)</);
    expect(sample?.[1]).toContain('たろうまる');
    const masked = build(true);
    const mSample = masked.match(/mkt-gift-window__sample">([^<]*)</);
    expect(mSample?.[1]).toBeTruthy();
    expect(mSample?.[1]).not.toContain('たろうまる');
    expect(masked).not.toContain('たろうまる');
    // ギフト投げ履歴の送り主のグラフ: 伏せないときは「ID 数字」、伏せるときは ID を出さない
    expect(open).toMatch(/mkt-gift-chart__sub">ID 10000001/);
    expect(masked).not.toMatch(/mkt-gift-chart__sub">ID \d/);
  });
});
