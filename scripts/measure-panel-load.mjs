// 横の欄(ニコ生 sidepanel.html / 他サービス yt-sidepanel.html / popup.html)を、大きな記録+流れ続けるコメントの中で開き、
// 遅い PC(CPU を N 倍遅く)で 固まり・メモリ・取りこぼし を測る計器(2026-12-05)。
//
// 使い方(クラウドは画面が無いので xvfb-run を付ける):
//   PANEL=kick EXT_DIR=extension CPU_THROTTLE=4 xvfb-run -a node scripts/measure-panel-load.mjs
//   PANEL=yt ...     (YouTube の配信。流し方は kick と同じ)
//   PANEL=nico ...   (sidepanel.html。記録は NLS_CDB_APPEND で種まき・流し込み=視聴タブと同じ経路)
//   PANEL=popup ...  (popup.html を単独で開く。記録はニコ生と同じ)
// 主な環境変数:
//   MEASURE_PREFILL   先に入れておく行数(既定 40000)
//   MEASURE_PEOPLE    その行を書いた人数(既定 3000)
//   MEASURE_RATE      流し込む 1秒あたりの件数(既定 30)
//   MEASURE_MS        流し込む時間(既定 300000=5分)
//   MEASURE_SAMPLE_MS ヒープ・DOM を記録する間隔(既定 30000)
//   MEASURE_PROFILE   1 で CPU プロファイル(関数の比較は CPU_THROTTLE=1 で取る)
//   MEASURE_RAW       置き場所を渡すと、CPU プロファイルをそのまま書く(DevTools で開ける)
//   MEASURE_FOCUS     関数名: その関数の下の時間を子ごとに分ける
//   MEASURE_OUT       結果 JSON(既定 .artifacts/panel-load-<PANEL>.json)
//   MEASURE_NOPANEL   1 で横の欄を開かない(記録側だけの対照)
//   MEASURE_SW_PROFILE 1 で裏方(service worker)の CPU プロファイルも取る(記録の遅れの犯人探し)
//   MEASURE_GET_KEYS  1 で chrome.storage.local.get を鍵ごとに数える(返事までの時間・受け取った大きさ)
//   MEASURE_STORE     chunk で、ニコ生の記録を本物と同じ形(chrome.storage のチャンク+テール+集計)にする。既定 idb は 2026-06-01 より前の形
//   MEASURE_TOTAL_GAP chunk のとき、索引の total を実際の行数よりこの数だけ多くする(読めた行が足りない記録の再現)
//   MEASURE_ALLOC     1 で割り当ての抜き取り(HeapProfiler.startSampling)。割り当ての多い関数 上位を出す
// 記録側の件数(IndexedDB: ニコ生 nls_comment_db_v1 / 他サービス yt_kirameki_db)も同じ間隔で数え、
//   画面の件数が止まったのが「記録が増えていない」のか「表示が追いついていない」のかを分ける(recorded)。
//   notices は、流しているあいだに画面1つへ届いた storage の知らせの文字数(鍵の種類ごと)。
// 出るもの: 長い仕事(50ms 超)の数・合計・最長(開いた直後 openPhase と流し込み中 flood に分ける)、
//   ヒープと DOM ノード数の推移、流した件数と画面の件数(#count)の差、関数ごとの自分時間 上位。
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { browserWindow } from './lib/browser-window.mjs';
import { fakeYtFaceParts, serveFakeYtFaces } from './lib/fake-yt-faces.mjs';
import { flowInfluence, seedInfluence } from './lib/influence-flow.mjs';
import { readNoticeMeter, startNoticeMeter } from './lib/storage-notice-meter.mjs';

