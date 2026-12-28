// tiktok-recording.spec.js — TikTok LIVE の配信ページを開くと、ページ自身のソケットの受信を写してコメント・ギフト・
//   配信中の順位を記録し、サイドパネル側からコメントを送れるか。ログインしていない(ソケットが開かない)ときは
//   計器とページに理由を出すか(council/tiktok-support-PLAN.md・計器で確かめる: りんくに見え方を聞かない)。
//
// 本物の TikTok には出ない(CI もクラウドも出られない):
//   - www.tiktok.com のページと /api-live/user/room/・webcast.tiktok.com の gift/list → Playwright の route で差し替え
//   - webcast-ws.tiktok.com のソケット → Chromium の名前解決を 127.0.0.1 に向け、手元の TLS の WebSocket で役をする
//   形(PushFrame・gzip・番号)は 2026-11-09 の PC 実測(本物・ログイン済み・値抜き)から写した(値は作りもの)。
import { test as base, chromium, expect } from '@playwright/test';
import { readStreamSummary } from './readStreamSummary.js';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import https from 'node:https';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { captureSupportEvidence } from './supportEvidence.js';
import { expectPickupFace, expectVenueBasics, readVenueState } from './venueProbe.js';
import { paintedText } from './paintedText.js';
import { withRecordingDiag } from './recordingDiag.js';
import { readRecordRows, recordRowLine } from './readRecordRows.js';
import { expectInfluenceFacesShown } from './influenceFaces.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extensionPath = path.resolve(__dirname, '../../extension');

const UNIQUE = 'some.user';
const ROOM = '7571234567890123456';
const KEY = `tt.${UNIQUE}.${ROOM}`;
const OTHER = 'quiet.user';
const OTHER_ROOM = '7579999999999999999';
// ページ内で別の配信へ移った先(ページはソケットを開き直さず使い回す=URL の room_id は前の配信 ROOM のまま・2026-11-12 PC)
const MOVED = 'moved.user';
const MOVED_ROOM = '7578888888888888888';
const MOVED_KEY = `tt.${MOVED}.${MOVED_ROOM}`;
const WS_HOST = 'webcast-ws.tiktok.com';
const T0 = Date.now();
const AV = 'https://p16-sign-sg.tiktokcdn.com/aweme/100x100/a.webp';
const GIMG = 'https://p16-webcast.tiktokcdn.com/img/alisg/webcast-sg/resource/rose.png~tplv-obj.webp';

