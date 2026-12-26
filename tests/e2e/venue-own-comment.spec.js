// venue-own-comment.spec.js — 会場の「ここから発言」で送った自分のコメントが、会場の吹き出しと記録件数に入るか(全サービス)。
//
// 2026-12-23 りんく(TikTok の会場で送っても自分のコメントが数に入らない)「計器がなければいれてちゃんとこんぽんからなおして」。
// 本物の配信には何も送らない。ページ・API は route、チャットの口は手元の TLS の WebSocket で、
// 各サービスの *-recording.spec.js と同じ形(PC で本物を見て写した形)の返事をする。
// PICK UP には本人のサムネを出す(2026-12-26 りんく「PICKUPが自分のサムネになってない」)。顔の URL は各サービスの本物と同じ所に入れる。
// サービスを足したら SERVICES に1つ足す。自分のコメントをサーバーが流し返さない TikTok は tiktok-recording.spec.js、ニコ生は venue-own-comment-nico.spec.js で見る。
import { test as base, chromium, expect } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import https from 'node:https';
import { X509Certificate, createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { OWN_COMMENT, expectOwnCommentCounted, openInlineVenue, readVenueState } from './venueProbe.js';
import { readRecordRows } from './readRecordRows.js';
import { TWITCH_SLATE_COMPOSER } from './twitchSlateComposer.js';

const extensionPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../extension');
const { id: MY_ID, name: MY_NAME, text: MY_TEXT } = OWN_COMMENT;
const T0 = Date.now() - 10 * 60_000;
const SEC0 = Math.floor(T0 / 1000);
const WS_HOSTS = ['irc-ws.chat.twitch.tv', 'hermes.twitch.tv', 'realtime.us-west-2.platform.kick.com', 'online.showroom-live.com', 'chat.mixch.tv', 's202218.twitcasting.tv'];

/**
 * 公式の欄。送るのは画面の文字ではなく、欄が input の知らせで受け取った値。
 * 画面の文字だけを書き換えても、値は空のままで送れない。送った文は __sent に積む。
 * Slate(Twitch)は execCommand の文字を取り込まないので、専用の twitchSlateComposer.js を使う。
 */
const composerPage = (/** @type {string} */ title, /** @type {string} */ body, /** @type {{ box: string, button: string }} */ sel) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title></head><body>${body}
<script>
{
  const box = document.querySelector(${JSON.stringify(sel.box)});
  const shown = 'value' in box ? 'value' : 'textContent';
  let value = '';
  window.__sent = [];
  box.addEventListener('input', () => { value = box[shown]; });
  document.querySelector(${JSON.stringify(sel.button)}).addEventListener('click', (e) => {
    e.preventDefault();
    if (!value.trim()) return;
    window.__sent.push(value);
    value = '';
    box[shown] = '';
  });
}
</script></body></html>`;

const html = (/** @type {string} */ body) => ({ status: 200, contentType: 'text/html; charset=utf-8', body });
const json = (/** @type {any} */ body, headers = {}) => ({ status: 200, contentType: 'application/json', headers, body: JSON.stringify(body) });
const people = [{ id: 7001, name: 'ファンA', text: 'わこつ' }, { id: 7002, name: 'ファンB', text: 'こんばんは' }];

/**
 * @typedef {{ sockets: Map<any, string>, sendTo: (match: (path: string) => boolean, frame: string) => void }} Hub
 * @typedef {{ context: import('@playwright/test').BrowserContext, page: import('@playwright/test').Page, hub: Hub, state: any }} Env
 * @typedef {{ label: string, key: string, url: string, frame?: (page: import('@playwright/test').Page) => any,
 *   routes: (env: Env) => Promise<void>, onSocket?: (ws: any, path: string, message: string) => void, echo: (env: Env) => unknown }} Service
 */

const kickChat = (/** @type {any} */ p, /** @type {string} */ id) => JSON.stringify({
  push: { channel: 'chatrooms.77.v2', pub: { data: { event: ['App', 'Events', 'ChatMessageEvent'].join('\\'), data: JSON.stringify({ id, chatroom_id: 77, content: p.text, type: 'message', created_at: new Date().toISOString(), sender: { id: Number(p.id), username: p.name, slug: `u${p.id}`, identity: { color: '#00FF00', badges: [] } } }) } } },
});
const twChat = (/** @type {any} */ p, /** @type {string} */ id) =>
  `@badges=;color=;display-name=${p.name};id=${id};room-id=99;tmi-sent-ts=${Date.now()};user-id=${p.id} :u${p.id}!u${p.id}@u${p.id}.tmi.twitch.tv PRIVMSG #testchan :${p.text}\r\n`;
const srChat = (/** @type {any} */ p) => `MSG\t4321:abcd\t${JSON.stringify({ t: 1, u: Number(p.id), ac: p.name, cm: p.text, av: p.face ? 70777 : 1, created_at: Math.floor(Date.now() / 1000) })}`;
const mxChat = (/** @type {any} */ p, /** @type {string} */ id) => JSON.stringify({ kind: 0, message_id: id, user_id: Number(p.id), name: p.name, profile_image_url: p.face, body: p.text, created: Math.floor(Date.now() / 1000) });
const tcChat = (/** @type {any} */ p, /** @type {number} */ id) => JSON.stringify([{ type: 'comment', id, message: p.text, createdAt: Date.now(), author: { id: `u${p.id}`, name: p.name, screenName: `u${p.id}`, profileImage: p.face || '', grade: 0 }, numComments: 3 }]);
const wwChat = (/** @type {any} */ p, /** @type {number} */ id) => ({ id, comment_type: 'BY_PUBLIC', user: { id: Number(p.id), name: p.name, user_path: `w:u${p.id}`, icon_url: p.face }, message: p.text, posted_at: Date.now() });
const abChat = (/** @type {any} */ p, /** @type {string} */ id) => ({ arin: id, chatArin: 'abm1.chat.chat.program1', userId: `u${p.id}`, userName: p.name, iconUrl: p.face, kind: 1, body: p.text, elapsedMs: Date.now() - T0 });
const ytChat = (/** @type {any} */ p, /** @type {string} */ id) =>
  `<yt-live-chat-text-message-renderer id="${id}"><span id="author-photo"><img src="${p.face || `https://yt3.ggpht.com/${p.id}=s64`}"></span><span id="timestamp">12:00</span><span id="author-name">@${p.name}</span><span id="message">${p.text}</span></yt-live-chat-text-message-renderer>`;

/** 本人の顔。サービスごとに、拡張が受け取る CDN の形 @type {Record<string, string>} */
const MY_FACE = {
  youtube: 'https://yt4.ggpht.com/own-face=s64',
  twitch: 'https://static-cdn.jtvnw.net/jtv_user_pictures/own-face-70x70.png',
  kick: 'https://files.kick.com/images/user/70777/own-face.webp',
  whowatch: 'https://img.whowatch.tv/user_files/70777/own-face.jpeg',
  showroom: 'https://static.showroom-live.com/image/avatar/70777.png',
  mixch: 'https://img.mixch.tv/profile/70777/own-face.jpg',
  twitcasting: 'https://imagegw03.twitcasting.tv/image3s/own-face.jpg',
  abema: 'https://image.p-c2-x.abema-tv.com/image/own-face.png',
};
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

/** @type {Service[]} */
const SERVICES = [
  {
    label: 'youtube',
    key: 'abcdefghijk',
    url: 'https://www.youtube.com/watch?v=abcdefghijk',
    frame: (page) => page.frames().find((f) => f.url().includes('/live_chat')),
    routes: async ({ context }) => {
      const initial = { currentVideoEndpoint: { watchEndpoint: { videoId: 'abcdefghijk' } }, contents: { twoColumnWatchNextResults: { results: { results: { contents: [{ videoPrimaryInfoRenderer: { viewCount: { videoViewCountRenderer: { originalViewCount: '4321', viewCount: { simpleText: '4,321 人が視聴中' }, isLive: true } } } }] } } } } };
      const chat = composerPage(
        'チャット',
        `<yt-live-chat-renderer><yt-live-chat-item-list-renderer><div id="items">${people.map((p, i) => ytChat(p, `yt-${i}`)).join('')}</div></yt-live-chat-item-list-renderer>
<div id="input-panel"><yt-live-chat-message-input-renderer><yt-live-chat-text-input-field-renderer><div id="input" contenteditable="true" style="min-width:200px;min-height:20px"></div></yt-live-chat-text-input-field-renderer><div id="send-button"><button>送信</button></div></yt-live-chat-message-input-renderer></div></yt-live-chat-renderer>`,
        { box: '#input', button: '#send-button button' },
      );
      await context.route('https://www.youtube.com/**', (route) => {
        const u = new URL(route.request().url());
        if (u.pathname === '/live_chat') return route.fulfill(html(chat));
        if (u.pathname === '/watch') return route.fulfill(html(`<!doctype html><html><head><meta charset="utf-8"><link rel="canonical" href="${u.href}"><title>テスト配信 - YouTube</title></head><body><h1>テスト配信</h1><script>var ytInitialData = ${JSON.stringify(initial)};</script><iframe id="chatframe" src="/live_chat?v=abcdefghijk" width="400" height="500"></iframe></body></html>`));
        return route.fulfill({ status: 204, body: '' });
      });
    },
    // 本物の YouTube と同じく、仮の行(顔は読み込み前の透明な絵)を出してから本物の行に差し替える
    echo: ({ page }) =>
      page.frames().find((f) => f.url().includes('/live_chat'))?.evaluate(async ([temp, real]) => {
        const items = document.querySelector('#items');
        items?.insertAdjacentHTML('beforeend', temp);
        await new Promise((r) => { setTimeout(r, 60); });
        items?.lastElementChild?.remove();
        items?.insertAdjacentHTML('beforeend', real);
      }, [ytChat({ id: MY_ID, name: MY_NAME, text: MY_TEXT, face: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7' }, 'yt-temp'), ytChat({ id: MY_ID, name: MY_NAME, text: MY_TEXT, face: MY_FACE.youtube }, 'yt-own')]),
  },
  {
    label: 'twitch',
    key: 'tw.testchan.41234567890',
    url: 'https://www.twitch.tv/testchan',
    routes: async ({ context }) => {
      await context.route('https://www.twitch.tv/**', (route) =>
        route.fulfill(html(`<!doctype html><html><head><meta charset="utf-8"><title>testchan - Twitch</title></head><body><button data-a-target="user-menu-toggle">メニュー</button>${TWITCH_SLATE_COMPOSER}</body></html>`)));
      await context.route('https://gql.twitch.tv/**', (route) => {
        const body = String(route.request().postData() || '');
        const data = /users\(logins/.test(body)
          ? { users: [{ id: MY_ID, login: `u${MY_ID}`, profileImageURL: MY_FACE.twitch, followers: { totalCount: 1 } }] }
          : /ChannelLeaderboards/.test(body)
          ? {}
          : { user: { id: '99', login: 'testchan', displayName: 'テストちゃん', profileImageURL: '', broadcastSettings: { title: 'テスト配信' }, stream: { id: '41234567890', createdAt: new Date(T0).toISOString(), viewersCount: 12 } } };
        return route.fulfill(json({ data }, { 'access-control-allow-origin': '*' }));
      });
    },
    onSocket: (ws, p, m) => {
      if (m.startsWith('JOIN #testchan')) people.forEach((x, i) => ws.send(twChat(x, `tw-${i}`)));
    },
    // 読んでいるのは拡張が自分で開いた読み取り専用の接続なので、自分の発言もほかの人と同じように届く
    echo: ({ hub }) => hub.sendTo((p) => !p.startsWith('/v1'), twChat({ id: MY_ID, name: MY_NAME, text: MY_TEXT, face: MY_FACE.twitch }, 'tw-own')),
  },
  {
    label: 'kick',
    key: 'kk.testkick.9001',
    url: 'https://kick.com/testkick',
    routes: async ({ context }) => {
      await context.route('https://web.kick.com/**', (route) => {
        const cors = { 'Access-Control-Allow-Origin': 'https://kick.com', 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': 'content-type, accept', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS' };
        const p = new URL(route.request().url()).pathname;
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors, body: '' });
        if (p === '/api/v1/realtime/connection') return route.fulfill(json({ data: { connections: [{ provider: 'centrifugo', credentials: { url: 'wss://realtime.us-west-2.platform.kick.com/connection/websocket' } }], mode: 'websocket' } }, cors));
        if (p === '/api/v1/realtime/auth/connection') return route.fulfill(json({ data: { token: 'fake.token-1234567890' } }, cors));
        return route.fulfill({ status: 404, headers: cors, body: '' });
      });
      await context.route('https://kick.com/**', (route) => {
        const p = new URL(route.request().url()).pathname;
        if (p === '/api/v2/channels/testkick')
          return route.fulfill(json({ id: 55, user_id: 66, slug: 'testkick', chatroom: { id: 77 }, user: { username: 'テストきっく', profile_pic: null }, livestream: { id: 9001, is_live: true, session_title: 'テスト配信', viewer_count: 12, start_time: new Date(T0).toISOString().slice(0, 19).replace('T', ' ') } }));
        // コメントに顔は付かない。拡張は本人のチャンネルから引く
        if (p === `/api/v2/channels/u${MY_ID}`)
          return route.fulfill(json({ id: 56, user_id: Number(MY_ID), slug: `u${MY_ID}`, followers_count: 1, user: { id: Number(MY_ID), username: MY_NAME, profile_pic: MY_FACE.kick } }));
        if (p.startsWith('/api/')) return route.fulfill({ status: 404, body: '' });
        return route.fulfill(html(composerPage('testkick | Kick', '<div id="chatroom-footer"><div contenteditable="true" id="message-input" data-lexical-editor="true"></div><button id="send-message-button">Chat</button></div>', { box: '#message-input', button: '#send-message-button' })));
      });
    },
    onSocket: (ws, p, message) => {
      for (const line of message.split('\n').filter((l) => l.trim())) {
        const m = JSON.parse(line);
        if (m.connect) ws.send(JSON.stringify({ id: m.id, connect: { client: 'c1', version: '6', expires: true, ttl: 2700, ping: 25, pong: true } }));
        if (!m.subscribe) continue;
        ws.send(JSON.stringify({ id: m.id, subscribe: {} }));
        if (m.subscribe.channel === 'chatrooms.77.v2') people.forEach((x, i) => ws.send(kickChat(x, `kk-${i}`)));
      }
    },
    echo: ({ hub }) => hub.sendTo((p) => p.startsWith('/connection'), kickChat({ id: MY_ID, name: MY_NAME, text: MY_TEXT }, 'kk-own')),
  },
  {
    label: 'whowatch',
    key: 'ww.24680.42',
    url: 'https://whowatch.tv/viewer/24680',
    routes: async ({ context, state }) => {
      state.comments = people.map((p, i) => wwChat(p, 100 + i));
      await context.route('https://whowatch.tv/**', (route) => route.fulfill(html(composerPage('ふわっち', '<form class="item-form-area"><input type="text" placeholder="コメントを入力"><button type="submit">送信</button></form>', { box: 'input', button: 'button[type=submit]' }))));
      await context.route('https://api.whowatch.tv/**', (route) => {
        const cors = { 'Access-Control-Allow-Origin': 'https://whowatch.tv' };
        if (new URL(route.request().url()).pathname !== '/lives/24680') return route.fulfill({ status: 404, headers: cors, body: '' });
        const comments = state.comments.splice(0);
        return route.fulfill(json({ live: { id: 24680, title: 'テストざつだん', user: { id: 42, name: 'はいしん', user_path: 'w:u42' }, started_at: T0, view_count: 33, total_view_count: 99, live_status: 'PUBLISHING' }, comments, updated_at: Date.now() }, cors));
      });
    },
    echo: ({ state }) => state.comments.push(wwChat({ id: MY_ID, name: MY_NAME, text: MY_TEXT, face: MY_FACE.whowatch }, 190)),
  },
  {
    label: 'showroom',
    key: 'sr.test_room.98765',
    url: 'https://www.showroom-live.com/r/test_room',
    routes: async ({ context }) => {
      /** @type {Record<string, any>} */
      const api = {
        '/api/room/status': { room_id: 4321, room_url_key: 'test_room', room_name: 'テストのへや', live_id: 98765, is_live: true, started_at: SEC0, broadcast_host: 'online.showroom-live.com', broadcast_key: '4321:abcd' },
        '/api/live/live_info': { bcsvr_host: 'online.showroom-live.com', bcsvr_key: '4321:abcd', live_id: 98765, room_id: 4321 },
        '/api/live/gift_list': { normal: [], enquete: [] },
        '/api/live/comment_log': { comment_log: [] },
        '/api/live/gift_log': { gift_log: [] },
        '/api/live/summary_ranking': { ranking: [] },
        '/api/live/polling': { online_user_num: 77, is_login: true },
        '/api/current_user': { user_id: Number(MY_ID), is_login: true },
      };
      await context.route('https://www.showroom-live.com/**', (route) => {
        const p = new URL(route.request().url()).pathname;
        if (api[p]) return route.fulfill(json(api[p]));
        if (p.startsWith('/api/')) return route.fulfill({ status: 404, body: '' });
        return route.fulfill(html(composerPage('SHOWROOM', '<div class="st-comment"><input type="text" placeholder="コメントを投稿"><button class="st-comment__button" type="submit">投稿</button></div>', { box: '.st-comment input', button: '.st-comment__button' })));
      });
    },
    onSocket: (ws, p, m) => {
      if (m.startsWith('SUB\t')) people.forEach((x) => ws.send(srChat(x)));
    },
    echo: ({ hub }) => hub.sendTo(() => true, srChat({ id: MY_ID, name: MY_NAME, text: MY_TEXT, face: MY_FACE.showroom })),
  },
  {
    label: 'mixch',
    key: 'mx.1234567.888001',
    url: 'https://mixch.tv/u/1234567/live',
    routes: async ({ context }) => {
      const live = { liveInfo: { id: 1234567, chat: 'wss://chat.mixch.tv/torte/room/1234567', live_session_id: 888001, title: 'ざつだん配信', viewer: 42, visitor: 300, created: SEC0, name: 'はいしんしゃ' }, broadcasterInfo: { id: 1234567, name: 'はいしんしゃ', profile_image_url: '', live_status: 1 }, loginInfo: null };
      await context.route('https://mixch.tv/**', (route) => {
        const p = new URL(route.request().url()).pathname;
        if (p === '/api-web/users/1234567/live') return route.fulfill(json(live));
        if (p === '/api-web/lives/1234567/messages') return route.fulfill(json([]));
        if (p === '/api-web/login-status') return route.fulfill(json({ user_id: Number(MY_ID) }));
        if (p.startsWith('/api-web/') || p.startsWith('/items/')) return route.fulfill({ status: 404, body: '' });
        return route.fulfill(html(composerPage('ミクチャ', '<form><textarea placeholder="コメントする"></textarea><button type="button" id="send">送信する</button></form>', { box: 'textarea', button: '#send' })));
      });
    },
    onSocket: (ws, p, m) => {
      if (m === '') people.forEach((x, i) => ws.send(mxChat(x, `mx-${i}`)));
    },
    echo: ({ hub }) => hub.sendTo((p) => p.startsWith('/torte/'), mxChat({ id: MY_ID, name: MY_NAME, text: MY_TEXT, face: MY_FACE.mixch }, 'mx-own')),
  },
  {
    label: 'twitcasting',
    key: 'tc.testcaster.842841215',
    url: 'https://twitcasting.tv/testcaster',
    routes: async ({ context }) => {
      const page = composerPage(
        'はいしんしゃ (@testcaster) さんのライブ - ツイキャス',
        `<span id="updatetimer" class="tw-player-duration-time" data-started-at="${T0}" data-live-type="live">0:10:00</span>
<div id="comment-list-app" data-movie-id="842841215" data-broadcaster-name="はいしんしゃ" data-broadcaster-screen-name="testcaster" data-account-type="normal"><form><textarea name="comment" placeholder="コメントする"></textarea><button type="button" id="send">コメント</button></form></div>`,
        { box: 'textarea', button: '#send' },
      );
      await context.route('https://twitcasting.tv/**', (route) => {
        const p = new URL(route.request().url()).pathname;
        if (p === '/streamserver.php') return route.fulfill(json({ movie: { id: 842841215, live: true }, hls: {}, 'tc-hls': {} }));
        if (p === '/eventpubsuburl.php') return route.fulfill(json({ url: 'wss://s202218.twitcasting.tv/event.pubsub/v1/streams/842841215/events?token=abc' }));
        if (p.endsWith('/userajax.php')) return route.fulfill(json({ comments: [] }));
        if (p !== '/testcaster') return route.fulfill({ status: 404, body: '' });
        return route.fulfill(html(page));
      });
    },
    onSocket: (ws, p, m) => {
      if (m === '') people.forEach((x, i) => ws.send(tcChat(x, 33979474901 + i)));
    },
    echo: ({ hub }) => hub.sendTo((p) => p.startsWith('/event.pubsub'), tcChat({ id: MY_ID, name: MY_NAME, text: MY_TEXT, face: MY_FACE.twitcasting }, 33979474990)),
  },
  {
    label: 'abema',
    key: 'ab.n-abema-news.program1',
    url: 'https://abema.tv/now-on-air/abema-news',
    routes: async ({ context, state }) => {
      state.messages = people.map((p, i) => abChat(p, `ab-${i}`));
      const shell = composerPage('ABEMA NEWS | ABEMA', '<div><textarea placeholder="コメントを入力"></textarea><button type="button" id="send">送信</button></div>', { box: 'textarea', button: '#send' });
      // ページが5秒おきに読むコメントの一覧(自分の発言も、次に読んだ一覧に入る)
      const poll = '<script>const read = () => fetch("https://api.p-c3-e.abema-tv.com/v1/chats/program1/messages?since=0&until=0"); read(); setInterval(read, 2000);</script>';
      await context.route('https://abema.tv/**', (route) => route.fulfill(html(shell.replace('</body>', `${poll}</body>`))));
      await context.route('https://api.p-c3-e.abema-tv.com/**', (route) => route.fulfill(json({ messages: state.messages, count: state.messages.length, pollingInterval: 5, isPolling: true }, { 'access-control-allow-origin': '*' })));
    },
    echo: ({ state }) => state.messages.push(abChat({ id: MY_ID, name: MY_NAME, text: MY_TEXT, face: MY_FACE.abema }, 'ab-own')),
  },
];

/** 全サービスのチャットの口を1つで受ける手元の TLS の WebSocket */
async function startHub() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'own-ws-'));
  const key = path.join(dir, 'key.pem');
  const cert = path.join(dir, 'cert.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '1', '-subj', '/CN=localhost', '-addext', `subjectAltName=${WS_HOSTS.map((h) => `DNS:${h}`).join(',')}`], { stdio: 'ignore' });
  const server = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) });
  const wss = new WebSocketServer({ server });
  /** @type {Map<any, string>} */
  const sockets = new Map();
  const box = { /** @type {Service['onSocket']} */ onSocket: undefined };
  wss.on('connection', (ws, req) => {
    const p = String(req.url || '/');
    sockets.set(ws, p);
    ws.on('close', () => sockets.delete(ws));
    ws.on('message', (d) => box.onSocket?.(ws, p, String(d)));
    setTimeout(() => box.onSocket?.(ws, p, ''), 1000); // 受けるだけの口(ミクチャ・ツイキャス)は、つながったら流す
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', () => r(undefined)));
  const spki = createHash('sha256').update(new X509Certificate(fs.readFileSync(cert)).publicKey.export({ type: 'spki', format: 'der' })).digest('base64');
  return {
    port: /** @type {any} */ (server.address()).port,
    spki,
    box,
    sockets,
    sendTo: (/** @type {(p: string) => boolean} */ match, /** @type {string} */ frame) => {
      const hits = [...sockets].filter(([, p]) => match(p));
      expect(hits.length, 'チャットの口が開いている').toBeGreaterThan(0);
      for (const [ws] of hits) ws.send(frame);
    },
    close: () => new Promise((r) => { wss.clients.forEach((c) => c.terminate()); server.close(() => r(undefined)); fs.rmSync(dir, { recursive: true, force: true }); }),
  };
}

const test = base.extend({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixture API
  hub: async ({}, use) => {
    const hub = await startHub();
    await use(hub);
    await hub.close();
  },
  context: async ({ hub }, use) => {
    const { port, spki } = /** @type {any} */ (hub);
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      ignoreHTTPSErrors: true,
      viewport: { width: 1280, height: 800 },
      env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(?:https?|all)_proxy$/i.test(k))),
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
        `--host-resolver-rules=${WS_HOSTS.map((h) => `MAP ${h}:443 127.0.0.1:${port}`).join(', ')}`,
        `--ignore-certificate-errors-spki-list=${spki}`,
        '--ignore-certificate-errors',
        '--no-proxy-server',
        '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights',
      ],
    });
    await use(context);
    await context.close();
  },
});

