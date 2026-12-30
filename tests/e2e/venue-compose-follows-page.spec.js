// 同じタブで録画とライブを行き来しても、会場の入力欄が今のページに合う(2026-12-27)。
//   会場は作り直さないので、録画で開いた会場には、ライブへ移っても入力欄が出なかった。
import { test, expect } from './fixtures.js';

const LIVE = 'https://www.twitch.tv/testchan';
const VOD = 'https://www.twitch.tv/videos/2942148710';

for (const [name, first, second] of [['録画から', VOD, LIVE], ['ライブから', LIVE, VOD]]) {
  test(`${name}開いて行き来しても、入力欄はライブだけに出る`, async ({ context }) => {
    test.setTimeout(90_000);
    await context.addInitScript(() => { if (window.speechSynthesis) window.speechSynthesis.speak = () => {}; });
    await context.route(/^https:/, (r) => (r.request().resourceType() === 'document'
      ? r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>見本</title><video></video>' })
      : r.abort()));
    const page = await context.newPage();
    await page.goto(first);
    await page.locator('button', { hasText: '会場モード' }).first().click({ timeout: 30_000 });
    const compose = page.locator('.nlsb-compose');
    const shown = (url) => (url === LIVE ? expect(compose).toBeVisible({ timeout: 15_000 }) : expect(compose).toBeHidden({ timeout: 15_000 }));
    await expect(page.locator('.nlsb-root.nlsb-is-open')).toBeVisible();
    await shown(first);
    for (const url of [second, first, second]) {
      await page.evaluate((u) => history.pushState(null, '', u), url);
      await expect(async () => {
        const open = await page.locator('.nlsb-root.nlsb-is-open').count();
        if (!open) await page.locator('button', { hasText: '会場モード' }).first().click();
        expect(open).toBe(1);
      }).toPass({ timeout: 15_000 });
      await shown(url);
    }
  });
}
