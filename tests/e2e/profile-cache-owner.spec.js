/**
 * 名前・顔の控えを書くのは裏方1人。横の欄が記録から名前を覚えている間に、ほかの画面が覚えた名前・フォロワー数も消えない。
 * 正本: src/lib/profileCacheOwner.js
 */
import { test, expect, focusMockWatchThenReloadPopup } from './fixtures.js';
import { E2E_MOCK_WATCH_URL as MOCK_WATCH } from './constants.js';

const LIVE = 'lv888888888';
const PEOPLE = 40;

test('横の欄とほかの画面が同時に名前を覚えても、誰の名前も消えない', async ({ context }) => {
  const sw = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  await sw.evaluate(async ({ live, people, watchUrl }) => {
    await chrome.storage.local.set({
      [`nls_comments_${live}`]: Array.from({ length: people }, (_, i) => ({
        id: `${live}:${i}`, liveId: live, userId: String(1001 + i), nickname: `記録の人${i}`, capturedAt: Date.now() - i * 1000, commentNo: String(i + 1), text: 'hello',
      })),
      nls_user_comment_profile_v1: { 9001: { nickname: '前からいる人', updatedAt: Date.now() } },
      nls_recording_enabled: true,
      nls_last_watch_url: watchUrl,
    });
  }, { live: LIVE, people: PEOPLE, watchUrl: MOCK_WATCH });

  const watch = await context.newPage();
  await watch.goto(MOCK_WATCH, { waitUntil: 'load' });
  const base = sw.url().replace(/\/[^/]*$/, '');
  const popup = await context.newPage();
  await popup.goto(`${base}/popup.html`, { waitUntil: 'domcontentloaded' });
  const other = await context.newPage();
  await other.goto(`${base}/welcome.html`, { waitUntil: 'domcontentloaded' });

  const learning = other.evaluate(async (people) => {
    for (let i = 0; i < people; i += 1) {
      await chrome.runtime.sendMessage({
        type: 'NLS_PROFILE_CACHE_WRITE',
        profiles: [{ uid: String(2001 + i), nickname: `ほかの画面の人${i}` }],
        follows: [{ uid: String(2001 + i), entry: { followerCount: i, fetchedAt: Date.now() } }],
      });
      await new Promise((r) => setTimeout(r, 50));
    }
  }, PEOPLE);
  await focusMockWatchThenReloadPopup(watch, popup);
  await learning;

  await expect.poll(() => sw.evaluate(async () => {
    const bag = await chrome.storage.local.get(['nls_user_comment_profile_v1', 'nls_commenter_follow_v1']);
    const uids = Object.keys(bag.nls_user_comment_profile_v1 || {}).map(Number);
    const count = (/** @type {number} */ from) => uids.filter((u) => u > from && u <= from + 1000).length;
    return { records: count(1000), others: count(2000), before: count(9000), follows: Object.keys(bag.nls_commenter_follow_v1 || {}).length };
  }), { timeout: 30_000 }).toEqual({ records: PEOPLE, others: PEOPLE, before: 1, follows: PEOPLE });
});
