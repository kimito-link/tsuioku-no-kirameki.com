// viewer-surge-panel-note.spec.js — Kick の横の欄で、視聴者数が急に増えたのにコメントする人が増えないとき一言が出るか(viewerSurge.js)。
//   Kick の模擬配信は kick-recording.spec.js と同じ作り。視聴者数の記録(IndexedDB の broadcast summary)は、横の欄が読む同じ表に直接書く。
//
// 本物の Kick には出ない(CI もクラウドも出られない):
//   - kick.com のページ・/api/v2/channels/<slug> の応答 → Playwright の route で差し替え
//   - つなぎ先 API(web.kick.com/api/v1/realtime/*)→ route で差し替え
//   - realtime.<region>.platform.kick.com(Centrifugo)と ws-us2.pusher.com(予備)の WebSocket → Chromium の名前解決を
//     127.0.0.1 に向け、手元の TLS の WebSocket で役をする(twitch-recording.spec.js と同じ作り。
//     イベントの形は 2026-11-08 の PC 実測で本物から写した)。
import { test as base, chromium, expect } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import https from 'node:https';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extensionPath = path.resolve(__dirname, '../../extension');

const SLUG = 'testkick';
const CHATROOM = 77;
const CHANNEL_ID = 55;
const STREAM_ID = '9001';
const KEY = `kk.${SLUG}.${STREAM_ID}`;
const ROOM = `chatrooms.${CHATROOM}.v2`;

/** イベント1件(届く方式に合わせてあとで包む) @param {string} event @param {any} data @param {string} [channel] */
const ev = (event, data, channel = ROOM) => ({ event, channel, data });
const chat = (id, uid, username, slug, content, extra = {}) =>
  ev('App\\Events\\ChatMessageEvent', { id, chatroom_id: CHATROOM, content, type: 'message', created_at: '2026-11-08T09:59:58+00:00', sender: { id: uid, username, slug, identity: { color: '#00FF00', badges: [] } }, ...extra });
const kicks = (tx, amount, gname) =>
  ev('KicksGifted', { gift_transaction_id: tx, message: amount > 1 ? 'がんばれ' : '', sender: { id: 1002, username: 'Kicker', username_color: '#FF2C56', profile_picture: 'https://files.kick.com/images/user/1002/profile_image/k.webp' }, gift: { gift_id: gname, name: gname, amount, type: 'BASIC', tier: 'BASIC' }, created_at: '2026-11-08T09:59:58.318794143Z' }, `channel_${CHANNEL_ID}`);

// 形は 2026-11-08 の PC 実測(本物の Kick)に合わせてある(memory kick-realtime-protocol)
const FIRST = [
  chat('m-1', 1001, 'ファンA', 'fan-a', 'わこつ [emote:1:KEKW]'),
  chat('m-7', 1007, 'New_Sub', 'new_sub', 'はじめまして'),
  ev('App\\Events\\SubscriptionEvent', { chatroom_id: CHATROOM, username: 'New_Sub', months: 1 }),
  { ...chat('m-other', 1004, 'Other', 'other', '別の部屋'), data: { ...chat('m-other', 1004, 'Other', 'other', '別の部屋').data, chatroom_id: 5 } },
  ev('App\\Events\\MessageDeletedEvent', { id: 'd-1', message: { id: 'm-1' }, aiModerated: true }),
];
const LATE = [
  kicks('tx-1', 500, 'Rage Quit'),
  kicks('tx-2', 1, 'Hell Yeah'),
  kicks('tx-3', 1, 'Hell Yeah'),
  ev('KicksLeaderboardUpdated', { gifts_lifetime: [{ user_id: 1002, username: 'Kicker', quantity: 9502 }, { user_id: 1001, username: 'ファンA', quantity: 300 }], gifts_lifetime_enabled: true, gifts_week: [] }, `channel_${CHANNEL_ID}`),
  ev('GiftedSubscriptionsEvent', { chatroom_id: CHATROOM, correlation_id: 'c-1', gifted_usernames: ['a1', 'b2'], gifter_username: 'Giver', gifted_total: 5, gifter_total: 9, chunk_details: null }, `chatroom_${CHATROOM}`),
  chat('m-8', 1008, 'Fan8', 'fan8', '', { type: 'celebration', metadata: { celebration: { id: 'c', type: 'subscription_renewed', total_months: 26 } } }),
  ev('RewardRedeemedEvent', { reward_title: '歌って', user_id: 1001, channel_id: CHANNEL_ID, username: 'ファンA', user_input: '星座になれたら', reward_background_color: '#FEA0CF' }, `chatroom_${CHATROOM}`),
  chat('m-6', 1006, 'LateFan', 'late-fan', 'おそくなりました'),
];

/** Centrifugo の形で包む(複数を改行でまとめて1フレームにする=本物と同じ) @param {Array<any>} list */
const asCentrifugo = (list) =>
  list.map((e) => JSON.stringify({ push: { channel: e.channel, pub: { data: { event: e.event, data: JSON.stringify(e.data) } } } })).join('\n');
