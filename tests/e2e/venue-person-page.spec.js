/**
 * 会場で人を押すと、その人のページが開く(2026-12-23 りんく「会場モードのリスナーのアカウントからそのチャンネルにとべない」)。
 * 席・応援者トップ・PICK UP のどれを押しても、開いたタブの住所がその人の正解(personPages.js)と同じ。
 * ページが無い人(匿名・SHOWROOM・ABEMA)にはリンクを出さない。
 */
import { expectInfluenceFacesShown } from './influenceFaces.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { testOffline as test, expect } from './fixtures.js';
import { NICO_PEOPLE, PERSON_PAGES, YT_VIDEO_PEOPLE, blankOutsidePages, chatItemsOf, pressAndReadOpenedUrl } from './personPages.js';
import { readStreamSummary } from './readStreamSummary.js';
import { computePseudoLvForVideoId } from '../../src/lib/youtube/ytPseudoLv.js';

const SHOTS = process.env.PERSON_PAGE_SHOTS || '';

/** @param {import('@playwright/test').BrowserContext} context */
async function extWorker(context) {
  return context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || context.waitForEvent('serviceworker', { timeout: 60_000 });
}

/**
 * 発言パネルから開いたページ。リンクが無ければ ''。
 * @param {import('@playwright/test').Page} page
 */
async function openPageFromPanel(page) {
  const links = page.locator('.nlsb-speech-panel .nlsb-roster-head a');
  const hrefs = await links.evaluateAll((els) => els.map((a) => /** @type {HTMLAnchorElement} */ (a).href));
  if (!hrefs.length) return '';
  expect(new Set(hrefs).size, '名前とボタンの行き先が同じ').toBe(1);
  return pressAndReadOpenedUrl(page, () => page.locator('.nlsb-speech-panel .nlsb-person-page').click());
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {{ name: string, page: string }[]} people
 * @param {string} service
 */
async function checkEveryone(page, people, service) {
  const title = page.locator('.nlsb-speech-panel .nlsb-roster-title');
  await expect(page.locator('.nlsb-seats .nl-story-userlane-cell')).toHaveCount(people.length, { timeout: 30_000 });
  await expect(page.locator('.nlsb-topbar-cell').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.nlsb-pickup__meta')).toBeVisible({ timeout: 30_000 });
  if (service !== 'niconico') {
    const pickup = page.locator('.nlsb-pickup__meta');
    expect(await pickup.innerText(), `[${service}] PICK UP に画面の中だけの番号を出さない`).not.toMatch(/8\d{9}|匿名\d/);
    expect(await pickup.getAttribute('href') || '', `[${service}] PICK UP の行き先`).not.toContain('nicovideo.jp');
  }
  for (const [where, sel] of [['席', '.nlsb-seats .nl-story-userlane-avatar'], ['応援者トップ', '.nlsb-topbar-cell .nl-story-userlane-avatar'], ['PICK UP', '.nlsb-pickup__meta']]) {
    const count = await page.locator(sel).count();
    const seen = new Set();
    for (let i = 0; i < count; i += 1) {
      await page.locator(sel).nth(i).click();
      await expect(title).toContainText('の発言（全 1 件）');
      const head = (await title.innerText()).split(' の発言')[0];
      const who = people.find((p) => p.name && head === p.name) || people.find((p) => !p.name && /^匿名\d+$/.test(head));
      expect(who, `[${service}] ${where}の「${head}」が入れた人の誰か`).toBeTruthy();
      if (!who) continue;
      if (SHOTS && where === '席' && i === 0) {
        fs.mkdirSync(SHOTS, { recursive: true });
        await page.screenshot({ path: path.join(SHOTS, `${service}.png`) });
      }
      expect(await openPageFromPanel(page), `[${service}] ${where}の ${head} の行き先`).toBe(who.page);
      seen.add(head);
      await page.locator('.nlsb-speech-panel .nlsb-roster-close').click();
    }
    if (where !== 'PICK UP') expect(seen.size, `[${service}] ${where}で全員を押した`).toBe(people.length);
  }
}

for (const s of PERSON_PAGES) {
  test(`${s.service}: 会場の席・応援者トップ・PICK UP から、その人のページが開く`, async ({ context }) => {
    await blankOutsidePages(context);
    const sw = await extWorker(context);
    const base = sw.url().replace(/\/[^/]*$/, '');
    const helper = await context.newPage();
    await helper.goto(`${base}/status.html`);
    const res = await helper.evaluate(([videoId, items]) => chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId, items, claimActive: false } }), /** @type {const} */ ([s.key, chatItemsOf(s)]));
    expect(res?.ok).toBe(true);
    await expect.poll(async () => !!(await readStreamSummary(sw, s.key)), { timeout: 30_000 }).toBe(true);
    const page = await context.newPage();
    await page.goto(`${base}/yt-venue.html?lv=${computePseudoLvForVideoId(s.key)}`);
    await checkEveryone(page, s.people, s.service);
    await expectInfluenceFacesShown(page, expect, { label: `${s.service} 会場`, unread: false });
  });
}

