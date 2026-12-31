/**
 * PICK UP が、どの窓の大きさでも見やすく出るかを実ブラウザで測る(2026-12-30)。
 *   小さい窓(320px)では本文が語の途中で折れ、狭い窓の「最大」では名前が「…」で切れ、
 *   大きいモニターでは、いつもの大きさが 860px・18px のままで画面に対して小さすぎた。
 * 寸法の決め方は venuePickupWindowScale(src/lib/venuePickupBanner.js)の1か所。
 */
import { test, expect } from './fixtures.js';
// 期待値はここで計算する(直す前のコードでも、読み込みで落ちずに赤くなるように)
import { E2E_MOCK_WATCH_URL } from './constants.js';
import { openInlineVenue } from './venueProbe.js';
const LINE_CHARS = 14;
const venuePickupWindowScale = (w, h) => Math.round(Math.min(16, Math.max(1, Math.min(w / 1280, h / 720))) * 100) / 100;

const LONG = 'Dラボ入会するのに料金表がたくさんあって、どれを選べばいいのか分からなくて迷っています';
// いちばん小さい文字にしても低い窓に入りきらない長さ。2つ分では、CI の字体だと入りきって枠内スクロールにならない
const OVERFLOWING = LONG.repeat(6);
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

test('PICK UP は狭い窓でもつまみで動かせ、大きい窓では A− で小さくなり A＋ で戻る', async ({ context }) => {
  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || await context.waitForEvent('serviceworker', { timeout: 60_000 });
  const page = await context.newPage();
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto('chrome-extension://' + new URL(sw.url()).hostname + '/venue.html?lv=lv348888888');
  await page.waitForSelector('.nlsb-pickup', { state: 'attached', timeout: 30_000 });
  const root = page.locator('.nlsb-pickup');
  const say = () => page.evaluate((t) => {
    const el = /** @type {HTMLElement} */ (document.querySelector('.nlsb-pickup'));
    el.removeAttribute('data-empty');
    el.dataset.nlPickupKey = 'p' + Math.random();
    el.querySelector('.nlsb-pickup__body').textContent = t;
    window.dispatchEvent(new Event('resize'));
  }, LONG);
  const font = () => page.locator('.nlsb-pickup__body').evaluate((b) => parseFloat(getComputedStyle(b).fontSize));
  const drag = async (x, y, dx, dy) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 8 });
    await page.waitForTimeout(120);
    await page.mouse.up();
    await page.waitForTimeout(250);
  };

  // 低い窓では会場を動かすボタンとの重なりを避けて元の位置に戻ることがあるため、狭い縦長の窓で動かす
  await page.setViewportSize({ width: 320, height: 780 });
  await say();
  await page.waitForTimeout(250);
  await expect(root).toHaveAttribute('data-tight', '');
  const before = await root.boundingBox();
  const grip = await page.locator('.nlsb-pickup__grip').boundingBox();
  const gx = grip.x + grip.width / 2;
  const gy = grip.y + grip.height / 2;
  await page.mouse.move(gx, gy);
  await expect.poll(() => root.evaluate((el) => /** @type {HTMLElement} */ (el).style.cursor)).toBe('grab');
  await page.mouse.down();
  await page.mouse.move(gx, gy - 60, { steps: 8 });
  await page.waitForTimeout(120);
  const moved = await root.boundingBox();
  await page.mouse.up();
  await page.waitForTimeout(250);
  expect(moved.y).toBeLessThan(before.y - 30);
  expect(Math.round(moved.width)).toBe(Math.round(before.width));
  expect(Math.round(moved.height)).toBe(Math.round(before.height));
  const saved = await page.evaluate(() => chrome.storage.local.get(['nls_venue_pickup_pos_v1', 'nls_venue_pickup_scale_v1']));
  expect(saved.nls_venue_pickup_pos_v1).toBeTruthy();
  expect(saved.nls_venue_pickup_scale_v1 ?? 1).toBe(1);
  await page.setViewportSize({ width: 2560, height: 1440 });
  await page.waitForTimeout(250);
  await say();
  await page.waitForTimeout(250);
  const big = await root.boundingBox();
  await drag(big.x + big.width - 3, big.y + big.height / 2, 1150 - big.width, 0);
  await say();
  await page.waitForTimeout(250);
  const shrunk = await font();
  expect(shrunk).toBeLessThan(36);
  const smaller = page.getByRole('button', { name: 'A−' });
  const bigger = page.getByRole('button', { name: 'A＋' });
  await smaller.evaluate((b) => b.click());
  await page.waitForTimeout(200);
  const smallerFont = await font();
  expect(smallerFont).toBeLessThan(shrunk);
  expect(smallerFont).toBeGreaterThanOrEqual(18);
  await expect(bigger).toBeEnabled();
  await bigger.evaluate((b) => b.click());
  await page.waitForTimeout(200);
  expect(await font()).toBeGreaterThan(smallerFont);
});