// ---- protobuf の小さな書き手 ----
const enc = new TextEncoder();
/** @param {bigint|number} v */
function varint(v) {
  let x = BigInt(v);
  const out = [];
  do {
    let b = Number(x & 0x7fn);
    x >>= 7n;
    if (x) b |= 0x80;
    out.push(b);
  } while (x);
  return out;
}
/** @param {number} no @param {bigint|number} v */
const fv = (no, v) => [...varint((no << 3) | 0), ...varint(v)];
/** @param {number} no @param {number[]|Uint8Array|string} b */
const fb = (no, b) => {
  const bytes = typeof b === 'string' ? [...enc.encode(b)] : [...b];
  return [...varint((no << 3) | 2), ...varint(bytes.length), ...bytes];
};
/** @param {string|number} id @param {string} nick @param {string} unique */
const user = (id, nick, unique) => [...fv(1, BigInt(id)), ...fb(3, nick), ...fb(9, fb(1, AV)), ...fb(38, unique)];
const common = (/** @type {number} */ ms) => fb(1, fv(4, ms));
const chat = (/** @type {string} */ uid, /** @type {string} */ nick, /** @type {string} */ text, /** @type {number} */ ms) => [...common(ms), ...fb(2, user(uid, nick, `u${uid}`)), ...fb(3, text)];
/** @param {{ uid: string, nick: string, giftId: number, count: number, end?: boolean, group: number, type: number, diamond: number, en: string, ms: number }} o */
const gift = (o) => [
  ...common(o.ms),
  ...fv(2, o.giftId),
  ...(o.end ? [] : fv(3, 1)),
  ...fv(5, o.count),
  ...fb(7, user(o.uid, o.nick, `u${o.uid}`)),
  ...(o.end ? fv(9, 1) : []),
  ...fv(11, o.group),
  ...fb(15, [...fb(1, fb(1, GIMG)), ...fv(5, o.giftId), ...fv(11, o.type), ...fv(12, o.diamond), ...fb(16, o.en)]),
];
const seq = (/** @type {number} */ viewers) => [
  ...fb(2, [...fv(1, 900), ...fb(2, user('31', 'おおもの', 'u31')), ...fv(3, 1)]),
  ...fb(2, [...fv(1, 3), ...fb(2, user('21', 'ばらのひと', 'u21')), ...fv(3, 2)]),
  ...fv(3, viewers),
];
/** @param {[string, number[], number][]} msgs 型・中身・msgId */
const responseBody = (msgs) => Buffer.from(msgs.flatMap(([type, payload, id]) => fb(1, [...fb(1, type), ...fb(2, payload), ...fv(3, id)])));
/** @param {[string, number[], number][]} msgs */
const frame = (msgs) => Buffer.from([...fv(1, 1), ...fv(2, 99), ...fb(6, 'pb'), ...fb(7, 'msg'), ...fb(8, zlib.gzipSync(responseBody(msgs)))]);
/** 部屋の番号(common 1.3)つきのコメント */
const roomChat = (/** @type {string} */ room, /** @type {string} */ uid, /** @type {string} */ nick, /** @type {string} */ text, /** @type {number} */ ms) => [...fb(1, [...fv(3, BigInt(room)), ...fv(4, ms)]), ...fb(2, user(uid, nick, `u${uid}`)), ...fb(3, text)];
const MOVED_FRAMES = [
  frame([
    ['WebcastChatMessage', roomChat(MOVED_ROOM, '51', 'うつったひと', 'こっちの配信', T0 + 6000), 6001],
    // 前の配信の残り(中身の部屋が ROOM)は移った先の記録に入れない
    ['WebcastChatMessage', roomChat(ROOM, '52', 'まえのひと', 'まえの配信', T0 + 6100), 6002],
  ]),
];
const FRAMES = [
  frame([
    ['WebcastChatMessage', chat('11', 'ファンA', 'わこつ', T0 + 1000), 1001],
    ['WebcastMemberMessage', [...fb(2, user('12', 'ファンB', 'u12')), ...fv(3, 70)], 1002],
  ]),
  // 同じコメント(同じ msgId)は重ねない
  frame([['WebcastChatMessage', chat('11', 'ファンA', 'わこつ', T0 + 1000), 1001]]),
  // 連打のバラ(一覧で combo)= 1・2・3(終わり)で 3 個を1回だけ
  frame([['WebcastGiftMessage', gift({ uid: '21', nick: 'ばらのひと', giftId: 5655, count: 1, group: 1, type: 1, diamond: 1, en: 'Rose', ms: T0 + 2000 }), 2001]]),
  frame([['WebcastGiftMessage', gift({ uid: '21', nick: 'ばらのひと', giftId: 5655, count: 2, group: 1, type: 1, diamond: 1, en: 'Rose', ms: T0 + 2100 }), 2002]]),
  frame([['WebcastGiftMessage', gift({ uid: '21', nick: 'ばらのひと', giftId: 5655, count: 3, end: true, group: 1, type: 1, diamond: 1, en: 'Rose', ms: T0 + 2200 }), 2003]]),
  // 連打できないライオン(一覧で combo=false)は終わりの印なしで数える
  frame([['WebcastGiftMessage', gift({ uid: '31', nick: 'おおもの', giftId: 6064, count: 1, group: 2, type: 2, diamond: 500, en: 'Lion', ms: T0 + 3000 }), 3001]]),
  // 一覧に無い連打(type 1)で終わりの印が来ない → 待ってから最後の数で・名前は英語の控え
  frame([['WebcastGiftMessage', gift({ uid: '41', nick: 'ふしぎ', giftId: 9999, count: 2, group: 3, type: 1, diamond: 5, en: 'Mystery', ms: T0 + 4000 }), 4001]]),
  frame([
    ['WebcastRoomUserSeqMessage', seq(77), 5001],
    ['WebcastChatMessage', chat('12', 'ファンB', 'こんばんは', T0 + 5000), 5002],
    // スタンプだけのコメント(本文の field 3 が無く field 13 にスタンプ・2026-11-09 PC 実測の形)
    ['WebcastChatMessage', [...common(T0 + 5100), ...fb(2, user('13', 'ファンC', 'u13')), ...fb(13, [...fv(1, 0), ...fb(2, [...fb(1, '7300000000000000001'), ...fb(2, fb(1, GIMG))])])], 5003],
  ]),
];
// 開いた瞬間に出ている直近のコメント(/webcast/im/fetch/ の応答)。ソケットにも来た同じコメント(1001)は重ねない
const HISTORY = {
  [ROOM]: responseBody([
    ['WebcastChatMessage', roomChat(ROOM, '14', 'まえからいた人', '開く前のコメント', T0 - 60_000), 901],
    ['WebcastChatMessage', roomChat(ROOM, '11', 'ファンA', 'わこつ', T0 + 1000), 1001],
  ]),
  [MOVED_ROOM]: responseBody([['WebcastChatMessage', roomChat(MOVED_ROOM, '53', 'さきにいた人', '移る前のコメント', T0 - 30_000), 902]]),
};
const GIFT_LIST = {
  data: {
    gifts: [
      { id: 5655, name: 'バラ', diamond_count: 1, combo: true, type: 1, image: { url_list: [GIMG] } },
      { id: 6064, name: 'ライオン', diamond_count: 500, combo: false, type: 2, image: { url_list: [GIMG] } },
    ],
  },
};
const WANT_ROWS = [
  'superchat:tt:21:ばらのひと:バラ ×3:3:TTCOIN:face',
  'superchat:tt:31:おおもの:ライオン:500:TTCOIN:face',
  'superchat:tt:41:ふしぎ:Mystery ×2:10:TTCOIN:face',
  'text:tt:11:ファンA:わこつ:0::face',
  'text:tt:12:ファンB:こんばんは:0::face',
  'text:tt:13:ファンC:[スタンプ]:0::face',
  'text:tt:14:まえからいた人:開く前のコメント:0::face',
];

