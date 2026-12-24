/**
 * negative-check.mjs — 「ネガティブなコメントも表示する」を外したとき、本物のページの会場と横の欄に
 *   ネガティブな本文が1つも残らないかを数える計器(見るだけ・コメントは送らない)。
 *
 *   npm run build
 *   node scripts/negative-check.mjs --ext extension --out .artifacts/negative-check --url youtube-video=https://www.youtube.com/watch?v=…
 *   対象の一覧は demo-check-targets.mjs。--only で絞る(既定 youtube-live,youtube-video)。
 *
 * 合格: ふだん青い印が見えていたページで、外すと青い本文(leaked)が会場・横の欄とも 0。
 *   青い印が1つも無かった・途中で別のページへ移ったときは measured: false(測れていない)。
 */
import { chromium } from 'playwright';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { TARGETS } from './demo-check-targets.mjs';
import { browserWindow } from './lib/browser-window.mjs';
import { agreeToRecordingForCheck, discoverTarget } from './lib/discover-target.mjs';
import { KEY_MOOD_SHOW_NEGATIVE_COMMENTS } from '../src/lib/moodPrefs.js';

const argv = process.argv.slice(2);
const arg = (name, dflt) => { const i = argv.indexOf(`--${name}`); return i > -1 ? argv[i + 1] : dflt; };
const ext = resolve(arg('ext', 'extension'));
const out = resolve(arg('out', '.artifacts/negative-check'));
const watchMs = Number(arg('watch', '25')) * 1000;
const only = arg('only', 'youtube-live,youtube-video').split(',');
const urlOverrides = Object.fromEntries(argv.flatMap((a, i) => (a === '--url' ? [[argv[i + 1].slice(0, argv[i + 1].indexOf('=')), argv[i + 1].slice(argv[i + 1].indexOf('=') + 1)]] : [])));
mkdirSync(out, { recursive: true });

const profile = mkdtempSync(join(tmpdir(), 'nl-negative-'));
const ctx = await chromium.launchPersistentContext(profile, {
  ...browserWindow(), viewport: { width: 1600, height: 900 }, locale: 'ja-JP',
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--disable-features=DisableLoadExtensionCommandLineSwitch', '--mute-audio', '--no-first-run'],
});

/** 会場は content script の中なので、裏方から同じ場所(ISOLATED)で計器を呼ぶ */
const auditVenue = (sw, url) => sw.evaluate(async (u) => {
  const tab = (await chrome.tabs.query({})).find((t) => t.url === u);
  if (!tab) return null;
  const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => globalThis.__nlsNegativeShownAudit?.() ?? null });
  return r?.result ?? null;
}, url);
const auditPanel = async (panel) => {
  const frame = panel.frames().find((f) => /(popup|yt-sidepanel)\.html/.test(f.url()));
  return frame ? frame.evaluate(() => globalThis.__nlsNegativeShownAudit?.() ?? null) : null;
};
/** ふだんの表示のとき、青い印の付いた本文がいくつ見えていたか */
const blueCount = (page) => page.evaluate(() => document.querySelectorAll('.nlsb-root [data-emotion="harsh"], .nlsb-root [data-emotion="sad"]').length);

const results = [];
try {
  await agreeToRecordingForCheck(ctx);
  const sw = ctx.serviceWorkers()[0];
  const setShow = (on) => sw.evaluate(([k, v]) => chrome.storage.local.set({ [k]: v }), [KEY_MOOD_SHOW_NEGATIVE_COMMENTS, on]);
  for (const target of TARGETS.filter((t) => only.includes(t.id))) {
    const { url, how } = await discoverTarget(ctx, target, { urlOverrides });
    const r = { id: target.id, url, how };
    results.push(r);
    if (!url) continue;
    await setShow(true);
    const panel = await ctx.newPage();
    await panel.setViewportSize({ width: 420, height: 1600 });
    await panel.goto(`${new URL('.', sw.url()).href}sidepanel.html`);
    const page = await ctx.newPage();
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await page.locator('.nlsb-toggle').click({ timeout: 40_000 });
    for (const y of [900, 1800, 2700, 3600]) { await page.waitForTimeout(watchMs / 5); await page.evaluate((top) => { scrollTo(0, top); for (const v of document.querySelectorAll('video')) if (Number.isFinite(v.duration)) v.pause(); }, y); }
    // 再生が終わると次の動画へ移り、ON と OFF で別のページを比べてしまう
    await page.evaluate(() => { scrollTo(0, 0); for (const v of document.querySelectorAll('video')) v.pause(); });
    r.at = page.url();
    await page.waitForTimeout(watchMs / 5);
    r.on = { blueInVenue: await blueCount(page), venue: await auditVenue(sw, page.url()), panel: await auditPanel(panel) };
    await page.screenshot({ path: join(out, `${target.id}-venue-on.png`) });
    await panel.screenshot({ path: join(out, `${target.id}-panel-on.png`) });
    await setShow(false);
    await page.waitForTimeout(6000);
    r.off = { blueInVenue: await blueCount(page), venue: await auditVenue(sw, page.url()), panel: await auditPanel(panel) };
    await page.screenshot({ path: join(out, `${target.id}-venue-off.png`) });
    await panel.screenshot({ path: join(out, `${target.id}-panel-off.png`) });
    // コメントが読めていない・途中で別のページへ移ったときは、漏れ 0 でも合格にしない
    r.measured = page.url() === r.at && r.on.blueInVenue > 0 && (r.off.venue?.shown || 0) + (r.off.panel?.shown || 0) > 0;
    r.ok = r.measured && r.off.venue?.leaked === 0 && r.off.panel?.leaked === 0;
    await page.close();
    await panel.close();
  }
} finally {
  await ctx.close().catch(() => {});
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
}
writeFileSync(join(out, 'result.json'), JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
process.exitCode = results.length && results.every((r) => r.ok) ? 0 : 1;