for (const service of SERVICES) {
  test(`${service.label}: 会場から送った自分のコメントが、会場と記録件数に1件だけ入る・横の欄からも送れる`, async ({ context, hub }) => {
    test.setTimeout(180_000);
    const { label } = service;
    /** @type {any} */ (hub).box.onSocket = service.onSocket;
    const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker', { timeout: 60_000 }));
    const page = await context.newPage();
    /** @type {Env} */
    const env = { context, page, hub: /** @type {any} */ (hub), state: {} };
    await service.routes(env);
    await context.route(MY_FACE[label], (route) => route.fulfill({ contentType: 'image/png', body: PNG }));
    await page.goto(service.url);
    const savedTexts = async () => (await readRecordRows(sw, service.key)).map((/** @type {any} */ r) => String(r.text));
    await expect.poll(async () => (await savedTexts()).length, { timeout: 40_000, message: `${label}: ほかの人のコメントが記録される` }).toBeGreaterThanOrEqual(people.length);
    await openInlineVenue(page);
    await expect.poll(async () => (await readVenueState(page)).seatCount, { timeout: 20_000, message: `${label}: 席に人が座る` }).toBeGreaterThanOrEqual(1);
    await expectOwnCommentCounted(page, expect, {
      label,
      sent: () => (service.frame ? service.frame(page) : page).evaluate(() => /** @type {any} */ (window).__sent),
      echo: () => service.echo(env),
      savedTexts,
      face: MY_FACE[label],
    });

    // 横の欄の送信ボタンからも、公式の欄に1回だけ届く
    const panel = await context.newPage();
    await panel.goto(`${sw.url().replace(/\/[^/]*$/, '')}/yt-sidepanel.html`);
    await page.bringToFront();
    const fromPanel = 'よこの欄から送った文';
    await panel.locator('#commentInput').fill(fromPanel);
    await panel.locator('#postCommentBtn').click({ timeout: 20_000 });
    await expect(panel.locator('#postStatus'), `${label}: 横の欄に送れたと出る`).toContainText('コメントを送信しました', { timeout: 15_000 });
    const sentTexts = await (service.frame ? service.frame(page) : page).evaluate(() => /** @type {any} */ (window).__sent);
    expect(sentTexts.filter((/** @type {string} */ t) => t === fromPanel), `${label}: 横の欄から送った文が公式の欄に1回だけ届く`).toHaveLength(1);
  });
}

