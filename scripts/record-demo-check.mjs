/**
 * record-demo-check.mjs — 申請前の「実物デモ動画」兼「動作チェック」を1本で撮る。
 *
 * ■ なぜ要るか(2026-12-05 りんく)
 *   「申請するまえに、ラインのやつや健康診断みたいに実物をデモしながら動画にするやつ」
 *   「動画はいつも動作チェックもかねている」
 *   → 全サービスのライブ・動画を本物のページで開き、拡張の主な機能を順に動かして、
 *     その場で ○ / × を画面に出しながら録画する。最後に ○× の一覧表を映して1本にまとめる。
 *   手本は line-bot の scripts/record-affiliate-demo.mjs(上に「いま何をしているか」の帯を出して録る)。
 *
 * ■ 安全(普段の環境に触らない)
 *   - 拡張は --ext に渡したフォルダ(一時 checkout の extension/)から読む。普段使いの読み込み先フォルダは使わない
 *   - プロファイルは毎回新しい一時フォルダ(普段の Chrome のログイン・記録に触らない)
 *   - 見るだけ。コメント送信・ギフト・課金など書き込む操作はしない
 *
 * ■ 使い方(PC で。画面が要るので headless にはしない)
 *   npm run build
 *   node scripts/record-demo-check.mjs --ext extension
 *   node scripts/record-demo-check.mjs --ext extension --only niconico-live,youtube-live
 *   node scripts/record-demo-check.mjs --ext extension --url twitch-live=https://www.twitch.tv/xxxx
 *   node scripts/record-demo-check.mjs --ext extension --wait 45      … 記録を待つ秒数(既定 30)
 *   node scripts/record-demo-check.mjs --list                          … 撮る対象の一覧だけ出す
 *
 * ■ 出るもの(--out 既定 .artifacts/demo-check/<日時>/)
 *   demo-check.mp4   … つないだ1本(ffmpeg があるとき。FFMPEG 環境変数でも指定できる)
 *   NN-*.webm        … 場面ごとの元動画
 *   result.json / result.md … ○×の表(動画の最後と同じ中身)
 *
 * ■ ○ × の決め方(画面に出ているもので判定する=利用者が見るものと同じ)
 *   差し込み   : 拡張がページに入った印(data-nls-page-token / 横の欄の枠 / 会場ボタン)がある
 *   横の欄     : 拡張の横の欄が出て、応援数(#count)がある。ページの中に【見えている】枠があればそれ、
 *                無ければ Chrome のサイドパネルと同じ中身(sidepanel-iframe-boot と同じ nextSidepanelIframeSrc)を
 *                横の小窓で開いて見る。★ニコ生の「ページの中の横の欄」は既定 OFF で、隠れた先読みの枠
 *                (display:none・大きさ0)しか無い。ニコ動・YouTube の横の欄はサイドパネルだけ(2026-12-05 PC 実測)。
 *                サイドパネルそのものは Playwright から開けない(chrome.sidePanel.open は利用者の操作が要る)。
 *   記録       : 横の欄の「応援 N コメント」が待ち時間のあいだに 1 件以上ある(動画のページで数が隠れていれば —)
 *   会場       : 会場ボタンで会場が開き、席に人が座っている
 *   マーケ分析 : 横の欄のボタンでレポートのタブが開き、HTML ファイルが保存され、そのファイルの中身が出る
 *   取れなかったものは「—」と理由を書く(× と取り違えない・数字を作らない)
 */
import { chromium } from 'playwright';
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { TARGETS } from './demo-check-targets.mjs';
import { recordCheckVerdict } from './demo-check-verdict.mjs';
import { nextSidepanelIframeSrc } from '../src/lib/sidepanelIframeSrc.js';
import { browserWindow } from './lib/browser-window.mjs';

// ───────────────────────── 引数 ─────────────────────────
const argv = process.argv.slice(2);
const arg = (name, dflt) => {
  const i = argv.indexOf(`--${name}`);
  return i > -1 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : dflt;
};
const argAll = (name) => argv.flatMap((a, i) => (a === `--${name}` && argv[i + 1] ? [argv[i + 1]] : []));

const extDir = resolve(arg('ext', 'extension'));
const waitSec = Number(arg('wait', '30')) || 30;
const showWindow = process.argv.includes('--show');
const only = (arg('only', '') || '').split(',').map((s) => s.trim()).filter(Boolean);
const urlOverrides = Object.fromEntries(argAll('url').map((s) => {
  const i = s.indexOf('=');
  return [s.slice(0, i), s.slice(i + 1)];
}));
const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
const outDir = resolve(arg('out', join('.artifacts', 'demo-check', stamp)));
const W = 1440, H = 900;

