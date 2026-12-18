import {
  test,
  expect,
  dismissExtensionUsageTermsGate,
  focusMockWatchThenReloadPopup
} from './fixtures.js';
import { E2E_MOCK_WATCH_URL as MOCK_WATCH } from './constants.js';
const KEY_RECORDING = 'nls_recording_enabled';
const KEY_LAST_WATCH_URL = 'nls_last_watch_url';
const STORAGE_COMMENTS = 'nls_comments_lv888888888';

/** ポップアップ初期化（storage 反映・refresh）が終わるまで待つ */
async function waitForPopupInteractive(popup) {
  await dismissExtensionUsageTermsGate(popup);
  await expect(popup.locator('.nl-stats-bar')).toBeVisible({ timeout: 15_000 });
  /* v0.1.230: 初期ロード shade（NL_INIT_SHADE_MIN_VISIBLE_MS=800ms 表示後に
     dismiss）が elementFromPoint テスト等を阻害しないよう、消えるまで待つ。
     shade 要素は dismissInitialLoadShade で remove() される or
     class に nl-init-shade--done が付く。 */
  await popup.waitForFunction(
    () => {
      const shade = document.getElementById('nlInitialLoadShade');
      if (!shade) return true;
      return shade.classList.contains('nl-init-shade--done');
    },
    null,
    { timeout: 5_000 }
  );
}

