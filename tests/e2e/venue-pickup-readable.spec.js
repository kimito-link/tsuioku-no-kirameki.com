/**
 * PICK UP の本文が、どの窓の幅・どの大きさでも読める形で出るかを実ブラウザで測る(2026-12-27)。
 * 狭い窓や「最大」で「料金表がた/くさん」と語の途中で折れ、1行が1〜4文字になっていた。
 */
import { test, expect } from './fixtures.js';
import { E2E_MOCK_WATCH_URL } from './constants.js';
import { openInlineVenue } from './venueProbe.js';
import { VENUE_PICKUP_LINE_CHARS } from '../../src/lib/venuePickupBanner.js';

const LONG = 'Dラボ入会するのに料金表がたくさんあって、どれを選べばいいのか分からなくて迷っています';
const NAME = 'とても長い名前のひとです とても長い名前のひとです';
const SHOTS = process.env.VENUE_PICKUP_SHOTS || '';

/** 本文の行・はみ出し・重なりを、描かれた位置から測る。 */
const measure = (page) => page.evaluate(() => {
  const root = document.querySelector('.nlsb-pickup');
  const body = root.querySelector('.nlsb-pickup__body');
  const lines = [];
  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    for (let i = 0; i < node.data.length; i += 1) {
      const range = document.createRange();
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const top = range.getBoundingClientRect().top;
      if (!lines.length || top > lines.at(-1).top + 4) lines.push({ top, text: '' });
      lines.at(-1).text += node.data[i];
    }
  }
  const box = root.getBoundingClientRect();
  const b = body.getBoundingClientRect();
  const size = root.querySelector('.nlsb-pickup__size').getBoundingClientRect();
  const bar = getComputedStyle(root.querySelector('.nlsb-pickup__size'));
  return {
    lines: lines.map((l) => l.text),
    chars: b.width / parseFloat(getComputedStyle(body).fontSize),
    cut: Math.max(root.scrollWidth - root.clientWidth, body.scrollWidth - body.clientWidth),
    inside: box.left >= -1 && box.right <= innerWidth + 1 && box.top >= -1 && box.bottom + 20 <= innerHeight + 1,
    sizeShown: Number(bar.opacity) > 0.9,
    sizeOverBody: Math.round(Math.min(size.right, b.right) - Math.max(size.left, b.left)) > 0 && Math.round(Math.min(size.bottom, b.bottom) - Math.max(size.top, b.top)) > 0
  };
});