test('niconico: 会場の席・応援者トップ・PICK UP から、その人のページが開く', async ({ context }) => {
  await blankOutsidePages(context);
  const sw = await extWorker(context);
  const base = sw.url().replace(/\/[^/]*$/, '');
  const LV = 'lv348877002';
  const now = Date.now();
  // 名前がまだ届いていない登録ユーザー(匿名ではないので「匿名N」にしない)
  const nicoPeople = [...NICO_PEOPLE, { name: 'ID 10000003', userId: '10000003', page: 'https://www.nicovideo.jp/user/10000003' }];
  const rows = nicoPeople.map((p, i) => ({ id: `c${i}`, no: i + 1, commentNo: i + 1, text: `こんにちは${i}`, userId: p.userId, nickname: p.name.startsWith('ID ') ? '' : p.name, liveId: LV, capturedAt: now - 1000 * (nicoPeople.length - i) }));
  await sw.evaluate(([lv, r]) => chrome.storage.local.set({ [`nls_comments_${lv}`]: r, [`nls_ctail_${lv}`]: r }), /** @type {const} */ ([LV, rows]));
  const page = await context.newPage();
  await page.goto(`${base}/venue.html?lv=${LV}`);
  await checkEveryone(page, nicoPeople, 'niconico');
  await expectInfluenceFacesShown(page, expect, { label: 'ニコ生 会場', unread: false });
});

test('YouTube の動画: 席からも応援者トップからも、その人のチャンネルが開く', async ({ context }) => {
  const VID = 'kKl0E22tU78';
  const thread = fs.readFileSync(fileURLToPath(new URL(`../../src/lib/youtube/fixtures/real-dom/${VID}-thread-pinned-hikakin.slim.html`, import.meta.url)), 'utf8');
  const player = { videoDetails: { videoId: VID, isLive: false, isLiveContent: false, viewCount: '1', lengthSeconds: '60' }, microformat: { playerMicroformatRenderer: { likeCount: '1', publishDate: '2026-12-19T05:00:00-08:00' } } };
  const html = `<!doctype html><meta charset="utf-8"><link rel="canonical" href="https://www.youtube.com/watch?v=${VID}"><title>テスト - YouTube</title><h1>テスト</h1>
<ytd-watch-flexy video-id="${VID}"></ytd-watch-flexy><script>var ytInitialData = ${JSON.stringify({ currentVideoEndpoint: { watchEndpoint: { videoId: VID } } })}; var ytInitialPlayerResponse = ${JSON.stringify(player)};</script><div id="comments"></div>`;
  await blankOutsidePages(context);
  await context.route(`https://www.youtube.com/watch?v=${VID}`, (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html }));
  const page = await context.newPage();
  await page.goto(`https://www.youtube.com/watch?v=${VID}`);
  await page.locator('button', { hasText: '会場モード' }).first().click({ timeout: 30_000 });
  await page.evaluate(({ src, names }) => {
    names.forEach((name, i) => {
      const host = document.createElement('div');
      host.innerHTML = src.replaceAll('HikakinTV', name).replaceAll('Ugw27FMYslim-puwlZl4AaABAg', `Ugw27FMYslim-puwlZl4Aa000${i}`);
      const el = host.firstElementChild;
      el.querySelector('#replies')?.remove();
      el.querySelector('#author-comment-badge')?.replaceChildren();
      el.querySelector('.channel-owner')?.classList.remove('channel-owner'); // 複製元は投稿者本人
      el.querySelector('#pinned-comment-badge')?.replaceChildren();
      el.querySelector('ytd-comment-view-model')?.removeAttribute('pinned');
      for (const img of el.querySelectorAll('img')) img.removeAttribute('src');
      document.getElementById('comments').append(el);
    });
  }, { src: thread, names: YT_VIDEO_PEOPLE.map((p) => p.name) });

  const seats = page.locator('.nlsb-vgrid-unit');
  const faces = page.locator('.nlsb-topbar-cell');
  await expect(seats).toHaveCount(YT_VIDEO_PEOPLE.length, { timeout: 30_000 });
  await expect(faces).toHaveCount(YT_VIDEO_PEOPLE.length, { timeout: 30_000 });
  for (const p of YT_VIDEO_PEOPLE) {
    const face = seats.filter({ hasText: p.name }).locator('.nl-story-userlane-avatar').first();
    expect(await pressAndReadOpenedUrl(page, () => face.click()), `席の ${p.name}`).toBe(p.page);
  }
  for (const p of YT_VIDEO_PEOPLE) {
    await faces.filter({ hasText: p.name.slice(0, 4) }).locator('.nl-story-userlane-avatar').click();
    expect(await openPageFromPanel(page), `応援者トップの ${p.name}`).toBe(p.page);
    await page.locator('.nlsb-speech-panel .nlsb-roster-close').click();
  }
});