const targets = TARGETS.filter((t) => only.length === 0 || only.includes(t.id));
if (argv.includes('--list')) {
  for (const t of targets) console.log(`${t.id.padEnd(18)} ${t.label}  ${urlOverrides[t.id] || t.url || t.listUrl || (t.fromLive ? `(${t.fromLive} のチャンネルの録画)` : "(自動で選ぶ)")}`);
  process.exit(0);
}
if (!existsSync(join(extDir, 'manifest.json'))) {
  console.error(`拡張が見つかりません: ${extDir}(--ext に extension/ を渡し、先に npm run build)`);
  process.exit(2);
}
const manifest = JSON.parse(readFileSync(join(extDir, 'manifest.json'), 'utf8'));
mkdirSync(outDir, { recursive: true });

// ───────────────────────── 画面に出す帯 ─────────────────────────
// ★innerHTML を使わない(YouTube は Trusted Types で innerHTML 代入が止まる)。
async function banner(page, step, label, sub = '') {
  await page.evaluate(([step, label, sub]) => {
    const id = '__nl_demo_banner';
    let el = document.getElementById(id);
    if (!el) {
      el = document.createElement('div');
      el.id = id;
      el.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:2147483647;pointer-events:none;' +
        'background:rgba(255,183,77,.96);color:#3b2400;padding:10px 18px;display:flex;align-items:center;gap:12px;' +
        'font:700 22px/1.3 system-ui,"Segoe UI","Yu Gothic UI",sans-serif;box-shadow:0 2px 12px rgba(0,0,0,.3)';
      (document.body || document.documentElement).appendChild(el);
    }
    el.replaceChildren();
    const b = document.createElement('span');
    b.textContent = step;
    b.style.cssText = 'background:#3b2400;color:#ffe0b2;border-radius:999px;padding:2px 12px;font-size:18px;flex:0 0 auto';
    const t = document.createElement('span');
    t.textContent = label;
    el.append(b, t);
    if (sub) {
      const s = document.createElement('span');
      s.textContent = sub;
      s.style.cssText = 'font-weight:500;font-size:16px;opacity:.8;margin-left:auto';
      el.append(s);
    }
  }, [step, label, sub]).catch(() => {});
}

/** 右下に ○ / × / — を一つずつ積む(録画にそのまま残る判定) */
async function verdictToast(page, mark, name, detail) {
  await page.evaluate(([mark, name, detail]) => {
    const id = '__nl_demo_verdicts';
    let box = document.getElementById(id);
    if (!box) {
      box = document.createElement('div');
      box.id = id;
      box.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647;pointer-events:none;' +
        'display:flex;flex-direction:column;gap:6px;align-items:flex-end';
      (document.body || document.documentElement).appendChild(box);
    }
    const row = document.createElement('div');
    const color = mark === '○' ? '#2e7d32' : mark === '×' ? '#c62828' : '#616161';
    row.style.cssText = `background:${color};color:#fff;border-radius:10px;padding:8px 14px;` +
      'font:700 20px/1.3 system-ui,"Segoe UI","Yu Gothic UI",sans-serif;box-shadow:0 2px 10px rgba(0,0,0,.35)';
    row.textContent = `${mark} ${name}${detail ? ` — ${detail}` : ''}`;
    box.append(row);
  }, [mark, name, detail]).catch(() => {});
}

// ───────────────────────── 調べる道具 ─────────────────────────
/** 拡張の画面(chrome-extension:// の枠)のうち、応援数 #count を持ち、画面に【見えている】もの */
async function panelFrame(page) {
  for (const f of page.frames()) {
    if (!f.url().startsWith('chrome-extension://')) continue;
    const has = await f.locator('#count').count().catch(() => 0);
    if (!has) continue;
    // 隠れた先読みの枠(display:none・大きさ0)は利用者に見えないので数えない
    const el = await f.frameElement().catch(() => null);
    const box = el ? await el.boundingBox().catch(() => null) : null;
    if (box && box.width > 40 && box.height > 40) return f;
  }
  return null;
}

const NICO_PANEL_BASE = 'popup.html?inline=1&dock=sidepanel'; // extension/sidepanel.html の data-nl-src

function extensionId() {
  const sw = ctx.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  return sw ? { sw, id: new URL(sw.url()).hostname } : null;
}

/**
 * 横の欄を探す。ページの中に見えている枠が無ければ、サイドパネルと同じ中身を横の小窓で開く
 * (配信ページのタブは前面のまま=記録は止めない)。
 * @returns {Promise<{ frame: import('playwright').Frame, page: import('playwright').Page | null, how: string } | null>}
 */
