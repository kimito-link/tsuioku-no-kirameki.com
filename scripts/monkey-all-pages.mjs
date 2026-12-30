// 拡張の全画面 × 全サービスを、意地悪な記録(長い名前・絵文字・HTML・空・巨大な本文)を入れてでたらめに操作し、壊れないかを見る計器(2026-12-23)。
//
// 本物の配信サイトへは出ない(配信ページは手元の空ページに差し替え・外への通信は全部止める)。コメントの送信もしない。
//
// 使い方(クラウドは画面が無いので xvfb-run を付ける):
//   npm run build && xvfb-run -a node scripts/monkey-all-pages.mjs
//   MONKEY_ONLY=yt-comeview MONKEY_SEEDS=1,2 MONKEY_STEPS=120 xvfb-run -a node scripts/monkey-all-pages.mjs
// 主な環境変数: EXT_DIR(既定 extension)・MONKEY_STEPS(1画面の操作数・既定 60)・MONKEY_SEEDS(既定 1)・MONKEY_ONLY(画面名の一部)・
//   CPU_THROTTLE(既定 1)・MONKEY_JOBS(同時に動かす画面数・既定 3)・MONKEY_OUT(既定 .artifacts/monkey)・MONKEY_TRACE=1(1手ごとに出す)
// 同じ手順をもう一度: 操作は1手ずつ .artifacts/monkey/<画面>-s<種>.steps.json に残る。
//   MONKEY_REPLAY=.artifacts/monkey/<画面>-s1.steps.json xvfb-run -a node scripts/monkey-all-pages.mjs
//   (種だけだと、流れてくるコメントで押せる物の並びが変わり、違う物を押すことがある。残した手順は押した物を名指しする)
// 赤にするもの: 例外・拡張のコンソールエラー・記録の HTML が動いた・画面が真っ白・見える文字の undefined/NaN/[object Object]/切れた絵文字・
//   ニコ生以外の画面に出た内部の番号・横スクロール・押しても1分返事が無い・記録 ON の間に流したコメントが記録に無い。終了コード 0=問題なし 1=あり
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { computePseudoLvForVideoId } from '../src/lib/youtube/ytPseudoLv.js';
import { browserWindow } from './lib/browser-window.mjs';

const extDir = resolve(process.env.EXT_DIR || 'extension');
const steps = Number(process.env.MONKEY_STEPS || 60);
const seeds = String(process.env.MONKEY_SEEDS || '1').split(',').map(Number);
const only = process.env.MONKEY_ONLY || '';
const jobs = Number(process.env.MONKEY_JOBS || 3);
const replay = process.env.MONKEY_REPLAY ? JSON.parse(readFileSync(process.env.MONKEY_REPLAY, 'utf8')) : null;
const throttle = Number(process.env.CPU_THROTTLE || 1);
const outDir = resolve(process.env.MONKEY_OUT || '.artifacts/monkey');
mkdirSync(outDir, { recursive: true });
const SHELL = readFileSync(new URL('../tests/e2e/fixtures/platforms/synthetic-shell.html', import.meta.url), 'utf8');
const WATCH = readFileSync(new URL('../tests/e2e/fixtures/watch/lv888888888/index.html', import.meta.url), 'utf8');
const LV = 'lv888888888';

const PLATFORMS = [
  ['youtube', 'abcdEFGH123', 'https://www.youtube.com/live/abcdEFGH123', (n) => `UCtestperson000000000${String(n).padStart(3, '0')}`],
  ['twitch', 'tw.testchan.41234567890', 'https://www.twitch.tv/testchan', (n) => `tw:@fan${n}`],
  ['kick', 'kk.testkick.9001', 'https://kick.com/testkick', (n) => `kk:@fan${n}`],
  ['tiktok', 'tt.some.user.7571234567890123456', 'https://www.tiktok.com/@some.user/live', (n) => `tt:@fan${n}`],
  ['whowatch', 'ww.24680.42', 'https://whowatch.tv/viewer/24680', (n) => `ww:w:fan${n}`],
  ['showroom', 'sr.test_room.98765', 'https://www.showroom-live.com/r/test_room', (n) => `sr:${7000 + n}`],
  ['mixch', 'mx.1234567.888001', 'https://mixch.tv/u/1234567/live', (n) => `mx:${8000 + n}`],
  ['twitcasting', 'tc.c:hostuser.842841215', 'https://twitcasting.tv/c:hostuser', (n) => `tc:c:fan${n}`],
  ['abema', 'ab.n-abema-news.slot1', 'https://abema.tv/now-on-air/abema-news', (n) => `ab:${4000 + n}`],
];

