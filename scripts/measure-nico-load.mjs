// ニコ生の記録経路(watch ページの content script → 保存)と、ニコ生会場(venue.html)を、
// 遅い PC(CPU を N 倍遅く)で長く動かしたとき、取りこぼし・保存の遅れ・固まり・メモリを測る。
//
// 使い方(クラウドは画面が無いので xvfb-run を付ける):
//   EXT_DIR=extension CPU_THROTTLE=4 MEASURE_MS=300000 xvfb-run -a node scripts/measure-nico-load.mjs
//   会場も一緒に開く: MEASURE_VENUE=1 ...
//   関数ごとの重さを見る(1倍で比べる): CPU_THROTTLE=1 MEASURE_PROFILE=watch|venue ...
//   描画の内訳(スタイル・レイアウト・強制レイアウトの呼び出し元): MEASURE_TRACE=watch|venue ...
//   匿名(184)の人も混ぜる: MEASURE_ANON_EVERY=3 (3人に1人を a: の匿名にする。既定 0 = 全員 数字の ID)
//   顔画像を実環境に近づける: MEASURE_FAKE_AVATAR=1 (クラウドからは顔画像の CDN に届かず全員が代わりの絵になるため、
//     *.nimg.jp と www.nicovideo.jp/user のアイコン要求に小さな本物の JPEG(64x64)を返す。返した数は report.fakeAvatarServed)
//
// 流し込み方: 偽の watch ページ(tests/e2e/fixtures/watch/lv888888888・127.0.0.1:3456)を開き、
//   ページ側(MAIN world)から page-intercept と同じ形の NLS_INTERCEPT_CHAT_ROWS を postMessage する
//   (= NDGR を読み解いた直後の境目から先、content script の受け取り→重複除け→chrome.storage 保存を本物で通す)。
// 主な環境変数:
//   MEASURE_PREFILL   先に入れておく行数(既定 20000・遅くしない状態で入れる)
//   MEASURE_PEOPLE    書いた人数(既定 1500)
//   MEASURE_RATE      流し込む 1秒あたりの件数(既定 45)
//   MEASURE_MS        流し込む時間(既定 300000 = 5分)
//   MEASURE_SAMPLE_MS 途中経過を取る間隔(既定 30000)
//   MEASURE_OUT       結果 JSON(既定 .artifacts/nico-load.json)
// 出るもの: 流した件数と保存された件数(番号の重複なし)・保存の遅れ・長い仕事(watch/会場)・ヒープ(watch/会場/SW)・会場の DOM 数の推移。
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { browserWindow } from './lib/browser-window.mjs';
import { flowInfluence, seedInfluence } from './lib/influence-flow.mjs';

const extDir = resolve(process.env.EXT_DIR || 'extension');
const throttle = Number(process.env.CPU_THROTTLE || 4);
const floodMs = Number(process.env.MEASURE_MS || 300000);
const prefill = Number(process.env.MEASURE_PREFILL || 20000);
const people = Number(process.env.MEASURE_PEOPLE || 1500);
const rate = Number(process.env.MEASURE_RATE || 45);
const sampleMs = Number(process.env.MEASURE_SAMPLE_MS || 30000);
const withVenue = String(process.env.MEASURE_VENUE || '') === '1';
const profileWhich = String(process.env.MEASURE_PROFILE || '');
const outPath = resolve(process.env.MEASURE_OUT || '.artifacts/nico-load.json');
const LV = 'lv888888888';
const WATCH = `http://127.0.0.1:3456/watch/${LV}/`;

async function fixtureUp() {
  try {
    const r = await fetch(WATCH, { signal: AbortSignal.timeout(3000) });
    return r.ok;
  } catch {
    return false;
  }
}
let server = null;
if (!(await fixtureUp())) {
  server = spawn(process.execPath, [resolve('node_modules/serve/build/main.js'), '.', '-l', 'tcp://127.0.0.1:3456', '--no-port-switching', '--no-request-logging'], {
    cwd: resolve('tests/e2e/fixtures'),
    stdio: 'ignore',
  });
  for (let i = 0; i < 100 && !(await fixtureUp()); i += 1) await new Promise((r) => setTimeout(r, 200));
}

