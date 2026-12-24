/**
 * 会場と POP(横の欄)を両方出したとき、同じものを2か所に出さない(2026-12-22 りんく)。
 *   - どの情報も、会場か POP のどちらかには必ず出ている
 *   - 有料の入り口(マーケHTML)は、分担の前とあとで同じ場所にある
 *   - 会場を閉じる・しまうと、POP に全部戻る
 *   - 書きかけの文がある間は、POP の発言欄を消さない
 *   - 別ウィンドウの会場と POP の記録の件数がずれない
 * 正本: src/lib/panelPresence.js
 */
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from './fixtures.js';
import { E2E_MOCK_WATCH_URL } from './constants.js';
import { openInlineVenue } from './venueProbe.js';
import { computePseudoLvForVideoId } from '../../src/lib/youtube/ytPseudoLv.js';
import { readStreamSummary } from './readStreamSummary.js';

const LV = 'lv888888888';
const SHOTS = process.env.VENUE_POP_SHOTS || '';

const row = (i, at) => ({ id: `c${i}`, commentNo: String(i + 1), text: `こんにちは ${i}`, liveId: LV, userId: String(100000 + (i % 30)), nickname: `ユーザー${i % 30}`, capturedAt: at });

async function seed(context) {
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  const now = Date.now();
  await sw.evaluate((items) => chrome.storage.local.set(items), {
    [`nls_comments_${LV}`]: Array.from({ length: 60 }, (_, i) => row(i, now - (60 - i) * 1000)),
    [`nls_koken_api_contrib_${LV}`]: { liveId: LV, rows: [1, 2, 3].map((r) => ({ rank: r, name: `応援者${r}`, contribution: 4000 - 1000 * r })) }
  });
  return { sw, base: sw.url().replace(/\/[^/]*$/, '') };
}

/** 横の欄の本物のページを開き、会場のタブを前に戻す。中の POP を返す。 */
async function openPanel(context, base, page) {
  const panel = await context.newPage();
  await panel.setViewportSize({ width: 520, height: 900 });
  await panel.goto(`${base}/sidepanel.html`);
  await expect.poll(() => panel.frames().some((f) => f.url().includes('popup.html')), { timeout: 30_000 }).toBe(true);
  const pop = panel.frames().find((f) => f.url().includes('popup.html'));
  await page.bringToFront();
  await expect(pop.locator('#sceneStoryUserLaneStack .nl-story-userlane-cell').first()).toBeAttached({ timeout: 60_000 });
  return { panel, pop };
}

async function shot(page, name) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
}

