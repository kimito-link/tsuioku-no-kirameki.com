/**
 * 横の欄の「TOPへ」: 下へ進んだときだけ右下に出て、鉛筆と重ならず、押すと一番上へ戻って消える。
 * 前の「ゆっくり下へ」は押すと自分も流れて消えた(2026-12-22 りんく)。同じ形に戻ったら赤にする。
 */
import { test, expect } from './fixtures.js';

const VIEWPORTS = [
  { width: 320, height: 640 },
  { width: 520, height: 800 }
];

// popup.html は横の欄の中と同じ開き方にする(素で開くと幅 340px 固定で、左右の余白はスクロールしない)
// 証拠の写真。CI の重い回では、開いた直後のタブがまだ描かれておらず
// 「Unable to capture screenshot」で落ちることがある(12/24 master と各 PR の e2e-part (4) で続いた)。前に出して1回だけ撮り直す
async function shot(page) {
  await page.bringToFront();
  try {
    return await page.screenshot();
  } catch {
    await page.waitForTimeout(500);
    return page.screenshot();
  }
}

for (const path of ['popup.html?inline=1&dock=sidepanel', 'yt-sidepanel.html']) {
  test(`${path}: 「TOPへ」は下へ進んでも見えていて、押すと一番上へ戻る`, async ({ context }, testInfo) => {
    const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker', { timeout: 60_000 }));
    const page = await context.newPage();
    const main = page.locator('.nl-main');
    const top = page.locator('#nlPopTopBtn');
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize(viewport);
      await page.goto(`chrome-extension://${new URL(sw.url()).hostname}/${path}`, { waitUntil: 'load' });
      await expect(top).toBeAttached({ timeout: 15_000 });
      // 記録の無い画面は短いので、中身の長さは試験側で足す。先頭に置くのは、カーソルの下に
      // 書く欄などの「中が流れる欄」が来ると、そちらがホイールを受けて位置が文字幅しだいで変わるため
      await main.evaluate((el) => {
        const filler = document.createElement('div');
        filler.style.cssText = 'height:3000px;flex:none';
        el.prepend(filler);
      });
      await expect(top).toBeHidden();
      await testInfo.attach(`${viewport.width}-top`, { body: await shot(page), contentType: 'image/png' });

      await main.evaluate((el) => { el.scrollTop = 900; });
      await expect(top).toBeInViewport({ ratio: 1 });
      await testInfo.attach(`${viewport.width}-down`, { body: await shot(page), contentType: 'image/png' });
      const a = await top.boundingBox();
      const b = await page.locator('#composeQuickOpenBtn').boundingBox();
      expect(a.y + a.height).toBeLessThanOrEqual(b.y);

      await top.click();
      await expect.poll(() => main.evaluate((el) => el.scrollTop)).toBe(0);
      await expect(top).toBeHidden();

      // 押したあと、カーソルを動かさずにまた下へ回せる(ボタンが出た所で止まらない)。鉛筆の上でも同じ
      for (const box of [a, b]) {
        await main.evaluate((el) => { el.scrollTop = 0; });
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        // 1回ごとに、回したぶん(100px)だけ進む(止まらない・二重に進まない)
        for (let px = 100; px <= 900; px += 100) {
          await page.mouse.wheel(0, 100);
          await expect.poll(() => main.evaluate((el) => el.scrollTop), `幅 ${viewport.width}・${box === a ? 'TOPへ' : '鉛筆'}の上で ${px}px`).toBe(px);
        }
      }
    }
  });
}
