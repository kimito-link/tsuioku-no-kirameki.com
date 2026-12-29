// list-page-no-leftover.spec.js — 配信でない一覧のページ(Instagram のホーム・各サービスのトップ)で、横の欄に前のニコ生・前の動画を残さず案内を出すか。
//   Instagram のホームでは「会場モード」を押すと、いま見ている投稿が開いて会場が始まるか(2026-12-26 りんく)。本物のサイトへは出ない。
import { test, expect } from './fixtures.js';
import { igMediaIdFromShortcode } from '../../src/lib/instagram/igParse.js';

const NICO_LV = 'lv351999001';
const TOPS = {
  instagram: 'https://www.instagram.com/',
  youtube: 'https://www.youtube.com/',
  twitch: 'https://www.twitch.tv/',
  kick: 'https://kick.com/',
  tiktok: 'https://www.tiktok.com/explore',
  twitcasting: 'https://twitcasting.tv/',
  whowatch: 'https://whowatch.tv/',
  showroom: 'https://www.showroom-live.com/',
  mixch: 'https://mixch.tv/',
  abema: 'https://abema.tv/',
};
/** 目で見る画面写真の置き場(VENUE_TOP_SHOTS=<dir>) */
const SHOTS = process.env.VENUE_TOP_SHOTS || '';
const CODES = ['DSampleAb1_', 'DSampleAb2_'];

/** 一覧の投稿。?plain=リンクがページごと読み込み直す形 */
const IG_HOME = `<!doctype html><meta charset="utf-8"><title>Instagram</title><style>article{height:900px}</style>
<main>${CODES.map((c, i) => `<article><a href="/owner.san/">owner.san</a> <a class="post" href="/owner.san/p/${c}/">${i + 2}時間前</a></article>`).join('')}</main>
<script>
  const load = (id) => { const x = new XMLHttpRequest(); x.open('GET', '/api/v1/media/' + id + '/comments/'); x.send(); };
  const ids = ${JSON.stringify(Object.fromEntries(CODES.map((c) => [c, igMediaIdFromShortcode(c)])))};
  const open = () => { const m = /\\/p\\/([^/]+)/.exec(location.pathname); if (!m) return; document.querySelector('main').textContent = '投稿のページ'; load(ids[m[1]]); };
  if (!new URLSearchParams(location.search).has('plain')) document.addEventListener('click', (e) => {
    const a = e.target.closest?.('a.post'); if (!a) return;
    e.preventDefault(); history.pushState({}, '', a.getAttribute('href')); open();
  });
  window.__home = () => { history.pushState({}, '', '/'); document.querySelector('main').innerHTML = ${JSON.stringify(`<article><a class="post" href="/owner.san/p/${CODES[1]}/">1時間前</a></article>`)}; };
  // プロフィールは写真が並ぶだけで、article も日時も無い
  if (location.pathname === '/owner.san/') document.querySelector('main').innerHTML = ${JSON.stringify(CODES.map((c) => `<a class="post" href="/owner.san/p/${c}/" style="display:inline-block;width:300px;height:300px;background:#ddd"></a>`).join(' '))};
  open();
</script>`;

/** @param {import('@playwright/test').BrowserContext} context */
async function prepare(context) {
  await context.route(/^https:\/\/(?!127)/, (r) => {
    const u = new URL(r.request().url());
    if (u.pathname.startsWith('/api/v1/media/')) {
      const user = { username: `person.${CODES.findIndex((c) => u.pathname.includes(igMediaIdFromShortcode(c))) + 1}`, full_name: '', is_verified: false, profile_pic_url: '' };
      return r.fulfill({ json: { comment_count: 1, has_more_comments: false, comments: [{ pk: '18000001', text: '投稿のコメント', created_at: 1_798_000_000, comment_like_count: 0, child_comment_count: 0, user }] } });
    }
    if (r.request().resourceType() !== 'document') return r.abort();
    return r.fulfill({ contentType: 'text/html; charset=utf-8', body: u.hostname === 'www.instagram.com' ? IG_HOME : '<!doctype html><title>fake</title>一覧' });
  });
  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || (await context.waitForEvent('serviceworker'));
  // 0.1.2636 より前の版が、ニコ生以外の横の欄の控えに本物のニコ生の番号と数字を残していた形
  await sw.evaluate((lv) => chrome.storage.local.set({
    nls_recording_consent_v1: 'agreed',
    'ytm:nls_last_watch_url': `https://live.nicovideo.jp/watch/${lv}`,
    [`ytm:nls_watch_snapshot_${lv}`]: { liveId: lv, url: `https://live.nicovideo.jp/watch/${lv}`, broadcastTitle: '前のニコ生の題', broadcasterName: '前の生主', officialCommentCount: 658, viewerCountFromDom: 267, updatedAt: Date.now(), capturedAt: Date.now() },
  }), NICO_LV);
  return sw.url().replace(/\/[^/]*$/, '');
}

