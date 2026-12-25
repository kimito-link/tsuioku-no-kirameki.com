// tiktok-foryou.spec.js — TikTok の「おすすめ」(URL に動画が無い画面)で、開いた瞬間に会場の入口が出て、
//   動画を送ると会場と横の欄がいま見ている動画へ付け替わるか。画面の形は 2026-12-24 の本物のページから(値は作りもの)。
import { test, expect } from './fixtures.js';
import { openInlineVenue } from './venueProbe.js';

const VIDEOS = [
  { id: '7282612548646554922', user: 'first.user', name: '一人目', desc: '一本目の動画', by: 'いちばんさん', text: '一本目のコメント' },
  { id: '7282612548646554933', user: 'second.user', name: '二人目', desc: '二本目の動画', by: 'にばんさん', text: '二本目のコメント' },
];

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>おすすめの人気動画を見よう | TikTok</title>
<style>body{margin:0;height:100vh;overflow:hidden}#feed{height:100vh;overflow:auto}section{display:block;height:100vh}#over{position:fixed;left:20px;bottom:40px}</style></head><body>
<div id="feed">${VIDEOS.map((v, i) => `<article data-e2e="recommend-list-item-container" data-scroll-index="${i}"><section data-e2e="feed-video" data-player-item-id="${v.id}"><div id="xgwrapper-0-${v.id}"></div></section></article>`).join('')}</div>
<div id="over" data-e2e="anchoring-description-layer"></div>
<script>
  const V = ${JSON.stringify(VIDEOS)};
  const paint = (v) => { document.getElementById('over').innerHTML = '<div data-e2e="cinema-creator-identity"><a data-e2e="video-author-avatar" href="/@' + v.user + '"></a><span data-cinema-mode-responsive-username><a href="/@' + v.user + '"><p>' + v.name + '</p></a></span></div><div data-e2e="video-desc">' + v.desc + '</div>'; };
  paint(V[0]);
  // 投稿者の表示は番号より 150ms おくれて変わる
  window.__next = () => { document.getElementById('feed').scrollTop = innerHeight; setTimeout(() => paint(V[1]), 150); };