async function openPanel(page) {
  const inline = await panelFrame(page);
  if (inline) return { frame: inline, page: null, how: 'ページの中の横の欄' };
  const ext = extensionId();
  if (!ext) return null;
  const src = nextSidepanelIframeSrc({ tabUrl: page.url(), currentSrc: '', nicoBase: NICO_PANEL_BASE, shownLv: '' }) || NICO_PANEL_BASE;
  const url = `chrome-extension://${ext.id}/${src}`;
  // 別の窓は画面の外に置けない(Chrome が「半分以上は画面の中」を求める)ので、同じ窓(画面の外)のタブで開く
  const p = await ctx.newPage();
  await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 }).catch(() => {});
  await p.setViewportSize({ width: 420, height: 860 }).catch(() => {}); // サイドパネルと同じくらいの幅で見る
  await p.waitForLoadState('domcontentloaded').catch(() => {});
  await page.bringToFront().catch(() => {});
  const ok = await p.locator('#count').first().waitFor({ state: 'attached', timeout: 20_000 }).then(() => true).catch(() => false);
  return ok ? { frame: p.mainFrame(), page: p, how: `サイドパネルの中身(${src.split('?')[0]})` } : null;
}

/** 横の欄の「形」(種類・同時視聴者数の有無・マーケのボタン)。往復したらちらつき */
async function panelShape(f) {
  if (!f) return 'none';
  return f.evaluate(() => {
    const vp = document.documentElement.dataset.nlVideoPage || '';
    const vis = (e) => !!(e && (e.offsetParent || e.getClientRects().length));
    const conc = [...document.querySelectorAll('body *')].some((e) => e.children.length === 0 && /同時視聴者数/.test(e.textContent || '') && vis(e));
    const mk = document.getElementById('exportMarketingQuickBtn');
    return `種類=${vp || '-'} 同接=${conc ? 'あり' : 'なし'} マーケ=${!mk ? '無' : !vis(mk) ? '隠' : mk.disabled ? '押せない' : '押せる'}`;
  }).catch(() => 'err');
}

/** 横の欄に見えている文字 */
async function panelText(f) {
  if (!f) return '';
  return f.evaluate(() => (document.body?.innerText || '').replace(/\s+/g, ' ')).catch(() => '');
}

async function visibleIn(f, sel) {
  return f.evaluate((s) => [...document.querySelectorAll(s)].some((e) => e.offsetParent || e.getClientRects().length), sel).catch(() => false);
}

/** 前の版が残した「ライブの形」の記録(同時視聴者数・経過・記録0)を入れておく */
async function seedOldLiveSummary(url) {
  const ext = extensionId();
  const v = new URL(url).searchParams.get('v');
  if (!ext || !v) return;
  await ext.sw.evaluate(async (id) => {
    const now = Date.now();
    const cur = (await chrome.storage.local.get('yt_stream_summaries')).yt_stream_summaries || {};
    cur[id] = { videoId: id, title: 'old', contentKind: 'live', isLive: true, concurrentViewers: 30559832, peakConcurrentViewers: 30559832,
      startedAt: now - 434_820_000, createdAt: now - 434_820_000, updatedAt: now - 3_600_000, itemCount: 0 };
    await chrome.storage.local.set({ yt_stream_summaries: cur });
  }, v).catch(() => {});
}

/** 短い動画は見ている間に終わり、YouTube が次の動画へ自動で移る(確かめている動画が変わる)。止めておく */
async function holdVideo(page) {
  await page.evaluate(() => {
    const stop = () => { const v = document.querySelector('video'); if (v && !v.paused) v.pause(); };
    stop();
    setInterval(stop, 1000);
  }).catch(() => {});
}

async function readCount(f) {
  if (!f) return null;
  const txt = await f.locator('#count').first().textContent().catch(() => '');
  const n = Number(String(txt || '').replace(/[^\d]/g, ''));
  return Number.isFinite(n) && /\d/.test(String(txt)) ? n : null;
}

