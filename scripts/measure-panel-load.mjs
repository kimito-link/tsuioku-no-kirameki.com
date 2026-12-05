// 横の欄(ニコ生 sidepanel.html / 他サービス yt-sidepanel.html / popup.html)を、大きな記録+流れ続けるコメントの中で開き、
// 遅い PC(CPU を N 倍遅く)で 固まり・メモリ・取りこぼし を測る計器(2026-12-05)。
//
// 使い方(クラウドは画面が無いので xvfb-run を付ける):
//   PANEL=kick EXT_DIR=extension CPU_THROTTLE=4 xvfb-run -a node scripts/measure-panel-load.mjs
//   PANEL=nico ...   (sidepanel.html。記録は NLS_CDB_APPEND で種まき・流し込み=視聴タブと同じ経路)
//   PANEL=popup ...  (popup.html を単独で開く。記録はニコ生と同じ)
// 主な環境変数:
//   MEASURE_PREFILL   先に入れておく行数(既定 40000)
//   MEASURE_PEOPLE    その行を書いた人数(既定 3000)
//   MEASURE_RATE      流し込む 1秒あたりの件数(既定 30)
//   MEASURE_MS        流し込む時間(既定 300000=5分)
//   MEASURE_SAMPLE_MS ヒープ・DOM を記録する間隔(既定 30000)
//   MEASURE_PROFILE   1 で CPU プロファイル(関数の比較は CPU_THROTTLE=1 で取る)
//   MEASURE_FOCUS     関数名: その関数の下の時間を子ごとに分ける
//   MEASURE_OUT       結果 JSON(既定 .artifacts/panel-load-<PANEL>.json)
// 出るもの: 長い仕事(50ms 超)の数・合計・最長(開いた直後 openPhase と流し込み中 flood に分ける)、
//   ヒープと DOM ノード数の推移、流した件数と画面の件数(#count)の差、関数ごとの自分時間 上位。
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const PANEL = process.env.PANEL || 'kick';
const extDir = resolve(process.env.EXT_DIR || 'extension');
const throttle = Number(process.env.CPU_THROTTLE || 4);
const floodMs = Number(process.env.MEASURE_MS || 300000);
const prefill = Number(process.env.MEASURE_PREFILL || 40000);
const people = Number(process.env.MEASURE_PEOPLE || 3000);
const rate = Number(process.env.MEASURE_RATE || 30);
const sampleMs = Number(process.env.MEASURE_SAMPLE_MS || 30000);
const wantProfile = String(process.env.MEASURE_PROFILE || '') === '1';
const outPath = resolve(process.env.MEASURE_OUT || `.artifacts/panel-load-${PANEL}.json`);
const isNico = PANEL === 'nico' || PANEL === 'popup';
const LV = 'lv349990001';
const KICK_KEY = 'kk.benchch.777';
const KICK_URL = 'https://kick.com/benchch';

const context = await chromium.launchPersistentContext('', {
  headless: false,
  viewport: { width: 420, height: 900 },
  args: [
    `--disable-extensions-except=${extDir}`,
    `--load-extension=${extDir}`,
    '--disable-features=DisableLoadExtensionCommandLineSwitch',
    '--enable-precise-memory-info',
    '--js-flags=--expose-gc',
    '--no-first-run',
    '--no-default-browser-check',
  ],
});

/** @type {Record<string, any>} */
const report = { at: new Date().toISOString(), PANEL, extDir, throttle, floodMs, prefill, people, rate };

