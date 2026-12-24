// 配信者ごとの URL(/watch/user/<数字>)で開いても、放送IDが取れて送信欄が正しく出るか。通信は全て fixture で遮断する。
import { test, expect, chromium } from '@playwright/test';
import path from 'node:path';
import { browserWindow } from '../../scripts/lib/browser-window.mjs';

const extension = path.resolve('extension');
const PROGRAMS = { 111: ['lv888888888', 'ENDED'], 222: ['lv777777777', 'ON_AIR'] };
const pageHtml = ([id, status]) => {
  const data = { program: { nicoliveProgramId: id, status, title: '検証', beginTime: 1700000000, endTime: 1700003600, statistics: { watchCount: 100, commentCount: 2 }, supplier: { name: '配信者', programProviderId: '111' } } };
  return `<!doctype html><html><head><meta charset="utf-8"><title>検証</title></head><body><script id="embedded-data" data-props='${JSON.stringify(data)}'></script><h1>検証</h1><form id="e2e-comment-form" onsubmit="event.preventDefault(); document.title = this.querySelector('textarea').value; this.reset()"><textarea placeholder="コメントを入力" name="comment" rows="2"></textarea><button type="submit">コメント</button></form></body></html>`;
};

test('配信者ごとの URL: タイムシフトは理由だけ、生放送は送信した文がページへ渡る', async () => {
  test.setTimeout(240_000);
  const context = await chromium.launchPersistentContext('', { channel: 'chromium', ...browserWindow(),
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`] });
  try {
    await context.route('**/*', async (route) => {
      const u = new URL(route.request().url());
      if (!/^https?:$/.test(u.protocol)) return route.continue();
      const user = /^\/watch\/user\/(\d+)$/.exec(u.pathname)?.[1];
      if (u.hostname === 'live.nicovideo.jp' && user && route.request().resourceType() === 'document') {
        return route.fulfill({ status: 200, contentType: 'text/html', body: pageHtml(PROGRAMS[user]) });
      }
      return route.fulfill({ status: 204, body: '' });
    });
    const sw = context.serviceWorkers().find((w) => w.url().endsWith('/background.js')) || await context.waitForEvent('serviceworker');
    const base = `chrome-extension://${sw.url().split('/')[2]}`;
    const watch = await context.newPage();
    const panel = await context.newPage();

    await watch.goto('https://live.nicovideo.jp/watch/user/111?ref=x');
    await expect(watch).toHaveURL('https://live.nicovideo.jp/watch/lv888888888?ref=x');
    await watch.bringToFront();
    await panel.goto(`${base}/popup.html?inline=1&dock=sidepanel`);
    await expect(panel.locator('#postStatus')).toHaveText('タイムシフトではコメントを送れません。', { timeout: 45000 });
    await expect(panel.locator('#postStatus')).toBeVisible();
    for (const id of ['#commentInput', '#postCommentBtn', '#composeQuickOpenBtn', '#micQuickOpenBtn', '#composeQuickSheet']) {
      await expect(panel.locator(id)).toBeHidden();
    }
    await panel.screenshot({ path: '.artifacts/user-watch-timeshift.png' });
    await watch.bringToFront();
    await watch.getByRole('button', { name: '会場モード' }).click();
    await expect(watch.locator('.nls-ts-surface')).toBeVisible({ timeout: 45000 });
    await expect(watch.locator('.nlsb-compose')).toBeHidden();
    await watch.screenshot({ path: '.artifacts/user-watch-timeshift-venue.png' });

    await watch.goto('https://live.nicovideo.jp/watch/user/222');
    await expect(watch).toHaveURL('https://live.nicovideo.jp/watch/lv777777777');
    await watch.bringToFront();
    await panel.goto(`${base}/popup.html?inline=1&dock=sidepanel`);
    await expect(panel.locator('html')).not.toHaveAttribute('data-nl-timeshift');
    await panel.locator('#commentInput').fill('こんにちは', { timeout: 45000, force: true });
    await expect(panel.locator('#postCommentBtn')).toBeEnabled({ timeout: 45000 });
    await panel.screenshot({ path: '.artifacts/user-watch-live.png' });
    await panel.locator('#postCommentBtn').click();
    await expect(watch).toHaveTitle('こんにちは', { timeout: 30000 });
    await watch.bringToFront();
    await watch.getByRole('button', { name: '会場モード' }).click();
    await expect(watch.locator('.nlsb-compose')).toBeVisible({ timeout: 45000 });
  } finally { await context.close(); }
});