/** @param {import('@playwright/test').Page} panel */
const panelBody = (panel) => panel.frameLocator('iframe[data-nl-src]').locator('body');

/**
 * 横の欄の iframe の中に、いま読み込まれている文書の URL の問い合わせ部分。
 * iframe の src を書き換えた直後は、中にはまだ前のサービスの文書が残っている。src だけを見て先へ進むと、
 * 前の文書(幕はとうに閉じている)で「幕が無い・読み込み中が無い」を確かめてしまい、そのあと入れ替わった
 * 新しい文書の幕(開いて約1秒は残る)を拾って赤になる(2026-12-27 CI: TikTok の番で「読み込み中」)。
 * @param {import('@playwright/test').Page} panel
 */
const panelDocSearch = (panel) => panelBody(panel).evaluate(() => location.search, null, { timeout: 2_000 }).catch(() => '');

test('どのサービスのトップでも、横の欄に前のニコ生を出さず案内を出す', async ({ context }) => {
  test.setTimeout(240_000);
  const base = await prepare(context);
  const tab = await context.newPage();
  await tab.goto(TOPS.instagram);
  const panel = await context.newPage();
  await panel.goto(`${base}/sidepanel.html`);
  for (const [site, url] of Object.entries(TOPS)) {
    await tab.goto(url);
    await tab.bringToFront();
    await expect.poll(() => panel.evaluate(() => document.querySelector('iframe[data-nl-src]')?.getAttribute('src')), { timeout: 15_000 }).toMatch(new RegExp(`site=${site}$`));
    // src が変わっただけでなく、中の文書がこのサービスの物に入れ替わってから見る
    await expect.poll(() => panelDocSearch(panel), { timeout: 15_000, message: `${site}: 横の欄の中身が入れ替わる` }).toMatch(new RegExp(`site=${site}$`));
    await expect(panelBody(panel).locator('#noWatchRankingHint'), site).toBeVisible({ timeout: 15_000 });
    await expect(panelBody(panel).locator('#nlInitialLoadShade'), site).toBeHidden({ timeout: 5_000 });
    // 待っても来ない数を「読み込み中」のまま止めない
    await expect(panelBody(panel), site).not.toContainText('読み込み中', { timeout: 15_000, useInnerText: true });
    await panel.waitForTimeout(1000);
    const text = await panelBody(panel).innerText();
    expect(text, site).not.toMatch(/読み込み中|658|267|前の生主|前のニコ生/);
  }
});

test('Instagram のホームで会場モードを押すと、見えている投稿の会場が開き、ホームへ戻ると案内に戻る', async ({ context }) => {
  test.setTimeout(180_000);
  const base = await prepare(context);
  const page = await context.newPage();
  await page.goto(TOPS.instagram);
  const button = page.locator('.nlsb-toggle:visible').first();
  await expect(button).toBeVisible({ timeout: 5000 });
  const panel = await context.newPage();
  // 遅い PC: 読み込みの戻る順が入れ替わっても、ホームへ戻った後に前の投稿の人を描かない
  await panel.addInitScript(() => {
    const local = globalThis.chrome?.storage?.local;
    if (!local) return;
    const get = local.get.bind(local);
    let n = 0;
    local.get = async (...args) => {
      n += 1;
      await new Promise((done) => setTimeout(done, (n * 337) % 900));
      return get(...args);
    };
  });
  await panel.goto(`${base}/sidepanel.html`);
  await page.bringToFront();
  await expect(panelBody(panel)).toContainText('いま見ている投稿が開いて', { timeout: 15_000 });

  await button.click();
  await expect(page).toHaveURL(new RegExp(`/p/${CODES[0]}/`));
  await expect(page.locator('html')).toHaveClass(/nlsb-venue-open/, { timeout: 20_000 });
  await expect(page.locator('#nlsb-venue-root')).toContainText('person.1', { timeout: 20_000 });
  await expect(panelBody(panel)).toContainText('person.1', { timeout: 20_000 });

  // 会場を閉じてホームへ戻る。前の投稿は横の欄に残さない
  await page.locator('#nlsb-venue-root .nlsb-close-btn').click();
  await page.evaluate(() => /** @type {any} */ (window).__home());
  await expect(panelBody(panel).locator('#noWatchRankingHint')).toBeVisible({ timeout: 20_000 });
  await expect(panelBody(panel)).not.toContainText('person.1');

  // 会場がもう載っているページでも、同じボタンで次の投稿が開く
  await page.waitForTimeout(3000);
  await page.locator('.nlsb-toggle:visible').first().click();
  await expect(page).toHaveURL(new RegExp(`/p/${CODES[1]}/`));
  await expect(page.locator('html')).toHaveClass(/nlsb-venue-open/, { timeout: 20_000 });
  await expect(page.locator('#nlsb-venue-root')).toContainText('person.2', { timeout: 20_000 });
});

