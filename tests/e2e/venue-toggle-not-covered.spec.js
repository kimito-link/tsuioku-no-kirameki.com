// 「視聴ページを開いたらパネルを自動表示する」をオンにしていると、パネルは先に画面の下いっぱいへ出て、
// あとからプレイヤーの下へ移る。その間も会場ボタンが見えて押せること(2026-12-28 まれに押しても開かなかった)。
import { test, expect, enableInlinePanelAutoshow } from './fixtures.js';
import { E2E_MOCK_WATCH_URL } from './constants.js';

test('パネルが画面の下に出ている間も、会場ボタンは隠れず、押すと会場が開く', async ({ context }) => {
  await enableInlinePanelAutoshow(context);
  const page = await context.newPage();
  await page.addInitScript(() => {
    /** @type {{ dockFrames: number, covered: string[] }} */
    const seen = { dockFrames: 0, covered: [] };
    Object.assign(window, { __toggleSeen: seen });
    const look = () => {
      const button = document.querySelector('.nlsb-toggle');
      const panel = document.getElementById('nls-inline-popup-iframe')?.getBoundingClientRect();
      const r = button?.getBoundingClientRect();
      if (r?.width && panel?.height && panel.right > r.left && panel.top < r.bottom && panel.bottom > r.top) {
        seen.dockFrames += 1;
        const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        if (top !== button) seen.covered.push(top?.id || top?.className || '');
      }
      requestAnimationFrame(look);
    };
    look();
  });
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
  const seen = () => page.evaluate(() => /** @type {any} */ (window).__toggleSeen);
  await expect.poll(async () => (await seen()).dockFrames, { timeout: 30_000, message: 'パネルが会場ボタンの所に出る' }).toBeGreaterThan(0);
  await page.screenshot({ path: test.info().outputPath('docked.png') });
  await page.locator('.nlsb-toggle').click();
  await expect(page.locator('html')).toHaveClass(/nlsb-venue-open/);
  expect((await seen()).covered).toEqual([]);
});
