// video-comment-feed.spec.js — ミクチャの動画・ふわっちの過去の配信のコメントが会場に並び、下まで送ると最後まで読むか。
//   返事の形は 2026-12-27 に本物のページで測ったもの。本物のサイトへは出ない。
import { test, expect } from './fixtures.js';

test('ミクチャの動画の会場に、コメントとギフトをした人が並ぶ', async ({ context }) => {
  test.setTimeout(60_000);
  const comments = Array.from({ length: 30 }, (_, i) => ({
    id: 100_000_100 - i, secret: false, user_id: 20_000_000 + i, user_name: i === 3 ? '　　' : `見た人${i}`, profile_image_url: '', created: 1_798_000_000 - i * 60,
    ...(i % 3 === 1 ? { item_name: '花束', item_resource_url: 'https://mixch.tv/i.json' } : { comment: `すてきな歌 ${i}` }),
  }));
  await context.route(/^https:\/\/(?!127)/, (r) => {
    const u = new URL(r.request().url());
    if (r.request().resourceType() === 'document') return r.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><meta charset="utf-8"><title>動画</title><main>動画のページ</main>' });
    if (u.pathname === '/api-web/movies/HNnBL3fV') return r.fulfill({ json: { movie: { title: '歌ってみた', userId: 12345678, userName: '歌う人', profileImageUrl: '' } } });
    if (u.pathname !== '/api-web/movies/HNnBL3fV/comments') return r.abort();
    const from = u.searchParams.has('cursor') ? 20 : 0;
    const part = comments.slice(from, from + 20);
    return r.fulfill({ json: { comments: part, commentsCount: 30, hasNext: from === 0, nextCursor: part.at(-1).id } });
  });
  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || (await context.waitForEvent('serviceworker'));
  await sw.evaluate(() => chrome.storage.local.set({ nls_recording_consent_v1: 'agreed', nls_voice_reading_enabled_v1: true }));
  const page = await context.newPage();
  await page.goto('https://mixch.tv/m/HNnBL3fV');
  await page.locator('.nlsb-toggle').click();
  const seats = page.locator('.nlsb-vgrid-unit');
  await expect(seats).toHaveCount(20, { timeout: 15_000 });
  await expect(page.locator('.nlsb-seats')).toContainText('すてきな歌 0');
  await expect(page.locator('.nlsb-seats')).toContainText('花束で応援しました');
  // 名前が空の人に、中の番号(mx:…)を出さない
  await expect(page.locator('.nlsb-seats')).toContainText('ミクチャ0003');
  expect(await page.locator('#nlsb-venue-root').innerText()).not.toContain('mx:');
  // 動画では読み上げを押せない。「ON」のままにしない
  await expect(page.locator('.nlsb-voice-btn')).toBeDisabled();
  await expect(page.locator('.nlsb-voice-btn')).toHaveText('🔈 読み上げはライブで');
  await expect(page.locator('.nlsb-vgrid-empty')).toBeHidden();
  await page.locator('.nlsb-seats').hover();
  await page.mouse.wheel(0, 4000);
  await expect(seats).toHaveCount(30, { timeout: 20_000 });
  await expect(page.locator('.nlsb-title')).toHaveText('会場参加者 30人');
  await expect(page.locator('.nlsb-loading-more')).toBeHidden({ timeout: 10_000 }); // 読み終えたら「読み込み中」を消す
});

test('ふわっちの過去の配信で、続きのコメントと配信者名・再生数が出る', async ({ context }) => {
  test.setTimeout(60_000);
  const user = (n, name) => ({ id: n, user_path: `w:u${n}`, name, icon_url: '', user_profile: {} });
  const row = (n) => ({ id: 6470278078 - n, user: user(100 + n, `来た人${n}`), comment_type: 'BY_PUBLIC', message: `こんばんは ${n}`, posted_at: 1791536456000 - n * 60_000 });
  const live = { id: 77835643, live_status: 'FINISHED', title: '夜の雑談', user: user(9, '配信する人'), comment_count: 30 };
  const asked = [];
  // 続きは最初の20席を確かめてから返す(先に届くと30席になり、遅い機械で落ちた)
  let releaseMore;
  const more = new Promise((resolve) => { releaseMore = resolve; });
  await context.route(/^https:\/\/(?!127)/, async (r) => {
    const u = new URL(r.request().url());
    if (r.request().resourceType() === 'document') return r.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><meta charset="utf-8"><title>夜の雑談 - ふわっち</title><main>過去の配信</main>' });
    if (u.hostname !== 'api.whowatch.tv' || u.pathname !== '/lives/77835643') return r.abort();
    const since = u.searchParams.get('next_comment_updated_at');
    asked.push(since);
    const from = since === '0' ? 0 : since === '1791535000000' ? 20 : 30;
    const comments = Array.from({ length: from === 0 ? 20 : from === 20 ? 10 : 0 }, (_, i) => row(from + i));
    if (from === 20) await more;
    return r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { live, comments, archive_play_count: 110, next_comment_updated_at: from === 0 ? 1791535000000 : 1791534000000 } });
  });
  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || (await context.waitForEvent('serviceworker'));
  await sw.evaluate(() => chrome.storage.local.set({ nls_recording_consent_v1: 'agreed' }));
  const page = await context.newPage();
  await page.goto('https://whowatch.tv/archives/77835643');
  await page.locator('.nlsb-toggle').click();
  const seats = page.locator('.nlsb-vgrid-unit');
  await expect(seats).toHaveCount(20, { timeout: 15_000 });
  releaseMore();
  for (let i = 0; i < 4 && (await seats.count()) < 30; i += 1) {
    await page.locator('.nlsb-seats').hover();
    await page.mouse.wheel(0, 4000);
    await page.waitForTimeout(1500);
  }
  await expect(seats).toHaveCount(30);
  await expect.poll(async () => JSON.stringify(await sw.evaluate(() => chrome.storage.local.get(null)))).toMatch(/"viewCount":110/);
  expect(JSON.stringify(await sw.evaluate(() => chrome.storage.local.get(null)))).toContain('"ownerName":"配信する人"');
  expect(new Set(asked).size).toBe(asked.length); // 同じ続きを何度も頼まない
});
