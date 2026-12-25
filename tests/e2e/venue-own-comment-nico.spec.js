// venue-own-comment-nico.spec.js — ニコ生の会場から送った自分のコメントが、会場の吹き出しと記録件数に1件だけ入るか。
//   ほかのサービスは venue-own-comment.spec.js(起動のしかたが違うので分けてある)。見る項目は venueProbe.js の1か所。
import { test, expect } from './fixtures.js';
import { E2E_MOCK_WATCH_URL } from './constants.js';
import { OWN_COMMENT, expectOwnCommentCounted, openInlineVenue } from './venueProbe.js';

const LV = 'lv888888888';
const MY_FACE = `https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/s/1007/100${OWN_COMMENT.id}.jpg`;

test('ニコ生: 会場から送った自分のコメントが、会場と記録件数に1件だけ入る', async ({ context }) => {
  test.setTimeout(180_000);
  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker', { timeout: 60_000 }));
  await sw.evaluate(() => chrome.storage.local.set({ nls_recording_enabled: true }));
  const page = await context.newPage();
  await context.route(MY_FACE, (route) => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>' }));
  // 試験用ページ自身の流し返しは止める(ユーザーIDの無い行なので、本物の流れと形が違う)
  await page.goto(`${E2E_MOCK_WATCH_URL}?echoMs=-1`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    /** @type {any} */ (window).__sent = [];
    document.addEventListener('submit', (e) => {
      const ta = /** @type {HTMLElement} */ (e.target).querySelector('textarea[name="comment"]');
      if (ta) /** @type {any} */ (window).__sent.push(/** @type {HTMLTextAreaElement} */ (ta).value);
    }, true);
  });
  await openInlineVenue(page);
  await expectOwnCommentCounted(page, expect, {
    label: 'niconico',
    sent: () => page.evaluate(() => /** @type {any} */ (window).__sent),
    // 自分の発言も、ほかの人と同じコメントの流れ(番号・ユーザーID つき)で視聴ページへ届く
    echo: () =>
      sw.evaluate(async ({ lid, rows }) => {
        for (const t of await chrome.tabs.query({})) await chrome.tabs.sendMessage(Number(t.id), { type: 'nls_backfill_sw_rows', lid, rows }).catch(() => null);
      }, { lid: LV, rows: [{ commentNo: '26', text: OWN_COMMENT.text, userId: `100${OWN_COMMENT.id}`, capturedAt: Date.now() }] }),
    savedTexts: () =>
      sw.evaluate(async (lv) => {
        const all = await chrome.storage.local.get(null);
        /** @type {Map<string, string>} 畳み込みの途中は同じ行が2か所にあるので、行の id で1つにする */
        const rows = new Map();
        for (const [k, v] of Object.entries(all)) {
          if (!new RegExp(`^nls_(comments|ctail|cchunk)_${lv}(_\\d+)?$`).test(k) || !Array.isArray(v)) continue;
          for (const r of v) rows.set(String(r.id || `${k}:${rows.size}`), String(r.text || ''));
        }
        return [...rows.values()];
      }, LV),
    face: MY_FACE,
  });
});
