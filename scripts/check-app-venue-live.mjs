/**
 * アプリだけの会場(/live?lv=)に、本物の放送のコメントが流れるかを確かめる計器(ニコニコへ届く PC で動かす)。
 *   手元の画面を本番と同じアドレスで開き、アプリの通信部品(CapacitorHttp)の代わりに Node の fetch で取りに行く。
 *   WebSocket はブラウザから本物につなぐ。画面は裏で動く(前に出ない)。
 *   読み上げは、端末の声の代わりに「誰の分をどの声で頼んだか」だけを数える(音は出さない)。
 *   ★webSocketUrl・viewUri・segment の URL は表示しない。出すのは数と画面の写真だけ。
 *
 *   steps = 最初の15回の通信(何を・何秒後に頼んで・何ミリ秒で返り・何が入っていたか)。最初の席が遅い原因を見る。
 *   arrivals = コメントの入った区切りが届いた秒と、その中のコメントが付いた時刻(どちらも開いてからの秒)。
 *     bubbleSec(吹き出しが出た秒)と並べると、空きが「コメントが無かった」のか「出し損ねた」のか分かる。
 *
 *   numbers = 数字の箱に出ている値(スマホは「数字を見る」を押してから写す)。strip = 下の1行。
 *
 * 使い方: npm run build のあと  node scripts/check-app-venue-live.mjs [lv…] [秒=45] [写真の置き場=.artifacts/app-venue]
 *   lv を省くと、放送中でコメントの一番多い配信を使う。
 */