test('PICK UP の本文は、窓の幅と大きさを変えても文節で折れ、全文が見え、ボタンが重ならない', async ({ context }) => {
  test.setTimeout(120_000);
  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || await context.waitForEvent('serviceworker', { timeout: 60_000 });
  const page = await context.newPage();
  await page.goto(`chrome-extension://${new URL(sw.url()).hostname}/venue.html?lv=lv348888888`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.nlsb-pickup', { state: 'attached', timeout: 30_000 });
  const say = (text, key) => page.evaluate(([t, name, k]) => {
    const el = /** @type {HTMLElement} */ (document.querySelector('.nlsb-pickup'));
    el.removeAttribute('data-empty');
    el.dataset.nlPickupKey = k;
    el.querySelector('.nlsb-pickup__meta').textContent = name;
    el.querySelector('.nlsb-pickup__face').removeAttribute('hidden');
    el.querySelector('.nlsb-pickup__body').textContent = t;
    window.dispatchEvent(new Event('resize'));
  }, [text, NAME, key]);

  for (const [width, height] of [[1280, 800], [800, 600], [721, 700], [720, 700], [480, 800], [390, 780]]) {
    await page.setViewportSize({ width, height });
    for (const button of ['', 'A＋', '最大']) {
      const at = `${width}px ${button || 'いつもの大きさ'}`;
      const back = page.getByRole('button', { name: '戻す', exact: true });
      await page.mouse.move(1, 1);
      if (await back.count()) await back.evaluate((b) => b.click());
      await say(LONG, at);
      if (button) await page.getByRole('button', { name: button, exact: true }).evaluate((b) => b.click());
      await page.waitForTimeout(150);
      const m = await measure(page);
      console.log('[pickup-readable]', at, JSON.stringify(m));
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${width}-${button || 'normal'}.png` });
      expect(m.lines.join(''), at).toBe(LONG);
      expect(m.cut, at).toBeLessThanOrEqual(1);
      expect(m.inside, at).toBe(true);
      expect(m.chars, at).toBeGreaterThanOrEqual(VENUE_PICKUP_LINE_CHARS - 0.1);
      for (const word of ['料金表が', 'たくさん', '選べば', '迷って']) expect(m.lines.some((l) => l.includes(word)), `${at}: 「${word}」が割れた ${m.lines.join(' / ')}`).toBe(true);

      // 触れて大きさのボタンが出ても、本文に重ならない
      await page.locator('.nlsb-pickup__body').hover();
      await expect.poll(async () => (await measure(page)).sizeShown, at).toBe(true);
      expect((await measure(page)).sizeOverBody, at).toBe(false);
    }
  }
});

test('縦に長いページでも、PICK UP の右端がスクロールバーに隠れない', async ({ context }) => {
  test.setTimeout(120_000);
  const page = await context.newPage();
  await page.setViewportSize({ width: 480, height: 800 });
  await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { document.body.style.minHeight = '3000px'; });
  test.skip(await page.evaluate(() => innerWidth === document.documentElement.clientWidth), 'スクロールバーが幅を取らない環境');
  await openInlineVenue(page);
  for (const button of ['', '最大']) {
    await page.evaluate((text) => {
      const el = /** @type {HTMLElement} */ (document.querySelector('.nlsb-pickup'));
      el.removeAttribute('data-empty');
      el.dataset.nlPickupKey = 'scrollbar-test';
      el.querySelector('.nlsb-pickup__body').textContent = text;
      // 映像の中央が右へ寄っているページと同じ形にする
      const v = document.createElement('video');
      v.style.cssText = 'position: fixed; left: 0; top: 300px; width: 900px; height: 300px;';
      document.body.append(v);
      window.dispatchEvent(new Event('resize'));
    }, LONG);
    if (button) await page.locator('.nlsb-pickup__size button', { hasText: button }).evaluate((b) => b.click());
    await page.waitForTimeout(200);
    const r = await page.evaluate(() => ({ right: document.querySelector('.nlsb-pickup').getBoundingClientRect().right, seen: document.documentElement.clientWidth }));
    console.log('[pickup-scrollbar]', button, JSON.stringify(r));
    expect(r.right).toBeLessThanOrEqual(r.seen + 1);
  }
});

test('PICK UP の URL は「/」の後ろで折れる', async ({ page }) => {
  const { build } = await import('esbuild');
  const out = await build({ entryPoints: ['src/lib/venuePickupBanner.js'], bundle: true, write: false, format: 'iife', globalName: 'P', logLevel: 'error' });
  await page.setViewportSize({ width: 390, height: 700 });
  await page.setContent('<html lang="en"><body style="margin:0"><div class="nlsb-root"></div></body></html>');
  await page.addScriptTag({ content: out.outputFiles[0].text });
  const url = 'https://www.youtube.com/channel/abc';
  const lines = await page.evaluate((text) => {
    const { createVenuePickupBanner, applyVenuePickupView, VENUE_PICKUP_CSS } = /** @type {any} */ (window).P;
    const style = document.createElement('style');
    style.textContent = VENUE_PICKUP_CSS;
    document.head.append(style);
    const els = createVenuePickupBanner(document);
    document.querySelector('.nlsb-root').append(els.root);
    applyVenuePickupView(els, { text, meta: 'ひと', empty: false });
    const tops = [...els.body.childNodes].filter((n) => n.nodeType === 3).map((n) => {
      const r = document.createRange();
      r.selectNodeContents(n);
      return { rects: r.getClientRects().length, text: n.data };
    });
    return { tops, whole: els.body.textContent };
  }, `${url} これ見て`);
  expect(lines.whole).toBe(`${url} これ見て`);
  expect(lines.tops.map((t) => t.text)).toEqual(['https://', 'www.youtube.com/', 'channel/', 'abc これ見て']);
  for (const t of lines.tops.slice(0, 3)) expect(t.rects, t.text).toBe(1);
});