</script></body></html>`;

test('TikTok のおすすめを開いた瞬間に会場の入口が出て、動画を送ると会場も横の欄も付いてくる', async ({ context }) => {
  test.setTimeout(150_000);
  /** @type {string[]} */
  const asked = [];
  await context.route(/^https:\/\/(?!127)/, async (r) => {
    const u = new URL(r.request().url());
    if (u.pathname === '/api/comment/list/') {
      const v = VIDEOS.find((x) => x.id === u.searchParams.get('aweme_id'));
      asked.push(String(v?.id));
      return r.fulfill({ json: { status_code: 0, total: 40, has_more: 1, cursor: 1, comments: [{ cid: `9${v?.id}`, text: v?.text, create_time: 1_798_000_000, user: { uid: `1${v?.id}`, unique_id: `c.${v?.user}`, nickname: v?.by } }] } });
    }
    return r.request().resourceType() === 'document' ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: PAGE }) : r.abort();
  });
  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || (await context.waitForEvent('serviceworker'));
  const base = sw.url().replace(/\/[^/]*$/, '');

  const page = await context.newPage();
  const t0 = Date.now();
  await page.goto('https://www.tiktok.com/foryou');
  const button = page.locator('#nlsb-venue-root .nlsb-toggle');
  await expect(button).toBeVisible({ timeout: 10_000 });
  console.log(`[tiktok おすすめ] 会場の入口まで ${Date.now() - t0}ms`);

  const card = () => sw.evaluate(async () => {
    const wrap = (await chrome.storage.local.get('nls_vod_video_watch_card_v1')).nls_vod_video_watch_card_v1;
    return { key: wrap?.videoId, title: wrap?.card?.title };
  });
  await expect.poll(card, { timeout: 15_000 }).toEqual({ key: `ttvid:first.user/${VIDEOS[0].id}`, title: '一本目の動画' });

  const panel = await context.newPage();
  await panel.goto(`${base}/sidepanel.html`);
  await page.bringToFront();
  const panelText = () => panel.frameLocator('iframe[data-nl-src]').locator('body').innerText();
  await expect.poll(panelText, { timeout: 30_000 }).toContain('一本目の動画');
  await expect.poll(panelText, { timeout: 30_000 }).toContain('いちばんさん');

  // 会場は見ている動画のコメントを書いた人が並ぶ
  await button.click();
  const venueText = () => page.locator('#nlsb-venue-root').innerText();
  await expect.poll(venueText, { timeout: 30_000 }).toContain('いちばんさん');

  await page.evaluate(() => /** @type {any} */ (window).__next());
  await expect.poll(card, { timeout: 10_000 }).toEqual({ key: `ttvid:second.user/${VIDEOS[1].id}`, title: '二本目の動画' });
  await expect.poll(venueText, { timeout: 30_000 }).toContain('にばんさん');
  await expect.poll(panelText, { timeout: 30_000 }).toContain('にばんさん');
  expect(await panelText()).not.toMatch(/一本目|いちばんさん/);
  expect(await venueText()).not.toContain('いちばんさん');
  // 数字の帯の件数は、前の動画の「15秒に1回」を待たずに出る
  await expect.poll(() => page.locator('#nlsb-venue-root .nlsb-stat--records').innerText(), { timeout: 4000 }).toMatch(/1\s*件/);
  // 次々に送る画面なので、続きがあっても1本につきコメントの一覧は1回だけ読む
  await page.waitForTimeout(4000);
  expect(asked).toEqual(VIDEOS.map((v) => v.id));
});

// 動画ページのコメント欄(ログイン済み)。欄の形は 2026-12-19 の本物のページから。中の文字を書き換えただけでは
// 投稿ボタンは押せず、欄が入力を受け取って初めて押せる。誰の動画にも送らないよう、投稿は __sent に積むだけ
const VIDEO_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>TikTok</title><style>#panel[hidden]{display:none}[contenteditable]{min-height:24px;width:240px}</style></head><body>
<div data-e2e="browse-video"></div><button data-e2e="comment-icon">コメント</button>
<div id="panel" hidden><div data-e2e="comment-input"><div id="box" contenteditable="true" role="textbox"></div></div><button data-e2e="comment-post" aria-disabled="true" disabled>投稿</button></div>
<script>
  window.__sent = [];
  const box = document.getElementById('box');
  const post = document.querySelector('[data-e2e="comment-post"]');
  let typed = '';
  const sync = () => { typed = box.textContent; post.disabled = !typed; post.setAttribute('aria-disabled', String(!typed)); };
  box.addEventListener('input', sync);
  document.querySelector('[data-e2e="comment-icon"]').addEventListener('click', () => { document.getElementById('panel').hidden = false; });
  // 本物は返事が来てから欄を空にする。そのあいだに二重に押せば2件になる
  post.addEventListener('click', () => { window.__sent.push(typed); setTimeout(() => { box.textContent = ''; sync(); }, 400); });
</script></body></html>`;

test('TikTok 動画: 会場の「ここから発言」が動画のコメント欄に入り、投稿ボタンが1回だけ押される', async ({ context }) => {
  test.setTimeout(90_000);
  await context.route(/^https:\/\/(?!127)/, (r) => {
    if (new URL(r.request().url()).pathname === '/api/comment/list/') return r.fulfill({ json: { status_code: 0, total: 0, has_more: 0, cursor: 0, comments: [] } });
    return r.request().resourceType() === 'document' ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: VIDEO_PAGE }) : r.abort();
  });
  const page = await context.newPage();
  await page.goto(`https://www.tiktok.com/@${VIDEOS[0].user}/video/${VIDEOS[0].id}`);
  await openInlineVenue(page);
  await page.locator('.nlsb-compose-input').fill('会場から動画へ');
  await page.locator('.nlsb-compose-send').click();
  await expect(page.locator('.nlsb-compose-status')).toHaveText('送信しました', { timeout: 15_000 });
  expect(await page.evaluate(() => /** @type {any} */ (window).__sent)).toEqual(['会場から動画へ']);
});
