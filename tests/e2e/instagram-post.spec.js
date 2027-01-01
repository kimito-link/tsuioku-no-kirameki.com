// instagram-post.spec.js — Instagram の投稿を開くと横の欄と会場にコメントが並び、続きはページのボタンで足され、
//   文書を読み直さずにリールへ移っても付いてくるか。Instagram へは拡張から何も取りに行かない。
//   画面と応答の形は 2026-12-24 の本物のページから(値は作りもの)。
import { test, expect } from './fixtures.js';
import { igMediaIdFromShortcode } from '../../src/lib/instagram/igParse.js';

/** 目で見る画面写真の置き場(VENUE_TOP_SHOTS=<dir>) */
const SHOTS = process.env.VENUE_TOP_SHOTS || '';
const POST = { code: 'DSampleAb1_', id: igMediaIdFromShortcode('DSampleAb1_') };
const REEL = { code: 'DSampleAb2_', id: igMediaIdFromShortcode('DSampleAb2_') };

const media = ({ code, id }, text, comments) => ({ code, pk: id, taken_at: 1_797_900_000, like_count: 1200, comment_count: comments, caption: { text }, user: { username: 'owner.san', full_name: 'おーなー', profile_pic_url: '' } });
const row = (pk, username, text, over = {}) => ({ pk, text, created_at: 1_798_000_000, comment_like_count: 3, child_comment_count: 0, user: { username, full_name: '', is_verified: false, profile_pic_url: '' }, ...over });
const comment = (n) => row(`1800000${n}`, `person.${n}`, `${n}番目のコメント`, { comment_like_count: n * 10 });

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Instagram</title></head><body>
<script type="application/json">${JSON.stringify({ require: [[{ items: [media(POST, '夕方の海', 3), media(REEL, '朝の山', 1)] }]] })}</script>
<script type="application/json">${JSON.stringify({ require: [[{ data: { comments_media: { id: `POLARIS_${POST.id}`, comments_connection: { edges: [{ node: row('18000008', 'embedded.person', '埋め込みのコメント') }], page_info: { has_next_page: true } } } } }]] })}</script>
<main id="main"></main>
<script>
  const get = (url, body) => new Promise((r) => { const x = new XMLHttpRequest(); x.open(body ? 'POST' : 'GET', url); x.onload = () => r(JSON.parse(x.responseText)); x.send(body); });
  const main = document.getElementById('main');
  // ログインしたときの入力欄。送ると欄が空になり、送った文が window.__sent に残る
  window.__sent = [];
  const composer = (code) => '<div><form data-code="' + code + '"><textarea aria-label="コメントを追加…" placeholder="コメントを追加…"></textarea><div role="button" tabindex="0">投稿する</div></form><a href="/p/' + code + '/"><time>1日前</time></a></div>';
  document.addEventListener('click', (ev) => {
    const form = ev.target.matches('form [role="button"]') && ev.target.closest('form');
    if (!form) return;
    const box = form.querySelector('textarea');
    window.__sent.push(form.dataset.code + ':' + box.value);
    box.value = '';
  });
  // 名前に触れると、ページが人の案内(フォロワー数)を取りに行く
  document.addEventListener('mouseover', (ev) => {
    const name = ev.target.closest?.('#main li a')?.textContent;
    if (name) window.__touch(name);
  });
  window.__touch = (name) => { get('/api/graphql', new URLSearchParams({ variables: JSON.stringify({ username: name }) }).toString()); };
  const show = (d) => {
    const more = d.has_more_headload_comments ? '<li><button id="more"><svg aria-label="他のコメントを見る" width="20" height="20"></svg></button></li>' : '';
    main.innerHTML = composer('${POST.code}') + '<ul>' + d.comments.map((c) => '<li><a href="/' + c.user.username + '/">' + c.user.username + '</a> ' + c.text + '</li>').join('') + more + '</ul>';
    document.getElementById('more')?.addEventListener('click', () => get('/api/v1/media/${POST.id}/comments/?min_id=2').then(show));
  };
  if (location.pathname.startsWith('/reels/')) setTimeout(() => showReel()); else get('/api/v1/media/${POST.id}/comments/').then(show);
  window.__toReel = () => {
    history.pushState({}, '', '/reels/${REEL.code}/');
    showReel();
  };
  // リールは、コメントボタンを押すまでコメントも入力欄も無い
  window.__pressed = 0;
  const showReel = () => {
    main.innerHTML = '<div style="height:60vh"></div><div id="open" role="button" tabindex="0"><svg aria-label="コメント" width="24" height="24"></svg></div>';
    document.getElementById('open').addEventListener('click', () => {
      window.__pressed += 1;
      main.insertAdjacentHTML('beforeend', composer('${REEL.code}'));
      get('/api/graphql', new URLSearchParams({ variables: JSON.stringify({ media_id: '${REEL.id}' }) }).toString());
    });
  };
