// yt-chat-recording.spec.js — YouTube のチャット欄に出た行が、記録に抜けなく1件ずつ入るか。
import { test as base, chromium, expect } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserWindow } from '../../scripts/lib/browser-window.mjs';
import { openInlineVenue } from './venueProbe.js';
import { computePseudoLvForVideoId } from '../../src/lib/youtube/ytPseudoLv.js';

const extensionPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../extension');
const VID = 'abcdefghijk';

const WATCH = `<!doctype html><meta charset="utf-8"><link rel="canonical" href="https://www.youtube.com/watch?v=${VID}">
<title>テスト配信 - YouTube</title><h1>テスト配信</h1><iframe id="chatframe" src="/live_chat?v=${VID}"></iframe>`;

// 本物と同じく、決まった行数を超えたら古い行を上から外す
const CHAT = `<!doctype html><meta charset="utf-8"><title>チャット</title>
<yt-live-chat-item-list-renderer><div id="items"></div></yt-live-chat-item-list-renderer>
<script>
  const items = document.getElementById('items');
  window.addRow = (id, name, text, keep = 10) => {
    const row = document.createElement('yt-live-chat-text-message-renderer');
    row.id = id;
    row.innerHTML = '<span id="author-name"></span><span id="message"></span>';
    row.querySelector('#author-name').textContent = name;
    row.querySelector('#message').textContent = text;
    items.append(row);
    while (items.children.length > keep) items.firstElementChild.remove();
  };
  // 本物のギフトの行は id も時刻も画面に無く、絵もあとから入る。番号と絵は行のデータにある
  window.addGift = (id, name, text) => {
    const row = document.createElement('yt-gift-message-view-model');
    row.data = { id, giftImage: { sources: [{ url: '//www.gstatic.com/pdg/gift/assets/hi.png' }] } };
    row.innerHTML = '<span id="author-name"></span><span id="message"></span><img>';
    row.querySelector('#author-name').textContent = name;
    row.querySelector('#message').textContent = text;
    items.append(row);
  };
  window.addPaid = (id, name, amount, text) => {
    const row = document.createElement('yt-live-chat-paid-message-renderer');
    row.id = id;
    row.innerHTML = '<span id="author-name"></span><span id="purchase-amount"></span><span id="message"></span>';
    row.querySelector('#author-name').textContent = name;
    row.querySelector('#purchase-amount').textContent = amount;
    row.querySelector('#message').textContent = text;
    items.append(row);
  };
</script>`;

const test = base.extend({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixture API
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      ...browserWindow(),
      args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`]
    });
    try {
      await use(context);
    } finally {
      await context.close();
    }
  }
});

/** @param {import('@playwright/test').Worker} sw @returns {Promise<string[]>} 記録の行の id(並びは問わない) */
const savedIds = (sw) =>
  sw.evaluate(async (videoId) => {
    if (!(await indexedDB.databases()).some((d) => d.name === 'yt_kirameki_db')) return [];
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('yt_kirameki_db');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const store = [...db.objectStoreNames].find((name) => name.includes('comments'));
    const rows = await new Promise((resolve, reject) => {
      const req = db.transaction(store).objectStore(store).getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rows.filter((row) => row.videoId === videoId).map((row) => String(row.id)).sort();
  }, VID);

/** @param {import('@playwright/test').BrowserContext} context @param {string} [url] @param {string} [watch] ページの HTML @param {(page: import('@playwright/test').Page) => Promise<void>} [afterFirst] 最初の行が出たあとにすること */
async function openChat(context, url = `https://www.youtube.com/watch?v=${VID}`, watch = WATCH, afterFirst = undefined) {
  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker', { timeout: 60_000 }));
  await context.route(/^https?:/, (route) => {
    const url = new URL(route.request().url());
    if (route.request().resourceType() !== 'document' || url.hostname !== 'www.youtube.com') return route.fulfill({ status: 204, body: '' });
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: url.pathname === '/live_chat' ? CHAT : watch });
  });
  const page = await context.newPage();
  await page.goto(url);
  const chat = page.frame({ url: /live_chat/ });
  await chat.evaluate(() => window.addRow('first', '@さくら', 'こんばんは'));
  await afterFirst?.(page);
  const saved = () => savedIds(sw);
  await expect.poll(saved, { timeout: 30_000 }).toEqual(['first']);
  return { page, chat, saved };
}

