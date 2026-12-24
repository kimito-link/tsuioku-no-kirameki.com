// caster-follower-count.spec.js — 横の欄の配信者カードの名前の横に、チャンネル登録者数を出す(下の数字の箱と同じ数)。
//   2026-12-24 りんく「youtube の登録数はサムネ横にでてなくない？」= 箱にだけ 63.9万人 が出て、顔の横は空だった。
//   真因: 顔の横はニコ生の人数の置き場(nls_follower_samples_<lv>)だけを読み、YouTube などのまとめ(followerSamples)を見ていなかった。
import { test as base, chromium, expect } from '@playwright/test';
import { browserWindow } from '../../scripts/lib/browser-window.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extensionPath = path.resolve(__dirname, '../../extension');
const VID = 'cfcountvid1';
const UC = 'UCabcdefghijklmnopqrstuv';

const initial = {
  currentVideoEndpoint: { watchEndpoint: { videoId: VID } },
  contents: {
    twoColumnWatchNextResults: {
      results: {
        results: {
          contents: [
            {
              videoPrimaryInfoRenderer: {
                title: { runs: [{ text: 'テスト配信' }] },
                viewCount: {
                  videoViewCountRenderer: {
                    originalViewCount: '7516',
                    viewCount: { simpleText: '7,516 人が視聴中' },
                    isLive: true,
                  },
                },
              },
            },
            {
              videoSecondaryInfoRenderer: {
                owner: {
                  videoOwnerRenderer: {
                    title: { runs: [{ text: 'テスト配信者', navigationEndpoint: { browseEndpoint: { browseId: UC, canonicalBaseUrl: '/@testcaster' } } }] },
                    navigationEndpoint: { browseEndpoint: { browseId: UC, canonicalBaseUrl: '/@testcaster' } },
                    subscriberCountText: { simpleText: 'チャンネル登録者数 63.9万人' },
                    thumbnail: { thumbnails: [{ url: 'https://yt3.ggpht.com/test=s88' }] },
                  },
                },
              },
            },
          ],
        },
      },
    },
  },
};

function pageHtml() {
  return `<!doctype html><html><head><meta charset="utf-8">
<link rel="canonical" href="https://www.youtube.com/watch?v=${VID}">
<title>テスト配信 - YouTube</title></head><body>
<h1>テスト配信</h1>
<div id="owner"><a href="/@testcaster">テスト配信者</a><span id="owner-sub-count">チャンネル登録者数 63.9万人</span></div>
<script>var ytInitialData = ${JSON.stringify(initial)};</script>
</body></html>`;
}

const test = base.extend({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixture API
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      ...browserWindow(),
      args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
    });
    try {
      await use(context);
    } finally {
      await context.close();
    }
  },
});

/** @param {import('@playwright/test').BrowserContext} context */
async function extWorker(context) {
  const deadline = Date.now() + 60_000;
  for (;;) {
    const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://') && w.url().includes('/background'));
    if (sw) return sw;
    if (Date.now() > deadline) throw new Error('service worker not found');
    await new Promise((r) => setTimeout(r, 100));
  }
}

test('YouTube ライブ: 配信者カードの名前の横に、箱と同じ登録者数が出る', async ({ context }) => {
  await context.route(/https:\/\/(www\.youtube\.com|yt3\.ggpht\.com)\/.*/, async (route) => {
    if (route.request().resourceType() !== 'document') {
      await route.fulfill({ status: 204, body: '' });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: pageHtml() });
  });
  const sw = await extWorker(context);
  await sw.evaluate(async () => chrome.storage.local.set({ yt_stream_summaries: {}, yt_last_stream_url: null }));
  const page = await context.newPage();
  await page.goto(`https://www.youtube.com/watch?v=${VID}`);
  await page.bringToFront();
  const ext = await context.newPage();
  await ext.goto(`${sw.url().replace(/\/[^/]*$/, '')}/yt-sidepanel.html`);
  await page.bringToFront();
  await ext.reload();
  await expect.poll(() => ext.evaluate(() => document.body.innerText), { timeout: 20_000 }).toContain('63.9万');
  await expect
    .poll(() => ext.evaluate(() => {
      const el = document.getElementById('casterBannerCount');
      const banner = document.getElementById('casterBanner');
      return banner && !banner.hidden && el && !el.hidden ? el.textContent : `banner:${banner ? (banner.hidden ? 'hidden' : 'shown') : 'none'} count:${el ? (el.hidden ? 'hidden' : el.textContent) : 'none'}`;
    }), { timeout: 15_000, message: '配信者カードの名前の横に登録者数' })
    .toBe('チャンネル登録者 63.9万人');
  // 狭い欄でも、人数とボタンが名前を押しつぶさない(0.1.2604 は 320px で名前の幅が 0 になった)
  for (const width of [320, 360]) {
    await ext.setViewportSize({ width, height: 900 });
    const box = await ext.evaluate(() => {
      const name = document.getElementById('casterBannerName');
      name.textContent = 'なまえのながいテスト配信者チャンネル';
      const right = (id) => document.getElementById(id).getBoundingClientRect().right;
      return { name: name.getBoundingClientRect().width, countRight: right('casterBannerCount'), followLeft: document.getElementById('casterBannerFollow').getBoundingClientRect().left };
    });
    expect(box.name, `${width}px の名前の幅`).toBeGreaterThan(120);
    expect(box.countRight, `${width}px の人数がボタンに重ならない`).toBeLessThanOrEqual(box.followLeft);
  }
});
