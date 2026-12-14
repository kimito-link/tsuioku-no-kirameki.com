// self-posted-burst-mark.spec.js — 連投・同時送信でも「自分のコメント」の印が保存に残るか(#1354)。
//
// 真因: 横の欄(popup)の照合が、行がまだテール(nls_ctail_)にいるうちに控えを消していた。
//   チャンク保存では popup は行を書き戻さないので、数秒後にテールを畳み込むときには控えが空で、
//   印が付かないまま保存された(3件連投で2件、同時送信で両方落ちた・Antigravity の実測)。
// ここでは横の欄が開いたまま(=照合が何度も走る)、横の欄から5秒おきに3件、ページの欄と横の欄から
// ほぼ同時に2件送り、テールを畳み込んだあとの保存(チャンク/本体)で5件とも selfPosted が付くかを見る。
import {
  test,
  expect,
  dismissExtensionUsageTermsGate,
  focusMockWatchThenReloadPopup
} from './fixtures.js';
import { E2E_MOCK_WATCH_URL as MOCK_WATCH } from './constants.js';

const LV = 'lv888888888';

/**
 * 保存済みの行(チャンク+本体)とテールの行を、本文ごとに読む。
 * @param {import('@playwright/test').Worker} sw
 */
function readSavedRows(sw) {
  return sw.evaluate(async (lv) => {
    const idxKey = `nls_cchunk_index_${lv}`;
    const mainKey = `nls_comments_${lv}`;
    const tailKey = `nls_ctail_${lv}`;
    const bag = await chrome.storage.local.get([idxKey, mainKey, tailKey]);
    /** @type {{ text: string, selfPosted: boolean, where: string }[]} */
    const out = [];
    const idx = bag[idxKey];
    if (idx && Array.isArray(idx.seqs)) {
      const keys = idx.seqs.map((seq) => `nls_cchunk_${lv}_${seq}`);
      const chunks = await chrome.storage.local.get(keys);
      for (const k of keys) {
        for (const r of Array.isArray(chunks[k]) ? chunks[k] : []) {
          out.push({ text: String(r.text || ''), selfPosted: !!r.selfPosted, where: 'chunk' });
        }
      }
    }
    for (const r of Array.isArray(bag[mainKey]) ? bag[mainKey] : []) {
      out.push({ text: String(r.text || ''), selfPosted: !!r.selfPosted, where: 'main' });
    }
    for (const r of Array.isArray(bag[tailKey]) ? bag[tailKey] : []) {
      out.push({ text: String(r.text || ''), selfPosted: !!r.selfPosted, where: 'tail' });
    }
    return out;
  }, LV);
}