/** @param {boolean} socket ログイン済み(ページがコメントのソケットを開く) @param {string} room ソケットの URL の room_id @param {string} [extra] @param {string} [chatRoom] コメントの送り先の部屋 */
const pageHtml = (socket, room, extra = '', chatRoom = room) => `<!doctype html><html><head><meta charset="utf-8"><title>TikTok LIVE</title></head><body>
<div data-e2e="live-chat-input-container"><div data-e2e="room-chat-input-field" contenteditable="plaintext-only" placeholder="${socket ? '入力...' : 'コメントをオフにする'}"></div>
<div data-e2e="room-chat-send-btn" id="send">送信</div></div>
<div data-e2e="live-chat-container" id="chat"></div>
<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${JSON.stringify({ __DEFAULT_SCOPE__: { 'webapp.app-context': socket ? { user: { uid: '99', nickName: 'わたし', uniqueId: 'watashi', avatarUri: [AV] } } : {} } })}</script>
<script>
  window.__sent = [];
  document.getElementById('send').addEventListener('click', () => {
    const el = document.querySelector('[data-e2e="room-chat-input-field"]');
    const text = el.innerText.trim();
    window.__sent.push(text);
    if (text === 'おそい') setTimeout(() => { const box = el.cloneNode(); box.textContent = ''; el.replaceWith(box); }, 1200);
    else el.textContent = '';
    // 本物と同じく、受け付けられたらページが自分で画面に足す(ソケットには返ってこない・2026-12-23 本物のページの JS で確認)
    const q = new URLSearchParams({ aid: '1988', room_id: '${chatRoom}', content: text });
    const url = 'https://webcast.tiktok.com/webcast/room/' + (text.includes('べつの口') ? 'chat_v2' : 'chat') + '/?' + q;
    const addRow = (who) => {
      const row = document.createElement('div');
      row.dataset.e2e = 'chat-message';
      row.innerHTML = '<div><div data-e2e="message-owner-name">' + who + '</div><div></div></div>';
      row.firstChild.lastChild.textContent = text;
      document.getElementById('chat').append(row);
    };
    const show = (j) => {
      if (j.status_code === 0) { if (!text.includes('おくれる返事')) addRow('わたし'); }
      // 断られた直後に、ほかの人が同じ文を書いた
      else addRow('ほかのひと');
    };
    if (text.includes('おくれる返事')) addRow('わたし');
    if (window.__sent.length % 2) {
      const x = new XMLHttpRequest();
      x.open('POST', url);
      x.onload = () => show(JSON.parse(x.responseText));
      x.send();
    } else fetch(url, { method: 'POST' }).then((res) => res.json()).then(show);
  });
  // 直近のコメントは、1つ目の配信では fetch・移った先では XHR で読む(どちらの読み方でも写す)
  ${socket && chatRoom === room ? `fetch('https://webcast.tiktok.com/webcast/im/fetch/?aid=1988&history_comment_count=6&room_id=${chatRoom}&X-Bogus=x').then((r) => r.arrayBuffer());` : ''}
  ${socket && chatRoom !== room ? `{ const h = new XMLHttpRequest(); h.open('GET', 'https://webcast.tiktok.com/webcast/im/fetch/?aid=1988&history_comment_count=6&room_id=${chatRoom}&X-Bogus=x'); h.responseType = 'arraybuffer'; h.send(); }` : ''}
  ${socket ? `fetch('https://webcast.tiktok.com/webcast/gift/list/?aid=1988&room_id=${room}&X-Bogus=x', { credentials: 'include' })
    .then((r) => r.json())
    .then(() => {
      const ws = new WebSocket('wss://${WS_HOST}/webcast/im/ws_proxy/ws_reuse_supplement/?aid=1988&room_id=${room}${extra}&X-Bogus=x');
      ws.binaryType = 'arraybuffer';
      ws.onmessage = () => { window.__pageGot = (window.__pageGot || 0) + 1; };
    });` : ''}
</script></body></html>`;