function summarizeProfile(profile) {
  const nodes = new Map();
  for (const n of profile.nodes) nodes.set(n.id, n);
  const parent = new Map();
  for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
  const dt = profile.timeDeltas || [];
  const samples = profile.samples || [];
  const self = new Map();
  const incl = new Map();
  const focus = process.env.MEASURE_FOCUS || '';
  const focusChild = new Map();
  for (let i = 0; i < samples.length; i += 1) {
    const ms = (dt[i] || 0) / 1000;
    const n = nodes.get(samples[i]);
    if (!n) continue;
    const cf = n.callFrame;
    // 名前の無い関数は、呼び出し元の名前と列で見分ける(dist は1行が長い)
    const pn = cf.functionName ? null : nodes.get(parent.get(n.id));
    const k = `${cf.functionName || `(anon<${pn?.callFrame.functionName || '?'}>)`} ${String(cf.url || '').split('/').pop() || '(native)'}:${cf.lineNumber + 1}:${cf.columnNumber + 1}`;
    self.set(k, (self.get(k) || 0) + ms);
    const seen = new Set();
    const chain = [];
    let id = samples[i];
    while (id !== undefined) {
      const x = nodes.get(id);
      if (!x) break;
      const nm = x.callFrame.functionName;
      chain.push(nm || '(anon)');
      if (nm && !nm.startsWith('(') && !seen.has(nm)) {
        seen.add(nm);
        incl.set(nm, (incl.get(nm) || 0) + ms);
      }
      id = parent.get(id);
    }
    if (focus) {
      const at = chain.indexOf(focus);
      if (at >= 0) {
        const c = at > 0 ? chain[at - 1] : '(self)';
        focusChild.set(c, (focusChild.get(c) || 0) + ms);
      }
    }
  }
  const top = (m, n) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => [k, Math.round(v)]);
  return { topSelf: top(self, 30), topInclusive: top(incl, 40), focusChild: top(focusChild, 20) };
}

