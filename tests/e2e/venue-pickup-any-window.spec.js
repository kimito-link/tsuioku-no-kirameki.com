/**
 * PICK UP が、どの窓の大きさでも見やすく出るかを実ブラウザで測る(2026-12-30)。
 *   小さい窓(320px)では本文が語の途中で折れ、狭い窓の「最大」では名前が「…」で切れ、
 *   大きいモニターでは、いつもの大きさが 860px・18px のままで画面に対して小さすぎた。
 * 寸法の決め方は venuePickupWindowScale(src/lib/venuePickupBanner.js)の1か所。
 */
import { test, expect } from './fixtures.js';
// 期待値はここで計算する(直す前のコードでも、読み込みで落ちずに赤くなるように)
const LINE_CHARS = 14;
const venuePickupWindowScale = (w, h) => Math.round(Math.min(16, Math.max(1, Math.min(w / 1280, h / 720))) * 100) / 100;

const LONG = 'Dラボ入会するのに料金表がたくさんあって、どれを選べばいいのか分からなくて迷っています';
const NAME = 'とても長い名前のひとです';
const SHOTS = process.env.VENUE_PICKUP_SHOTS || '';
const SIZES = [[320, 480], [390, 780], [480, 320], [480, 800], [720, 400], [800, 600], [1280, 720], [1280, 400], [1920, 1080], [2560, 1440], [3840, 2160], [1080, 1920]];

const measure = (page) => page.evaluate(() => {
  const root = document.querySelector('.nlsb-pickup');
  const body = root.querySelector('.nlsb-pickup__body');
  const meta = root.querySelector('.nlsb-pickup__meta');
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
  const grip = root.querySelector('.nlsb-pickup__grip')?.getBoundingClientRect();
  let textRight = 0;
  const w2 = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  for (let node = w2.nextNode(); node; node = w2.nextNode()) {
    for (let i = 0; i < node.data.length; i += 1) {
      const range = document.createRange();
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const r = range.getBoundingClientRect();
      if (grip && r.bottom > grip.top && r.top < grip.bottom) textRight = Math.max(textRight, r.right);
    }
  }
  const font = parseFloat(getComputedStyle(body).fontSize);
  return {
    lines: lines.map((l) => l.text),
    tight: root.hasAttribute('data-tight'),
    font,
    chars: b.width / font,
    cut: Math.max(root.scrollWidth - root.clientWidth, body.scrollWidth - body.clientWidth),
    nameCut: meta.scrollWidth - meta.clientWidth,
    name: meta.textContent,
    gripOverText: grip && getComputedStyle(root.querySelector('.nlsb-pickup__grip')).position === 'absolute' ? textRight > grip.left + 1 : false,
    inside: box.left >= -1 && box.right <= document.documentElement.clientWidth + 1 && box.top >= -1 && box.bottom <= innerHeight + 1
  };
});

test('PICK UP は、小さい窓・縦長・横長・大きいモニターのどれでも、全文と名前が読めて窓に収まる', async ({ context }) => {
  test.setTimeout(240_000);
  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || await context.waitForEvent('serviceworker', { timeout: 60_000 });
  const page = await context.newPage();
  await page.goto(`chrome-extension://${new URL(sw.url()).hostname}/venue.html?lv=lv348888888`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.nlsb-pickup', { state: 'attached', timeout: 30_000 });
  const say = (text) => page.evaluate(([t, name]) => {
    const el = /** @type {HTMLElement} */ (document.querySelector('.nlsb-pickup'));
    el.removeAttribute('data-empty');
    el.dataset.nlPickupKey = `${t}|${Math.random()}`;
    el.querySelector('.nlsb-pickup__meta').textContent = name;
    el.querySelector('.nlsb-pickup__face').removeAttribute('hidden');
    el.querySelector('.nlsb-pickup__body').textContent = t;
    window.dispatchEvent(new Event('resize'));
  }, [text, NAME]);

  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    for (const text of [LONG, 'ありがとう！']) {
      for (const button of ['', '最大']) {
        const at = `${width}x${height} ${text === LONG ? '長い発言' : '短い発言'} ${button || 'いつもの大きさ'}`;
        const back = page.getByRole('button', { name: '戻す', exact: true });
        if (await back.count()) await back.evaluate((b) => b.click());
        await say(text);
        if (button) await page.getByRole('button', { name: button, exact: true }).evaluate((b) => b.click());
        await page.waitForTimeout(200);
        const m = await measure(page);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/${width}x${height}-${text === LONG ? 'long' : 'short'}-${button || 'normal'}.png` });
        expect(m.lines.join(''), at).toBe(text);
        expect(m.cut, at).toBeLessThanOrEqual(1);
        expect(m.inside, at).toBe(true);
        expect(m.nameCut, `${at}: 名前が切れた`).toBeLessThanOrEqual(1);
        if (width > 720) expect(m.tight, `${at}: 広い窓で余白が詰まった`).toBe(false);
        expect(m.name, at).toBe(NAME);
        expect(m.gripOverText, `${at}: つまみが本文に重なった`).toBe(false);
        if (m.lines.length > 1) expect(m.chars, `${at}: 1行が細い`).toBeGreaterThanOrEqual(LINE_CHARS - 0.1);
        if (text === LONG) for (const word of ['料金表が', 'たくさん', '選べば', '迷って']) expect(m.lines.some((l) => l.includes(word)), `${at}: 「${word}」が割れた ${m.lines.join(' / ')}`).toBe(true);
        if (!button) {
          const want = 18 * venuePickupWindowScale(width, height);
          expect(m.font, `${at}: いつもの大きさ`).toBeGreaterThanOrEqual(Math.min(want, 18) - 0.5);
          expect(Math.abs(m.font - want), `${at}: いつもの大きさが窓に合っていない ${m.font} / ${want}`).toBeLessThanOrEqual(0.6);
        } else {
          expect(m.font, `${at}: 最大がいつもの大きさより小さい`).toBeGreaterThanOrEqual(18 * venuePickupWindowScale(width, height) - 0.6);
        }
      }
    }
  }
});
