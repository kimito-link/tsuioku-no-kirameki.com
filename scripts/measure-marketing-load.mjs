// マーケ分析レポート(marketing-export.html=ニコ生 / yt-marketing-export.html=YouTube ほか)を、
// 大きな記録(数万行・数千人・ギフトあり)で遅い PC(CPU を N 倍遅く)で開き、
// レポートが出来上がるまでの時間・最長の固まり・ヒープの山・出来上がった HTML の大きさと DOM 数・
// 章を開いたときの重さを測る。
//
// 使い方(クラウドは画面が無いので xvfb-run を付ける):
//   EXT_DIR=extension CPU_THROTTLE=4 xvfb-run -a node scripts/measure-marketing-load.mjs
//   前後比較: EXT_DIR=<直す前の拡張フォルダ> ... と EXT_DIR=extension ... を交互に走らせる
// 主な環境変数:
//   MEASURE_KIND      nico(marketing-export.html) / yt(yt-marketing-export.html)(既定 nico)
//   MEASURE_ROWS      記録の行数(既定 40000)
//   MEASURE_PEOPLE    書いた人数(既定 3000)
//   MEASURE_GIFTS     ギフトの件数(ニコ生のみ・既定 1500)
//   MEASURE_PROFILE   1 で CPU プロファイル(関数ごとの自分時間・含み時間)を取る(関数比較は CPU_THROTTLE=1 で)
//   MEASURE_HEAP_SAMPLING 1 で割り当てのサンプリング(捨てられた分も含む=GC を増やしている関数の上位)
//   MEASURE_REPORT    0 で出来上がった HTML を開く測定を飛ばす
//   MEASURE_OUT       結果 JSON の置き場(既定 .artifacts/marketing-load-<kind>.json)
// 関所(サポーター/お試し): 未パックの開発ビルドは supporterAccess.checkMarketingAccess が
//   isDevMarketingUnlock で通す(ストアビルドは通さない)。新しいプロファイルは 14 日お試しにも入る。関所は触らない。
// 外への通信は host-resolver-rules で全部失敗させる(ギフト履歴の取りに行き等で時間がぶれないように)。
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { browserWindow } from './lib/browser-window.mjs';

const extDir = resolve(process.env.EXT_DIR || 'extension');
const throttle = Number(process.env.CPU_THROTTLE || 4);
const kind = process.env.MEASURE_KIND === 'yt' ? 'yt' : 'nico';
const rows = Number(process.env.MEASURE_ROWS || 40000);
const people = Number(process.env.MEASURE_PEOPLE || 3000);
const gifts = Number(process.env.MEASURE_GIFTS || 1500);
const wantProfile = String(process.env.MEASURE_PROFILE || '') === '1';
const wantHeapSampling = String(process.env.MEASURE_HEAP_SAMPLING || '') === '1';
const wantReport = String(process.env.MEASURE_REPORT || '1') === '1';
const outPath = resolve(process.env.MEASURE_OUT || `.artifacts/marketing-load-${kind}.json`);
const reportHtmlPath = resolve(dirname(outPath), `marketing-report-${kind}-${process.pid}.html`);
const LV = 'lv345678901';
const YT_VIDEO = 'mktBench0001';

const context = await chromium.launchPersistentContext('', {
  ...browserWindow(),
  viewport: { width: 1400, height: 900 },
  acceptDownloads: true,
  args: [
    `--disable-extensions-except=${extDir}`,
    `--load-extension=${extDir}`,
    '--disable-features=DisableLoadExtensionCommandLineSwitch',
    '--enable-precise-memory-info',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost',
    '--no-first-run',
    '--no-default-browser-check',
  ],
});

/** @type {Record<string, any>} */
const report = { at: new Date().toISOString(), extDir, throttle, kind, rows, people, gifts };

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
  return { topSelf: top(self, 40), topInclusive: top(incl, 50) };
}

/**
 * 固まり(idle を挟まずに続いた区間)ごとに、どの関数が時間を使ったかを出す。
 * 「最長の固まりの中身」を知るため(関数の合計だけでは、どの固まりに居たか分からない)。
 */