/** Pusher の形で包む @param {any} e */
const asPusher = (e) => JSON.stringify({ event: e.event, channel: e.channel, data: JSON.stringify(e.data) });

const PAGE_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>${SLUG} | Kick</title></head><body>
<div id="chatroom-footer"><div contenteditable="true" id="message-input" data-lexical-editor="true"></div>
<button id="send-message-button">Chat</button></div>
<script>
  window.__sent = [];
  document.getElementById('send-message-button').addEventListener('click', () => {
    const el = document.getElementById('message-input');
    window.__sent.push(el.textContent);
    el.textContent = '';
  });
</script></body></html>`;

const CENT_HOST = 'realtime.us-west-2.platform.kick.com';
const PUSHER_HOST = 'ws-us2.pusher.com';

/** 手元の TLS の WebSocket(Kick のリアルタイム=Centrifugo と、予備の Pusher の役)を立てる */
function startFakeRealtime() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kk-rt-'));
  const key = path.join(dir, 'key.pem');
  const cert = path.join(dir, 'cert.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '1', '-subj', `/CN=${CENT_HOST}`, '-addext', `subjectAltName=DNS:${CENT_HOST},DNS:${PUSHER_HOST}`], { stdio: 'ignore' });
  const server = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) });
  const wss = new WebSocketServer({ server });
  /** @type {string[]} */
  const received = [];
  /** @type {string[]} */
  const urls = [];
  wss.on('connection', (ws, req) => {
    const url = String(req.url || '');
    urls.push(url);
    let sent = false;
    if (url.startsWith('/app/')) {
      ws.send(JSON.stringify({ event: 'pusher:connection_established', data: JSON.stringify({ socket_id: '1.2', activity_timeout: 120 }) }));
      ws.on('message', (data) => {
        const text = String(data);
        received.push(text);
        const m = JSON.parse(text);
        if (m.event === 'pusher:subscribe') {
          ws.send(JSON.stringify({ event: 'pusher_internal:subscription_succeeded', channel: m.data.channel, data: '{}' }));
          if (m.data.channel === ROOM && !sent) {
            sent = true;
            setTimeout(() => FIRST.forEach((f) => ws.send(asPusher(f))), 300);
            setTimeout(() => LATE.forEach((f) => ws.send(asPusher(f))), 2500);
          }
        }
      });
      return;
    }
    // Centrifugo: connect(token)→ subscribe ごとに返事。サーバーの ping は {}
    ws.on('message', (data) => {
      for (const line of String(data).split('\n')) {
        if (!line.trim()) continue;
        received.push(line);
        const m = JSON.parse(line);
        if (m.connect) ws.send(JSON.stringify({ id: m.id, connect: { client: 'c1', version: '6', expires: true, ttl: 2700, ping: 25, pong: true } }));
        if (m.subscribe) {
          ws.send(JSON.stringify({ id: m.id, subscribe: {} }));
          if (m.subscribe.channel === ROOM && !sent) {
            sent = true;
            setTimeout(() => ws.send('{}'), 100);
            setTimeout(() => ws.send(asCentrifugo(FIRST)), 300);
            setTimeout(() => LATE.forEach((f) => ws.send(asCentrifugo([f]))), 2500);
          }
        }
      }
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const port = /** @type {any} */ (server.address()).port;
      const spki = execFileSync('sh', ['-c', `openssl x509 -in '${cert}' -pubkey -noout | openssl pkey -pubin -outform der | openssl dgst -sha256 -binary | base64`]).toString().trim();
      resolve({ port, spki, received, urls, close: () => new Promise((r) => { wss.close(); server.close(() => r(undefined)); }) });
    });
  });
}

const test = base.extend({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixture API
  rt: async ({}, use) => {
    const p = await startFakeRealtime();
    await use(p);
    await /** @type {any} */ (p).close();
  },
  context: async ({ rt }, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      ignoreHTTPSErrors: true,
      env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(?:https?|all)_proxy$/i.test(k))),
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
        `--host-resolver-rules=MAP ${CENT_HOST}:443 127.0.0.1:${/** @type {any} */ (rt).port}, MAP ${PUSHER_HOST}:443 127.0.0.1:${/** @type {any} */ (rt).port}`,
        `--ignore-certificate-errors-spki-list=${/** @type {any} */ (rt).spki}`,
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

const PUSHER_FALLBACK_KEY = 'abcdef0123456789abcd';

/**
 * つなぎ先 API(web.kick.com)の役。本物と同じく CORS を返す(コンテンツスクリプトの fetch は kick.com の出どころで飛ぶ)
 * @param {import('@playwright/test').BrowserContext} context @param {'centrifugo' | 'pusher'} mode @param {string[]} asked
 */
async function routeRealtimeApi(context, mode, asked) {
  await context.route('https://web.kick.com/**', async (route) => {
    const req = route.request();
    const cors = {
      'Access-Control-Allow-Origin': 'https://kick.com',
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Headers': 'content-type, accept',
      'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors, body: '' });
    const p = new URL(req.url()).pathname;
    if (p === '/api/v1/realtime/connection') {
      const body = JSON.parse(req.postData() || '{}');
      const accepts = (body?.capabilities?.accepted_providers || []).map((/** @type {any} */ x) => x.provider);
      asked.push(accepts.join('+'));
      const conn =
        mode === 'centrifugo' && accepts.includes('centrifugo')
          ? { provider: 'centrifugo', credentials: { url: `wss://${CENT_HOST}/connection/websocket` } }
          : { provider: 'pusher', credentials: { app_key: PUSHER_FALLBACK_KEY, cluster: 'us2' } };
      return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ data: { connections: [conn], mode: 'websocket' }, message: 'success' }) });
    }
    if (p === `/api/v1/kicks/${CHANNEL_ID}/leaderboard`) {
      return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ data: { kicks_gifts_lifetime: [{ user_id: 1002, username: 'Kicker', quantity: 9000 }, { user_id: 1001, username: 'ファンA', quantity: 300 }], kicks_gifts_week: [] } }) });
    }
    if (p === '/api/v1/realtime/auth/connection') {
      return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ data: { token: 'fake.token-1234567890' } }) });
    }
    return route.fulfill({ status: 404, headers: cors, body: '' });
  });
}


