/**
 * 会場の箱を動かしている間、ページ全体の描画の層を組み直さない(2026-12-28)。
 *   会社PC の本物の YouTube で、触らなければ毎秒 107〜133 コマなのに、動かしている間だけ 26〜40 コマに落ちた。
 *   1コマ動くたびに Layerize が走り、層の多いページほど遅い。時間は環境で変わるので、同じ回の中の一番重い組み直しと比べる。
 */
import { testOffline as test, expect } from './fixtures.js';
import { VID, routeDemoVideo } from '../../scripts/lib/demo-video-page.mjs';

test('層の多いページで会場を動かしても、毎コマの組み直しが起きない', async ({ context }) => {
  await routeDemoVideo(context);
  const page = await context.newPage();
  await page.goto(`https://www.youtube.com/watch?v=${VID}`);
  await page.evaluate(() => {
    const box = document.createElement('div');
    box.innerHTML = '<div style="display:inline-block;width:40px;height:30px;will-change:transform">a</div><div style="display:inline-block;width:40px;height:30px;overflow:scroll"><p>x<p>x<p>x</div>'.repeat(600);
    document.body.prepend(box); // 画面の外にあると描かれず、重くならない
  });
  await page.locator('.nlsb-toggle').click({ timeout: 30_000 });
  const grip = page.locator('.nlsb-move-grip');
  await expect(grip).toBeVisible();
  await page.waitForTimeout(3_000);
  const { x, y } = await grip.boundingBox();
  await page.mouse.move(x + 10, y + 5);
  await page.mouse.down();

  const cdp = await context.newCDPSession(page);
  const events = [];
  cdp.on('Tracing.dataCollected', ({ value }) => events.push(...value));
  await cdp.send('Tracing.start', { categories: 'devtools.timeline', transferMode: 'ReportEvents' });
  for (let i = 1; i <= 120; i += 1) {
    await page.mouse.move(x + 10 + i, y + 5 - i / 2);
    await page.waitForTimeout(16);
  }
  const done = new Promise((resolve) => { cdp.once('Tracing.tracingComplete', resolve); });
  await cdp.send('Tracing.end');
  await done;
  const moved = await page.locator('.nlsb-seating').evaluate((el) => getComputedStyle(el).translate);
  await page.mouse.up();

  expect(moved, 'つかめて動いている').toBe('120px -60px');
  expect(await page.locator('.nlsb-seating').evaluate((el) => el.style.translate), '離した所に残る').not.toBe('');
  const took = events.filter((e) => e.name === 'Layerize' && e.ph === 'X').map((e) => e.dur).sort((a, b) => b - a);
  // 組み直しは、起きれば動かした回数だけ起きる。40番目が軽ければ、毎コマは起きていない
  console.log(`層の組み直し: 重い順に40番目 ${took[40]}μs(一番重い回 ${took[0]}μs・${took.length}回)`);
  expect(took.length).toBeGreaterThan(40);
  expect(took[40]).toBeLessThan(took[0] / 3);
});