/** 同じ発言のまま窓や映像を変える検査用。 */
const openReviewPage = async (context, size, inline = false) => {
  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || await context.waitForEvent('serviceworker', { timeout: 60_000 });
  const page = await context.newPage();
  await page.setViewportSize({ width: size[0], height: size[1] });
  if (inline) {
    await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => {
      const v = document.createElement('video');
      v.id = 'pickup-review-video';
      v.style.cssText = 'position:fixed;left:20px;top:20px;width:1000px;height:562px;background:#333;';
      document.body.append(v);
    });
    await openInlineVenue(page);
  } else {
    await page.goto('chrome-extension://' + new URL(sw.url()).hostname + '/venue.html?lv=lv348888888', { waitUntil: 'domcontentloaded' });
  }
  await page.waitForSelector('.nlsb-pickup', { state: 'attached', timeout: 30_000 });
  return page;
};
const frame = (page) => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(null)))));
const fixedSay = async (page, text = LONG, name = NAME) => {
  await page.evaluate(([t, n]) => {
    const el = /** @type {HTMLElement} */ (document.querySelector('.nlsb-pickup'));
    el.removeAttribute('data-empty');
    el.dataset.nlPickupKey = 'review-' + Math.random();
    el.querySelector('.nlsb-pickup__meta').textContent = n;
    el.querySelector('.nlsb-pickup__face').removeAttribute('hidden');
    el.querySelector('.nlsb-pickup__body').textContent = t;
    window.dispatchEvent(new Event('resize'));
  }, [text, name]);
  await page.waitForTimeout(200);
};
const geometry = (page) => page.evaluate(() => {
  const root = /** @type {HTMLElement} */ (document.querySelector('.nlsb-pickup'));
  const body = /** @type {HTMLElement} */ (root.querySelector('.nlsb-pickup__body'));
  const meta = /** @type {HTMLElement} */ (root.querySelector('.nlsb-pickup__meta'));
  const r = root.getBoundingClientRect();
  const m = meta.getBoundingClientRect();
  const b = body.getBoundingClientRect();
  const g = root.querySelector('.nlsb-pickup__grip').getBoundingClientRect();
  const v = document.querySelector('#pickup-review-video')?.getBoundingClientRect();
  const font = parseFloat(getComputedStyle(body).fontSize);
  return {
    left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height,
    font, chars: b.width / font, tight: root.hasAttribute('data-tight'),
    text: body.textContent, name: meta.textContent, key: root.dataset.nlPickupKey,
    inside: r.left >= -1 && r.right <= document.documentElement.clientWidth + 1 && r.top >= -1 && r.bottom + 20 <= innerHeight + 1,
    contentInside: b.left >= r.left - 1 && b.right <= r.right + 1 && b.bottom <= r.bottom + 1 && m.left >= r.left - 1 && m.right <= r.right + 1 && m.bottom <= r.bottom + 1,
    cut: Math.max(root.scrollWidth - root.clientWidth, body.scrollWidth - body.clientWidth, meta.scrollWidth - meta.clientWidth),
    gripInside: g.left >= r.left - 1 && g.right <= r.right + 1 && g.top >= r.top - 1 && g.bottom <= r.bottom + 1,
    video: v ? { left: v.left, right: v.right, width: v.width } : null
  };
});
const press = async (page, index) => {
  await page.locator('.nlsb-pickup__size button').nth(index).evaluate((b) => /** @type {HTMLElement} */ (b).click());
  await page.waitForTimeout(120);
};

