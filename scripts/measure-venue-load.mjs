// 会場(別窓 yt-venue.html)を、にぎわう配信の記録+流れ続けるコメントの中で開き、
// 遅い PC(CPU を N 倍遅く)でメインスレッドがどれだけ止まるか・どの関数が重いかを測る。
//
// 使い方(クラウドは画面が無いので xvfb-run を付ける):
//   EXT_DIR=extension CPU_THROTTLE=4 xvfb-run -a node scripts/measure-venue-load.mjs
// 主な環境変数:
//   MEASURE_PREFILL   先に入れておく行数(既定 20000)
//   MEASURE_PEOPLE    その行を書いた人数(既定 1500)
//   MEASURE_RATE      流し込む 1秒あたりの件数(既定 30)
//   MEASURE_MS        流し込む時間(既定 60000)
//   MEASURE_OUT       結果 JSON の置き場(既定 .artifacts/venue-load.json)
//   MEASURE_FAKE_AVATAR 1 で本物に近い顔画像を配る(lib/fake-yt-faces.mjs)
//   MEASURE_SHOT      画面の写真(既定 .artifacts/venue-load.png)
// 出るもの: 長い仕事(50ms 超)の数・合計・最長、rAF の途切れ、DOM の数、関数ごとの自分時間 上位。
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { browserWindow } from './lib/browser-window.mjs';
import { fakeYtFaceParts, serveFakeYtFaces } from './lib/fake-yt-faces.mjs';
import { flowInfluence, seedInfluence } from './lib/influence-flow.mjs';

const extDir = resolve(process.env.EXT_DIR || 'extension');
const throttle = Number(process.env.CPU_THROTTLE || 4);
const floodMs = Number(process.env.MEASURE_MS || 60000);
const prefill = Number(process.env.MEASURE_PREFILL || 20000);
const people = Number(process.env.MEASURE_PEOPLE || 1500);
const rate = Number(process.env.MEASURE_RATE || 30);
const outPath = resolve(process.env.MEASURE_OUT || '.artifacts/venue-load.json');
const shotPath = resolve(process.env.MEASURE_SHOT || '.artifacts/venue-load.png');
const videoId = process.env.MEASURE_VIDEO || 'venueBench1';

const context = await chromium.launchPersistentContext('', {
  ...browserWindow(),
  viewport: { width: 1600, height: 900 },
  args: [
    `--disable-extensions-except=${extDir}`,
    `--load-extension=${extDir}`,
    '--disable-features=DisableLoadExtensionCommandLineSwitch',
    '--enable-precise-memory-info',
    '--no-first-run',
    '--no-default-browser-check',
  ],
});

await serveFakeYtFaces(context);

/** @type {Record<string, any>} */
const report = { at: new Date().toISOString(), extDir, throttle, floodMs, prefill, people, rate };