const NAMES = ['ふつうの人', '<img src=x onerror="window.__xss=1">', '👨‍👩‍👧‍👦家族絵文字🏳️‍🌈', 'とてもとても長い名前'.repeat(12), 'مرحبا بالعالم', '名前"\'&<>`${1}', 'Ｚａｌｇｏ\u0337\u0338\u0321\u0322', 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', '　', 'constructor', '__proto__'];
const TEXTS = ['こんばんは', '<script>window.__xss=1</script><b>太字</b>', '888888888888888888888888888888', 'わ'.repeat(3000), '🎉'.repeat(99), 'https://example.com/?a=1&b=<svg/onload=window.__xss=1>', '改行\n\nあり\tタブ', 'ゲーム楽しい', '=1+1', 'ゲームうまい', '下手くそ やめろ', 'NaN', 'x'];

/** 同じ種なら同じ操作 */
function rng(seed) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), t | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

const nicoRows = (count = 150) => Array.from({ length: count }, (_, i) => ({
  id: `c${i}`, commentNo: String(i + 1), no: i + 1, liveId: LV, capturedAt: Date.now() - (150 - i) * 900,
  text: TEXTS[i % TEXTS.length], nickname: i % 5 === 4 ? '' : NAMES[i % NAMES.length],
  userId: i % 5 === 4 ? `a:AbCdEfGh${1000 + (i % 15)}` : String(10000000 + (i % 33)),
}));
const ytItems = (svc, person, from, count) => Array.from({ length: count }, (_, j) => {
  const i = from + j;
  const gift = i % 11 === 10;
  return {
    id: `${svc}-${i}`, channelId: person(i % 33), name: NAMES[i % NAMES.length], text: gift ? '' : TEXTS[i % TEXTS.length], iconUrl: '', badges: [], ts: '',
    kind: gift ? 'superchat' : 'text', amount: gift ? [500, 0, 1e9][i % 3] : 0, currency: gift ? 'JPY' : '', ...(gift ? { amountText: '￥500' } : {}), postedAtMs: Date.now() - (from + count - i) * 700,
  };
});