test('流れの速いチャットで同じ人が続けて書いた同じ文は、2回とも記録に残る', async ({ context }) => {
  const { chat, saved } = await openChat(context);
  await chat.evaluate(() => window.addRow('a1', '@こはる', '888'));
  await expect.poll(saved).toContain('a1');
  await chat.evaluate(() => {
    for (let i = 0; i < 12; i += 1) window.addRow(`x${i}`, `@人${i}`, `コメント${i}`);
    window.addRow('a2', '@こはる', '888');
  });
  await expect.poll(async () => (await saved()).filter((id) => id.startsWith('a')), { timeout: 15_000 }).toEqual(['a1', 'a2']);
});

test('ギフトの番号と絵が行よりあとに入っても、1個ずつ1件で記録に残る', async ({ context }) => {
  const { chat, saved } = await openChat(context);
  await chat.evaluate(() => {
    for (const [i, id] of ['g1', 'g2'].entries()) {
      window.addGift(id, '@こはる', 'ハイ を送信しました');
      const row = document.getElementById('items').lastElementChild;
      const { data } = row;
      row.data = undefined;
      setTimeout(() => { row.data = { id }; row.append(document.createElement('span')); }, 700 + i * 300);
      setTimeout(() => { row.data = data; row.append(document.createElement('span')); }, 1500);
    }
  });
  await expect(chat.locator('[data-nl-gift-image]')).toHaveCount(2);
  await expect.poll(saved, { timeout: 15_000 }).toEqual(['first', 'g1', 'g2']);
  await chat.page().waitForTimeout(3000);
  expect(await saved()).toEqual(['first', 'g1', 'g2']);
});

test('ギフトの名前と文と番号が、行よりずっとあとに入っても記録に残る', async ({ context }) => {
  const { chat, saved } = await openChat(context);
  await chat.evaluate(() => {
    window.addGift('late', '', '');
    const row = document.getElementById('items').lastElementChild;
    const { data } = row;
    row.data = undefined;
    setTimeout(() => {
      row.data = data;
      row.querySelector('#author-name').textContent = '@こはる';
      row.querySelector('#message').textContent = 'ハイ を送信しました';
    }, 5000);
  });
  await expect.poll(saved, { timeout: 15_000 }).toEqual(['first', 'late']);
});

test('/@名前/live で、どの配信かがチャット欄よりあとに分かっても、待っていた分から記録する', async ({ context }) => {
  const watch = '<!doctype html><meta charset="utf-8"><title>テスト配信 - YouTube</title><ytd-watch-flexy></ytd-watch-flexy><iframe id="chatframe" src="/live_chat?continuation=unknown"></iframe>';
  const { chat, saved } = await openChat(context, 'https://www.youtube.com/@sample/live', watch, async (page) => {
    await page.waitForTimeout(3000);
    await page.evaluate((id) => document.querySelector('ytd-watch-flexy').setAttribute('video-id', id), VID);
  });
  await chat.evaluate(() => window.addRow('next', '@こはる', '888'));
  await expect.poll(saved, { timeout: 15_000 }).toEqual(['first', 'next']);
});

test('同じ人が同じギフトを続けて贈っても、1個ずつ記録に残る', async ({ context }) => {
  const { chat, saved } = await openChat(context);
  await chat.evaluate(() => {
    window.addGift('g1', '@こはる', 'ハイ を送信しました');
    window.addGift('g2', '@こはる', 'ハイ を送信しました');
  });
  await expect.poll(saved, { timeout: 15_000 }).toEqual(['first', 'g1', 'g2']);
  await expect(chat.locator('[data-nl-gift-image="//www.gstatic.com/pdg/gift/assets/hi.png"]')).toHaveCount(2);
});