/** 一覧ページから、いま配信中のページを1つ選ぶ(リンクの形で判定) */
async function discoverUrl(ctx, t) {
  if (urlOverrides[t.id]) return { url: urlOverrides[t.id], how: '指定' };
  if (t.url) return { url: t.url, how: '固定' };
  if (t.pick) return t.pick();
  let listUrl = t.listUrl;
  if (t.fromLive) {
    // 録画: 先に選んだライブのチャンネルの録画一覧から拾う(demo-check-targets.mjs の fromLive)
    const live = foundUrls.get(t.fromLive);
    if (!live) return { url: null, how: `先に ${t.fromLive} のライブが選べなかった` };
    listUrl = t.listFromLive(live);
  }
  const p = await ctx.newPage();
  try {
    await p.goto(listUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await p.waitForTimeout(t.listWaitMs ?? 5000);
    const re = new RegExp(t.linkPattern);
    const hrefs = await p.$$eval('a[href]', (as) => as.map((a) => a.href));
    const hit = hrefs.find((h) => re.test(h) && !(t.linkExclude && new RegExp(t.linkExclude).test(h)));
    return hit ? { url: hit, how: '一覧から自動' } : { url: null, how: `一覧に配信が見つからない(${listUrl})` };
  } catch (e) {
    return { url: null, how: `一覧が開けない: ${String(e.message || e).slice(0, 80)}` };
  } finally {
    await p.close().catch(() => {});
  }
}

/** 選べたページ(録画の対象がライブのチャンネルを使う) @type {Map<string, string>} */
const foundUrls = new Map();

// ───────────────────────── 1サービス分 ─────────────────────────
/** @typedef {{ name: string, mark: '○'|'×'|'—', detail: string }} Check */

async function runTarget(ctx, t, index, segments) {
  /** @type {Check[]} */
  const checks = [];
  const step = `${index}`;
  const add = async (page, name, mark, detail = '') => {
    checks.push({ name, mark, detail });
    console.log(`  ${mark} ${name} ${detail}`);
    if (page) await verdictToast(page, mark, name, detail);
  };

  const found = await discoverUrl(ctx, t);
  if (found.url) foundUrls.set(t.id, found.url);
  if (!found.url) {
    for (const n of NAMES) checks.push({ name: n, mark: '—', detail: found.how });
    console.log(`  — ${found.how}`);
    return { id: t.id, label: t.label, url: null, checks };
  }

  const page = await ctx.newPage();
  const t0 = Date.now();
  let cutEnd = null;
  let repSeg = null; // マーケ分析のタブの動画(本ページの後ろにつなぐ)
  let panel = null; // 横の欄(ページの中の枠 か サイドパネルと同じ中身の小窓)
  const pageErrs = [];
  // ページ側のエラーは拡張から出たものだけ数える(サイト自身のエラーは数えない)
  page.on('pageerror', (e) => { if (/chrome-extension:\/\//.test(String(e.stack || ''))) pageErrs.push(String(e.message || e)); });
  page.on('crash', () => pageErrs.push('page crashed'));
  try {
    if (t.poison) await seedOldLiveSummary(found.url);
    await page.goto(found.url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    if (t.holdVideo) await holdVideo(page);
    await page.waitForTimeout(4000);
    await banner(page, step, `${t.label} を開く`, page.url().slice(0, 70));

    // 差し込み
    const injected = await page.waitForFunction(() => {
      const d = document.documentElement;
      return d.hasAttribute('data-nls-page-token') || !!document.getElementById('nls-inline-popup-host') ||
        !!document.querySelector('.nlsb-toggle, #nlsb-venue-root') || !!globalThis.__nlStallWatch;
    }, null, { timeout: 30_000 }).then(() => true).catch(() => false);
    await add(page, '差し込み', injected ? '○' : '×', injected ? '' : '拡張がページに入っていない');

    // 横の欄
    await banner(page, step, `${t.label}:横の欄(応援の記録)`);
    let inlineFrame = null;
    for (let i = 0; i < 10 && !inlineFrame; i++) { inlineFrame = await panelFrame(page); if (!inlineFrame) await page.waitForTimeout(1000); }
    panel = inlineFrame ? { frame: inlineFrame, page: null, how: 'ページの中の横の欄' } : await openPanel(page);
    const frame = panel?.frame || null;
    if (panel?.page) panel.page.on('pageerror', (e) => pageErrs.push(`横の欄: ${String(e.message || e)}`));
    await add(page, '横の欄', frame ? '○' : '×', frame ? panel.how : '拡張の画面が出ない');

    // 記録(待ち時間のあいだに増えるか)。同じあいだ1秒ごとに横の欄の形を見て、往復(ちらつき)を数える
    const c0 = await readCount(frame);
    const shapes = [];
    for (let s = 0; s < waitSec; s++) {
      if (s % 5 === 0) await banner(page, step, `${t.label}:コメントを記録中`, `あと ${waitSec - s} 秒 / いま ${(await readCount(frame)) ?? '—'} 件`);
      await page.waitForTimeout(1000);
      shapes.push(await panelShape(frame));
    }
    const c1 = await readCount(frame);
    // 動画のページでは #count は数字の帯ごと隠れる。見えていない数は × にしない(demo-check-verdict.mjs)
    const countShown = frame ? await visibleIn(frame, '#count') : false;
    const rec = recordCheckVerdict({ c0, c1, quietOk: !!t.quietOk, countShown });
    await add(page, '記録', rec.mark, rec.detail);

    // 種類と数字の名前(動画に同時視聴者数を出さない・ライブに再生数を出さない)
    const text = await panelText(frame);
    if (!text) await add(page, '種類と数字', '×', '横の欄が読めない');
    else if (t.quietOk && /経過 \d+時間/.test(text)) await add(page, '種類と数字', '×', '動画なのに「経過」が出ている');
    else if (t.quietOk && /同時視聴者数/.test(text)) await add(page, '種類と数字', '×', '動画なのに「同時視聴者数」が出ている');
    else if (!t.quietOk && /再生数/.test(text) && !/視聴|来場|閲覧|人/.test(text)) await add(page, '種類と数字', '×', 'ライブなのに「再生数」だけ出ている');
    else await add(page, '種類と数字', '○', t.quietOk ? '動画の形' : 'ライブの形');

    // ちらつき(最初の5秒は読み込み中として除く)
    const steady = shapes.slice(5);
    let flips = 0;
    for (let k = 1; k < steady.length; k++) if (steady[k] !== steady[k - 1]) flips++;
    const shown = [...new Set(steady)].slice(0, 3).join(' / ');
    await add(page, 'ちらつき', flips >= 3 ? '×' : '○', flips >= 3 ? `${steady.length}秒で${flips}回変わった: ${shown}` : `${steady.length}秒で${flips}回`);

    // 配信者カード(横の欄 か ページの中)
    const casterSel = '#casterBanner, .nl-caster-banner, .nl-watch-broadcaster, .nlsb-video-watch-card';
    const caster = (frame && await visibleIn(frame, casterSel)) || await visibleIn(page.mainFrame(), '.nlsb-video-watch-card');
    await add(page, '配信者カード', caster ? '○' : (t.caster === false ? '—' : '×'), caster ? '' : (t.caster === false ? 'このページには無い' : '見えない'));

    // 古い記録(前の版の「ライブの形」の記録が残っている状態で、動画の形に直るか)
    if (t.poison) {
      const back = await panelText(frame);
      if (/経過 \d+時間/.test(back)) { await add(page, '古い記録', '×', '古いライブの記録の「経過」が残っている'); } else
      await add(page, '古い記録', /同時視聴者数/.test(back) ? '×' : '○', /同時視聴者数/.test(back) ? '古いライブの記録に引きずられている' : '古い記録を入れても動画の形');
    } else {
      checks.push({ name: '古い記録', mark: '—', detail: 'YouTube 動画で見る' });
    }

    // 会場
    await banner(page, step, `${t.label}:会場モード`);
    const toggle = page.locator('.nlsb-toggle').first();
    if (await toggle.count()) {
      await toggle.click({ timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(6000);
      const venue = await page.evaluate(() => ({
        open: document.documentElement.classList.contains('nlsb-venue-open'),
        seats: document.querySelectorAll('.nlsb-seat:not(.nlsb-is-empty)').length,
      })).catch(() => ({ open: false, seats: 0 }));
      await add(page, '会場', venue.open && venue.seats > 0 ? '○' : '×', venue.open ? `${venue.seats} 席` : '開かない');
      await page.waitForTimeout(3000);
      // 閉じる(横の欄に戻す)
      await page.locator('.nlsb-close-btn').first().click({ timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(1500);
    } else {
      await add(page, '会場', t.venue === false ? '—' : '×', t.venue === false ? 'このページには無い' : '会場ボタンが無い');
    }

    // コメビュ(発言の一覧が別画面で出る)
    const cframe = (await panelFrame(page)) || panel?.frame || null;
    const cvBtn = cframe ? cframe.locator('#openComeviewBtn').first() : null;
    if (cvBtn && await cvBtn.isVisible().catch(() => false)) {
      const [cv] = await Promise.all([
        ctx.waitForEvent('page', { timeout: 15_000 }).catch(() => null),
        cvBtn.click({ timeout: 5000 }).catch(() => {}),
      ]);
      if (cv) {
        cv.on('pageerror', (e) => pageErrs.push(`コメビュ: ${String(e.message || e)}`));
        await cv.waitForLoadState('domcontentloaded').catch(() => {});
        await cv.waitForTimeout(5000);
        const len = await cv.evaluate(() => (document.body?.innerText || '').trim().length).catch(() => 0);
        await add(page, 'コメビュ', len > 50 ? '○' : '×', len > 50 ? '' : '中身が出ない');
        await cv.close().catch(() => {});
      } else {
        await add(page, 'コメビュ', '×', '開かない');
      }
    } else {
      await add(page, 'コメビュ', '×', 'ボタンが無い');
    }

    // 読み上げ(ライブは ON にできる・動画は押せない理由が出る)
    const vBtn = cframe ? cframe.locator('#openComeviewVoiceBtn').first() : null;
    if (vBtn && await vBtn.isVisible().catch(() => false)) {
      const before = await vBtn.getAttribute('aria-pressed').catch(() => null);
      await vBtn.click({ timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(1500);
      const after = await vBtn.getAttribute('aria-pressed').catch(() => null);
      if (t.quietOk) await add(page, '読み上げ', '—', '動画では使わない');
      else await add(page, '読み上げ', before !== after ? '○' : '×', before !== after ? `${before}→${after}` : '押しても変わらない');
      if (before !== after) { await vBtn.click({ timeout: 5000 }).catch(() => {}); await page.waitForTimeout(800); } // 元に戻す
    } else {
      await add(page, '読み上げ', '×', 'ボタンが無い');
    }

    // マーケ分析(別タブ → HTML ファイルとして保存される)
    const mframe = (await panelFrame(page)) || panel?.frame || null;
    const btn = mframe ? mframe.locator('#exportMarketingQuickBtn').first() : null;
    const mkDisabled = btn && await btn.isDisabled().catch(() => false);
    if (mkDisabled && !c1) {
      await add(page, 'マーケ分析', '—', '記録0件のあいだは押せない');
    } else if (btn && await btn.count() && await btn.isVisible().catch(() => false)) {
      await banner(page, step, `${t.label}:マーケ分析レポート`);
      await page.waitForTimeout(1500);
      cutEnd = (Date.now() - t0) / 1000;
      const [rep] = await Promise.all([
        ctx.waitForEvent('page', { timeout: 15_000 }).catch(() => null),
        btn.click({ timeout: 5000 }).catch(() => {}),
      ]);
      if (rep) {
        const r0 = Date.now();
        const dl = rep.waitForEvent('download', { timeout: 120_000 }).catch(() => null);
        await rep.waitForLoadState('domcontentloaded').catch(() => {});
        await banner(rep, step, `${t.label}:マーケ分析レポート`);
        const download = await dl;
        let verdict = { mark: '×', detail: 'レポートのファイルが保存されない' };
        if (download) {
          const file = join(outDir, `${String(index).padStart(2, '0')}-${t.id}-marketing.html`);
          await download.saveAs(file).catch(() => {});
          if (existsSync(file)) {
            // 保存された HTML を開き、中身と拡張の外のエラーを見る(利用者が開くのと同じ)
            const errs = [];
            rep.on('pageerror', (e) => errs.push(String(e.message || e)));
            await rep.goto(pathToFileURL(file).href, { waitUntil: 'load', timeout: 60_000 }).catch(() => {});
            await banner(rep, step, `${t.label}:マーケ分析レポート(保存された HTML)`);
            await rep.waitForTimeout(3000);
            const r = await rep.evaluate(() => ({
              len: (document.body?.innerText || '').trim().length,
              heads: document.querySelectorAll('h1,h2,h3').length,
            })).catch(() => ({ len: 0, heads: 0 }));
            verdict = r.len > 200 && errs.length === 0
              ? { mark: '○', detail: `見出し ${r.heads} 個` }
              : { mark: '×', detail: r.len > 200 ? `エラー: ${errs[0].slice(0, 60)}` : '中身が出ない' };
          }
        }
        await add(rep, 'マーケ分析', verdict.mark, verdict.detail);
        await rep.mouse.wheel(0, 900).catch(() => {});
        await rep.waitForTimeout(3000);
        await rep.close();
        const v = rep.video();
        if (v) repSeg = { file: await v.path(), start: 0, end: (Date.now() - r0) / 1000 };
      } else {
        await add(page, 'マーケ分析', '×', 'レポートのタブが開かない');
      }
    } else {
      await add(page, 'マーケ分析', t.marketing === false ? '—' : '×', t.marketing === false ? 'このページには無い' : 'ボタンが無い');
    }
    // 再読み込みで件数が倍にならない
    const r0c = await readCount((await panelFrame(page)) || panel?.frame || null);
    await banner(page, step, `${t.label}:再読み込み`);
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 60_000 }).catch(() => {});
    if (t.holdVideo) await holdVideo(page);
    let rf = null;
    const shapes2 = [];
    for (let s2 = 0; s2 < 25; s2++) {
      await page.waitForTimeout(1000);
      rf = (await panelFrame(page)) || panel?.frame || null;
      shapes2.push(await panelShape(rf));
    }
    const r1c = await readCount(rf);
    if (r0c == null || r1c == null) await add(page, '再読み込み', '×', '件数が読めない');
    else if (r0c >= 20 && r1c >= r0c * 1.8) await add(page, '再読み込み', '×', `${r0c}→${r1c} 件(倍になった)`);
    else if (r1c < r0c) await add(page, '再読み込み', '×', `${r0c}→${r1c} 件(減った)`);
    else await add(page, '再読み込み', '○', `${r0c}→${r1c} 件`);
    // 再読み込みのあとも同じ形か(動画がライブの形に変わらない)
    const after = await panelText(rf);
    // 再読み込みのあとも形が往復しないか(最初の5秒は読み込み中)
    const steady2 = shapes2.slice(5);
    let flips2 = 0;
    for (let k = 1; k < steady2.length; k++) if (steady2[k] !== steady2[k - 1]) flips2++;
    const flick = checks.find((c) => c.name === 'ちらつき');
    if (flick && flips2 >= 2) {
      flick.mark = '×'; flick.detail = `再読み込みのあと${flips2}回変わった: ${[...new Set(steady2)].slice(0, 3).join(' / ')}`;
      await verdictToast(page, '×', 'ちらつき', flick.detail);
    }
    const kind = checks.find((c) => c.name === '種類と数字');
    const badVideo = t.quietOk && (/同時視聴者数/.test(after) || steady2.some((x) => /同接=あり/.test(x)) ? '同時視聴者数' : t.quietOk && /経過 \d+時間/.test(after) ? '経過(ライブの数字)' : '');
    if (kind && badVideo) {
      kind.mark = '×'; kind.detail = `再読み込みのあと動画なのに「${badVideo}」が出た`;
      await verdictToast(page, '×', '種類と数字', kind.detail);
    }
    await page.waitForTimeout(1500);
  } catch (e) {
    await add(page, 'エラー', '×', String(e.message || e).slice(0, 100));
  } finally {
    checks.push({ name: 'エラー0件', mark: pageErrs.length ? '×' : '○', detail: pageErrs.length ? `${pageErrs.length}件: ${pageErrs[0].slice(0, 80)}` : '' });
    await page.screenshot({ path: join(outDir, `${String(index).padStart(2, '0')}-${t.id}.png`) }).catch(() => {});
    if (panel?.page) {
      await panel.page.screenshot({ path: join(outDir, `${String(index).padStart(2, '0')}-${t.id}-panel.png`) }).catch(() => {});
      await panel.page.close().catch(() => {});
    }
    await page.close().catch(() => {});
    const v = page.video();
    // 本ページ(マーケ分析を開いた所で切る)→ マーケ分析のタブ の順
    if (v) segments.push({ file: await v.path(), start: 0, end: cutEnd });
    if (repSeg) segments.push(repSeg);
  }
  return { id: t.id, label: t.label, url: found.url, how: found.how, checks };
}

// ───────────────────────── 表紙と一覧表 ─────────────────────────
const CARD_CSS = 'body{margin:0;background:#fff8ee;font-family:system-ui,"Segoe UI","Yu Gothic UI",sans-serif;color:#3b2400}' +
  '.wrap{padding:48px 64px}h1{font-size:44px;margin:0 0 8px}p{font-size:22px;margin:4px 0}' +
  'table{border-collapse:collapse;margin-top:18px;font-size:20px}th,td{border:1px solid #e0c9a6;padding:8px 14px;text-align:center}' +
  'th{background:#ffe0b2}td.l{text-align:left}.o{color:#2e7d32;font-weight:800}.x{color:#c62828;font-weight:800}.n{color:#757575}';

async function card(ctx, html, holdMs, segments) {
  const p = await ctx.newPage();
  const t0 = Date.now();
  await p.setContent(`<!doctype html><meta charset="utf-8"><style>${CARD_CSS}</style><div class="wrap">${html}</div>`);
  await p.waitForTimeout(holdMs);
  await p.close();
  const v = p.video();
  if (v) segments.push({ file: await v.path(), start: 0, end: (Date.now() - t0) / 1000 });
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const NAMES = ['差し込み', '横の欄', '記録', '種類と数字', 'ちらつき', '配信者カード', '古い記録', '会場', 'コメビュ', '読み上げ', 'マーケ分析', '再読み込み', 'エラー0件'];

function tableHtml(results) {
  const cls = (m) => (m === '○' ? 'o' : m === '×' ? 'x' : 'n');
  const head = `<tr><th>サービス</th>${NAMES.map((n) => `<th>${n}</th>`).join('')}</tr>`;
  const rows = results.map((r) => `<tr><td class="l">${esc(r.label)}</td>${NAMES.map((n) => {
    const c = r.checks.find((x) => x.name === n) || { mark: '—', detail: '' };
    return `<td class="${cls(c.mark)}" title="${esc(c.detail)}">${c.mark}</td>`;
  }).join('')}</tr>`).join('');
  return `<table>${head}${rows}</table>`;
}

function tableMd(results) {
  const lines = [`| サービス | ${NAMES.join(' | ')} |`, `|---|${NAMES.map(() => ':-:').join('|')}|`];
  for (const r of results) {
    lines.push(`| ${r.label} | ${NAMES.map((n) => {
      const c = r.checks.find((x) => x.name === n) || { mark: '—', detail: '' };
      return c.detail ? `${c.mark} ${c.detail}` : c.mark;
    }).join(' | ')} |`);
  }
  return lines.join('\n');
}

// ───────────────────────── つなぐ ─────────────────────────
function findFfmpeg() {
  const cands = [process.env.FFMPEG, 'ffmpeg'].filter(Boolean);
  for (const c of cands) {
    const r = spawnSync(c, ['-version'], { encoding: 'utf8' });
    if (r.status === 0) return c;
  }
  return null;
}

function joinVideos(segments, outFile) {
  const ff = findFfmpeg();
  if (!ff) return 'ffmpeg が無いので場面ごとの webm のまま(FFMPEG=<ffmpeg.exe> で指定できる)';
  const inputs = [];
  const filters = [];
  segments.forEach((s, i) => {
    inputs.push('-i', s.file);
    const trim = s.end != null ? `trim=start=${s.start}:end=${s.end.toFixed(2)},` : '';
    filters.push(`[${i}:v]${trim}setpts=PTS-STARTPTS,scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,fps=30,format=yuv420p[v${i}]`);
  });
  const concat = `${segments.map((_, i) => `[v${i}]`).join('')}concat=n=${segments.length}:v=1:a=0[out]`;
  const r = spawnSync(ff, ['-y', ...inputs, '-filter_complex', [...filters, concat].join(';'), '-map', '[out]',
    '-c:v', 'libx264', '-crf', '22', '-preset', 'veryfast', '-movflags', '+faststart', outFile], { encoding: 'utf8' });
  return r.status === 0 ? null : `ffmpeg 失敗: ${(r.stderr || '').split('\n').slice(-4).join(' ')}`;
}

// ───────────────────────── 本体 ─────────────────────────
/** 拡張が別の窓(コメビュなど)を開いたら最小化する。りんくの作業中の画面に出さない */
async function hideStrayWindows() {
  if (showWindow) return;
  await extensionId()?.sw.evaluate(async () => {
    for (const w of await chrome.windows.getAll()) {
      if ((w.left ?? 0) > -10000 && w.state !== 'minimized') await chrome.windows.update(w.id, { state: 'minimized' }).catch(() => {});
    }
  }).catch(() => {});
}

const profile = mkdtempSync(join(tmpdir(), 'nl-demo-profile-'));
const ctx = await chromium.launchPersistentContext(profile, {
  ...browserWindow(),
  viewport: { width: W, height: H },
  locale: 'ja-JP',
  recordVideo: { dir: outDir, size: { width: W, height: H } },
  args: [
    `--disable-extensions-except=${extDir}`,
    `--load-extension=${extDir}`,
    '--disable-features=DisableLoadExtensionCommandLineSwitch',
    '--autoplay-policy=no-user-gesture-required',
    '--no-first-run',
    '--no-default-browser-check',
    // 窓は画面の外に出す(作業の邪魔をしない)。見ながら確かめたいときだけ --show
    ...(showWindow ? [] : ['--window-position=-32000,-32000']),
  ],
});
ctx.on('page', () => { setTimeout(() => { void hideStrayWindows(); }, 300); });
// 起動時の空タブは開いたままにする(最後のタブを閉じるとブラウザごと終わる)。動画には使わない。

/** @type {{file:string,start:number,end:number|null}[]} */
const segments = [];
const results = [];
try {
  // 拡張が起きるのを待つ
  if (!ctx.serviceWorkers().length) await ctx.waitForEvent('serviceworker', { timeout: 60_000 }).catch(() => {});

  await card(ctx, `<h1>君斗りんくの追憶のきらめき</h1><p>実物デモ 兼 動作チェック</p>` +
    `<p>版 ${esc(manifest.version)} ・ ${esc(new Date().toLocaleString('ja-JP'))}</p>` +
    `<p>${targets.map((t) => esc(t.label)).join(' / ')}</p>`, 4000, segments);

  let i = 1;
  for (const t of targets) {
    console.log(`[${i}/${targets.length}] ${t.label}`);
    let r = await runTarget(ctx, t, i, segments);
    // 長く回すと重くなってページが落ちることがある。落ちたら残りのタブを閉じて1回だけやり直す
    if (r.checks.some((c) => /crash/i.test(c.detail || ''))) {
      console.log('  ページが落ちたのでやり直す');
      r = await runTarget(ctx, t, i, segments);
    }
    results.push(r);
    for (const p of ctx.pages().slice(1)) await p.close().catch(() => {});
    i++;
  }

  await card(ctx, `<h1>動作チェックの結果</h1><p>版 ${esc(manifest.version)}</p>${tableHtml(results)}`, 8000, segments);
} finally {
  await ctx.close().catch(() => {});
  try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); } catch { /* 一時フォルダは残ってもよい */ }
}

const summary = { at: new Date().toISOString(), version: manifest.version, waitSec, results };
writeFileSync(join(outDir, 'result.json'), JSON.stringify(summary, null, 2));
writeFileSync(join(outDir, 'result.md'),
  `# 実物デモ 兼 動作チェック(版 ${manifest.version})\n\n${new Date().toLocaleString('ja-JP')}\n\n${tableMd(results)}\n\n` +
  results.map((r) => `- ${r.label}: ${r.url || '(開けず)'}${r.how ? `(${r.how})` : ''}`).join('\n') + '\n');
const joinErr = joinVideos(segments, join(outDir, 'demo-check.mp4'));
console.log(`\n${tableMd(results)}\n`);
console.log(joinErr ? `動画: ${joinErr}` : `動画: ${join(outDir, 'demo-check.mp4')}`);
console.log(`結果: ${join(outDir, 'result.md')}`);
const bad = results.some((r) => r.checks.some((c) => c.mark === '×'));
process.exit(bad ? 1 : 0);