const debugPort = 9300 + Math.floor(Math.random() * 600);
const context = await chromium.launchPersistentContext('', {
  ...browserWindow(),
  viewport: { width: 1400, height: 860 },
  args: [
    `--disable-extensions-except=${extDir}`,
    `--load-extension=${extDir}`,
    '--disable-features=DisableLoadExtensionCommandLineSwitch',
    '--enable-precise-memory-info',
    `--remote-debugging-port=${debugPort}`,
    '--no-first-run',
    '--no-default-browser-check',
  ],
});

const fakeAvatar = String(process.env.MEASURE_FAKE_AVATAR || '') === '1';
let fakeAvatarServed = 0;
if (fakeAvatar) {
  const jpeg = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCABAAEADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDVoooriO8KKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooA//9k=', 'base64');
  await context.route(/^https:\/\/[^/]*(nimg\.jp|nicovideo\.jp)\/.*(usericon|\.jpe?g|\.png)/i, (route) => {
    fakeAvatarServed += 1;
    return route.fulfill({ status: 200, contentType: 'image/jpeg', body: jpeg, headers: { 'access-control-allow-origin': '*', 'cache-control': 'max-age=3600' } });
  });
}

/** service worker は Playwright から CDP を開けないので、デバッグ用の口から直接つなぐ */
async function swCdp(extId) {
  const list = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
  const t = list.find((x) => x.type === 'service_worker' && String(x.url).includes(extId));
  if (!t) return null;
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const wait = new Map();
  ws.onmessage = (m) => {
    const d = JSON.parse(String(m.data));
    if (d.id && wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); }
  };
  const send = (method, params = {}) => new Promise((r) => { id += 1; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
  return { send, close: () => ws.close() };
}

function summarizeProfile(profile) {
  const nodes = new Map();
  for (const n of profile.nodes) nodes.set(n.id, n);
  const parent = new Map();
  for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
  const self = new Map();
  const incl = new Map();
  const byFile = new Map();
  const dt = profile.timeDeltas || [];
  const samples = profile.samples || [];
  for (let i = 0; i < samples.length; i += 1) {
    const n = nodes.get(samples[i]);
    if (!n) continue;
    const cf = n.callFrame;
    const key = `${cf.functionName || '(anon)'} ${String(cf.url || '').split('/').pop()}:${cf.lineNumber + 1}`;
    self.set(key, (self.get(key) || 0) + (dt[i] || 0) / 1000);
    // どの画面のコードか(会場 venue.js か、watch に埋め込んだ横の欄 popup.js か): 一番外側の url を持つ枠のファイル
    {
      let outer = '';
      for (let id = samples[i]; id !== undefined; id = parent.get(id)) {
        const u = String(nodes.get(id)?.callFrame?.url || '');
        if (u) outer = u.split('/').pop();
      }
      byFile.set(outer || '(none)', (byFile.get(outer || '(none)') || 0) + (dt[i] || 0) / 1000);
    }
    const seen = new Set();
    let id = samples[i];
    while (id !== undefined) {
      const x = nodes.get(id);
      if (!x) break;
      const nm0 = x.callFrame.functionName;
      // MEASURE_PROFILE_FILE_TAG=1: 同じ名前の関数を画面ごとに分ける(会場 venue.js と横の欄 popup.js の renderStoryUserLane など)
      const nm = nm0 && process.env.MEASURE_PROFILE_FILE_TAG ? `${nm0}@${String(x.callFrame.url || '').split('/').pop()}` : nm0;
      if (nm && !nm.startsWith('(') && !seen.has(nm)) {
        seen.add(nm);
        incl.set(nm, (incl.get(nm) || 0) + (dt[i] || 0) / 1000);
      }
      id = parent.get(id);
    }
  }
  const top = (m, n) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => [k, Math.round(v)]);
  return { byFile: top(byFile, 10), topSelf: top(self, 30), topInclusive: top(incl, Number(process.env.MEASURE_PROFILE_TOP || 30)) };
}

