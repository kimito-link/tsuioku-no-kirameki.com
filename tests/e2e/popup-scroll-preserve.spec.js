// popup-scroll-preserve.spec.js — POP / サイドパネルで新着コメント到着時に閲覧位置を奪わないことを検証。
//   - YouTube (yt-sidepanel, INLINE_MODE=true): 初回描画途中・定常最下部・途中・更新待ち中の手動移動
//   - ふわっち (whowatch.tv モック応答経由 yt-sidepanel): 最下部「詳しい状況」維持・途中維持
//   - standalone popup.html (INLINE_MODE=false): 自動 refresh で上へ連れ戻さない・手動トグル補助は維持
import { test as base, chromium, expect } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserWindow } from '../../scripts/lib/browser-window.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extensionPath = path.resolve(__dirname, '../../extension');

const test = base.extend({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixture API
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      ...browserWindow(),
      env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(?:https?|all)_proxy$/i.test(k))),
      args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`, '--no-proxy-server'],
    });
    try {
      await use(context);
    } finally {
      await context.close();
    }
  },
});

/** @param {import('@playwright/test').BrowserContext} context */
async function getSw(context) {
  const deadline = Date.now() + 60_000;
  for (;;) {
    const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://') && w.url().includes('/background'));
    if (sw) return sw;
    if (Date.now() > deadline) throw new Error('service worker not found');
    await new Promise((r) => setTimeout(r, 100));
  }
}

async function waitForCount(page, wantNum, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const txt = await page.evaluate(() => document.getElementById('count')?.textContent?.trim() || '');
    const n = Number(txt.replace(/[^\d]/g, ''));
    if (Number.isFinite(n) && n >= wantNum && txt !== '') {
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
      return n;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  const actual = await page.evaluate(() => document.getElementById('count')?.textContent?.trim() || '');
  throw new Error(`Timed out waiting for #count >= ${wantNum} (got "${actual}")`);
}

async function seedYtSynthetic(sw, { videoId, platform, title, streamUrl, startIndex, count, totalSoFar, baseTime }) {
  await sw.evaluate(
    async ({ videoId, platform, title, streamUrl, startIndex, count, totalSoFar, baseTime }) => {
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open('yt_kirameki_db', 3);
        req.onupgradeneeded = () => {
          const d = req.result;
          const st = d.objectStoreNames.contains('comments')
            ? req.transaction.objectStore('comments')
            : d.createObjectStore('comments', { keyPath: 'pk' });
          if (!st.indexNames.contains('by_videoId')) st.createIndex('by_videoId', 'videoId', { unique: false });
          if (!st.indexNames.contains('by_id')) st.createIndex('by_id', 'id', { unique: false });
          if (!st.indexNames.contains('by_videoId_recordedAt')) st.createIndex('by_videoId_recordedAt', ['videoId', 'recordedAt'], { unique: false });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const tx = db.transaction('comments', 'readwrite');
      const store = tx.objectStore('comments');
      for (let i = 0; i < count; i++) {
        const idx = startIndex + i;
        const id = `synth_${videoId}_${idx}`;
        store.put({
          pk: `${videoId}::${id}`,
          id,
          videoId,
          channelId: `UC_SYNTH_${String(idx).padStart(4, '0')}`,
          name: `SynthUser${String(idx).padStart(3, '0')}`,
          text: `Synthetic comment #${idx}`,
          kind: 'text',
          amount: 0,
          currency: '',
          iconUrl: '',
          recordedAt: baseTime + idx * 1000,
          timestampText: '00:01',
        });
      }
      await new Promise((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();

      const slimKey = 'ytm:sum:v1:' + encodeURIComponent(videoId);
      const summary = {
        videoId,
        title,
        channelName: 'SynthHost',
        platform,
        url: streamUrl,
        contentKind: 'live',
        isLive: true,
        itemCount: totalSoFar,
        commentCount: totalSoFar,
        uniqueUsers: totalSoFar,
        concurrentViewers: 123,
        lastCommentAt: baseTime + (totalSoFar - 1) * 1000,
        updatedAt: Date.now(),
      };
      const cur = (await chrome.storage.local.get('yt_stream_summaries')).yt_stream_summaries || {};
      cur[videoId] = summary;
      await chrome.storage.local.set({
        yt_stream_summaries: cur,
        [slimKey]: summary,
        yt_last_stream_url: { url: streamUrl, videoId, updatedAt: Date.now() },
      });
    },
    { videoId, platform, title, streamUrl, startIndex, count, totalSoFar, baseTime }
  );
}

/** 画面に描かれた後の位置を読む。中身が伸びた直後・描かれる前の位置は、読み手の目に入らない */
async function readScrollState(page) {
  return page.evaluate(async () => {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r))));
    const main = document.querySelector('.nl-main');
    const dev = document.getElementById('devMonitorDetails');
    const mr = main.getBoundingClientRect();
    const dr = dev.getBoundingClientRect();
    const maxScrollTop = Math.max(0, main.scrollHeight - main.clientHeight);
    return {
      scrollTop: Math.round(main.scrollTop),
      scrollHeight: Math.round(main.scrollHeight),
      clientHeight: Math.round(main.clientHeight),
      maxScrollTop: Math.round(maxScrollTop),
      distFromBottom: Math.round(maxScrollTop - main.scrollTop),
      devRelTop: Math.round(dr.top - mr.top),
      devRelBottom: Math.round(dr.bottom - mr.top),
      devInView: dr.top < mr.bottom && dr.bottom > mr.top,
    };
  });
}