test('PICK UP は 3840x2160 でも A−・矢印キー・ふちでいつもの大きさより小さくでき、覚えて戻せる', async ({ context }) => {
  const page = await openReviewPage(context, [3840, 2160]);
  await fixedSay(page, 'ありがとう！');
  const initial = await geometry(page);
  expect(initial.font).toBe(54);
  await expect(page.locator('.nlsb-pickup__size button').nth(0)).toBeEnabled();
  await press(page, 0);
  const smaller = await geometry(page);
  expect(smaller.font).toBeLessThan(initial.font);
  await page.locator('.nlsb-pickup').evaluate((el) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })));
  await frame(page);
  const arrow = await geometry(page);
  expect(arrow.font).toBeLessThan(smaller.font);

  const current = await page.locator('.nlsb-pickup').boundingBox();
  const x = current.x + current.width - 3;
  const y = current.y + current.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 300, y, { steps: 6 });
  await page.waitForTimeout(150);
  await page.mouse.up();
  await page.waitForTimeout(250);
  const dragged = await geometry(page);
  expect(dragged.font).toBeLessThan(arrow.font);
  expect(dragged.font).toBeGreaterThanOrEqual(18);
  await page.waitForTimeout(200);
  expect((await geometry(page)).font).toBeCloseTo(dragged.font, 1);
  await expect.poll(() => page.evaluate(async () => (await chrome.storage.local.get('nls_venue_pickup_scale_v1')).nls_venue_pickup_scale_v1)).toBeLessThan(1);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.nlsb-pickup', { state: 'attached' });
  await fixedSay(page, 'ありがとう！');
  expect((await geometry(page)).font).toBeCloseTo(dragged.font, 0);
  await press(page, 1);
  expect((await geometry(page)).font).toBeGreaterThan(dragged.font);
});

test('PICK UP のいつもの幅は映像の内側に収まり、映像だけが変わっても同じ発言のまま合わせ直す', async ({ context }) => {
  const page = await openReviewPage(context, [1920, 1080], true);
  await fixedSay(page);
  const key = (await geometry(page)).key;
  for (const [vw, vh, width] of [[1920, 1080, 1000], [1920, 1080, 700], [1920, 1080, 1600], [3840, 2160, 1000], [3840, 2160, 500], [3840, 2160, 3000], [1280, 720, 1000]]) {
    await page.setViewportSize({ width: vw, height: vh });
    await page.evaluate(([w]) => {
      const v = /** @type {HTMLElement} */ (document.querySelector('#pickup-review-video'));
      v.style.left = '20px';
      v.style.width = w + 'px';
    }, [width]);
    await page.waitForTimeout(250);
    const m = await geometry(page);
    const at = vw + 'x' + vh + ' 映像 ' + width + ' ' + JSON.stringify(m);
    expect(m.key, at).toBe(key);
    expect(m.width, at).toBeLessThanOrEqual(width - 24 + 1);
    expect(m.left, at).toBeGreaterThanOrEqual(m.video.left - 1);
    expect(m.right, at).toBeLessThanOrEqual(m.video.right + 1);
    expect(m.inside, at).toBe(true);
    expect(m.chars, at).toBeGreaterThanOrEqual(LINE_CHARS - 0.1);
    expect(m.cut, at).toBeLessThanOrEqual(1);
  }
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.evaluate(() => { /** @type {HTMLElement} */ (document.querySelector('#pickup-review-video')).style.width = '700px'; });
  await page.waitForTimeout(250);
  await expect(page.locator('.nlsb-pickup__size button').nth(1)).toBeEnabled();
  await press(page, 2);
  const max = await geometry(page);
  expect(max.width).toBeGreaterThan(700);
  expect(max.inside).toBe(true);
  await press(page, 2);
  expect((await geometry(page)).width).toBeLessThanOrEqual(676 + 1);
});