function summarizeProfile(profile) {
  const nodes = new Map();
  for (const n of profile.nodes) nodes.set(n.id, n);
  const self = new Map();
  const dt = profile.timeDeltas || [];
  const samples = profile.samples || [];
  for (let i = 0; i < samples.length; i += 1) {
    const n = nodes.get(samples[i]);
    if (!n) continue;
    const cf = n.callFrame;
    const file = String(cf.url || '').split('/').pop() || '(native)';
    const key = `${cf.functionName || '(anon)'} ${file}:${cf.lineNumber + 1}`;
    self.set(key, (self.get(key) || 0) + (dt[i] || 0) / 1000);
  }
  // 関数名だけでも合算(同じ名前が複数行に分かれるため)
  const byName = new Map();
  for (const [k, v] of self) {
    const name = k.split(' ')[0];
    byName.set(name, (byName.get(name) || 0) + v);
  }
  const top = (m, n) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => [k, Math.round(v)]);
  // 重い組み込み関数(レイアウトを読ませる等)を、誰が呼んだかで合計
  const parent = new Map();
  for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
  const watch = new Set(['getBoundingClientRect', 'getComputedStyle', 'offsetWidth', 'offsetHeight', 'clientWidth', 'scrollHeight', 'getClientRects', 'elementFromPoint']);
  const callers = new Map();
  for (let i = 0; i < samples.length; i += 1) {
    const n = nodes.get(samples[i]);
    if (!n || !watch.has(n.callFrame.functionName)) continue;
    const pnode = nodes.get(parent.get(n.id));
    const pp = pnode ? nodes.get(parent.get(pnode.id)) : null;
    const k = `${n.callFrame.functionName}<-${pnode?.callFrame.functionName || '?'}<-${pp?.callFrame.functionName || '?'}`;
    callers.set(k, (callers.get(k) || 0) + (dt[i] || 0) / 1000);
  }
  // 含み時間(その関数の下で使われた時間・同じ名前は1サンプル1回)
  const incl = new Map();
  for (let i = 0; i < samples.length; i += 1) {
    const seen = new Set();
    let id = samples[i];
    while (id !== undefined) {
      const n = nodes.get(id);
      if (!n) break;
      const nm = n.callFrame.functionName;
      if (nm && !nm.startsWith('(') && !seen.has(nm)) {
        seen.add(nm);
        incl.set(nm, (incl.get(nm) || 0) + (dt[i] || 0) / 1000);
      }
      id = parent.get(id);
    }
  }
  // MEASURE_FOCUS=関数名: その関数の下で使われた時間を、直下の子ごと・一番上(自分時間)ごとに分ける
  const focus = process.env.MEASURE_FOCUS || '';
  const focusChild = new Map();
  const focusLeaf = new Map();
  if (focus) {
    for (let i = 0; i < samples.length; i += 1) {
      const chain = [];
      let id = samples[i];
      while (id !== undefined) {
        const n = nodes.get(id);
        if (!n) break;
        chain.push(n.callFrame.functionName || '(anon)');
        id = parent.get(id);
      }
      const at = chain.indexOf(focus);
      if (at < 0) continue;
      const child = at > 0 ? chain[at - 1] : '(self)';
      focusChild.set(child, (focusChild.get(child) || 0) + (dt[i] || 0) / 1000);
      focusLeaf.set(chain[0], (focusLeaf.get(chain[0]) || 0) + (dt[i] || 0) / 1000);
    }
  }
  return { topSelf: top(self, 40), topByName: top(byName, 25), layoutReadCallers: top(callers, 15), topInclusive: top(incl, 40), focusChild: top(focusChild, 25), focusLeaf: top(focusLeaf, 25) };
}

