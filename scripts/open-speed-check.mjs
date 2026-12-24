/**
 * open-speed-check.mjs — 全サービスの本物のページで「開いてすぐ使えるか」を秒数と件数で測る計器(見るだけ)。
 *
 * 2026-12-24 りんく「POPを開いても反応しません」「全部のプラットフォームで問題ないか見て」。
 *   venue-check.mjs は20秒待ってから会場の中身を見るので、出るまでの遅さと、別のサービスのタブから移ったときの
 *   横の欄は測っていなかった。横の欄は本物の sidepanel.html を1枚開いたまま、タブを次々に移って確かめる。
 *
 *   node scripts/open-speed-check.mjs --ext extension [--only kick-live,twitch-live] [--url id=URL] [--watch 30]
 *   node scripts/open-speed-check.mjs --ext extension --from-top 130
 *     … 一覧のページを開いて130秒置いてから、ページの中のリンクで配信へ移る(読み込み直さない移り方)
 *
 * 出るもの(--out 既定 .artifacts/open-speed/<日時>/): result.md・result.json・画面の画像。×があれば終了コード1、
 *   確かめられなかったものだけなら2。判定は open-speed-verdict.mjs。
 * 安全: 新しいプロファイル・窓なし・コメントは送らない・人の確認(CAPTCHA)は通さず「確かめられず」にする。
 */
import { chromium } from 'playwright';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { TARGETS } from './demo-check-targets.mjs';
import { CHECKS, openSpeedVerdict, panelShowsPage } from './open-speed-verdict.mjs';
import { browserWindow } from './lib/browser-window.mjs';
import { holdVideo } from './lib/hold-video.mjs';
import { agreeToRecordingForCheck, discoverTarget, isTargetLink } from './lib/discover-target.mjs';
import { ytPanelSiteOfUrl } from '../src/lib/youtube/ytPanelRoute.js';

const argv = process.argv.slice(2);
const arg = (name, dflt) => (argv.includes(`--${name}`) ? argv[argv.indexOf(`--${name}`) + 1] : dflt);
const extDir = resolve(arg('ext', 'extension'));
const watchSec = Number(arg('watch', '30'));
const topSec = Number(arg('from-top', '0'));
const only = arg('only', '').split(',').filter(Boolean);
const urlOverrides = Object.fromEntries(argv.flatMap((a, i) => (a === '--url' ? [[argv[i + 1].split('=')[0], argv[i + 1].slice(argv[i + 1].indexOf('=') + 1)]] : [])));
const outDir = resolve(arg('out', join('.artifacts', 'open-speed', new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16))));
const version = JSON.parse(readFileSync(join(extDir, 'manifest.json'), 'utf8')).version;
const topOf = (t) => t.topUrl || t.listUrl;
const targets = TARGETS.filter((t) => (!only.length || only.includes(t.id)) && (!topSec || (topOf(t) && !t.fromLive)));
mkdirSync(outDir, { recursive: true });