/** 描画スレッドで何に時間を使ったか(名前ごと)と、強制レイアウトを JS のどこが起こしたか */
function summarizeTrace(events) {
  const busy = new Map();
  for (const e of events) if (e.ph === 'X' && e.name === 'RunTask') busy.set(`${e.pid}:${e.tid}`, (busy.get(`${e.pid}:${e.tid}`) || 0) + (e.dur || 0));
  const main = [...busy.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const all = new Map();
  const forcedBy = new Map();
  for (const e of events) {
    if (e.ph !== 'X' || `${e.pid}:${e.tid}` !== main) continue;
    all.set(e.name, (all.get(e.name) || 0) + (e.dur || 0) / 1000);
    if (e.name !== 'Layout' && e.name !== 'UpdateLayoutTree') continue;
    const st = e.args?.beginData?.stackTrace;
    if (!Array.isArray(st) || !st.length) continue;
    const k = `${e.name}<-${st.slice(0, 3).map((f) => f.functionName || '(anon)').join('<-')}`;
    forcedBy.set(k, (forcedBy.get(k) || 0) + (e.dur || 0) / 1000);
  }
  const top = (m, n) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => [k, Math.round(v)]);
  // ページに問い合わせられない(固まっている)ときの長い仕事: 一番上の段の仕事(RunTask)のうち 50ms 超
  const runs = events.filter((e) => e.ph === 'X' && e.name === 'RunTask' && `${e.pid}:${e.tid}` === main).map((e) => (e.dur || 0) / 1000);
  const longs = runs.filter((d) => d > 50);
  const forcedTotal = [...forcedBy.values()].reduce((a, b) => a + b, 0);
  return {
    longTasks: longs.length, longSumMs: Math.round(longs.reduce((a, b) => a + b, 0)), longMaxMs: Math.round(Math.max(0, ...longs)),
    forcedLayoutMs: Math.round(forcedTotal), byName: top(all, 25), forcedBy: top(forcedBy, 15),
  };
}

const INIT = () => {
  const w = /** @type {any} */ (window);
  w.__lt = [];
  w.__rafGap = [];
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) w.__lt.push({ dur: e.duration, at: e.startTime });
    }).observe({ type: 'longtask', buffered: true });
  } catch { /* 測れない環境は飛ばす */ }
  let last = 0;
  const tick = (now) => {
    if (last && now - last > 50) w.__rafGap.push({ g: Math.round(now - last), at: now });
    last = now;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};
/** ある時刻より後の長い仕事・rAF 途切れ・ヒープ・DOM 数 */
const pageStats = (since) => {
  const w = /** @type {any} */ (window);
  const lts = (w.__lt || []).filter((e) => e.at >= since).map((e) => e.dur);
  const gaps = (w.__rafGap || []).filter((e) => e.at >= since).map((e) => e.g);
  const m = /** @type {any} */ (performance).memory;
  return {
    now: performance.now(),
    longTasks: lts.length,
    longSumMs: Math.round(lts.reduce((a, b) => a + b, 0)),
    longMaxMs: Math.round(lts.reduce((a, b) => Math.max(a, b), 0)),
    longOver200: lts.filter((d) => d > 200).length,
    rafGapsOver100: gaps.filter((g) => g > 100).length,
    rafGapMaxMs: gaps.reduce((a, b) => Math.max(a, b), 0),
    heapMB: m ? Math.round(m.usedJSHeapSize / 1048576 * 10) / 10 : null,
    domNodes: document.getElementsByTagName('*').length,
    animations: typeof document.getAnimations === 'function' ? document.getAnimations().length : null,
    imgs: document.images.length,
  };
};

/** @type {Record<string, any>} */
const report = { at: new Date().toISOString(), extDir, throttle, floodMs, prefill, people, rate, withVenue, samples: [] };