</script></body></html>`;

/** Instagram のページと応答。ページが取りに行った先を返す @param {import('@playwright/test').BrowserContext} context */
async function serveInstagram(context) {
  /** @type {string[]} */
  const asked = [];
  await context.route(/^https:\/\/(?!127)/, (r) => {
    const u = new URL(r.request().url());
    if (u.pathname.startsWith('/api/')) {
      asked.push(u.pathname + u.search);
      const touched = new URLSearchParams(r.request().postData() || '').get('variables')?.match(/"username":"person\.(\d)"/)?.[1];
      if (touched) return r.fulfill({ json: { data: { user: { username: `person.${touched}`, follower_count: Number(touched) * 10_000 } } } });
      if (u.pathname === '/api/graphql') {
        return r.fulfill({ json: { data: { comments_media: { comments_connection: { edges: [{ node: row('18000090', 'reel.person', 'リールのコメント') }], page_info: { has_next_page: false } } } } } });
      }
      const next = u.searchParams.has('min_id');
      const first = row('18000001', 'person.1', '1番目のコメント', { child_comment_count: 1, preview_child_comments: [row('18000009', 'owner.san', '投稿した人の返信')] });
      return r.fulfill({ json: { comment_count: 5, has_more_comments: false, has_more_headload_comments: true, comments: next ? [comment(3)] : [first, comment(2)] } });
    }
    return r.request().resourceType() === 'document' ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: PAGE }) : r.abort();
  });
  return asked;
}

test('Instagram の投稿のコメントが横の欄と会場に並び、続きが足され、リールへ移ると付いてくる', async ({ context }) => {
  test.setTimeout(150_000);
  const asked = await serveInstagram(context);
  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || (await context.waitForEvent('serviceworker'));
  const base = sw.url().replace(/\/[^/]*$/, '');

  const page = await context.newPage();
  const shot = async (/** @type {string} */ name) => {
    if (!SHOTS) return;
    for (const [width, height] of [[1280, 900], [1280, 620], [560, 800]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${SHOTS}/ig-${name}-${width}.${height}.png` });
    }
  };
  await page.goto(`https://www.instagram.com/p/${POST.code}/`);
  const button = page.locator('#nlsb-venue-root .nlsb-toggle');
  await expect(button).toBeVisible({ timeout: 10_000 });

  const card = () => sw.evaluate(async () => {
    const wrap = (await chrome.storage.local.get('nls_vod_video_watch_card_v1')).nls_vod_video_watch_card_v1;
    return { key: wrap?.videoId, title: wrap?.card?.title, owner: wrap?.card?.ownerName };
  });
  await expect.poll(card, { timeout: 15_000 }).toEqual({ key: `igpost:${POST.code}`, title: '夕方の海', owner: 'おーなー' });

  const panel = await context.newPage();
  await panel.goto(`${base}/sidepanel.html`);
  await page.bringToFront();
  const panelText = () => panel.frameLocator('iframe[data-nl-src]').locator('body').innerText();
  await expect.poll(panelText, { timeout: 30_000 }).toContain('夕方の海');
  await expect.poll(panelText, { timeout: 30_000 }).toContain('person.1');

  await button.click();
  const venueText = () => page.locator('#nlsb-venue-root').innerText();
  await expect.poll(venueText, { timeout: 30_000 }).toContain('person.2');

  // 3人の顔は会場の箱のすぐ上。画面の右上(投稿した人の名前・フォローのボタン)に重ならず、箱を動かすと付いてくる
  const gap = async () => {
    const [faces, box] = await Promise.all(['.nlcl-stage', '.nlsb-seating'].map((sel) => page.locator(sel).boundingBox()));
    return Math.round(box.y - faces.y - faces.height);
  };
  await expect.poll(gap).toBe(4);
  const grip = await page.locator('.nlsb-move-grip').boundingBox();
  await page.mouse.move(grip.x + 10, grip.y + 10);
  await page.mouse.down();
  await page.mouse.move(grip.x + 10, grip.y - 60, { steps: 5 });
  await expect.poll(gap).toBe(4);
  await page.mouse.up();
  await expect.poll(gap).toBe(4);
  // 画面の上まで運ぶと、顔は切れずに箱の下へ回る。戻すと上に戻る
  const grab = async (/** @type {number} */ dy) => {
    const at = await page.locator('.nlsb-move-grip').boundingBox();
    await page.mouse.move(at.x + 10, at.y + 10);
    await page.mouse.down();
    await page.mouse.move(at.x + 10, at.y + 10 + dy, { steps: 5 });
    await page.mouse.up();
  };
  const under = async () => {
    const [faces, box] = await Promise.all(['.nlcl-stage', '.nlsb-seating'].map((sel) => page.locator(sel).boundingBox()));
    return Math.round(faces.y - box.y - box.height);
  };
  const boxTop = (await page.locator('.nlsb-seating').boundingBox()).y;
  await grab(10 - boxTop);
  await expect.poll(under).toBe(4);
  await shot('faces-under');
  await grab(150);
  await expect.poll(gap).toBe(4);
  // つかんで離すまでが1コマに収まる速さでも同じ
  const flick = (/** @type {number} */ dy) => page.locator('.nlsb-move-grip').evaluate((el, dy) => {
    const { x, y } = el.getBoundingClientRect();
    const fire = (/** @type {string} */ type, /** @type {number} */ by) => el.dispatchEvent(new PointerEvent(type, {
      bubbles: true, composed: true, pointerId: 1, clientX: x + 10, clientY: y + 10 + by, screenX: screenX + x + 10, screenY: screenY + y + 110 + by
    }));
    fire('pointerdown', 0);
    fire('pointermove', dy);
    fire('pointerup', dy);
  }, dy);
  for (let i = 0; i < 2; i += 1) {
    await flick(-150);
    await expect.poll(under).toBe(4);
    await flick(150);
    await expect.poll(gap).toBe(4);
  }

  // 直接開いた投稿の最初のコメントは、通信ではなくページに埋め込まれている
  expect(await venueText()).toContain('embedded.person');
  expect(await panelText()).toContain('いいね');
  expect(await panelText()).not.toContain('高評価');

  // 2026-12-29 りんく「会場モードスクロールしないとPOPなどがよみこまれなかった」: 何も触らなくても、ページのボタンが押されて続きが足される
  await expect.poll(venueText, { timeout: 30_000 }).toContain('person.3');
  await expect.poll(panelText, { timeout: 30_000 }).toContain('person.3');

  // 読み終えたら、もう取りに行かせない
  await page.waitForTimeout(4000);
  expect(asked).toHaveLength(2);

  // 2026-12-28 りんくの画面: 件数どおり全部読めたら、応答が「続きあり」でも「続きを見る」を残さない
  await expect(page.locator('#nlsb-venue-root').getByRole('button', { name: '続きを見る' })).toBeHidden();

  // 会場と横の欄(POP)の両方から、開いている投稿のコメント欄へ書ける
  const sent = () => page.evaluate(() => /** @type {any} */ (window).__sent);
  const pop = panel.frameLocator('iframe[data-nl-src]');
  await shot('compose');
  await page.locator('#nlsb-venue-root .nlsb-compose input, #nlsb-venue-root .nlsb-compose textarea').first().fill('会場から');
  await page.locator('#nlsb-venue-root .nlsb-compose').getByRole('button', { name: '送信' }).click();
  await expect.poll(sent).toEqual([`${POST.code}:会場から`]);
  // 会場の送信が終わる(欄が空になる)前に横の欄から送ると「前のコメントを送信中です」と断られる
  await expect(page.locator('#nlsb-venue-root .nlsb-compose input, #nlsb-venue-root .nlsb-compose textarea').first()).toHaveValue('');
  await expect(pop.locator('#commentInput')).toBeVisible();
  await pop.locator('#commentInput').fill('横の欄から');
  if (SHOTS) await panel.screenshot({ path: `${SHOTS}/ig-pop-compose.png` });
  await pop.locator('#postCommentBtn').click();
  await expect.poll(sent).toEqual([`${POST.code}:会場から`, `${POST.code}:横の欄から`]);
  await expect(pop.locator('#postStatus')).toHaveText('コメントを送信しました。');

  // 2026-12-27 りんく「Instagramと 会場モードでもランキングが出る仕組みもまだですよね」、12-28「他のプラットフォームと同様にして」: 応援者トップと影響力。
  const venue = page.locator('#nlsb-venue-root');
  const topNames = () => venue.locator('.nlsb-topbar-cell .nl-story-userlane-meta').allInnerTexts();
  await expect(venue.locator('.nlsb-topbar-mode:visible')).toHaveText(['応援', '影響力']);
  await expect.poll(async () => (await topNames()).length).toBe(4);
  await shot('support');
  // フォロワー数はコメントに付いてこない。人が名前に触れたときと、「影響力」を選んだときに、ページが受け取った分が並ぶ
  await page.evaluate(() => /** @type {any} */ (window).__touch('person.2'));
  await expect.poll(() => asked.length).toBe(3);
  await venue.getByRole('button', { name: '影響力', exact: true }).click();
  await expect.poll(topNames, { timeout: 15_000 }).toEqual(['person.3', 'person.2']);
  expect(asked).toHaveLength(4);
  const lane = pop.locator('#northStarLaneBody-influenceRanking');
  await expect(lane).toBeVisible({ timeout: 15_000 });
  await expect(lane).toContainText('person.3');
  expect((await lane.innerText()).indexOf('person.3')).toBeLessThan((await lane.innerText()).indexOf('person.2'));
  await shot('influence');
  if (SHOTS) await panel.screenshot({ path: `${SHOTS}/ig-pop-influence.png`, fullPage: true });

  await venue.getByRole('button', { name: '応援', exact: true }).click();

  // 会場を開いたまま次のリールへ移ると、コメント欄も開いて並ぶ
  await page.evaluate(() => /** @type {any} */ (window).__toReel());
  await expect.poll(topNames, { timeout: 15_000 }).toEqual(['reel.person']);
  await expect.poll(card, { timeout: 15_000 }).toEqual({ key: `igpost:${REEL.code}`, title: '朝の山', owner: 'おーなー' });
  await expect.poll(venueText, { timeout: 30_000 }).toContain('reel.person');
  await expect.poll(panelText, { timeout: 30_000 }).toContain('reel.person');
  expect(await venueText()).not.toContain('person.1');
  expect(await panelText()).not.toContain('夕方の海');
  // ページが取りに行った3回と、名前に触れた2人の分だけ
  expect(asked).toHaveLength(5);
});

