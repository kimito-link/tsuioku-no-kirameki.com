// 横の欄(yt-sidepanel.html)で、配信のコメントが流れている間の DOM の書き換えを数える計器(0.1.2375)。
//   「同じ値の書き直し」(書く前と後が同じ)も数える。前後比較は master と PR の拡張を同じ条件で並べて測る。
//   使い方: EXT_DIR=extension PLAT=kick CPU_THROTTLE=4 xvfb-run -a node scripts/measure-panel-rewrites.mjs
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { browserWindow } from './lib/browser-window.mjs';
const extDir = resolve(process.env.EXT_DIR || 'extension');
const out = process.env.OUT || resolve('.artifacts/panel-rewrites.json');
const throttle = Number(process.env.CPU_THROTTLE || 4);
const PLAT = process.env.PLAT || 'kick';
const KEYS = { kick: ['kk.benchch.777', 'https://kick.com/benchch'], twitch: ['tw.benchch.777', 'https://www.twitch.tv/benchch'], youtube: ['benchvid0001', 'https://www.youtube.com/watch?v=benchvid0001'] };
const [key, url] = KEYS[PLAT];
const ctx = await chromium.launchPersistentContext('', { ...browserWindow(), args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`, '--disable-features=DisableLoadExtensionCommandLineSwitch', '--no-first-run'] });
let sw = ctx.serviceWorkers()[0];
for (let i = 0; !sw && i < 300; i++) { await new Promise((r) => setTimeout(r, 100)); sw = ctx.serviceWorkers()[0]; }
const extId = new URL(sw.url()).host;
const seed = await ctx.newPage();
await seed.goto(`chrome-extension://${extId}/status.html`);
const meta = (title) => ({ videoId: key, title, broadcasterName: 'ベンチ配信者', broadcasterChannelId: 'kk:99999', broadcasterHandle: 'benchch', broadcasterIconUrl: 'https://files.kick.com/images/user/99999/profile_image/conversion/x-fullsize.webp', concurrentViewers: 1234, startedAt: Date.now() - 3600_000, startedAtApprox: false });
await seed.evaluate(async ({ key, url, m }) => {
  await chrome.storage.local.set({ yt_last_stream_url: { url, key, at: Date.now() } });
  await chrome.runtime.sendMessage({ type: 'YT_STREAM_META', payload: m });
  const items = [];
  for (let j = 0; j < 150; j++) items.push({ id: `pre${j}`, channelId: `kk:${1000 + (j % 40)}`, name: `user${j % 40}`, login: `user${j % 40}`, text: `こんにちは ${j}`, iconUrl: '', badges: [], ts: '', channel: '', color: '', amount: 0, currency: '', postedAtMs: Date.now() - 600_000 + j * 1000 });
  await chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId: key, chatFilterLabel: '', items } });
}, { key, url, m: meta('ベンチの配信タイトル') });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
await page.goto(`chrome-extension://${extId}/yt-sidepanel.html`);
try { const s = await ctx.newCDPSession(page); await s.send('Emulation.setCPUThrottlingRate', { rate: throttle }); } catch { /* 遅くできない環境ではそのまま測る */ }
// 流し続ける(0.5秒ごと2件・10秒ごとに meta)
let n = 0;
const feed = setInterval(() => {
  const items = [0, 1].map(() => { n++; return { id: `live${n}`, channelId: `kk:${2000 + (n % 60)}`, name: `live${n % 60}`, login: `live${n % 60}`, text: `わこつ ${n}`, iconUrl: '', badges: [], ts: '', channel: '', color: '', amount: 0, currency: '', postedAtMs: Date.now() }; });
  seed.evaluate(({ key, items }) => chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId: key, chatFilterLabel: '', items } }), { key, items }).catch(() => {});
}, 500);
const metaTimer = setInterval(() => { seed.evaluate((m) => chrome.runtime.sendMessage({ type: 'YT_STREAM_META', payload: m }), meta('ベンチの配信タイトル')).catch(() => {}); }, 10_000);
await page.waitForTimeout(15000);
await page.evaluate(() => {
  const w = window; w.__recs = [];
  const desc = (el) => {
    if (!el || el.nodeType !== 1) return el && el.parentElement ? desc(el.parentElement) + ' >#text' : '?';
    let s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id;
    const cl = [...el.classList].slice(0, 2); if (cl.length) s += '.' + cl.join('.');
    if (!el.id) { const a = el.parentElement?.closest('[id]'); if (a) s = a.id + ' … ' + s; }
    return s;
  };
  w.__mo = new MutationObserver((list) => {
    for (const r of list) {
      if (r.type === 'attributes') w.__recs.push({ t: 'a', node: r.target, sig: desc(r.target) + ' @' + r.attributeName, attr: r.attributeName, old: r.oldValue });
      else if (r.type === 'characterData') w.__recs.push({ t: 'c', node: r.target, sig: desc(r.target) + ' text', old: r.oldValue });
      else {
        const rem = [...r.removedNodes].map((x) => x.outerHTML ?? x.textContent).join('');
        const add = [...r.addedNodes].map((x) => x.outerHTML ?? x.textContent).join('');
        w.__recs.push({ t: 'l', sig: desc(r.target) + ' children', noop: rem.length > 0 && rem === add });
      }
    }
  });
  w.__mo.observe(document, { subtree: true, attributes: true, attributeOldValue: true, characterData: true, characterDataOldValue: true, childList: true });
});
const windows = [];
for (let k = 0; k < 3; k++) {
  await page.waitForTimeout(5000);
  windows.push(await page.evaluate(() => {
    const w = window; w.__mo.takeRecords(); // 溜まりを捨てる(数は __recs に入っている分だけ)
    const all = w.__recs; w.__recs = [];
    // 同じ (node, attr) の並びで、次の old が自分の new
    const last = new Map();
    for (let i = all.length - 1; i >= 0; i--) {
      const r = all[i];
      if (r.t === 'l') continue;
      const k = r.t === 'a' ? r.attr : '#text';
      let m = last.get(r.node); if (!m) { m = {}; last.set(r.node, m); }
      const nv = k in m ? m[k] : (r.t === 'a' ? r.node.getAttribute(r.attr) : r.node.data);
      r.noop = nv === r.old; m[k] = r.old;
    }
    const by = {}; let noop = 0;
    for (const r of all) { const b = by[r.sig] || (by[r.sig] = { n: 0, noop: 0, ex: [] }); b.n++; if (r.noop) { b.noop++; noop++; } if (b.ex.length < 4 && r.old != null && !b.ex.includes(String(r.old).slice(0, 60))) b.ex.push(String(r.old).slice(0, 60)); }
    const top = Object.entries(by).sort((a, b) => b[1].noop - a[1].noop).slice(0, 200).map(([s, v]) => `${v.n}\t${v.noop}\t${s}\t${JSON.stringify(v.ex)}`);
    const txt = (id) => document.getElementById(id)?.textContent?.trim().slice(0, 40);
    return { total: all.length, noop, top, count: txt('count'), title: txt('watchTitle'), stat: txt('liveStatComments') };
  }));
}
clearInterval(feed); clearInterval(metaTimer);
writeFileSync(out, JSON.stringify({ extDir, throttle, PLAT, windows }, null, 1));
console.log(windows.map((w) => `total=${w.total} noop=${w.noop} count=${w.count} stat=${w.stat}`).join('\n'));
console.log('errors', JSON.stringify(errs.slice(0, 15)));
console.log(windows[1].top.join('\n'));
await ctx.close();
