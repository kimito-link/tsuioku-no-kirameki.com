// コメビュ(comeview.html / yt-comeview.html)を、にぎわう配信の記録+流れ続けるコメントの中で
// 遅い PC(CPU を N 倍遅く)で長く開き、固まり・メモリの増え方・取りこぼしを測る。読み上げ ON で動かす。
//
// 使い方(クラウドは画面が無いので xvfb-run を付ける):
//   MEASURE_TARGET=nico EXT_DIR=extension CPU_THROTTLE=4 xvfb-run -a node scripts/measure-comeview-load.mjs
//   MEASURE_TARGET=yt   EXT_DIR=extension CPU_THROTTLE=4 xvfb-run -a node scripts/measure-comeview-load.mjs
// 主な環境変数:
//   MEASURE_TARGET    nico(comeview.html・記録は IndexedDB+テール)/ yt(yt-comeview.html・YouTube の記録)
//   MEASURE_PREFILL   先に入れておく行数(既定 30000)
//   MEASURE_PEOPLE    その行を書いた人数(既定 1500)
//   MEASURE_RATE      流し込む 1秒あたりの件数(既定 30)
//   MEASURE_MS        流し込む時間(既定 300000=5分)
//   MEASURE_SAMPLE_MS ヒープ・DOM を測る間隔(既定 30000・測る前にゴミ集めをする)
//   MEASURE_TRACE     1 なら描画スレッドの内訳(スタイル・配置・塗り・JS)も取る
//   MEASURE_PROFILE   1 なら CPU プロファイル(関数ごとの自分時間)も取る(関数の比較は CPU_THROTTLE=1 で)
//   MEASURE_OUT       結果 JSON の置き場(既定 .artifacts/comeview-load-<target>.json)
//   MEASURE_EXTRA_CSS 試しに足す CSS(見た目を変えない直しの候補を、拡張を書き換えずに比べる)
// 読み上げ: 偽の VOICEVOX をこのスクリプトが立てる(本物の 50021 には触らない)。拡張は一時フォルダへ写し、
//   接続先のポートだけ書き換える。声は無音の短い WAV。読み上げは ?voice=1 で ON にして開く。
// 出るもの: 長い仕事(50ms 超)の数・合計・最長(1分ごとも)、rAF の途切れ、ヒープ・DOM ノード・listener 数の推移、
//   流した件数 / コメビュに出た件数 / 読み上げ待ちに入った件数・捨てた件数。
import { chromium } from 'playwright';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { computePseudoLvForVideoId } from '../src/lib/youtube/ytPseudoLv.js';
import { browserWindow } from './lib/browser-window.mjs';
import { flowInfluence, seedInfluence } from './lib/influence-flow.mjs';

const target = process.env.MEASURE_TARGET === 'yt' ? 'yt' : 'nico';
const extSrc = resolve(process.env.EXT_DIR || 'extension');
const throttle = Number(process.env.CPU_THROTTLE || 4);
const floodMs = Number(process.env.MEASURE_MS || 300000);
const prefill = Number(process.env.MEASURE_PREFILL || 30000);
const people = Number(process.env.MEASURE_PEOPLE || 1500);
const rate = Number(process.env.MEASURE_RATE || 30);
const sampleMs = Number(process.env.MEASURE_SAMPLE_MS || 30000);
const wantProfile = String(process.env.MEASURE_PROFILE || '') === '1';
const outPath = resolve(process.env.MEASURE_OUT || `.artifacts/comeview-load-${target}.json`);
const videoId = process.env.MEASURE_VIDEO || 'cvBench0001';
const nicoLv = 'lv900000777';
const lv = target === 'yt' ? computePseudoLvForVideoId(videoId) : nicoLv;

