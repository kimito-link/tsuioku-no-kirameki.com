/**
 * pickup-size-check.mjs — PICK UP の大きさを、本物のページで確かめる計器(見るだけ)。
 *
 * Issue 2455。対象は下の ORDER。会場を開いて PICK UP を出し、次の4つを ○ × — にする。
 *   箱が窓に収まる … 尻尾(20px)まで窓の中で、横にもあふれない
 *   1段ずつ         … A＋ を2回、A− を1回。各回が1段(約1.25倍。tests/e2e/venue-pickup-any-window.spec.js と同じ幅)
 *   最大のあと戻す   … 「最大」のあと「戻す」。本編映像(480px以上)の幅を超えない
 *   別ウィンドウ     … 「↗」で pickup.html が開き、PICK UP の枠が出る
 * — は放送やコメントが無く、その確認ができなかったとき。理由を付ける。
 * コメントの本文・名前・ID は、画面にもファイルにも残さない。
 *
 * ページは1つずつ。次を開く前に間隔を空ける。× があっても終了コードは 0。
 * ブラウザや拡張が起動できなければ 1。
 *
 * 使い方:
 *   npm run build
 *   node scripts/pickup-size-check.mjs
 *   node scripts/pickup-size-check.mjs --only kick-live --gap 12
 *
 * 結果: .artifacts/pickup-size/result.md
 * 段の倍率と本編映像の下限は src/lib/venuePickupBanner.js の VENUE_PICKUP_SCALE_STEP / VENUE_PICKUP_MAIN_VIDEO_MIN_PX。
 */
import { chromium } from 'playwright';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { TARGETS } from './demo-check-targets.mjs';
import { browserWindow } from './lib/browser-window.mjs';
import { agreeToRecordingForCheck, discoverTarget } from './lib/discover-target.mjs';
import { VENUE_PICKUP_MAIN_VIDEO_MIN_PX, VENUE_PICKUP_SCALE_STEP } from '../src/lib/venuePickupBanner.js';

const ORDER = [
  'kick-live', 'whowatch-live', 'showroom-live', 'mixch-live', 'tiktok-live',
  'twitcasting-live', 'abema-live', 'twitch-video', 'kick-video', 'twitcasting-video',
];
const CHECKS = ['箱が窓に収まる', '1段ずつ', '最大のあと戻す', '別ウィンドウ'];
/** 1段(1.25)に対する許容。e2e は 1.35 までを1段としている。 */
const STEP_HI = VENUE_PICKUP_SCALE_STEP + 0.1;
const VIDEO_INSET = 24;
const TAIL_PX = 20;
const SCALE_KEY = 'nls_venue_pickup_scale_v1';
const WIDE_KEY = 'nls_venue_pickup_wide_v1';
const POS_KEY = 'nls_venue_pickup_pos_v1';

const argv = process.argv.slice(2);
const arg = (name, dflt) => {
  const i = argv.indexOf(`--${name}`);
  return i > -1 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : dflt;
};
const argAll = (name) => argv.flatMap((a, i) => (a === `--${name}` && argv[i + 1] ? [argv[i + 1]] : []));
const extDir = resolve(arg('ext', 'extension'));
const warmMs = (Number(arg('warm', '18')) || 18) * 1000;
const buttonMs = (Number(arg('button', '75')) || 75) * 1000;
const pickupMs = (Number(arg('pickup', '45')) || 45) * 1000;
const gapMs = (Number(arg('gap', '12')) || 12) * 1000;
const only = (arg('only', '') || '').split(',').map((s) => s.trim()).filter(Boolean);
const urlOverrides = Object.fromEntries(argAll('url').map((s) => [s.slice(0, s.indexOf('=')), s.slice(s.indexOf('=') + 1)]));
const [viewW, viewH] = arg('viewport', '1600x900').split('x').map(Number);
const outFile = resolve(arg('out', join('.artifacts', 'pickup-size', 'result.md')));
const byId = new Map(TARGETS.map((t) => [t.id, t]));

if (argv.includes('--list')) {
  for (const id of ORDER) console.log(`${id}\t${byId.get(id)?.label || '(一覧に無い)'}`);
  process.exit(0);
}

