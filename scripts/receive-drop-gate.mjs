/**
 * 届いた通信を、拡張が読まずに捨てていないかの計器(ニコ生)。良い版の条件の1つ。
 *
 * 視聴ページの見本を開き、2,000,000 バイトを超える長さ区切りの通信と、ふつうの大きさの通信を1本ずつ流す。
 * 数 = 捨てたと拡張が数えた件数 + 流したのに読めなかったコメントの件数。
 * 拡張がページに入らなければ null(未測定)。本物のサイトへは出ない。
 *
 * 使い方: node scripts/receive-drop-gate.mjs
 */
import { chromium } from 'playwright';
import { resolve } from 'node:path';
import { RECEIVE_DROP_ATTR, readReceiveDropCount } from '../src/lib/receiveDropCount.js';
import { browserWindow } from './lib/browser-window.mjs';

const LV = 'lv349990003';
const SEGMENT = 'https://mpn.live.nicovideo.jp/data/segment/v4/receive-drop-gate';

/** @param {number} n */
function varint(n) {
  const out = [];
  let rest = n;
  while (rest > 127) {
    out.push((rest % 128) | 128);
    rest = Math.floor(rest / 128);
  }
  return Buffer.from([...out, rest]);
}
const num = (/** @type {number} */ field, /** @type {number} */ n) => Buffer.concat([varint(field * 8), varint(n)]);
const block = (/** @type {number} */ field, /** @type {Buffer} */ body) => Buffer.concat([varint(field * 8 + 2), varint(body.length), body]);

/** 番号 from から count 件のコメントを、公式と同じ長さ区切りの列にする。 @param {number} from @param {number} count @param {number} chars 本文の長さ */
export function commentStream(from, count, chars) {
  return Buffer.concat(Array.from({ length: count }, (_, i) => {
    const no = from + i;
    const chat = Buffer.concat([
      block(1, Buffer.from(`${no} `.padEnd(chars, 'w'))),
      num(3, no * 10),
      num(5, 100_000 + (no % 500)),
      num(8, no),
    ]);
    const message = block(2, block(1, chat));
    return Buffer.concat([varint(message.length), message]);
  }));
}

/** @returns {Promise<{ receiveDropped: number|null, detail: Record<string, unknown> }>} */
export async function measureReceiveDrop() {
  const extDir = resolve(process.env.EXT_DIR || 'extension');
  const big = { count: 3_000, body: commentStream(1, 3_000, 800) };
  const small = { count: 200, body: commentStream(3_001, 200, 20) };
  if (big.body.length <= 2_000_000) throw new Error('流す通信が上限より小さい');
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    ...browserWindow(),
    args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`],
  });
  try {
    await context.route('**/*', (route) => {
      const url = route.request().url();
      if (!/^https?:/.test(url)) return route.continue();
      if (url.startsWith(SEGMENT)) {
        return route.fulfill({ status: 200, contentType: 'application/octet-stream', body: url.endsWith('big') ? big.body : small.body });
      }
      if (route.request().resourceType() !== 'document') return route.fulfill({ status: 204, body: '' });
      const data = JSON.stringify({ program: { nicoliveProgramId: LV, status: 'ON_AIR', title: '見本', beginTime: Math.floor(Date.now() / 1000) - 600 } });
      return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: `<!doctype html><title>見本</title><script id="embedded-data" data-props='${data}'></script>` });
    });
    const page = await context.newPage();
    const readAttr = (/** @type {string} */ name) => page.evaluate((n) => document.documentElement.getAttribute(n), name);
    // 起動した直後のタブには拡張がまだ入らないことがある。入るまで数回だけ開き直す
    for (let i = 0; i < 5 && (await readAttr(RECEIVE_DROP_ATTR)) == null; i += 1) {
      await page.goto(`https://live.nicovideo.jp/watch/${LV}`, { waitUntil: 'load' }).catch(() => {});
      await page.waitForTimeout(1_000);
    }
    if ((await readAttr(RECEIVE_DROP_ATTR)) == null) return { receiveDropped: null, detail: { reason: '拡張が視聴ページに入っていない' } };
    for (const name of ['big', 'small']) {
      // 開いた直後の最初の通信は、見本の返事に差し替わらず失敗することがある。届くまで数回だけやり直す
      for (let i = 0; ; i += 1) {
        const arrived = await page.evaluate((url) => fetch(url).then((r) => r.arrayBuffer()).then((b) => b.byteLength > 0, () => false), `${SEGMENT}/${name}`);
        if (arrived) break;
        if (i >= 4) return { receiveDropped: null, detail: { reason: '見本の通信が届かない' } };
        await page.waitForTimeout(500);
      }
    }
    const sent = big.count + small.count;
    let read = 0;
    for (let i = 0; i < 60 && read < sent; i += 1) {
      read = Number(/ c=(\d+)/.exec((await readAttr('data-nls-ndgr')) || '')?.[1] || 0);
      if (read < sent) await page.waitForTimeout(500);
    }
    const attr = await readAttr(RECEIVE_DROP_ATTR);
    const dropped = readReceiveDropCount(attr);
    return { receiveDropped: dropped == null ? null : dropped + Math.max(0, sent - read), detail: { sent, read, bytes: big.body.length, attr } };
  } finally {
    await context.close();
  }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const r = await measureReceiveDrop();
  console.log(`[receive-drop] ${r.receiveDropped == null ? '未測定' : `${r.receiveDropped}件`} ${JSON.stringify(r.detail)}`);
  process.exit(r.receiveDropped == null ? 2 : r.receiveDropped > 0 ? 1 : 0);
}
