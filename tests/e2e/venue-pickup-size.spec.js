/**
 * PICK UP の文字の大きさ(2026-12-19 りんく「好きなだけ大きく・最大は画面いっぱい・目が悪い人でも」)を実ブラウザで確かめる。
 * (1)「A＋」で文字が大きくなる (2)「最大」で窓いっぱいになり、はみ出さない (3)開き直しても同じ大きさ (4)「戻す」「A−」で元へ。
 */
import { test, expect } from './fixtures.js';

const KEY = 'nls_venue_pickup_scale_v1';

async function openVenue(context, page, size = { width: 1280, height: 800 }) {
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  const extensionId = new URL(sw.url()).hostname;
  const p = page || (await context.newPage());
  await p.setViewportSize(size);
  await p.goto(`chrome-extension://${extensionId}/venue.html?lv=lv348888888`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await p.waitForSelector('.nlsb-pickup', { state: 'attached', timeout: 30_000 });
  await p.evaluate(() => {
    const el = /** @type {HTMLElement} */ (document.querySelector('.nlsb-pickup'));
    el.removeAttribute('data-empty');
    el.dataset.nlPickupKey = 'size-test';
    el.querySelector('.nlsb-pickup__body').textContent = '目が悪くても読めるように大きくしたいコメントです。長めの文でも折り返して全部見えること';
    window.dispatchEvent(new Event('resize'));
  });
  await p.waitForTimeout(400);
  return p;
}

const measure = (page) => page.evaluate(() => {
  const el = /** @type {HTMLElement} */ (document.querySelector('.nlsb-pickup'));
  const body = el.querySelector('.nlsb-pickup__body');
  const r = el.getBoundingClientRect();
  return {
    font: parseFloat(getComputedStyle(body).fontSize),
    x: r.left, y: r.top, w: r.width, h: r.height,
    overflowX: el.scrollWidth - el.clientWidth,
    bodyCut: body.scrollWidth - body.clientWidth,
    vw: window.innerWidth, vh: window.innerHeight
  };
});

test('PICK UP: A＋で大きく、最大で窓いっぱい(はみ出さない)、開き直しても同じ、戻す/A−で元へ', async ({ context }) => {
  const page = await openVenue(context);
  const base = await measure(page);
  console.log('[pickup-size] base', JSON.stringify(base));
  expect(base.font).toBe(18);
  await expect(page.locator('.nlsb-pickup__size button')).toHaveCount(5);

  await page.getByRole('button', { name: 'A＋' }).click();
  await page.getByRole('button', { name: 'A＋' }).click();
  const bigger = await measure(page);
  console.log('[pickup-size] bigger', JSON.stringify(bigger));
  expect(bigger.font).toBeGreaterThan(27); // 18 × 1.25 × 1.25 ≈ 28
  expect(bigger.w).toBeGreaterThan(base.w);

  await page.getByRole('button', { name: '最大', exact: true }).click();
  const max = await measure(page);
  console.log('[pickup-size] max', JSON.stringify(max));
  expect(max.font).toBeGreaterThan(bigger.font * 1.5);
  expect(max.w).toBeGreaterThan(max.vw * 0.9);
  expect(max.h + 20).toBeGreaterThan(max.vh * 0.6);
  // 窓の中に丸ごと収まる(尻尾まで)・横にあふれない・本文は折り返して切れない
  expect(max.x).toBeGreaterThanOrEqual(0);
  expect(max.y).toBeGreaterThanOrEqual(0);
  expect(Math.round(max.x + max.w)).toBeLessThanOrEqual(max.vw);
  expect(Math.round(max.y + max.h + 20)).toBeLessThanOrEqual(max.vh);
  expect(max.overflowX).toBeLessThanOrEqual(1);
  expect(max.bodyCut).toBeLessThanOrEqual(1);
  await page.screenshot({ path: '.artifacts/pickup-size-max.png' });

  // 窓を小さくしても、はみ出さないところまで縮む
  await page.setViewportSize({ width: 800, height: 600 });
  await page.waitForTimeout(500);
  const small = await measure(page);
  console.log('[pickup-size] small window', JSON.stringify(small));
  expect(Math.round(small.y + small.h + 20)).toBeLessThanOrEqual(600);
  expect(Math.round(small.x + small.w)).toBeLessThanOrEqual(800);
  expect(small.overflowX).toBeLessThanOrEqual(1);

  // 開き直しても最大のまま(覚えている)
  const saved = await page.evaluate((k) => chrome.storage.local.get(k), KEY);
  expect(saved[KEY]).toBeGreaterThan(2);
  await openVenue(context, page);
  await expect.poll(async () => (await measure(page)).font).toBeGreaterThan(bigger.font * 1.5);

  // 戻す → いつもの 18px
  await page.getByRole('button', { name: '戻す' }).click();
  await expect.poll(async () => (await measure(page)).font).toBe(18);
  await expect(page.getByRole('button', { name: 'A−' })).toBeDisabled();

  // A＋ を1回 → A− を1回で元へ
  await page.getByRole('button', { name: 'A＋' }).click();
  expect((await measure(page)).font).toBeGreaterThan(22);
  await page.getByRole('button', { name: 'A−' }).click();
  expect((await measure(page)).font).toBe(18);
  // 大きさのボタンを押してもドラッグや発言パネルにならない(位置は自動のまま)
  expect(await page.evaluate(() => document.querySelector('.nlsb-pickup').hasAttribute('data-moved'))).toBe(false);
});

const cursorAt = async (page, x, y) => {
  await page.mouse.move(x, y);
  return page.evaluate(() => getComputedStyle(document.querySelector('.nlsb-pickup')).cursor);
};
const pull = async (page, from, by) => {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + by.x, from.y + by.y, { steps: 8 });
  await page.waitForTimeout(100);
  const during = await measure(page);
  await page.mouse.up();
  await page.waitForTimeout(100);
  return during;
};
const inWindow = (m) => {
  expect(m.x).toBeGreaterThanOrEqual(0);
  expect(m.y).toBeGreaterThanOrEqual(0);
  expect(Math.round(m.x + m.w)).toBeLessThanOrEqual(m.vw);
  expect(Math.round(m.y + m.h)).toBeLessThanOrEqual(m.vh);
  expect(m.overflowX).toBeLessThanOrEqual(1);
  expect(m.bodyCut).toBeLessThanOrEqual(1);
};