// ---- 偽の VOICEVOX(ポートは毎回別・本物の 50021 は使わない) ----
let enginePort = 0;
function wav(secLen = 0.5) {
  const n = Math.floor(24000 * secLen);
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(24000, 24);
  b.writeUInt32LE(48000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  return b;
}
const WAV = wav(0.5);
const engineStats = { audioQuery: 0, synthesis: 0 };
const engine = http.createServer((req, res) => {
  const u = new URL(req.url || '/', 'http://x');
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
  req.on('data', () => {});
  req.on('end', () => {
    const p = u.pathname;
    const json = (v) => { res.writeHead(200, { ...cors, 'content-type': 'application/json' }); res.end(JSON.stringify(v)); };
    if (p === '/version') return json('0.25.0');
    if (p === '/speakers') return json([{ name: 'A', speaker_uuid: 'u', styles: [{ id: 1, name: 'n' }, { id: 2, name: 'm' }] }]);
    if (p === '/supported_devices') return json({ cpu: true, cuda: false, dml: false });
    if (p === '/engine_manifest') return json({ supported_features: { streaming_synthesis: false } });
    if (p === '/initialize_speaker') { res.writeHead(204, cors); res.end(); return; }
    if (p === '/is_initialized_speaker') return json(true);
    if (p === '/audio_query') {
      engineStats.audioQuery += 1;
      return json({ accent_phrases: [], speedScale: 1, pitchScale: 0, intonationScale: 1, volumeScale: 1, prePhonemeLength: 0.1, postPhonemeLength: 0.1, outputSamplingRate: 24000, outputStereo: false, kana: '' });
    }
    if (p === '/synthesis') {
      engineStats.synthesis += 1;
      setTimeout(() => { res.writeHead(200, { ...cors, 'content-type': 'audio/wav' }); res.end(WAV); }, 150);
      return undefined;
    }
    res.writeHead(404, cors); res.end();
    return undefined;
  });
});
for (let tries = 0; !enginePort; tries += 1) {
  const port = 51000 + Math.floor(Math.random() * 4000);
  try {
    await new Promise((r, j) => { engine.once('error', j); engine.listen(port, '127.0.0.1', () => r(null)); });
    enginePort = port;
  } catch (err) {
    if (tries > 20) throw err; // 他の計測が使っているポートなら別の番号で
  }
}

// ---- 拡張の写し(VOICEVOX の接続先だけ書き換える) ----
const extDir = mkdtempSync(join(os.tmpdir(), 'nl-comeview-ext-'));
cpSync(extSrc, extDir, { recursive: true });
(function walk(dir) {
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, ent.name);
    if (ent.isDirectory()) walk(p);
    else if (/\.(js|json|html)$/.test(ent.name)) {
      const s = readFileSync(p, 'utf8');
      if (s.includes('50021')) writeFileSync(p, s.split('50021').join(String(enginePort)));
    }
  }
})(extDir);

const context = await chromium.launchPersistentContext('', {
  ...browserWindow(),
  viewport: { width: 420, height: 720 },
  args: [
    `--disable-extensions-except=${extDir}`,
    `--load-extension=${extDir}`,
    '--disable-features=DisableLoadExtensionCommandLineSwitch',
    '--enable-precise-memory-info',
    '--autoplay-policy=no-user-gesture-required',
    // 流し込み役のページは裏のタブなので、タイマーを間引かせない(間引かれると流した件数が 1/4 になる)
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    '--no-first-run',
    '--no-default-browser-check',
  ],
});