// 会社PC の本物のライブ(2026-12-28): ギフトが全部「金額なし」だと投げ一覧が隠れ、送り主は「0円」、会場の人の詳細にも出なかった
test('金額の出ないギフトだけの配信でも、横の欄と会場の人の詳細に絵と名前が出る', async ({ context }) => {
  test.setTimeout(120_000);
  const { page, chat, saved } = await openChat(context);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await context.route('https://www.gstatic.com/**', (route) => route.fulfill({ contentType: 'image/png', body: png }));
  await chat.evaluate(() => {
    window.addGift('g1', '@こはる', 'ハイ を送信しました');
    window.addRow('c1', '@こはる', 'どうぞ');
  });
  await expect.poll(saved, { timeout: 15_000 }).toEqual(['c1', 'first', 'g1']);
  const base = context.serviceWorkers().find((w) => w.url().includes('/background')).url().replace(/\/[^/]*$/, '');
  const giftImage = 'img[src*="gstatic.com/pdg/gift/assets/hi.png"]';

  const panel = await context.newPage();
  await panel.goto(`${base}/yt-sidepanel.html`);
  await page.bringToFront();
  await panel.reload();
  const throws = panel.locator('#northStarLaneThrows-giftHistory');
  await expect(throws.locator(`table ${giftImage}`)).toBeVisible({ timeout: 30_000 });
  await expect(throws).toContainText('ハイ');
  for (const lane of ['giftHistory', 'contributionRanking']) {
    await expect(panel.locator(`#northStarLaneBody-${lane} .nl-top-support-rank__count`)).toHaveText(['ハイ']);
  }
  await expect(panel.locator('#northStarLaneGadgetSummary-giftHistory')).toBeHidden();

  await chat.evaluate(() => window.addPaid('p1', '@なつみ', '$99.99', '応援しています'));
  await expect.poll(saved, { timeout: 15_000 }).toEqual(['c1', 'first', 'g1', 'p1']);
  const venue = await context.newPage();
  await venue.goto(`${base}/yt-venue.html?lv=${computePseudoLvForVideoId(VID)}`);
  await venue.locator('.nlsb-seats .nl-story-userlane-cell', { hasText: 'こはる' }).first().locator('.nl-story-userlane-avatar').click({ timeout: 30_000 });
  const gifts = venue.locator('.nlsb-speech-panel .nlsb-speech-gifts');
  await expect(gifts).toContainText('ギフトの記録(1回)');
  await expect(gifts.locator(giftImage)).toBeVisible();

  // 低い窓でも、開いたところでギフトの絵まで見える
  await venue.setViewportSize({ width: 1280, height: 720 });
  await expect(gifts.locator(giftImage)).toBeInViewport({ ratio: 1 });
  if (process.env.VENUE_TOP_SHOTS) await venue.screenshot({ path: `${process.env.VENUE_TOP_SHOTS}/gift-low.png` });
  await venue.locator('.nlsb-speech-panel .nlsb-roster-close').click();
  // 絵の無いスーパーチャットの行も、名前が1行で読める
  await venue.locator('.nlsb-seats .nl-story-userlane-cell', { hasText: 'なつみ' }).first().locator('.nl-story-userlane-avatar').click();
  const item = gifts.locator('.nlsb-speech-gifts__item');
  await expect(item).toContainText('$99.99');
  await expect(item).toBeInViewport({ ratio: 1 });
  expect((await item.boundingBox()).height).toBeLessThan(24);
  if (process.env.VENUE_TOP_SHOTS) await venue.screenshot({ path: `${process.env.VENUE_TOP_SHOTS}/superchat-low.png` });
});

test('自分の送信の仮の行が本物の行に替わっても、記録は1件', async ({ context }) => {
  const { chat, saved } = await openChat(context);
  await chat.evaluate(() => window.addRow('temp', '@わたし', 'はじめまして'));
  await expect.poll(saved).toContain('temp');
  await chat.evaluate(() => {
    document.getElementById('temp').remove();
    window.addRow('real', '@わたし', 'はじめまして');
    window.addRow('last', '@さくら', 'またね');
  });
  await expect.poll(saved, { timeout: 15_000 }).toContain('last');
  expect(await saved()).toEqual(['first', 'last', 'temp']);
});

