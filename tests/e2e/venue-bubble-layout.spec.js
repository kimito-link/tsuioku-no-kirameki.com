import { test, expect, chromium } from '@playwright/test';
import { buildSync } from 'esbuild';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// 現行の CSS と本物の Chromium で、追加順だけを変えた前後を比較する。
const current = readFileSync('src/extension/venueBubblePlacer.js', 'utf8');
const bundle = (contents) => buildSync({
  stdin: { contents, resolveDir: resolve('src/extension'), loader: 'js' },
  bundle: true, write: false, format: 'iife', globalName: 'Placement',
}).outputFiles[0].text;
const currentBundle = bundle(current);
const baselineBundle = bundle(readFileSync('tests/e2e/fixtures/venue-bubble-placement-before.txt', 'utf8'));

function launchVenueContext() {
  const extension = resolve('extension');
  return chromium.launchPersistentContext('', {
    headless: false,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`,
      '--disable-features=DisableLoadExtensionCommandLineSwitch'],
  });
}

test('吹き出しの読取先行は席・枠外・席なし・狭い窓で座標も画素も変えない', async () => {
  const context = await launchVenueContext();
  try {
    let sw = context.serviceWorkers()[0];
    if (!sw) sw = await context.waitForEvent('serviceworker');
    const venue = await context.newPage();
    await venue.goto(`chrome-extension://${new URL(sw.url()).host}/venue.html?lv=lv888888888`);
    await expect(venue.locator('.nlsb-bubble-layer')).toBeAttached();
    const css = await venue.locator('style').allTextContents();
    await venue.close();
    const page = await context.newPage();
    for (const width of [1600, 720, 400]) {
      await page.setViewportSize({ width, height: 900 });
      for (const mode of ['seat', 'away', 'seatless']) {
        const results = [];
        for (const before of [true, false]) {
          await page.setContent(`<style>${css.join('\n')}
            * { animation:none!important; transition:none!important; }
            body { margin:0; background:#172030; }
            #stage { position:relative; height:600px; width:100%; }
            #clip { position:absolute; top:100px; left:20px; width:280px; height:240px; overflow:hidden; }
            #anchor { position:absolute; top:${mode === 'away' ? 400 : 160}px; left:100px; width:44px; height:44px; background:#789; }
          </style><div id="stage"><div id="clip"><div id="anchor"></div></div><div class="nlsb-bubble-layer"></div></div>`);
          await page.addScriptTag({ content: before ? baselineBundle : currentBundle });
          const geometry = await page.evaluate(async ({ before, mode }) => {
            const layer = document.querySelector('.nlsb-bubble-layer');
            const bubbleEl = document.createElement('div');
            bubbleEl.className = 'nlsb-bubble';
            bubbleEl.innerHTML = '<span class="nlsb-bubble-who">合成参加者</span><span>合成の長いコメント。幅が狭い窓でも同じ位置と折り返しを保ちます。</span>';
            if (before) layer.appendChild(bubbleEl);
            const result = window.Placement.placeVenueBubble({
              layer, bubbleEl, anchorEl: mode === 'seatless' ? null : document.getElementById('anchor'),
              fallback: { x:180, y:340 }, viewport: document.getElementById('clip'),
              obstacleEls: [], otherBubbles: [{ left:80, top:120, right:250, bottom:170 }],
            });
            const second = bubbleEl.cloneNode(true);
            layer.appendChild(second);
            const boxes = [result, window.Placement.placeVenueBubble({ layer, bubbleEl: second,
              anchorEl: document.getElementById('anchor'), obstacleEls: [], otherBubbles: [result.box] })];
            document.getElementById('anchor').style.left = '160px';
            const jobs = [bubbleEl, second].map((el, index) => ({
              params: { layer, bubbleEl: el, anchorEl: document.getElementById('anchor'),
                obstacleEls: [], otherBubbles: [], prefer: boxes[index].side },
              others: () => boxes.filter((_, i) => i !== index).map((r) => r.box),
              done: (r) => { boxes[index] = r; },
            }));
            if (before) for (const job of jobs) job.done(window.Placement.placeVenueBubble({ ...job.params, otherBubbles: job.others() }));
            else {
              const queue = window.Placement.createVenueBubblePlacementQueue();
              const models = jobs.map((job, i) => ({ element: job.params.bubbleEl, removed: false, _box: boxes[i].box, _side: boxes[i].side }));
              jobs.forEach((job, index) => queue.add({ bubble: models[index], params: job.params,
                others: models.filter((_, i) => i !== index),
                afterPlaced: () => { boxes[index] = { box: models[index]._box, side: models[index]._side }; },
              }));
              await new Promise(requestAnimationFrame);
            }
            return { result, boxes, size: [bubbleEl.offsetWidth, bubbleEl.offsetHeight],
              style: bubbleEl.getAttribute('style'), className: bubbleEl.className };
          }, { before, mode });
          results.push({ geometry, shot: await page.screenshot() });
        }
        expect(results[1].geometry, `${width}/${mode}`).toEqual(results[0].geometry);
        expect(results[1].shot.equals(results[0].shot), `${width}/${mode} pixel match`).toBe(true);
      }
    }
  } finally { await context.close(); }
});


test('実際の会場でも同じ束の8件を落とさず吹き出しに渡す', async () => {
  const context = await launchVenueContext();
  try {
    let sw = context.serviceWorkers()[0];
    if (!sw) sw = await context.waitForEvent('serviceworker');
    const base = `chrome-extension://${new URL(sw.url()).host}`;
    const seed = await context.newPage();
    await seed.goto(`${base}/yt-venue.html`);
    const videoId = 'queueBurst1';
    const seeded = await seed.evaluate(async (videoId) => {
      const items = Array.from({ length: 20 }, (_, i) => ({ id: `seed${i}`, name: `合成${i % 10}`,
        text: `合成の記録${i}`, channelId: `UC${String(i % 10).padStart(22, 'a')}`, postedAtMs: Date.now() - 60000 + i }));
      return chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId, items } });
    }, videoId);
    expect(seeded.addedCount).toBe(20);
    const venue = await context.newPage();
    await venue.goto(`${base}/yt-venue.html?vid=${videoId}`);
    await expect.poll(() => venue.locator('.nlsb-seat:not(.nlsb-is-empty)').count()).toBeGreaterThan(0);
    const voice = venue.locator('.nlsb-voice-btn').first();
    if ((await voice.textContent()).includes('ON')) await voice.click();
    await expect(voice).toContainText('OFF');
    await venue.evaluate(() => {
      window.__queueSeen = [];
      new MutationObserver((records) => {
        for (const record of records) for (const node of record.addedNodes) {
          if (node instanceof HTMLElement && node.classList.contains('nlsb-bubble')) {
            const match = node.textContent.match(/queue-burst-\d+/);
            if (match) window.__queueSeen.push(match[0]);
          }
        }
      }).observe(document.querySelector('.nlsb-bubble-layer'), { childList: true });
    });
    const added = await seed.evaluate(async (videoId) => {
      const items = Array.from({ length: 8 }, (_, i) => ({ id: `burst${i}`, name: `合成${i}`,
        text: `queue-burst-${i}`, channelId: `UC${String(i).padStart(22, 'a')}`, postedAtMs: Date.now() + i }));
      return chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId, items } });
    }, videoId);
    expect(added.addedCount).toBe(8);
    await expect.poll(() => venue.evaluate(() => window.__queueSeen.slice().sort()))
      .toEqual(Array.from({ length: 8 }, (_, i) => `queue-burst-${i}`));
  } finally { await context.close(); }
});