test('PICK UP は低い窓・とても狭い窓でも長い名前と本文を尻尾まで収め、広げると元の大きさに戻る', async ({ context }) => {
  const page = await openReviewPage(context, [320, 200]);
  const name = 'とても長い名前のひとです ・ ID:123456789012345';
  await fixedSay(page, LONG, name);
  const key = (await geometry(page)).key;
  for (const [width, height] of [[320, 200], [240, 400], [240, 200], [280, 600], [480, 320], [1280, 720], [320, 200]]) {
    await page.setViewportSize({ width, height });
    await frame(page);
    for (const phase of ['直後', '落ち着いた後']) {
      if (phase !== '直後') await page.waitForTimeout(200);
      const m = await geometry(page);
      const at = width + 'x' + height + ' ' + phase + ' ' + JSON.stringify(m);
      expect(m.key, at).toBe(key);
      expect(m.text, at).toBe(LONG);
      expect(m.name, at).toBe(name);
      expect(m.inside, at).toBe(true);
      expect(m.contentInside, at).toBe(true);
      expect(m.gripInside, at).toBe(true);
      expect(m.cut, at).toBeLessThanOrEqual(1);
      expect(m.chars, at).toBeGreaterThanOrEqual(LINE_CHARS - 0.1);
      expect((await measure(page)).gripOverText, at).toBe(false);
      if (width === 1280) expect(m.font, at).toBe(18);
    }
  }
  const stored = await page.evaluate(async () => (await chrome.storage.local.get('nls_venue_pickup_scale_v1')).nls_venue_pickup_scale_v1);
  expect(stored ?? 1).toBe(1);
});

test('PICK UP はわずかに狭い窓で余白だけを足りない分だけ詰め、帯を急に広げない', async ({ context }) => {
  const page = await openReviewPage(context, [347, 600]);
  await fixedSay(page);
  const before = await geometry(page);
  await page.setViewportSize({ width: 345, height: 600 });
  await page.waitForTimeout(200);
  const after = await geometry(page);
  expect(after.width).toBeLessThanOrEqual(before.width + 1);
  expect(after.chars).toBeGreaterThanOrEqual(LINE_CHARS - 0.1);
  expect((await measure(page)).gripOverText).toBe(false);
  let previous = after;
  for (const width of [340, 330, 320, 310, 300, 290, 280]) {
    await page.setViewportSize({ width, height: 600 });
    await page.waitForTimeout(150);
    const m = await geometry(page);
    expect(m.width, width + 'px ' + JSON.stringify(m)).toBeLessThanOrEqual(previous.width + 1);
    expect(m.chars, width + 'px').toBeGreaterThanOrEqual(LINE_CHARS - 0.1);
    expect(m.inside).toBe(true);
    previous = m;
  }
});