test('投稿のリンクがページごと読み込み直しても会場が開き、投稿が無ければ理由が出る', async ({ context }) => {
  test.setTimeout(90_000);
  await prepare(context);
  const page = await context.newPage();
  await page.goto(`${TOPS.instagram}?plain`);
  await page.evaluate(() => window.scrollTo(0, 900));
  await page.locator('.nlsb-toggle').click();
  await expect(page).toHaveURL(new RegExp(`/p/${CODES[1]}/`));
  await expect(page.locator('html')).toHaveClass(/nlsb-venue-open/, { timeout: 20_000 });

  await page.goto(TOPS.instagram);
  await page.evaluate(() => { document.querySelector('main').textContent = ''; });
  await page.locator('.nlsb-toggle').click();
  await expect(page.locator('.nlsb-toggle')).toHaveText('投稿が見えてから押してください');
  await expect(page.locator('.nlsb-toggle')).toHaveText('🏟 会場モード', { timeout: 6000 });
});

// 2026-12-29 りんくの画面: 別のタブに投稿を開いたままプロフィールを見ると、横の欄にその投稿の数字が出て、会場の開き方も分からなかった
test('Instagram のプロフィールでは、別のタブの投稿の数字を出さず、横の欄の「会場だけにする」で見えている投稿の会場が開く', async ({ context }) => {
  test.setTimeout(120_000);
  const base = await prepare(context);
  const post = await context.newPage();
  await post.goto(`${TOPS.instagram}p/${CODES[1]}/`);
  const panel = await context.newPage();
  await panel.setViewportSize({ width: 420, height: 800 });
  await panel.goto(`${base}/sidepanel.html`);
  await post.bringToFront();
  await expect(panelBody(panel)).toContainText('person.2', { timeout: 30_000 });
  await expect(panelBody(panel).locator('#nlInitialLoadShade')).toBeHidden({ timeout: 15_000 });
  await panel.waitForTimeout(SHOTS ? 6000 : 0);
  if (SHOTS) await panel.screenshot({ path: `${SHOTS}/pop-post.png` });

  const page = await context.newPage();
  await page.goto(`${TOPS.instagram}owner.san/`);
  await page.bringToFront();
  await page.waitForTimeout(6000);
  if (SHOTS) await panel.screenshot({ path: `${SHOTS}/pop-profile.png` });
  await expect(panelBody(panel).locator('#noWatchRankingHint')).toBeVisible({ timeout: 15_000 });
  await expect(panelBody(panel)).not.toContainText('person.2');
  await expect(panelBody(panel).locator('#liveStatCommentsBreakdown')).toBeHidden();
  await expect(page.locator('.nlsb-toggle:visible').first()).toBeVisible();

  // 拡張の画面を押すとそのタブが前に出てしまう(本物の横の欄では起きない)ので、押す合図だけを送る
  await panelBody(panel).locator('#nlPopVenueOnlyBtn').dispatchEvent('click');
  await expect(page).toHaveURL(new RegExp(`/p/${CODES[0]}/`), { timeout: 15_000 });
  await expect(page.locator('#nlsb-venue-root')).toContainText('person.1', { timeout: 20_000 });
});
