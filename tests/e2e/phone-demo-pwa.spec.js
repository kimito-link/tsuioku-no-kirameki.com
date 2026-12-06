import { test, expect } from '@playwright/test';
import { servePhoneDemo, origin } from './helpers/phoneDemoPage.js';
test.use({ isMobile: true, hasTouch: true, serviceWorkers: 'block' });

for (const width of [360, 390]) {
  test(`スマホ${width}px: 声ファイルなしでも端末音声へ渡り、ホーム画面用の設定を読める`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 844 });
    await page.addInitScript(() => {
      window.__demoSpoken = [];
      class Utterance { constructor(text) { this.text = text; } }
      Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: Utterance });
      Object.defineProperty(window, 'speechSynthesis', { value: {
        speak(u) { window.__demoSpoken.push({ length: u.text.length, lang: u.lang }); queueMicrotask(() => u.onend?.()); },
        cancel() {},
      } });
    });
    const host = await servePhoneDemo(page);
    await page.goto(origin + '/live-view?v=demo');
    const voice = page.locator('#lvWebVoiceBtn');
    await expect(voice).toBeVisible();
    await expect(voice).toHaveAttribute('aria-label', /この端末の声/);
    if (await voice.getAttribute('data-on') === '1') await voice.click();
    await page.evaluate(() => { window.__demoSpoken = []; });
    await voice.click();
    await expect(voice).toHaveAttribute('data-on', '1');
    await expect.poll(() => page.evaluate(() => window.__demoSpoken.length), { timeout: 20000 }).toBeGreaterThan(0);
    const spoken = await page.evaluate(() => window.__demoSpoken);
    expect(spoken.every(x => x.length > 0 && x.lang === 'ja-JP')).toBe(true);
    expect(host.voiceRequests()).toBe(0);
    expect(host.apiRequests).toEqual([]);
    const manifestUrl = await page.locator('link[rel="manifest"]').getAttribute('href');
    expect(manifestUrl).toBe('/app/app.webmanifest');
    const manifest = await page.evaluate(async url => (await fetch(url)).json(), manifestUrl);
    expect(manifest.display).toBe('standalone');
    expect(manifest.name).toBeTruthy();
    expect(manifest.icons.length).toBeGreaterThan(0);
    const images = await page.evaluate(async icons => Promise.all(icons.map(icon => new Promise(resolve => {
      const image = new Image(); image.onload = () => resolve({ sizes: icon.sizes, actual: `${image.naturalWidth}x${image.naturalHeight}` });
      image.onerror = () => resolve({ sizes: icon.sizes, actual: 'error' }); image.src = icon.src;
    }))), manifest.icons);
    expect(images.every(x => x.sizes === x.actual)).toBe(true);
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(`phone-demo-${width}.png`), fullPage: true });
  });
}