try {
  const deadline = Date.now() + 30000;
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  while (!sw && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 100));
    sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  }
  if (!sw) throw new Error('service worker が見つからない');
  const extId = new URL(sw.url()).host;

  // 1) 記録を種まき(横の欄は開かずに)
  const seed = await context.newPage();
  await seed.goto(`chrome-extension://${extId}/status.html`, { waitUntil: 'domcontentloaded' });
  const t0 = Date.now();
  report.prefillRes = await seed.evaluate(async ({ n, ppl, isNico, LV, KICK_KEY, KICK_URL }) => {
    const now = Date.now();
    let last = null;
    if (isNico) {
      await chrome.storage.local.set({ nls_last_watch_url: `https://live.nicovideo.jp/watch/${LV}` });
      for (let i = 0; i < n; i += 300) {
        const rawRows = [];
        for (let j = i; j < Math.min(n, i + 300); j += 1) {
          const u = j % ppl;
          rawRows.push({ commentNo: j + 1, text: `コメント ${j} ${'わこつ'.repeat(1 + (j % 4))}`, userId: String(10000000 + u), nickname: `応援${u}`, avatarUrl: '', vpos: j * 50, is184: false, capturedAt: now - (n - j) * 150 });
        }
        last = await chrome.runtime.sendMessage({ type: 'NLS_CDB_APPEND', mode: 'offscreen', liveId: LV, rawRows, watchUrl: `https://live.nicovideo.jp/watch/${LV}` });
      }
    } else {
      await chrome.storage.local.set({ yt_last_stream_url: { url: KICK_URL, key: KICK_KEY, at: now } });
      await chrome.runtime.sendMessage({ type: 'YT_STREAM_META', payload: { videoId: KICK_KEY, title: 'ベンチの配信タイトル', broadcasterName: 'ベンチ配信者', broadcasterChannelId: 'kk:99999', broadcasterHandle: 'benchch', broadcasterIconUrl: '', concurrentViewers: 1234, startedAt: now - 3600_000, startedAtApprox: false } });
      for (let i = 0; i < n; i += 500) {
        const items = [];
        for (let j = i; j < Math.min(n, i + 500); j += 1) {
          const u = j % ppl;
          items.push({ id: `pre${j}`, channelId: `kk:${100000 + u}`, name: `user${u}`, login: `user${u}`, text: `こんにちは ${j}`, iconUrl: '', badges: [], ts: '', channel: '', color: '', amount: 0, currency: '', postedAtMs: now - (n - j) * 150 });
        }
        last = await chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId: KICK_KEY, chatFilterLabel: '', items } });
      }
    }
    return { last: JSON.stringify(last).slice(0, 200) };
  }, { n: prefill, ppl: people, isNico, LV, KICK_KEY, KICK_URL });
  report.prefillMs = Date.now() - t0;

  // 2) 横の欄を開く(遅い PC の条件で)
  const page = await context.newPage();
  await page.addInitScript(() => {
    const w = /** @type {any} */ (window);
    w.__lt = [];
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) w.__lt.push({ dur: e.duration, at: e.startTime });
      }).observe({ type: 'longtask', buffered: true });
    } catch { /* 測れない環境は飛ばす */ }
    // chrome.storage の set/get を、呼んだ回数と呼び出しの同期部分(複製)の時間で数える
    w.__st = {};
    try {
      for (const area of ['local', 'session']) {
        const a = /** @type {any} */ (chrome.storage)[area];
        for (const fn of ['set', 'get']) {
          const orig = a[fn].bind(a);
          a[fn] = (...args) => {
            const t = performance.now();
            const r = orig(...args);
            const keys = fn === 'set' && args[0] && typeof args[0] === 'object' ? Object.keys(args[0]).map((k) => k.replace(/[0-9a-z_-]*\d{3,}[0-9a-z_-]*$/i, '*')).join('+') : '';
            const o = (w.__st[`${area}.${fn}${keys ? ` ${keys}` : ''}`] ||= { n: 0, syncMs: 0 });
            o.n += 1;
            o.syncMs += performance.now() - t;
            // 失敗(容量超えなど)も数える。呼び元の catch はそのまま効く
            if (r && typeof r.then === 'function') r.then(() => {}, (e) => { o.fail = (o.fail || 0) + 1; o.err = String(e?.message || e).slice(0, 80); });
            return r;
          };
        }
      }
    } catch { /* 測れない環境は飛ばす */ }
  });
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  if (wantProfile) {
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 1000 });
    await cdp.send('Profiler.start');
  }
  const url = PANEL === 'nico' ? 'sidepanel.html' : PANEL === 'popup' ? 'popup.html' : `yt-sidepanel.html?stream=kick:benchch`;
  const openAt = Date.now();
  await page.goto(`chrome-extension://${extId}/${url}`, { waitUntil: 'domcontentloaded' });
  // 中身(popup.html)を持つフレーム。sidepanel.html は iframe の中。
  const panelFrame = async () => {
    for (let i = 0; i < 100; i += 1) {
      const f = page.frames().find((x) => /popup\.html|yt-sidepanel\.html/.test(x.url()));
      if (f) return f;
      await page.waitForTimeout(100);
    }
    return page.mainFrame();
  };
  const frame = await panelFrame();
  const snap = async (label) => frame.evaluate((label) => {
    const w = /** @type {any} */ (window);
    const top = /** @type {any} */ (window.top);
    const lt = [...(w.__lt || []), ...(top !== w ? top.__lt || [] : [])];
    const pm = /** @type {any} */ (performance).memory;
    return {
      label,
      t: Math.round(performance.now()),
      heapMB: pm ? Math.round(pm.usedJSHeapSize / 1048576 * 10) / 10 : null,
      dom: document.querySelectorAll('*').length,
      count: document.getElementById('count')?.textContent?.trim() || '',
      rooms: document.querySelectorAll('#userRoomList > li').length,
      roomsDiag: /** @type {any} */ (globalThis).__nlRoomsDiag ? { .../** @type {any} */ (globalThis).__nlRoomsDiag } : null,
      lt: lt.length,
      ltSum: Math.round(lt.reduce((a, e) => a + e.dur, 0)),
      ltMax: Math.round(lt.reduce((a, e) => Math.max(a, e.dur), 0)),
      storage: Object.fromEntries(Object.entries(w.__st || {}).map(([k, v]) => [k, `${v.n}回/${Math.round(v.syncMs)}ms${v.fail ? ` 失敗${v.fail}回(${v.err})` : ''}`])),
    };
  }, label);
  // 開いた直後(流し込み前)の 20 秒
  await page.waitForTimeout(20000);
  const samples = [await snap('open+20s')];

  // 3) コメントを流し続ける(種まきページから・別の窓)
  const flood = seed.evaluate(async ({ ms, perSec, ppl, isNico, LV, KICK_KEY, startAt }) => {
    const perTick = Math.max(1, Math.round(perSec * 0.25));
    let n = startAt;
    let fail = 0;
    const t = performance.now();
    await new Promise((resolve) => {
      const timer = setInterval(() => {
        const now = Date.now();
        const rows = [];
        for (let i = 0; i < perTick; i += 1) {
          const id = n;
          n += 1;
          // 7割は常連・3割は初めての人
          const u = id % 10 < 7 ? id % ppl : ppl + id;
          rows.push(isNico
            ? { commentNo: id + 1, text: `ライブ ${id} おめでとう`, userId: String(10000000 + u), nickname: `応援${u}`, avatarUrl: '', vpos: id * 50, is184: false, capturedAt: now }
            : { id: `live${id}`, channelId: `kk:${100000 + u}`, name: `user${u}`, login: `user${u}`, text: `ライブ ${id} おめでとう`, iconUrl: '', badges: [], ts: '', channel: '', color: '', amount: 0, currency: '', postedAtMs: now });
        }
        const msg = isNico
          ? { type: 'NLS_CDB_APPEND', mode: 'offscreen', liveId: LV, rawRows: rows, watchUrl: `https://live.nicovideo.jp/watch/${LV}` }
          : { type: 'YT_CHAT_ITEMS', payload: { videoId: KICK_KEY, chatFilterLabel: '', items: rows } };
        chrome.runtime.sendMessage(msg).catch(() => { fail += 1; });
        if (performance.now() - t >= ms) {
          clearInterval(timer);
          resolve(null);
        }
      }, 250);
    });
    return { sent: n - startAt, fail };
  }, { ms: floodMs, perSec: rate, ppl: people, isNico, LV, KICK_KEY, startAt: prefill });
  const ticker = setInterval(() => { snap(`flood`).then((s) => samples.push(s)).catch(() => {}); }, sampleMs);
  report.flood = await flood;
  clearInterval(ticker);
  await page.waitForTimeout(8000);
  samples.push(await snap('end+8s'));
  report.samples = samples;
  report.expectedRows = prefill + Number(report.flood?.sent || 0);
  report.shownCount = samples[samples.length - 1].count;
  report.shownMinusExpected = Number(String(report.shownCount).replace(/[^0-9]/g, '')) - report.expectedRows;
  report.wallMs = Date.now() - openAt;
  report.errs = errs.slice(0, 10);
  {
    const s0 = samples[0];
    const sN = samples[samples.length - 1];
    report.summary = {
      openPhase: { lt: s0.lt, ltSum: s0.ltSum, ltMax: s0.ltMax },
      flood: { lt: sN.lt - s0.lt, ltSum: sN.ltSum - s0.ltSum },
      ltMaxAll: sN.ltMax,
      heapMB: [s0.heapMB, sN.heapMB],
      dom: [s0.dom, sN.dom],
    };
  }
  if (wantProfile) {
    const { profile } = await cdp.send('Profiler.stop');
    report.profile = summarizeProfile(profile);
  }
} finally {
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(report, null, 2));
  const { profile, ...rest } = report;
  console.log(JSON.stringify(rest, null, 1));
  if (profile) {
    console.log('--- 含み時間(ms) ---');
    for (const [k, v] of profile.topInclusive) console.log(String(v).padStart(7), k);
    console.log('--- 自分時間(行ごと) ---');
    for (const [k, v] of profile.topSelf) console.log(String(v).padStart(7), k);
    if (profile.focusChild.length) {
      console.log('--- focus の子 ---');
      for (const [k, v] of profile.focusChild) console.log(String(v).padStart(7), k);
    }
  }
  await context.close().catch(() => {});
}