function startFakeSocket() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-ws-'));
  const key = path.join(dir, 'key.pem');
  const cert = path.join(dir, 'cert.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '1', '-subj', `/CN=${WS_HOST}`, '-addext', `subjectAltName=DNS:${WS_HOST}`], { stdio: 'ignore' });
  const server = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) });
  const wss = new WebSocketServer({ server });
  /** @type {string[]} */
  const paths = [];
  /** @type {import('ws').WebSocket[]} */
  const sockets = [];
  wss.on('connection', (ws, req) => {
    paths.push(String(req.url));
    sockets.push(ws);
    // 拡張の入口(document_idle)より先に届く分も出るよう、すぐ送り始める
    (String(req.url).includes('moved=1') ? MOVED_FRAMES : FRAMES).forEach((f, i) => setTimeout(() => ws.send(f), 200 + i * 150));
    // ハートビート(hb)は読まない
    setTimeout(() => ws.send(Buffer.from([...fb(6, 'pb'), ...fb(7, 'hb'), ...fb(8, [1])])), 100);
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const port = /** @type {any} */ (server.address()).port;
      const spki = execFileSync('sh', ['-c', `openssl x509 -in '${cert}' -pubkey -noout | openssl pkey -pubin -outform der | openssl dgst -sha256 -binary | base64`]).toString().trim();
      resolve({ port, spki, paths, sockets, close: () => new Promise((r) => { wss.close(); server.close(() => r(undefined)); }) });
    });
  });
}

const test = base.extend({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixture API
  sock: async ({}, use) => {
    const p = await startFakeSocket();
    await use(p);
    await /** @type {any} */ (p).close();
  },
  context: async ({ sock }, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      ignoreHTTPSErrors: true,
      env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(?:https?|all)_proxy$/i.test(k))),
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
        `--host-resolver-rules=MAP ${WS_HOST}:443 127.0.0.1:${/** @type {any} */ (sock).port}`,
        `--ignore-certificate-errors-spki-list=${/** @type {any} */ (sock).spki}`,
        '--ignore-certificate-errors',
        '--no-proxy-server',
        '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights',
      ],
    });
    try {
      await use(context);
    } finally {
      await context.close();
    }
  },
});

/** @param {import('@playwright/test').BrowserContext} context */
async function extWorker(context) {
  const deadline = Date.now() + 60_000;
  for (;;) {
    const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
    if (sw) return sw;
    if (Date.now() > deadline) throw new Error('service worker not found');
    await new Promise((r) => setTimeout(r, 100));
  }
}

/** @param {any} sw */
const readRows = async (sw, key = KEY) => (await readRecordRows(sw, key)).map(recordRowLine).sort();