function longSpans(profile, minMs = 150) {
  const nodes = new Map();
  for (const n of profile.nodes) nodes.set(n.id, n);
  const parent = new Map();
  for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
  const dt = profile.timeDeltas || [];
  const samples = profile.samples || [];
  const spans = [];
  let cur = null;
  let t = 0;
  for (let i = 0; i < samples.length; i += 1) {
    t += (dt[i] || 0) / 1000;
    const n = nodes.get(samples[i]);
    const idle = !n || n.callFrame.functionName === '(idle)';
    if (idle) {
      if (cur && cur.ms >= minMs) spans.push(cur);
      cur = null;
      continue;
    }
    if (!cur) cur = { at: Math.round(t), ms: 0, incl: new Map() };
    const d = (dt[i + 1] || dt[i] || 0) / 1000;
    cur.ms += d;
    const seen = new Set();
    let id = samples[i];
    while (id !== undefined) {
      const m = nodes.get(id);
      if (!m) break;
      const nm = m.callFrame.functionName || '(anon)';
      if (!seen.has(nm)) {
        seen.add(nm);
        cur.incl.set(nm, (cur.incl.get(nm) || 0) + d);
      }
      id = parent.get(id);
    }
  }
  if (cur && cur.ms >= minMs) spans.push(cur);
  return spans
    .sort((a, b) => b.ms - a.ms)
    .slice(0, 6)
    .map((s) => ({ at: s.at, ms: Math.round(s.ms), top: [...s.incl.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `${k} ${Math.round(v)}`) }));
}

const OBSERVE = () => {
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
    if (last && now - last > 50) w.__rafGap.push(Math.round(now - last));
    last = now;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  // どの段階で固まったかを見るため、待ち画面の段階の文字が変わった時刻を控える
  w.__stages = [];
  const watchStage = () => {
    const el = document.getElementById('mktWaitStageText');
    if (!el) return false;
    let last = '';
    const note = () => {
      const t = String(el.textContent || '').trim();
      if (t && t !== last) { last = t; w.__stages.push([Math.round(performance.now()), t.slice(0, 24)]); }
    };
    new MutationObserver(note).observe(el, { childList: true, characterData: true, subtree: true });
    note();
    return true;
  };
  if (!watchStage()) document.addEventListener('DOMContentLoaded', watchStage, { once: true });
};

const pageStats = () => {
  const w = /** @type {any} */ (window);
  const durs = (w.__lt || []).map((e) => e.dur);
  const gaps = w.__rafGap || [];
  const sum = (a) => Math.round(a.reduce((x, y) => x + y, 0));
  return {
    longTasks: durs.length,
    longSumMs: sum(durs),
    longMaxMs: Math.round(durs.reduce((a, b) => Math.max(a, b), 0)),
    longOver500: durs.filter((d) => d > 500).length,
    rafGapMaxMs: gaps.reduce((a, b) => Math.max(a, b), 0),
    domNodes: document.querySelectorAll('*').length,
    heapMB: Math.round(((performance).memory?.usedJSHeapSize || 0) / 1048576),
  };
};