// 本物(2026-12-27 会社PC): 隠れて音も出ていないタブでは Chrome がタイマーを最長1分に1回まで減らし、YouTube が行を足せなくなる
//   Playwright の操作中のタブはいつも「見えている」扱いなので、2つの世界に隠れた印を付け、ページのタイマーを1分遅らせて再現する
test('隠れて音の出ていないタブでも、タイマーで足される行が遅れずに記録される', async ({ context }) => {
  await context.addInitScript(() => {
    const native = window.setTimeout;
    window.setTimeout = /** @type {any} */ ((/** @type {any} */ fn, /** @type {number} */ ms) => native(fn, document.hidden ? 60_000 : ms));
  });
  const { page, chat, saved } = await openChat(context);
  const cdp = await context.newCDPSession(page);
  /** @type {any[]} */
  const worlds = [];
  cdp.on('Runtime.executionContextCreated', ({ context: world }) => worlds.push(world));
  await cdp.send('Runtime.enable');
  const chatFrame = (await cdp.send('Page.getFrameTree')).frameTree.childFrames?.[0].frame.id;
  const inChat = worlds.filter((world) => world.auxData.frameId === chatFrame && (world.auxData.isDefault || world.origin.startsWith('chrome-extension://')));
  expect(inChat).toHaveLength(2);
  for (const world of inChat) {
    await cdp.send('Runtime.evaluate', { contextId: world.id, expression: "Object.defineProperty(document, 'hidden', { get: () => true })" });
  }
  await chat.evaluate(() => {
    document.dispatchEvent(new Event('visibilitychange'));
    let n = 0;
    const next = () => {
      window.addRow(`t${(n += 1)}`, '@こはる', `コメント ${n}`);
      if (n < 5) setTimeout(next, 1000);
    };
    setTimeout(next, 1000);
  });
  await expect.poll(saved, { timeout: 20_000 }).toEqual(['first', 't1', 't2', 't3', 't4', 't5']);
});

// 本物(2026-12-28 会社PC): この開き方だけ、チャットに行が出ているのに記録が0件のままだった
for (const [how, mark] of [
  ['ページの正式な URL', `<link rel="canonical" href="https://www.youtube.com/watch?v=${VID}">`],
  ['画面の枠の番号', `<link rel="canonical" href="https://www.youtube.com/@sample"><ytd-watch-flexy video-id="${VID}"></ytd-watch-flexy>`]
]) {
  test(`/@名前/live で開き、チャット欄の URL からも番号が分からないときは、${how}で記録する`, async ({ context }) => {
    const watch = `<!doctype html><meta charset="utf-8">${mark}<title>テスト配信 - YouTube</title><h1>テスト配信</h1><iframe id="chatframe" src="/live_chat?continuation=unknown"></iframe>`;
    const { chat, saved } = await openChat(context, 'https://www.youtube.com/@sample/live', watch);
    await chat.evaluate(() => window.addRow('next', '@こはる', '888'));
    await expect.poll(saved, { timeout: 15_000 }).toEqual(['first', 'next']);
  });
}

test('ページを閉じる直前に出た行も記録に入る', async ({ context }) => {
  const { page, chat, saved } = await openChat(context);
  await chat.evaluate(() => {
    window.addRow('closing', '@さくら', 'おつかれさま');
    window.top.location.href = 'about:blank';
  });
  await page.waitForURL('about:blank');
  await expect.poll(saved, { timeout: 15_000 }).toContain('closing');
});

test('横の欄のギフトの履歴は、スーパーチャットの額を pt でなく円で出す', async ({ context }) => {
  const { page, chat, saved } = await openChat(context);
  await chat.evaluate(() => {
    const row = document.createElement('yt-live-chat-paid-message-renderer');
    row.id = 'paid';
    row.innerHTML = '<span id="author-name">@こはる</span><span id="purchase-amount">¥1,000</span><span id="message">おめでとう</span>';
    document.getElementById('items').append(row);
  });
  await expect.poll(saved).toContain('paid');
  const panel = await context.newPage();
  const sw = context.serviceWorkers().find((w) => w.url().includes('/background'));
  await panel.goto(`${sw.url().replace(/\/[^/]*$/, '')}/yt-sidepanel.html`);
  await page.bringToFront();
  await panel.reload();
  const history = panel.locator('#giftSubAppHistoryMount');
  await expect(history).toContainText(/1,?000円/, { timeout: 30_000 });
  await expect(history).not.toContainText(/\d\s*pt/);
});