test.describe('自分のコメントの印(連投・同時送信・#1354)', () => {
  test('横の欄を開いたまま連投・同時送信しても、畳み込んだ保存で全件に印が残る', async ({ context }) => {
    test.setTimeout(150_000);
    let sw = context.serviceWorkers()[0];
    if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
    const extensionId = new URL(sw.url()).hostname;
    const watchUrl = `${MOCK_WATCH}?echoMs=250`;
    await sw.evaluate(async (url) => {
      await chrome.storage.local.set({ nls_last_watch_url: url, nls_recording_enabled: true });
    }, watchUrl);

    const watch = await context.newPage();
    await watch.goto(watchUrl, { waitUntil: 'load', timeout: 60_000 });
    await expect.poll(async () => (await readSavedRows(sw)).length, { timeout: 60_000 }).toBeGreaterThanOrEqual(25);

    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await focusMockWatchThenReloadPopup(watch, popup);
    await dismissExtensionUsageTermsGate(popup);

    const input = popup.locator('#commentInput');
    const postBtn = popup.locator('#postCommentBtn');
    const status = popup.locator('#postStatus');
    const sendFromPanel = async (/** @type {string} */ text) => {
      await input.fill(text);
      await expect(postBtn).toBeEnabled();
      await postBtn.click();
      await expect(status).toContainText('コメントを送信しました。', { timeout: 15_000 });
    };

    const burst = ['連投テスト1件目', '連投テスト2件目', '連投テスト3件目'];
    for (const [i, text] of burst.entries()) {
      if (i > 0) await popup.waitForTimeout(5_600);
      await sendFromPanel(text);
    }

    // ページの欄から1件(本物のクリック)→すぐ横の欄から1件。
    const pageText = '同時送信ページから';
    const panelText = '同時送信横の欄から';
    await watch.locator('#e2e-comment-form textarea').fill(pageText);
    await watch.locator('#e2e-comment-form button[type="submit"]').click();
    await sendFromPanel(panelText);

    const want = [...burst, pageText, panelText];
    await expect
      .poll(
        async () => {
          const rows = await readSavedRows(sw);
          return want.map((t) => {
            const r = rows.find((x) => x.text === t);
            return r ? `${t}:${r.where === 'tail' ? 'まだテール' : r.selfPosted ? '印あり' : '印なし'}` : `${t}:未記録`;
          });
        },
        { timeout: 10_000, intervals: [500], message: '送ってから10秒以内に、畳み込んだ保存で5件とも印が付く(静かな配信でも待たない)' }
      )
      .toEqual(want.map((t) => `${t}:印あり`));

    // 横の欄の応援タイムラインでも5件が「自分のコメント」の行として出る。
    await popup.evaluate(() => {
      const d = document.getElementById('supportTimelineDetails');
      if (d instanceof HTMLDetailsElement) d.open = true;
    });
    const selfRows = popup.locator('#supportTimelineBody .nl-tl-row--self');
    for (const t of want) await expect(selfRows.filter({ hasText: t })).toHaveCount(1, { timeout: 20_000 });
  });

  test('ページの欄から押しても欄が空かない(送れていない)なら、押した瞬間に足した控えを取り消す', async ({ context }) => {
    let sw = context.serviceWorkers()[0];
    if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
    await sw.evaluate(async () => {
      await chrome.storage.local.set({ nls_recording_enabled: true });
    });
    const watch = await context.newPage();
    await watch.goto(`${MOCK_WATCH}?commentClearDelayMs=600000`, { waitUntil: 'load', timeout: 60_000 });
    await expect.poll(async () => (await readSavedRows(sw)).length, { timeout: 60_000 }).toBeGreaterThanOrEqual(25);
    const readPending = () =>
      sw.evaluate(async () => {
        const bag = await chrome.storage.local.get('nls_self_posted_recents');
        return (bag.nls_self_posted_recents?.items || []).map((it) => it.textNorm);
      });
    await watch.locator('#e2e-comment-form textarea').fill('送れなかった文');
    await watch.locator('#e2e-comment-form button[type="submit"]').click();
    // 押した瞬間に控えへ入る(届いたコメントより先に控えがある)。
    await expect.poll(readPending, { timeout: 2_000, intervals: [100] }).toContain('送れなかった文');
    // 欄が最後(4秒)まで送った文のままなら取り消す。
    await expect.poll(readPending, { timeout: 8_000, intervals: [250] }).not.toContain('送れなかった文');
  });

  test('静かな配信で続けて送っても、次のコメントを待たずに数秒で印つきで保存される', async ({ context }) => {
    let sw = context.serviceWorkers()[0];
    if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
    const extensionId = new URL(sw.url()).hostname;
    const watchUrl = `${MOCK_WATCH}?echoMs=250`;
    await sw.evaluate(async (url) => {
      await chrome.storage.local.set({ nls_last_watch_url: url, nls_recording_enabled: true });
    }, watchUrl);
    const watch = await context.newPage();
    await watch.goto(watchUrl, { waitUntil: 'load', timeout: 60_000 });
    await expect.poll(async () => (await readSavedRows(sw)).length, { timeout: 60_000 }).toBeGreaterThanOrEqual(25);
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await focusMockWatchThenReloadPopup(watch, popup);
    await dismissExtensionUsageTermsGate(popup);
    for (const text of ['静かな配信1', '静かな配信2']) {
      await popup.locator('#commentInput').fill(text);
      await popup.locator('#postCommentBtn').click();
      await expect(popup.locator('#postStatus')).toContainText('コメントを送信しました。', { timeout: 15_000 });
      await popup.waitForTimeout(1_500);
    }
    // 2件目は畳み込みの間隔(10秒)より早く届くので、以前は次のコメントが来るまでテールに残っていた。
    await expect
      .poll(async () => {
        const r = (await readSavedRows(sw)).find((x) => x.text === '静かな配信2');
        return r ? `${r.where}:${r.selfPosted}` : '未記録';
      }, { timeout: 4_000, intervals: [250] })
      .toMatch(/^(chunk|main):true$/);
  });
});