import { mkdir, readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { ndgrCommentsFromSegment, readNdgrViewEntry } from '../src/lib/ndgrLiveFollow.js';
import { splitLengthDelimitedMessagesWithTail } from '../src/lib/lengthDelimitedStream.js';

const ORIGIN = 'https://app.tsuioku-no-kirameki.com';
const ROOT = resolve(fileURLToPath(new URL('../', import.meta.url)));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const SIZES = [['phone', 390, 844], ['tablet', 1194, 834], ['tablet-tall', 834, 1194], ['phone-side', 844, 390]];

const args = process.argv.slice(2);
const seconds = Number(args[1]) || 45;
const outDir = resolve(args[2] || '.artifacts/app-venue');

async function busiestLive() {
  const { lives } = await (await fetch(`${ORIGIN}/api/live-ranking`)).json();
  return lives.filter((l) => l.onAir !== false).sort((a, b) => (Number(b.commentCount) || 0) - (Number(a.commentCount) || 0))[0].liveId;
}

/** view の応答の中身(区切りの種類と、いまから何秒か)。URI は出さない。 */
function viewEntries(bytes) {
  const now = Date.now() / 1000;
  return splitLengthDelimitedMessagesWithTail(bytes).frames.map(readNdgrViewEntry)
    .map((e) => `${e.kind}${e.at || e.untilMs ? `:${Math.round((e.at || e.untilMs / 1000) - now)}` : ''}`).join(' ');
}

async function openVenue(browser, lv, [name, width, height]) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, deviceScaleFactor: 2 });
  const errors = [];
  const steps = [];
  const arrivals = [];
  const startedAt = Date.now();
  const sinceStart = (ms) => Math.round((ms - startedAt) / 100) / 10;
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(`${ORIGIN}/**`, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/api/')) {
      const r = await fetch(url);
      return route.fulfill({ status: r.status, contentType: 'application/json', body: await r.text() });
    }
    const path = resolve(ROOT, `.${url.pathname === '/live' ? '/app/live.html' : url.pathname}`);
    if (!path.startsWith(ROOT + sep)) return route.abort();
    return route.fulfill({ body: await readFile(path), contentType: TYPES[extname(path)] || 'application/octet-stream' });
  });
  await page.exposeFunction('nodeHttpGet', async ({ url, headers, responseType }) => {
    const from = Date.now();
    const r = await fetch(url, { headers });
    const body = Buffer.from(await r.arrayBuffer());
    if (url.includes('/segment/')) {
      const wrote = ndgrCommentsFromSegment(body).map((c) => sinceStart(c.atMs));
      if (wrote.length) arrivals.push({ sec: sinceStart(Date.now()), wrote });
    }
    if (steps.length < 15) {
      const at = new URL(url).searchParams.get('at');
      const kind = at ? `view ${Number(at) ? Math.round(Number(at) - from / 1000) : at}` : url.includes('/segment/') ? 'segment' : 'watch';
      steps.push(`${kind} 開始${from - startedAt} 所要${Date.now() - from} ${r.status} ${body.length}B ${at && r.ok ? viewEntries(body) : ''}`);
    }
    return { status: r.status, data: body.toString(responseType === 'arraybuffer' ? 'base64' : 'utf8') };
  });
  await page.addInitScript(() => {
    globalThis.Capacitor = {
      isNativePlatform: () => true,
      isPluginAvailable: (n) => n === 'CapacitorHttp' || n === 'TextToSpeech',
      Plugins: {
        CapacitorHttp: { get: (o) => globalThis.nodeHttpGet(o) },
        TextToSpeech: {
          getSupportedVoices: async () => ({ voices: ['jab', 'jac', 'jad', 'htm'].map((v) => ({ lang: 'ja-JP', name: '日本語', voiceURI: `ja-jp-x-${v}-local`, localService: true })) }),
          speak: (o) => {
            globalThis.spoken.push(`${o.voice}/${o.pitch}`);
            return new Promise((done) => { setTimeout(done, 400 + o.text.length * 120); });
          },
          stop: async () => {}
        }
      }
    };
    globalThis.spoken = [];
    globalThis.openedAt = Date.now();
  });
  await page.goto(`${ORIGIN}/live?lv=${lv}`);
  // 吹き出しは数秒で消えるので、出た回数と、同時に出た最大の数を数え続ける。
  await page.evaluate(() => {
    globalThis.bubbles = { shown: 0, peak: 0, gifts: 0, bubbleSec: [] };
    new MutationObserver((list) => {
      for (const m of list) {
        for (const n of m.addedNodes) {
          if (!n.classList?.contains('v-bubble')) continue;
          globalThis.bubbles.shown += 1;
          globalThis.bubbles.bubbleSec.push(Math.round((Date.now() - globalThis.openedAt) / 100) / 10);
        }
        if (m.type === 'attributes' && m.target.classList.contains('v-gift') && m.target.classList.contains('show')) globalThis.bubbles.gifts += 1;
      }
      globalThis.bubbles.peak = Math.max(globalThis.bubbles.peak, document.querySelectorAll('.v-bubble:not(.leaving)').length);
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  });
  await page.locator('.v-seat').first().waitFor({ timeout: 15_000 }).catch(() => {});
  const firstSeatMs = await page.evaluate(() => Date.now() - globalThis.openedAt);
  const seatsAtOpen = await page.locator('.v-seat').count();
  const board = () => page.locator('.v-top').allInnerTexts();
  const before = String(await board());
  await page.waitForTimeout(seconds * 1000);
  const topMoved = before !== String(await board());
  await page.locator('.v-bubble:not(.leaving)').first().waitFor({ timeout: 10_000 }).catch(() => {});
  await page.screenshot({ path: join(outDir, `${name}.png`) });
  const seen = await page.evaluate(() => ({
    status: document.querySelector('.v-status')?.textContent,
    seats: document.querySelectorAll('.v-seat').length,
    feed: document.querySelectorAll('.v-feed li[data-key]').length,
    supporters: document.querySelectorAll('.v-top button').length,
    spoken: globalThis.spoken.length,
    voices: new Set(globalThis.spoken).size,
    air: Boolean(document.querySelector('#lvWebVenue .nlsb-atm__thermo')),
    brokenFaces: [...document.querySelectorAll('#lvWebVenue img')].filter((i) => i.complete && !i.naturalWidth).length,
    ...globalThis.bubbles
  }));
  const strip = page.locator('.v-strip');
  const stripText = await strip.isVisible() ? await strip.innerText() : '';
  if (stripText) await strip.click();
  const numbers = page.locator('.v-numbers');
  const numberTexts = (await numbers.locator('.is-pinned :is(.now, .stats > span:not(.stats-actions))').allInnerTexts()).map((t) => t.replace(/\s+/g, ' '));
  const mood = await page.locator('#lvWebVenue .v-head .nlsb-atm__temp').textContent();
  const ranked = await numbers.locator('.is-pinned .cols li').count();
  if (stripText) {
    await page.screenshot({ path: join(outDir, `${name}-numbers.png`) });
    await numbers.getByRole('button', { name: '閉じる' }).click();
  }
  await page.locator('.v-seat').first().click();
  await page.screenshot({ path: join(outDir, `${name}-person.png`) });
  const words = await page.locator('#lvWebVenue dialog li').count();
  await page.close();
  return { name, firstSeatMs, seatsAtOpen, topMoved, ...seen, strip: stripText, numbers: numberTexts, mood, ranked, words, errors, steps, arrivals };
}

const lv = /^lv\d+$/.test(args[0] || '') ? args[0] : await busiestLive();
await mkdir(outDir, { recursive: true });
const browser = await chromium.launch();
const results = await Promise.all(SIZES.map((size) => openVenue(browser, lv, size)));
await browser.close();
console.log(JSON.stringify({ lv, seconds, results }, null, 2));
if (!results.every((r) => r.seats && r.feed && r.shown && r.topMoved && r.words && r.numbers.length === 5 && r.mood && !r.errors.length)) process.exitCode = 1;
