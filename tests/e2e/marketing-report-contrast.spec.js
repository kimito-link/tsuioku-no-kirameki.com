import { test, expect } from '@playwright/test';
import { aggregateMarketingReport } from '../../src/lib/marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../../src/lib/marketingChartsHtml.js';
import { STREAM_PLATFORMS } from '../../src/lib/platform/streamPlatform.js';

// 実際の全章CSSを合成する。CSS文字列だけの試験では、暗色用の残った規則を拾えなかった。
const comments = Array.from({ length: 120 }, (_, i) => ({
  id: `synthetic-${i}`, liveId: 'lv123', commentNo: String(i),
  text: ['ありがとう', 'すごい', '楽しい', '質問ですか', 'こんにちは', '気になる'][i % 6],
  userId: `synthetic-${i % 12}`, nickname: `合成${i % 12}`,
  capturedAt: 1700000000000 + i * 10000, vpos: i * 1000, is184: false,
}));
const report = aggregateMarketingReport(comments, 'lv123');
// フォローの章(散布図・増減の表・属性)も同じ検査に通す。前に見た配信より増えた人と減った人を1人ずつ
report.allNumericCommenters = [[101, 30], [102, 5]].map(([id, followerCount]) => ({ userId: String(id), nickname: `合成${id}`, count: 3, followerCount, followeeCount: 10, followFetchedAt: 200, firstAt: 1700000000000 }));
report.commenterFollowPriorEntries = { 101: { followerCount: 20, followeeCount: 10, fetchedAt: 100 }, 102: { followerCount: 9, followeeCount: 10, fetchedAt: 100 } };
// ギフトの章(送り主・タイプ・履歴の表)も同じ検査に通す
const gifts = [0, 1, 2].map(i => ({ userId: `synthetic-${i}`, nickname: `合成${i}`, point: 100 * (i + 1), itemName: `花${i}`, capturedAt: 1700000300000 + i * 10000 }));
const giftOpts = {
  giftEvents: gifts,
  giftUsers: gifts.map(g => ({ userId: g.userId, nickname: g.nickname, capturedAt: g.capturedAt, throwCount: 1, totalPoints: g.point })),
  giftSubAppHistory: { history: gifts.map((g, i) => ({ kokenHistoryId: `k${i}`, userId: g.userId, senderName: g.nickname, itemName: g.itemName, points: g.point, publishedAt: Math.floor(g.capturedAt / 1000) })), totalCounts: [] },
};
const platforms = ['niconico', 'youtube', ...Object.values(STREAM_PLATFORMS).map(p => p.id)];

for (const width of [1280, 390]) {
  for (const platform of platforms) {
    for (const contentKind of ['live', 'video']) {
      test(`${platform}/${contentKind}/${width}: 暖色レポートの文字と暗色カードが読める`, async ({ page }) => {
        await page.setViewportSize({ width, height: 1000 });
        await page.route('**/*', route => route.abort()); // 合成データだけ。画像・外部通信は不要。
        const html = buildMarketingDashboardHtml(report, {
          platform, contentKind, commentsForAnalytics: comments, ...giftOpts,
          ...(contentKind === 'video' ? { videoReport: { platformId: platform, contentKind } } : {}),
        });
        await page.setContent(html);
        await page.addStyleTag({ content: '*{content-visibility:visible!important}' });
        await page.locator('details').evaluateAll(xs => xs.forEach(x => { x.open = true; }));
        await expect(page.locator('.mkt-atm-mood')).toBeVisible();
        await expect(page.locator('.mkt-atm-eb__n').first()).toBeVisible();
        const audit = await page.evaluate(() => {
          const rgb = s => (s.match(/[\d.]+/g) || []).map(Number);
          const over = (fg, bg) => bg.map((x, i) => x * (1 - (fg[3] ?? 1)) + fg[i] * (fg[3] ?? 1));
          const lum = c => c.map(x => x / 255).map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4)
            .reduce((sum, x, i) => sum + x * [.2126, .7152, .0722][i], 0);
          const weak = [], checked = new Set();
          for (const el of document.body.querySelectorAll('*')) {
            // SVG図と凡例の■は色見本。本文・ラベル・数値とは別に扱う。
            if ((el.closest('svg,script,style') || (el.matches('.mkt-leg-inline') && el.textContent.trim() === '■')) || !el.getClientRects().length) continue;
            const directText = Array.from(el.childNodes).some(n => n.nodeType === 3 && n.textContent.trim());
            const before = getComputedStyle(el, '::before');
            const hasBefore = !['none', 'normal', '""'].includes(before.content);
            if (!directText && !hasBefore) continue;
            // 絵文字だけの色見本は、CSS文字色ではなくカラーフォントで描かれる。
            if (/^[\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0F\u200D\s]+$/u.test(el.textContent)) continue;
            const layers = [];
            let solid = false;
            for (let p = el; p; p = p.parentElement) {
              const style = getComputedStyle(p);
              if (style.backgroundImage !== 'none') break; // グラデーションはこの検査の対象外。
              const color = rgb(style.backgroundColor);
              layers.push(color);
              if ((color[3] ?? 1) === 1) { solid = true; break; }
            }
            if (!solid) continue;
            const bg = layers.reverse().reduce((base, layer) => over(layer, base), [255, 255, 255]);
            const selector = el.tagName.toLowerCase() + '.' + el.className;
            for (const [name, color] of [
              ...(directText ? [[selector, getComputedStyle(el).color]] : []),
              ...(hasBefore ? [[selector + '::before', before.color]] : []),
            ]) {
              const a = lum(over(rgb(color), bg)), b = lum(bg);
              const ratio = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
              checked.add(name);
              if (ratio < 4.5) weak.push({ selector: name, ratio: Number(ratio.toFixed(2)) });
            }
          }
          return { weak: [...new Map(weak.map(x => [x.selector, x])).values()], checked: [...checked] };
        });
        for (const selector of ['p.mkt-atm-mood', 'h3.mkt-atm-h3', 'span.mkt-atm-eb__lab',
          'p.mkt-atm-eb__n', 'p.mkt-atm-barnote', 'span.mkt-atm-legend__kinds', 'p.mkt-atm-hint']) {
          expect(audit.checked).toContain(selector);
        }
        if (platform === 'niconico' && contentKind === 'live') expect(audit.checked).toContain('h4.mkt-cfa-delta__title');
        // 投稿のレポートは配信の章が無いぶん、見る文字の種類が少ない(47種)
        expect(audit.checked.length).toBeGreaterThan(platform === 'instagram' && contentKind === 'video' ? 40 : 60);
        expect(audit.weak).toEqual([]);
      });
    }
  }

}
