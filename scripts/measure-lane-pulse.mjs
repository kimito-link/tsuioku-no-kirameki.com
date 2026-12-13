// 横の欄(popup.html?inline=1&dock=sidepanel)の応援マスで、顔の「+N件」札(data-pulse)と描き直しを数える計器(2026-12-07)。
//   実配信でも偽の視聴ページでも使える。前後比較は版ごとの拡張フォルダを EXT_DIR に渡して同じ配信で並べて測る。
//   使い方: EXT_DIR=extension LIVE_URL=https://live.nicovideo.jp/watch/lvXXXX MEASURE_MS=240000 node scripts/measure-lane-pulse.mjs
//   LIVE_URL を省くとニコ生のランキング1位の配信を開く。結果は OUT(既定 .artifacts/lane-pulse.json)と同名の png。
// 見るもの(5秒ごと):
//   pulsed      札が付いている顔の数(画面に見えている顔のうち)
//   pulseMax    札の一番大きい数(「直近60秒に増えた件数」なので、ふつうは1桁)
//   selfTotal   札が自分の全件数とほぼ同じ顔の数(札の数 >= 件数の8割 で 10件以上)=基準が0に落ちて戻った印
//   hotToggles  札の付け外しの回数(ちかちか)
//   laneImgRemoved / laneImgSrc  顔の画像を捨てた数・差し替えた数(作り直しのちかちか)
//   tilesReplaced  顔のタイルそのものを捨てて作り直した数
//   tilesMoved     1秒ごとに見て、位置が2px以上動いた顔の延べ数(揺れ)/ shift = layout-shift の合計
//   scrollJumps    触っていないのにスクロール位置が動いた回数 / atmGone ゲージが消えていた回数 / atmRewrites ゲージの書き直し
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const extDir = resolve(process.env.EXT_DIR || 'extension');
const measureMs = Number(process.env.MEASURE_MS || 240000);
const out = resolve(process.env.OUT || '.artifacts/lane-pulse.json');
mkdirSync(dirname(out), { recursive: true });

