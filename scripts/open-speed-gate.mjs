/**
 * 会場と横の欄(POP)が、押してから何ミリ秒で開くかを全サービスで測り、良い版より遅ければ止める。
 *
 * venueOpenMs = 「会場モード」を押してから、会場の舞台が見えるまで。
 * popOpenMs = ツールバーを押してから、本物の横の欄の覆いが外れて中身が見えるまで。
 * 開かなければ null。今の版と良い版を同じ PC で交互に測るので、PC の速さの違いは入らない。本物のサイトへは出ない。
 *
 * 使い方: node scripts/open-speed-gate.mjs --base <良い版の extension フォルダ>
 *   --base が無いときは、待てる時間だけで判定する。EXT_DIR=測る拡張(既定 extension)・OPEN_RUNS=回数(既定 3)
 */
import { chromium } from 'playwright';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserWindow } from './lib/browser-window.mjs';
import { SERVICE_PAGES } from './lib/service-pages.mjs';

/** @typedef {{ venueOpenMs: number|null, popOpenMs: number|null }} OpenMs */
/** @typedef {Record<string, OpenMs>} OpenRows */

const PARTS = /** @type {const} */ ([['venueOpenMs', '会場'], ['popOpenMs', '横の欄']]);
/** 良い版が遅くても、これより長くは待たせない */
const WAIT_LIMIT_MS = 5000;
const GIVE_UP_MS = 10_000;

/** 良い版の1.5倍+0.3秒を超えたら「遅くなった」。小さいゆらぎでは止めない。 @param {OpenRows} now @param {OpenRows} base @returns {string[]} */
export function judgeOpenSpeed(now, base) {
  return [...new Set([...Object.keys(now), ...Object.keys(base)])].flatMap((name) => PARTS.flatMap(([key, label]) => {
    const ms = now[name]?.[key] ?? null;
    const good = base[name]?.[key] ?? null;
    if (ms === null) return [`${name} の${label}: 開かない`];
    if (ms <= Math.min(WAIT_LIMIT_MS, good === null ? WAIT_LIMIT_MS : good * 1.5 + 300)) return [];
    return [`${name} の${label}: ${good === null ? '' : `${good}ms → `}${ms}ms`];
  }));
}

/** @param {OpenRows[]} runs @returns {OpenRows} */
export function medianOpenMs(runs) {
  const middle = (/** @type {Array<number|null>} */ list) => {
    const ms = list.map((n) => n ?? Infinity).sort((a, b) => a - b)[Math.floor(list.length / 2)];
    return Number.isFinite(ms) ? ms : null;
  };
  return Object.fromEntries(Object.keys(runs[0] ?? {}).map((name) => [name, {
    venueOpenMs: middle(runs.map((r) => r[name].venueOpenMs)),
    popOpenMs: middle(runs.map((r) => r[name].popOpenMs)),
  }]));
}

/** @param {OpenRows} rows @returns {OpenMs} */
export function slowestOpenMs(rows) {
  const slowest = (/** @type {'venueOpenMs'|'popOpenMs'} */ key) => {
    const list = Object.values(rows).map((r) => r[key]);
    return list.length === 0 || list.includes(null) ? null : Math.max(.../** @type {number[]} */ (list));
  };
  return { venueOpenMs: slowest('venueOpenMs'), popOpenMs: slowest('popOpenMs') };
}

const sleep = (/** @type {number} */ ms) => new Promise((done) => setTimeout(done, ms));

/** 会場のボタンを押し、舞台が見えた描画までを、ページの中の時計で測る。 @param {import('playwright').Page} page */
async function venueOpenMs(page) {
  await page.locator('#nlsb-venue-root .nlsb-toggle').waitFor({ timeout: GIVE_UP_MS });
  return page.evaluate((giveUp) => new Promise((done) => {
    const from = performance.now();
    const look = () => {
      const stage = document.querySelector('.nlsb-stage');
      const ms = performance.now() - from;
      if (document.documentElement.classList.contains('nlsb-venue-open') && stage?.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && stage.getBoundingClientRect().height > 100) done(Math.round(ms));
      else if (ms > giveUp) done(null);
      else requestAnimationFrame(look);
    };
    /** @type {HTMLElement} */ (document.querySelector('#nlsb-venue-root .nlsb-toggle')).click();
    requestAnimationFrame(look);
  }), GIVE_UP_MS);
}

const POP_READY = `(() => {
  const frame = document.querySelector('iframe');
  const main = frame?.contentDocument?.getElementById('nlPopupPrimary');
  return Boolean(main && !frame.classList.contains('nl-ifr-loading') && frame.contentDocument.body.classList.contains('nl-inline')
    && main.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && main.getBoundingClientRect().height > 100);
})()`;

