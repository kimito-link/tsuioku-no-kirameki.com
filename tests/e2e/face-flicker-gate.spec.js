import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 顔のちかちかの門。会場(#nlsb-venue-stage)の実測で見えた2つを、ビルドなしの src で確かめる。
 * 1. PICK UP の顔: 同じ数値IDの人で導出 URL が 404 のとき、発言のたびに「本物URL → 仮 → 本物URL」と行き来していた。
 * 2. 応援の段の顔: displaySrc が本物URL⇔仮の絵で揺れると data-thumb が 1/0 を往復し、顔の高さが 22px/27px で揺れていた。
 */
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ORIGIN = 'http://face-gate.test';

/** @param {import('@playwright/test').Page} page */
async function openGatePage(page) {
  await page.route(`${ORIGIN}/**`, async (route) => {
    const rel = decodeURIComponent(new URL(route.request().url()).pathname);
    if (rel === '/') {
      await route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: '<!doctype html><meta charset="utf-8"><div id="nlsb-venue-stage" class="nlsb-root"></div>'
      });
      return;
    }
    try {
      const body = await readFile(path.join(REPO, rel));
      await route.fulfill({ contentType: 'text/javascript; charset=utf-8', body });
    } catch {
      await route.fulfill({ status: 404, body: '' });
    }
  });
  // 導出 URL(アイコン未設定の人)は CDN が 404 を返す
  await page.route('https://secure-dcdn.cdn.nimg.jp/**', (route) => route.fulfill({ status: 404, body: '' }));
  await page.goto(`${ORIGIN}/`);
}

test('PICK UP: 同じ人で30回発言しても顔が本物URLと仮の絵を行き来しない', async ({ page }) => {
  await openGatePage(page);
  const result = await page.evaluate(async () => {
    const mod = await import('/src/lib/venuePickupBanner.js');
    const els = mod.createVenuePickupBanner(document);
    document.getElementById('nlsb-venue-stage').append(els.root);
    const uid = '12345678';
    const avatar = `https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/1234/${uid}.jpg`;
    const fallbackAvatar = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"/>';
    /** @type {MutationRecord[]} */
    const records = [];
    const mo = new MutationObserver((list) => records.push(...list));
    mo.observe(els.face, { attributes: true, attributeFilter: ['src'], attributeOldValue: true });
    for (let i = 0; i < 30; i += 1) {
      mod.applyVenuePickupView(els, {
        text: `発言 ${i}`,
        meta: `なまえ ・ ID:${uid}`,
        empty: false,
        speaker: { uid, anon: false, name: 'なまえ', idLine: `ID:${uid}`, href: `https://www.nicovideo.jp/user/${uid}`, avatar, fallbackAvatar }
      });
      // 読み込みの結果(404 の error)を待ってから次の発言へ
      await new Promise((resolve) => {
        const done = () => resolve(undefined);
        els.face.addEventListener('error', done, { once: true });
        els.face.addEventListener('load', done, { once: true });
        setTimeout(done, 150);
      });
    }
    records.push(...mo.takeRecords());
    mo.disconnect();
    const states = [...records.map((r) => r.oldValue || ''), els.face.getAttribute('src') || ''];
    const compact = states.filter((s, i) => i === 0 || s !== states[i - 1]);
    const isReal = (/** @type {string} */ s) => /^https?:/.test(s);
    let returns = 0;
    for (let i = 2; i < compact.length; i += 1) {
      if (isReal(compact[i - 2]) && !isReal(compact[i - 1]) && isReal(compact[i])) returns += 1;
    }
    return { writes: records.length, returns, last: els.face.getAttribute('src') || '' };
  });
  expect(result.returns, '本物URL → 仮 → 本物URL と戻った回数').toBe(0);
  expect(result.writes, 'src の書き換え回数').toBeLessThanOrEqual(2);
  expect(result.last.startsWith('data:'), '最後は仮の絵').toBe(true);
});

test('応援の段: 一度本物の顔を出した人は data-thumb を 0 に戻さない', async ({ page }) => {
  await openGatePage(page);
  const flags = await page.evaluate(async () => {
    const { laneThumbFlag } = await import('/src/lib/faceImg.js');
    const key = 'u:12345678';
    const seq = [
      'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/1234/12345678.jpg',
      'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg"/>',
      'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/1234/12345678.jpg'
    ];
    return seq.map((src) => laneThumbFlag(key, src));
  });
  expect(flags).toEqual(['1', '1', '1']);
});
