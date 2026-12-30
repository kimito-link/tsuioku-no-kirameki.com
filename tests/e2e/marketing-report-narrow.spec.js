// 横の欄を開いた幅(560)とスマホの幅(390)で、レポートの棒がつぶれたり、章ごと横に動いたりしないこと。
// 2026-12-31: コメント数 TOP 20 の棒が 13px につぶれ、2列の表まで 520px に広げて横スクロールさせていた。
import { test, expect } from '@playwright/test';
import { aggregateMarketingReport } from '../../src/lib/marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../../src/lib/marketingChartsHtml.js';
import { buildMediaKitHtml } from '../../src/lib/mediaKitHtml.js';
import { STREAM_PLATFORMS } from '../../src/lib/platform/streamPlatform.js';

const T0 = 1700000000000;
const comments = Array.from({ length: 240 }, (_, i) => ({
  id: `synthetic-${i}`, liveId: 'lv123', commentNo: String(i),
  text: ['ありがとうございます', 'すごいすごいすごい', '楽しいですね', '場所はどこですか？', 'こんにちはー', 'www'][i % 6],
  userId: `synthetic-${i % 25}`, nickname: `合成の長い名前の人${i % 25}`, capturedAt: T0 + i * 20000, vpos: i * 2000, is184: false,
}));
const past = [1, 2].map((n) => ({ liveId: `lv12${n}9`, comments: comments.map((c) => ({ ...c, liveId: `lv12${n}9`, capturedAt: c.capturedAt - n * 86_400_000 })) }));
const gifts = [0, 1, 2].map((i) => ({ userId: `synthetic-${i}`, nickname: `合成の長い名前の人${i}`, point: 100 * (i + 1), itemName: `花${i}`, capturedAt: T0 + 300000 + i * 10000 }));
const giftOpts = {
  giftEvents: gifts,
  giftUsers: gifts.map((g) => ({ userId: g.userId, nickname: g.nickname, capturedAt: g.capturedAt, throwCount: 1, totalPoints: g.point })),
};
const platforms = ['niconico', 'youtube', ...Object.values(STREAM_PLATFORMS).map((p) => p.id)];

for (const width of [560, 390]) for (const platform of platforms) for (const contentKind of ['live', 'video']) {
  test(`${platform}/${contentKind}/${width}: 表と棒が幅に収まる`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.route('**/*', (route) => route.abort());
    await page.setContent(buildMarketingDashboardHtml(aggregateMarketingReport(comments, 'lv123', { contentKind }), {
      platform, contentKind, commentsForAnalytics: comments, pastBroadcasts: past, ...giftOpts,
      ...(contentKind === 'video' ? { videoReport: { platformId: platform, contentKind, title: '合成の題', facts: { commentCount: 240, likeCount: 5000, viewCount: 90000 } } } : {}),
    }));
    await page.addStyleTag({ content: '*{content-visibility:visible!important}' });
    await page.locator('details').evaluateAll((xs) => xs.forEach((x) => { x.open = true; }));
    const audit = await page.evaluate(() => {
      const bad = [];
      const name = (e) => `${e.closest('section')?.id || ''} ${e.className || e.tagName}`;
      const root = document.documentElement;
      if (root.scrollWidth > root.clientWidth + 1) bad.push(`ページ ${root.scrollWidth}/${root.clientWidth}`);
      for (const e of document.querySelectorAll('.mkt-section')) if (e.scrollWidth > e.clientWidth + 1) bad.push(`章 ${e.id} ${e.scrollWidth}/${e.clientWidth}`);
      for (const t of document.querySelectorAll('table')) {
        const columns = Math.max(...[...t.rows].map((r) => r.cells.length));
        const room = t.parentElement;
        if (columns <= 4 && room.scrollWidth > room.clientWidth + 1) bad.push(`${columns}列の表 ${name(t)} ${room.scrollWidth}/${room.clientWidth}`);
        for (const c of t.querySelectorAll('td,th')) {
          const box = c.getBoundingClientRect();
          if (c.textContent.trim().length > 1 && box.width > 0 && box.width < 26 && box.height > 40) bad.push(`つぶれた列 ${name(t)} ${Math.round(box.width)}x${Math.round(box.height)}`);
        }
      }
      const bars = [...document.querySelectorAll('.mkt-rank-bar')].map((e) => e.getBoundingClientRect().width);
      if (Math.min(...bars) < 80) bad.push(`TOP 20 の棒 ${Math.min(...bars)}px`);
      return { bad: [...new Set(bad)], bars: bars.length };
    });
    expect(audit.bars).toBeGreaterThan(10);
    expect(audit.bad).toEqual([]);
  });
}

const kitWindow = (days) => ({
  days, followers: 1200000, followersGained: 2500, avgConcurrent: 3250.5, maxConcurrent: 80000, visitors: { total: 4500000, average: 150000 },
  comments: 900000, chatRatePerMin: 5.25, uniqueSupporters: 12000, giftPoints: 1800000, giftCount: 4400, broadcastsPerWeek: 1.4, liveCount: 6
});
for (const width of [560, 390]) {
  test(`メディアキット/${width}: 期間の表が幅に収まる`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.route('**/*', (route) => route.abort());
    // レポートの章の中に入るので、使える幅は画面より 60px ほど狭い
    await page.setContent(`<div style="width:${width - 60}px"><iframe style="width:100%;height:1500px;border:0"></iframe></div>`);
    await page.locator('iframe').evaluate((f, html) => { f.srcdoc = html; }, buildMediaKitHtml(/** @type {any} */ ({
      broadcaster: { name: '合成の人', userId: '12345', iconUrl: '' }, windows: [kitWindow(30), { ...kitWindow(60), liveCount: 9 }, { ...kitWindow(90), liveCount: 12 }]
    }), {}));
    const wrap = page.frameLocator('iframe').locator('.table-wrap').first();
    await expect(wrap.locator('th[scope=col]')).toHaveCount(4);
    expect(await wrap.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
  });
}
