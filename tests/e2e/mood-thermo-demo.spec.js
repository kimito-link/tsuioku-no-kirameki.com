// 場の空気の温度計(左=青=ネガティブ・右=赤=ポジティブ)と画面のふちの赤・青を、WEB 版のデモで確かめる。
// 2026-12-08 りんく「ポジティブなら全体が赤く・ネガティブなら全体が青く」「POP の場の空気が分かりにくい」。
import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { servePhoneDemo, origin } from './helpers/phoneDemoPage.js';
test.use({ isMobile: true, hasTouch: true, serviceWorkers: 'block' });

test('デモ: 場の空気は温度計1本と針・左がこん太、真ん中がりんく、右がたぬ姉', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await servePhoneDemo(page);
  // 共通の手伝いは配信の一覧だけを返すので、ここではリポの見本(鏡つき)をそのまま返す
  const demo = await readFile(new URL('../../app/demo/snapshot.json', import.meta.url), 'utf8');
  await page.route('**/app/demo/snapshot.json', (route) => route.fulfill({ contentType: 'application/json', body: demo }));
  await page.goto(origin + '/live-view?v=demo');
  const atm = page.locator('#liveStatCards [data-atmosphere-host]');
  await expect(atm).toBeVisible({ timeout: 20000 });
  await expect(atm.locator('.nlsb-atm__thermo .nlsb-atm__needle')).toHaveCount(1);
  await expect(atm.locator('.nlsb-atm__face')).toHaveCount(3);
  await expect(atm.locator('.nlsb-atm__ends')).toHaveCount(0);
  await expect(atm.locator('.nlsb-atm__seg')).toHaveCount(0);
  await expect(atm.locator('.nlsb-atm__temp')).toHaveText(/ポジティブ|ネガティブ|どちらでもない/);
  // 針の位置と言葉と画面のふちが同じ温度を指す
  const state = await page.evaluate(() => {
    const needle = document.querySelector('#liveStatCards .nlsb-atm__needle');
    const left = Number(/--nl-needle:([\d.]+)/.exec(needle?.getAttribute('style') || '')?.[1]) * 100;
    return { left, label: document.querySelector('#liveStatCards .nlsb-atm__temp')?.textContent || '', mood: document.documentElement.getAttribute('data-nl-mood') };
  });
  if (/ポジティブ/.test(state.label) && !/ネガ/.test(state.label)) { expect(state.left).toBeGreaterThan(55); }
  if (/ネガティブ/.test(state.label)) { expect(state.left).toBeLessThan(45); }
  if (state.label === 'ポジティブ' || state.label === 'ややポジティブ') expect(state.mood).toBe('pos');
  if (state.label === 'どちらでもない') expect(state.mood).toBeNull();
  await page.waitForTimeout(5000); // 読み込みの幕が消えるのを待って撮る
  // 針(今の位置)の上に言葉や顔が重ならない(2026-12-13 言葉が針を隠し、横の欄の幅 240〜520px で位置が見えなかった)。幕が消えてから見る
  for (const w of [280, 390]) {
    await page.setViewportSize({ width: w, height: 844 });
    await atm.scrollIntoViewIfNeeded();
    const seen = await atm.locator('.nlsb-atm__needle').evaluate((n) => {
      const r = n.getBoundingClientRect();
      return [r.top + 2, r.top + r.height / 2, r.bottom - 2].map((y) => { const e = document.elementFromPoint(r.left + r.width / 2, y); return e === n ? 'needle' : String(e?.className || e?.tagName || 'null').slice(0, 40); });
    });
    expect(seen, `幅 ${w}px で針の上に別の物が重なっている`).toEqual(['needle', 'needle', 'needle']);
  }
  await atm.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('mood-thermo-demo.png') });
  console.log('mood-thermo', JSON.stringify(state));
});