const siteOf = (url) => ytPanelSiteOfUrl(url) || (/nicovideo\.jp\//.test(url) ? 'niconico' : '');

/** ログインや人の確認が前に出て、配信が見えないページ */
const blockedBy = (page) => page.evaluate(() => {
  const text = `${document.title} ${(document.body?.innerText || '').slice(0, 1500)}`;
  if (/captcha|verify you are human|人間であること|ロボットではない|Just a moment|アクセスが集中/i.test(text) 
    // 見えない部品としてだけ置いてあるページがある(ミクチャ)
    || [...document.querySelectorAll('iframe[src*="captcha"], #captcha-verify-container')].some((el) => el.getBoundingClientRect().height > 100 && el.checkVisibility({ visibilityProperty: true, opacityProperty: true }))) return '人の確認が出た';
  return '';
}).catch(() => '');

const entryVisible = (page) => page.evaluate(() => {
  const el = document.querySelector('.nlsb-toggle');
  const r = el?.getBoundingClientRect();
  return !!r && r.width > 0 && r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight;
}).catch(() => false);

/** サービス自身のお知らせが画面を覆い、入口を押せない。人は閉じてから押すので、追憶の不具合と混ぜない */
const entryCovered = (page) => page.evaluate(() => {
  const el = document.querySelector('.nlsb-toggle');
  const r = el?.getBoundingClientRect();
  const hit = r && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return !!hit && !el.contains(hit) && !hit.closest('[class*="nlsb-"]');
}).catch(() => false);

/** YouTube は確認用のブラウザにチャット欄を出さないことがある。追憶の不具合と混ぜない */
const chatRefused = async (page) => {
  for (const frame of page.frames().filter((f) => /\/live_chat/.test(f.url()))) {
    const text = await frame.evaluate(() => document.body?.innerText || '').catch(() => '');
    if (/ブラウザのバージョンが古い|チャットをご利用いただけません/.test(text)) return '確認用のブラウザには YouTube がチャットを出さない';
  }
  return '';
};

/** 開いた会場の「会場参加者 N人」。席に1人も出ていなければ 0(同じ人が応援者トップと席の2か所に出るので、席の数は足さない) */
const venuePeople = (page) => page.evaluate(() => {
  const seated = [...document.querySelectorAll('.nl-story-userlane-cell, .nlsb-topbar-cell, .nlsb-vgrid-unit')].some((el) => el.getClientRects().length);
  return seated ? Number(String(document.querySelector('.nlsb-title')?.textContent || '').replace(/[^\d]/g, '')) : 0;
}).catch(() => 0);

const venueOpen = (page) => page.evaluate(() => document.documentElement.classList.contains('nlsb-venue-open')).catch(() => false);

async function until(fn, ms, step = 250) {
  const end = Date.now() + ms;
  do {
    if (await fn()) return true;
    await new Promise((r) => { setTimeout(r, step); });
  } while (Date.now() < end);
  return false;
}

/** 横の欄にいま出ているもの */
async function readPanel(panel) {
  const frame = panel.frames().find((f) => /\/(popup|yt-sidepanel)\.html/.test(f.url()));
  if (!frame) return null;
  const src = frame.url();
  const seen = await frame.evaluate(() => {
    // ライブと動画で別の部品が同じ class で出る。隠れているほうは数えない
    const shown = (sel) => [...document.querySelectorAll(sel)].find((el) => el.getClientRects().length);
    const first = (...sels) => sels.map((sel) => String(shown(sel)?.textContent || '').trim()).find((s) => s && s !== '-') || '';
    const icon = /** @type {HTMLImageElement | undefined} */ (shown('.nl-caster-banner__icon'));
    return {
      title: first('.nl-caster-banner__title', '#watchTitle'),
      name: first('.nl-caster-banner__name', '#watchBroadcaster'),
      count: first('.nl-live-stat-card--comments .nl-live-stat-value', '#count'),
      people: [...document.querySelectorAll('.nl-story-userlane-cell')].filter((el) => el.getClientRects().length).length,
      casterFace: !icon ? '' : /^https:/.test(icon.currentSrc || icon.src) && icon.naturalWidth > 0 ? '本人' : '仮',
    };
  }).catch(() => null);
  if (!seen) return null;
  const site = src.includes('/popup.html') ? 'niconico' : new URL(src).searchParams.get('site') || '';
  return { ...seen, site, count: /\d/.test(seen.count) ? Number(seen.count.replace(/\D/g, '')) : null };
}

const pageFacts = async (page) => ({ site: siteOf(page.url()), title: await page.evaluate(() => `${document.title} ${location.href} ${[...document.querySelectorAll('h1, h2, [property="og:title"]')].map((e) => e.textContent || e.getAttribute('content')).join(' ')} ${(document.body?.innerText || '').slice(0, 6000)}`).catch(() => '') });

/** 前面のページの中身が横の欄に出るまでの秒数 */
async function panelSwitchSec(panel, page, ms) {
  const t0 = Date.now();
  let seen = null;
  const ok = await until(async () => {
    seen = await readPanel(panel);
    return panelShowsPage(seen, await pageFacts(page));
  }, ms);
  return { sec: ok ? (Date.now() - t0) / 1000 : null, seen };
}

async function openTarget(ctx, t, top) {
  if (!top) {
    const found = await discoverTarget(ctx, t, { urlOverrides, foundUrls });
    if (!found.url) return { blocked: found.how };
    const page = await ctx.newPage();
    const t0 = Date.now();
    await page.goto(found.url, { waitUntil: 'commit', timeout: 60_000 });
    return { page, t0, url: found.url };
  }
  // 一覧のページの中のリンクを押して移る
  const { page } = top;
  await page.bringToFront();
  const hrefs = await page.$$eval('a[href]', (as) => as.map((a) => a.href));
  const index = hrefs.findIndex((h) => isTargetLink(t, h));
  if (index < 0) return { page, blocked: `一覧に配信が見つからない(${topOf(t)})` };
  const t0 = Date.now();
  await page.evaluate((i) => {
    window.__nlSamePage = true;
    document.querySelectorAll('a[href]')[i].click();
  }, index);
  return { page, t0, url: hrefs[index] };
}

async function runTarget(ctx, panel, t, prev, top) {
  /** @type {any} */
  const raw = { live: !t.quietOk, endSec: watchSec, entrySec: null, firstRecordSec: null, records: null, siteSec: null, panelSec: null, returnSec: null };
  const opened = await openTarget(ctx, t, top).catch((e) => ({ blocked: `開けない: ${String(e.message || e).slice(0, 80)}` }));
  const { page, t0 } = opened;
  raw.url = opened.url || '';
  if (t.holdVideo && !opened.blocked) await holdVideo(page);
  if (opened.blocked) return { raw: { ...raw, blocked: opened.blocked }, page };
  const feedCalls = [];
  page.on('response', (res) => {
    if (/\/youtubei\/v1\/next/.test(res.url())) feedCalls.push(res.status());
  });
  // 前のページの記録が残っている間の件数を、このページの記録に数えない
  while (Date.now() - t0 < watchSec * 1000) {
    const at = (Date.now() - t0) / 1000;
    if (raw.entrySec == null && await entryVisible(page)) raw.entrySec = at;
    const seen = await readPanel(panel);
    if (seen && seen.site === siteOf(page.url())) raw.siteSec ??= at;
    // ページの文字を読むのは重いので、合ったあとはサービスだけを見る
    if (seen && (raw.panelSec == null ? panelShowsPage(seen, await pageFacts(page)) : seen.site === siteOf(page.url()))) {
      raw.panelSec ??= at;
      raw.records = seen.count;
      raw.people = seen.people;
      raw.casterFace = seen.casterFace;
      if (seen.count > 0) raw.firstRecordSec ??= at;
    }
    raw.panelSeen = seen ? `${seen.site || 'サービス不明'}・記録 ${seen.count ?? '—'}` : '何も出ない';
    await page.waitForTimeout(400);
  }
  raw.samePage = top ? await page.evaluate(() => window.__nlSamePage === true).catch(() => false) : undefined;
  raw.blocked = raw.entrySec == null || raw.firstRecordSec == null ? await blockedBy(page) : '';
  // 動画なのに0件のとき、どこで止まったかを残す(合図が届いていない・断られた・読み終わりと決めた)
  if (!raw.live && raw.firstRecordSec == null) {
    raw.feed = await panel.evaluate(async () => (await chrome.storage.local.get('yt_video_watch_card_v1')).yt_video_watch_card_v1?.commentFeed ?? null).catch(() => null);
    raw.feedCalls = feedCalls;
  }
  raw.noChat = raw.firstRecordSec == null ? await chatRefused(page) : '';
  if (raw.entrySec != null) {
    const click = (sel) => page.locator(sel).first().click({ timeout: 5000 }).catch(() => {});
    await click('.nlsb-toggle');
    raw.opened = await until(() => venueOpen(page), 5000);
    if (!raw.opened && await entryCovered(page)) raw.covered = 'ページのお知らせが入口の上に被さっている';
    if (raw.opened) {
      await until(async () => (raw.venuePeople = await venuePeople(page)) > 0, 10_000);
    }
    await page.screenshot({ path: join(outDir, `${t.id}-venue.png`) }).catch(() => {});
    await click('.nlsb-close-btn');
    raw.closed = raw.opened && await until(async () => !(await venueOpen(page)), 5000);
    await click('.nlsb-toggle');
    raw.reopened = raw.closed && await until(() => venueOpen(page), 5000);
    await click('.nlsb-close-btn');
  }
  await page.screenshot({ path: join(outDir, `${t.id}.png`) }).catch(() => {});
  await panel.screenshot({ path: join(outDir, `${t.id}-panel.png`) }).catch(() => {});
  await page.bringToFront();
  if (prev && !raw.blocked) {
    raw.returnFrom = prev.label;
    await prev.page.bringToFront();
    raw.returnSec = (await panelSwitchSec(panel, prev.page, 15_000)).sec;
    await page.bringToFront();
  }
  return { raw, page };
}

const foundUrls = new Map();
const profile = mkdtempSync(join(tmpdir(), 'nl-open-speed-'));
const ctx = await chromium.launchPersistentContext(profile, {
  ...browserWindow(),
  viewport: { width: 1440, height: 900 },
  locale: 'ja-JP',
  args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`, '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--no-first-run'],
});
const results = [];
try {
  await agreeToRecordingForCheck(ctx);
  const extId = new URL(ctx.serviceWorkers()[0].url()).host;
  const panel = await ctx.newPage();
  await panel.setViewportSize({ width: 420, height: 860 });
  await panel.goto(`chrome-extension://${extId}/sidepanel.html`);
  const tops = new Map();
  if (topSec) {
    for (const t of targets) {
      const page = await ctx.newPage();
      await page.goto(topOf(t), { waitUntil: 'domcontentloaded', timeout: 60_000 }).catch(() => {});
      tops.set(t.id, { page });
    }
    console.log(`一覧のページで ${topSec} 秒置く`);
    await panel.waitForTimeout(topSec * 1000);
  }
  let prev = null;
  for (const t of targets) {
    const { raw, page } = await runTarget(ctx, panel, t, prev, tops.get(t.id));
    const checks = openSpeedVerdict(raw);
    console.log(`${t.label}: ${CHECKS.map((n) => `${checks[n].mark}${n} ${checks[n].detail}`).join(' / ')}`);
    results.push({ id: t.id, label: t.label, checks, raw });
    // 戻る先に使う1枚だけ残す。横の欄が正しく出たページでなければ、戻れたかを確かめられない
    if (raw.panelSec != null) {
      await prev?.page.close().catch(() => {});
      prev = { page, label: t.label };
    } else await page?.close().catch(() => {});
  }
} finally {
  await ctx.close().catch(() => {});
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
}
const row = (r) => `| ${r.label} | ${CHECKS.map((n) => `${r.checks[n].mark} ${r.checks[n].detail}`).join(' | ')} |`;
const md = `# 開いてすぐ使えるか(版 ${version}${topSec ? `・一覧で ${topSec} 秒置いてから移る` : ''})\n\n| サービス | ${CHECKS.join(' | ')} |\n|---|${CHECKS.map(() => '---').join('|')}|\n${results.map(row).join('\n')}\n`;
writeFileSync(join(outDir, 'result.md'), md);
writeFileSync(join(outDir, 'result.json'), JSON.stringify({ at: new Date().toISOString(), version, topSec, results }, null, 2));
console.log(`\n${md}\n${join(outDir, 'result.md')}`);
const has = (mark) => results.some((r) => CHECKS.some((n) => r.checks[n].mark === mark));
process.exit(has('×') ? 1 : has('—') ? 2 : 0);