/** 拡張の画面の中で動く: 記録の箱にあるコメントの番号を全部読む */
const readRecorded = async (key) => {
  const nico = key.startsWith('lv');
  const name = nico ? 'nls_comment_db_v1' : 'yt_kirameki_db';
  const out = [];
  if (nico) {
    const index = (await chrome.storage.local.get(`nls_cchunk_index_${key}`))[`nls_cchunk_index_${key}`];
    const bag = await chrome.storage.local.get([`nls_comments_${key}`, `nls_ctail_${key}`, ...(index?.seqs || []).map((n) => `nls_cchunk_${key}_${n}`)]);
    out.push(...Object.values(bag).flat());
  }
  if ((await indexedDB.databases()).some((d) => d.name === name)) {
    const db = await new Promise((res, rej) => { const q = indexedDB.open(name); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
    const rows = await new Promise((res, rej) => { const q = db.transaction('comments').objectStore('comments').index(nico ? 'byLive' : 'by_videoId').getAll(key); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
    db.close();
    out.push(...rows);
  }
  return out.map((row) => String(nico ? row.commentNo : row.id));
};

/** 画面1つ分の健康を、利用者に見えるものだけで見る(試験用の記録そのものに入れた語は数えない) */
const healthOf = (foreign) => {
  const problems = [];
  if (window.__xss) problems.push('記録に入れた HTML が動いた');
  const visible = (el) => !!el && el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true });
  const seen = new Set();
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let chars = 0;
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const s = (n.nodeValue || '').trim();
    const p = n.parentElement;
    if (!s || !p || ['SCRIPT', 'STYLE', 'TEXTAREA', 'PRE', 'CODE'].includes(p.tagName) || !visible(p)) continue;
    chars += s.length;
    const bad = /\bundefined\b|\[object |\bNaN\s*(?:件|人|%|pt|円|分|秒|回|位)|Infinity|\bnull\b|\uFFFD|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]|Invalid Date/.exec(s);
    if (bad) seen.add(`変な文字「${s.slice(Math.max(0, bad.index - 20), bad.index + 30)}」(${p.tagName.toLowerCase()}.${String(p.className).slice(0, 50)})`);
    if (foreign && /lv9\d{11}/.test(s)) seen.add(`内部の番号が見える「${s.slice(0, 60)}」(${p.tagName.toLowerCase()}.${String(p.className).slice(0, 50)})`);
  }
  problems.push(...seen);
  if (window === window.top && chars < 5 && !document.querySelector('iframe')) problems.push('画面が空');
  const over = document.documentElement.scrollWidth - document.documentElement.clientWidth;
  if (location.protocol === 'chrome-extension:' && over > 2) problems.push(`横に ${over}px はみ出す`);
  return problems;
};

const ALLOW = [/nicolive-share-keys\.json/, /sound\/custom\/manifest\.json/, /:50(?:021|999)\b/, /ERR_FAILED|ERR_BLOCKED|ERR_INTERNET|ERR_NAME_NOT_RESOLVED|WebSocket connection to 'wss:|Failed to load resource/];

async function open() {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium', ...browserWindow(), viewport: { width: 1100, height: 800 }, reducedMotion: 'no-preference',
    args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`, '--no-first-run', '--mute-audio', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  });
  await context.route(/^https?:\/\//, (route) => {
    const u = route.request().url();
    if (route.request().resourceType() !== 'document') return route.abort();
    if (u.startsWith(`https://live.nicovideo.jp/watch/${LV}`)) return route.fulfill({ contentType: 'text/html', body: WATCH });
    if (PLATFORMS.some((p) => u.startsWith(p[2]))) return route.fulfill({ contentType: 'text/html', body: SHELL });
    return route.fulfill({ contentType: 'text/html', body: '<title>stub</title>よそのページ(計器の代わり)' });
  });
  // 画面が続けて止まった長さ(50ms 以上)の最長を画面ごとに残す
  await context.addInitScript(() => {
    window.__longest = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__longest = Math.max(window.__longest, e.duration); }).observe({ type: 'longtask', buffered: true });
  });
  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker', { timeout: 60_000 }));
  for (let i = 0; i < 50 && !(await sw.evaluate(() => !!chrome.storage?.local).catch(() => false)); i += 1) await new Promise((r) => setTimeout(r, 100));
  return { context, sw, id: new URL(sw.url()).hostname };
}

/** ページの中で動く: 押せる物を選ぶ(x は乱数2つ)か、残した手順(sel)の物を操作する */
const touch = ({ x, sel, label }) => {
  const els = [...document.querySelectorAll('button,summary,a[href],input,select,textarea,[role=button],[role=tab],[tabindex="0"],label,.nl-story-userlane-cell,.nlsb-seat,.nl-tl-row')]
    .filter((e) => e.checkVisibility?.({ visibilityProperty: true }) && !e.disabled);
  const labelOf = (e) => `${e.tagName} ${(e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 24)}`;
  // 残した手順は、同じ文字の物を先に探す(一覧は新着で並びがずれる)。無ければ同じ場所の物
  const at = sel ? document.querySelector(sel) : null;
  const el = !sel ? els[Math.floor(x[0] * els.length)] : at && labelOf(at) === label ? at : els.find((e) => labelOf(e) === label) || at;
  if (!el) return { what: sel ? `見つからない ${sel}` : '押す物なし' };
  let path = '';
  for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
    if (e.id && document.querySelectorAll(`#${CSS.escape(e.id)}`).length === 1) { path = `#${CSS.escape(e.id)}${path}`; break; }
    path = `${e.parentElement ? ' > ' : ''}${e.tagName.toLowerCase()}:nth-child(${[...(e.parentElement?.children || [e])].indexOf(e) + 1})${path}`;
  }
  const step = { sel: path.replace(/^ > /, ''), x, label: labelOf(el) };
  const name = `${el.tagName.toLowerCase()}#${el.id}.${String(el.className?.baseVal ?? el.className).slice(0, 40)}「${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 24)}」`;
  const put = (v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
  if (el.matches('input[type=file]')) return { ...step, what: `飛ばす ${name}` };
  if (el.matches('select')) { el.selectedIndex = Math.floor(x[1] * el.options.length); el.dispatchEvent(new Event('change', { bubbles: true })); return { ...step, what: `選ぶ ${name}` }; }
  if (el.matches('input[type=range],input[type=number]')) { put([el.min || '0', el.max || '9999', '-1', ''][Math.floor(x[1] * 4)]); return { ...step, what: `値 ${name}` }; }
  if (el.matches('textarea,input:not([type=checkbox]):not([type=radio]):not([type=button])')) { put(['', 'あ'.repeat(500), '<b>x</b>', '🎉'][Math.floor(x[1] * 4)]); return { ...step, what: `書く ${name}` }; }
  el.click();
  if (x[1] > 0.9) el.click(); // ときどき続けて2回押す
  return { ...step, what: `押す ${name}` };
};

