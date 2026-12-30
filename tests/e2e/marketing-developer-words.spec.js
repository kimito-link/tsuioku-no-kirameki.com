// marketing-developer-words.spec.js — マーケ分析（詳しい分析も）に開発用の名前・社内の番号を出さない(2026-12-29)。
//   「再生位置（vpos）の三分割」「（ラテラル分析 L8）」「初コメント → 2 コメント目 latency」「liveId」「(p83)」
//   「（schemaVersion・report 形式）」などが出ていた。本物の buildMarketingDashboardHtml の出力を
//   スマホ(390)と PC(1280)の幅で開き、「詳しい分析（従来のグラフと表）」を押して開いてから、言い換えた見出しが読めて、
//   開発用の名前が画面の字に無いことを見る。
import { test, expect } from '@playwright/test';
import { aggregateMarketingReport } from '../../src/lib/marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../../src/lib/marketingChartsHtml.js';

const MIN = 60_000;
const T0 = Date.parse('2026-12-29T11:00:00.000Z');
const WORDS = ['www', '草', '8888', 'すごい', 'かわいい', 'こんばんは', '最高', 'えっ', 'おつ', 'ありがとう', '神回'];

/** @param {string} liveId @param {number} t0 @param {number} n @param {string[]} users @param {string} platform */
function rows(liveId, t0, n, users, platform) {
  return Array.from({ length: n }, (_, i) => ({
    id: `${liveId}-${i}`, liveId, commentNo: String(i + 1),
    text: i % 17 < 4 ? '神回' : WORDS[i % WORDS.length],
    userId: users[(i * 7) % users.length], nickname: `viewer-${(i * 7) % users.length}`,
    capturedAt: t0 + Math.floor((i / n) * 60 * MIN), vpos: Math.floor((i / n) * 360_000),
    ...(platform ? { ytKind: 'text', ytPlatform: platform } : {}),
  }));
}

/** @param {string} platform */
function html(platform) {
  const users = Array.from({ length: 30 }, (_, i) => (platform ? `UCu${1000 + i}` : String(100000 + i)));
  const liveId = platform ? 'lv900000000001' : 'lv351735139';
  const comments = rows(liveId, T0, 300, users.slice(0, 24), platform);
  const pastBroadcasts = [1, 2, 3].map((k) => ({
    liveId: platform ? `lv90000000000${1 + k}` : `lv35173${5139 - k}`,
    comments: rows(`p${k}`, T0 - k * 7 * 24 * 60 * MIN, 240, users.slice(4, 30), platform),
  }));
  const report = aggregateMarketingReport(comments, liveId, { contentKind: 'live' });
  return buildMarketingDashboardHtml(report, {
    ...(platform ? { platform } : {}), commentsForAnalytics: comments, pastBroadcasts, contentKind: 'live',
  });
}

/** @param {import('@playwright/test').Page} page @param {string} doc @param {number} width */
async function open(page, doc, width) {
  await page.setViewportSize({ width, height: 1000 });
  await page.route('**/*', (route) => route.abort()); // 合成データだけ。画像・外部通信は不要。
  await page.setContent(doc);
  await page.addStyleTag({ content: '*{content-visibility:visible!important}' });
  // 調べる章は「詳しい分析（従来のグラフと表）」の中。使う人が開いたときと同じに開く。
  await page.locator('#mkt-appendix > summary').click();
}

for (const platform of ['', 'youtube']) {
  for (const width of [390, 1280]) {
    test(`マーケ分析 ${platform || 'niconico'}/${width}: 詳しい分析の見出し・注記にラテラル分析の番号・latency・liveId・vpos などを出さない`, async ({ page }) => {
      await open(page, html(platform), width);
      const first = page.locator('#mkt-first-second h2');
      await first.scrollIntoViewIfNeeded();
      await expect(first).toHaveText('初コメント → 2 コメント目までの間隔');
      await expect(first).toBeVisible();
      await expect(page.locator('#mkt-opening-five h2')).toHaveText('冒頭 5 分の予兆 → ピーク');
      await expect(page.locator('#mkt-waveform thead th').nth(1)).toHaveText('配信');
      if (!platform) await expect(page.locator('#mkt-vpos h2')).toHaveText('再生位置の三分割');
      const text = await page.locator('body').innerText();
      for (const word of ['ラテラル', 'latency', 'liveId', 'userId', 'vpos', 'schemaVersion', '「base', 'Tier']) {
        expect(text, word).not.toContain(word);
      }
      expect(text).not.toMatch(/(?<![A-Za-z])L\d{1,2}(?!\d)/);
      expect(text).not.toMatch(/\(p\d+\)/);
    });
  }
}
