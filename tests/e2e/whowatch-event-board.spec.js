import { expect } from '@playwright/test';
import { readStreamSummary } from './readStreamSummary.js';
import { expectVenueEventBoard, openInlineVenue } from './venueProbe.js';
import { EVENT_BOARD, KEY, LIVE, LIVE_ID, PAGE_HTML, answerEvent, extWorker, test } from './whowatchPage.js';

test('コメントがまだ1件も無くても、会場にイベントの順位が出る', async ({ context }) => {
  await context.route('https://whowatch.tv/**', (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: PAGE_HTML }));
  await context.route('https://img.whowatch.tv/**', (route) => route.fulfill({ status: 404, body: '' }));
  await context.route('https://api.whowatch.tv/**', async (route) => {
    const headers = { 'Access-Control-Allow-Origin': 'https://whowatch.tv' };
    const u = new URL(route.request().url());
    if (await answerEvent(route, u, headers)) return;
    if (u.pathname !== `/lives/${LIVE_ID}`) return route.fulfill({ status: 404, headers, body: '' });
    return route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify({ live: LIVE('PUBLISHING'), comments: [], updated_at: 1000 }) });
  });
  const sw = await extWorker(context);
  const page = await context.newPage();
  await page.goto(`https://whowatch.tv/viewer/${LIVE_ID}`);
  await expect.poll(async () => (await readStreamSummary(sw, KEY))?.title, { timeout: 30_000 }).toBe('テストざつだん');
  await openInlineVenue(page);
  await expectVenueEventBoard(page, expect, { ...EVENT_BOARD, label: 'whowatch-no-comments' });
  await expect(page.locator('.nlsb-topbar-list')).toHaveText('コメントした人がここに並びます');
});