const KEYS = ['Escape', 'Tab', 'ArrowDown', 'ArrowUp', 'Home', 'End', 'PageDown', 'Enter'];
const SIZES = [[320, 640], [420, 900], [900, 700], [1100, 800], [1920, 1080]];
/** 次の1手を乱数で決める */
function choose(r) {
  const k = r();
  const at = [Math.round(r() * 1000), Math.round(r() * 700)];
  const x = [r(), r()];
  if (k < 0.58) return { kind: 'touch', inner: r() < 0.85, x };
  if (k < 0.62) return { kind: 'mouse', at, right: x[0] < 0.3 };
  if (k < 0.71) return { kind: 'wheel', at, dy: Math.round((x[0] - 0.4) * 2400) };
  if (k < 0.79) return { kind: 'key', key: KEYS[Math.floor(x[0] * KEYS.length)] };
  if (k < 0.87) return { kind: 'size', size: SIZES[Math.floor(x[0] * SIZES.length)] };
  if (k < 0.93) return { kind: 'drag', at };
  if (k < 0.95) return { kind: 'reload' };
  return { kind: 'wait' };
}

/** 1手を実行する。戻り値は、もう一度同じ物を操作できる形の手順(what=人が読む説明) */
async function perform(page, frame, s) {
  if (s.kind === 'touch') return { ...s, ...(await (s.inner && frame ? frame : page).evaluate(touch, { x: s.x, sel: s.sel, label: s.label })) };
  if (s.kind === 'mouse') { await page.mouse.click(...s.at, { button: s.right ? 'right' : 'left' }); return { ...s, what: `${s.right ? '右' : ''}クリック ${s.at}` }; }
  if (s.kind === 'wheel') { await page.mouse.move(...s.at); await page.mouse.wheel(0, s.dy); return { ...s, what: `ホイール ${s.dy}` }; }
  if (s.kind === 'key') { await page.keyboard.press(s.key); return { ...s, what: `キー ${s.key}` }; }
  if (s.kind === 'size') { await page.setViewportSize({ width: s.size[0], height: s.size[1] }); return { ...s, what: `窓 ${s.size.join('x')}` }; }
  if (s.kind === 'drag') { await page.mouse.move(...s.at); await page.mouse.down(); await page.mouse.move(s.at[0] + 80, s.at[1] + 60, { steps: 4 }); await page.mouse.up(); return { ...s, what: `ドラッグ ${s.at}` }; }
  if (s.kind === 'reload') { await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(800); return { ...s, what: '再読み込み' }; }
  await page.waitForTimeout(400);
  return { ...s, what: '待つ' };
}