async function pickLive(page) {
  await page.goto('https://live.nicovideo.jp/ranking', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
  const href = await page.evaluate(() => {
    const a = [...document.querySelectorAll('a[href*="/watch/lv"]')][0];
    return a ? a.href : '';
  });
  if (!href) throw new Error('ランキングから配信が見つからない');
  return href.split('?')[0];
}

// 既定は画面を出さない(新しい headless は拡張が動く)。見たいときだけ HEADED=1(画面外に置く)。
const headed = process.env.HEADED === '1';
const ctx = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  headless: !headed,
  viewport: { width: 1400, height: 1000 },
  args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`, '--disable-features=DisableLoadExtensionCommandLineSwitch', '--no-first-run', '--autoplay-policy=no-user-gesture-required', '--mute-audio', ...(headed ? ['--window-position=-2400,0', '--start-minimized'] : [])],
});
const report = { at: new Date().toISOString(), extDir, samples: [] };
try {
  let sw = ctx.serviceWorkers()[0];
  for (let i = 0; !sw && i < 300; i++) { await new Promise((r) => setTimeout(r, 100)); sw = ctx.serviceWorkers()[0]; }
  if (!sw) throw new Error('service worker が見つからない');
  const extId = new URL(sw.url()).host;
  for (let i = 0; i < 100; i++) { if (await sw.evaluate(() => !!chrome.storage?.local).catch(() => false)) break; await new Promise((r) => setTimeout(r, 100)); }
  report.version = await sw.evaluate(() => chrome.runtime.getManifest().version);
  await sw.evaluate(async () => { await chrome.storage.local.set({ nls_recording_enabled: true }); });
  const watch = await ctx.newPage();
  const liveUrl = process.env.LIVE_URL || await pickLive(watch);
  report.liveUrl = liveUrl;
  await watch.goto(liveUrl, { waitUntil: 'domcontentloaded' });
  await watch.waitForTimeout(Number(process.env.WARMUP_MS || 30000));
  const panel = await ctx.newPage();
  await panel.setViewportSize({ width: 640, height: 1000 });
  await panel.goto(`chrome-extension://${extId}/popup.html?inline=1&dock=sidepanel`, { waitUntil: 'domcontentloaded' });
  await watch.bringToFront();
  await panel.reload({ waitUntil: 'domcontentloaded' });
  await panel.waitForTimeout(20000);
  // たぬ姉の段(無ければ最初の顔)を画面に出す
  await panel.evaluate(() => {
    const t = document.querySelector('#sceneStoryUserLaneTanu [data-user-key], #sceneStoryUserLaneStack [data-user-key]');
    if (t) t.scrollIntoView({ block: 'start' });
  });
  await panel.waitForTimeout(2000);
  await panel.evaluate(() => {
    const w = /** @type {any} */ (window);
    w.__lp = { hotToggles: 0, pulseChanges: 0, laneImgRemoved: 0, laneImgSrc: 0, tilesReplaced: 0, tilesMoved: 0, shift: 0, scrollJumps: 0, atmGone: 0, atmRewrites: 0 };
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__lp.shift += /** @type {any} */ (e).value || 0; }).observe({ type: 'layout-shift', buffered: false }); } catch { /* */ }
    const pos = new Map();
    const scrollerOf = () => { let el = document.querySelector('#sceneStoryUserLaneStack'); while (el && el !== document.body) { const o = getComputedStyle(el).overflowY; if ((o === 'auto' || o === 'scroll') && el.scrollHeight > el.clientHeight) return el; el = el.parentElement; } return document.scrollingElement; };
    let lastScroll = -1;
    setInterval(() => {
      for (const t of document.querySelectorAll('#sceneStoryUserLaneStack [data-user-key]')) {
        const r = t.getBoundingClientRect(); const k = t.getAttribute('data-user-key'); const p = pos.get(k);
        if (p && (Math.abs(p[0] - r.left) >= 2 || Math.abs(p[1] - r.top) >= 2)) w.__lp.tilesMoved++;
        pos.set(k, [r.left, r.top]);
      }
      const sc = scrollerOf(); const st = sc ? sc.scrollTop : 0;
      if (lastScroll >= 0 && Math.abs(st - lastScroll) >= 2) w.__lp.scrollJumps++;
      lastScroll = st;
      const atm = document.querySelector('[data-atmosphere-host]');
      const vis = atm && atm.getBoundingClientRect().width > 0 && atm.getBoundingClientRect().height > 0;
      if (!vis) w.__lp.atmGone++;
    }, 1000);
    const inLane = (el) => !!(el && el.closest && el.closest('#sceneStoryUserLaneStack'));
    new MutationObserver((list) => {
      for (const r of list) {
        const t = /** @type {Element} */ (r.target);
        if (r.type === 'childList' && t.closest && t.closest('[data-atmosphere-host]')) { w.__lp.atmRewrites++; continue; }
        if (!inLane(t)) continue;
        if (r.type === 'attributes') {
          const nv = t.getAttribute(r.attributeName || '');
          if (nv === r.oldValue) continue;
          if (r.attributeName === 'data-pulse') w.__lp.pulseChanges++;
          else if (r.attributeName === 'class' && String(r.oldValue).includes('is-hot') !== String(nv).includes('is-hot')) w.__lp.hotToggles++;
          else if (r.attributeName === 'src' && t.tagName === 'IMG') w.__lp.laneImgSrc++;
        } else {
          // 作り直しの見本: 捨てたタイルと、同じ人の新しいタイルの違い(最初の40件)
          if (!w.__lpRe) w.__lpRe = [];
          for (const n of r.removedNodes) {
            if (n.nodeType !== 1 || w.__lpRe.length >= 40) continue;
            const e = /** @type {Element} */ (n);
            const tile = e.matches?.('[data-user-key]') ? e : e.querySelector?.('[data-user-key]');
            if (!tile) continue;
            const k = tile.getAttribute('data-user-key');
            const lane = (t.closest('[id^="sceneStoryUserLane"]') || t).id || t.className;
            const oldImg = tile.querySelector('img');
            const laneEl = t.closest('[id^="sceneStoryUserLane"]');
            const sc0 = (() => { let el = laneEl; while (el && el !== document.body) { const o = getComputedStyle(el).overflowY; if ((o === 'auto' || o === 'scroll') && el.scrollHeight > el.clientHeight) return el; el = el.parentElement; } return document.scrollingElement; })();
            const at = { st: sc0 ? Math.round(sc0.scrollTop) : null, scId: sc0 ? (sc0.id || sc0.className).slice(0, 40) : null, padT: laneEl ? laneEl.style.paddingTop : null, padB: laneEl ? laneEl.style.paddingBottom : null, kids: laneEl ? laneEl.children.length : null, idx: tile.getAttribute('data-lane-index'), cls: laneEl ? laneEl.className.slice(0, 80) : null };
            setTimeout(() => { const nu = [...document.querySelectorAll('#sceneStoryUserLaneStack [data-user-key]')].find((x) => x.getAttribute('data-user-key') === k); const rec = w.__lpRe.find((x) => x.k === k && x.back300 === undefined); if (rec) { rec.back300 = !!nu; rec.newTitle300 = nu && nu.getAttribute('title'); rec.st300 = sc0 ? Math.round(sc0.scrollTop) : null; } }, 300);
            queueMicrotask(() => {
              const nu = [...document.querySelectorAll('#sceneStoryUserLaneStack [data-user-key]')].find((x) => x.getAttribute('data-user-key') === k);
              const ni = nu && nu.querySelector('img');
              w.__lpRe.push({ ...at, lane, k, parentIsLane: t.matches?.('[id^="sceneStoryUserLane"]') || false, hollow: tile.classList.contains('nl-story-userlane-cell--hollow'),
                back: !!nu, sameNode: nu === tile, oldTitle: tile.getAttribute('title'), newTitle: nu && nu.getAttribute('title'),
                oldSrc: oldImg ? String(oldImg.getAttribute('src')).slice(0, 80) : null, newSrc: ni ? String(ni.getAttribute('src')).slice(0, 80) : null,
                oldText: (tile.textContent || '').slice(0, 40), newText: nu ? (nu.textContent || '').slice(0, 40) : null });
            });
          }
          for (const n of r.removedNodes) if (n.nodeType === 1 && (/** @type {Element} */ (n).matches?.('[data-user-key]') || /** @type {Element} */ (n).querySelector?.('[data-user-key]'))) w.__lp.tilesReplaced += /** @type {Element} */ (n).matches?.('[data-user-key]') ? 1 : /** @type {Element} */ (n).querySelectorAll('[data-user-key]').length;
          for (const n of r.removedNodes) if (n.nodeType === 1) w.__lp.laneImgRemoved += /** @type {Element} */ (n).tagName === 'IMG' ? 1 : /** @type {Element} */ (n).querySelectorAll('img').length;
        }
      }
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeOldValue: true, attributeFilter: ['data-pulse', 'class', 'src'] });
  });
  const t0 = Date.now();
  while (Date.now() - t0 < measureMs) {
    await panel.waitForTimeout(5000);
    const s = await panel.evaluate(() => {
      const tiles = [...document.querySelectorAll('#sceneStoryUserLaneStack [data-user-key]')];
      const vis = tiles.filter((t) => { const r = t.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; });
      const rows = tiles.filter((t) => t.getAttribute('data-pulse')).map((t) => {
        const n = Number(String(t.getAttribute('data-pulse')).replace(/[^0-9]/g, '')) || 0;
        const st = String(t.querySelector('[data-stats]')?.getAttribute('data-stats') || '');
        const m = st.match(/💬\s*([\d,]+)/);
        const total = m ? Number(m[1].replace(/,/g, '')) : 0;
        return { n, total };
      });
      return {
        tiles: tiles.length, visible: vis.length, pulsed: rows.length,
        pulseMax: rows.reduce((a, r) => Math.max(a, r.n), 0),
        selfTotal: rows.filter((r) => r.n >= 10 && r.total > 0 && r.n >= r.total * 0.8).length,
        ...(/** @type {any} */ (window).__lp || {}),
        recorded: (document.querySelector('#count')?.textContent || '').trim().slice(0, 20),
      };
    }).catch((e) => ({ err: String(e).slice(0, 200) }));
    s.t = Math.round((Date.now() - t0) / 1000);
    report.samples.push(s);
    console.log(JSON.stringify(s));
  }
  await panel.screenshot({ path: out.replace(/\.json$/, '.png') }).catch(() => {});
  const last = report.samples[report.samples.length - 1] || {};
  report.summary = {
    pulseMaxEver: Math.max(0, ...report.samples.map((x) => x.pulseMax || 0)),
    selfTotalMax: Math.max(0, ...report.samples.map((x) => x.selfTotal || 0)),
    pulsedMax: Math.max(0, ...report.samples.map((x) => x.pulsed || 0)),
    hotToggles: last.hotToggles, laneImgRemoved: last.laneImgRemoved, laneImgSrc: last.laneImgSrc,
    tilesReplaced: last.tilesReplaced, tilesMoved: last.tilesMoved, shift: last.shift, scrollJumps: last.scrollJumps, atmGone: last.atmGone, atmRewrites: last.atmRewrites,
  };
  console.log('SUMMARY ' + JSON.stringify(report.summary));
  report.replaced = await panel.evaluate(() => /** @type {any} */ (window).__lpRe || []).catch(() => []);
  console.log('REPLACED ' + JSON.stringify(report.replaced.slice(0, 12)));
  report.virtualPaints = await panel.evaluate(() => /** @type {any} */ (window).__laneVirtualPaints || []).catch(() => []);
  console.log('VPAINTS ' + JSON.stringify(report.virtualPaints.slice(-40)));
} finally {
  writeFileSync(out, JSON.stringify(report, null, 1));
  await ctx.close();
}
