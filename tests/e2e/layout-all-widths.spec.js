/**
 * 拡張の全画面を窓の幅6つで開き、崩れを見つけたら部品の名前で赤にする計器
 * (2026-12-20 りんく「どのウィンドウサイズでみてもレスポンシブで綺麗に見えるか」「テキストの位置」「文字サイズ」)。
 * 見るもの(tests/e2e/layoutAudit.js): ページの横スクロール・窓からはみ出す部品・10px 未満の文字・1行の入力欄の文字が縦の中央にない。
 * 会場(視聴ページの中)の重なりは venue-fit.spec.js が受け持つ。ここでは会場の送信欄の文字の位置だけ見る。
 */
import { test, expect } from './fixtures.js';
import { E2E_MOCK_WATCH_URL } from './constants.js';
import { openInlineVenue } from './venueProbe.js';
import { auditLayout } from './layoutAudit.js';

const PAGES = [
  'popup.html',
  'sidepanel.html',
  'status.html',
  'venue.html?lv=lv888888888',
  'comeview.html',
  'live-view.html',
  'marketing-export.html',
  'yt-sidepanel.html',
  'yt-venue.html?lv=lv909222920668',
  'yt-comeview.html',
  'yt-marketing-export.html',
  'voice-native-guide.html',
  'pickup.html',
  'welcome.html'
];
const SIZES = [
  [320, 640],
  [400, 800],
  [600, 800],
  [900, 700],
  [1280, 800],
  [1920, 1080]
];

async function extensionId(context) {
  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker', { timeout: 60_000 }));
  return { sw, id: new URL(sw.url()).hostname };
}

test('全画面 × 窓の幅6つで横スクロール・はみ出し・小さすぎる文字・入力欄の文字の位置が崩れない', async ({ context }) => {
  test.setTimeout(600_000);
  const { sw, id } = await extensionId(context);
  await sw.evaluate(async () => {
    const now = Date.now();
    const rows = Array.from({ length: 40 }, (_, i) => ({
      id: `c${i}`,
      commentNo: String(i + 1),
      text: `とてもながいコメントですよろしくおねがいしますこんにちは ${i}`,
      liveId: 'lv888888888',
      userId: String(100000 + (i % 20)),
      nickname: `ユーザー名がちょっと長い人${i % 20}`,
      capturedAt: now - (40 - i) * 1000
    }));
    await chrome.storage.local.set({ nls_comments_lv888888888: rows, nls_recording_enabled: true });
  });
  const page = await context.newPage();
  const problems = [];
  for (const path of PAGES) {
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      await page.goto(`chrome-extension://${id}/${path}`, { waitUntil: 'load', timeout: 30_000 });
      await page.waitForTimeout(1200);
      const r = await page.evaluate(auditLayout);
      const where = `${path} ${width}x${height}`;
      if (r.pageScrollX) problems.push(`${where}: ページが横に ${r.pageScrollX}px はみ出す(${r.scrollCulprits.join(' / ') || '原因の部品は見つからず'})`);
      for (const o of r.offscreen) problems.push(`${where}: ${o.el} が窓の外(${o.left}〜${o.right}px)`);
      for (const t of r.tinyText) problems.push(`${where}: ${t.el} の文字が ${t.fontSize}px「${t.text}」`);
      for (const i of r.inputOffCenter) problems.push(`${where}: ${i.el} の文字が縦の中央にない(上 ${i.paddingTop}px / 下 ${i.paddingBottom}px)`);
    }
  }
  expect(problems, problems.join('\n')).toEqual([]);
});

test('状態の画面は、計器の値に切れ目の無い長い語が入っても横にはみ出さない', async ({ context }) => {
  const { id } = await extensionId(context);
  const page = await context.newPage();
  await page.setViewportSize({ width: 400, height: 800 });
  await page.goto(`chrome-extension://${id}/status.html`, { waitUntil: 'load', timeout: 30_000 });
  await expect(page.locator('.hc-val').first()).toBeAttached({ timeout: 20_000 });
  // 値は計器しだいで長い関数名になる(renderCommentTicker など)。中身の運に任せず、長い語を入れてその場で測る
  const measure = () => page.evaluate(() => {
    const val = document.querySelector('.hc-val');
    if (val) val.textContent = '0%を計測 / 最も使うのは renderCharacterReactionPanelAndCommentTicker';
  }).then(() => page.evaluate(auditLayout));
  const fixed = await measure();
  expect(fixed.scrollCulprits, fixed.scrollCulprits.join('\n')).toEqual([]);
  expect(fixed.pageScrollX).toBe(0);
  // 計器が原因を名指しできること(折り返しを外すと、文字だけが外へ出た部品の名前が出る)
  await page.addStyleTag({ content: '.hc-val { overflow-wrap: normal !important; }' });
  const broken = await measure();
  expect(broken.pageScrollX).toBeGreaterThan(0);
  expect(broken.scrollCulprits.join('\n')).toContain('hc-val');
});

test('会場の送信欄は「ここから発言」と残り文字が縦の中央にある(窓の幅3つ)', async ({ context }) => {
  const page = await context.newPage();
  for (const [width, height] of [[480, 800], [900, 700], [1280, 800]]) {
    await page.setViewportSize({ width, height });
    await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'load', timeout: 60_000 });
    await openInlineVenue(page);
    const input = page.locator('.nlsb-compose-input').first();
    await expect(input).toBeVisible({ timeout: 20_000 });
    const m = await input.evaluate((el) => {
      const cs = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      const counter = el.parentElement?.querySelector('.nlsb-compose-counter');
      const cr = counter && !(/** @type {HTMLElement} */ (counter).hidden) ? counter.getBoundingClientRect() : null;
      return {
        top: parseFloat(cs.paddingTop),
        bottom: parseFloat(cs.paddingBottom),
        boxMid: box.top + box.height / 2,
        counterMid: cr ? cr.top + cr.height / 2 : null
      };
    });
    expect(Math.abs(m.top - m.bottom), `${width}px: 上 ${m.top} / 下 ${m.bottom}`).toBeLessThanOrEqual(4);
    if (m.counterMid !== null) expect(Math.abs(m.counterMid - m.boxMid), `${width}px: 残り文字が中央からずれる`).toBeLessThanOrEqual(3);
  }
});

test('コメビュで切れ目の無い長い名前の人を開いても、閉じるボタンが窓の中に残る', async ({ context }) => {
  const { sw, id } = await extensionId(context);
  await sw.evaluate(async () => {
    await chrome.storage.local.set({
      nls_comments_lv888888888: [{ id: 'c1', commentNo: '1', text: 'こんばんは', liveId: 'lv888888888', userId: '100001', nickname: 'A'.repeat(66), capturedAt: Date.now() }]
    });
  });
  const page = await context.newPage();
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(`chrome-extension://${id}/comeview.html?lv=lv888888888`);
  await page.locator('#cvList .nl-tl-row__name').first().click({ position: { x: 5, y: 5 } });
  await expect(page.locator('#cvPanelTitle')).toContainText('AAAA');
  await expect(page.locator('#cvPanelClose')).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
