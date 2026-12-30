/** discover-target.mjs — demo-check-targets.mjs の1件から、いま開けるページを1つ選ぶ(通し確認の計器の共通部品)。 */
import { KEY_RECORDING_CONSENT } from '../../src/lib/storageKeys.js';

/**
 * @param {import('playwright').BrowserContext} ctx
 * @param {any} t demo-check-targets.mjs の1件
 * @param {{ urlOverrides?: Record<string, string>, foundUrls?: Map<string, string> }} [opts]
 *   foundUrls … 先に選べたライブ(録画の対象は、そのチャンネルの録画一覧から拾う)。選べたらここへ足す
 * @returns {Promise<{ url: string | null, how: string }>}
 */
export async function discoverTarget(ctx, t, { urlOverrides = {}, foundUrls = new Map() } = {}) {
  const found = await pick(ctx, t, urlOverrides, foundUrls);
  if (found.url) foundUrls.set(t.id, found.url);
  return found;
}

async function pick(ctx, t, urlOverrides, foundUrls) {
  if (urlOverrides[t.id]) return { url: urlOverrides[t.id], how: '指定' };
  if (t.url) return { url: t.url, how: '固定' };
  if (t.pick) return t.pick();
  let listUrl = t.listUrl;
  if (t.fromLive) {
    const live = foundUrls.get(t.fromLive);
    if (!live) return { url: null, how: `先に ${t.fromLive} のライブが選べなかった` };
    listUrl = t.listFromLive(live);
  }
  const p = await ctx.newPage();
  try {
    await p.goto(listUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await p.waitForTimeout(t.listWaitMs ?? 5000);
    // この比較が実際に除くのは、ライブと録画が同じ URL の形のサービス(ツイキャス)だけ。録画の一覧の先頭に、いまの配信が並ぶことがある
    const hit = (await p.$$eval('a[href]', (as) => as.map((a) => a.href))).find((h) => isTargetLink(t, h) && h !== foundUrls.get(t.fromLive));
    return hit ? { url: hit, how: '一覧から自動' } : { url: null, how: `一覧に配信が見つからない(${listUrl})` };
  } catch (e) {
    return { url: null, how: `一覧が開けない: ${String(e.message || e).slice(0, 80)}` };
  } finally {
    await p.close().catch(() => {});
  }
}

/** @param {any} t @param {string} href */
export function isTargetLink(t, href) {
  return new RegExp(t.linkPattern).test(href) && !(t.linkExclude && new RegExp(t.linkExclude).test(href));
}

/** 新しいプロファイルは同意するまで記録しない(recordingConsent.js)。利用者が「同意して始める」を押した後の形にする。 */
export async function agreeToRecordingForCheck(ctx) {
  const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker', { timeout: 60_000 }));
  return sw.evaluate(async (key) => {
    for (let i = 0; i < 20; i++) {
      if ((await chrome.storage.local.get(key))[key] === 'pending') break;
      await new Promise((r) => { setTimeout(r, 250); });
    }
    // 同意待ちなら、ボタンと同じく両方のスイッチも ON にする(裏方はスイッチを書き直さない)
    const pending = (await chrome.storage.local.get(key))[key] === 'pending';
    await chrome.storage.local.set(pending
      ? { [key]: 'agreed', nls_recording_enabled: true, 'ytm:nls_recording_enabled': true }
      : { [key]: 'agreed' });
  }, KEY_RECORDING_CONSENT);
}