// 顔の画像(ニコニコの CDN)は外へ取りに行かず、小さな画像で答える(測る中身を外の通信に左右させない)
const PNG1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
await context.route(/^https:\/\/[^/]*nimg\.jp\//, (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG1 }));
/** @type {Record<string, any>} */
const report = { at: new Date().toISOString(), target, extSrc, throttle, floodMs, prefill, people, rate, lv };

function summarizeProfile(profile) {
  const nodes = new Map();
  for (const n of profile.nodes) nodes.set(n.id, n);
  const parent = new Map();
  for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
  const self = new Map();
  const incl = new Map();
  const dt = profile.timeDeltas || [];
  const samples = profile.samples || [];
  for (let i = 0; i < samples.length; i += 1) {
    const n = nodes.get(samples[i]);
    if (!n) continue;
    const cf = n.callFrame;
    const file = String(cf.url || '').split('/').pop() || '(native)';
    const key = `${cf.functionName || '(anon)'} ${file}:${cf.lineNumber + 1}:${cf.columnNumber + 1}`;
    self.set(key, (self.get(key) || 0) + (dt[i] || 0) / 1000);
    const seen = new Set();
    let id = samples[i];
    while (id !== undefined) {
      const m = nodes.get(id);
      if (!m) break;
      const nm = m.callFrame.functionName;
      if (nm && !nm.startsWith('(') && !seen.has(nm)) {
        seen.add(nm);
        incl.set(nm, (incl.get(nm) || 0) + (dt[i] || 0) / 1000);
      }
      id = parent.get(id);
    }
  }
  const top = (m, n) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => [k, Math.round(v)]);
  return { topSelf: top(self, 30), topInclusive: top(incl, 30) };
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** 固まったページの evaluate は返ってこないので、待つ上限を付ける(超えたら「応答なし」として記録) */
const within = (p, ms, what) => Promise.race([p, new Promise((_, j) => setTimeout(() => j(new Error(`${what}: ${ms}ms 応答なし`)), ms))]);

try {
  const deadline = Date.now() + 30000;
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  while (!sw && Date.now() < deadline) {
    await sleep(100);
    sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  }
  if (!sw) throw new Error('service worker が見つからない');
  const extId = new URL(sw.url()).host;

  // 1) 記録を種まき(コメビュは開かずに)。種まき・流し込みは軽い拡張ページから行う。
  const seed = await context.newPage();
  await seed.goto(`chrome-extension://${extId}/manifest.json`, { waitUntil: 'domcontentloaded' });
  const t0 = Date.now();
  if (target === 'yt') {
    report.prefillRes = await seed.evaluate(async ({ n, ppl, vid }) => {
      const batch = 200;
      let added = 0;
      for (let i = 0; i < n; i += batch) {
        const items = [];
        for (let j = i; j < Math.min(n, i + batch); j += 1) {
          const u = j % ppl;
          items.push({ id: `pre${j}`, name: `応援${u}`, text: `コメント ${j} ${'わこつ'.repeat(1 + (j % 4))}`, channelId: `UC${String(u).padStart(22, 'a')}`, postedAtMs: Date.now() - (n - j) * 150 });
        }
        const res = await chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId: vid, items } });
        added += Number(res?.addedCount || 0);
      }
      // 「最後に見た配信」にしておく(横の欄と同じ入口)
      return { added };
    }, { n: prefill, ppl: people, vid: videoId });
  } else {
    report.prefillRes = await seed.evaluate(async ({ n, ppl, lid }) => {
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open('nls_comment_db_v1', 1);
        req.onupgradeneeded = () => {
          const d = req.result;
          if (!d.objectStoreNames.contains('comments')) {
            const s = d.createObjectStore('comments', { keyPath: 'id', autoIncrement: true });
            s.createIndex('byLive', 'liveId', { unique: false });
            s.createIndex('byDkey', 'dkey', { unique: false });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const now = Date.now();
      const batch = 2000;
      for (let i = 0; i < n; i += batch) {
        await new Promise((resolve, reject) => {
          const tx = db.transaction('comments', 'readwrite');
          const st = tx.objectStore('comments');
          for (let j = i; j < Math.min(n, i + batch); j += 1) {
            const u = j % ppl;
            const no = String(j + 1);
            const text = `コメント ${j} ${'わこつ'.repeat(1 + (j % 4))}`;
            st.add({ liveId: lid, dkey: `${lid}|${no}|${text}`, commentNo: no, text, userId: String(10000000 + u), nickname: `応援${u}`, capturedAt: now - (n - j) * 150 });
          }
          tx.oncomplete = () => resolve(null);
          tx.onerror = () => reject(tx.error);
        });
      }
      db.close();
      await chrome.storage.local.set({ nls_last_watch_url: `https://live.nicovideo.jp/watch/${lid}` });
      return { added: n };
    }, { n: prefill, ppl: people, lid: lv });
  }
  report.prefillMs = Date.now() - t0;
  report.influenceSeed = await seedInfluence(seed, target === 'yt' ? 'yt' : 'nico');

  // 2) コメビュを開く(遅い PC の条件で・読み上げ ON)
  const page = await context.newPage();
  if (process.env.MEASURE_EXTRA_CSS) {
    await page.addInitScript((css) => {
      document.addEventListener('DOMContentLoaded', () => {
        const st = document.createElement('style');
        st.textContent = css;
        document.head.appendChild(st);
      });
    }, process.env.MEASURE_EXTRA_CSS);
  }
  await page.addInitScript(() => {
    const w = /** @type {any} */ (window);
    w.__lt = [];
    w.__rafGap = [];
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) w.__lt.push({ dur: e.duration, at: e.startTime });
      }).observe({ type: 'longtask', buffered: true });
    } catch { /* 測れない環境は飛ばす */ }
    // コメビュに出た行(data-cv-key)を、流し込んだ行の目印で数える
    w.__shownLive = new Set();
    w.__rowAdds = 0;
    try {
      new MutationObserver((ms) => {
        for (const m of ms) {
          for (const n of m.addedNodes) {
            if (!(n instanceof HTMLElement)) continue;
            const els = n.matches?.('[data-cv-key]') ? [n] : [];
            for (const el of els) {
              w.__rowAdds += 1;
              const t = el.textContent || '';
              const mm = t.match(/ライブ (\d+)/);
              if (mm) w.__shownLive.add(mm[1]);
            }
          }
        }
      }).observe(document, { childList: true, subtree: true });
    } catch { /* 測れない環境は飛ばす */ }
    let last = 0;
    const tick = (now) => {
      if (last && now - last > 50) w.__rafGap.push(Math.round(now - last));
      last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    // VOICEVOX が無い PC 用の保険: speechSynthesis を即終わる偽物に(コメビュは VOICEVOX だけだが念のため)
    try {
      const fake = {
        speaking: false, pending: false, paused: false,
        speak(u) { setTimeout(() => { try { u.onstart?.(); u.onend?.(); } catch { /* no-op */ } }, 10); },
        cancel() {}, pause() {}, resume() {}, getVoices() { return []; }, addEventListener() {}, removeEventListener() {},
      };
      Object.defineProperty(window, 'speechSynthesis', { value: fake, configurable: true });
    } catch { /* no-op */ }
  });
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  if (wantProfile) {
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 1000 });
    await cdp.send('Profiler.start');
  }
  /** @type {any[]} */
  const traceEvents = [];
  const wantTrace = String(process.env.MEASURE_TRACE || '') === '1';
  if (wantTrace) {
    cdp.on('Tracing.dataCollected', (e) => { for (const ev of e.value) traceEvents.push(ev); });
    await cdp.send('Tracing.start', { categories: 'devtools.timeline,disabled-by-default-devtools.timeline', transferMode: 'ReportEvents' });
  }
  const pageName = target === 'yt' ? 'yt-comeview.html' : 'comeview.html';
  const openAt = Date.now();
  await page.goto(`chrome-extension://${extId}/${pageName}?lv=${lv}&voice=1`, { waitUntil: 'domcontentloaded' });

  // 3) ヒープ・DOM・listener を一定間隔で測る(測る前にゴミ集め)
  /** @type {any[]} */
  const samples = [];
  const takeSample = async (label) => {
    try {
      await within(cdp.send('HeapProfiler.collectGarbage'), 20000, 'gc');
      const { metrics } = await within(cdp.send('Performance.getMetrics'), 20000, 'metrics');
      const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
      const pg = await within(page.evaluate(() => {
        const w = /** @type {any} */ (window);
        return {
          rows: document.querySelectorAll('#cvList [data-cv-key]').length,
          shownLive: w.__shownLive.size,
          longTasks: w.__lt.length,
          count: document.getElementById('cvCount')?.textContent || '',
          // 画面に付いている要素の数(Nodes との差=外れたのにまだ残っている要素)・動いている演出・画像
          liveEls: document.getElementsByTagName('*').length,
          anims: document.getAnimations().length,
          imgs: document.images.length,
        };
      }), 20000, 'sample');
      samples.push({
        label,
        tSec: Math.round((Date.now() - openAt) / 1000),
        heapMB: Math.round((m.JSHeapUsedSize / 1048576) * 10) / 10,
        nodes: m.Nodes,
        listeners: m.JSEventListeners,
        docs: m.Documents,
        ...pg,
      });
    } catch (err) {
      samples.push({ label, err: String(err) });
    }
  };
  await sleep(5000);
  await takeSample('open+5s');

  // 4) コメントを流し続ける。拡張のページは全部同じ描画スレッドに乗るので、ページの中のタイマーで流すと
  //    コメビュが固まった分だけ流す側も止まり「流した件数」が減る(実際の視聴ページは別のスレッド)。
  //    そこで時計は Node 側で持ち、0.25秒ごとに「その時刻までに届くはずの件数」を作って渡す(遅れたら次にまとめて渡す)。
  //    ニコ生は記録側と同じく service worker(別スレッド)からテール書き込み+200件ごとに IndexedDB へ畳み込み、
  //    YouTube は記録の口(YT_CHAT_ITEMS)へ送る。
  if (target === 'nico') {
    await sw.evaluate(async ({ lid }) => {
      const g = /** @type {any} */ (globalThis);
      g.__cvTail = [];
      g.__cvDb = await new Promise((resolve, reject) => {
        const req = indexedDB.open('nls_comment_db_v1', 1);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      g.__cvPush = async (rows) => {
        const tKey = `nls_ctail_${lid}`;
        g.__cvTail = g.__cvTail.concat(rows);
        if (g.__cvTail.length >= 200) {
          const fold = g.__cvTail;
          g.__cvTail = [];
          await new Promise((resolve) => {
            const tx = g.__cvDb.transaction('comments', 'readwrite');
            const st = tx.objectStore('comments');
            for (const r of fold) st.add({ ...r, dkey: `${lid}|${r.commentNo}|${r.text}` });
            tx.oncomplete = () => resolve(null);
            tx.onerror = () => resolve(null);
          });
        }
        await chrome.storage.local.set({ [tKey]: g.__cvTail.slice() });
      };
    }, { lid: lv });
  }
  const floodStart = Date.now();
  let sent = 0;
  let floodDone = false;
  const floodP = (async () => {
    while (Date.now() - floodStart < floodMs) {
      const due = Math.floor(((Date.now() - floodStart) / 1000) * rate);
      const items = [];
      while (sent < due) {
        const id = prefill + sent;
        sent += 1;
        const u = id % 10 < 7 ? id % people : people + id; // 7割は常連・3割は初めての人
        items.push({ id, u, at: Date.now() });
      }
      if (items.length) {
        try {
          if (target === 'yt') {
            // 種まきページはコメビュと同じ描画スレッドなので、返りを待たない(固まっている間は後でまとめて届く)
            void seed.evaluate(({ vid, items: its }) => {
              const yt = its.map(({ id, u, at }) => ({ id: `live${id}`, name: `応援${u}`, text: `ライブ ${id} おめでとう`, channelId: `UC${String(u).padStart(22, 'a')}`, postedAtMs: at }));
              // 視聴ページと同じく返事は待たない(裏方の記録の重さで流す側を止めない)
              chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId: vid, items: yt } }).catch(() => null);
            }, { vid: videoId, items }).catch((err) => { report.floodErr = String(err); });
          } else {
            await sw.evaluate(({ lid, items: its }) => /** @type {any} */ (globalThis).__cvPush(its.map(({ id, u, at }) => ({ liveId: lid, commentNo: String(id + 1), text: `ライブ ${id} おめでとう`, userId: String(10000000 + u), nickname: `応援${u}`, capturedAt: at }))), { lid: lv, items });
          }
        } catch (err) {
          report.floodErr = String(err);
        }
      }
      await sleep(250);
    }
    floodDone = true;
    return { sent };
  })();
  let nextAt = Date.now() + sampleMs;
  while (!floodDone) {
    await sleep(500);
    if (Date.now() >= nextAt) {
      nextAt += sampleMs;
      await takeSample('flood');
    }
  }
  const influenceFlow = flowInfluence(seed, target === 'yt' ? 'yt' : 'nico', floodMs);
  report.flood = await floodP;
  report.influence = await influenceFlow;
  await sleep(8000); // 最後の分が画面に出るのを待つ
  await takeSample('end+8s');
  report.samples = samples;

  if (wantProfile) {
    const { profile } = await within(cdp.send('Profiler.stop'), 60000, 'profile');
    report.profile = summarizeProfile(profile);
  }
  if (wantTrace) {
    const done = new Promise((r) => cdp.once('Tracing.tracingComplete', r));
    await cdp.send('Tracing.end');
    await done;
    report.render = summarizeTrace(traceEvents);
    if (process.env.MEASURE_TRACE_DUMP) writeFileSync(resolve(process.env.MEASURE_TRACE_DUMP), JSON.stringify(traceEvents));
  }
  report.wallMs = Date.now() - openAt;
  report.page = await within(page.evaluate(async () => {
    const w = /** @type {any} */ (window);
    const durs = (w.__lt || []).map((e) => e.dur);
    const ats = (w.__lt || []).map((e) => e.at);
    const gaps = w.__rafGap || [];
    const sum = (a) => Math.round(a.reduce((x, y) => x + y, 0));
    const perMin = {};
    for (let i = 0; i < durs.length; i += 1) {
      const k = Math.floor(ats[i] / 60000);
      const o = (perMin[k] ||= { n: 0, ms: 0, max: 0 });
      o.n += 1; o.ms += Math.round(durs[i]); o.max = Math.max(o.max, Math.round(durs[i]));
    }
    const live = [...w.__shownLive].map(Number);
    let diag = null;
    try { diag = (await chrome.storage.local.get('nls_voice_diag_v1')).nls_voice_diag_v1 || null; } catch { /* no-op */ }
    const pick = (o, ks) => (o ? Object.fromEntries(ks.filter((k) => k in o).map((k) => [k, o[k]])) : null);
    return {
      longTasks: durs.length,
      longSumMs: sum(durs),
      longMaxMs: Math.round(durs.reduce((a, b) => Math.max(a, b), 0)),
      longOver200: durs.filter((d) => d > 200).length,
      longPerMin: perMin,
      rafGapsOver100: gaps.filter((g) => g > 100).length,
      rafGapMaxMs: gaps.reduce((a, b) => Math.max(a, b), 0),
      rowsNow: document.querySelectorAll('#cvList [data-cv-key]').length,
      rowAdds: w.__rowAdds,
      shownLive: live.length,
      shownLiveMin: live.length ? Math.min(...live) : null,
      shownLiveMax: live.length ? Math.max(...live) : null,
      countText: document.getElementById('cvCount')?.textContent || '',
      imgSrcKinds: (() => {
        const m = {};
        for (const im of document.querySelectorAll('img')) {
          const src = String(im.getAttribute('src') || '');
          const k = src.startsWith('data:') ? src.slice(0, 18) : src.startsWith('blob:') ? 'blob:' : src.replace(/^(https?:\/\/[^/]+|chrome-extension:\/\/[^/]+).*/, '$1').slice(0, 40);
          m[k] = (m[k] || 0) + 1;
        }
        return m;
      })(),
      animations: document.getAnimations().length,
      lastRow: (document.querySelector('#cvList')?.lastElementChild?.textContent || '').replace(/\s+/g, ' ').slice(0, 120),
      voice: pick(diag, ['enabled', 'voiceEnqueuedTotal', 'spokenTotal', 'staleDropTotal', 'busySkipTotal', 'backlogSkipTotal', 'readerYieldTotal', 'refreshVoicedTotal', 'queueNow', 'queueMax', 'silenceTotal', 'playbackTimeoutTotal', 'lastEnableFailReason', 'bigBatchTotal']),
      shim: (() => {
        const d = /** @type {any} */ (globalThis).__ytNicoShimDiag;
        return d ? { builds: d.builds, buildJoined: d.buildJoined, buildMsTotal: d.buildMsTotal, buildMsMax: d.buildMsMax, notified: d.notified, notifyCoalesced: d.notifyCoalesced, tailShort: d.tailShort, lastCount: d.lastCount } : null;
      })(),
    };
  }), 120000, 'final');
  report.engine = engineStats;
} finally {
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(report, null, 2));
  const { profile, ...rest } = report;
  console.log(JSON.stringify(rest, null, 2));
  if (profile) {
    console.log('--- 含み時間(ms) ---');
    for (const [k, v] of profile.topInclusive) console.log(String(v).padStart(7), k);
    console.log('--- 自分時間(ms) ---');
    for (const [k, v] of profile.topSelf) console.log(String(v).padStart(7), k);
  }
  await context.close().catch(() => {});
  engine.close();
  try { rmSync(extDir, { recursive: true, force: true }); } catch { /* no-op */ }
}
