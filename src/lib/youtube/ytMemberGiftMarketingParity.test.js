// YouTube のメンバーシップギフト(1行で10件まとめて贈る・#1478)を、マーケ分析の「この配信の記録」でも
//   横の欄と同じ言葉(「メンバーギフト」)・同じ数(giftCount を足した件数)で出す。
//   前はマーケだけ Twitch の言葉で「ギフトサブ 1件」と「贈った件数（記録）10件」の2枚に分かれていた。
import { describe, it, expect } from 'vitest';
import { aggregateMarketingReport } from '../marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../marketingChartsHtml.js';
import { exportCommentsFromStoredRows } from './exportStoredComments.js';
import { tallySupportItems, panelExtraChips } from '../platform/platformMetrics.js';
import { sectionPlatformDedicatedHtml } from '../platform/marketingPlatformChapters.js';
import { FOLLOWER_AT_UNKNOWN } from '../platform/followerCountSample.js';
import { marketingViewFor } from '../platform/marketingPlatformPlan.js';

const T0 = Date.parse('2026-12-16T11:00:00Z');
const LV = 'lv981429131600';
const ch = (/** @type {string} */ s) => `UC${s.padEnd(22, 'x')}`;

/** 保存層(yt_kirameki_db)の行の形。会話の行 + 応援の行 */
function stored(/** @type {any[]} */ support) {
  const rows = [];
  for (let i = 0; i < 30; i += 1) {
    rows.push({ id: `c${i}`, channelId: ch(`v${i % 3}`), name: `@v${i % 3}`, text: ['わこつ', 'www', 'がんばれ'][i % 3], kind: 'text', recordedAt: T0 + i * 20_000 });
  }
  support.forEach((s, j) => rows.push({ id: `s${j}`, channelId: ch(`g${j}`), name: `@g${j}`, recordedAt: T0 + (2 + j) * 60_000, ...s }));
  return rows;
}

const GIFT10 = { kind: 'membership_gift', giftCount: 10, text: '10 件の「りんくちゃんねる」のメンバーシップ ギフトを贈りました' };

/** 横の欄と同じ: 保存層の行を数えて、YouTube のチップにする */
function sidePanelChip(/** @type {any[]} */ rows) {
  const support = { ...tallySupportItems(rows), ready: true };
  return panelExtraChips('youtube', { support }).find((c) => c.key === 'memberGifts') || null;
}

/** マーケ分析と同じ: 書き出しの行 → マーケHTML 全体 */
async function marketingHtml(/** @type {any[]} */ rows, platform = 'youtube') {
  const comments = await exportCommentsFromStoredRows(rows, LV);
  return buildMarketingDashboardHtml(aggregateMarketingReport(comments, LV), { platform, commentsForAnalytics: comments, programStartAtMs: T0 });
}

/** @param {string} html @param {string} label */
function cardValue(html, label) {
  const sec = html.slice(html.indexOf('id="mkt-platform-dedicated"'));
  const m = sec.match(new RegExp(`mkt-kpi__val">([^<]*)</span><span class="mkt-kpi__label">${label}</span>`));
  return m ? m[1] : null;
}