test('両方出すと分担し、会場を閉じる・しまうと POP に全部戻る', async ({ context }) => {
  test.setTimeout(180_000);
  const { base } = await seed(context);
  const page = await context.newPage();
  await page.setViewportSize({ width: 885, height: 783 });
  await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.nlsb-toggle')).toBeVisible({ timeout: 30_000 });
  const { panel, pop } = await openPanel(context, base, page);

  const inPop = { ranking: pop.locator('#topSupportRankStrip'), seats: pop.locator('#sceneStoryUserLaneStack'), compose: pop.locator('#commentInput') };
  const inVenue = { ranking: page.locator('.nlsb-topbar-list'), seats: page.locator('.nlsb-seats'), compose: page.locator('.nlsb-compose-input, .nlsb-compose textarea, .nlsb-compose input').first() };
  const popOnly = { stats: pop.locator('#liveStatCards'), official: pop.locator('#northStarLanes'), marketing: pop.locator('#exportMarketingQuickBtn') };
  const splitRow = pop.locator('#nlVenueSplitRow');
  const everythingInPop = async () => {
    for (const [name, el] of Object.entries({ ...inPop, ...popOnly })) await expect(el, `POP だけのとき ${name}`).toBeVisible({ timeout: 20_000 });
    await expect(splitRow).toBeHidden();
  };

  await everythingInPop();
  const marketingAt = await popOnly.marketing.boundingBox();
  await shot(panel, 'pop-only');

  await openInlineVenue(page);
  for (const [name, el] of Object.entries(inPop)) await expect(el, `分担中の POP の ${name}`).toBeHidden({ timeout: 10_000 });
  for (const [name, el] of Object.entries(inVenue)) await expect(el, `分担中の会場の ${name}`).toBeVisible({ timeout: 30_000 });
  for (const [name, el] of Object.entries(popOnly)) await expect(el, `分担中の POP の ${name}`).toBeVisible();
  await expect(page.locator('.nlsb-stat-strip')).toBeHidden();
  await expect(page.locator('.nlsb-topbar-official')).toBeHidden();
  await expect(pop.locator('#composeQuickOpenBtn')).toBeHidden();
  await expect(splitRow).toContainText('順位・席・発言欄は会場に出ています');
  // どこへ移ったかの1行は、数字より上(カードの多いサービスでも最初の画面に入る)
  expect((await splitRow.boundingBox()).y).toBeLessThan((await pop.locator('#liveStatCards').boundingBox()).y);
  // 会場を開くと読み上げが ON になる。ミュートは会場にあるので、POP のボタン列には足さない
  await expect(pop.locator('#openComeviewVoiceBtn')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.nl-mute-btn')).toBeVisible();
  await expect(pop.locator('.nl-mute-btn')).toBeHidden();
  expect(await popOnly.marketing.boundingBox()).toEqual(marketingAt);
  await shot(panel, 'both-pop');
  await shot(page, 'both-venue');

  // 会場を最小化する(発言のために脇へよける)と POP に戻り、出し直すと分担に戻る
  await page.getByRole('button', { name: '最小化' }).click();
  await everythingInPop();
  await page.locator('.nlsb-toggle').click();
  await expect(inPop.seats).toBeHidden();

  // 「ここにも出す」は POP を開き直しても残る
  await splitRow.locator('button').click();
  await expect(inPop.seats).toBeVisible();
  await expect(inPop.compose).toBeVisible();
  await panel.reload();
  await expect.poll(() => panel.frames().find((f) => f.url().includes('popup.html'))?.locator('#nlVenueSplitRow').textContent().catch(() => ''), { timeout: 30_000 }).toContain('会場と同じものも出しています');
  const again = panel.frames().find((f) => f.url().includes('popup.html'));
  await again.locator('#nlVenueSplitRow button').click();
  await expect(again.locator('#sceneStoryUserLaneStack')).toBeHidden();

  // 書きかけの文がある間は発言欄を残す
  await page.locator('.nlsb-close-btn').click();
  await again.locator('#commentInput').fill('書きかけ');
  await openInlineVenue(page);
  await expect(again.locator('#sceneStoryUserLaneStack')).toBeHidden();
  await expect(again.locator('#commentInput')).toBeVisible();
  await again.locator('#commentInput').fill('');
  await expect(again.locator('#commentInput')).toBeHidden();

  // 会場を閉じる・ページを離れると、全部 POP に戻る
  await page.goto('about:blank');
  await expect(again.locator('#sceneStoryUserLaneStack')).toBeVisible();
  await expect(again.locator('#commentInput')).toBeVisible();
});

/**
 * POP と会場の件数の差。2つの窓は同じ知らせを受けて別々に描くので、描き替えの間だけ違う(実測 23〜58ms・まとめて届いた2〜3件ぶん)。
 * 見たいのは残り続ける差なので、違ったときは 0.5 秒まで読み直し、いちばん小さい差を返す。
 */
async function lastingGap(pop, venue) {
  const num = async (loc) => Number((await loc.textContent()).replace(/\D/g, ''));
  let best = { gap: Infinity, text: '' };
  for (const until = Date.now() + 500; best.gap > 0 && Date.now() < until;) {
    const [a, b] = await Promise.all([num(pop), num(venue)]);
    if (Math.abs(a - b) < best.gap) best = { gap: Math.abs(a - b), text: `${a}/${b}` };
  }
  return best;
}

test('別ウィンドウの会場と POP の記録の件数がずれない', async ({ context }) => {
  test.setTimeout(180_000);
  const { base } = await seed(context);
  const page = await context.newPage();
  await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
  const { panel, pop } = await openPanel(context, base, page);
  const venue = await context.newPage();
  await venue.setViewportSize({ width: 1280, height: 800 });
  await venue.goto(`${base}/venue.html?lv=${LV}`);
  const inVenue = venue.locator('.nlsb-stat-strip [data-stat="records"] .nlsb-stat__val');
  await expect(inVenue).toHaveText(/\d/, { timeout: 30_000 });
  // 別ウィンドウの会場は全部出すので、POP もしまわない
  await expect(pop.locator('#sceneStoryUserLaneStack')).toBeVisible();
  await panel.bringToFront();

  const num = async (loc) => Number((await loc.textContent()).replace(/\D/g, ''));
  let worst = 0;
  let viewersApart = 0;
  const seen = [];
  for (let i = 61; i <= 90; i += 1) {
    // ページのコメント欄に1件足す=本物と同じ経路で記録される
    await page.evaluate((no) => {
      document.getElementById('mock-table').insertAdjacentHTML('beforeend', `<div class="table-row" data-comment-type="normal" role="row"><span class="comment-number">${no}</span><div class="content-area"><span class="comment-text">追加 ${no}</span></div></div>`);
      document.getElementById('e2e-mock-viewer-count-sentinel').innerHTML = `現在 <strong>${9800 + Math.floor(no / 3)}人が視聴中</strong>`;
    }, i);
    await panel.waitForTimeout(700);
    const { gap, text } = await lastingGap(pop.locator('#liveStatComments'), inVenue);
    worst = Math.max(worst, gap);
    seen.push(text);
    const [va, vb] = await Promise.all([num(pop.locator('#watchViewerDom')), num(venue.locator('.nlsb-stat-strip [data-stat="visitor"] .nlsb-stat__val'))]);
    if (va !== vb) viewersApart += 1;
  }
  console.log(`POP/会場 ${seen.join(' ')} 最大差 ${worst}・来場者数が違っていた回数 ${viewersApart}/30`);
  expect(new Set(seen).size).toBeGreaterThan(5); // 件数が動いていること
  expect(worst).toBeLessThanOrEqual(1);
  expect(viewersApart).toBeLessThanOrEqual(2); // 描き替えの瞬間を読んだ分
});

/** 配信キー(src/lib/platform/streamPlatform.js)と、横の欄がタブの URL から作る指定 */
const SERVICES = [
  ['youtube', 'vAbCdEfGh12', 'yt:vAbCdEfGh12'],
  ['twitch', 'tw.testlogin.4242424242', 'twitch:testlogin'],
  ['kick', 'kk.testkick.9001', 'kick:testkick'],
  ['whowatch', 'ww.24680.13579', 'whowatch:24680'],
  ['showroom', 'sr.test_room.555666', 'showroom:test_room'],
  ['mixch', 'mx.123456.7777', 'mixch:123456'],
  ['tiktok', 'tt.testtok.7300000001', 'tiktok:testtok'],
  ['twitcasting', 'tc.testcaster.8888', 'twitcasting:testcaster'],
  ['abema', 'ab.testabema.sess01', 'abema:testabema']
];

for (const [service, key, stream] of SERVICES) {
  test(`${service}: 別ウィンドウの会場と POP の記録の件数がずれない`, async ({ context }) => {
    test.setTimeout(120_000);
    const { sw, base } = await seed(context);
    const helper = await context.newPage();
    await helper.goto(`${base}/status.html`, { waitUntil: 'domcontentloaded' });
    const send = (from, to) => helper.evaluate(({ videoId, items }) => chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId, chatFilterLabel: '', items, claimActive: true } }), {
      videoId: key,
      items: Array.from({ length: to - from }, (_, k) => from + k).map((i) => ({ id: `${service}-${i}`, channelId: `person-${i % 5}`, name: `ファン${i % 5}`, login: `fan${i % 5}`, iconUrl: '', badges: [], ts: '', text: `こんにちは ${i}`, kind: 'text', amount: 0, currency: '', postedAtMs: Date.now() }))
    });
    await send(0, 12);
    await expect.poll(async () => !!(await readStreamSummary(sw, key)), { timeout: 30_000 }).toBe(true);

    const pop = await context.newPage();
    await pop.goto(`${base}/yt-sidepanel.html?inline=1&dock=sidepanel&stream=${encodeURIComponent(stream)}&site=${service}`);
    const venue = await context.newPage();
    await venue.setViewportSize({ width: 1280, height: 800 });
    await venue.goto(`${base}/yt-venue.html?lv=${computePseudoLvForVideoId(key)}`);
      const inVenue = venue.locator('.nlsb-stat-strip [data-stat="records"] .nlsb-stat__val');
    const inPop = pop.locator('#liveStatComments');
    await expect(inVenue).toHaveText('12', { timeout: 30_000 });
    await expect(inPop).toHaveText('12', { timeout: 30_000 });
    await pop.bringToFront();

    const seen = [];
    let worst = 0;
    for (let i = 12; i < 22; i += 1) {
      await send(i, i + 1);
      await pop.waitForTimeout(700);
      const { gap, text } = await lastingGap(inPop, inVenue);
      worst = Math.max(worst, gap);
      seen.push(text);
    }
    console.log(`${service} POP/会場 ${seen.join(' ')} 最大差 ${worst}`);
    expect(new Set(seen).size).toBeGreaterThan(5);
    expect(worst).toBeLessThanOrEqual(1);
  });
}
