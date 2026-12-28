// 会場と PICK UP を「動かしている間」のなめらかさを、遅い PC(CPU を N 倍遅く)で測る計器(2026-12-27)。
//   りんく「会場モードもピックアップももっとぬるぬる」。重さの合計ではなく、動かしている間のコマの間隔だけを見る。
//
// 測る操作: 会場の箱を持ち手で動かす・PICK UP を動かす・席をホイールで送る・席を引っぱって送る・何もしない(吹き出しと PICK UP の出入りだけ)。
//   PICK UP の右下の角(resize)と右のふち(resizeSide)を引っぱって大きさを変える、も同じ。
//   どれも、コメントが流れ続けるニコ生の放送ページの中の会場(content script)で行う。会場は全サービス共通の部品(venueBar)。
//
// 使い方(クラウドは画面が無いので xvfb-run を付ける。GPU の無い環境=塗りも CPU で行う):
//   npm run build && CPU_THROTTLE=4 xvfb-run -a node scripts/measure-venue-motion.mjs
// 主な環境変数:
//   EXT_DIR(既定 extension)・CPU_THROTTLE(既定 4)・MOTION_MS(1操作の時間・既定 6000)・MOTION_ROUNDS(繰り返し・既定 3)
//   MOTION_PEOPLE(既定 400)・MOTION_PREFILL(既定 3000)・MOTION_RATE(1秒あたりの新着・既定 10)
//   MOTION_ONLY=box,pickup… で操作を絞る・MOTION_TRACE=1 で並べ直し(レイアウト)などの内訳・MOTION_PROFILE=1 で関数ごとの時間も出す・
//   MOTION_LAYERS=600 で YouTube のように層の多いページにする(層の組み直し=Layerize が重い)・
//   MOTION_CSS=… で CSS を足して切り分ける・MOTION_OUT(既定 .artifacts/venue-motion.json)
// 出るもの: 操作ごとの コマ/秒・コマの間隔 p95・最長・50ms を超えて止まった時間の割合・位置が変わったコマの数(0 なら、つかめていない=測れていない)。中央値はラウンドの中央値。
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { browserWindow } from './lib/browser-window.mjs';
import { FAKE_FACE_JPEG } from './lib/fake-yt-faces.mjs';

const env = process.env;
const extDir = resolve(env.EXT_DIR || 'extension');
const throttle = Number(env.CPU_THROTTLE || 4);
const ms = Number(env.MOTION_MS || 6000);
const rounds = Number(env.MOTION_ROUNDS || 3);
const people = Number(env.MOTION_PEOPLE || 400);
const prefill = Number(env.MOTION_PREFILL || 3000);
const rate = Number(env.MOTION_RATE ?? 10);
const only = String(env.MOTION_ONLY || '').split(',').filter(Boolean);
const outPath = resolve(env.MOTION_OUT || '.artifacts/venue-motion.json');
const WATCH = 'http://127.0.0.1:3456/watch/lv888888888/';
const POINTER_MS = 16;
const sleep = (t) => new Promise((r) => setTimeout(r, t));

const fixtureUp = () => fetch(WATCH, { signal: AbortSignal.timeout(3000) }).then((r) => r.ok, () => false);
let server = null;
if (!(await fixtureUp())) {
  server = spawn(process.execPath, [resolve('node_modules/serve/build/main.js'), '.', '-l', 'tcp://127.0.0.1:3456', '--no-port-switching', '--no-request-logging'], {
    cwd: resolve('tests/e2e/fixtures'),
    stdio: 'ignore',
  });
  for (let i = 0; i < 100 && !(await fixtureUp()); i += 1) await sleep(200);
}

const context = await chromium.launchPersistentContext('', {
  ...browserWindow(),
  viewport: { width: 1400, height: 860 },
  args: [
    `--disable-extensions-except=${extDir}`,
    `--load-extension=${extDir}`,
    '--disable-features=DisableLoadExtensionCommandLineSwitch',
    '--no-first-run',
    '--no-default-browser-check',
  ],
});
await context.route(/^https:\/\/[^/]*(nimg\.jp|nicovideo\.jp)\/.*(usericon|\.jpe?g|\.png)/i, (route) => route.fulfill({
  status: 200, contentType: 'image/jpeg', body: FAKE_FACE_JPEG, headers: { 'access-control-allow-origin': '*', 'cache-control': 'max-age=3600' },
}));