test('コメントが最初から全部ページに入っている投稿では、会場に「続きを見る」を残さない', async ({ context }) => {
  test.setTimeout(90_000);
  const nodes = [1, 2, 3].map((n) => ({ node: comment(n) }));
  const whole = `<!doctype html><meta charset="utf-8"><title>Instagram</title><script type="application/json">${JSON.stringify({ items: [media(POST, '夕方の海', 3)] })}</script><script type="application/json">${JSON.stringify({ data: { comments_media: { id: `POLARIS_${POST.id}`, comments_connection: { edges: nodes, page_info: { has_next_page: false } } } } })}</script>`;
  await context.route(/^https:\/\/(?!127)/, (r) => (r.request().resourceType() === 'document' ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: whole }) : r.abort()));
  const page = await context.newPage();
  await page.goto(`https://www.instagram.com/p/${POST.code}/`);
  await page.locator('#nlsb-venue-root .nlsb-toggle').click();
  const venue = page.locator('#nlsb-venue-root');
  await expect(venue).toContainText('person.3', { timeout: 30_000 });
  await expect(venue.locator('.nlsb-vgrid-more')).toHaveText('すべて表示しました', { timeout: 10_000 });

  // 2026-12-29 本物の Instagram: 別のタブで動画を開くと、会場の数字の段が消えたまま戻らなかった
  const numbers = venue.locator('.nlsb-stat-strip');
  await expect(numbers).toContainText('1,200', { timeout: 20_000 });
  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  await sw.evaluate(() => chrome.storage.local.set({
    nls_vod_video_watch_card_v1: { videoId: 'twvod:123456789', at: Date.now(), card: { videoId: '123456789', platform: 'twitch', kind: 'video' } }
  }));
  await page.waitForTimeout(20_000); // 数字の取り直しは15秒に1回
  await expect(numbers).toContainText('1,200');
});

