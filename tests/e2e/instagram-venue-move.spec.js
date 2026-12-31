// instagram-venue-move.spec.js — Instagram で会場を開いたまま別の投稿へ移ると、前の投稿の話題と場の空気が残らないか。
//   2026-12-31 りんくの画面: 東京タワーの投稿なのに、直前に見た箱の投稿の「boxes」「away」「throw」が話題に出ていた。
import { test, expect } from './fixtures.js';
import { igMediaIdFromShortcode } from '../../src/lib/instagram/igParse.js';

const post = (code) => ({ code, id: igMediaIdFromShortcode(code) });
const BOXES = post('DSampleBx1_');
const TOWER = post('DSampleTw1_');
const QUIET = post('DSampleQu1_');
const LONG_URL = 'https://maps.example.com/maps/place/tokyo-tower/@35.6585805,139.7454329,17z/data=!3m1!4b1!4m6!3m5!1s0x60188bbd9009ec09';
const TEXTS = {
  [BOXES.id]: ['throw away the boxes lol', 'I love boxes, never throw them away', 'throw away those boxes', 'boxes are great, throw away nothing', 'best boxes! throw away?', 'boxes boxes boxes, throw away'],
  [TOWER.id]: ['東京タワー きれい', '東京タワー 最高の夜景', `場所はここです ${LONG_URL}`, '夜景 きれい 東京タワー', 'また東京タワーに行きたいです。夜は人が少なくて、写真を撮るのにちょうどよかったので、次は家族みんなで行こうと思います。', '夜景 最高'],
  [QUIET.id]: ['👏']
};
const row = (pk, username, text, over = {}) => ({ pk, text, created_at: 1_798_000_000, comment_like_count: 0, child_comment_count: 0, user: { username, full_name: '', is_verified: false, profile_pic_url: '' }, ...over });
const media = ({ code, id }, text) => ({ code, pk: id, taken_at: 1_797_900_000, like_count: 10, comment_count: TEXTS[id].length, caption: { text }, user: { username: 'owner.san', full_name: 'おーなー', profile_pic_url: '' } });
const PAGE = `<!doctype html><meta charset="utf-8"><title>Instagram</title><body>
<script type="application/json">${JSON.stringify({ items: [media(BOXES, '箱'), media(TOWER, '塔'), media(QUIET, '静か')] })}</script>
<main id="main"></main><script>
  const get = (id) => new Promise((r) => { const x = new XMLHttpRequest(); x.open('GET', '/api/v1/media/' + id + '/comments/'); x.onload = () => r(); x.send(); });
  window.__open = (code, id) => { if (!location.pathname.includes(code)) history.pushState({}, '', '/p/' + code + '/'); return get(id); };
  window.__open('${BOXES.code}', '${BOXES.id}');
</script></body>`;

/** @param {import('@playwright/test').BrowserContext} context */
async function serve(context) {
  await context.route(/^https:\/\/(?!127)/, (r) => {
    const id = new URL(r.request().url()).pathname.match(/\/api\/v1\/media\/(\d+)\//)?.[1];
    if (id) {
      const comments = TEXTS[id].map((t, i) => row(`${id.slice(-6)}${i}`, `p${id.slice(-3)}.${i}`, t, id === TOWER.id && i === 0
        ? { child_comment_count: 1, preview_child_comments: [row('18000009', 'owner.san', 'ありがとうございます')] } : {}));
      return r.fulfill({ json: { comment_count: comments.length, has_more_comments: false, has_more_headload_comments: false, comments } });
    }
    return r.request().resourceType() === 'document' ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: PAGE }) : r.abort();
  });
}

for (const withPanel of [false, true]) {
  test(`別の投稿へ移ると、前の投稿の話題と場の空気が消える(横の欄${withPanel ? 'あり' : 'なし'})`, async ({ context }) => {
    test.setTimeout(150_000);
    await serve(context);
    const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || (await context.waitForEvent('serviceworker'));
    const page = await context.newPage();
    await page.goto(`https://www.instagram.com/p/${BOXES.code}/`);
    if (withPanel) {
      const panel = await context.newPage();
      await panel.goto(`${sw.url().replace(/\/[^/]*$/, '')}/sidepanel.html`);
      await page.bringToFront();
    }
    await page.locator('#nlsb-venue-root .nlsb-toggle').click();
    const venue = page.locator('#nlsb-venue-root');
    const band = venue.locator('.nlsb-atm');
    await expect(band).toContainText('boxes', { timeout: 30_000 });

    // 席が新しい投稿に替わった時点で、帯に前の投稿の言葉が無い。そのあとも戻ってこない
    const stays = async (/** @type {RegExp} */ old) => {
      for (let i = 0; i < 8; i += 1) {
        expect(await band.innerText()).not.toMatch(old);
        await page.waitForTimeout(500);
      }
    };
    const move = (/** @type {{ code: string, id: string }} */ to) => page.evaluate(([c, id]) => /** @type {any} */ (window).__open(c, id), [to.code, to.id]);
    // 開いて数秒は席の集計が 1・2・3.5・5.5 秒後に走る。その直前に移ると、会場の見回りより先に集計が気づく(前の話題が残った順番)
    for (const wait of [1900, 3400, 5400]) {
      await venue.locator('.nlsb-close-btn').click();
      await move(BOXES);
      await page.waitForTimeout(1500);
      await venue.locator('.nlsb-toggle').click();
      await page.waitForTimeout(wait);
      await expect(band).toContainText('boxes');
      await move(TOWER);
      await expect(venue).toContainText('夜景 最高', { timeout: 30_000 });
      await expect(band).toContainText('東京タワー', { timeout: 10_000 });
      await stays(/boxes|throw|away/);
    }

    // 会場を閉じているあいだに移って、開き直す
    await venue.locator('.nlsb-close-btn').click();
    await move(QUIET);
    await page.waitForTimeout(1500);
    await venue.locator('.nlsb-toggle').click();
    await expect(venue).toContainText('👏', { timeout: 30_000 });
    await stays(/boxes|throw|away|東京タワー|夜景/);
  });
}