const PANEL = process.env.PANEL || 'kick';
const extDir = resolve(process.env.EXT_DIR || 'extension');
const throttle = Number(process.env.CPU_THROTTLE || 4);
const floodMs = Number(process.env.MEASURE_MS || 300000);
const prefill = Number(process.env.MEASURE_PREFILL || 40000);
const people = Number(process.env.MEASURE_PEOPLE || 3000);
const rate = Number(process.env.MEASURE_RATE || 30);
const sampleMs = Number(process.env.MEASURE_SAMPLE_MS || 30000);
const wantProfile = String(process.env.MEASURE_PROFILE || '') === '1';
const wantAlloc = String(process.env.MEASURE_ALLOC || '') === '1';
const outPath = resolve(process.env.MEASURE_OUT || `.artifacts/panel-load-${PANEL}.json`);
const isNico = PANEL === 'nico' || PANEL === 'popup';
const LV = 'lv349990001';
const chunkStore = isNico && process.env.MEASURE_STORE === 'chunk';
const totalGap = Number(process.env.MEASURE_TOTAL_GAP || 0);
const isYt = PANEL === 'yt';
const KICK_KEY = isYt ? 'panelBench1' : 'kk.benchch.777';
const KICK_URL = isYt ? `https://www.youtube.com/watch?v=${KICK_KEY}` : 'https://kick.com/benchch';

const swPort = 9400 + Math.floor(Math.random() * 500);
const context = await chromium.launchPersistentContext('', {
  ...browserWindow(),
  viewport: { width: 420, height: 900 },
  args: [
    `--disable-extensions-except=${extDir}`,
    `--load-extension=${extDir}`,
    '--disable-features=DisableLoadExtensionCommandLineSwitch',
    '--enable-precise-memory-info',
    '--js-flags=--expose-gc',
    '--no-first-run',
    '--no-default-browser-check',
    ...(process.env.MEASURE_SW_PROFILE === '1' ? [`--remote-debugging-port=${swPort}`] : []),
  ],
});

await serveFakeYtFaces(context);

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
  /** どこから始まった仕事か(一番外側の名前3つ)。同じ関数が別々の合図から呼ばれているのを見分ける */
  const roots = new Map();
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
    const named = chain.filter((nm) => nm !== '(anon)' && !nm.startsWith('(')).reverse().slice(0, 3).join(' > ');
    if (named) roots.set(named, (roots.get(named) || 0) + ms);
    if (focus) {
      const at = chain.indexOf(focus);
      if (at >= 0) {
        const c = at > 0 ? chain[at - 1] : '(self)';
        focusChild.set(c, (focusChild.get(c) || 0) + ms);
      }
    }
  }
  const top = (m, n) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => [k, Math.round(v)]);
  return { topSelf: top(self, 30), topInclusive: top(incl, 80), topRoots: top(roots, 40), focusChild: top(focusChild, 20) };
}

/** 割り当ての抜き取り結果を、関数(名前+場所)ごとの自分の割り当て MB 上位にまとめる */
function summarizeAlloc(head) {
  const self = new Map();
  const walk = (n) => {
    const cf = n.callFrame || {};
    const k = `${cf.functionName || '(anon)'} ${String(cf.url || '').split('/').pop() || '(native)'}:${(cf.lineNumber ?? -1) + 1}:${(cf.columnNumber ?? -1) + 1}`;
    self.set(k, (self.get(k) || 0) + (n.selfSize || 0));
    for (const c of n.children || []) walk(c);
  };
  walk(head);
  return [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, v]) => [k, Math.round(v / 1048576 * 10) / 10]);
}

/** 割り当てを「呼んだ JS の関数」に寄せる(toLowerCase などの組み込みは、呼んだ側の名前で数える) */
function summarizeAllocByCaller(head) {
  const self = new Map();
  const walk = (n, owner) => {
    const cf = n.callFrame || {};
    const isNative = !cf.url;
    const k = isNative && owner ? owner : `${cf.functionName || '(anon)'} ${String(cf.url || '').split('/').pop() || '(native)'}:${(cf.lineNumber ?? -1) + 1}:${(cf.columnNumber ?? -1) + 1}`;
    self.set(k, (self.get(k) || 0) + (n.selfSize || 0));
    for (const c of n.children || []) walk(c, k);
  };
  walk(head, '');
  return [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, v]) => [k, Math.round(v / 1048576 * 10) / 10]);
}