const median = (a) => [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) / 2)];

/** 一番忙しい描画スレッドの、名前ごとの時間と、JS の途中で並べ直させた所 */
function summarizeTrace(events) {
  const busy = new Map();
  const add = (m, k, v) => m.set(k, (m.get(k) || 0) + v);
  for (const e of events) if (e.ph === 'X' && e.name === 'RunTask') add(busy, `${e.pid}:${e.tid}`, e.dur || 0);
  const main = [...busy].sort((a, b) => b[1] - a[1])[0]?.[0];
  const byName = new Map();
  const count = {};
  const forcedBy = new Map();
  const styled = { n: 0, elements: 0 };
  for (const e of events) {
    if (e.name === 'UpdateLayoutTree' && `${e.pid}:${e.tid}` === main) { styled.n += 1; styled.elements += e.args?.elementCount || 0; }
    if (e.ph !== 'X' || `${e.pid}:${e.tid}` !== main) continue;
    add(byName, e.name, (e.dur || 0) / 1000);
    if (['Layerize', 'Commit', 'Paint', 'PrePaint'].includes(e.name)) { const c = (count[e.name] ||= { n: 0, over1ms: 0 }); c.n += 1; if (e.dur > 1000) c.over1ms += 1; }
    const st = e.args?.beginData?.stackTrace;
    if ((e.name === 'Layout' || e.name === 'UpdateLayoutTree') && st?.length) add(forcedBy, `${e.name}<-${st.slice(0, 3).map((f) => f.functionName || '(anon)').join('<-')}`, (e.dur || 0) / 1000);
  }
  const top = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => [k, Math.round(v)]);
  return { count, styled, byName: top(byName, 22), forcedBy: top(forcedBy, 12) };
}

/** 関数ごとの含み時間(その関数の下で使われた時間)と自分の時間 */
function summarizeProfile({ nodes, samples, timeDeltas }) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const parent = new Map(nodes.flatMap((n) => (n.children || []).map((c) => [c, n.id])));
  const self = new Map();
  const incl = new Map();
  samples.forEach((id, i) => {
    const dt = timeDeltas[i] / 1000;
    const seen = new Set();
    for (let at = id; at !== undefined; at = parent.get(at)) {
      const { functionName, url, lineNumber } = byId.get(at).callFrame;
      const k = `${functionName || '(anon)'} ${url.split('/').pop()}:${lineNumber + 1}`;
      if (at === id) self.set(k, (self.get(k) || 0) + dt);
      if (!seen.has(k)) incl.set(k, (incl.get(k) || 0) + dt);
      seen.add(k);
    }
  });
  const top = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => [k, Math.round(v)]);
  return { self: top(self, 25), incl: top(incl, 45) };
}