const missing = ORDER.filter((id) => !byId.has(id));
if (missing.length) {
  console.error(`対象が demo-check-targets.mjs に無い: ${missing.join(', ')}`);
  process.exit(1);
}
if (!existsSync(join(extDir, 'manifest.json')) || !existsSync(join(extDir, 'dist', 'content.js'))) {
  console.error('extension を読めない。先に npm run build');
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(join(extDir, 'manifest.json'), 'utf8'));
const targets = ORDER.filter((id) => !only.length || only.includes(id)).map((id) => byId.get(id));
/** @type {Map<string, string>} */
const foundUrls = new Map();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const traceFile = resolve('..', '..', '..', '_scratch', 'tsuioku-no-kirameki-dispatch', 'pickup-size', 'run.log');
mkdirSync(resolve(traceFile, '..'), { recursive: true });
writeFileSync(traceFile, '');
const say = (s) => {
  writeSync(1, `${s}\n`);
  appendFileSync(traceFile, `${s}\n`);
};

/** 本文・名前・URL を残さない。 */
function safe(s) {
  return String(s ?? '')
    .replace(/https?:\/\/[^\s)]+/gi, 'ページ')
    .replace(/[@][\w.]{2,}/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

const round = (v) => (Number.isFinite(v) ? Math.round(v * 10) / 10 : null);

/** 枠の寸法だけ。文字も名前も返さない。 */
function measure(page) {
  return page.evaluate(({ minVideo, tail }) => {
    const root = document.querySelector('.nlsb-pickup');
    if (!root) return null;
    const body = root.querySelector('.nlsb-pickup__body');
    const r = root.getBoundingClientRect();
    const font = body ? parseFloat(getComputedStyle(body).fontSize) : 0;
    const videos = [...document.querySelectorAll('video')]
      .map((v) => v.getBoundingClientRect())
      .filter((box) => box.width > 0 && box.bottom > 0)
      .sort((a, b) => b.width * b.height - a.width * a.height);
    const big = videos[0];
    const video = big && big.width >= minVideo && big.height >= 120
      ? { width: big.width, height: big.height, left: big.left, right: big.right }
      : null;
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const labels = [...root.querySelectorAll('.nlsb-pickup__size button')].map((b) => b.textContent || '');
    return {
      font, width: r.width, height: r.height, left: r.left, right: r.right, top: r.top, bottom: r.bottom,
      vw, vh,
      overflowX: root.scrollWidth - root.clientWidth,
      fits: r.width > 8 && r.left >= -1 && r.top >= -1 && r.right <= vw + 1 && r.bottom + tail <= vh + 1 && root.scrollWidth <= root.clientWidth + 1,
      shown: !root.hasAttribute('data-empty') && r.width > 8 && r.height > 8 && ((body?.textContent) || '').trim().length > 0,
      maxLabel: labels.find((t) => t === '最大' || t === '戻す') || '',
      video,
    };
  }, { minVideo: VENUE_PICKUP_MAIN_VIDEO_MIN_PX, tail: TAIL_PX }).catch(() => null);
}

function grewOne(prev, now) {
  if (!prev || !now) return false;
  const fontGrew = now.font > prev.font + 0.5;
  const widthGrew = now.width > prev.width + 1;
  if (now.font > prev.font * STEP_HI + 0.05 || now.width > prev.width * STEP_HI + 2) return false;
  if (now.font < prev.font - 0.4 || now.width < prev.width - 2) return false;
  return fontGrew || widthGrew;
}

function shrankOne(prev, now) {
  if (!prev || !now) return false;
  const fontDown = now.font < prev.font - 0.4;
  const widthDown = now.width < prev.width - 1;
  if ((fontDown && now.font < prev.font / STEP_HI - 0.2) || (widthDown && now.width < prev.width / STEP_HI - 2)) return false;
  if (now.font > prev.font + 0.4 || now.width > prev.width + 2) return false;
  return fontDown || widthDown;
}

/** @param {'A＋'|'A−'|'最大'|'戻す'|'↗'} label */
async function press(page, label) {
  const before = await measure(page);
  const hit = await page.evaluate((want) => {
    const root = document.querySelector('.nlsb-pickup');
    const btn = [...(root?.querySelectorAll('.nlsb-pickup__size button') || [])].find((b) => b.textContent === want);
    if (!btn) return { state: 'missing' };
    if (btn.disabled) return { state: 'disabled' };
    const box = btn.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const el = document.elementFromPoint(x, y);
    if (el && (el === btn || btn.contains(el))) return { state: 'point', x, y };
    btn.click();
    return { state: 'js' };
  }, label).catch(() => ({ state: 'missing' }));
  if (hit.state === 'missing') return { ok: false, why: `${label}が無い`, before, after: before };
  if (hit.state === 'disabled') return { ok: false, why: `${label}が押せない`, before, after: before };
  if (hit.state === 'point') await page.mouse.click(hit.x, hit.y);
  await page.waitForTimeout(400);
  const after = await measure(page);
  return { ok: true, why: '', before, after };
}

async function resetPickupMemory(ctx) {
  const sw = ctx.serviceWorkers()[0];
  if (!sw) return false;
  return sw.evaluate(async (keys) => {
    await chrome.storage.local.remove(keys);
    return true;
  }, [SCALE_KEY, WIDE_KEY, POS_KEY]).catch(() => false);
}

async function passGate(page) {
  for (const name of ['Start Watching', '視聴を開始', 'I am 18+', "I'm 18+", '18歳以上です']) {
    const button = page.getByRole('button', { name, exact: true });
    if (await button.count().catch(() => 0)) {
      await button.first().click({ timeout: 2000 }).catch(() => {});
      await page.waitForTimeout(800);
    }
  }
  await page.evaluate(() => {
    for (const v of document.querySelectorAll('video')) {
      v.muted = true;
      if (v.paused) v.play()?.catch(() => {});
    }
  }).catch(() => {});
}

async function openVenue(page) {
  const toggle = page.locator('.nlsb-toggle').first();
  const start = Date.now();
  while (!(await toggle.count()) && Date.now() - start < buttonMs) await page.waitForTimeout(1000);
  if (!(await toggle.count())) return '会場ボタンが出ない';
  await toggle.click({ timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(1500);
  let open = await page.evaluate(() => document.documentElement.classList.contains('nlsb-venue-open')).catch(() => false);
  if (!open) {
    await toggle.evaluate((el) => el.click()).catch(() => {});
    await page.waitForTimeout(2000);
    open = await page.evaluate(() => document.documentElement.classList.contains('nlsb-venue-open')).catch(() => false);
  }
  return open ? '' : '会場が開かない';
}

function blank(mark, detail) {
  return Object.fromEntries(CHECKS.map((name) => [name, { mark, detail }]));
}

function boxDetail(m) {
  if (!m) return '枠が無い';
  return `枠 ${Math.round(m.width)}x${Math.round(m.height)} / 窓 ${m.vw}x${m.vh}${m.fits ? '' : ` はみ出し ${Math.round(m.overflowX)}px`}`;
}

async function checkSteps(page) {
  const sizes = [];
  let current = await measure(page);
  sizes.push(current);
  const notes = [];
  for (const [label, nth, down] of [['A＋', '1回目', false], ['A＋', '2回目', false], ['A−', '1回目', true]]) {
    const pressed = await press(page, label);
    if (!pressed.ok) {
      notes.push(`${label}の${nth}: ${pressed.why}`);
      continue;
    }
    const step = down ? shrankOne(pressed.before, pressed.after) : grewOne(pressed.before, pressed.after);
    if (!step) notes.push(`${label}の${nth}が1段でない(${round(pressed.before?.font)}→${round(pressed.after?.font)}px / 幅 ${round(pressed.before?.width)}→${round(pressed.after?.width)})`);
    current = pressed.after || current;
    sizes.push(current);
  }
  const chain = sizes.map((m) => round(m?.font)).join('→');
  return { mark: notes.length ? '×' : '○', detail: notes.length ? `${notes.join('。')}（${chain}）` : `文字 ${chain}px` };
}

function withinVideo(m) {
  if (!m?.video) return null;
  const widthOk = m.width <= m.video.width - VIDEO_INSET + 2;
  const sideOk = m.left >= m.video.left - 1 && m.right <= m.video.right + 1;
  return widthOk && sideOk;
}

async function checkRestore(page) {
  let now = await measure(page);
  if (now?.maxLabel === '戻す') {
    const back = await press(page, '戻す');
    if (!back.ok) return { mark: '×', detail: back.why };
    now = back.after;
  }
  const up = await press(page, '最大');
  if (!up.ok) return { mark: '×', detail: up.why };
  if (up.after?.maxLabel !== '戻す') return { mark: '×', detail: '最大にならない' };
  const down = await press(page, '戻す');
  if (!down.ok) return { mark: '×', detail: down.why };
  const after = down.after;
  if (!after) return { mark: '×', detail: '戻したあとに枠が無い' };
  if (after.maxLabel === '戻す') return { mark: '×', detail: '戻すでいつもの大きさにならない' };
  if (!after.video) return { mark: '—', detail: '本編の映像が無い' };
  const ok = withinVideo(after);
  return { mark: ok ? '○' : '×', detail: `枠 ${Math.round(after.width)}px / 映像 ${Math.round(after.video.width)}px` };
}

async function checkWindow(ctx, page) {
  const known = new Set(ctx.pages());
  const pressed = await press(page, '↗');
  if (!pressed.ok) return { mark: '×', detail: pressed.why };
  let popup = null;
  for (let i = 0; i < 24; i += 1) {
    popup = ctx.pages().find((p) => p !== page && p.url().includes('/pickup.html') && !known.has(p))
      || ctx.pages().find((p) => p !== page && p.url().includes('/pickup.html'));
    if (popup) break;
    await page.waitForTimeout(500);
  }
  if (!popup) return { mark: '×', detail: '別ウィンドウが開かない' };
  let seen = { has: false, empty: true, hasWords: false, w: 0 };
  for (let i = 0; i < 16; i += 1) {
    seen = await popup.evaluate(() => {
      const root = document.querySelector('.nlsb-pickup');
      const body = root?.querySelector('.nlsb-pickup__body');
      return {
        has: !!root,
        empty: !root || root.hasAttribute('data-empty'),
        hasWords: ((body?.textContent) || '').trim().length > 0,
        w: root ? root.getBoundingClientRect().width : 0,
      };
    }).catch(() => seen);
    if (seen.has && !seen.empty && seen.hasWords && seen.w > 8) break;
    await page.waitForTimeout(500);
  }
  await popup.close().catch(() => {});
  if (seen.has && !seen.empty && seen.hasWords && seen.w > 8) return { mark: '○', detail: '別ウィンドウに枠が出た' };
  return { mark: '×', detail: seen.has ? '別ウィンドウが空' : '別ウィンドウに枠が無い' };
}

async function ensureLiveUrl(ctx, t) {
  if (!t.fromLive || foundUrls.has(t.fromLive)) return;
  const live = byId.get(t.fromLive);
  if (!live) return;
  say(`  先に ${live.label} の一覧だけ選ぶ`);
  await discoverTarget(ctx, live, { urlOverrides, foundUrls });
  await sleep(gapMs);
}

async function runTarget(ctx, t) {
  await ensureLiveUrl(ctx, t);
  const found = await discoverTarget(ctx, t, { urlOverrides, foundUrls });
  if (!found.url) {
    return { id: t.id, label: t.label, how: safe(found.how), checks: blank('—', safe(found.how) || '放送が見つからない') };
  }
  await resetPickupMemory(ctx);
  const page = await ctx.newPage();
  try {
    await page.goto(found.url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await passGate(page);
    await page.waitForTimeout(warmMs);
    await passGate(page);
    const venueWhy = await openVenue(page);
    if (venueWhy) return { id: t.id, label: t.label, how: safe(found.how), checks: blank('×', venueWhy) };
    await passGate(page);
    const start = Date.now();
    let shown = await measure(page);
    while ((!shown || !shown.shown) && Date.now() - start < pickupMs) {
      await page.waitForTimeout(2000);
      shown = await measure(page);
    }
    if (!shown?.shown) {
      return { id: t.id, label: t.label, how: safe(found.how), checks: blank('—', 'コメントが来なかった') };
    }
    const checks = blank('—', '');
    checks['箱が窓に収まる'] = { mark: shown.fits ? '○' : '×', detail: boxDetail(shown) };
    checks['1段ずつ'] = await checkSteps(page);
    checks['最大のあと戻す'] = await checkRestore(page);
    checks['別ウィンドウ'] = await checkWindow(ctx, page);
    return { id: t.id, label: t.label, how: safe(found.how), checks };
  } catch (e) {
    return { id: t.id, label: t.label, how: safe(found.how), checks: blank('×', `ページを見ている途中で止まった: ${safe(e.message || e)}`) };
  } finally {
    await page.close().catch(() => {});
  }
}

function tableMd(results) {
  const head = `| サービス | ${CHECKS.join(' | ')} |`;
  const rule = `|---|${CHECKS.map(() => '---').join('|')}|`;
  const rows = results.map((r) => `| ${r.label} | ${CHECKS.map((name) => r.checks[name].mark).join(' | ')} |`);
  return [head, rule, ...rows].join('\n');
}

function reportMd(results, note) {
  const when = new Date().toLocaleString('ja-JP');
  const lines = results.map((r) => {
    const bits = CHECKS.filter((name) => r.checks[name].detail).map((name) => `- ${r.checks[name].mark} ${name}: ${safe(r.checks[name].detail)}`);
    return `### ${r.label}\n${bits.join('\n') || '- 記録なし'}`;
  });
  return `# PICK UP の大きさ(実ページ・版 ${manifest.version})\n\n${when}\n\n${note || ''}${tableMd(results)}\n\n${lines.join('\n\n')}\n`;
}

function writeReport(results, note) {
  mkdirSync(resolve(outFile, '..'), { recursive: true });
  writeFileSync(outFile, reportMd(results, note));
}

const profileRoot = resolve(arg('profile', join('..', '..', '..', '_scratch', 'tsuioku-no-kirameki-dispatch', 'pickup-size')));
mkdirSync(profileRoot, { recursive: true });
const profile = mkdtempSync(join(profileRoot, 'run-'));
const results = [];
let toolError = '';

try {
  const probe = await chromium.launch({ ...browserWindow() });
  const userAgent = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${probe.version()} Safari/537.36`;
  await probe.close();
  const ctx = await chromium.launchPersistentContext(profile, {
    userAgent,
    ...browserWindow(),
    viewport: { width: viewW, height: viewH },
    locale: 'ja-JP',
    args: [
      `--disable-extensions-except=${extDir}`,
      `--load-extension=${extDir}`,
      '--disable-features=DisableLoadExtensionCommandLineSwitch',
      '--autoplay-policy=no-user-gesture-required',
      '--no-first-run',
      '--no-default-browser-check',
    ],
  });
  try {
    await agreeToRecordingForCheck(ctx);
    for (let i = 0; i < targets.length; i += 1) {
      const t = targets[i];
      if (i) await sleep(gapMs);
      say(`[${i + 1}/${targets.length}] ${t.label}`);
      const row = await runTarget(ctx, t);
      for (const name of CHECKS) say(`  ${row.checks[name].mark} ${name} ${safe(row.checks[name].detail)}`);
      results.push(row);
      writeReport(results);
    }
  } finally {
    await ctx.close().catch(() => {});
  }
} catch (e) {
  toolError = safe(e && e.message ? e.message : e) || 'ブラウザを起動できない';
  say(`道具が動かない: ${toolError}`);
} finally {
  try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 }); } catch { /* 残ってもよい */ }
}

writeReport(results, toolError ? `道具が動かなかった: ${toolError}\n\n` : '');
say(`結果: ${outFile}`);
if (toolError && results.length === 0) process.exit(1);
if (!targets.length) process.exit(1);
process.exit(0);