test.describe('popup layout', () => {
  test('popup renders core blocks; body does not scroll (main may scroll)', async ({
    context
  }) => {
    let sw = context.serviceWorkers()[0];
    if (!sw) {
      sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
    }
    const extensionId = new URL(sw.url()).hostname;

    await sw.evaluate(
      async ({ recordingKey, lastWatchKey, commentsKey, watchUrl }) => {
        /* 件数多すぎると .nl-main 内スクロールが必須になり、全ブロックが一画面に収まらない */
        const rows = Array.from({ length: 14 }, (_, idx) => ({
          id: `lv888888888::${idx + 1}`,
          liveId: 'lv888888888',
          commentNo: String(idx + 1),
          userId: `user_${idx % 18}`,
          text: `mock row ${idx + 1}`,
          capturedAt: Date.now() - idx * 1000
        }));
        await chrome.storage.local.set({
          [recordingKey]: true,
          [lastWatchKey]: watchUrl,
          [commentsKey]: rows
        });
      },
      {
        recordingKey: KEY_RECORDING,
        lastWatchKey: KEY_LAST_WATCH_URL,
        commentsKey: STORAGE_COMMENTS,
        watchUrl: MOCK_WATCH
      }
    );

    const watch = await context.newPage();
    await watch.goto(MOCK_WATCH, { waitUntil: 'load', timeout: 60_000 });

    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`, {
      waitUntil: 'domcontentloaded',
      timeout: 60_000
    });
    await focusMockWatchThenReloadPopup(watch, popup);
    await waitForPopupInteractive(popup);

    const metrics = await popup.evaluate(() => {
      const doc = globalThis.document;
      const html = doc.documentElement;
      const body = doc.body;
      const main = doc.querySelector('.nl-main');
      const rooms = doc.getElementById('userRoomList');
      const viewportHeight = body?.clientHeight || html.clientHeight || 0;
      const mainOverflowY = main
        ? globalThis.getComputedStyle(main).overflowY
        : '';
      const requiredSelectors = [
        '.nl-stats',
        '.nl-record',
        '.nl-comment-compose--primary',
        '.nl-compose-quick-toolbar',
        '#exportMarketingQuickBtn',
        '#sceneStoryUserLaneStack',
        '#userRoomList'
      ];
      const required = requiredSelectors.map((selector) => {
        const el = doc.querySelector(selector);
        if (!el) {
          return { selector, exists: false, bottom: -1 };
        }
        const rect = el.getBoundingClientRect();
        return {
          selector,
          exists: true,
          bottom: Math.round(rect.bottom)
        };
      });
      return {
        width: body?.clientWidth || 0,
        height: body?.clientHeight || 0,
        bodyOverflow: Math.max(0, body.scrollHeight - body.clientHeight),
        mainOverflow: main
          ? Math.max(0, main.scrollHeight - main.clientHeight)
          : -1,
        mainOverflowY,
        roomsOverflow: rooms
          ? Math.max(0, rooms.scrollHeight - rooms.clientHeight)
          : -1,
        viewportHeight,
        required,
        requiredAllExist: required.every((v) => v.exists)
      };
    });

    expect(metrics.width).toBeGreaterThanOrEqual(340);
    expect(metrics.width).toBeLessThanOrEqual(540);
    expect(metrics.height).toBeGreaterThanOrEqual(560);
    expect(metrics.height).toBeLessThanOrEqual(960);
    expect(metrics.bodyOverflow).toBeLessThanOrEqual(1);
    expect(['auto', 'scroll'].includes(metrics.mainOverflowY)).toBeTruthy();
    expect(metrics.roomsOverflow).toBeLessThanOrEqual(1);
    expect(metrics.requiredAllExist).toBeTruthy();
  });

  test('配色ブロックは既定で閉じ、開くとプリセットチップが見える', async ({
    context
  }) => {
    let sw = context.serviceWorkers()[0];
    if (!sw) {
      sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
    }
    const extensionId = new URL(sw.url()).hostname;

    await sw.evaluate(
      async ({ recordingKey, lastWatchKey, commentsKey, watchUrl }) => {
        await chrome.storage.local.set({
          [recordingKey]: true,
          [lastWatchKey]: watchUrl,
          [commentsKey]: []
        });
      },
      {
        recordingKey: KEY_RECORDING,
        lastWatchKey: KEY_LAST_WATCH_URL,
        commentsKey: STORAGE_COMMENTS,
        watchUrl: MOCK_WATCH
      }
    );

    const watch = await context.newPage();
    await watch.goto(MOCK_WATCH, { waitUntil: 'load', timeout: 60_000 });

    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`, {
      waitUntil: 'domcontentloaded',
      timeout: 60_000
    });
    await focusMockWatchThenReloadPopup(watch, popup);
    await waitForPopupInteractive(popup);

    const themeDetails = popup.locator('#frameThemeDetails');
    await expect(themeDetails).toBeAttached();
    await expect
      .poll(() => themeDetails.evaluate((el) => el.open), {
        timeout: 8000,
        message: 'frameThemeDetails starts closed'
      })
      .toBe(false);

    const lightChip = popup.locator('.nl-frame-chip[data-frame-id="light"]');
    await expect(lightChip).not.toBeVisible();

    await popup.locator('#frameThemeDetails .nl-frame-theme-details__summary').click();
    await expect
      .poll(() => themeDetails.evaluate((el) => el.open), {
        timeout: 8000,
        message: 'frameThemeDetails opens after summary click'
      })
      .toBe(true);
    await expect(lightChip).toBeVisible();
  });

  test('音声ガイドは既定で閉じ、開くと OS 別の手順が見える', async ({
    context
  }) => {
    let sw = context.serviceWorkers()[0];
    if (!sw) {
      sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
    }
    const extensionId = new URL(sw.url()).hostname;

    await sw.evaluate(
      async ({ recordingKey, lastWatchKey, commentsKey, watchUrl }) => {
        await chrome.storage.local.set({
          [recordingKey]: true,
          [lastWatchKey]: watchUrl,
          [commentsKey]: []
        });
      },
      {
        recordingKey: KEY_RECORDING,
        lastWatchKey: KEY_LAST_WATCH_URL,
        commentsKey: STORAGE_COMMENTS,
        watchUrl: MOCK_WATCH
      }
    );

    const watch = await context.newPage();
    await watch.goto(MOCK_WATCH, { waitUntil: 'load', timeout: 60_000 });

    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`, {
      waitUntil: 'domcontentloaded',
      timeout: 60_000
    });
    await focusMockWatchThenReloadPopup(watch, popup);
    await waitForPopupInteractive(popup);

    const voiceDetails = popup.locator('#voiceOsGuideDetails');
    await expect(voiceDetails).toBeAttached();
    await expect
      .poll(() => voiceDetails.evaluate((el) => el.open), {
        timeout: 8000,
        message: 'voiceOsGuideDetails starts closed'
      })
      .toBe(false);

    const winKbd = popup.locator('#voiceOsGuideDetails kbd').filter({ hasText: 'Win' });
    await expect(winKbd).not.toBeVisible();

    await popup.locator('#voiceOsGuideDetails .nl-voice-guide-summary').click();
    await expect
      .poll(() => voiceDetails.evaluate((el) => el.open), {
        timeout: 8000,
        message: 'voiceOsGuideDetails opens after summary click'
      })
      .toBe(true);
    await expect(winKbd.first()).toBeVisible();
  });

  test('応援ユーザー一覧は常時表示し、内訳・用語の開閉UIを出さない', async ({
    context
  }) => {
    let sw = context.serviceWorkers()[0];
    if (!sw) {
      sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
    }
    const extensionId = new URL(sw.url()).hostname;

    /* 応援グリッドは記録があるときに行が伸びるため、実録画フロー
     *（recording ON + lastWatchUrl + watch タブ + per-live 行）を seed する。 */
    await sw.evaluate(
      async ({ recordingKey, lastWatchKey, commentsKey, watchUrl }) => {
        const rows = Array.from({ length: 3 }, (_, idx) => ({
          id: `lv888888888::${idx + 1}`,
          liveId: 'lv888888888',
          commentNo: String(idx + 1),
          userId: `user_visible_${idx + 1}`,
          text: `mock row ${idx + 1}`,
          capturedAt: Date.now() - idx * 1000
        }));
        await chrome.storage.local.set({
          [recordingKey]: true,
          [lastWatchKey]: watchUrl,
          [commentsKey]: rows
        });
      },
      {
        recordingKey: KEY_RECORDING,
        lastWatchKey: KEY_LAST_WATCH_URL,
        commentsKey: STORAGE_COMMENTS,
        watchUrl: MOCK_WATCH
      }
    );

    const watch = await context.newPage();
    await watch.goto(MOCK_WATCH, { waitUntil: 'load', timeout: 60_000 });

    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`, {
      waitUntil: 'domcontentloaded',
      timeout: 60_000
    });
    await focusMockWatchThenReloadPopup(watch, popup);
    await waitForPopupInteractive(popup);

    await expect(popup.locator('#supportVisualDetails')).toHaveCount(0);
    await expect(popup.locator('#supportVisualDetailsSummary')).toHaveCount(0);
    await expect(popup.locator('.nl-story-diag__more')).toHaveCount(0);
    await expect(popup.getByText('内訳・用語（詳しく見る）')).toHaveCount(0);
    await expect(popup.locator('#sceneStoryUserLaneStack')).toBeVisible({
      timeout: 8000
    });
    await expect(
      popup.locator(
        '#sceneStoryUserLaneLink img, #sceneStoryUserLaneKonta img, #sceneStoryUserLaneTanu img'
      ).first()
    ).toBeVisible({ timeout: 8000 });
    await expect(popup.locator('#sceneStoryGauge')).toBeVisible({ timeout: 8000 });
    const position = await popup.evaluate(() => {
      const stack = document.getElementById('sceneStoryUserLaneStack');
      const meter = stack?.closest('.nl-story-meter-wrap');
      return {
        previousSibling: meter?.previousElementSibling?.id ?? null,
        top: stack?.getBoundingClientRect().top ?? -1
      };
    });
    expect(position.previousSibling).toBe('sceneStorySub');
    expect(position.top).toBeGreaterThanOrEqual(0);

    const videoId = 'SYNTHSCRL01';
    const streamUrl = `https://www.youtube.com/watch?v=${videoId}`;
    await context.route(/https:\/\/www\.youtube\.com\/.*/, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: `<!doctype html><html><head><link rel="canonical" href="${streamUrl}"></head><body></body></html>`
      });
    });
    await sw.evaluate(async ({ videoId, streamUrl }) => {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('yt_kirameki_db', 3);
        request.onupgradeneeded = () => {
          const database = request.result;
          const store = database.objectStoreNames.contains('comments')
            ? request.transaction.objectStore('comments')
            : database.createObjectStore('comments', { keyPath: 'pk' });
          if (!store.indexNames.contains('by_videoId')) {
            store.createIndex('by_videoId', 'videoId', { unique: false });
          }
          if (!store.indexNames.contains('by_id')) {
            store.createIndex('by_id', 'id', { unique: false });
          }
          if (!store.indexNames.contains('by_videoId_recordedAt')) {
            store.createIndex('by_videoId_recordedAt', ['videoId', 'recordedAt'], {
              unique: false
            });
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const transaction = db.transaction('comments', 'readwrite');
      transaction.objectStore('comments').put({
        pk: `${videoId}::support-ui-user`,
        id: 'support-ui-user',
        videoId,
        channelId: 'UC_SUPPORT_UI_TEST',
        name: 'Support UI Test',
        text: 'side panel lane',
        kind: 'text',
        amount: 0,
        currency: '',
        iconUrl: '',
        recordedAt: Date.now(),
        timestampText: '00:01'
      });
      await new Promise((resolve, reject) => {
        transaction.oncomplete = resolve;
        transaction.onerror = () => reject(transaction.error);
      });
      db.close();
      const summary = {
        videoId,
        title: 'Support UI Test',
        channelName: 'Test Channel',
        platform: 'youtube',
        url: streamUrl,
        contentKind: 'live',
        isLive: true,
        itemCount: 1,
        commentCount: 1,
        uniqueUsers: 1,
        concurrentViewers: 0,
        lastCommentAt: Date.now(),
        updatedAt: Date.now()
      };
      const all = (await chrome.storage.local.get('yt_stream_summaries'))
        .yt_stream_summaries || {};
      all[videoId] = summary;
      await chrome.storage.local.set({
        yt_stream_summaries: all,
        [`ytm:sum:v1:${encodeURIComponent(videoId)}`]: summary,
        yt_last_stream_url: { url: streamUrl, videoId, updatedAt: Date.now() }
      });
    }, { videoId, streamUrl });

    const ytWatch = await context.newPage();
    await ytWatch.goto(streamUrl, { waitUntil: 'domcontentloaded' });
    const sidepanel = await context.newPage();
    await sidepanel.goto(
      `chrome-extension://${extensionId}/yt-sidepanel.html?inline=1&dock=sidepanel&stream=${encodeURIComponent(`yt:${videoId}`)}&site=youtube`,
      { waitUntil: 'domcontentloaded' }
    );
    await expect(sidepanel.locator('#sceneStoryUserLaneStack')).toBeVisible({
      timeout: 20_000
    });
    await expect(sidepanel.locator('#supportVisualDetails')).toHaveCount(0);
    await expect(sidepanel.locator('.nl-story-diag__more')).toHaveCount(0);
    await expect(sidepanel.getByText('内訳・用語（詳しく見る）')).toHaveCount(0);
    await expect(sidepanel.locator('#sceneStoryGauge')).toBeVisible({ timeout: 8_000 });
    await expect(sidepanel.locator('#sceneStoryGrowth img').first()).toBeVisible({
      timeout: 8_000
    });
    const sidepanelPosition = await sidepanel.evaluate(() => {
      const stack = document.getElementById('sceneStoryUserLaneStack');
      const meter = stack?.closest('.nl-story-meter-wrap');
      return meter?.previousElementSibling?.id ?? null;
    });
    expect(sidepanelPosition).toBe('sceneStorySub');
  });
});