const SCREENS = [
  ['nico popup', (id) => `chrome-extension://${id}/popup.html`, null],
  ['nico sidepanel', (id) => `chrome-extension://${id}/sidepanel.html`, null],
  ['nico venue-window', (id) => `chrome-extension://${id}/venue.html?lv=${LV}`, null],
  ['nico comeview', (id) => `chrome-extension://${id}/comeview.html?lv=${LV}`, null],
  ['nico marketing', (id) => `chrome-extension://${id}/marketing-export.html?lv=${LV}`, null],
  ['nico venue-inline', () => `https://live.nicovideo.jp/watch/${LV}`, null],
  // 会場・横の欄・コメビュを開いたまま、行き来して操作する
  ['nico all-open', (id) => [`https://live.nicovideo.jp/watch/${LV}`, `chrome-extension://${id}/sidepanel.html`, `chrome-extension://${id}/comeview.html?lv=${LV}`, `chrome-extension://${id}/venue.html?lv=${LV}`], null],
  ['status', (id) => `chrome-extension://${id}/status.html`, null],
  ['pickup-window', (id) => `chrome-extension://${id}/pickup.html`, null],
  ['live-view', (id) => `chrome-extension://${id}/live-view.html`, null],
  ['welcome', (id) => `chrome-extension://${id}/welcome.html`, null],
  ['voice-guide', (id) => `chrome-extension://${id}/voice-native-guide.html`, null],
  ...PLATFORMS.flatMap((p) => {
    const lv = computePseudoLvForVideoId(p[1]);
    return [
      [`${p[0]} yt-sidepanel`, (id) => `chrome-extension://${id}/yt-sidepanel.html`, p],
      [`${p[0]} yt-comeview`, (id) => `chrome-extension://${id}/yt-comeview.html`, p],
      [`${p[0]} yt-venue-window`, (id) => `chrome-extension://${id}/yt-venue.html?lv=${lv}`, p],
      [`${p[0]} yt-marketing`, (id) => `chrome-extension://${id}/yt-marketing-export.html?lv=${lv}`, p],
      [`${p[0]} venue-inline`, () => p[2], p],
      [`${p[0]} all-open`, (id) => [p[2], `chrome-extension://${id}/yt-sidepanel.html`, `chrome-extension://${id}/yt-comeview.html`, `chrome-extension://${id}/yt-venue.html?lv=${lv}`], p],
    ];
  }),
].filter((s) => (replay ? s[0] === replay.name : !only || only.split(',').some((o) => s[0].includes(o))));

