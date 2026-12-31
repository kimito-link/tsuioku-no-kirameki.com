// open-after-update.spec.js — 拡張が新しい版に入れ替わったあと、前から開いていた Instagram のページでも、
//   会場と横の欄がすぐ開くか(2026-12-30 りんく「インスタ会場モードがすぐにひらかなくなっている」「POPもこうなる」)。
//   画面と応答の形は instagram-post.spec.js と同じく本物のページから(値は作りもの)。
import { test, expect } from './fixtures.js';
import { igMediaIdFromShortcode } from '../../src/lib/instagram/igParse.js';

/** 押してから会場が開くまでの上限。古いページは読み込み直しをはさむ */
const LIMIT_MS = 5000;
const CODE = 'DSampleAb1_';
const ID = igMediaIdFromShortcode(CODE);

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Instagram</title></head><body>
<main><a id="post" href="/p/${CODE}/" style="display:block;width:300px;height:300px;background:#ccc">投稿</a></main>
<script>
  const show = () => {
    const x = new XMLHttpRequest();
    x.open('GET', '/api/v1/media/${ID}/comments/');
    x.onload = () => document.querySelector('main').insertAdjacentHTML('beforeend',
      '<div role="dialog"><ul>' + JSON.parse(x.responseText).comments.map((c) => '<li><a href="/' + c.user.username + '/">' + c.user.username + '</a> ' + c.text + '</li>').join('') + '</ul></div>');
    x.send();
  };
  // 写真を押すと、ページを読み直さずに投稿が一覧の上に重なる
  document.getElementById('post').addEventListener('click', (ev) => {
    ev.preventDefault();
    history.pushState({}, '', '/owner.san/p/${CODE}/');
    show();
  });
  if (location.pathname.includes('/p/')) show();
</script></body></html>`;

/** @param {import('@playwright/test').BrowserContext} context */
async function serveInstagram(context) {
  const user = (/** @type {string} */ username) => ({ pk: username, username, full_name: '', is_verified: false, profile_pic_url: '' });
  await context.route(/^https:\/\/(?!127)/, (r) => {
    const u = new URL(r.request().url());
    if (u.pathname.startsWith('/api/')) {
      return r.fulfill({ json: { comment_count: 1, has_more_comments: false, has_more_headload_comments: false, comments: [
        { pk: '18000001', text: '1番目のコメント', created_at: 1_798_000_000, comment_like_count: 0, child_comment_count: 0, user: user('person.1') },
      ] } });
    }
    return r.request().resourceType() === 'document' ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: PAGE }) : r.abort();
  });
}

/** 拡張を入れ替える(開発版の自動更新・ストアの更新と同じく、開いているページの読み取りは古いまま残る) @param {import('@playwright/test').BrowserContext} context */
async function replaceExtension(context) {
  const old = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'));
  const next = context.waitForEvent('serviceworker');
  const admin = await context.newPage();
  await admin.goto('chrome://extensions');
  await admin.evaluate((id) => new Promise((done) => {
    const dev = /** @type {any} */ (chrome).developerPrivate;
    dev.updateProfileConfiguration({ inDeveloperMode: true }, () => dev.reload(id, { failQuietly: true }, done));
  }), new URL(old.url()).host);
  await admin.close();
  return next;
}

const early = '#nlsb-early-entry button';
const venueOpen = (/** @type {import('@playwright/test').Page} */ page) => expect(page.locator('html')).toHaveClass(/nlsb-venue-open/, { timeout: LIMIT_MS });

test('プロフィールで会場モードを押すと、投稿が開いて会場がすぐ始まる', async ({ context }) => {
  await serveInstagram(context);
  const page = await context.newPage();
  await page.goto('https://www.instagram.com/owner.san/');
  await page.locator(early).click();
  await venueOpen(page);
});

test('拡張が入れ替わる前から開いていたプロフィールでも、押せば会場がすぐ始まる', async ({ context }) => {
  await serveInstagram(context);
  const page = await context.newPage();
  await page.goto('https://www.instagram.com/owner.san/');
  await expect(page.locator(early)).toBeVisible();
  await replaceExtension(context);
  await page.locator(early).click();
  await venueOpen(page);
  await expect(page).toHaveURL(new RegExp(CODE));
});

test('拡張が入れ替わる前から開いていたプロフィールから投稿へ移ると、横の欄へコメントが届く', async ({ context }) => {
  test.setTimeout(90_000);
  await serveInstagram(context);
  const page = await context.newPage();
  await page.goto('https://www.instagram.com/owner.san/');
  await expect(page.locator(early)).toBeVisible();
  const sw = await replaceExtension(context);
  await page.locator('#post').click();
  await expect.poll(() => sw.evaluate(async () => (await chrome.storage.local.get('nls_vod_video_watch_card_v1')).nls_vod_video_watch_card_v1?.videoId), { timeout: LIMIT_MS })
    .toBe(`igpost:${CODE}`);
  const panel = await context.newPage();
  await panel.goto(`${sw.url().replace(/\/[^/]*$/, '')}/sidepanel.html`);
  await page.bringToFront();
  await expect.poll(() => panel.frameLocator('iframe[data-nl-src]').locator('body').innerText(), { timeout: 30_000 }).toContain('person.1');
});