test('PICK UP は同じ発言のまま窓を往復しても、描く前に大きさと余白を合わせ直す', async ({ context }) => {
  const page = await openReviewPage(context, [1280, 720]);
  await fixedSay(page);
  const key = (await geometry(page)).key;
  for (const [width, height, font] of [[320, 480, 18], [1280, 720, 18], [1920, 1080, 27], [3840, 2160, 54], [480, 320, 18], [1279, 720, 18], [1280, 720, 18]]) {
    await page.setViewportSize({ width, height });
    await frame(page);
    const a = await geometry(page);
    await page.waitForTimeout(200);
    const b = await geometry(page);
    const at = width + 'x' + height + ' ' + JSON.stringify({ a, b });
    expect(a.key, at).toBe(key);
    expect(a.inside, at).toBe(true);
    expect(b.inside, at).toBe(true);
    expect(Math.abs(a.font - font), at).toBeLessThanOrEqual(0.6);
    expect(Math.abs(a.font - b.font), at).toBeLessThanOrEqual(0.1);
    expect(Math.abs(a.width - b.width), at).toBeLessThanOrEqual(1);
    expect(a.tight, at).toBe(b.tight);
    if (width > 720) expect(a.tight, at).toBe(false);
  }
  await page.setViewportSize({ width: 480, height: 320 });
  await frame(page);
  for (let i = 0; i < 5; i += 1) await press(page, 1);
  const enlarged = await geometry(page);
  expect(enlarged.inside).toBe(true);
  expect(enlarged.tight).toBe(false);
  expect(enlarged.chars).toBeGreaterThanOrEqual(LINE_CHARS - 0.1);
});

test('PICK UP はスクロールバーだけで使える幅が変わっても、同じ発言のまま倍率を合わせる', async ({ context }) => {
  const page = await openReviewPage(context, [1920, 1080]);
  await fixedSay(page);
  await page.evaluate(() => {
    document.documentElement.style.setProperty('overflow-y', 'scroll', 'important');
    document.body.style.setProperty('min-height', '3000px', 'important');
  });
  await page.waitForTimeout(250);
  const sizes = await page.evaluate(() => ({ inner: innerWidth, client: document.documentElement.clientWidth }));
  test.skip(sizes.inner === sizes.client, 'スクロールバーが幅を取らない環境');
  await page.evaluate(() => window.dispatchEvent(new Event('resize')));
  await frame(page);
  const want = 18 * venuePickupWindowScale(sizes.client, 1080);
  expect(Math.abs((await geometry(page)).font - want)).toBeLessThanOrEqual(0.1);
});