/** @param {any} sw */
const readRows = (sw) =>
  sw.evaluate(
    (/** @type {string} */ key) =>
      new Promise((resolve) => {
        const req = indexedDB.open('yt_kirameki_db');
        req.onsuccess = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('comments')) return resolve([]);
          const all = db.transaction('comments').objectStore('comments').index('by_videoId').getAll(IDBKeyRange.only(key));
          all.onsuccess = () => resolve(all.result.map((/** @type {any} */ r) => `${r.kind}:${r.channelId}:${r.name}:${r.text}:${r.amount}:${r.currency}:${r.iconUrl ? 'face' : '-'}`).sort());
          all.onerror = () => resolve([]);
        };
        req.onerror = () => resolve([]);
      }),
    KEY,
  );


test('急に増えた理由が見当たらないとき横の欄に一言', async ({ context }) => {
  const asked = [];
  await routeRealtimeApi(context, 'centrifugo', asked);
  await context.route('https://kick.com/**', async (route) => {
    const url = new URL(route.request().url());
    const m = url.pathname.match(/^\/api\/v2\/channels\/([^/]+)$/);
    if (!m) return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: PAGE_HTML });
    if (m[1] === SLUG) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        id: CHANNEL_ID, user_id: 66, slug: SLUG, chatroom: { id: CHATROOM },
        user: { username: 'テストきっく', profile_pic: '' },
        livestream: { id: Number(STREAM_ID), is_live: true, session_title: 'テスト配信', viewer_count: 1200, start_time: '2026-11-08 09:00:00' },
      }) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ slug: m[1], chatroom: { id: 1 }, user: { username: m[1] } }) });
  });
  await context.route('https://files.kick.com/**', (route) => route.fulfill({ status: 404, body: '' }));
  const sw = await extWorker(context);
  const page = await context.newPage();
  await page.goto(`https://kick.com/${SLUG}`);
  await expect.poll(() => readRows(sw), { timeout: 30_000 }).toContain('text:kk:1007:New_Sub:はじめまして:0::-');
  const ext = await context.newPage();
  await ext.setViewportSize({ width: 420, height: 900 });
  await ext.goto(`${sw.url().replace(/\/[^/]*$/, '')}/yt-sidepanel.html`);
  await ext.waitForTimeout(3000);
  // 40分前から1分ごとの視聴者数。25分前から5分で 100人→1,200人
  await ext.evaluate(async (lv) => {
    const now = Date.now();
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open('nls_broadcast_summary_v1', 1);
      r.onupgradeneeded = () => { const s = r.result.createObjectStore('samples', { keyPath: 'id', autoIncrement: true }); s.createIndex('byLiveCaptured', ['liveId', 'capturedAt']); s.createIndex('byCapturedAt', 'capturedAt'); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    const tx = db.transaction('samples', 'readwrite');
    for (let m = 40; m >= 1; m--) {
      const v = m > 25 ? 100 : m > 20 ? 100 + (25 - m) * 220 : 1200;
      tx.objectStore('samples').add({ liveId: lv, capturedAt: now - m * 60_000, officialViewerCount: v, watchUrl: 'https://kick.com/testkick', recording: true, commentStorageCount: 0, uniqueKnownCommenters: 0, giftUserCount: 0, peakConcurrentEstimate: v, officialCommentCount: null, officialCaptureRatio: null });
    }
    await new Promise((r) => { tx.oncomplete = r; });
    db.close();
  }, 'lv917671174707');
  await ext.reload();
  const note = ext.locator('#viewerSurgeNote');
  await expect(note).toBeVisible({ timeout: 60_000 });
  await expect(note).toContainText('100人から 1,200人に増えました');
  await expect(note).toContainText('増えた理由は記録に見当たりません');
  await expect(note).not.toContainText('ボットです');
});