// 本物の形(2026-12-25 会社PC で確認): 視聴ページの切り替えの続きには動画の番号が無く、送ると 400。最初の返事の切り替えの続きなら「全部」を読める
test('終わった配信の記録の抜けは、アーカイブのチャット(全部)から埋まる', async ({ context }) => {
  test.setTimeout(120_000);
  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker', { timeout: 60_000 }));
  const header = (/** @type {string} */ top, /** @type {string} */ all) => ({
    liveChatHeaderRenderer: { viewSelector: { sortFilterSubMenuRenderer: { subMenuItems: [['上位のチャットのリプレイ', top], ['チャットのリプレイ', all]].map(([title, continuation]) => ({ title, continuation: { reloadContinuationData: { continuation } } })) } } }
  });
  const reply = (/** @type {string[]} */ ids, /** @type {string} */ next) => ({
    continuationContents: {
      liveChatContinuation: {
        header: header('TOP', 'ALL'),
        continuations: next ? [{ liveChatReplayContinuationData: { continuation: next } }] : [],
        actions: ids.map((id) => ({ replayChatItemAction: { videoOffsetTimeMsec: '500', actions: [{ addChatItemAction: { item: { liveChatTextMessageRenderer: { id, authorExternalChannelId: `UC${id.padStart(22, 'x')}`, authorName: { simpleText: `@${id}` }, message: { runs: [{ text: `コメント ${id}` }] }, timestampUsec: String((Date.now() - 1_200_000) * 1000) } } } }] } }))
      }
    }
  });
  const jewel = { replayChatItemAction: { videoOffsetTimeMsec: '1000', actions: [{ addChatItemAction: { item: { giftMessageViewModel: { id: 'jewel', authorName: { content: '@こはる ' }, text: { content: 'ハイ を送信しました' }, giftImage: { sources: [{ url: '//www.gstatic.com/youtube/img/pdg/gift/assets/yes_jp.png=w640-h640' }] } } } } }] } };
  /** @type {Record<string, any>} */
  const replies = { TOP: reply(['first', 'top'], ''), ALL: reply(['before', 'first'], 'ALL-2'), 'ALL-2': reply(['hidden', 'top'], '') };
  replies['ALL-2'].continuationContents.liveChatContinuation.actions.push(jewel);
  const page = `<script>var ytInitialData = ${JSON.stringify({ liveChatRenderer: { continuations: [{ reloadContinuationData: { continuation: 'TOP' } }], header: header('short', 'short'), isReplay: true } })};var c = {"INNERTUBE_CONTEXT_CLIENT_VERSION":"2.2026"};</script>`;
  await context.route(/^https?:/, (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/get_live_chat_replay')) {
      const json = replies[route.request().postDataJSON().continuation];
      return route.fulfill(json ? { json } : { status: 400, json: {} });
    }
    if (url.hostname !== 'www.youtube.com' || !['/', '/watch'].includes(url.pathname)) return route.fulfill({ status: 204, body: '' });
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: url.pathname === '/watch' ? page : '<!doctype html><title>YouTube</title>' });
  });
  const helper = await context.newPage();
  await helper.goto(`${sw.url().replace(/\/[^/]*$/, '')}/status.html`, { waitUntil: 'domcontentloaded' });
  const tell = (/** @type {any} */ message) => helper.evaluate((m) => chrome.runtime.sendMessage(m), message);
  await tell({ type: 'YT_CHAT_ITEMS', payload: { videoId: VID, claimActive: true, items: [{ id: 'first', channelId: `UC${'first'.padStart(22, 'x')}`, name: '@first', text: 'コメント first', kind: 'text', postedAtMs: Date.now() - 1_200_000 }] } });
  await tell({ type: 'YT_STREAM_META', payload: { videoId: VID, title: 'テスト配信', endedAt: Date.now() - 600_000 } });
  await expect.poll(() => savedIds(sw), { timeout: 30_000 }).toEqual(['first']);

  await (await context.newPage()).goto('https://www.youtube.com/');
  await expect.poll(() => savedIds(sw), { timeout: 60_000 }).toEqual(['before', 'first', 'hidden', 'jewel', 'top']);
  await expect.poll(async () => (await sw.evaluate(() => chrome.storage.local.get('yt_backfill_state'))).yt_backfill_state?.[VID]?.status, { timeout: 15_000 }).toBe('done');
});