test('PICK UP は大きい窓で映像が細くても A＋ と矢印で1段ずつ大きくなり、覚えた大きさを下げない', async ({ context }) => {
  const page = await openReviewPage(context, [3840, 2160], true);
  await page.evaluate(() => { /** @type {HTMLElement} */ (document.querySelector('#pickup-review-video')).style.width = '500px'; /** @type {HTMLElement} */ (document.querySelector('#pickup-review-video')).style.height = '281px'; });
  await fixedSay(page);
  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || await context.waitForEvent('serviceworker');
  const stored = () => sw.evaluate(async () => (await chrome.storage.local.get('nls_venue_pickup_scale_v1')).nls_venue_pickup_scale_v1 ?? 1);
  const bigger = page.locator('.nlsb-pickup__size button').nth(1);
  let previous = await geometry(page);
  let saved = await stored();
  expect(previous.font).toBeLessThan(18 * venuePickupWindowScale(3840, 2160) - 1);
  for (let i = 0; i < 3; i += 1) {
    await page.locator('.nlsb-pickup').hover();
    await expect(bigger, 'A＋ ' + (i + 1) + ' 回目').toBeEnabled();
    await bigger.click();
    await page.waitForTimeout(250);
    const now = await geometry(page);
    const nextSaved = await stored();
    const at = 'A＋ ' + (i + 1) + ' 回目 ' + JSON.stringify({ previous, now });
    expect(now.font, at).toBeGreaterThan(previous.font + 0.5);
    expect(now.font, at).toBeLessThanOrEqual(previous.font * 1.35);
    expect(now.width, at).toBeLessThanOrEqual(previous.width * 1.35);
    expect(nextSaved, 'A＋ ' + (i + 1) + ' 回目の保存').toBeGreaterThanOrEqual(saved - 0.0001);
    previous = now;
    saved = nextSaved;
  }
  await page.locator('.nlsb-pickup').focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(250);
  const arrow = await geometry(page);
  expect(arrow.font).toBeGreaterThan(previous.font + 0.5);
  expect(arrow.font).toBeLessThanOrEqual(previous.font * 1.35);
  expect(arrow.width).toBeLessThanOrEqual(previous.width * 1.35);
  expect(await stored()).toBeGreaterThanOrEqual(saved - 0.0001);

  const smaller = page.locator('.nlsb-pickup__size button').nth(0);
  let beforeDown = arrow;
  for (let i = 0; i < 2; i += 1) {
    await page.locator('.nlsb-pickup').hover();
    await expect(smaller, 'A− ' + (i + 1) + ' 回目').toBeEnabled();
    await smaller.click();
    await page.waitForTimeout(250);
    const now = await geometry(page);
    const at = 'A− ' + (i + 1) + ' 回目 ' + JSON.stringify({ beforeDown, now });
    expect(now.font, at).toBeLessThan(beforeDown.font - 0.4);
    expect(now.font, at).toBeGreaterThanOrEqual(beforeDown.font / 1.35 - 0.2);
    expect(now.width, at).toBeGreaterThanOrEqual(beforeDown.width / 1.35 - 2);
    beforeDown = now;
  }

  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.evaluate(() => {
    const v = /** @type {HTMLElement} */ (document.querySelector('#pickup-review-video'));
    v.style.width = '1000px';
    v.style.height = '562px';
  });
  await page.waitForTimeout(300);
  const moved = await geometry(page);
  const wideSaved = await sw.evaluate(async () => (await chrome.storage.local.get('nls_venue_pickup_wide_v1')).nls_venue_pickup_wide_v1 ?? null);
  // 自分で広げた幅は残ってよいが、いつもの大きさへ戻したあとは映像を超えない
  const reset = page.locator('.nlsb-pickup__size button').nth(2);
  await page.locator('.nlsb-pickup').hover();
  if ((await reset.textContent()) !== '戻す') {
    await reset.click();
    await page.waitForTimeout(200);
  }
  if ((await reset.textContent()) === '戻す') {
    await reset.click();
    await page.waitForTimeout(250);
  }
  const back = await geometry(page);
  expect(back.width, JSON.stringify({ moved, back, wideSaved })).toBeLessThanOrEqual(1000 - 24 + 1);
  expect(back.left, JSON.stringify(back)).toBeGreaterThanOrEqual((back.video?.left ?? 0) - 1);
  expect(back.right, JSON.stringify(back)).toBeLessThanOrEqual((back.video?.right ?? 1920) + 1);
});

const buttonHits = (page) => page.evaluate(() => {
  const root = /** @type {HTMLElement} */ (document.querySelector('.nlsb-pickup'));
  return [...root.querySelectorAll('.nlsb-pickup__size button')].map((btn) => {
    const q = btn.getBoundingClientRect();
    const hit = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
    return { label: btn.textContent, height: q.height, width: q.width, centerHits: !!(hit && (hit === btn || btn.contains(hit))), disabled: /** @type {HTMLButtonElement} */ (btn).disabled };
  });
});