test('TikTok のコメント・ギフト・配信中の順位を記録し、送信も届く・未ログインは理由を出す', async ({ context, sock }) => {
  test.setTimeout(180_000);
  let live = true;
  /** @type {Record<string, number>} 配信の情報の口を読んだ回数(名前ごと) */
  const infoCalls = {};
  await context.route(/^https:\/\/[^/]*tiktokcdn\.com\//, (route) =>
    route.fulfill(route.request().url() === AV ? { contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>' } : { status: 404, body: '' }));
  /** @type {() => void} */
  let releaseMovedInfo = () => {};
  /** @type {Promise<void>} */
  const movedInfoReady = new Promise((r) => { releaseMovedInfo = r; });
  await context.route('https://webcast.tiktok.com/**', async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === '/webcast/gift/list/') return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': 'https://www.tiktok.com', 'access-control-allow-credentials': 'true' }, body: JSON.stringify(GIFT_LIST) });
    if (u.pathname === '/webcast/im/fetch/') return route.fulfill({ status: 200, contentType: 'application/protobuffer', headers: { 'access-control-allow-origin': '*' }, body: HISTORY[String(u.searchParams.get('room_id'))] });
    if (/^\/webcast\/room\/chat(?:_v2)?\/$/.test(u.pathname)) {
      if (String(u.searchParams.get('content')).includes('おくれる返事')) await new Promise((r) => { setTimeout(r, 5000); });
      const refused = String(u.searchParams.get('content')).includes('ことわられる');
      return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(refused ? { status_code: 4003, data: { message: 'x' } } : { status_code: 0, data: {} }) });
    }
    return route.fulfill({ status: 404, body: '' });
  });
  await context.route('https://www.tiktok.com/**', async (route) => {
    const u = new URL(route.request().url());
    const json = (/** @type {any} */ body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    // コメントした人の公開プロフィール(本物と同じ webapp.user-detail の形)。人数は uniqueId の長さから作る
    const person = /^\/@([A-Za-z0-9_.]+)$/.exec(u.pathname);
    if (person && route.request().resourceType() !== 'document') {
      const id = /^u(\d+)$/.exec(person[1])?.[1] || '';
      const detail = { userInfo: { user: { id, uniqueId: person[1] }, stats: { followerCount: person[1].length * 1000 } } };
      return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: `<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${JSON.stringify({ __DEFAULT_SCOPE__: { 'webapp.user-detail': detail } })}</script>` });
    }
    if (u.pathname === '/api-live/user/room/') {
      const who = String(u.searchParams.get('uniqueId') || '');
      if (who === MOVED) await movedInfoReady;
      infoCalls[who] = (infoCalls[who] || 0) + 1;
      const room = who === OTHER ? OTHER_ROOM : who === MOVED ? MOVED_ROOM : ROOM;
      const on = who === OTHER || who === MOVED || live;
      return json({
        data: {
          liveRoom: { status: on ? 2 : 4, title: who === OTHER ? 'しずかな配信' : 'ざつだん配信', startTime: Math.floor(T0 / 1000) - 60, liveRoomStats: { userCount: 50, enterCount: 300 } },
          user: { id: who === OTHER ? '6900000000000000002' : '6900000000000000001', roomId: room, nickname: who === OTHER ? 'しずか' : 'はいしんしゃ', uniqueId: who, avatarThumb: AV, status: on ? 2 : 4 },
        },
        statusCode: 0,
      });
    }
    if (u.pathname.startsWith('/api-live/')) return route.fulfill({ status: 404, body: '' });
    if (u.pathname.startsWith(`/@${MOVED}/`)) return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: pageHtml(true, ROOM, '&moved=1', MOVED_ROOM) });
    const signedIn = u.pathname.startsWith(`/@${UNIQUE}/`);
    return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: pageHtml(signedIn, signedIn ? ROOM : OTHER_ROOM) });
  });

  const sw = await extWorker(context);
  const page = await context.newPage();
  await page.goto(`https://www.tiktok.com/@${UNIQUE}/live`);

  // 記録: 同じ msgId は1件・連打は終わりに1回・連打できないものはすぐ・終わりの印が来ない連打は待ってから
  await withRecordingDiag({ sw, context }, () => expect.poll(() => readRows(sw), { timeout: 40_000 }).toEqual(WANT_ROWS));
  expect(/** @type {any} */ (sock).paths.some((p) => p.includes(`room_id=${ROOM}`))).toBe(true);
  // ページ自身の受信は止めていない(写すだけ)
  expect(await page.evaluate(() => /** @type {any} */ (window).__pageGot)).toBe(FRAMES.length + 1);

  // 計器: ソケットにコメントが届いてから記録(IndexedDB)に入るまでの時間。
  //   拡張の側でかかる分だけを測る(TikTok のサーバーから届くまでは含まない)。
  //   受け口は 200ms ごとにまとめて送る(FLUSH_MS)ので、その分+保存の時間が目安。2026-11-15 に足した。
  const ws = /** @type {any} */ (sock).sockets.find((/** @type {any} */ w) => w.readyState === 1);
  /** @type {number[]} */
  const lagMs = [];
  for (let i = 0; i < 8; i += 1) {
    const text = `はかる${i}`;
    const sentAt = Date.now();
    ws.send(frame([['WebcastChatMessage', chat(String(70 + i), `はかる人${i}`, text, sentAt), 7001 + i]]));
    const seenAt = await sw.evaluate(
      async (/** @type {{ key: string, text: string }} */ a) => {
        const has = () =>
          new Promise((resolve) => {
            const req = indexedDB.open('yt_kirameki_db');
            req.onsuccess = () => {
              const all = req.result.transaction('comments').objectStore('comments').index('by_videoId').getAll(IDBKeyRange.only(a.key));
              all.onsuccess = () => resolve(all.result.some((/** @type {any} */ r) => r.text === a.text));
              all.onerror = () => resolve(false);
            };
            req.onerror = () => resolve(false);
          });
        const until = Date.now() + 10_000;
        while (Date.now() < until) {
          if (await has()) return Date.now();
          await new Promise((r) => setTimeout(r, 10));
        }
        return 0;
      },
      { key: KEY, text },
    );
    expect(seenAt).toBeGreaterThan(0);
    lagMs.push(seenAt - sentAt);
    await new Promise((r) => setTimeout(r, 300));
  }
  lagMs.sort((x, y) => x - y);
  const median = lagMs[Math.floor(lagMs.length / 2)];
  console.log(`[tiktok] ソケット→記録 ${lagMs.join(',')}ms 中央 ${median}ms`);
  // ほかのサービス(2026-11-12 PC 実測で中央 0.2 秒前後)と同じくらいに収まる
  expect(median).toBeLessThan(1000);

  const ttDiag = async () => (await sw.evaluate(async () => chrome.storage.local.get('yt_diag_tt_chat'))).yt_diag_tt_chat || {};
  await expect
    .poll(async () => {
      const d = await ttDiag();
      return { wsState: d.wsState, giftCoin: d.giftCoin, giftList: d.giftList, boardRows: d.boardRows, comboTimeouts: d.comboTimeouts, gzipFail: d.gzipFail, stopReason: d.stopReason, chats: d.types?.WebcastChatMessage, noText: d.dropReasons?.['chat:no-text'] || 0, historyLoads: d.historyLoads };
    }, { timeout: 15_000 })
    .toEqual({ wsState: 'open', giftCoin: 513, giftList: 2, boardRows: 2, comboTimeouts: 1, gzipFail: 0, stopReason: '', chats: 4 + 8 + 2, noText: 0, historyLoads: 1 });

  // 配信中の視聴者の順位(score つき)が YouTube のトップファンと同じ置き場に入る
  const board = await sw.evaluate(async (key) => (await chrome.storage.local.get(`yt_leaderboard_${key}`))[`yt_leaderboard_${key}`], KEY);
  expect(board.rows).toEqual([
    { rank: 1, name: 'おおもの', xp: 900, iconUrl: AV },
    { rank: 2, name: 'ばらのひと', xp: 3, iconUrl: AV },
  ]);
  // ギフトの絵
  const giftImages = await sw.evaluate(
    (/** @type {string} */ key) =>
      new Promise((resolve) => {
        const req = indexedDB.open('yt_kirameki_db');
        req.onsuccess = () => {
          const all = req.result.transaction('comments').objectStore('comments').index('by_videoId').getAll(IDBKeyRange.only(key));
          all.onsuccess = () => resolve(all.result.filter((/** @type {any} */ r) => r.kind === 'superchat').every((/** @type {any} */ r) => /tiktokcdn/.test(String(r.giftImageUrl || ''))));
        };
      }),
    KEY,
  );
  expect(giftImages).toBe(true);

  // 配信のまとめ(題・配信者・開始時刻・視聴数はソケットの値)
  await expect
    .poll(async () => (await readStreamSummary(sw, KEY))?.concurrentViewers, { timeout: 40_000 })
    .toBe(77);
  const sum = await readStreamSummary(sw, KEY);
  // 0.1.1948: 配信ページが「最後に見た配信」を自分で記録する(pfLastStreamUrl.js・SPEC §4-C1)。キーはこのチャンネルのもの
  await expect
    .poll(async () => String((await sw.evaluate(async () => (await chrome.storage.local.get('yt_last_stream_url')).yt_last_stream_url))?.key || ''), { timeout: 10_000 })
    .toContain(KEY.slice(0, KEY.lastIndexOf('.') + 1));
  expect(sum).toMatchObject({ title: 'ざつだん配信', broadcasterName: 'はいしんしゃ', broadcasterHandle: UNIQUE, broadcasterChannelId: 'tt:6900000000000000001' });
  expect(Number(sum.startedAt)).toBe((Math.floor(T0 / 1000) - 60) * 1000);

  // 送信: 入力欄(contenteditable)に書いて送信ボタン
  const ext = await context.newPage();
  await ext.goto(`${sw.url().replace(/\/[^/]*$/, '')}/yt-sidepanel.html`);
  const res = await ext.evaluate((key) => chrome.runtime.sendMessage({ type: 'YT_SEND_COMMENT', videoId: key, text: 'こんにちは TikTok' }), KEY);
  expect(res).toMatchObject({ ok: true });
  expect(await page.evaluate(() => /** @type {any} */ (window).__sent)).toEqual(['こんにちは TikTok']);
  // 送った自分のコメントはソケットに返ってこないが、1件だけ記録に入る。断られた送信は入れない
  const send = (/** @type {string} */ text) => ext.evaluate((a) => chrome.runtime.sendMessage({ type: 'YT_SEND_COMMENT', videoId: a.key, text: a.text }), { key: KEY, text });
  expect(await send('もう1回')).toMatchObject({ ok: true });
  expect(await send('ことわられる')).toMatchObject({ ok: true });
  // 住所が変わったうえに断られた: ほかの人の同じ文が出ても自分の分にしない
  expect(await send('べつの口でことわられる')).toMatchObject({ ok: true });
  // 応答が画面よりおくれても1件だけ
  expect(await send('おくれる返事')).toMatchObject({ ok: true });
  // 取り消した送信は、同じ XHR を使い回しても入れない。URL オブジェクトの fetch も写す
  await page.evaluate(async (room) => {
    const base = 'https://webcast.tiktok.com/webcast';
    const x = new XMLHttpRequest();
    x.open('POST', `${base}/room/chat/?room_id=${room}&content=${encodeURIComponent('とりけした')}`);
    x.send();
    x.abort();
    x.open('GET', `${base}/gift/list/`);
    await new Promise((r) => { x.onloadend = r; x.send(); });
    await fetch(new URL(`${base}/room/chat/?room_id=${room}&content=${encodeURIComponent('住所の形')}`), { method: 'POST' });
  }, ROOM);
  // TikTok が送信の住所を変えて応答を写せなくなっても、画面に出たのを見て足す
  expect(await send('べつの口')).toMatchObject({ ok: true });
  await page.waitForTimeout(8000);
  const own = async () => (await readRows(sw)).filter((x) => x.includes('tt:99'));
  await expect.poll(own, { timeout: 10_000 }).toEqual(['おくれる返事', 'こんにちは TikTok', 'べつの口', 'もう1回', '住所の形'].map((t) => `text:tt:99:わたし:${t}:0::face`));
  // 公式の欄が1.2秒おくれて作り直されても「残っています」と言わない。そのあいだに同じ文をもう一度頼んでも1回しか押さず、記録も1件
  const slow = await ext.evaluate(async (key) => {
    const again = () => chrome.runtime.sendMessage({ type: 'YT_SEND_COMMENT', videoId: key, text: 'おそい' });
    return Promise.all([again(), new Promise((r) => { setTimeout(() => r(again()), 600); })]);
  }, KEY);
  expect(slow).toMatchObject([{ ok: true }, { ok: true }]);
  expect((await page.evaluate(() => /** @type {any} */ (window).__sent)).filter((/** @type {string} */ t) => t === 'おそい')).toHaveLength(1);
  await expect.poll(async () => (await own()).filter((x) => x.includes(':おそい:')).length, { timeout: 10_000 }).toBe(1);

  // ニコ生版の画面に TikTok のコメント・配信・ギフトが出る・言葉は TikTok の言葉
  await page.bringToFront();
  await ext.reload();
  await page.bringToFront();
  const bodyText = () => ext.evaluate(() => document.body.innerText);
  const shownText = () => paintedText(ext, { back: page }); // 「出ていない」を確かめる読み(描かれた姿・paintedText.js)
  for (const want of ['ファンA', 'はいしんしゃ', 'おおもの']) {
    await expect.poll(bodyText, { timeout: 30_000 }).toContain(want);
  }
  await expectInfluenceFacesShown(ext, expect, { label: 'TikTok' });
  // ほかのサービスのタブが同時に人数を覚えても、一度出た人の数字は消えない(#1879)
  const counts = (/** @type {string} */ prefix) => sw.evaluate(async (p) => {
    const bag = await chrome.storage.local.get(['nls_influence_v1', 'nls_influence_new_v1']);
    const all = Object.entries({ ...bag.nls_influence_v1, ...bag.nls_influence_new_v1 });
    return Object.fromEntries(all.filter(([k]) => k.startsWith(p)).map(([k, v]) => [k, JSON.stringify(v)]));
  }, prefix);
  await expect.poll(async () => Object.keys(await counts('tt:')).length, { timeout: 20_000 }).toBeGreaterThanOrEqual(8);
  const shownBefore = await counts('tt:');
  const tabs = [await context.newPage(), await context.newPage()];
  for (const t of tabs) await t.goto(`${sw.url().replace(/\/[^/]*$/, '')}/welcome.html`);
  const learn = tabs.map((t, n) => t.evaluate(async (code) => {
    const oks = [];
    for (let i = 0; i < 8; i += 1) {
      const pairs = Array.from({ length: 20 }, (_, j) => ({ key: `${code}:${5000 + i * 20 + j}`, count: 100 + j }));
      oks.push((await chrome.runtime.sendMessage({ type: 'NLS_INFLUENCE_CACHE_WRITE', pairs }))?.ok);
    }
    return oks;
  }, ['tw', 'kk'][n]));
  for (let i = 0; i < 6; i += 1) {
    ws.send(frame([['WebcastChatMessage', chat(String(90 + i), `あとから${i}`, `あとから来た文${i}`, Date.now()), 7101 + i]]));
    await page.waitForTimeout(300);
  }
  expect((await Promise.all(learn)).flat()).toEqual(Array(16).fill(true));
  for (const t of tabs) await t.close();
  expect([Object.keys(await counts('tw:')).length, Object.keys(await counts('kk:')).length]).toEqual([160, 160]);
  expect(await counts('tt:')).toMatchObject(shownBefore);
  await expectInfluenceFacesShown(ext, expect, { label: 'TikTok(ほかのタブを開いたあと)', counted: true });
  expect(await shownText()).not.toMatch(/tt:\d|tt\.some|スパチャ|スーパーチャット|ギフトサブ/);
  await expect
    .poll(() => ext.evaluate(() => document.querySelector('[data-nl-metric="estimatedViewerSpend"]')?.textContent || ''), { timeout: 30_000 })
    .toContain('推定（視聴者の購入額）約¥958');
  // v0.1.2207: 推定が先頭、続けてコイン(記録)・ギフト件数
  expect(await ext.evaluate(() => document.querySelector('[data-nl-metric]')?.getAttribute('data-nl-metric') || '')).toBe('estimatedViewerSpend');
  expect(await ext.evaluate(() => document.querySelector('[data-nl-metric="nativeTotal"]')?.textContent || '')).toMatch(/コイン（記録）[\d,]+コイン/);

  // 配信が終わったら(status 4)終わった時刻を送る
  live = false;
  await expect
    .poll(async () => Number((await readStreamSummary(sw, KEY))?.endedAt || 0), { timeout: 45_000 })
    .toBeGreaterThan(0);
  // 配信が終わったページを開いたままでも、毎秒は読みに行かない(2026-11-09 PC 実測: 1 秒おきに読み 403 になった)
  const callsAtEnd = infoCalls[UNIQUE] || 0;
  await page.waitForTimeout(8000);
  expect((infoCalls[UNIQUE] || 0) - callsAtEnd).toBeLessThanOrEqual(1);

  // 未ログイン(ページがコメントのソケットを開かない)= 20 秒で計器に理由・ページの右下に知らせ・送信は打たずに理由
  await page.goto(`https://www.tiktok.com/@${OTHER}/live`);
  await expect.poll(async () => { const d = await ttDiag(); return `${d.streamKey}|${d.stopReason}`; }, { timeout: 45_000 }).toBe(`tt.${OTHER}.${OTHER_ROOM}|login-required`);
  await expect(page.locator('#nl-tt-login-note')).toContainText('ログイン', { timeout: 10_000 });
  const res2 = await ext.evaluate((key) => chrome.runtime.sendMessage({ type: 'YT_SEND_COMMENT', videoId: key, text: 'みえないはず' }), `tt.${OTHER}.${OTHER_ROOM}`);
  expect(res2).toMatchObject({ ok: false, reason: 'not-signed-in' });
  expect(await page.evaluate(() => /** @type {any} */ (window).__sent)).toEqual([]);

  // ページ内で配信を移った(ソケットの URL は前の配信 ROOM のまま)= 中身の部屋の番号で見分けて記録する・ログインの知らせは出さない
  await page.goto(`https://www.tiktok.com/@${MOVED}/live`);
  // 配信の情報がまだ来ないうちに送った自分のコメントも、来たあとで1件入る
  await page.evaluate(() => {
    /** @type {HTMLElement} */ (document.querySelector('[data-e2e="room-chat-input-field"]')).textContent = '開いてすぐ';
    document.getElementById('send')?.click();
  });
  await page.waitForTimeout(3000);
  releaseMovedInfo();
  const readMoved = () => readRows(sw, MOVED_KEY);
  await expect.poll(readMoved, { timeout: 40_000 }).toEqual(['text:tt:51:うつったひと:こっちの配信:0::face', 'text:tt:53:さきにいた人:移る前のコメント:0::face', 'text:tt:99:わたし:開いてすぐ:0::face']);
  await expect
    .poll(async () => { const d = await ttDiag(); return `${d.streamKey}|${d.stopReason}|${d.reusedSocketMsgs}|${d.otherRoomMsgs}`; }, { timeout: 30_000 })
    .toBe(`${MOVED_KEY}||1|1`);
  await page.waitForTimeout(22_000);
  expect((await ttDiag()).stopReason).toBe('');
  await expect(page.locator('#nl-tt-login-note')).toHaveCount(0);
  await captureSupportEvidence(ext, 'tiktok');
  // 2026-12-05: 視聴ページの会場も、このサービスの記録で動く(席・気持ちの判定・数字の帯・顔・発言パネル)
  await expectVenueBasics(page, expect, { label: 'tiktok', minSeats: 1 });
  // 会場の「ここから発言」から送った自分のコメントが、記録と会場の件数に入る(2026-12-23 りんく)
  await page.locator('.nlsb-speech-panel .nlsb-roster-close').click();
  const records = async () => Number((await readVenueState(page)).strip?.stats.records.replace(/\D/g, ''));
  const before = await records();
  await page.locator('.nlsb-compose-input').fill('会場から送った');
  await page.locator('.nlsb-compose-send').click();
  await expect.poll(readMoved, { timeout: 10_000 }).toContain('text:tt:99:わたし:会場から送った:0::face');
  await expect.poll(records, { timeout: 30_000 }).toBe(before + 1);
  await expectPickupFace(page, expect, { label: 'tiktok', text: '会場から送った', face: AV });
  // 続けて届いたあと静かになっても、最後の1件まで会場の件数に入る(2026-12-28 本物のライブで「記録 0件」のまま止まった)
  const quietBefore = await records();
  const movedSocket = /** @type {any} */ (sock).sockets.at(-1);
  for (let i = 0; i < 2; i += 1) {
    movedSocket.send(frame([['WebcastChatMessage', roomChat(MOVED_ROOM, `6${i}`, `つづけて${i}`, `つづけて${i}`, T0 + 9000 + i), 9001 + i]]));
    await page.waitForTimeout(700);
  }
  // 保存と会場の表示は別々に見る(どちらが遅れたか分かるように)
  await expect.poll(async () => (await readMoved()).filter((/** @type {string} */ r) => /:つづけて[01]:/.test(r)).length, { timeout: 5_000 }).toBe(2);
  await expect.poll(records, { timeout: 5_000 }).toBe(quietBefore + 2);
  // 計器は2秒ごとにまとめて書く
  await expect.poll(ttDiag, { timeout: 10_000 }).toMatchObject({ ownSent: 1, ownAccepted: 2, ownAdded: 2, ownNoViewer: 0 });
});