test('絵文字だけのコメントは、会場の PICK UP・吹き出し・別ウィンドウ・コメント一覧のどれでも絵で出る(名前の文字は出ない)', async ({ context }) => {
  test.setTimeout(120_000);
  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker', { timeout: 60_000 }));
  await sw.evaluate(() => chrome.storage.local.set({ nls_voice_reading_enabled_v1: false }));
  const { page, chat, saved } = await openChat(context);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');
  await context.route('https://yt3.ggpht.com/**', (route) => route.fulfill({ contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: png }));
  await openInlineVenue(page);
  await expect(page.locator('.nlsb-pickup')).toBeVisible({ timeout: 30_000 });
  await chat.evaluate(() => {
    window.addRow('emote', '@こはる', '');
    const img = document.createElement('img');
    img.alt = 'face-purple-smiling-fangs';
    img.setAttribute('shared-tooltip-text', ':face-purple-smiling-fangs:');
    img.setAttribute('data-emoji-id', 'UCkszU2WH9gy1mb0dV-11UJg/AbCdEfGhIjK');
    img.src = 'https://yt3.ggpht.com/sample_fangs_0123456789=w24-h24-c-k-nd';
    document.getElementById('emote').querySelector('#message').append(img);
  });
  const picture = /yt3\.ggpht\.com\/sample_fangs/;
  // 吹き出しは数秒で消えるので先に見る
  await expect(page.locator('.nlsb-bubble-text .nl-emote').first()).toHaveCSS('background-image', picture, { timeout: 30_000 });
  const pickup = page.locator('.nlsb-pickup__body');
  await expect(pickup.locator('.nl-emote')).toHaveCSS('background-image', picture, { timeout: 30_000 });
  await expect(pickup).toHaveText('');

  const popupP = context.waitForEvent('page', { timeout: 15_000 });
  await page.locator('.nlsb-pickup__size button', { hasText: '↗' }).evaluate((b) => b.click());
  const popup = await popupP;
  await expect(popup.locator('.nlsb-pickup__body .nl-emote')).toHaveCSS('background-image', picture);
  await expect(popup.locator('.nlsb-pickup__body')).toHaveText('');
  await page.screenshot({ path: test.info().outputPath('venue.png') });
  await popup.close();

  await expect.poll(saved).toContain('emote');
  const list = await context.newPage();
  await list.goto(`${sw.url().replace(/\/[^/]*$/, '')}/yt-comeview.html?lv=${computePseudoLvForVideoId(VID)}`);
  await expect(list.locator('.nl-tl-row__text .nl-emote')).toBeVisible({ timeout: 30_000 });
  await expect(list.locator('body')).not.toContainText('face-purple');
  await list.screenshot({ path: test.info().outputPath('comeview.png') });
});

test('会場の3人の顔は、チャット欄のボタンに重ならない所に立つ(幅536)', async ({ context }) => {
  const watch = WATCH.replace('<iframe', '<iframe style="position:fixed;inset:0;width:100%;height:100%;border:0"');
  const { page, chat } = await openChat(context, undefined, watch, (p) => p.setViewportSize({ width: 536, height: 800 }));
  await openInlineVenue(page);
  const faces = page.locator('.nlcl-stage');
  await expect(faces).toHaveAttribute('data-spot', 'right');
  const at = await faces.boundingBox();
  // いつもの場所の右端に「閉じる」がある。窓の大きさを変えると立ち位置を見直す
  await chat.evaluate(({ x, y, width }) => {
    const b = Object.assign(document.createElement('button'), { id: 'close', textContent: '×' });
    b.style.cssText = `position:fixed;left:${x + width - 40}px;top:${y + 12}px;width:36px;height:36px`;
    document.body.append(b);
  }, at);
  await page.evaluate(() => dispatchEvent(new Event('resize')));
  await expect(faces).toHaveAttribute('data-spot', 'center');
  const [now, close] = [await faces.boundingBox(), await chat.locator('#close').boundingBox()];
  expect(now.x + now.width).toBeLessThanOrEqual(close.x);
  await page.screenshot({ path: test.info().outputPath('faces-clear.png') });
  // 動かして離しても、箱のすぐ上に付いている
  const grip = await page.locator('.nlsb-move-grip').boundingBox();
  await page.mouse.move(grip.x + 10, grip.y + 10);
  await page.mouse.down();
  await page.mouse.move(grip.x + 10, grip.y - 60, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => {
    const [f, b] = [await faces.boundingBox(), await page.locator('.nlsb-seating').boundingBox()];
    return Math.round(b.y - f.y - f.height);
  }).toBe(4);
});