// 2026-12-27 りんく「pickupは ふちのところは 矢印キーで拡大縮小するタイプがよいかも？」
test('PICK UP: ふちと角に乗せると両矢印になり、引っぱると大きさが変わる。反対側は動かず、開き直しても同じ', async ({ context }) => {
  const page = await openVenue(context);
  const base = await measure(page);
  const midY = base.y + base.h / 2;
  expect(await cursorAt(page, base.x + base.w - 5, midY)).toBe('e-resize');
  expect(await cursorAt(page, base.x + 5, midY)).toBe('w-resize');
  expect(await cursorAt(page, base.x + base.w / 2, base.y + base.h - 4)).toBe('s-resize');
  expect(await cursorAt(page, base.x + base.w - 12, base.y + base.h - 12)).toBe('se-resize');
  expect(await cursorAt(page, base.x + base.w / 2, base.y + 14)).toBe('grab');

  // 右のふち: 幅がポインタについてきて、左のふちは動かない
  const wide = await pull(page, { x: base.x + base.w - 5, y: midY }, { x: 120, y: 0 });
  console.log('[pickup-edge] right', JSON.stringify(wide));
  expect(Math.abs(wide.x + wide.w - (base.x + base.w + 120))).toBeLessThanOrEqual(8);
  expect(Math.abs(wide.x - base.x)).toBeLessThanOrEqual(2);
  expect(wide.font).toBeGreaterThan(base.font);
  // 離しても変わらない
  const kept = await measure(page);
  expect([kept.font, Math.round(kept.x), Math.round(kept.w)]).toEqual([wide.font, Math.round(wide.x), Math.round(wide.w)]);

  // 右下の角: 窓が許すところまで大きくなり、はみ出さない
  const big = await pull(page, { x: kept.x + kept.w - 12, y: kept.y + kept.h - 12 }, { x: 60, y: 260 });
  console.log('[pickup-edge] corner', JSON.stringify(big));
  expect(big.font).toBeGreaterThan(wide.font * 1.3);
  expect(big.h).toBeGreaterThan(kept.h + 150);
  expect(big.h).toBeLessThanOrEqual(kept.h + 262);
  expect(Math.abs(big.y - kept.y)).toBeLessThanOrEqual(2);
  inWindow(big);

  // 開き直しても同じ大きさ
  await openVenue(context, page);
  await expect.poll(async () => Math.abs((await measure(page)).font - big.font)).toBeLessThan(1);

  // 下のふちを上へ: 小さくなる。小さくしすぎても、いつもの大きさで止まる
  const again = await measure(page);
  const less = await pull(page, { x: again.x + again.w / 2, y: again.y + again.h - 4 }, { x: 0, y: -100 });
  expect(less.font).toBeLessThan(again.font);
  expect(less.h).toBeLessThanOrEqual(again.h - 95);
  const least = await pull(page, { x: less.x + less.w / 2, y: less.y + less.h - 4 }, { x: 0, y: -less.h });
  expect(least.font).toBe(18);
  // ふちを引っぱっただけでは、別ウィンドウにも発言の一覧にもならない
  expect(context.pages().filter((p) => p.url().includes('pickup.html')).length).toBe(0);
});