describe('YouTube メンバーギフト: 横の欄とマーケ分析で同じ言葉・同じ数', () => {
  it('10件まとめて贈った1行 → 横の欄もマーケも「メンバーギフト 10件」', async () => {
    const rows = stored([GIFT10]);
    const panel = sidePanelChip(rows);
    expect(panel).toMatchObject({ label: 'メンバーギフト', text: '10件' });
    const html = await marketingHtml(rows);
    expect(cardValue(html, 'メンバーギフト')).toBe(panel?.text);
    // Twitch の言葉・別のカードは出さない
    const sec = html.slice(html.indexOf('id="mkt-platform-dedicated"'), html.indexOf('</section>', html.indexOf('id="mkt-platform-dedicated"')));
    expect(sec).not.toContain('ギフトサブ');
    expect(sec).not.toContain('贈った件数（記録）');
  });

  it('[10件, 1件, 件数の無い以前の行] → どちらも 12件', async () => {
    const rows = stored([GIFT10, { kind: 'membership_gift', giftCount: 1, text: '1 件のメンバーシップ ギフトを贈りました' }, { kind: 'membership_gift', text: 'ギフト' }]);
    const panel = sidePanelChip(rows);
    expect(panel?.text).toBe('12件');
    expect(cardValue(await marketingHtml(rows), 'メンバーギフト')).toBe(panel?.text);
  });

  it('「応援が届いた瞬間」のまとめも、お知らせの行の数でなく贈られた件数', async () => {
    const html = await marketingHtml(stored([GIFT10, GIFT10, { ...GIFT10, giftCount: 5 }]));
    expect(cardValue(html, 'メンバーギフト')).toBe('25件');
    expect(html.match(/<p class="mkt-arrival-summary">([^<]*)</)?.[1]).toBe('メンバーギフト 25件');
  });

  it('まとめ贈りがあるとき、5分の件数は贈られた件数・折りたたみは「お知らせ」の行の数と書き分ける', async () => {
    const html = await marketingHtml(stored(Array.from({ length: 12 }, () => GIFT10)));
    expect(html).toContain('すべて見る（お知らせ12件）');
    const perWindow = [...html.matchAll(/からの5分に ([\d,]+)件/g)].map((m) => Number(m[1]));
    expect(perWindow.reduce((a, b) => a + b, 0)).toBe(120);
  });

  it('動画・録画の人数(読んだ時刻が分からない1件)に、時刻や増減を付けない', async () => {
    const rows = stored([GIFT10]);
    const comments = await exportCommentsFromStoredRows(rows, LV);
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, LV), {
      platform: 'youtube', commentsForAnalytics: comments, programStartAtMs: T0,
      followerSamples: [{ at: FOLLOWER_AT_UNKNOWN, count: 2_800_000, rounded: false, source: 'page-count' }]
    });
    expect(html).toMatch(/<p class="mkt-arrival-summary">[^<]*2,800,000人<\/p>/);
    expect(html).not.toMatch(/2,800,000人（/);
    expect(html).not.toContain('増えた時間はありません');
    expect(html).not.toContain('09:00 時点');
  });

  it('YouTube の章に Twitch だけの言葉(サブスク・ビッツ・レイド・ギフトサブ)を出さない', async () => {
    const rows = stored([
      GIFT10,
      { kind: 'membership', text: 'メンバーになりました' },
      { kind: 'membership', subMonths: 12, text: 'メンバー歴 12 か月' },
      { kind: 'superchat', amount: 500, currency: 'JPY', text: 'がんばって' },
    ]);
    const html = await marketingHtml(rows);
    const start = html.indexOf('id="mkt-platform-dedicated"');
    const sec = html.slice(start, html.indexOf('</section>', start));
    for (const word of ['ギフトサブ', 'サブスク', 'Bits', 'ビッツ', 'レイド', 'ホスト']) expect(sec, word).not.toContain(word);
  });
});

describe('Twitch・Kick のギフトサブの言葉は今まで通り', () => {
  // 数は横の欄と同じ「贈った件数」にした(twGiftSubMarketingParity.test.js)。「贈った件数（記録）」の2枚目は出さない
  it('Twitch: 5人へのまとめ贈り → 「ギフトサブ 5件」の1枚', () => {
    const comments = [
      { ytKind: 'membership_gift', ytGiftCount: 5, subTier: 'Tier 1', userId: 'tw:1', ytPlatform: 'twitch', capturedAt: T0 },
    ];
    const html = sectionPlatformDedicatedHtml(comments, marketingViewFor('twitch'), 0);
    expect(cardValue(html, 'ギフトサブ')).toBe('5件');
    expect(cardValue(html, '贈った件数（記録）')).toBeNull();
    expect(html).not.toContain('メンバーギフト');
  });

  it('Kick: ギフトサブ 1件 のまま', () => {
    const comments = [{ ytKind: 'membership_gift', userId: 'kk:1', ytPlatform: 'kick', capturedAt: T0 }];
    const html = sectionPlatformDedicatedHtml(comments, marketingViewFor('kick'), 0);
    expect(cardValue(html, 'ギフトサブ')).toBe('1件');
    expect(html).not.toContain('メンバーギフト');
  });
});