test('投稿した人がコメントをオフにしているリールでは、横の欄も会場もオフだと言い、「まだ」と言わない', async ({ context }) => {
  test.setTimeout(90_000);
  const off = { ...media(REEL, '朝の山', 0), comments_disabled: true };
  const whole = `<!doctype html><meta charset="utf-8"><title>Instagram</title><script type="application/json">${JSON.stringify({ items: [off] })}</script>`;
  await context.route(/^https:\/\/(?!127)/, (r) => (r.request().resourceType() === 'document' ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: whole }) : r.abort()));
  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || (await context.waitForEvent('serviceworker'));
  const page = await context.newPage();
  await page.goto(`https://www.instagram.com/owner.san/reel/${REEL.code}/`);
  const panel = await context.newPage();
  await panel.setViewportSize({ width: 390, height: 900 });
  await panel.goto(`${sw.url().replace(/\/[^/]*$/, '')}/sidepanel.html`);
  await page.bringToFront();
  const pop = panel.frameLocator('iframe[data-nl-src]').locator('body');
  await expect(pop).toContainText('コメントはオフになっています', { timeout: 30_000 });
  // 隠れている欄(ニコ生の順位表)の文は数えず、目に見える文だけ見る
  await expect.poll(() => pop.evaluate((el) => el.innerText), { timeout: 15_000 }).toContain('この投稿のデータ');
  await panel.waitForTimeout(3000);
  expect(await pop.evaluate((el) => el.innerText)).not.toContain('まだコメントがありません');
  await page.locator('#nlsb-venue-root .nlsb-toggle').click();
  const venue = page.locator('#nlsb-venue-root');
  await expect(venue).toContainText('コメントはオフになっています', { timeout: 30_000 });
  // 待っても出ないので「読み込み中」を回し続けない
  await expect(venue.locator('.nlsb-loading-center')).toBeHidden({ timeout: 5000 });
  await page.waitForTimeout(3000);
  const seen = await venue.evaluate((el) => /** @type {HTMLElement} */ (el).innerText);
  expect(seen).not.toMatch(/コメントはまだありません|まだコメントがありません|並びます/);
  if (SHOTS) {
    await panel.screenshot({ path: `${SHOTS}/ig-off-pop.png` });
    await page.screenshot({ path: `${SHOTS}/ig-off-venue-1280.png` });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${SHOTS}/ig-off-venue-390.png` });
  }
});

test('リールは、横の欄のボタンを押すとコメントが並び、送った文がそのリールに入る。押すまでページは触らない', async ({ context }) => {
  test.setTimeout(120_000);
  const asked = await serveInstagram(context);
  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || (await context.waitForEvent('serviceworker'));
  const page = await context.newPage();
  await page.goto(`https://www.instagram.com/reels/${REEL.code}/`);
  const panel = await context.newPage();
  await panel.goto(`${sw.url().replace(/\/[^/]*$/, '')}/sidepanel.html`);
  await page.bringToFront();
  const pop = panel.frameLocator('iframe[data-nl-src]');
  const open = pop.getByRole('button', { name: 'コメントを読む' });
  await expect(open).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(4000);
  if (SHOTS) await panel.screenshot({ path: `${SHOTS}/ig-pop-reel.png` });
  expect(asked).toEqual([]);

  await open.click();
  await expect(pop.locator('body')).toContainText('reel.person', { timeout: 30_000 });
  await expect(open).toBeHidden();
  await pop.locator('#commentInput').fill('いいリール');
  await pop.locator('#postCommentBtn').click();
  await expect.poll(() => page.evaluate(() => /** @type {any} */ (window).__sent)).toEqual([`${REEL.code}:いいリール`]);
  expect(await page.evaluate(() => /** @type {any} */ (window).__pressed)).toBe(1);

  // 開き直すと、前の記録から席は並ぶが、コメント欄はまだ閉じている。会場を開くだけで読み始める
  await page.reload();
  await page.locator('.nlsb-toggle').click();
  await expect(page.locator('.nlsb-vgrid-unit').first()).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => /** @type {any} */ (window).__pressed), { timeout: 20_000 }).toBe(1);
});

test('メッセージの画面には会場のボタンも記録も出さず、相手のフォロワー数も控えない', async ({ context }) => {
  await serveInstagram(context);
  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || (await context.waitForEvent('serviceworker'));
  const page = await context.newPage();
  await page.goto('https://www.instagram.com/direct/t/1000001/');
  await page.evaluate(() => /** @type {any} */ (window).__touch('person.2'));
  await page.waitForTimeout(4000);
  await expect(page.locator('#nlsb-venue-root .nlsb-toggle')).toBeHidden();
  const kept = await sw.evaluate(async () => JSON.stringify(await chrome.storage.local.get(null)));
  expect(kept).not.toContain('person.2');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/ig-direct.png` });
});