// 2026-12-26 りんく(Twitch の maimaittv): 会場では「公式の入力欄に文字を入れられませんでした」、続けて横の欄では
//   「チャットの入力欄がありません」と出た。本当の理由はチャットルールの同意待ちで、どちらも次に何をすればよいか分からなかった。
test('twitch: ルールの同意待ちなら、会場でも横の欄でも理由が出て、同意のあとは送れる', async ({ context, hub }) => {
  test.setTimeout(180_000);
  const service = /** @type {Service} */ (SERVICES.find((s) => s.label === 'twitch'));
  /** @type {any} */ (hub).box.onSocket = service.onSocket;
  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker', { timeout: 60_000 }));
  const page = await context.newPage();
  await service.routes({ context, page, hub: /** @type {any} */ (hub), state: {} });
  await page.goto(service.url);
  await expect.poll(async () => (await readRecordRows(sw, service.key)).length, { timeout: 40_000 }).toBeGreaterThanOrEqual(people.length);
  await page.evaluate(() => { /** @type {any} */ (window).__needRules = true; });
  await page.setViewportSize({ width: 430, height: 1000 }); // 横の欄を開いた狭い画面
  await openInlineVenue(page);
  const status = page.locator('.nlsb-compose-status');
  const input = page.locator('.nlsb-compose-input');
  const sent = () => page.evaluate(() => /** @type {any} */ (window).__sent);

  await input.fill(MY_TEXT);
  await page.locator('.nlsb-compose-send').click();
  await expect(status).toHaveText('会場を閉じて Twitch のチャットルールに同意すると送れます。', { timeout: 10_000 });
  expect(await status.evaluate((el) => el.scrollHeight - el.clientHeight), '理由が切れずに全部読める').toBeLessThanOrEqual(1);
  await expect(input).toHaveValue(MY_TEXT);

  const ext = await context.newPage();
  await ext.goto(`${sw.url().replace(/\/[^/]*$/, '')}/yt-sidepanel.html`);
  const viaPanel = await ext.evaluate((key) => chrome.runtime.sendMessage({ type: 'YT_SEND_COMMENT', videoId: key, text: 'よこの欄から' }), service.key);
  expect(viaPanel).toMatchObject({ ok: false, reason: 'chat-rules' });
  const fail = (await sw.evaluate(async () => chrome.storage.local.get('yt_diag_tw_send_fail'))).yt_diag_tw_send_fail;
  expect(fail).toMatchObject({ reason: 'chat-rules', box: { open: 0, locked: 1, rules: true, button: 'disabled' } });

  // 同意待ちのタブが先に試されても、押す前に止まったなら、同じチャンネルの別のタブから送る
  const other = await context.newPage();
  await other.goto(service.url);
  await expect(other.locator('.nlsb-toggle')).toBeVisible({ timeout: 30_000 });
  await page.bringToFront();
  const viaOther = await ext.evaluate((key) => chrome.runtime.sendMessage({ type: 'YT_SEND_COMMENT', videoId: key, text: 'べつのタブから' }), service.key);
  expect(viaOther).toMatchObject({ ok: true });
  expect(await other.evaluate(() => /** @type {any} */ (window).__sent)).toEqual(['べつのタブから']);
  await other.close();

  // 同意の窓ではない理由で欄が閉じているときは、「入力欄がありません」とは言わない
  await page.evaluate(() => { /** @type {HTMLElement} */ (document.getElementById('rules')).dataset.testSelector = ''; });
  const locked = await ext.evaluate((key) => chrome.runtime.sendMessage({ type: 'YT_SEND_COMMENT', videoId: key, text: 'せいげん中' }), service.key);
  expect(locked).toMatchObject({ ok: false, reason: 'chat-restricted' });
  expect(await sent()).toEqual([]);

  await page.bringToFront();
  await page.evaluate(() => document.getElementById('rules')?.click());
  await input.fill(MY_TEXT);
  await page.locator('.nlsb-compose-send').click();
  await expect.poll(sent, { timeout: 15_000 }).toEqual([MY_TEXT]);
  await expect(status).toHaveText('送信しました', { timeout: 10_000 });
});