/** CDP でヒープを一定間隔で読み、山を記録する(主スレッドが固まっている間は読めないので、山は下限) */
function startHeapPoll(cdp) {
  let peak = 0;
  let stop = false;
  const series = [];
  const t0 = Date.now();
  (async () => {
    while (!stop) {
      try {
        const { usedSize } = await cdp.send('Runtime.getHeapUsage');
        peak = Math.max(peak, usedSize);
        series.push([Date.now() - t0, Math.round(usedSize / 1048576)]);
      } catch { /* 閉じた */ }
      await new Promise((r) => setTimeout(r, 250));
    }
  })();
  return () => { stop = true; return { peakMB: Math.round(peak / 1048576), series: series.filter((_, i) => i % 4 === 0) }; };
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

  // 1) 記録を種まき(lv 無しのマーケ画面=何もせずに止まる画面を、拡張の場所として使う)
  const seed = await context.newPage();
  await seed.goto(`chrome-extension://${extId}/marketing-export.html`, { waitUntil: 'domcontentloaded' });
  const t0 = Date.now();
  let lid = LV;
  if (kind === 'nico') {
    report.seed = await seed.evaluate(async ({ n, ppl, ng, lv }) => {
      const start = 1764550800000; // 固定(2025-12-01 10:00 JST)=前後で中身を比べられる
      const words = ['わこつ', '888888', 'かわいい', 'すごい!', 'おつ', 'www', 'きたー', 'ナイス', 'がんばれ', 'ありがとう', '神回', '初見です'];
      const uidOf = (u) => (u % 5 === 0 ? `a:${(u * 2654435761 >>> 0).toString(36)}` : String(10000000 + u * 37));
      const db = await new Promise((res, rej) => {
        const req = indexedDB.open('nls_comment_db_v1', 1);
        req.onupgradeneeded = () => {
          const s = req.result.createObjectStore('comments', { keyPath: 'id', autoIncrement: true });
          s.createIndex('byLive', 'liveId', { unique: false });
          s.createIndex('byDkey', 'dkey', { unique: false });
        };
        req.onsuccess = () => res(req.result);
        req.onerror = () => rej(req.error);
      });
      const batch = 2000;
      for (let i = 0; i < n; i += batch) {
        await new Promise((res, rej) => {
          const tx = db.transaction('comments', 'readwrite');
          const st = tx.objectStore('comments');
          for (let j = i; j < Math.min(n, i + batch); j += 1) {
            // 2割の常連が半分を書く
            const u = j % 2 === 0 ? j % Math.max(1, Math.floor(ppl / 5)) : (j * 7919) % ppl;
            const uid = uidOf(u);
            const rec = {
              liveId: lv, dkey: `${lv}:${j + 1}`, commentNo: String(j + 1),
              text: `${words[j % words.length]} ${j % 13 === 0 ? words[(j * 3) % words.length] + 'ですね今日も楽しい' : ''}`.trim(),
              userId: uid, capturedAt: start + Math.floor((j / n) * 3 * 3600 * 1000), vpos: Math.floor((j / n) * 3 * 3600 * 100),
            };
            if (!uid.startsWith('a:')) rec.nickname = `応援${u}`;
            else rec.is184 = true;
            st.add(rec);
          }
          tx.oncomplete = () => res(null);
          tx.onerror = () => rej(tx.error);
        });
      }
      db.close();
      const giftUsers = [];
      const giftEvents = [];
      const items = ['ハート', '花束', 'ケーキ', 'ロケット', '星'];
      for (let g = 0; g < ng; g += 1) {
        const u = (g * 31) % Math.max(1, Math.floor(ppl / 3));
        const uid = String(10000000 + (u - (u % 5) + 1) * 37);
        giftEvents.push({ userId: uid, nickname: `応援${u}`, itemId: `i${g % 5}`, itemName: items[g % 5], point: [10, 50, 100, 500, 1000][g % 5], message: '', contributionRank: null, capturedAt: start + Math.floor((g / ng) * 3 * 3600 * 1000) });
      }
      const seen = new Map();
      for (const e of giftEvents) {
        const o = seen.get(e.userId) || { userId: e.userId, nickname: e.nickname, capturedAt: e.capturedAt, throwCount: 0 };
        o.throwCount += 1;
        seen.set(e.userId, o);
      }
      giftUsers.push(...seen.values());
      await chrome.storage.local.set({
        [`nls_gift_users_${lv}`]: giftUsers,
        [`nls_gift_events_${lv}`]: giftEvents,
        [`nls_watch_snapshot_${lv}`]: { broadcasterUserId: '98765432', broadcasterName: '配信者さん', broadcastTitle: '計測用の大きな配信', startAtMs: start, programStartAtMs: start, streamAgeMin: 180 },
      });
      return { giftUsers: giftUsers.length, giftEvents: giftEvents.length };
    }, { n: rows, ppl: people, ng: gifts, lv: LV });
  } else {
    report.seed = await seed.evaluate(async ({ n, ppl, vid }) => {
      const batch = 500;
      let added = 0;
      const words = ['こんにちは', 'すごい', 'lol', 'かわいい', '888', 'nice!', 'ありがとう', 'がんばれ'];
      const start = 1764550800000; // 固定(2025-12-01 10:00 JST)=前後で中身を比べられる
      for (let i = 0; i < n; i += batch) {
        const items = [];
        for (let j = i; j < Math.min(n, i + batch); j += 1) {
          const u = j % 2 === 0 ? j % Math.max(1, Math.floor(ppl / 5)) : (j * 7919) % ppl;
          const paid = j % 40 === 0;
          items.push({
            id: `mk${j}`, name: `応援${u}`, text: `${words[j % words.length]} ${j}`,
            channelId: `UC${String(u).padStart(22, 'a')}`,
            postedAtMs: start + Math.floor((j / n) * 3 * 3600 * 1000),
            ...(paid ? { kind: 'superchat', amount: [200, 500, 1000, 5000][j % 4], currency: 'JPY', amountText: '¥500' } : {}),
          });
        }
        const res = await chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId: vid, items } });
        added += Number(res?.addedCount || 0);
      }
      return { added };
    }, { n: rows, ppl: people, vid: YT_VIDEO });
    // 疑似 lv(ytPseudoLv.computePseudoLvForVideoId と同じ計算)
    const id = YT_VIDEO;
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    for (let i = 0; i < id.length; i += 1) {
      const c = id.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ c, 0x0100019d) >>> 0;
    }
    const nn = ((h1 % 1000000) * 1000000 + (h2 % 1000000)) % 1000000000000;
    lid = `lv${String(9 * 100000000000 + (nn % 100000000000))}`;
  }
  report.seedMs = Date.now() - t0;
  report.liveId = lid;
  await seed.close();
  await new Promise((r) => setTimeout(r, 1500));

  // 2) マーケ画面を遅い PC の条件で開く
  const page = await context.newPage();
  await page.addInitScript(OBSERVE);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  if (wantProfile) {
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 1000 });
    await cdp.send('Profiler.start');
  }
  if (wantHeapSampling) {
    await cdp.send('HeapProfiler.enable');
    await cdp.send('HeapProfiler.startSampling', { samplingInterval: 65536, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
  }
  const stopHeap = startHeapPoll(cdp);
  const dl = page.waitForEvent('download', { timeout: 600000 }).catch(() => null);
  const htmlName = kind === 'yt' ? 'yt-marketing-export.html' : 'marketing-export.html';
  const openAt = Date.now();
  await page.goto(`chrome-extension://${extId}/${htmlName}?lv=${lid}`, { waitUntil: 'domcontentloaded' });
  const done = await page.waitForFunction(() => {
    const d = document.getElementById('mktDoneStage');
    const e = document.getElementById('mktErrorStage');
    const l = document.getElementById('mktLockStage');
    if (d?.classList.contains('is-visible')) return 'done';
    if (e?.classList.contains('is-visible')) return `error:${document.getElementById('mktErrorText')?.textContent}`;
    if (l && getComputedStyle(l).display !== 'none' && l.offsetHeight > 0) return 'lock';
    return false;
  }, null, { timeout: 600000, polling: 500 }).then((h) => h.jsonValue());
  report.exportWallMs = Date.now() - openAt;
  report.outcome = done;
  const download = await dl;
  report.heap = stopHeap();
  if (wantProfile) {
    const { profile } = await cdp.send('Profiler.stop');
    report.profile = summarizeProfile(profile);
    report.profile.spans = longSpans(profile);
  }
  if (wantHeapSampling) {
    const { profile } = await cdp.send('HeapProfiler.stopSampling');
    const self = new Map();
    const incl = new Map();
    const walk = (n, stack) => {
      const cf = n.callFrame;
      const file = String(cf.url || '').split('/').pop() || '(native)';
      const key = `${cf.functionName || '(anon)'} ${file}:${cf.lineNumber + 1}`;
      self.set(key, (self.get(key) || 0) + n.selfSize);
      const nm = cf.functionName || '(anon)';
      const st = stack.includes(nm) ? stack : [...stack, nm];
      for (const x of st) incl.set(x, (incl.get(x) || 0));
      let sub = n.selfSize;
      for (const c of n.children || []) sub += walk(c, st);
      if (!stack.includes(nm)) incl.set(nm, (incl.get(nm) || 0) + sub);
      return sub;
    };
    walk(profile.head, []);
    const top = (m, k) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, k).map(([x, v]) => [x, Math.round(v / 1048576)]);
    report.allocMB = { topSelf: top(self, 30), topInclusive: top(incl, 40) };
  }
  report.exportPage = await page.evaluate(pageStats);
  // 長い仕事を段階ごとに(長い順に上位10件・始まった時刻と、その時に出ていた段階)
  report.longByStage = await page.evaluate(() => {
    const w = /** @type {any} */ (window);
    // 一時的に performance.mark('mkt:…') を足したビルドなら、その印でも分ける
    const marks = performance.getEntriesByType('mark').filter((m) => m.name.startsWith('mkt:')).map((m) => [Math.round(m.startTime), m.name.slice(4, 40)]);
    const st = [...(w.__stages || []), ...marks].sort((a, b) => a[0] - b[0]);
    // 印は仕事の中で打たれるので、仕事の中にある最初の印を名前にする(無ければ直前の段階)
    const stageAt = (t, d) => {
      const inside = st.find(([at]) => at >= t && at <= t + d);
      if (inside) return inside[1];
      let s = '';
      for (const [at, name] of st) if (at <= t) s = name;
      return s;
    };
    return (w.__lt || []).slice().sort((a, b) => b.dur - a.dur).slice(0, 10).map((e) => [Math.round(e.dur), Math.round(e.at), stageAt(e.at, e.dur)]);
  });
  // 捨てられた分を片付けたあとの残り(山や終わりの値は、まだ片付けていないごみを含む)
  try {
    await cdp.send('HeapProfiler.collectGarbage');
    report.exportPage.heapAfterGcMB = Math.round((await cdp.send('Runtime.getHeapUsage')).usedSize / 1048576);
  } catch { /* 測れない */ }
  report.doneText = await page.evaluate(() => document.getElementById('mktDoneText')?.textContent || '');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  if (download) {
    mkdirSync(dirname(reportHtmlPath), { recursive: true });
    await download.saveAs(reportHtmlPath);
    const html = readFileSync(reportHtmlPath, 'utf8');
    report.html = {
      bytes: statSync(reportHtmlPath).size,
      // 中身が前後で同じか確かめる用(日時など毎回変わる所は落とす)
      fingerprint: (() => {
        // 種まきの時刻は固定なので、違ってよいのは「出力した時刻」だけ
        const norm = html.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, 'ISO').replace(/\d{4}\/\d{1,2}\/\d{1,2} \d{1,2}:\d{2}(:\d{2})?/g, 'NOW')
          .replace(new RegExp(`\\b${String(Date.now()).slice(0, 5)}\\d{8}\\b`, 'g'), 'NOWMS');
        let h = 0x811c9dc5;
        for (let i = 0; i < norm.length; i += 1) h = Math.imul(h ^ norm.charCodeAt(i), 0x01000193) >>> 0;
        return `${norm.length}:${h.toString(16)}`;
      })(),
    };
  }
  await page.close();

  // 3) 出来上がった HTML を遅い PC で開き、章を開いたときの重さを測る
  if (wantReport && download) {
    const rp = await context.newPage();
    await rp.addInitScript(OBSERVE);
    const rc = await context.newCDPSession(rp);
    await rc.send('Emulation.setCPUThrottlingRate', { rate: throttle });
    const stopH2 = startHeapPoll(rc);
    if (wantProfile) {
      await rc.send('Profiler.enable');
      await rc.send('Profiler.setSamplingInterval', { interval: 1000 });
      await rc.send('Profiler.start');
    }
    const at = Date.now();
    await rp.goto(pathToFileURL(reportHtmlPath).href, { waitUntil: 'load', timeout: 300000 });
    await rp.waitForTimeout(3000);
    report.reportOpen = { loadMs: Date.now() - at, ...(await rp.evaluate(pageStats)) };
    // 章: 閉じている <details> を1つずつ開いて、開くのにかかった時間(次の描画まで)を測る
    report.chapters = await rp.evaluate(async () => {
      const out = [];
      const list = [...document.querySelectorAll('details')].filter((d) => !d.open && !d.parentElement?.closest('details:not([open])'));
      for (const d of list.slice(0, 60)) {
        const name = (d.querySelector('summary')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40);
        const t = performance.now();
        d.open = true;
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        out.push([name, Math.round(performance.now() - t)]);
      }
      return out.sort((a, b) => b[1] - a[1]).slice(0, 12);
    });
    report.reportAfterChapters = await rp.evaluate(pageStats);
    report.reportHeap = stopH2();
    if (wantProfile) report.reportProfile = summarizeProfile((await rc.send('Profiler.stop')).profile);
    await rp.close();
  }
} catch (e) {
  report.error = String(e?.stack || e);
} finally {
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(report, null, 2));
  const brief = {
    kind, extDir, outcome: report.outcome, wallMs: report.exportWallMs, long: report.exportPage, heapPeakMB: report.heap?.peakMB, heapAfterGcMB: report.exportPage?.heapAfterGcMB,
    htmlKB: report.html ? Math.round(report.html.bytes / 1024) : null, fp: report.html?.fingerprint,
    longByStage: report.longByStage?.slice(0, 5), reportOpen: report.reportOpen, chapters: report.chapters?.slice(0, 5), err: report.error,
  };
  console.log(JSON.stringify(brief));
  await context.close();
}