/** 視聴タブの記録と同じ書き方で流す: 1.5秒ごとにテールへ足し、foldAt 行たまったらチャンクへ畳む(ページの中で動く) */
async function floodChunks({ ms, perSec, ppl, LV, startAt, foldAt }) {
  const tailKey = `nls_ctail_${LV}`;
  const idxKey = `nls_cchunk_index_${LV}`;
  const until = performance.now() + ms;
  let n = startAt;
  let tail = [];
  let due = 0;
  while (performance.now() < until) {
    due += perSec * 1.5;
    const now = Date.now();
    for (; due >= 1; due -= 1, n += 1) {
      const u = n % 10 < 7 ? n % ppl : ppl + n;
      tail.push({ commentNo: String(n + 1), text: `ライブ ${n} おめでとう`, userId: String(10000000 + u), nickname: `応援${u}`, avatarUrl: u % 5 < 3 ? `https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/s/${Math.floor((10000000 + u) / 10000)}/${10000000 + u}.jpg` : '', vpos: n * 15, capturedAt: now, arrivalCapture: 'ndgr' });
    }
    await chrome.storage.local.set({ [tailKey]: tail });
    const recent = tail.slice(-50).map((r) => ({ ...r, liveId: LV }));
    const summary = { v: 1, liveId: LV, recordedCount: n, officialCount: n, lastIngestAt: now, updatedAt: now, recent };
    await chrome.storage.local.set({ [`nls_csummary_${LV}`]: summary, [`nls_panel_summary_${LV}`]: summary });
    if (tail.length >= foldAt) {
      const index = (await chrome.storage.local.get(idxKey))[idxKey];
      const seq = Math.max(-1, ...index.seqs) + 1;
      const rows = tail.map((r) => ({ ...r, id: `${LV}-${r.commentNo}`, liveId: LV, is184: false }));
      await chrome.storage.local.set({ [`nls_cchunk_${LV}_${seq}`]: rows, [idxKey]: { ...index, seqs: [...index.seqs, seq], total: index.total + rows.length } });
      tail = [];
      await chrome.storage.local.set({ [tailKey]: tail });
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  return { sent: n - startAt, fail: 0 };
}

/** 裏方(service worker)に生の CDP でつなぐ(Playwright は worker に CDP セッションを開けないため) */
async function attachSw(extId) {
  const list = await (await fetch(`http://127.0.0.1:${swPort}/json/list`)).json();
  const t = list.find((x) => x.type === 'service_worker' && String(x.url).includes(extId) && /background/.test(String(x.url)));
  if (!t) return null;
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const wait = new Map();
  ws.onmessage = (ev) => { const m = JSON.parse(String(ev.data)); if (m.id && wait.has(m.id)) { wait.get(m.id)(m.result); wait.delete(m.id); } };
  const send = (method, params = {}) => new Promise((r) => { id += 1; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
  return { url: t.url, send, close: () => ws.close() };
}

/** 記録側(IndexedDB)の件数を数える(拡張のどの画面からでも同じ置き場が見える) */
const countRecorded = (pg) => pg.evaluate(async ({ isNico, LV, KICK_KEY }) => {
  const open = (name) => new Promise((res, rej) => { const r = indexedDB.open(name); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  try {
    const db = /** @type {IDBDatabase} */ (await open(isNico ? 'nls_comment_db_v1' : 'yt_kirameki_db'));
    if (!db.objectStoreNames.contains('comments')) { db.close(); return -1; }
    const st = db.transaction('comments', 'readonly').objectStore('comments');
    const idx = st.index(isNico ? 'byLive' : 'by_videoId');
    const n = await new Promise((res, rej) => { const r = idx.count(isNico ? LV : KICK_KEY); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    db.close();
    return n;
  } catch (e) { return String(e).slice(0, 80); }
}, { isNico, LV, KICK_KEY });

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
  report.prefillRes = await seed.evaluate(async ({ n, ppl, isNico, isYt, face, LV, KICK_KEY, KICK_URL, chunkStore, totalGap }) => {
    const now = Date.now();
    let last = null;
    if (chunkStore) {
      // 本物の記録と同じ形: チャンク(200行ずつの追記)・索引・記録側が書く集計。流し込みはテール→畳み込み
      const size = 500;
      const seqs = [];
      for (let i = 0; i < n; i += size) {
        const bag = {};
        const rows = [];
        for (let j = i; j < Math.min(n, i + size); j += 1) {
          const u = j % ppl;
          const at = now - (n - j) * 150;
          rows.push({ id: `${LV}-${j + 1}`, liveId: LV, commentNo: String(j + 1), text: `コメント ${j} ${'わこつ'.repeat(1 + (j % 4))}`, userId: String(10000000 + u), nickname: `応援${u}`, avatarUrl: u % 5 < 3 ? `https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/s/${Math.floor((10000000 + u) / 10000)}/${10000000 + u}.jpg` : '', vpos: j * 15, is184: false, capturedAt: at, arrivalCapture: 'ndgr' });
        }
        seqs.push(i / size);
        bag[`nls_cchunk_${LV}_${i / size}`] = rows;
        await chrome.storage.local.set(bag);
      }
      const probe = await chrome.storage.local.get(null);
      last = { keys: Object.keys(probe).filter((k) => k.startsWith('nls_cchunk_')).length };
      await chrome.storage.local.set({
        nls_last_watch_url: `https://live.nicovideo.jp/watch/${LV}`,
        [`nls_cchunk_index_${LV}`]: { v: 1, liveId: LV, seqs, total: n + totalGap, maxPerChunk: size },
        [`nls_cchunk_migrated_${LV}`]: true
      });
    } else if (isNico) {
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
      await chrome.runtime.sendMessage({ type: 'YT_STREAM_META', payload: { videoId: KICK_KEY, title: 'ベンチの配信タイトル', broadcasterName: 'ベンチ配信者', broadcasterChannelId: isYt ? `UC${'z'.repeat(22)}` : 'kk:99999', broadcasterHandle: 'benchch', broadcasterIconUrl: '', concurrentViewers: 1234, startedAt: now - 3600_000, startedAtApprox: false } });
      for (let i = 0; i < n; i += 500) {
        const items = [];
        for (let j = i; j < Math.min(n, i + 500); j += 1) {
          const u = j % ppl;
          items.push({ id: `pre${j}`, channelId: isYt ? `UC${String(u).padStart(22, 'a')}` : `kk:${100000 + u}`, name: `user${u}`, login: `user${u}`, text: `こんにちは ${j}`, iconUrl: isYt && face ? `${face[0]}${u}${face[1]}` : '', badges: [], ts: '', channel: '', color: '', amount: 0, currency: '', postedAtMs: now - (n - j) * 150 });
        }
        last = await chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId: KICK_KEY, chatFilterLabel: '', items } });
      }
    }
    return { last: JSON.stringify(last).slice(0, 200) };
  }, { n: prefill, ppl: people, isNico, isYt, face: fakeYtFaceParts, LV, KICK_KEY, KICK_URL, chunkStore, totalGap });
  report.prefillMs = Date.now() - t0;
  report.influenceSeed = await seedInfluence(seed, isNico ? 'nico' : isYt ? 'yt' : 'kk');

  // 2) 横の欄を開く(遅い PC の条件で)
  const page = await context.newPage();
  await page.addInitScript((getKeys) => {
    const w = /** @type {any} */ (window);
    w.__lt = [];
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) w.__lt.push({ dur: e.duration, at: e.startTime });
      }).observe({ type: 'longtask', buffered: true });
    } catch { /* 測れない環境は飛ばす */ }
    // chrome.storage の set/get を、呼んだ回数と呼び出しの同期部分(複製)の時間で数える
    w.__st = {};
    w.__getKeys = getKeys;
    try {
      for (const area of ['local', 'session']) {
        const a = /** @type {any} */ (chrome.storage)[area];
        for (const fn of ['set', 'get']) {
          const orig = a[fn].bind(a);
          a[fn] = (...args) => {
            const t = performance.now();
            const r = orig(...args);
            const norm = (k) => String(k).replace(/[0-9a-z_.-]*\d{3,}[0-9a-z_.-]*$/i, '*');
            const a0 = args[0];
            // get は MEASURE_GET_KEYS=1 のときだけ鍵ごとに分ける(返事までの時間=裏の置き場の混み具合も足す)
            const keys = fn === 'set' && a0 && typeof a0 === 'object'
              ? Object.keys(a0).map(norm).join('+')
              : fn === 'get' && w.__getKeys
                ? (a0 == null ? '(全部)' : typeof a0 === 'string' ? norm(a0) : Array.isArray(a0) ? (a0.length > 3 ? `[${a0.length}鍵]` : a0.map(norm).join('+')) : `{${Object.keys(a0).length}鍵}`)
                : '';
            const o = (w.__st[`${area}.${fn}${keys ? ` ${keys}` : ''}`] ||= { n: 0, syncMs: 0 });
            o.n += 1;
            o.syncMs += performance.now() - t;
            // 失敗(容量超えなど)も数える。呼び元の catch はそのまま効く
            if (r && typeof r.then === 'function') r.then((v) => { o.waitMs = (o.waitMs || 0) + performance.now() - t; if (fn === 'get' && v && typeof v === 'object') { o.bytes = (o.bytes || 0) + (w.__getKeys ? JSON.stringify(v).length : 0); } }, (e) => { o.fail = (o.fail || 0) + 1; o.err = String(e?.message || e).slice(0, 80); });
            return r;
          };
        }
      }
    } catch { /* 測れない環境は飛ばす */ }
    // 裏方(service worker)へ頼んだ回数を種類ごとに数える(裏方の1列の順番待ちを横の欄が埋めていないか)
    w.__msg = {};
    try {
      const rt = /** @type {any} */ (chrome.runtime);
      const orig = rt.sendMessage.bind(rt);
      rt.sendMessage = (...args) => {
        const m = args.find((x) => x && typeof x === 'object' && 'type' in x);
        const k = String(m?.type || '?');
        w.__msg[k] = (w.__msg[k] || 0) + 1;
        return orig(...args);
      };
    } catch { /* 測れない環境は飛ばす */ }
  }, process.env.MEASURE_GET_KEYS === '1');
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  if (wantProfile) {
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 1000 });
    await cdp.send('Profiler.start');
  }
  if (wantAlloc) {
    await cdp.send('HeapProfiler.enable');
    await cdp.send('HeapProfiler.startSampling', { samplingInterval: 65536, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
  }
  // MEASURE_NOPANEL=1: 横の欄を開かずに流す(記録側だけの速さ=横の欄が記録を遅らせていないかの対照)
  const url = process.env.MEASURE_NOPANEL === '1' ? 'manifest.json' : PANEL === 'nico' ? 'sidepanel.html' : PANEL === 'popup' ? 'popup.html' : isYt ? `yt-sidepanel.html?video=${KICK_KEY}` : 'yt-sidepanel.html?stream=kick:benchch';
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
    // 同じプロセスの枠には同じ仕事の知らせが両方へ届くので、多い方だけを数える
    const lt = (top !== w && (top.__lt || []).length > (w.__lt || []).length ? top.__lt : w.__lt) || [];
    const pm = /** @type {any} */ (performance).memory;
    return {
      label,
      t: Math.round(performance.now()),
      heapMB: pm ? Math.round(pm.usedJSHeapSize / 1048576 * 10) / 10 : null,
      dom: document.querySelectorAll('*').length,
      count: document.getElementById('count')?.textContent?.trim() || '',
      rooms: document.querySelectorAll('#userRoomList > li').length,
      // 流れ(ティッカー)に出ている一番新しい流し込みの番号(流した行の本文「ライブ N おめでとう」)。止まっていれば新着が画面に届いていない
      tickerMax: (() => { let m = -1; for (const x of String(document.getElementById('commentTickerSegA')?.textContent || '').matchAll(/ライブ (\d+)/g)) m = Math.max(m, Number(x[1])); return m; })(),
      roomsDiag: /** @type {any} */ (globalThis).__nlRoomsDiag ? { .../** @type {any} */ (globalThis).__nlRoomsDiag } : null,
      appendFold: (() => { const d = /** @type {any} */ (globalThis).__appendFoldDiag; return d ? JSON.parse(JSON.stringify(d)) : null; })(),
      laneMemo: /** @type {any} */ (globalThis).__laneAggregatesMemoDiag ? { .../** @type {any} */ (globalThis).__laneAggregatesMemoDiag } : null,
      supply: (() => { const g = /** @type {any} */ (globalThis); return { light: g.__lightSupplyGuardDiag, second: g.__laneSecondRenderDiag, applied: g.__appliedEntriesMemoDiag }; })(),
      tiles: document.querySelectorAll('[class*=story-userlane] img').length,
      shim: (() => { const d = /** @type {any} */ (globalThis).__ytNicoShimDiag; return d ? { builds: d.builds, buildMsLast: d.buildMsLast, buildRowsLast: d.buildRowsLast, notified: d.notified, notifyCoalesced: d.notifyCoalesced, lastCount: d.lastCount, liveRows: d.liveRows } : null; })(),
      refresh: (() => { const d = /** @type {any} */ (globalThis).__refreshStageDiag; return d ? { runs: d.runs, stage: d.stage, lastTotalMs: d.lastTotalMs, lastTotals: d.lastTotals, maxStage: d.maxStage, maxStageMs: d.maxStageMs, reasons: d.reasons } : null; })(),
      duty: /** @type {any} */ (globalThis).__refreshDutyGateDiag ? { .../** @type {any} */ (globalThis).__refreshDutyGateDiag } : null,
      lt: lt.length,
      ltSum: Math.round(lt.reduce((a, e) => a + e.dur, 0)),
      ltMax: Math.round(lt.reduce((a, e) => Math.max(a, e.dur), 0)),
      msg: { ...(w.__msg || {}) },
      storage: Object.fromEntries(Object.entries(w.__st || {}).map(([k, v]) => [k, `${v.n}回/${Math.round(v.syncMs)}ms/待ち${Math.round(v.waitMs || 0)}ms${v.bytes ? `/${Math.round(v.bytes / 1024)}KB` : ''}${v.fail ? ` 失敗${v.fail}回(${v.err})` : ''}`])),
    };
  }, label);
  const snapAll = async (label) => {
    const s = await snap(label);
    s.recorded = await countRecorded(seed).catch((e) => String(e).slice(0, 80));
    return s;
  };
  const sw2 = process.env.MEASURE_SW_PROFILE === '1' ? await attachSw(extId).catch((e) => { report.swErr = String(e); return null; }) : null;
  // 開いた直後(流し込み前)の 20 秒
  await page.waitForTimeout(20000);
  const samples = [await snapAll('open+20s')];

  // 3) コメントを流し続ける(種まきページから・別の窓)
  if (sw2) {
    await sw2.send('Profiler.enable');
    await sw2.send('Profiler.setSamplingInterval', { interval: 1000 });
    await sw2.send('Profiler.start');
  }
  const flood = chunkStore ? seed.evaluate(floodChunks, { ms: floodMs, perSec: rate, ppl: people, LV, startAt: prefill, foldAt: Number(process.env.MEASURE_FOLD_AT || 200) }) : seed.evaluate(async ({ ms, perSec, ppl, isNico, isYt, face, LV, KICK_KEY, startAt }) => {
    const perTick = Math.max(1, Math.round(perSec * 0.25));
    let n = startAt;
    let fail = 0;
    let inflight = 0;
    let maxInflight = 0;
    /** @type {number[]} 記録の返事までの時間(裏方の1列の待ち) */
    const lat = [];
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
            : { id: `live${id}`, channelId: isYt ? `UC${String(u).padStart(22, 'a')}` : `kk:${100000 + u}`, name: `user${u}`, login: `user${u}`, text: `ライブ ${id} おめでとう`, iconUrl: isYt && face ? `${face[0]}${u}${face[1]}` : '', badges: [], ts: '', channel: '', color: '', amount: 0, currency: '', postedAtMs: now });
        }
        const msg = isNico
          ? { type: 'NLS_CDB_APPEND', mode: 'offscreen', liveId: LV, rawRows: rows, watchUrl: `https://live.nicovideo.jp/watch/${LV}` }
          : { type: 'YT_CHAT_ITEMS', payload: { videoId: KICK_KEY, chatFilterLabel: '', items: rows } };
        const ts = performance.now();
        inflight += 1;
        maxInflight = Math.max(maxInflight, inflight);
        chrome.runtime.sendMessage(msg).then(() => { lat.push(performance.now() - ts); }, () => { fail += 1; }).finally(() => { inflight -= 1; });
        if (performance.now() - t >= ms) {
          clearInterval(timer);
          resolve(null);
        }
      }, 250);
    });
    lat.sort((a, b) => a - b);
    const q = (p) => (lat.length ? Math.round(lat[Math.min(lat.length - 1, Math.floor(lat.length * p))]) : -1);
    return { sent: n - startAt, fail, ackP50: q(0.5), ackP90: q(0.9), ackMax: q(1), maxInflight, inflightEnd: inflight };
  }, { ms: floodMs, perSec: rate, ppl: people, isNico, isYt, face: fakeYtFaceParts, LV, KICK_KEY, startAt: prefill });
  const ticker = setInterval(() => { snapAll(`flood`).then((s) => samples.push(s)).catch(() => {}); }, sampleMs);
  await startNoticeMeter(seed);
  const influenceFlow = flowInfluence(seed, isNico ? 'nico' : isYt ? 'yt' : 'kk', floodMs);
  report.flood = await flood;
  report.influence = await influenceFlow;
  report.notices = await readNoticeMeter(seed);
  if (sw2) {
    const r = /** @type {any} */ (await sw2.send('Profiler.stop'));
    report.swUrl = sw2.url;
    report.swProfile = summarizeProfile(r.profile);
    sw2.close();
  }
  clearInterval(ticker);
  await page.waitForTimeout(8000);
  samples.push(await snapAll('end+8s'));
  report.recordedEnd = samples[samples.length - 1].recorded;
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
    if (process.env.MEASURE_RAW) writeFileSync(process.env.MEASURE_RAW, JSON.stringify(profile));
  }
  if (wantAlloc) {
    const { profile } = await cdp.send('HeapProfiler.stopSampling');
    report.allocTopMB = summarizeAlloc(profile.head);
    report.allocByCallerMB = summarizeAllocByCaller(profile.head);
  }
} finally {
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(report, null, 2));
  const { profile, swProfile, ...restBase } = report;
  const rest = { ...restBase, swProfile };
  console.log(JSON.stringify({ ...rest, swProfile: undefined, samples: undefined }, null, 1));
  if (rest.swProfile) {
    console.log('--- 裏方 含み時間(ms) ---');
    for (const [k, v] of rest.swProfile.topInclusive.slice(0, 30)) console.log(String(v).padStart(7), k);
    console.log('--- 裏方 自分時間 ---');
    for (const [k, v] of rest.swProfile.topSelf.slice(0, 20)) console.log(String(v).padStart(7), k);
    delete rest.swProfile;
  }
  if (profile) {
    console.log('--- 含み時間(ms) ---');
    for (const [k, v] of profile.topInclusive) console.log(String(v).padStart(7), k);
    console.log('--- 始まりごと(ms) ---');
    for (const [k, v] of profile.topRoots) console.log(String(v).padStart(7), k);
    console.log('--- 自分時間(行ごと) ---');
    for (const [k, v] of profile.topSelf) console.log(String(v).padStart(7), k);
    if (profile.focusChild.length) {
      console.log('--- focus の子 ---');
      for (const [k, v] of profile.focusChild) console.log(String(v).padStart(7), k);
    }
  }
  await context.close().catch(() => {});
}