const report = { at: new Date().toISOString(), extDir, throttle, ms, rounds, people, prefill, rate, ops: {} };
try {
  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || await context.waitForEvent('serviceworker', { timeout: 30000 });
  await sw.evaluate(() => chrome.storage.local.set({ nls_recording_enabled: true }));
  const page = await context.newPage();
  await page.addInitScript(() => {
    const w = /** @type {any} */ (window);
    w.__frames = [];
    // 本当に動いたか: 位置が何通りあったか(四角を測ると並べ直しが増えるので、style だけ読む)と、送りの回数
    w.__moves = 0;
    let last = '';
    const tick = (now) => {
      w.__frames.push(now);
      const at = [document.querySelector('.nlsb-seating'), document.querySelector('.nlsb-pickup')].map((el) => (el instanceof HTMLElement ? `${getComputedStyle(el).translate}|${el.style.left}|${el.style.top}|${el.style.width}|${el.style.getPropertyValue('--nlsb-pickup-s')}` : '')).join('/');
      if (at !== last) { last = at; w.__moves += 1; }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    document.addEventListener('scroll', () => { w.__moves += 1; }, { capture: true, passive: true });
  });
  await page.goto(WATCH, { waitUntil: 'load' });
  await page.waitForFunction(() => !!document.documentElement.getAttribute('data-nls-page-token'), null, { timeout: 30000 });
  await page.waitForTimeout(2000);

  const sendRows = (from, to) => page.evaluate(({ from, to, people }) => {
    const rows = [];
    for (let no = from; no < to; no += 1) {
      const u = no % people;
      rows.push({ commentNo: String(no), text: `コメント ${no} ${'わこつです'.repeat(1 + (no % 4))}`, userId: String(10000000 + u), nickname: `応援${u}`, vpos: no * 50 });
    }
    const _token = document.documentElement.getAttribute('data-nls-page-token') || '';
    for (let i = 0; i < rows.length; i += 200) window.postMessage({ type: 'NLS_INTERCEPT_CHAT_ROWS', rows: rows.slice(i, i + 200), _token }, '*');
  }, { from, to, people });
  let no = 1;
  while (no <= prefill) { await sendRows(no, no + 600); no += 600; await page.waitForTimeout(300); }
  await page.waitForTimeout(3000);
  await page.locator('.nlsb-toggle').click({ timeout: 30000 });
  await page.waitForFunction(() => document.documentElement.classList.contains('nlsb-venue-open'), null, { timeout: 15000 });

  if (env.MOTION_LAYERS) await page.evaluate((n) => {
    const box = document.createElement('div');
    for (let i = 0; i < n; i += 1) {
      const el = document.createElement('div');
      el.textContent = 'a';
      el.style.cssText = `display:inline-block;width:40px;height:30px;${i % 2 ? 'overflow:scroll' : 'will-change:transform'}`;
      if (i % 2) el.innerHTML = '<p>x<p>x<p>x';
      box.append(el);
    }
    document.body.append(box);
  }, Number(env.MOTION_LAYERS));

  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  let flowing = rate > 0;
  const flow = (async () => {
    while (flowing) { const n = Math.max(1, Math.round(rate / 4)); await sendRows(no, no + n).catch(() => {}); no += n; await sleep(250); }
  })();
  await page.waitForFunction(() => { const p = document.querySelector('.nlsb-pickup'); return p && !p.hasAttribute('data-empty') && p.getBoundingClientRect().width > 0; }, null, { timeout: 90000 });
  await page.waitForTimeout(4000);
  report.seats = await page.evaluate(() => ({ cells: document.querySelectorAll('.nlsb-seats .nl-story-userlane-cell').length, scrollable: (() => { const s = document.querySelector('.nlsb-seats'); return s.scrollHeight - s.clientHeight; })() }));

  report.animations = await page.evaluate(() => {
    const m = {};
    for (const a of document.getAnimations()) {
      const el = /** @type {any} */ (a.effect)?.target;
      const k = `${/** @type {any} */ (a).animationName || a.constructor.name}@${el?.className?.toString?.().split(' ')[0] || el?.tagName}`;
      m[k] = (m[k] || 0) + 1;
    }
    return m;
  });
  // 試しに CSS を足して、どの飾りが重いかを切り分ける
  if (env.MOTION_CSS) await page.addStyleTag({ content: env.MOTION_CSS });

  const mouse = (type, x, y, extra = {}) => cdp.send('Input.dispatchMouseEvent', { type, x: Math.round(x), y: Math.round(y), ...extra }).catch(() => {});
  /** 押したまま行ったり来たりさせる(左上の窓の外へは出ない=別ウィンドウにしない)。人の手と同じで、画面が追いつくのを待たない。 */
  const drag = async (selector, at, rx, ry, inset = 0) => {
    const b = await page.locator(selector).first().boundingBox({ timeout: 5000 }).catch(() => null);
    if (!b) throw new Error(`${selector} が見えない(会場が閉じた・別ウィンドウになった)`);
    const [x, y] = [b.x + b.width * at[0] + inset, b.y + b.height * at[1] + (at[1] === 1 ? inset : 0)];
    await mouse('mouseMoved', x, y);
    await mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1 });
    const t0 = Date.now();
    let last;
    while (Date.now() - t0 < ms) {
      const a = (Date.now() - t0) / 1000 * Math.PI;
      last = mouse('mouseMoved', x + rx * (1 - Math.cos(a)), y + ry * (1 - Math.cos(a * 0.7)), { button: 'left', buttons: 1 });
      await sleep(POINTER_MS);
    }
    await last;
    return () => mouse('mouseReleased', x, y, { button: 'left', buttons: 0, clickCount: 1 });
  };
  const ops = {
    box: () => drag('.nlsb-move-grip', [0.5, 0.5], 120, 40),
    pickup: () => drag('.nlsb-pickup__grip', [0.5, 0.5], 120, 60),
    resize: () => drag('.nlsb-pickup', [1, 1], 100, 60, -12),
    resizeSide: () => drag('.nlsb-pickup', [1, 0.5], 100, 0, -4),
    seatDrag: () => drag('.nlsb-seats', [0.5, 0.7], 0, -60),
    wheel: async () => {
      const b = await page.locator('.nlsb-seats').boundingBox();
      const t0 = Date.now();
      let last;
      while (Date.now() - t0 < ms) {
        const down = Math.floor((Date.now() - t0) / 1500) % 2 === 0;
        last = mouse('mouseWheel', b.x + b.width / 2, b.y + b.height / 2, { deltaX: 0, deltaY: down ? 60 : -60 });
        await sleep(50);
      }
      await last;
    },
    idle: () => page.waitForTimeout(ms),
  };
  const names = Object.keys(ops).filter((k) => !only.length || only.includes(k));
  const runs = Object.fromEntries(names.map((k) => [k, []]));
  for (let r = 0; r < rounds; r += 1) {
    for (const name of names) {
      const trace = [];
      const traced = env.MOTION_TRACE === '1' && r === 0;
      const collect = (e) => trace.push(...e.value);
      if (traced) {
        cdp.on('Tracing.dataCollected', collect);
        await cdp.send('Tracing.start', { categories: 'devtools.timeline,disabled-by-default-devtools.timeline', transferMode: 'ReportEvents' });
      }
      const profiled = env.MOTION_PROFILE === '1' && r === 0;
      if (profiled) {
        await cdp.send('Profiler.enable');
        await cdp.send('Profiler.start');
      }
      const since = await page.evaluate(() => { /** @type {any} */ (window).__moves = 0; return performance.now(); });
      const release = await ops[name]();
      const res = await page.evaluate((from) => {
        const f = /** @type {any} */ (window).__frames.filter((t) => t >= from);
        const gaps = f.slice(1).map((t, i) => t - f[i]).sort((a, b) => a - b);
        const span = f.at(-1) - f[0];
        return {
          fps: Math.round(f.length / span * 10000) / 10,
          p95: Math.round(gaps[Math.floor(gaps.length * 0.95)]),
          max: Math.round(gaps.at(-1)),
          moves: /** @type {any} */ (window).__moves,
          stuckPct: Math.round(gaps.filter((g) => g > 50).reduce((a, b) => a + b, 0) / span * 100),
        };
      }, since);
      if (profiled) (report.profile ||= {})[name] = summarizeProfile((await cdp.send('Profiler.stop')).profile);
      if (traced) {
        const done = new Promise((ok) => { cdp.once('Tracing.tracingComplete', ok); });
        await cdp.send('Tracing.end');
        await done;
        cdp.off('Tracing.dataCollected', collect);
        (report.trace ||= {})[name] = summarizeTrace(trace);
      }
      await release?.();
      runs[name].push(res);
      await page.waitForTimeout(1500);
    }
  }
  flowing = false;
  await flow;
  for (const name of names) {
    report.ops[name] = Object.fromEntries(Object.keys(runs[name][0]).map((k) => [k, median(runs[name].map((r) => r[k]))]));
    report.ops[name].runs = runs[name];
  }
  await page.screenshot({ path: outPath.replace(/\.json$/, '.png') });
} catch (e) {
  report.error = String(e?.stack || e);
  console.error(report.error);
  for (const [i, p] of context.pages().entries()) { console.error(p.url()); await p.screenshot({ path: outPath.replace(/\.json$/, `-fail${i}.png`) }).catch(() => {}); }
  process.exitCode = 1;
} finally {
  await context.close().catch(() => {});
  server?.kill();
}
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, JSON.stringify(report, null, 1));
console.log(JSON.stringify({ seats: report.seats, animations: report.animations, throttle, rate }));
console.table(Object.fromEntries(Object.entries(report.ops).map(([k, { fps, p95, max, moves, stuckPct }]) => [k, { fps, p95, max, moves, stuckPct }])));
for (const [k, t] of Object.entries(report.profile || {})) console.log(k, JSON.stringify(t));
if (report.trace) for (const [k, t] of Object.entries(report.trace)) console.log(k, JSON.stringify(t));