test('PICK UP は低い窓で縮めても大きさのボタンが押しやすい高さで、枠内スクロールでも中心を押せる', async ({ context }) => {
  const page = await openReviewPage(context, [240, 200]);
  const name = 'とても長い名前のひとです ・ ID:123456789012345';
  await fixedSay(page, LONG, name);
  await page.locator('.nlsb-pickup').hover();
  await page.waitForTimeout(150);
  const low = await buttonHits(page);
  const bigger = low[1];
  expect(bigger.height, JSON.stringify(low)).toBeGreaterThanOrEqual(20);
  expect(bigger.centerHits, JSON.stringify(low)).toBe(true);

  await page.setViewportSize({ width: 240, height: 90 });
  await fixedSay(page, OVERFLOWING, name);
  await page.locator('.nlsb-pickup').hover();
  await page.waitForTimeout(200);
  const overflow = await page.locator('.nlsb-pickup').evaluate((el) => el.hasAttribute('data-overflow'));
  expect(overflow).toBe(true);
  const clipped = await buttonHits(page);
  for (const b of clipped) {
    expect(b.height, JSON.stringify(clipped)).toBeGreaterThanOrEqual(20);
    expect(b.centerHits, b.label + ' ' + JSON.stringify(clipped)).toBe(true);
  }
  const max = page.locator('.nlsb-pickup__size button').nth(2);
  await max.click();
  await page.waitForTimeout(250);
  const after = await page.evaluate(async () => (await chrome.storage.local.get('nls_venue_pickup_scale_v1')).nls_venue_pickup_scale_v1);
  expect(after).toBeGreaterThan(1);
});

test('PICK UP は 320x140 で高さに合わせて縮めたあと、尻尾まで収めるために余白詰めを残す', async ({ context }) => {
  const page = await openReviewPage(context, [320, 140]);
  const name = 'とても長い名前のひとです ・ ID:123456789012345';
  await fixedSay(page, LONG, name);
  const m = await geometry(page);
  expect(m.font).toBeLessThan(18);
  expect(m.text).toBe(LONG);
  expect(m.name).toBe(name);
  expect(m.inside).toBe(true);
  expect(m.contentInside).toBe(true);
  expect(m.chars).toBeGreaterThanOrEqual(LINE_CHARS - 0.1);
  expect(m.tight, JSON.stringify(m)).toBe(true);
  const withoutTight = await page.evaluate(() => {
    const root = /** @type {HTMLElement} */ (document.querySelector('.nlsb-pickup'));
    root.removeAttribute('data-tight');
    root.style.removeProperty('--nlsb-pickup-px');
    root.style.removeProperty('--nlsb-pickup-tight-width');
    const height = root.getBoundingClientRect().height;
    return { height, tailFits: height + 20 <= window.innerHeight - 8 };
  });
  expect(withoutTight.tailFits, JSON.stringify(withoutTight)).toBe(false);
});

test('PICK UP は窓の1px変更で置き直しを重ねず、目標が同じなら測り直しを増やさない', async ({ context }) => {
  const page = await openReviewPage(context, [320, 200]);
  await fixedSay(page, LONG, 'とても長い名前のひとです ・ ID:123456789012345');
  await page.evaluate(() => {
    const root = /** @type {HTMLElement} */ (document.querySelector('.nlsb-pickup'));
    const w = window;
    w.__pickupWrites = 0;
    w.__pickupScaleWrites = 0;
    const left = Object.getOwnPropertyDescriptor(CSSStyleDeclaration.prototype, 'left');
    Object.defineProperty(root.style, 'left', { configurable: true, get() { return left.get.call(this); }, set(v) { w.__pickupWrites += 1; (w.__stacks ||= []).push(new Error().stack.split('\n').slice(1,6).join(' | ')); left.set.call(this, v); } });
    const setProp = CSSStyleDeclaration.prototype.setProperty;
    root.style.setProperty = function(name, value, priority) { if (name === '--nlsb-pickup-s') w.__pickupScaleWrites += 1; return setProp.call(this, name, value, priority); };
  });
  await page.setViewportSize({ width: 319, height: 200 });
  await page.waitForTimeout(300);
  const counts = await page.evaluate(() => ({ writes: window.__pickupWrites, scale: window.__pickupScaleWrites }));
    expect(counts.writes, JSON.stringify(counts)).toBeLessThanOrEqual(2);
  expect(counts.scale, JSON.stringify(counts)).toBeLessThanOrEqual(6);
});