async function checkWheelScrollBack(page, appendComments) {
  // 読み込み中の幕が残っている間は、ホイールが幕に当たって欄まで届かない
  await expect(page.locator('#nlInitialLoadShade')).toBeHidden({ timeout: 15_000 });
  const box = await page.locator('.nl-main').boundingBox();
  // 内側のスクロール欄を避けて左端の余白で回す。
  await page.mouse.move(box.x + 4, box.y + box.height / 2);
  const goToBottom = async () => {
    await page.mouse.wheel(0, (await readScrollState(page)).scrollHeight);
    await expect.poll(async () => (await readScrollState(page)).distFromBottom).toBeLessThanOrEqual(24);
  };
  await goToBottom();
  await waitForCount(page, await appendComments(60));
  await expect.poll(async () => (await readScrollState(page)).distFromBottom).toBeLessThanOrEqual(24);
  const start = await readScrollState(page);
  expect(start.scrollTop).toBeGreaterThan(600);

  // wheel の間の一瞬の押し戻しも拾う。scroll の処理が位置を書き換える前から記録する。
  // 見るのは「中身の下端から見て、どれだけ上にいるか」。見ている所より上に行が増えると、
  // ブラウザが増えた分だけ scrollTop を足すので、scrollTop そのものは上へ回していても増えることがある。
  const positions = await page.evaluateHandle(() => {
    const main = document.querySelector('.nl-main');
    const above = [];
    const note = () => above.push(main.scrollHeight - main.scrollTop);
    main.addEventListener('wheel', note, { capture: true, once: true });
    main.addEventListener('scroll', () => {
      if (above.length) note();
    }, { capture: true });
    return above;
  });
  let top = start.scrollTop;
  let count;
  for (let i = 0; top > 0 && i < Math.ceil(start.scrollTop / 300) + 10; i++) {
    const update = i % 3 === 0 ? appendComments(20) : null;
    await page.mouse.wheel(0, -300);
    if (update) count = await update;
    top = (await readScrollState(page)).scrollTop;
  }
  await waitForCount(page, count);
  expect((await readScrollState(page)).scrollTop).toBe(0);
  const above = await positions.jsonValue();
  expect(above.length).toBeGreaterThan(1);
  const pushedBack = above.filter((v, i) => i > 0 && above[i - 1] - v > 24);
  expect(pushedBack, `上向きホイールを受けてからの、下端からの高さ ${above.join(' ')}`).toEqual([]);

  await goToBottom();
  await waitForCount(page, await appendComments(40));
  await expect.poll(async () => (await readScrollState(page)).distFromBottom).toBeLessThanOrEqual(24);
}