try {
  const deadline = Date.now() + 30000;
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  while (!sw && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 100));
    sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  }
  if (!sw) throw new Error('service worker が見つからない');
  const extId = new URL(sw.url()).host;
  await sw.evaluate(async () => { await chrome.storage.local.set({ nls_recording_enabled: true }); });

  /** 保存済み件数(安い版=索引の total + テール) */
  const storedQuick = () => sw.evaluate(async (lv) => {
    const idxKey = `nls_cchunk_index_${lv}`;
    const tailKey = `nls_ctail_${lv}`;
    const mainKey = `nls_comments_${lv}`;
    const r = await chrome.storage.local.get([idxKey, tailKey, mainKey]);
    const idx = r[idxKey];
    const tail = Array.isArray(r[tailKey]) ? r[tailKey].length : 0;
    const main = Array.isArray(r[mainKey]) ? r[mainKey].length : 0;
    return { indexTotal: Number(idx?.total || 0), tail, main, sum: Number(idx?.total || 0) + tail + main };
  }, LV);
  /** 保存済み(正確版=全部読んで番号の重複を除いた数・測る側の番号帯ごと) */
  const storedExact = () => sw.evaluate(async (lv) => {
    const idxKey = `nls_cchunk_index_${lv}`;
    const r = await chrome.storage.local.get([idxKey, `nls_ctail_${lv}`, `nls_comments_${lv}`]);
    const keys = Array.isArray(r[idxKey]?.seqs) ? r[idxKey].seqs.map((s) => `nls_cchunk_${lv}_${s}`) : [];
    const c = keys.length ? await chrome.storage.local.get(keys) : {};
    const nos = new Set();
    let rows = 0;
    const eat = (arr) => { if (!Array.isArray(arr)) return; for (const x of arr) { rows += 1; nos.add(String(x?.commentNo ?? '')); } };
    for (const k of keys) eat(c[k]);
    eat(r[`nls_ctail_${lv}`]);
    eat(r[`nls_comments_${lv}`]);
    return { rows, uniqueNos: nos.size, nos: [...nos].filter((s) => /^\d+$/.test(s)).map(Number) };
  }, LV);

  const watch = await context.newPage();
  await watch.addInitScript(INIT);
  await watch.goto(WATCH, { waitUntil: 'load' });
  // content script が token を立てて liveId を掴むまで待つ
  await watch.waitForFunction(() => !!document.documentElement.getAttribute('data-nls-page-token'), null, { timeout: 30000 });
  await watch.waitForTimeout(3000);

  /** ページ側(MAIN world)から、page-intercept と同じ形で行を送る */
  const sendRows = (from, to, live) => watch.evaluate(({ from, to, ppl, live, anon }) => {
    const tok = document.documentElement.getAttribute('data-nls-page-token') || '';
    const rows = [];
    for (let no = from; no < to; no += 1) {
      const u = live ? (no % 10 < 7 ? no % ppl : ppl + no) : no % ppl;
      const isAnon = anon > 0 && u % anon === 0;
      rows.push({
        commentNo: String(no),
        text: live ? `ライブ ${no} おめでとう` : `コメント ${no} ${'わこつ'.repeat(1 + (no % 4))}`,
        userId: isAnon ? `a:anon${u}` : String(10000000 + u),
        nickname: isAnon ? '' : `応援${u}`,
        vpos: no * 50,
      });
    }
    for (let i = 0; i < rows.length; i += 200) {
      window.postMessage({ type: 'NLS_INTERCEPT_CHAT_ROWS', rows: rows.slice(i, i + 200), _token: tok }, '*');
    }
  }, { from, to, ppl: people, live, anon: Number(process.env.MEASURE_ANON_EVERY || 0) });

  // 1) 種まき(遅くしない・本物の経路で)
  const t0 = Date.now();
  const FIRST = 1;
  for (let i = 0; i < prefill; i += 600) {
    await sendRows(FIRST + i, FIRST + Math.min(prefill, i + 600), false);
    await watch.waitForTimeout(400);
  }
  for (let i = 0; i < 120; i += 1) {
    const q = await storedQuick();
    if (q.sum >= prefill) break;
    await watch.waitForTimeout(1000);
  }
  report.prefillStored = await storedQuick();
  report.prefillMs = Date.now() - t0;
  // 人数が次々届く配信の再現(MEASURE_INFLUENCE のときだけ・拡張の空のページから頼む)
  const influencePage = process.env.MEASURE_INFLUENCE ? await context.newPage() : null;
  if (influencePage) {
    await influencePage.goto(`chrome-extension://${extId}/manifest.json`);
    report.influenceSeed = await seedInfluence(influencePage, 'nico');
    await watch.bringToFront();
  }

  // 2) CPU を遅く(watch・SW・会場)
  const wcdp = await context.newCDPSession(watch);
  await wcdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  const scdp = await swCdp(extId).catch((e) => { report.swCdpErr = String(e); return null; });
  if (scdp) {
    const r = await scdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
    report.swThrottled = !r.error;
    if (r.error) report.swThrottleErr = r.error.message;
    await scdp.send('Runtime.enable');
  }
  let venue = null;
  let vcdp = null;
  if (withVenue) {
    venue = await context.newPage();
    await venue.addInitScript(INIT);
    vcdp = await context.newCDPSession(venue);
    await vcdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  }
  const prof = profileWhich === 'venue' ? vcdp : profileWhich === 'watch' ? wcdp : null;
  if (prof) {
    await prof.send('Profiler.enable');
    await prof.send('Profiler.setSamplingInterval', { interval: 1000 });
    await prof.send('Profiler.start');
  }
  // 割り当て(ごみ集めの元)を関数ごとに: MEASURE_ALLOC=venue|watch
  const allocWhich = String(process.env.MEASURE_ALLOC || '');
  const acdp = allocWhich === 'venue' ? vcdp : allocWhich === 'watch' ? wcdp : null;
  if (acdp) {
    await acdp.send('HeapProfiler.enable');
    await acdp.send('HeapProfiler.startSampling', { samplingInterval: 32768, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
  }
  /** @type {any[]} */
  const traceEvents = [];
  const traceWhich = String(process.env.MEASURE_TRACE || '');
  const tcdp = traceWhich === 'venue' ? vcdp : traceWhich === 'watch' ? wcdp : null;
  if (tcdp) {
    tcdp.on('Tracing.dataCollected', (e) => { for (const ev of e.value) traceEvents.push(ev); });
    await tcdp.send('Tracing.start', { categories: process.env.MEASURE_TRACE_CATS || 'devtools.timeline,disabled-by-default-devtools.timeline,disabled-by-default-devtools.timeline.stack', transferMode: 'ReportEvents' });
  }
  if (venue) {
    const vt = Date.now();
    await venue.goto(`chrome-extension://${extId}/venue.html?lv=${LV}`, { waitUntil: 'commit' });
    // 開いてから文書の読み込みが終わる(DOMContentLoaded)まで。重いと数分かかるので待ちは長め・越えたら記録して続ける
    if (process.env.MEASURE_OPEN_ONLY) {
      // 開く所だけを調べる: ページに問い合わせず(固まっていても)決めた秒数だけ待って、プロファイルと記録を取って終える
      await new Promise((r) => setTimeout(r, Number(process.env.MEASURE_OPEN_ONLY) || 60000));
      if (prof) report.profile = summarizeProfile((await prof.send('Profiler.stop')).profile);
      // 調べもの用: 会場で任意の式を評価して結果を report.venueEval に残す(MEASURE_VENUE_EVAL=式の入ったファイル)
      if (process.env.MEASURE_VENUE_EVAL) {
        const { readFileSync } = await import('node:fs');
        report.venueEval = await venue.evaluate(readFileSync(resolve(process.env.MEASURE_VENUE_EVAL), 'utf8')).catch((e) => String(e));
      }
      // 前後の見た目比べ用: 同じ記録・同じ経過秒で会場を撮る(MEASURE_SHOT=保存先 png)
      if (process.env.MEASURE_SHOT) await venue.screenshot({ path: resolve(process.env.MEASURE_SHOT), timeout: 60000 }).catch((e) => { report.shotErr = String(e); });
      if (tcdp) {
        const done = new Promise((r) => tcdp.once('Tracing.tracingComplete', r));
        await tcdp.send('Tracing.end');
        await done;
        report.trace = summarizeTrace(traceEvents);
        if (process.env.MEASURE_TRACE_DUMP) writeFileSync(resolve(process.env.MEASURE_TRACE_DUMP), JSON.stringify(traceEvents));
      }
      throw new Error('MEASURE_OPEN_ONLY: 開く所だけ測って終了');
    }
    report.venueLoadMs = await venue.waitForFunction(() => document.readyState !== 'loading', null, { timeout: Number(process.env.MEASURE_OPEN_WAIT_MS || 240000), polling: 500 })
      .then(() => Date.now() - vt).catch(() => `>${Date.now() - vt}`);
  }
  // 調べもの用: 会場に CSS を足して描画の重さの出どころを切り分ける(MEASURE_VENUE_CSS='*{box-shadow:none!important}' 等)
  if (venue && process.env.MEASURE_VENUE_CSS) {
    await venue.addStyleTag({ content: process.env.MEASURE_VENUE_CSS }).catch(() => {});
  }
  await watch.bringToFront();

  // 3) 流し込み(250ms ごと・送った時刻を覚える)
  const startNo = FIRST + prefill;
  let next = startNo;
  const sentAt = [];
  const wSince = await watch.evaluate(() => performance.now());
  const vSince = venue ? await venue.evaluate(() => performance.now()) : 0;
  const floodStart = Date.now();
  const influenceFlow = influencePage ? flowInfluence(influencePage, 'nico', floodMs) : null;
  report.setupBeforeFloodMs = floodStart - t0;
  let lastSample = floodStart;
  let pendingSend = Promise.resolve();
  let carry = 0;
  const tick = setInterval(() => {
    carry += rate / 4;
    const n = Math.floor(carry);
    carry -= n;
    if (!n) return;
    const from = next;
    next += n;
    sentAt.push([next - 1, Date.now()]);
    pendingSend = pendingSend.then(() => sendRows(from, from + n, true)).catch(() => {});
  }, 250);
  while (Date.now() - floodStart < floodMs) {
    await new Promise((r) => setTimeout(r, 1000));
    if (Date.now() - lastSample >= sampleMs) {
      lastSample = Date.now();
      const q = await storedQuick().catch(() => null);
      const sentSoFar = next - startNo;
      const s = {
        tSec: Math.round((Date.now() - floodStart) / 1000),
        sent: sentSoFar,
        storedLive: q ? q.sum - (report.prefillStored?.sum || 0) : null,
        watch: await watch.evaluate(pageStats, wSince).catch(() => null),
        venue: venue ? await venue.evaluate(pageStats, vSince).catch(() => null) : null,
      };
      if (scdp) {
        const h = await scdp.send('Runtime.getHeapUsage');
        s.swHeapMB = h.result ? Math.round(h.result.usedSize / 1048576 * 10) / 10 : null;
      }
      report.samples.push(s);
      console.log(JSON.stringify(s));
    }
  }
  clearInterval(tick);
  await pendingSend;
  if (influenceFlow) report.influence = await influenceFlow;
  const sentTotal = next - startNo;
  report.sent = sentTotal;
  const sendEnd = Date.now();
  // 保存が追いつくまで待つ(最大 60 秒)
  let caughtUpMs = null;
  for (let i = 0; i < 120; i += 1) {
    const q = await storedQuick();
    if (q.sum - (report.prefillStored?.sum || 0) >= sentTotal) { caughtUpMs = Date.now() - sendEnd; break; }
    await new Promise((r) => setTimeout(r, 500));
  }
  report.catchUpAfterSendMs = caughtUpMs;
  report.endWatch = await watch.evaluate(pageStats, wSince);
  if (venue) report.endVenue = await venue.evaluate(pageStats, vSince);
  if (venue) report.venueWorkers = venue.workers().map((w) => w.url().replace(/^chrome-extension:\/\/[^/]+\//, "")); // 群衆の絵の別スレッド(dist/venue-crowd-worker.js)が動いているか
  if (venue) report.venueCrowd = await venue.evaluate(() => { const c = document.querySelector('.nlsb-crowd-canvas'); if (!c) return null; let offThread = false; try { c.getContext('2d'); } catch { offThread = true; } return { offThread, visible: c.classList.contains('nlsb-is-visible') }; }).catch((e) => String(e)); // 渡し済みの canvas は getContext が例外
  if (prof) {
    const { profile } = await prof.send('Profiler.stop');
    report.profile = summarizeProfile(profile);
    if (process.env.MEASURE_PROFILE_DUMP) writeFileSync(resolve(process.env.MEASURE_PROFILE_DUMP), JSON.stringify(profile)); // 行ごとの重さを見る用(positionTicks)
  }
  if (acdp) {
    const { profile: hp } = await acdp.send('HeapProfiler.stopSampling');
    const self = new Map();
    const incl = new Map();
    const byFile = new Map();
    const walk = (n, stack, outer) => {
      const f = String(n.callFrame.url || '').split('/').pop();
      const nm = `${n.callFrame.functionName || '(anon)'}@${f}`;
      const o = outer || f;
      const sz = (n.selfSize || 0) / 1048576;
      self.set(nm, (self.get(nm) || 0) + sz);
      byFile.set(o || '(none)', (byFile.get(o || '(none)') || 0) + sz);
      const st = stack.includes(nm) ? stack : [...stack, nm];
      for (const x of st) incl.set(x, (incl.get(x) || 0) + sz);
      for (const c of n.children || []) walk(c, st, o);
    };
    walk(hp.head, [], '');
    const topMb = (m, k) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, k).map(([x, v]) => [x, Math.round(v)]);
    report.alloc = { byFileMB: topMb(byFile, 8), selfMB: topMb(self, 30), inclMB: topMb(incl, 50) };
  }
  if (tcdp) {
    const done = new Promise((r) => tcdp.once('Tracing.tracingComplete', r));
    await tcdp.send('Tracing.end');
    await done;
    report.trace = summarizeTrace(traceEvents);
    if (process.env.MEASURE_TRACE_DUMP) writeFileSync(resolve(process.env.MEASURE_TRACE_DUMP), JSON.stringify(traceEvents));
  }
  // 遅くするのをやめて、正確に数える
  await wcdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  if (scdp) await scdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await new Promise((r) => setTimeout(r, 3000));
  const ex = await storedExact();
  const have = new Set(ex.nos);
  const missing = [];
  for (let no = FIRST; no < next; no += 1) if (!have.has(no)) missing.push(no);
  report.stored = { rows: ex.rows, uniqueNos: ex.uniqueNos, expected: next - FIRST, missing: missing.length, missingSample: missing.slice(0, 20) };
  if (venue) {
    report.venueText = await venue.evaluate(() => document.body.innerText.slice(0, 400)).catch(() => '');
    mkdirSync('.artifacts', { recursive: true });
    await venue.screenshot({ path: resolve(dirname(outPath), 'nico-venue.png') }).catch(() => {});
  }
  if (scdp) scdp.close();
} finally {
  if (fakeAvatar) report.fakeAvatarServed = fakeAvatarServed;
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(report, null, 2));
  const rest = { ...report };
  delete rest.samples;
  delete rest.profile;
  delete rest.trace;
  const { profile, trace } = report;
  if (trace) console.log(JSON.stringify(trace, null, 1));
  console.log(JSON.stringify(rest, null, 2));
  if (profile) {
    console.log('--- 自分時間(ms) ---');
    for (const [k, v] of profile.topSelf) console.log(String(v).padStart(7), k);
    console.log('--- 含み時間(ms) ---');
    for (const [k, v] of profile.topInclusive) console.log(String(v).padStart(7), k);
  }
  await context.close().catch(() => {});
  if (server) server.kill();
}