// 2026-12-28 角を引くと、1コマに10回前後も文字を並べ直して、遅い PC で 14 コマ/秒まで落ちていた
test('PICK UP: 角を引いている間、1コマに大きさを試すのは数回まで。止めるとぴったりになる', async ({ context }) => {
  const page = await openVenue(context);
  const base = await measure(page);
  const from = { x: base.x + base.w - 12, y: base.y + base.h - 12 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 6, from.y + 10);
  await page.evaluate(() => {
    const el = document.querySelector('.nlsb-pickup');
    const sizeIn = (css) => /--nlsb-pickup-s:\s*([\d.]+)/.exec(css || '')?.[1];
    window.__tries = [];
    new MutationObserver((list) => {
      const sizes = [...list.map((m) => sizeIn(m.oldValue)), sizeIn(el.getAttribute('style'))];
      const tries = sizes.filter((s, i) => i && s !== sizes[i - 1]).length;
      if (tries) window.__tries.push(tries);
    }).observe(el, { attributes: true, attributeFilter: ['style'], attributeOldValue: true });
  });
  for (let i = 1; i <= 40; i += 1) {
    await page.mouse.move(from.x + 6 + i, from.y + 10 + i * 5);
    await page.evaluate(() => new Promise((r) => { requestAnimationFrame(r); }));
  }
  const tries = await page.evaluate(() => window.__tries.sort((a, b) => a - b));
  console.log('[pickup-edge] tries', JSON.stringify(tries));
  expect(tries.length).toBeGreaterThan(5);
  expect(tries[Math.floor(tries.length * 0.8)]).toBeLessThanOrEqual(3);

  await page.waitForTimeout(300);
  const still = await measure(page);
  await page.mouse.up();
  await page.waitForTimeout(100);
  const kept = await measure(page);
  expect([kept.font, Math.round(kept.w), Math.round(kept.h)]).toEqual([still.font, Math.round(still.w), Math.round(still.h)]);
  expect(kept.h).toBeLessThanOrEqual(base.h + 212);
  inWindow(kept);
});

test('PICK UP: 上と左のふちは、下と右を動かさずに広がる。狭い窓(480px)でも角から大きくできる', async ({ context }) => {
  const page = await openVenue(context);
  await pull(page, { x: 640, y: (await measure(page)).y + 14 }, { x: 0, y: 250 }); // 上に余地を作る
  const at = await measure(page);
  const up = await pull(page, { x: at.x + 12, y: at.y + 12 }, { x: -100, y: -90 });
  console.log('[pickup-edge] top-left', JSON.stringify([at, up]));
  expect(up.font).toBeGreaterThan(at.font);
  expect(Math.abs(up.x + up.w - (at.x + at.w))).toBeLessThanOrEqual(3);
  expect(Math.abs(up.y + up.h - (at.y + at.h))).toBeLessThanOrEqual(3);

  // 左右のふちで細くもできる。文字は 18px より小さくならず、全文が残る。「A−」でいつもの幅へ戻る
  await openVenue(context, page);
  const start = await measure(page);
  const thin = await pull(page, { x: start.x + start.w - 5, y: start.y + start.h / 2 }, { x: -(start.w - 420), y: 0 });
  console.log('[pickup-edge] thin', JSON.stringify(thin));
  expect(Math.abs(thin.w - 420)).toBeLessThanOrEqual(8);
  expect(thin.font).toBe(18);
  inWindow(thin);
  await page.getByRole('button', { name: 'A−' }).click();
  expect((await measure(page)).w).toBe(860);

  const narrow = await openVenue(context, page, { width: 480, height: 700 });
  const small = await measure(narrow);
  const grown = await pull(narrow, { x: small.x + small.w - 12, y: small.y + small.h - 12 }, { x: 0, y: 200 });
  console.log('[pickup-edge] 480', JSON.stringify([small, grown]));
  inWindow(grown);
  expect(grown.font).toBeGreaterThanOrEqual(small.font);
});

test('PICK UP: 枠を選んで矢印キーでも大きさが変わる。ページには届かない', async ({ context }) => {
  const page = await openVenue(context);
  await page.evaluate(() => { window.__keys = 0; document.addEventListener('keydown', () => { window.__keys += 1; }); });
  const base = await measure(page);
  await page.mouse.click(base.x + base.w / 2, base.y + 14);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowUp');
  const bigger = await measure(page);
  expect(bigger.font).toBeGreaterThan(27);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowLeft');
  expect((await measure(page)).font).toBe(18);
  expect(await page.evaluate(() => window.__keys)).toBe(0);
});