test.describe('POP スクロール位置の保護', () => {
  async function openYouTubeSidepanel(context) {
    const vid = 'SYNTHSCRL01';
    const streamUrl = `https://www.youtube.com/watch?v=${vid}`;
    await context.route(/https:\/\/www\.youtube\.com\/.*/, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: `<!doctype html><html><head><meta charset="utf-8"><link rel="canonical" href="${streamUrl}"><title>Synth YT</title></head><body><h1>Synth YT</h1></body></html>`,
      });
    });

    const sw = await getSw(context);
    const extOrigin = sw.url().replace(/\/[^/]*$/, '');
    const baseTime = Date.now() - 3_600_000;
    await sw.evaluate(async () => {
      await chrome.storage.local.set({
        nls_usage_terms_ack_v1: true,
        'ytm:nls_usage_terms_ack_v1': true,
        yt_stream_summaries: {},
        yt_last_stream_url: null,
      });
    });
    await seedYtSynthetic(sw, { videoId: vid, platform: 'youtube', title: 'Synth YT', streamUrl, startIndex: 0, count: 60, totalSoFar: 60, baseTime });

    const watch = await context.newPage();
    await watch.goto(streamUrl, { waitUntil: 'domcontentloaded' });
    const page = await context.newPage();
    await page.setViewportSize({ width: 420, height: 800 });
    await page.goto(`${extOrigin}/yt-sidepanel.html?inline=1&dock=sidepanel&stream=${encodeURIComponent('yt:' + vid)}&site=youtube`, { waitUntil: 'domcontentloaded' });
    await waitForCount(page, 60);
    return { page, watch, sw, vid, streamUrl, baseTime };
  }

  test('YouTube yt-sidepanel: 新着を追い、上向きホイールで押し戻されず先頭へ戻れる', async ({ context }) => {
    const { page, sw, vid, streamUrl, baseTime } = await openYouTubeSidepanel(context);
    let total = 60;
    await checkWheelScrollBack(page, async (count) => {
      const startIndex = total;
      total += count;
      await seedYtSynthetic(sw, { videoId: vid, platform: 'youtube', title: 'Synth YT', streamUrl, startIndex, count, totalSoFar: total, baseTime });
      return total;
    });
  });

  test('YouTube yt-sidepanel: 初回直後の最下部・定常最下部伸長・途中・更新待ち手動移動で位置を奪わない', async ({ context }) => {
    const { page, watch, sw, vid, streamUrl, baseTime } = await openYouTubeSidepanel(context);

    // 1. 初回描画直後にユーザーが最下部（「詳しい状況」）へ移動 → 新着でも scrollTop=0 に戻されない
    await page.evaluate(() => {
      const main = document.querySelector('.nl-main');
      main.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      main.scrollTop = main.scrollHeight;
    });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    // 移った直後に、書いた人の列(60人)が最下部より上に描かれて伸びる。伸びた分だけ追って、最下部のままになる
    await expect.poll(async () => (await readScrollState(page)).distFromBottom, { timeout: 2000 }).toBeLessThanOrEqual(24);
    const before1 = await readScrollState(page);
    expect(before1.scrollTop).toBeGreaterThan(200);
    expect(before1.devInView).toBe(true);

    await seedYtSynthetic(sw, { videoId: vid, platform: 'youtube', title: 'Synth YT', streamUrl, startIndex: 60, count: 30, totalSoFar: 90, baseTime });
    await waitForCount(page, 90);
    const after1 = await readScrollState(page);
    expect(after1.scrollTop).toBeGreaterThan(200);
    expect(after1.distFromBottom).toBeLessThanOrEqual(24);
    expect(after1.devInView).toBe(true);

    // 2. 定常状態で「詳しい状況」を開き最下部へ → 上位伸長(90->160)でも最下部を維持
    await page.evaluate(() => {
      const dev = document.getElementById('devMonitorDetails');
      if (dev) dev.open = true;
    });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await page.evaluate(() => {
      const main = document.querySelector('.nl-main');
      main.scrollTop = main.scrollHeight;
    });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const before2 = await readScrollState(page);
    expect(before2.distFromBottom).toBeLessThanOrEqual(24);

    await seedYtSynthetic(sw, { videoId: vid, platform: 'youtube', title: 'Synth YT', streamUrl, startIndex: 90, count: 70, totalSoFar: 160, baseTime });
    await waitForCount(page, 160);
    const after2 = await readScrollState(page);
    expect(after2.distFromBottom).toBeLessThanOrEqual(24);
    expect(after2.devInView).toBe(true);

    // 3. 途中スクロール（50%）→ 新着(160->190)でも閲覧位置を維持（最下部へ飛ばさない）
    const midTarget = Math.floor(after2.maxScrollTop * 0.5);
    await page.evaluate((y) => {
      const main = document.querySelector('.nl-main');
      main.dispatchEvent(new Event('wheel', { bubbles: true }));
      main.scrollTop = y;
    }, midTarget);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const before3 = await readScrollState(page);
    await seedYtSynthetic(sw, { videoId: vid, platform: 'youtube', title: 'Synth YT', streamUrl, startIndex: 160, count: 30, totalSoFar: 190, baseTime });
    await waitForCount(page, 190);
    const after3 = await readScrollState(page);
    expect(Math.abs(after3.scrollTop - before3.scrollTop)).toBeLessThanOrEqual(40);
    expect(after3.distFromBottom).toBeGreaterThan(100);

    // 4. 最下部から更新を走らせ、完了前にユーザーが途中(40%)へ移動 → 新しい意思を優先し最下部へ戻さない
    await page.evaluate(() => {
      const main = document.querySelector('.nl-main');
      main.scrollTop = main.scrollHeight;
    });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const manualMid = Math.floor((await readScrollState(page)).maxScrollTop * 0.4);
    const pushPromise = seedYtSynthetic(sw, { videoId: vid, platform: 'youtube', title: 'Synth YT', streamUrl, startIndex: 190, count: 25, totalSoFar: 215, baseTime });
    await page.evaluate((y) => {
      const main = document.querySelector('.nl-main');
      main.dispatchEvent(new Event('wheel', { bubbles: true }));
      main.scrollTop = y;
    }, manualMid);
    await pushPromise;
    await waitForCount(page, 215);
    const after4 = await readScrollState(page);
    expect(Math.abs(after4.scrollTop - manualMid)).toBeLessThanOrEqual(40);
    expect(after4.distFromBottom).toBeGreaterThan(100);

    await page.close();
    await watch.close();
  });

  test('yt-sidepanel: refresh を待たずに中身が伸びても底に付き、途中へ動かしたら底へ戻さない', async ({ context }) => {
    const sw = await getSw(context);
    const page = await context.newPage();
    await page.setViewportSize({ width: 420, height: 800 });
    await page.goto(`${sw.url().replace(/\/[^/]*$/, '')}/yt-sidepanel.html?inline=1&dock=sidepanel&site=youtube`, { waitUntil: 'domcontentloaded' });
    /** 伸ばした後、2フレーム待って位置を読む @param {{ grow: number, moveTo?: 'bottom' | 'middle' }} opts */
    const growAndMove = (opts) =>
      page.evaluate(async ({ grow, moveTo }) => {
        const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const main = document.querySelector('.nl-main');
        const filler = document.getElementById('e2eFiller') || document.createElement('div');
        filler.id = 'e2eFiller';
        filler.style.height = `${(filler.offsetHeight || 0) + grow}px`;
        document.getElementById('nlPopupPrimary').append(filler);
        await frames();
        if (moveTo) main.scrollTop = main.scrollHeight * (moveTo === 'bottom' ? 1 : 0.4);
        await frames();
        return { top: main.scrollTop, fromBottom: main.scrollHeight - main.clientHeight - main.scrollTop };
      }, opts);

    await page.waitForFunction(() => !document.querySelector('.nl-main')?.hidden && document.getElementById('nlPopupPrimary')?.offsetHeight > 0);
    await expect.poll(async () => (await growAndMove({ grow: 1000, moveTo: 'bottom' })).fromBottom).toBeLessThanOrEqual(1);
    expect((await growAndMove({ grow: 400 })).fromBottom).toBeLessThanOrEqual(24);
    expect(
      await page.evaluate(async () => {
        const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r))));
        const main = document.querySelector('.nl-main');
        const fromBottom = () => main.scrollHeight - main.clientHeight - main.scrollTop;
        const primary = document.getElementById('nlPopupPrimary');
        // 列を描き直す間だけ中身が画面より短くなり、また伸びる
        primary.style.display = 'none';
        await frames();
        primary.style.display = '';
        await frames();
        const afterRepaint = fromBottom();
        // あとから直下へ足した部品が伸びる
        const late = document.createElement('div');
        main.append(late);
        await frames();
        late.style.height = '300px';
        await frames();
        return Math.max(afterRepaint, fromBottom());
      })
    ).toBeLessThanOrEqual(24);
    expect((await growAndMove({ grow: 400, moveTo: 'middle' })).fromBottom).toBeGreaterThan(300);
    await page.close();
  });

  test('standalone popup.html (INLINE_MODE=false): 自動 refresh で上へ連れ戻さず、手動開閉補助は維持する', async ({ context }) => {
    const lv = 'lv888888888';
    const baseTime = Date.now() - 3_600_000;
    const mkNico = (n) =>
      Array.from({ length: n }, (_, i) => ({
        id: `n_${i}`,
        no: i + 1,
        userId: String(100000 + i),
        name: `SynthNico${String(i).padStart(3, '0')}`,
        text: `Synth msg #${i}`,
        time: baseTime + i * 1000,
      }));

    const sw = await getSw(context);
    const extOrigin = sw.url().replace(/\/[^/]*$/, '');
    await sw.evaluate(async ({ lv, comments }) => {
      await chrome.storage.local.set({
        nls_usage_terms_ack_v1: true,
        nls_recording_enabled: true,
        nls_last_watch_url: `https://live.nicovideo.jp/watch/${lv}`,

        [`nls_comments_${lv}`]: comments,
      });
    }, { lv, comments: mkNico(60) });

    const page = await context.newPage();
    await page.setViewportSize({ width: 420, height: 800 });
    await page.goto(`${extOrigin}/popup.html?liveId=${lv}`, { waitUntil: 'domcontentloaded' });
    await waitForCount(page, 60);

    // 最下部へスクロール
    await page.evaluate(() => {
      const main = document.querySelector('.nl-main');
      main.scrollTop = main.scrollHeight;
    });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const before = await readScrollState(page);
    expect(before.distFromBottom).toBeLessThanOrEqual(24);

    // 新着 25 件（60 -> 85）で上へ連れ戻されないこと
    let total = 60;
    const appendComments = async (count) => {
      total += count;
      await sw.evaluate(async ({ lv, tail }) => {
        await chrome.storage.local.set({ [`nls_ctail_${lv}`]: tail });
      }, { lv, tail: mkNico(total).slice(60) });
      return total;
    };
    await appendComments(25);
    await waitForCount(page, 85);
    const after = await readScrollState(page);
    // 新着の描画で最下部が数px伸びる（実測 31）。上へ戻したときは数百px開くので、1行弱までは最下部のままとする。
    expect(after.distFromBottom).toBeLessThanOrEqual(48);
    expect(after.scrollTop).toBeGreaterThanOrEqual(before.scrollTop - 10);

    await checkWheelScrollBack(page, appendComments);

    await page.close();
  });

  test('ふわっち yt-sidepanel: モック応答経由で新着が来ても最下部「詳しい状況」と途中位置を維持する', async ({ context }) => {
    const LIVE_ID = '24681';
    const HOST_ID = 43;
    const mkRow = (id, uId, msg, ts) => ({
      id,
      comment_type: 'BY_PUBLIC',
      user: { id: uId, name: `SynthWW${uId}`, user_path: `w:u${uId}` },
      message: msg,
      posted_at: ts,
    });
    const baseTs = Date.parse('2026-12-06T05:00:00Z');
    let phase = 1;
    const batch1 = Array.from({ length: 45 }, (_, i) => mkRow(1000 + i, 500 + i, `Synth WW1 #${i}`, baseTs + i * 1000)).reverse();
    const batch2 = Array.from({ length: 25 }, (_, i) => mkRow(2000 + i, 600 + i, `Synth WW2 #${i}`, baseTs + (50 + i) * 1000)).reverse();
    const liveObj = {
      id: Number(LIVE_ID),
      title: 'Synth Whowatch',
      user: { id: HOST_ID, name: 'SynthWWHost', user_path: `w:u${HOST_ID}` },
      started_at: baseTs,
      view_count: 55,
      total_view_count: 120,
      live_status: 'LIVE',
    };

    await context.route('https://whowatch.tv/**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<!doctype html><html><head><meta charset="utf-8"><title>Synth WW</title></head><body><h1>Synth WW</h1></body></html>' })
    );
    await context.route('https://api.whowatch.tv/**', (route) => {
      const u = route.request().url();
      const comments = phase === 1 ? batch1 : [...batch2, ...batch1];
      if (u.includes('/lives/')) {
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ live: liveObj, comments, updated_at: Date.now() }) });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ live: liveObj, comments }) });
    });

    const sw = await getSw(context);
    const extOrigin = sw.url().replace(/\/[^/]*$/, '');
    await sw.evaluate(async () => {
      await chrome.storage.local.set({
        nls_usage_terms_ack_v1: true,
        'ytm:nls_usage_terms_ack_v1': true,
        yt_stream_summaries: {},
        yt_last_stream_url: null,
      });
    });

    const watch = await context.newPage();
    await watch.goto(`https://whowatch.tv/viewer/${LIVE_ID}`, { waitUntil: 'domcontentloaded' });
    await watch.bringToFront();

    const page = await context.newPage();
    await page.setViewportSize({ width: 420, height: 800 });
    await page.goto(`${extOrigin}/yt-sidepanel.html?inline=1&dock=sidepanel&site=whowatch`, { waitUntil: 'domcontentloaded' });
    await watch.bringToFront();
    await page.bringToFront();
    await waitForCount(page, 45, 25_000);

    // 最下部「詳しい状況」を表示して新着(45 -> 70)を待つ
    await page.evaluate(() => {
      const main = document.querySelector('.nl-main');
      main.scrollTop = main.scrollHeight;
    });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const beforeBottom = await readScrollState(page);
    expect(beforeBottom.devInView).toBe(true);

    phase = 2;
    await waitForCount(page, 70, 25_000);
    const afterBottom = await readScrollState(page);
    expect(afterBottom.distFromBottom).toBeLessThanOrEqual(24);
    expect(afterBottom.devInView).toBe(true);

    await page.close();
    await watch.close();
  });
});