test('PICK UP は枠内スクロールのあいだ、余白詰めを外して中身を長くしない', async ({ context }) => {
  const page = await openReviewPage(context, [240, 90]);
  const name = 'とても長い名前のひとです ・ ID:123456789012345';
  await fixedSay(page, OVERFLOWING, name);
  // 大きさ決めは窓が落ち着いてから走る。混んだ PC では決まった待ち時間に間に合わないので、決まるまで見る
  await expect.poll(() => page.evaluate(() => {
    const root = /** @type {HTMLElement} */ (document.querySelector('.nlsb-pickup'));
    return { overflow: root.hasAttribute('data-overflow'), tight: root.hasAttribute('data-tight') };
  })).toEqual({ overflow: true, tight: true });
  // 幅は同じまま、左右の余白だけを通常に戻すと、本文が狭くなって中身が長くなる(幅も一緒に戻すと、字体や環境で長くも短くもなる)
  const usualPad = await page.evaluate(() => {
    const root = /** @type {HTMLElement} */ (document.querySelector('.nlsb-pickup'));
    const size = () => ({ scroll: root.scrollHeight, width: root.offsetWidth });
    const before = size();
    root.style.removeProperty('--nlsb-pickup-px');
    return { before, after: size() };
  });
  expect(usualPad.after.width, JSON.stringify(usualPad)).toBe(usualPad.before.width);
  expect(usualPad.after.scroll, JSON.stringify(usualPad)).toBeGreaterThan(usualPad.before.scroll);
});

test('PICK UP は文字が抑えられていなくても、映像で詰めた幅から A＋ で幅を1段ずつ広げる', async ({ context }) => {
  const page = await openReviewPage(context, [3840, 2160], true);
  await page.evaluate(() => {
    const v = /** @type {HTMLElement} */ (document.querySelector('#pickup-review-video'));
    v.style.width = '1280px';
    v.style.height = '720px';
  });
  await fixedSay(page, 'ありがとう！', 'テストさん');
  const initial = await geometry(page);
  expect(initial.width).toBeLessThanOrEqual(1280 - 24 + 1);
  const clickCenter = async (index) => {
    await page.locator('.nlsb-pickup').hover({ position: { x: 20, y: 20 } });
    const b = page.locator('.nlsb-pickup__size button').nth(index);
    await expect(b).toBeEnabled();
    const q = await b.boundingBox();
    expect(q).not.toBeNull();
    const x = q.x + q.width / 2;
    const y = q.y + q.height / 2;
    expect(await b.evaluate((el, p) => { const h = document.elementFromPoint(p.x, p.y); return !!h && (h === el || el.contains(h)); }, { x, y })).toBe(true);
    await page.mouse.click(x, y);
    await page.waitForTimeout(250);
  };
  let previous = initial;
  for (let i = 0; i < 2; i += 1) {
    await clickCenter(1);
    const now = await geometry(page);
    const at = 'A＋ ' + (i + 1) + ' 回目 ' + JSON.stringify({ previous, now });
    expect(now.font, at).toBeGreaterThan(previous.font + 0.5);
    expect(now.font, at).toBeLessThanOrEqual(previous.font * 1.35);
    expect(now.width, at).toBeGreaterThan(previous.width);
    expect(now.width, at).toBeLessThanOrEqual(previous.width * 1.35);
    previous = now;
  }
  const down = async () => { await clickCenter(0); return geometry(page); };
  const smaller = await down();
  expect(smaller.font).toBeLessThan(previous.font);
  expect(smaller.font).toBeGreaterThanOrEqual(previous.font / 1.35 - 0.2);
  expect(smaller.width).toBeLessThan(previous.width);
  expect(smaller.width).toBeGreaterThanOrEqual(previous.width / 1.35 - 2);
  await clickCenter(2);
  await expect(page.locator('.nlsb-pickup__size button').nth(2)).toHaveText('戻す');
  await clickCenter(2);
  const back = await geometry(page);
  expect(back.left).toBeGreaterThanOrEqual((back.video?.left ?? 0) - 1);
  expect(back.right).toBeLessThanOrEqual((back.video?.right ?? 0) + 1);
});
