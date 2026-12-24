import {
  test,
  expect,
  dismissExtensionUsageTermsGate,
  focusMockWatchThenReloadPopup
} from './fixtures.js';
import { E2E_MOCK_WATCH_URL as MOCK_WATCH } from './constants.js';

const KEY_LAST_WATCH_URL = 'nls_last_watch_url';
const KEY_RECORDING = 'nls_recording_enabled';
const KEY_EVENT_SCORE = 'nls_event_score_ranking_lv888888888';

async function swOf(context) {
  let sw = context.serviceWorkers()[0];
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  return sw;
}

test('参加配信者レーン: スコアランキングカード表示・記名はリンク', async ({ context }) => {
  const sw = await swOf(context);
  const extensionId = new URL(sw.url()).hostname;

  await sw.evaluate(
    async ({ watchUrl, watchKey, recordingKey, scoreKey }) => {
      await chrome.storage.local.set({
        [watchKey]: watchUrl,
        [recordingKey]: true,
        [scoreKey]: {
          liveId: 'lv888888888',
          rows: [
            {
              rank: 1,
              name: '心花',
              score: 123456,
              isAnonymous: false,
              userPageUrl: 'https://www.nicovideo.jp/user/88888888'
            },
            {
              rank: 2,
              name: '馬場龍之介とその仲間たち',
              score: 98765,
              isAnonymous: false,
              userPageUrl: 'https://www.nicovideo.jp/user/22222222'
            }
          ]
        }
      });
    },
    {
      watchUrl: MOCK_WATCH,
      watchKey: KEY_LAST_WATCH_URL,
      recordingKey: KEY_RECORDING,
      scoreKey: KEY_EVENT_SCORE
    }
  );

  const watch = await context.newPage();
  await watch.goto(MOCK_WATCH, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`, {
    waitUntil: 'domcontentloaded',
    timeout: 60_000
  });
  await dismissExtensionUsageTermsGate(popup);
  await focusMockWatchThenReloadPopup(watch, popup);
  await popup.waitForTimeout(1500);

  const body = popup.locator('#northStarLaneBody-eventBroadcasters');
  await expect(body).toBeAttached();

  // 配信者名が出る（rows が描画されている）
  await expect
    .poll(async () => (await body.innerHTML().catch(() => '')).includes('心花'), {
      timeout: 8000
    })
    .toBe(true);

  // レーン枠が表示されている（hidden が外れている）
  const lane = popup.locator('.nl-north-star-lane[data-lane="eventBroadcasters"]');
  await expect(lane).not.toHaveAttribute('hidden', /.*/);

  // 横並びカード
  await expect(body).toHaveClass(/nl-top-support-rank--below-cards/);

  // 記名行の user ページへの <a>（2 行とも記名なので 2 リンク）
  const links = body.locator('a.nl-top-support-rank__line--linkable');
  await expect(links).toHaveCount(2);
  await expect(links.first()).toHaveAttribute('href', 'https://www.nicovideo.jp/user/88888888');

  // スコアが表示されている
  const text = await body.innerText();
  expect(text).toContain('123,456');

  // レーンを画面内に送ってから撮る
  await lane.scrollIntoViewIfNeeded().catch(() => {});
  await popup.waitForTimeout(200);
  await lane.screenshot({ path: 'test-results/event-broadcasters-lane.png' }).catch(async () => {
    await popup.screenshot({ path: 'test-results/event-broadcasters-lane.png', fullPage: true });
  });
});

test('参加配信者レーン: ギフト欄のタブから持ち越した古い並びより、取り直している storage の並びを出す', async ({
  context
}) => {
  const sw = await swOf(context);
  const extensionId = new URL(sw.url()).hostname;

  await sw.evaluate(
    async ({ watchUrl, watchKey, recordingKey, scoreKey, eventDomKey }) => {
      await chrome.storage.local.set({
        [watchKey]: watchUrl,
        [recordingKey]: true,
        // タブを開いた時に scrape して bundle に持ち越されている古い並び（行に時刻なし）
        [eventDomKey]: {
          capturedAt: Date.now(),
          eventBanner: null,
          contributionRanking: null,
          eventRanking: [
            { rank: 1, score: 1500000, name: '古い並びの一位さん', isAnonymous: false, thumbnailUrl: '' },
            { rank: 2, score: 1490000, name: '古い並びの二位さん', isAnonymous: false, thumbnailUrl: '' }
          ],
          adContributionRanking: null,
          programStats: null,
          giftHistory: null
        },
        // capi が取り直し続けている今の並び
        [scoreKey]: {
          liveId: 'lv888888888',
          capturedAt: Date.now(),
          source: 'capi',
          rows: [
            { rank: 1, name: 'スタイルズ・クラッシュ', score: 2016200, userId: '3882670' },
            { rank: 2, name: '小幡友美', score: 1746500, userId: '71528496' }
          ]
        }
      });
    },
    {
      watchUrl: MOCK_WATCH,
      watchKey: KEY_LAST_WATCH_URL,
      recordingKey: KEY_RECORDING,
      scoreKey: KEY_EVENT_SCORE,
      eventDomKey: 'nls_event_dom_lv888888888'
    }
  );

  const watch = await context.newPage();
  await watch.goto(MOCK_WATCH, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`, {
    waitUntil: 'domcontentloaded',
    timeout: 60_000
  });
  await dismissExtensionUsageTermsGate(popup);
  await focusMockWatchThenReloadPopup(watch, popup);

  const body = popup.locator('#northStarLaneBody-eventBroadcasters');
  await expect
    .poll(async () => (await body.innerText().catch(() => '')).includes('スタイルズ・クラッシュ'), { timeout: 8000 })
    .toBe(true);
  // bundle を読み終えた後の再描画（3秒おき）を待っても、古い並びに戻らない
  await popup.waitForTimeout(4500);
  const text = await body.innerText();
  console.log('event-broadcasters lane (stored wins):', JSON.stringify(text));
  expect(text).toContain('スタイルズ・クラッシュ');
  expect(text).toContain('小幡友美');
  expect(text).not.toContain('古い並びの一位さん');
});

test('参加配信者レーン: イベントランキング無しではレーン枠を隠す', async ({ context }) => {
  const sw = await swOf(context);
  const extensionId = new URL(sw.url()).hostname;

  await sw.evaluate(
    async ({ watchUrl, watchKey, recordingKey, scoreKey }) => {
      await chrome.storage.local.remove([scoreKey]);
      await chrome.storage.local.set({
        [watchKey]: watchUrl,
        [recordingKey]: true
      });
    },
    {
      watchUrl: MOCK_WATCH,
      watchKey: KEY_LAST_WATCH_URL,
      recordingKey: KEY_RECORDING,
      scoreKey: KEY_EVENT_SCORE
    }
  );

  const watch = await context.newPage();
  await watch.goto(MOCK_WATCH, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`, {
    waitUntil: 'domcontentloaded',
    timeout: 60_000
  });
  await dismissExtensionUsageTermsGate(popup);
  await focusMockWatchThenReloadPopup(watch, popup);
  await popup.waitForTimeout(1500);

  // レーン枠は hidden 属性が付いて隠れる
  const lane = popup.locator('.nl-north-star-lane[data-lane="eventBroadcasters"]');
  await expect(lane).toHaveAttribute('hidden', /.*/);
});