const results = [];
async function runScreen([name, urlOf, plat], seed) {
  const problems = new Map();
  // 件数だけ違う同じ文は1つにまとめる
  const kinds = new Set();
  const add = (m, trail) => { const kind = m.replace(/\d+(?=\s*(?:件|人|px))/g, '#'); if (!kinds.has(kind)) { kinds.add(kind); problems.set(m, trail ? [...trail] : []); } };
  const { context, sw, id } = await open();
  const trail = [];
  const done = [];
  const file = `${name.replace(/\W+/g, '-')}-s${seed}`;
  let slowest = { ms: 0, what: '' };
  let recorded = null;
  let freeze = 0;
  const urls = [urlOf(id)].flat();
  try {
    const watchPage = (p) => {
      p.on('pageerror', (e) => add(`例外: ${String(e.stack || e).slice(0, 300)}`, trail.slice(-6)));
      p.on('dialog', (d) => { trail.push(`ダイアログ「${d.message().slice(0, 40)}」`); d.dismiss().catch(() => {}); });
      p.on('console', (m) => {
        const t = `${m.text()} @${m.location().url || ''}`;
        if (m.type() === 'error' && !ALLOW.some((a) => a.test(t))) add(`コンソールエラー: ${t.slice(0, 300)}`, trail.slice(-6));
      });
    };
    const page = await context.newPage();
    watchPage(page);
    await sw.evaluate(async (o) => chrome.storage.local.set(o), {
      nls_recording_enabled: true, nls_inline_panel_autoshow_enabled: true, nls_last_watch_url: `https://live.nicovideo.jp/watch/${LV}`,
      [`nls_comments_${LV}`]: nicoRows().slice(0, -40), [`nls_ctail_${LV}`]: nicoRows().slice(-40),
      [`nls_gift_events_${LV}`]: Array.from({ length: 12 }, (_, i) => ({ userId: String(10000000 + i), nickname: NAMES[i % NAMES.length], itemId: 'g', itemName: 'かしわもち', point: [30, 0, 500000][i % 3], message: TEXTS[i % 3], capturedAt: Date.now() - i * 3000 })),
    });
    const helper = await context.newPage();
    await helper.goto(`chrome-extension://${id}/offscreen.html`).catch(() => {});
    const pages = [page];
    const away = (n) => pages[n].url().split('?')[0] !== urls[n].split('?')[0];
    /** 記録 ON の間に流した番号(終わりに、記録に全部あるかを見る) */
    const sent = new Set();
    const recordingOn = () => sw.evaluate(async (k) => (await chrome.storage.local.get(k))[k] !== false, plat ? 'ytm:nls_recording_enabled' : 'nls_recording_enabled').catch(() => false);
    const push = async (from, count) => {
      const before = await recordingOn();
      if (plat) await helper.evaluate(([k, items]) => chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId: k, items } }).catch(() => null), [plat[1], ytItems(plat[0], plat[3], from, count)]);
      else {
        // 配信ページの中から、page-intercept と同じ形で渡す(ニコ生の本物の記録経路)
        const rows = nicoRows(from + count).slice(from).map(({ commentNo, text, userId, nickname }) => ({ commentNo, text, userId, nickname }));
        await page.evaluate((rows) => window.postMessage({ type: 'NLS_INTERCEPT_CHAT_ROWS', rows, _token: document.documentElement.getAttribute('data-nls-page-token') || '' }, '*'), rows);
        await page.waitForTimeout(500);
      }
      if (!plat && away(0)) return; // 押したリンクで移る直前に流した分(ページが閉じるので数えない)
      if (before && (await recordingOn())) for (let i = from; i < from + count; i += 1) sent.add(i);
    };
    if (plat) {
      await sw.evaluate(async (o) => chrome.storage.local.set(o), { yt_last_stream_url: { url: plat[2], key: plat[1], at: Date.now() } });
      await push(0, 150);
    }
    for (const [n, url] of urls.entries()) {
      const p = n ? await context.newPage() : page;
      if (n) { watchPage(p); pages.push(p); }
      await p.bringToFront();
      await p.goto(url, { waitUntil: 'load' });
      if (throttle > 1) await (await context.newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: throttle });
      await p.waitForTimeout(2500 * Math.min(throttle, 2));
      if (/^https/.test(url)) {
        const t = p.locator('.nlsb-toggle').first();
        if (await t.waitFor({ timeout: 15_000 }).then(() => true, () => false)) { await t.click().catch(() => {}); await p.waitForTimeout(1500); } else add('会場ボタンが出ない');
      }
    }
    const check = async (when) => {
      for (const [n, p] of pages.entries()) {
        if (p.isClosed() || away(n)) continue; // よそへ移った直後(次の手で戻す)
        for (const f of p.frames()) {
          if (f !== p.mainFrame() && !f.url().startsWith('chrome-extension://')) continue;
          for (const m of await f.evaluate(healthOf, !!plat).catch(() => [])) add(pages.length > 1 ? `${n + 1}枚目: ${m}` : m, [when, ...trail.slice(-6)]);
          freeze = Math.max(freeze, Math.round(await f.evaluate(() => window.__longest || 0).catch(() => 0)));
        }
      }
    };
    await check('開いた直後');
    const shoot = async (when) => { for (const [n, p] of pages.entries()) if (!p.isClosed()) await p.screenshot({ path: join(outDir, `${file}-${n ? `${n + 1}-` : ''}${when}.jpg`), type: 'jpeg', quality: 60 }).catch(() => {}); };
    await shoot('open');
    const r = rng(seed * 7919);
    let now = 0;
    const live = plat || urls[0].startsWith('https');
    const total = replay ? replay.steps.length : steps;
    for (let i = 0; i < total; i += 1) {
      const next = replay ? replay.steps[i] : { ...choose(r), ...(pages.length > 1 ? { on: r() < 0.3 ? Math.floor(r() * pages.length) : now } : {}) };
      if ((next.on || 0) !== now) { now = next.on || 0; await pages[now].bringToFront(); }
      const target = pages[now];
      // 横の欄は中の枠(popup)を操作する
      const frame = target.frames().find((f) => /\/popup\.html|yt-popup/.test(f.url()) && f !== target.mainFrame());
      const t0 = Date.now();
      const step = await Promise.race([perform(target, frame, next).catch((e) => ({ ...next, what: `できず ${String(e.message || e).slice(0, 80)}` })), new Promise((res) => setTimeout(() => res({ ...next, what: '★返事なし' }), 60_000))]);
      const { what } = step;
      done.push(step);
      trail.push(what);
      if (process.env.MONKEY_TRACE) console.log(`${i + 1} [${now + 1}] ${what} | 記録 ${await recordingOn()} ${live ? new Set(await helper.evaluate(readRecorded, plat ? plat[1] : LV)).size : ''} 画面 ${(await Promise.all(target.frames().map((f) => f.locator('#count').textContent({ timeout: 200 }).catch(() => '')))).join('')}`);
      if (what === '★返事なし') { add('押したあと1分返事が無い', trail.slice(-6)); break; }
      await target.evaluate(() => 1).catch(() => {});
      const ms = Date.now() - t0;
      if (ms > slowest.ms && !/^(待つ|再読み込み)/.test(what)) slowest = { ms, what };
      for (const p of context.pages()) if (!pages.includes(p) && p !== helper) await p.close().catch(() => {});
      if (target.isClosed()) { trail.push('窓が閉じた'); break; }
      if (away(now)) { trail.push(`移動→戻す ${target.url().slice(0, 60)}`); await target.goto(urls[now], { waitUntil: 'load' }); await target.waitForTimeout(800); }
      if (live && i % 10 === 5) await push(200 + i * 12, 12).catch(() => {}); // 移動の途中なら流さない(抜けにも数えない)
      if (i % 12 === 11) await check(`${i + 1}手目`);
    }
    if (!page.isClosed()) {
      await page.waitForTimeout(1200);
      await check('終わり');
      if (live) {
        let missing = [];
        for (let i = 0; i < 20; i += 1) {
          const have = new Set(await helper.evaluate(readRecorded, plat ? plat[1] : LV));
          missing = [...sent].filter((n) => !have.has(plat ? `${plat[0]}-${n}` : String(n + 1)));
          if (!missing.length) break;
          await page.waitForTimeout(1000);
        }
        // 横の欄の「記録」の数が、記録の箱にある件数に追いつくか
        const total = new Set(await helper.evaluate(readRecorded, plat ? plat[1] : LV)).size;
        for (const [n, p] of pages.entries()) {
          if (p.isClosed() || away(n) || !/popup|sidepanel/.test(p.url())) continue;
          await p.bringToFront();
          let shown = '';
          for (let i = 0; i < 20 && Number(shown) !== total; i += 1) {
            await p.waitForTimeout(1000);
            shown = (await Promise.all(p.frames().map((f) => f.locator('#count:visible').textContent({ timeout: 500 }).catch(() => '')))).join('').replace(/\D/g, '');
          }
          if (shown && Number(shown) !== total) add(`横の欄の記録の数 ${shown || '空'} が、記録 ${total}件に合わない`, trail.slice(-6));
        }
        recorded = { sent: sent.size, missing: missing.length };
        if (missing.length) add(`記録の抜け ${missing.length}/${sent.size}件(${missing.slice(0, 8)})`, trail.slice(-6));
      }
      await shoot('end');
    }
  } catch (e) {
    add(`計器が止まった: ${String(e.message || e).slice(0, 200)}`, trail.slice(-6));
  }
  await context.close().catch(() => {});
  writeFileSync(join(outDir, `${file}.steps.json`), JSON.stringify({ name, seed, steps: done }));
  results.push({ name, seed, slowest, freeze, recorded, problems: [...problems].map(([message, before]) => ({ message, before })) });
  console.log(`${problems.size ? '×' : '○'} ${name} 種${seed} 最長の固まり ${freeze}ms 最も遅い操作 ${slowest.ms}ms ${slowest.what.slice(0, 60)}${recorded ? ` 記録 ${recorded.sent - recorded.missing}/${recorded.sent}` : ''}`);
  for (const [m, b] of problems) console.log(`   - ${m.replace(/\s+/g, ' ')}\n       直前: ${b.join(' → ').replace(/\s+/g, ' ').slice(0, 400)}`);
  writeFileSync(join(outDir, 'result.json'), JSON.stringify(results, null, 1));
}
const queue = SCREENS.flatMap((screen) => (replay ? [replay.seed] : seeds).map((seed) => [screen, seed]));
await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, async () => {
  for (let job = queue.shift(); job; job = queue.shift()) await runScreen(...job);
}));
process.exitCode = results.some((x) => x.problems.length) ? 1 : 0;