/** ページの描画スレッドで、描画系(スタイル・レイアウト・塗り・合成)と JS の時間を名前ごとに合計する */
function summarizeTrace(events) {
  // 一番忙しいスレッド=会場のメインスレッド
  const busy = new Map();
  for (const e of events) {
    if (e.ph === 'X' && e.name === 'RunTask') busy.set(`${e.pid}:${e.tid}`, (busy.get(`${e.pid}:${e.tid}`) || 0) + (e.dur || 0));
  }
  const main = [...busy.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const names = ['UpdateLayoutTree', 'Layout', 'Paint', 'PrePaint', 'Layerize', 'UpdateLayer', 'CompositeLayers', 'Commit',
    'FunctionCall', 'EvaluateScript', 'TimerFire', 'FireAnimationFrame', 'EventDispatch', 'ParseHTML', 'MajorGC', 'MinorGC',
    'V8.GC_SCAVENGER', 'RunTask', 'HitTest', 'IntersectionObserverController::computeIntersections', 'ScheduleStyleRecalculation',
    'InvalidateLayout', 'Decode Image', 'Decode LazyPixelRef', 'ImageDecodeTask', 'PaintImage', 'RasterTask'];
  /** @type {Record<string, {ms:number,n:number}>} */
  const out = {};
  let forcedLayout = 0;
  let forcedStyle = 0;
  for (const e of events) {
    if (e.ph !== 'X' || `${e.pid}:${e.tid}` !== main) continue;
    if (!names.includes(e.name)) continue;
    const o = (out[e.name] ||= { ms: 0, n: 0 });
    o.ms += (e.dur || 0) / 1000;
    o.n += 1;
    if (e.name === 'Layout' && e.args?.beginData?.stackTrace) forcedLayout += (e.dur || 0) / 1000;
    if (e.name === 'UpdateLayoutTree' && e.args?.beginData?.stackTrace) forcedStyle += (e.dur || 0) / 1000;
  }
  for (const k of Object.keys(out)) out[k].ms = Math.round(out[k].ms);
  // 名前を決め打ちしない合計(メインスレッドの全 X イベント・入れ子込み)
  const all = new Map();
  for (const e of events) {
    if (e.ph !== 'X' || `${e.pid}:${e.tid}` !== main) continue;
    all.set(e.name, (all.get(e.name) || 0) + (e.dur || 0) / 1000);
  }
  out.__all = Object.fromEntries([...all.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, v]) => [k, Math.round(v)]));
  // 強制レイアウトの呼び出し元(JS の中でレイアウトを読ませた所)
  const forcedBy = new Map();
  for (const e of events) {
    if (e.ph !== 'X' || `${e.pid}:${e.tid}` !== main) continue;
    if (e.name !== 'Layout' && e.name !== 'UpdateLayoutTree') continue;
    const st = e.args?.beginData?.stackTrace;
    if (!Array.isArray(st) || !st.length) continue;
    const top = st[0];
    const k = `${e.name}<-${top.functionName || '(anon)'}`;
    forcedBy.set(k, (forcedBy.get(k) || 0) + (e.dur || 0) / 1000);
  }
  // 上の段の仕事(RunTask)を、どこから頼まれた仕事か(src_func)ごとに合計し、中で何をしたか(子)の内訳を付ける
  const bySrc = new Map();
  for (const e of events) {
    if (e.ph !== 'X' || `${e.pid}:${e.tid}` !== main || e.name !== 'RunTask') continue;
    const a = e.args?.src_func || e.args?.task?.posted_from?.function_name || e.args?.posted_from?.function_name || '';
    const f = e.args?.src_file || e.args?.task?.posted_from?.file_name || '';
    const k = `${String(f).split('/').pop()}#${a}`;
    bySrc.set(k, (bySrc.get(k) || 0) + (e.dur || 0) / 1000);
  }
  out.__bySrc = Object.fromEntries([...bySrc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => [k, Math.round(v)]));
  return {
    byName: out,
    forcedLayoutMs: Math.round(forcedLayout),
    forcedStyleMs: Math.round(forcedStyle),
    forcedBy: [...forcedBy.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => [k, Math.round(v)]),
  };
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

  // 1) 記録を種まき(会場は開かずに)
  const seed = await context.newPage();
  await seed.goto(`chrome-extension://${extId}/yt-venue.html`, { waitUntil: 'domcontentloaded' });
  const t0 = Date.now();
  report.prefillRes = await seed.evaluate(async ({ n, ppl, vid, face }) => {
    const batch = 200;
    let added = 0;
    for (let i = 0; i < n; i += batch) {
      const items = [];
      for (let j = i; j < Math.min(n, i + batch); j += 1) {
        const u = j % ppl;
        items.push({
          id: `pre${j}`,
          name: `応援${u}`,
          text: `コメント ${j} ${'わこつ'.repeat(1 + (j % 4))}`,
          channelId: `UC${String(u).padStart(22, 'a')}`,
          iconUrl: face ? `${face[0]}${u}${face[1]}` : '',
          postedAtMs: Date.now() - (n - j) * 150,
        });
      }
      const res = await chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId: vid, items } });
      added += Number(res?.addedCount || 0);
    }
    return { added };
  }, { n: prefill, ppl: people, vid: videoId, face: fakeYtFaceParts });
  report.prefillMs = Date.now() - t0;
  report.influenceSeed = await seedInfluence(seed, 'yt');

  // 2) 会場を開く(遅い PC の条件で)
  const page = await context.newPage();
  await page.addInitScript(() => {
    const w = /** @type {any} */ (window);
    w.__lt = [];
    w.__rafGap = [];
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) w.__lt.push({ dur: e.duration, at: e.startTime });
      }).observe({ type: 'longtask', buffered: true });
    } catch { /* 測れない環境は飛ばす */ }
    // 吹き出しが何個出たか(会場の層に足された .nlsb-bubble を数える)
    w.__bubbleAdds = 0;
    try {
      new MutationObserver((ms) => {
        for (const m of ms) for (const n of m.addedNodes) if (n instanceof HTMLElement && n.classList.contains('nlsb-bubble')) w.__bubbleAdds += 1;
      }).observe(document.documentElement, { childList: true, subtree: true });
    } catch { /* 測れない環境は飛ばす */ }
    let last = 0;
    const tick = (now) => {
      if (last && now - last > 50) w.__rafGap.push(Math.round(now - last));
      last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    // 保存の変化の知らせ(onChanged)が、どのキーで・どれだけの大きさで来ているか
    w.__chg = {};
    try {
      chrome.storage.onChanged.addListener((changes, area) => {
        for (const [k, v] of Object.entries(changes)) {
          const kk = `${area}:${k.replace(/[0-9a-zA-Z_-]{8,}$/, '*')}`;
          const o = (w.__chg[kk] ||= { n: 0, kb: 0 });
          o.n += 1;
          try { o.kb += Math.round(JSON.stringify(v.newValue ?? null).length / 1024); } catch { /* 測れない環境は飛ばす */ }
        }
      });
    } catch { /* 測れない環境は飛ばす */ }
  });
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  if (String(process.env.MEASURE_REDUCED || '') === '1') {
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    report.reducedMotion = true;
  }
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 1000 });
  await cdp.send('Profiler.start');
  const wantAlloc = String(process.env.MEASURE_ALLOC || '') === '1';
  if (wantAlloc) {
    await cdp.send('HeapProfiler.enable');
    await cdp.send('HeapProfiler.startSampling', { samplingInterval: 32768, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
  }
  /** @type {any[]} */
  const traceEvents = [];
  const wantTrace = String(process.env.MEASURE_TRACE || '1') === '1';
  if (wantTrace) {
    cdp.on('Tracing.dataCollected', (e) => { for (const ev of e.value) traceEvents.push(ev); });
    await cdp.send('Tracing.start', {
      categories: process.env.MEASURE_TRACE_CATS || 'devtools.timeline,disabled-by-default-devtools.timeline',
      transferMode: 'ReportEvents',
    });
  }
  const openAt = Date.now();
  await page.goto(`chrome-extension://${extId}/yt-venue.html?vid=${encodeURIComponent(videoId)}`, { waitUntil: 'domcontentloaded' });

  // 3) コメントを流し続ける(種まきページから・会場とは別の窓)
  const flood = seed.evaluate(async ({ ms, perSec, ppl, vid, startAt, face }) => {
    const perTick = Math.max(1, Math.round(perSec * 0.25));
    let n = startAt;
    const t = performance.now();
    await new Promise((resolve) => {
      const timer = setInterval(() => {
        const items = [];
        for (let i = 0; i < perTick; i += 1) {
          const id = n;
          n += 1;
          // 7割は常連・3割は初めての人
          const u = id % 10 < 7 ? id % ppl : ppl + id;
          items.push({
            id: `live${id}`,
            name: `応援${u}`,
            text: `ライブ ${id} おめでとう`,
            channelId: `UC${String(u).padStart(22, 'a')}`,
          iconUrl: face ? `${face[0]}${u}${face[1]}` : '',
            postedAtMs: Date.now(),
          });
        }
        chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId: vid, items } }).catch(() => {});
        if (performance.now() - t >= ms) {
          clearInterval(timer);
          resolve(null);
        }
      }, 250);
    });
    return { sent: n - startAt };
  }, { ms: floodMs, perSec: rate, ppl: people, vid: videoId, startAt: prefill, face: fakeYtFaceParts });
  const influenceFlow = flowInfluence(seed, 'yt', floodMs);
  report.flood = await flood;
  report.influence = await influenceFlow;
  await page.waitForTimeout(2000);

  const { profile } = await cdp.send('Profiler.stop');
  if (wantAlloc) {
    const { profile: hp } = await cdp.send('HeapProfiler.stopSampling');
    // 関数ごとの割り当て量(自分の分・MB)と含み
    const self = new Map();
    const incl = new Map();
    const walk = (n, stack) => {
      const nm = n.callFrame.functionName || '(anon)';
      const sz = n.selfSize || 0;
      self.set(nm, (self.get(nm) || 0) + sz);
      const st = stack.includes(nm) ? stack : [...stack, nm];
      for (const x of st) incl.set(x, (incl.get(x) || 0) + sz);
      for (const c of n.children || []) walk(c, st);
    };
    walk(hp.head, []);
    const top = (m) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, v]) => [k, Math.round(v / 1048576 * 10) / 10]);
    report.allocSelfMB = top(self);
    report.allocInclMB = top(incl);
  }
  if (wantTrace) {
    const done = new Promise((r) => cdp.once('Tracing.tracingComplete', r));
    await cdp.send('Tracing.end');
    await done;
    report.render = summarizeTrace(traceEvents);
    if (process.env.MEASURE_TRACE_DUMP) writeFileSync(resolve(process.env.MEASURE_TRACE_DUMP), JSON.stringify(traceEvents));
  }
  report.wallMs = Date.now() - openAt;
  report.profile = summarizeProfile(profile);
  report.page = await page.evaluate(() => {
    const w = /** @type {any} */ (window);
    const durs = (w.__lt || []).map((e) => e.dur);
    const gaps = w.__rafGap || [];
    const sum = (a) => Math.round(a.reduce((x, y) => x + y, 0));
    return {
      longTasks: durs.length,
      longSumMs: sum(durs),
      longMaxMs: Math.round(durs.reduce((a, b) => Math.max(a, b), 0)),
      longOver200: durs.filter((d) => d > 200).length,
      rafGapsOver100: gaps.filter((g) => g > 100).length,
      rafGapMaxMs: gaps.reduce((a, b) => Math.max(a, b), 0),
      rafGapSumMs: sum(gaps),
      domNodes: document.querySelectorAll('*').length,
      shim: (() => {
        const d = /** @type {any} */ (globalThis).__ytNicoShimDiag;
        return d ? { builds: d.builds, buildReused: d.buildReused, notified: d.notified, notifyCoalesced: d.notifyCoalesced } : null;
      })(),
      bubblesNow: document.querySelectorAll('.nlsb-bubble').length,
      bubbleAdds: w.__bubbleAdds,
      imgSrcKinds: (() => {
        const m = {};
        for (const im of document.querySelectorAll('img')) {
          const src = String(im.getAttribute('src') || '');
          const k = src.startsWith('data:') ? src.slice(0, 18) : src.startsWith('blob:') ? 'blob:' : src.replace(/^(https?:\/\/[^/]+|chrome-extension:\/\/[^/]+).*/, '$1').slice(0, 40);
          m[k] = (m[k] || 0) + 1;
        }
        return m;
      })(),
      storageChanges: Object.entries(w.__chg || {}).sort((a, b) => b[1].kb - a[1].kb).slice(0, 15),
      canvases: [...document.querySelectorAll('canvas')].map((c) => `${c.className || c.id}:${c.width}x${c.height}`),
      animations: (() => {
        const m = {};
        for (const a of document.getAnimations()) {
          const el = /** @type {any} */ (a.effect)?.target;
          const k = `${a.animationName || a.constructor.name}@${el?.className?.toString?.().split(' ')[0] || el?.tagName || ''}`;
          m[k] = (m[k] || 0) + 1;
        }
        return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 15);
      })(),
      willChange: (() => {
        const m = {};
        for (const el of document.querySelectorAll('*')) {
          const cs = getComputedStyle(el);
          if (cs.willChange !== 'auto' || cs.backdropFilter !== 'none' || cs.filter !== 'none') {
            const k = `${el.className?.toString?.().split(' ')[0] || el.tagName}|wc=${cs.willChange}|bf=${cs.backdropFilter !== 'none'}|f=${cs.filter !== 'none'}`;
            m[k] = (m[k] || 0) + 1;
          }
        }
        return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 15);
      })(),
      seats: document.querySelectorAll('.nlsb-seat, [class*="seat"]').length,
    };
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  try {
    await cdp.send('LayerTree.enable');
    const layers = await new Promise((resolve) => {
      cdp.once('LayerTree.layerTreeDidChange', (e) => resolve(e.layers || []));
      setTimeout(() => resolve(null), 3000);
    });
    report.layerCount = Array.isArray(layers) ? layers.length : null;
    if (Array.isArray(layers)) {
      const m = {};
      for (const l of layers) {
        const k = String(l.nodeId ? 'node' : 'other') + ':' + (l.drawsContent ? 'draw' : 'nodraw');
        m[k] = (m[k] || 0) + 1;
      }
      report.layerKinds = m;
      report.layerBigPx = layers.filter((l) => l.drawsContent).map((l) => Math.round(l.width * l.height)).sort((a, b) => b - a).slice(0, 8);
    }
  } catch (err) { report.layerErr = String(err); }
  mkdirSync(dirname(shotPath), { recursive: true });
  await page.screenshot({ path: shotPath }).catch(() => {});
} finally {
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(report, null, 2));
  const { profile, ...rest } = report;
  console.log(JSON.stringify(rest, null, 2));
  if (profile) {
    console.log('--- 関数名ごとの自分時間(ms) ---');
    for (const [k, v] of profile.topByName) console.log(String(v).padStart(7), k);
    console.log('--- 行ごと ---');
    for (const [k, v] of profile.topSelf) console.log(String(v).padStart(7), k);
  }
  await context.close().catch(() => {});
}
