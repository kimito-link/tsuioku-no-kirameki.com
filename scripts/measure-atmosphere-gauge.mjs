// 場の空気のゲージを、横の欄(POP)と会場で同時に見る計器(2026-12-13)。
//   りんく「ゲージの位置がでてなかったり、ウィンドウ幅によってはみえなかったりする」「ゲージがきえることもある」
//   「会場モードのゲージと POP のゲージは連動してないきがする」を数で確かめる。
//   使い方: EXT_DIR=extension LIVE_URL=https://live.nicovideo.jp/watch/lvXXXX MEASURE_MS=120000 node scripts/measure-atmosphere-gauge.mjs
//   LIVE_URL を省くとニコ生のランキング1位。結果は OUT(既定 .artifacts/atmosphere-gauge.json)と幅ごとの png。
// 見るもの(1秒ごと・POP と会場それぞれ):
//   gone        ゲージが画面に無かった秒数(枠が無い・hidden・幅0)
//   needleHidden 針の上下3点のどこかで、針より上に別の物が重なっていた秒数(=位置が見えない)
//   temp        描いた温度(data-mood-temp)。POP と会場で向き(言葉)が違った秒数を split に数える
// 最後に横の欄の幅を 240〜700px に変えて、各幅で針が見えるか・言葉が切れていないかを見る。
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { browserWindow } from './lib/browser-window.mjs';

const extDir = resolve(process.env.EXT_DIR || 'extension');
const measureMs = Number(process.env.MEASURE_MS || 120000);
const out = resolve(process.env.OUT || '.artifacts/atmosphere-gauge.json');
mkdirSync(dirname(out), { recursive: true });

async function pickLive(page) {
  await page.goto('https://live.nicovideo.jp/ranking', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
  const href = await page.evaluate(() => [...document.querySelectorAll('a[href*="/watch/lv"]')][0]?.href || '');
  if (!href) throw new Error('ランキングから配信が見つからない');
  return href.split('?')[0];
}

/** ページの中で動く: ゲージ1本の今の状態 */
function gaugeState() {
  const host = document.querySelector('[data-atmosphere-host]');
  if (!host) return { gone: 'no-host' };
  const hr = host.getBoundingClientRect();
  if (host.hidden || hr.width <= 0 || hr.height <= 0) return { gone: host.hidden ? 'hidden' : 'zero', temp: host.getAttribute('data-mood-temp') };
  const needle = host.querySelector('.nlsb-atm__needle');
  const word = (host.querySelector('.nlsb-atm__temp')?.textContent || '').trim();
  if (!needle) return { gone: 'no-needle', word };
  host.scrollIntoView({ block: 'nearest' });
  const nr = needle.getBoundingClientRect();
  const x = nr.left + nr.width / 2;
  let seen = 0;
  /** @type {string[]} */ const over = [];
  for (const y of [nr.top + 2, nr.top + nr.height / 2, nr.bottom - 2]) {
    const e = document.elementFromPoint(x, y);
    if (e === needle) seen++;
    else if (e) over.push(String(e.className || e.tagName).slice(0, 40));
  }
  const label = host.querySelector('.nlsb-atm__temp');
  const thermo = host.querySelector('.nlsb-atm__thermo')?.getBoundingClientRect();
  return {
    temp: host.getAttribute('data-mood-temp'), word, seen, over: over.slice(0, 2),
    pos: thermo && thermo.width > 0 ? Math.round(((x - thermo.left) / thermo.width) * 1000) / 10 : null,
    thermoW: thermo ? Math.round(thermo.width) : 0,
    cut: !!label && label.scrollWidth > label.clientWidth + 1,
  };
}

const headed = process.env.HEADED === '1';
const ctx = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  headless: !headed || browserWindow().headless,
  viewport: { width: 1400, height: 1000 },
  args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`, '--disable-features=DisableLoadExtensionCommandLineSwitch', '--no-first-run', '--autoplay-policy=no-user-gesture-required', '--mute-audio', ...(headed ? ['--window-position=-2400,0', '--start-minimized'] : [])],
});
const report = { at: new Date().toISOString(), extDir, samples: [], widths: [] };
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
  await panel.setViewportSize({ width: 420, height: 1000 });
  await panel.goto(`chrome-extension://${extId}/popup.html?inline=1&dock=sidepanel`, { waitUntil: 'domcontentloaded' });
  await watch.bringToFront();
  // 会場を開く(会場ボタンは後から載る)
  const toggle = watch.locator('.nlsb-toggle').first();
  for (let i = 0; i < 90 && !(await toggle.count()); i++) await watch.waitForTimeout(1000);
  if (await toggle.count()) await toggle.click({ timeout: 5000 }).catch(() => {});
  await watch.waitForTimeout(15000);
  const t0 = Date.now();
  const sum = { pop: { gone: 0, needleHidden: 0 }, venue: { gone: 0, needleHidden: 0 }, split: 0, n: 0 };
  const toneOf = (w) => (/ネガ/.test(w || '') ? 'neg' : /ポジ/.test(w || '') ? 'pos' : w ? 'mid' : '');
  while (Date.now() - t0 < measureMs) {
    await watch.waitForTimeout(1000);
    const pop = await panel.evaluate(gaugeState).catch((e) => ({ gone: 'err ' + String(e).slice(0, 60) }));
    const venue = await watch.evaluate(gaugeState).catch((e) => ({ gone: 'err ' + String(e).slice(0, 60) }));
    sum.n++;
    for (const [k, s] of [['pop', pop], ['venue', venue]]) {
      if (s.gone) sum[k].gone++;
      else if (s.seen < 3) sum[k].needleHidden++;
    }
    if (!pop.gone && !venue.gone && toneOf(pop.word) !== toneOf(venue.word)) sum.split++;
    const s = { t: Math.round((Date.now() - t0) / 1000), pop, venue };
    report.samples.push(s);
    if (s.t % 10 === 0) console.log(JSON.stringify(s));
  }
  // 横の欄の幅を変える
  for (const w of [240, 280, 320, 360, 420, 520, 700]) {
    await panel.setViewportSize({ width: w, height: 1000 });
    await panel.waitForTimeout(1500);
    const s = await panel.evaluate(gaugeState).catch((e) => ({ gone: 'err ' + String(e).slice(0, 60) }));
    report.widths.push({ w, ...s });
    console.log('WIDTH ' + JSON.stringify({ w, ...s }));
    await panel.locator('[data-atmosphere-host]').first().screenshot({ path: out.replace(/\.json$/, `-w${w}.png`) }).catch(() => {});
  }
  await watch.locator('[data-atmosphere-host]').first().screenshot({ path: out.replace(/\.json$/, '-venue.png') }).catch(() => {});
  report.summary = { version: report.version, ...sum, widthsNeedleHidden: report.widths.filter((x) => x.gone || x.seen < 3).map((x) => x.w) };
  console.log('SUMMARY ' + JSON.stringify(report.summary));
} finally {
  writeFileSync(out, JSON.stringify(report, null, 1));
  await ctx.close();
}