/** Playwright は横の欄をページとして見せないので、CDP で直接のぞく。 @param {import('playwright').CDPSession} cdp */
function panelReader(cdp) {
  let last = 0;
  /** @type {Map<number, (value: unknown) => void>} */
  const waiting = new Map();
  cdp.on('Target.receivedMessageFromTarget', ({ message }) => {
    const { id, result } = JSON.parse(message);
    waiting.get(id)?.(result?.result?.value);
    waiting.delete(id);
  });
  return (/** @type {string} */ sessionId, /** @type {string} */ expression) => Promise.race([
    sleep(GIVE_UP_MS),
    new Promise((done) => {
      last += 1;
      waiting.set(last, done);
      cdp.send('Target.sendMessageToTarget', { sessionId, message: JSON.stringify({ id: last, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }) }).catch(() => done(undefined));
    }),
  ]);
}

/** 1つの拡張で、全サービスを1回ずつ開く。 @param {string} extDir @returns {Promise<OpenRows>} */
export async function measureOpenSpeed(extDir) {
  const dir = resolve(extDir);
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    ...browserWindow(),
    args: [`--disable-extensions-except=${dir}`, `--load-extension=${dir}`, '--enable-unsafe-extension-debugging', '--mute-audio'],
  });
  try {
    await context.route(/^https?:\/\//, (r) => (r.request().resourceType() === 'document'
      ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>配信</title><main>配信のページ</main>' })
      : r.fulfill({ status: 404, body: '' })));
    const sw = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
    await sw.evaluate(() => chrome.storage.local.set({ nls_recording_enabled: true, nls_recording_consent_v1: 'agreed', nls_extension_usage_terms_ack: true }));
    const cdp = await /** @type {import('playwright').Browser} */ (context.browser()).newBrowserCDPSession();
    const read = panelReader(cdp);
    const panel = async () => (await cdp.send('Target.getTargets')).targetInfos.find((t) => /\/sidepanel\.html/.test(t.url));

    /** @param {string} url */
    const popOpenMs = async (url) => {
      const tab = (await cdp.send('Target.getTargets', { filter: [{ type: 'tab' }] })).targetInfos.find((t) => t.url === url);
      if (!tab) return null;
      const from = Date.now();
      void /** @type {any} */ (cdp).send('Extensions.triggerAction', { id: new URL(sw.url()).host, targetId: tab.targetId }).catch(() => {});
      /** @type {{ targetId: string, sessionId: string } | null} */
      let opened = null;
      let ms = null;
      while (ms === null && Date.now() - from < GIVE_UP_MS) {
        if (!opened) {
          const found = await panel();
          if (found) opened = { targetId: found.targetId, ...await cdp.send('Target.attachToTarget', { targetId: found.targetId, flatten: false }) };
        }
        if (opened && await read(opened.sessionId, POP_READY) === true) ms = Date.now() - from;
        else await sleep(20);
      }
      if (opened) await cdp.send('Target.closeTarget', { targetId: opened.targetId }).catch(() => {});
      return ms;
    };

    /** @type {OpenRows} */
    const rows = {};
    for (const [name, url] of Object.entries(SERVICE_PAGES)) {
      const page = await context.newPage();
      await page.goto(url);
      const venue = await venueOpenMs(page).catch(() => null);
      await page.reload();
      await page.locator('#nlsb-venue-root .nlsb-toggle').waitFor({ timeout: GIVE_UP_MS }).catch(() => {});
      rows[name] = { venueOpenMs: venue, popOpenMs: await popOpenMs(url) };
      await page.close();
    }
    return rows;
  } finally {
    await context.close();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const at = process.argv.indexOf('--base');
  const baseDir = at > 0 ? process.argv[at + 1] : '';
  /** @type {OpenRows[]} */
  const now = [];
  /** @type {OpenRows[]} */
  const base = [];
  for (let i = 0; i < Number(process.env.OPEN_RUNS || 3); i += 1) {
    now.push(await measureOpenSpeed(process.env.EXT_DIR || 'extension'));
    if (baseDir) base.push(await measureOpenSpeed(baseDir));
  }
  const [head, good] = [medianOpenMs(now), medianOpenMs(base)];
  const show = (/** @type {number|null|undefined} */ ms) => (ms == null ? '-' : `${ms}ms`);
  for (const name of Object.keys(head)) console.log(`${name}: ${PARTS.map(([key, label]) => `${label} ${show(good[name]?.[key])} → ${show(head[name][key])}`).join(' / ')}`);
  const slower = judgeOpenSpeed(head, good);
  console.log(slower.length ? `遅くなった・開かない:\n${slower.join('\n')}` : '全サービスで、良い版と同じくらい早く開く');
  process.exit(slower.length ? 1 : 0);
}
