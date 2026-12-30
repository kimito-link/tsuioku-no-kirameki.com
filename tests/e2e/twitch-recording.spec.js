// twitch-recording.spec.js — Twitch の配信ページを開くと、チャット(IRC)を記録し、サイドパネル側からコメントを送れるか
//   (council/twitch-support-PLAN.md・計器で確かめる: りんくに見え方を聞かない)。
//
// 本物の Twitch には出ない(CI もクラウドも出られない):
//   - www.twitch.tv のページ・gql.twitch.tv の応答 → Playwright の route で差し替え
//   - irc-ws.chat.twitch.tv の WebSocket → 拡張の content script(隔離された世界)の WebSocket は Playwright の
//     routeWebSocket では捕まらないので、Chromium の名前解決を 127.0.0.1 に向け、手元の TLS の WebSocket で
//     Twitch の IRC の役をする(行の形は Twitch 公式の IRC の説明どおり)。
import { test as base, chromium, expect } from '@playwright/test';
import { readStreamSummary } from './readStreamSummary.js';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import https from 'node:https';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { captureSupportEvidence } from './supportEvidence.js';
import { expectVenueBasics, openInlineVenue } from './venueProbe.js';
import { paintedText } from './paintedText.js';
import { withRecordingDiag } from './recordingDiag.js';
import { readRecordRows } from './readRecordRows.js';
import { expectInfluenceFacesShown } from './influenceFaces.js';
import { anonymousIdenticonDataUrl } from '../../src/lib/anonymousIdenticon.js';
import { noteFaceName } from '../../src/lib/letterFace.js';
import { TWITCH_SLATE_COMPOSER } from './twitchSlateComposer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extensionPath = path.resolve(__dirname, '../../extension');

const LOGIN = 'testchan';
const STREAM_ID = '41234567890';
const KEY = `tw.${LOGIN}.${STREAM_ID}`;

const LINES = [
  `@badges=;color=#1E90FF;display-name=ファンA;emotes=25:4-8;id=m-1;room-id=99;tmi-sent-ts=1762480000123;user-id=1001 :fan_a!fan_a@fan_a.tmi.twitch.tv PRIVMSG #${LOGIN} :わこつ Kappa`,
  `@badges=;bits=500;color=;display-name=Bitter;id=m-2;room-id=99;tmi-sent-ts=1762480001123;user-id=1002 :bitter!bitter@bitter.tmi.twitch.tv PRIVMSG #${LOGIN} :Cheer500 おめでとう`,
  `@badges=subscriber/0;display-name=NewSub;id=m-3;login=newsub;msg-id=sub;msg-param-sub-plan=1000;room-id=99;system-msg=NewSub\\ssubscribed;tmi-sent-ts=1762480002123;user-id=1003 :tmi.twitch.tv USERNOTICE #${LOGIN}`,
  `@badges=;display-name=Other;id=m-4;room-id=7;tmi-sent-ts=1762480003123;user-id=1004 :other!other@other.tmi.twitch.tv PRIVMSG #otherchan :別のチャンネル`,
];
// 少し遅れて来る行: まとめてギフトサブ(計器 gifts=5 になる)と、顔の問い合わせが 400ms の待ちに間に合わない人
const LATE_LINES = [
  `@badges=;display-name=Giver;id=m-5;login=giver;msg-id=submysterygift;msg-param-mass-gift-count=5;msg-param-sub-plan=1000;room-id=99;tmi-sent-ts=1762480004123;user-id=1005 :tmi.twitch.tv USERNOTICE #${LOGIN}`,
  `@badges=;color=;display-name=LateFan;id=m-6;room-id=99;tmi-sent-ts=1762480005123;user-id=1006 :late_fan!late_fan@late_fan.tmi.twitch.tv PRIVMSG #${LOGIN} :おそくなりました`,
  // 本文つきのリワード交換は IRC にも来る(名前なし)。Hermes で名前つきを受けているので、こちらは記録しない
  `@badges=;color=;custom-reward-id=rw-1;display-name=ファンA;id=m-7;room-id=99;tmi-sent-ts=1762480006123;user-id=1001 :fan_a!fan_a@fan_a.tmi.twitch.tv PRIVMSG #${LOGIN} :がんばって`,
];
// Hermes(twitch.tv のページが使う通知の口)で届くリワードの交換(名前つき)
const REDEEM = {
  type: 'reward-redeemed',
  data: {
    timestamp: '2026-11-08T11:00:00Z',
    redemption: { id: 'r-1', user: { id: '1001', login: 'fan_a', display_name: 'ファンA' }, channel_id: '99', redeemed_at: '2026-11-08T11:00:01Z', reward: { id: 'rw-1', title: '水を飲んで', cost: 500 }, user_input: 'がんばって', status: 'UNFULFILLED' },
  },
};
// ハイプトレインのレベルアップ・予想の決着(2026-11-08 PC 実測の形から必要な所だけ)
const HYPE = { type: 'hype-train-level-up', data: { time_to_expire: 300, progress: { level: { value: 2, goal: 1000 }, value: 10, goal: 1000, total: 1500 }, hype_train: { id: 'ht-1' } } };
const PRED = {
  type: 'event-updated',
  data: {
    timestamp: '2026-11-08T11:30:00Z',
    event: {
      id: 'p-1', status: 'RESOLVED', title: '勝てる?', winning_outcome_id: 'o-1', ended_at: '2026-11-08T11:30:00Z',
      outcomes: [{ id: 'o-1', title: 'はい', total_points: 3400, total_users: 12 }, { id: 'o-2', title: 'いいえ', total_points: 100, total_users: 3 }],
    },
  },
};
const LATE_ICON = 'https://static-cdn.jtvnw.net/jtv_user_pictures/late_fan-70x70.png';

const PAGE_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>${LOGIN} - Twitch</title></head><body>
<button data-a-target="user-menu-toggle">メニュー</button>
${TWITCH_SLATE_COMPOSER}
</body></html>`;

/** 手元の TLS の WebSocket(Twitch の IRC の役)を立てる */
function startFakeIrc(lines = LINES, lateLines = LATE_LINES) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-irc-'));
  const key = path.join(dir, 'key.pem');
  const cert = path.join(dir, 'cert.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '1', '-subj', '/CN=irc-ws.chat.twitch.tv', '-addext', 'subjectAltName=DNS:irc-ws.chat.twitch.tv,DNS:hermes.twitch.tv'], { stdio: 'ignore' });
  const server = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) });
  const wss = new WebSocketServer({ server });
  /** @type {string[]} */
  const received = [];
  /** @type {string[]} Hermes で受けた1通 */
  const hermes = [];
  /** @type {Set<import('ws').WebSocket>} チャンネルに入ったつながり(あとから行を流す相手) */
  const joined = new Set();
  wss.on('connection', (ws, req) => {
    if (String(req.url || '').startsWith('/v1')) {
      // Hermes の役: welcome → 購読に ok → リワードの交換を1件
      hermes.push(`url:${req.url}`);
      ws.send(JSON.stringify({ type: 'welcome', welcome: { keepaliveSec: 10, recoveryUrl: 'x', sessionId: 's' }, id: 'w', timestamp: '' }));
      ws.on('message', (data) => {
        const m = JSON.parse(String(data));
        hermes.push(m?.subscribe?.pubsub?.topic || '');
        if (m.type !== 'subscribe') return;
        ws.send(JSON.stringify({ type: 'subscribeResponse', subscribeResponse: { result: 'ok', subscription: { id: m.subscribe.id } } }));
        const tp = String(m.subscribe.pubsub.topic || '');
        const body = tp.startsWith('community-points') ? REDEEM : tp.startsWith('hype-train') ? HYPE : tp.startsWith('predictions') ? PRED : null;
        if (body) setTimeout(() => ws.send(JSON.stringify({ type: 'notification', notification: { subscription: { id: m.subscribe.id }, type: 'pubsub', pubsub: JSON.stringify(body) } })), 200);
      });
      return;
    }
    ws.on('message', (data) => {
      const text = String(data);
      received.push(text);
      if (text.startsWith(`JOIN #${LOGIN}`)) {
        joined.add(ws);
        ws.send(`:justinfan!justinfan@justinfan.tmi.twitch.tv JOIN #${LOGIN}\r\n`);
        setTimeout(() => ws.send(lines.join('\r\n') + '\r\n'), 300);
        if (lateLines.length) setTimeout(() => ws.send(lateLines.join('\r\n') + '\r\n'), 2500);
      }
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const port = /** @type {any} */ (server.address()).port;
      // 自分で作った証明書を、この試験の Chromium にだけ信じさせる(--ignore-certificate-errors-spki-list)
      const spki = execFileSync('sh', ['-c', `openssl x509 -in '${cert}' -pubkey -noout | openssl pkey -pubin -outform der | openssl dgst -sha256 -binary | base64`]).toString().trim();
      resolve({ port, spki, received, hermes, say: (/** @type {string[]} */ rows) => joined.forEach((ws) => ws.send(rows.join('\r\n') + '\r\n')), close: () => new Promise((r) => { wss.close(); server.close(() => r(undefined)); }) });
    });
  });
}

const test = base.extend({
  // 偽 IRC が流す行(既定は LINES と LATE_LINES。BAN の試験は荒い発言の人だけ流す)
  ircLines: [null, { option: true }],
  irc: async ({ ircLines }, use) => {
    const irc = ircLines ? await startFakeIrc(ircLines, []) : await startFakeIrc();
    await use(irc);
    await /** @type {any} */ (irc).close();
  },
  context: async ({ irc }, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      ignoreHTTPSErrors: true,
      // Chromium は Linux で環境変数のプロキシを使う。手元の偽 IRC(127.0.0.1)へ直接つなぐため、この試験のブラウザには渡さない
      env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(?:https?|all)_proxy$/i.test(k))),
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
        `--host-resolver-rules=MAP irc-ws.chat.twitch.tv:443 127.0.0.1:${/** @type {any} */ (irc).port}, MAP hermes.twitch.tv:443 127.0.0.1:${/** @type {any} */ (irc).port}`,
        `--ignore-certificate-errors-spki-list=${/** @type {any} */ (irc).spki}`,
        '--ignore-certificate-errors',
        '--no-proxy-server',
        // 公開のページ(twitch.tv)から 127.0.0.1 へつなぐのを Chromium の「ローカルネットワークへの接続の確認」が止めるので、この試験だけ外す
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

test('Twitch のチャットを記録し、送信も届く', async ({ context, irc }) => {
  /** @type {string[]} */
  const gqlBodies = [];
  await context.route('https://www.twitch.tv/**', (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: PAGE_HTML }));
  await context.route('https://gql.twitch.tv/**', async (route) => {
    const body = String(route.request().postData() || '');
    gqlBodies.push(body);
    if (body.includes('late_fan')) await new Promise((r) => setTimeout(r, 1200));
    // 公式の応援ランキング(ChannelLeaderboards・登録済みの問い合わせ)。期間は今月(チャンネルごとに違う)
    const node = (/** @type {number} */ rank, /** @type {number} */ score, /** @type {string} */ login, /** @type {string} */ displayName) => ({ node: { rank, score, user: { id: String(rank), login, displayName } } });
    const json = body.includes('ChannelLeaderboards')
      ? [{ data: { user: { channel: { leaderboardTimePeriod: 'MONTH', leaderboardSet: {
          bits: { items: { edges: [node(1, 123456, 'big_cheer', 'ビッグチア'), node(2, 500, 'bitter', 'Bitter')] } },
          subGift: { items: { edges: [node(1, 25, 'sub_gifter', 'サブギフター')] } },
        } } } } }]
      : body.includes('users(logins')
      ? {
          data: {
            // 本物と同じく、聞いた人ごとに id と followers が返る
            users: [
              ['fan_a', '1001', 2500, 'https://static-cdn.jtvnw.net/jtv_user_pictures/fan_a-70x70.png'],
              ['bitter', '1002', 120000, ''],
              ['newsub', '1003', 0, ''],
              ['giver', '1005', 40, ''],
              ['late_fan', '1006', 30, LATE_ICON],
            ]
              .filter(([login]) => body.includes(login))
              .map(([login, id, totalCount, profileImageURL]) => ({ id, login, profileImageURL, followers: { totalCount } })),
          },
        }
      : {
          data: {
            user: {
              id: '99', login: LOGIN, displayName: 'テストちゃん', profileImageURL: 'https://static-cdn.jtvnw.net/jtv_user_pictures/x-70x70.png',
              broadcastSettings: { title: 'テスト配信' },
              stream: { id: STREAM_ID, createdAt: '2026-11-07T10:00:00Z', viewersCount: 12 },
            },
          },
        };
    await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(json) });
  });
  await context.route('https://static-cdn.jtvnw.net/**', (route) => route.fulfill({ status: 404, body: '' }));
  // 絵文字の画像(1×1 の PNG)。顔は 404 のまま(あとから足したルートが先に効く)
  const PNG_1PX = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');
  await context.route('https://static-cdn.jtvnw.net/emoticons/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: PNG_1PX }),
  );

  const sw = await extWorker(context);
  const page = await context.newPage();
  await page.goto(`https://www.twitch.tv/${LOGIN}`);

  // 記録(IndexedDB yt_kirameki_db)に、このチャンネルの3件だけが入る(別のチャンネルの行は入れない)
  await withRecordingDiag({ sw, context }, () => expect
    .poll(
      async () => (await readRecordRows(sw, KEY)).map((/** @type {any} */ r) => `${r.kind}:${r.name}:${r.text}:${r.amount}:${r.currency}:${r.iconUrl ? 'face' : '-'}`).sort(),
      { timeout: 30_000 },
    )
    .toEqual([
      'membership:NewSub:サブスク Tier 1:0::-',
      'membership_gift:Giver:ギフトサブを5件贈りました:0::-',
      'superchat:Bitter:おめでとう:500:BITS:-',
      'text:LateFan:おそくなりました:0::-',
      'text:ファンA:わこつ Kappa:0::face',
      'tw_hype:テストちゃん:ハイプトレインがレベル2になりました:0::-',
      'tw_prediction:テストちゃん:予想「勝てる?」の結果: 「はい」(12人・3,400ポイント):0::-',
      'tw_reward:ファンA:「水を飲んで」を交換しました: がんばって:0::face',
    ]));
  // Hermes にはチャンネルの数字の id で、リワードの話題だけを購読した
  expect(irc.hermes).toContain('community-points-channel-v1.99');
  expect(irc.hermes).toContain('hype-train-events-v2.99');
  expect(irc.hermes).toContain('predictions-channel-v1.99');

  // 計器: ギフトサブは件数で数える(金額 0 を足して常に 0 だった)。間に合わなかった顔はあとで yt_tw_icons_late に置く
  await expect
    .poll(async () => {
      const b = await sw.evaluate(async () => chrome.storage.local.get(['yt_diag_tw_chat', 'yt_tw_icons_late']));
      return { gifts: b.yt_diag_tw_chat?.gifts, subs: b.yt_diag_tw_chat?.subs, late: b.yt_tw_icons_late?.late_fan || '' };
    }, { timeout: 15_000 })
    .toEqual({ gifts: 5, subs: 1, late: LATE_ICON });

  // 配信のまとめ(配信者・同接・開始時刻)
  const sum = await readStreamSummary(sw, KEY);
  // 0.1.1948: 配信ページが「最後に見た配信」を自分で記録する(pfLastStreamUrl.js・SPEC §4-C1)。キーはこのチャンネルのもの
  await expect
    .poll(async () => String((await sw.evaluate(async () => (await chrome.storage.local.get('yt_last_stream_url')).yt_last_stream_url))?.key || ''), { timeout: 10_000 })
    .toContain(KEY.slice(0, KEY.lastIndexOf('.') + 1));
  expect(sum).toMatchObject({ title: 'テスト配信', broadcasterName: 'テストちゃん', broadcasterHandle: LOGIN, concurrentViewers: 12 });
  expect(Number(sum.startedAt)).toBe(Date.parse('2026-11-07T10:00:00Z'));

  // 読み取り専用の名前でつないでいる(ログインの情報を送らない)
  expect(irc.received.some((l) => /^NICK justinfan\d+/.test(l))).toBe(true);
  expect(irc.received.some((l) => /oauth:/i.test(l))).toBe(false);

  // サイドパネル・会場と同じ口(YT_SEND_COMMENT)から送ると、Twitch の入力欄に書かれて送信ボタンが押される
  const ext = await context.newPage();
  await ext.goto(`${sw.url().replace(/\/[^/]*$/, '')}/yt-sidepanel.html`);
  const res = await ext.evaluate((key) => chrome.runtime.sendMessage({ type: 'YT_SEND_COMMENT', videoId: key, text: 'こんにちは Twitch' }), KEY);
  expect(res).toMatchObject({ ok: true });
  expect(await page.evaluate(() => /** @type {any} */ (window).__sent)).toEqual(['こんにちは Twitch']);

  // 書きかけの文が残り、別の所にフォーカスがあっても、つながらずに新しい文だけが送られる
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData('text/plain', 'まえの文');
    const box = /** @type {HTMLElement} */ (document.getElementById('in'));
    box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    box.blur();
  });
  const resDraft = await ext.evaluate((key) => chrome.runtime.sendMessage({ type: 'YT_SEND_COMMENT', videoId: key, text: 'こんばんわ' }), KEY);
  expect(resDraft).toMatchObject({ ok: true });
  expect(await page.evaluate(() => /** @type {any} */ (window).__sent)).toEqual(['こんにちは Twitch', 'こんばんわ']);

  // 未ログイン(ヘッダーにログインボタン)なら、入力欄があっても打たずに理由を返す(Twitch は未ログインでも入力欄を出す)
  await page.evaluate(() => {
    const b = document.createElement('button');
    b.setAttribute('data-a-target', 'login-button');
    b.id = 'login';
    document.body.prepend(b);
  });
  const res2 = await ext.evaluate((key) => chrome.runtime.sendMessage({ type: 'YT_SEND_COMMENT', videoId: key, text: 'みえないはず' }), KEY);
  expect(res2).toMatchObject({ ok: false, reason: 'not-signed-in' });
  expect(await page.evaluate(() => /** @type {any} */ (window).__sent)).toEqual(['こんにちは Twitch', 'こんばんわ']);
  expect((await sw.evaluate(async () => chrome.storage.local.get('yt_diag_tw_send_fail'))).yt_diag_tw_send_fail?.reason).toBe('not-signed-in');
  await page.evaluate(() => document.getElementById('login')?.remove());

  // ニコ生版の画面(yt-sidepanel.html)に、Twitch のコメントと配信者が出る
  await page.bringToFront();
  await ext.reload();
  await page.bringToFront();
  const bodyText = () => ext.evaluate(() => document.body.innerText);
  const shownText = () => paintedText(ext, { back: page }); // 「出ていない」を確かめる読み(描かれた姿・paintedText.js)
  for (const want of ['ファンA', 'テストちゃん', '500 Bits', '@bitter']) {
    // 人の見分けは @ログイン名(tw:数字 を出さない)
    await expect.poll(bodyText, { timeout: 30_000 }).toContain(want);
  }
  await expectInfluenceFacesShown(ext, expect, { label: 'Twitch' });
  // 覚えた名前は、他サービスの画面の置き場へ裏方が書く(ニコ生の控えに混ぜない・profileCacheOwner.js)
  const knownNames = (/** @type {string} */ key) => sw.evaluate(async (k) => Object.values((await chrome.storage.local.get(k))[k] || {}).map((p) => p.nickname), key);
  await expect.poll(() => knownNames('ytm:nls_user_comment_profile_v1'), { timeout: 15_000 }).toContain('ファンA');
  expect(await knownNames('nls_user_comment_profile_v1')).not.toContain('ファンA');
  const text = await shownText();
  expect(text).not.toMatch(/tw:\d/);
  expect(text).not.toContain('データ源: youtube');
  // ランキング欄に YouTube の言葉(スパチャ・トップファン)を残さない(2026-11-07 実配信で残っていた)
  expect(text).not.toMatch(/スパチャ|スーパーチャット|トップファン/);
  await expect
    .poll(() => ext.evaluate(() => document.querySelector('[data-nl-metric="estimatedViewerSpend"]')?.textContent || ''), { timeout: 15_000 })
    .toContain('推定（視聴者の購入額）約¥');
  await ext.locator('.nl-official-nico-stats__row').screenshot({ path: 'test-results/twitch-official-chips.png' });
  // 2026-12-06: 記録の内訳は「ギフト等」にまとめず Twitch の言葉で分ける・ポイント交換は通常(コメント)に入れない
  const breakdown = () => ext.evaluate(() => String(document.getElementById('liveStatCommentsBreakdown')?.textContent || ''));
  await expect.poll(breakdown, { timeout: 15_000 }).toContain('Bits 1');
  const bLine = await breakdown();
  expect(bLine).toContain('サブスク 1');
  expect(bLine).toContain('ポイント交換 1');
  expect(bLine).not.toContain('ギフト等');
  await ext.locator('#liveStatCards').scrollIntoViewIfNeeded();
  await ext.waitForTimeout(1500);
  await ext.locator('#liveStatCards').screenshot({ path: 'test-results/twitch-record-breakdown.png', animations: 'disabled' });
  // Twitch 公式の Bits ランキング(今月)が「ギフト貢献度」の欄に出る・記録から数えた言葉は出さない
  const all = await ext.evaluate(() => document.body.textContent || '');
  expect(all).toContain('Twitch 公式の Bits ランキング（今月）');
  expect(all).toContain('ビッグチア');
  expect(all).toContain('123,456 Bits');
  expect(all).not.toContain('このPCの記録から数えます');
  expect(gqlBodies.some((b) => b.includes('"operationName":"ChannelLeaderboards"') && b.includes('"channelID":"99"'))).toBe(true);
  const d = (await sw.evaluate(async () => chrome.storage.local.get('yt_diag_tw_chat'))).yt_diag_tw_chat;
  expect(d).toMatchObject({ boardRows: 2, boardFrom: 'gql:persisted', boardPeriod: 'MONTH', subBoardRows: 1 });
  // 2つめの公式ランキング(ギフトサブ)は「広告ランキング」の欄に Twitch の言葉で出る(platformSubBoard.js)
  const adLane = async () => (await paintedText(ext, { selector: '[data-lane="adRanking"]', back: page })).replace(/\s+/g, ' ');
  await expect.poll(adLane, { timeout: 30_000 }).toContain('サブギフター');
  const lane = await adLane();
  expect(lane).toContain('ギフトサブ ランキング');
  expect(lane).toContain('Twitch 公式のギフトサブ ランキング');
  expect(lane).toContain('25 サブ');
  expect(lane).not.toMatch(/広告|ニコニ|貢/);
  // ギフトサブの人は応援レーンの広告列に入らない(欄だけ)
  expect(await ext.evaluate(() => String(document.getElementById('sceneStoryUserLaneAd')?.textContent || ''))).not.toContain('サブギフター');
  await ext.locator('[data-lane="adRanking"]').screenshot({ path: 'test-results/twitch-sub-board.png' });
  // 1人だけのカードが広い画面いっぱいに横へ伸びない(上限 300px・細いパネルでは従来どおり全幅)
  const oneCardWidth = () =>
    ext.evaluate(() => {
      const line = document.querySelector('[data-lane="adRanking"] .nl-top-support-rank__line');
      return line ? Math.round(line.getBoundingClientRect().width) : -1;
    });
  expect(await oneCardWidth()).toBeGreaterThan(100);
  expect(await oneCardWidth()).toBeLessThanOrEqual(300);
  const wide = ext.viewportSize();
  await ext.setViewportSize({ width: 360, height: wide?.height || 800 });
  const listWidth = await ext.evaluate(() => Math.round(document.querySelector('[data-lane="adRanking"] .nl-top-support-rank__list')?.getBoundingClientRect().width || -1));
  expect(Math.abs((await oneCardWidth()) - listWidth)).toBeLessThanOrEqual(12);
  await ext.locator('[data-lane="adRanking"]').screenshot({ path: 'test-results/twitch-sub-board-narrow.png' });
  if (wide) await ext.setViewportSize(wide);
  // 「ギフト貢献度」の欄の見出しも中身(公式の Bits ランキング)と同じ名前(記録から数えた「合計順」と書かない)
  await expect
    .poll(() => ext.evaluate(() => String(document.querySelector('[data-lane="contributionRanking"] .nl-north-star-lane__label')?.textContent || '').trim()), { timeout: 10_000 })
    .toBe('Twitch 公式の Bits ランキング');
  // 「この番組へのギフト履歴」の欄: Cheer500 の送り主の額は Bits の数なので「500 Bits」(「500pt」と書かない・streamPlatform.js の giftUnit)
  const giftLane = () => ext.evaluate(() => {
    const body = document.getElementById('northStarLaneBody-giftHistory');
    return [...(body?.querySelectorAll('[role="listitem"]') || [])].map((li) => String(li.textContent || '').replace(/\s+/g, ' ').trim()).join(' / ');
  });
  await expect.poll(giftLane, { timeout: 30_000 }).toMatch(/500 Bits/);
  expect(await giftLane()).not.toMatch(/\d\s*pt\b/);

  // 絵文字(Kappa)は名前 → 画像の対応を覚え、一覧では画像だけにする。印の名前は文字に残さない。
  await expect
    .poll(async () => (await sw.evaluate(async () => chrome.storage.local.get('yt_tw_emotes'))).yt_tw_emotes, { timeout: 10_000 })
    .toEqual({ Kappa: 'https://static-cdn.jtvnw.net/emoticons/v2/25/default/dark/2.0' });
  expect(d.emotes).toBe(1);
  await ext.evaluate(() => {
    const det = /** @type {HTMLDetailsElement | null} */ (document.getElementById('supportTimelineDetails'));
    if (det && !det.open) {
      det.open = true;
      det.dispatchEvent(new Event('toggle'));
    }
  });
  await expect
    .poll(() => ext.evaluate(() => {
      const e = document.querySelector('.nl-tl-row__text .nl-emote');
      const row = (e?.closest('.nl-tl-row__text')?.textContent || '').replace(/\s+/g, ' ').trim();
      return e ? `${e.textContent}|${e.classList.contains('is-ready')}|${/emoticons\/v2\/25\//.test(/** @type {HTMLElement} */ (e).style.backgroundImage)}|${row}` : '';
    }), { timeout: 20_000 })
    .toBe('|true|true|わこつ');
  await captureSupportEvidence(ext, 'twitch');
  // 2026-12-05: 視聴ページの会場も、このサービスの記録で動く(席・気持ちの判定・数字の帯・顔・発言パネル)
  await expectVenueBasics(page, expect, { label: 'twitch', minSeats: 5 });
});

// 2026-12-08: 配信中にその場で BAN(正本 src/lib/moderationActions.js)。横の欄のネガティブ寄りの人のボタン →
//   確かめの窓 → Twitch のチャット欄に公式のコマンド(/ban)→ 取り消し(/unban)。押し間違い(やめる)では何も送らない。
const BAD_LINES = ['死ね', 'きもい', 'うざい', 'ゴミ', '帰れ', 'こんにちは'].map(
  (t, i) => `@badges=;color=;display-name=BadGuy;id=b-${i};room-id=99;tmi-sent-ts=${1762480000123 + i * 1000};user-id=2001 :bad_guy!bad_guy@bad_guy.tmi.twitch.tv PRIVMSG #${LOGIN} :${t}`,
);

test.describe('その場の BAN', () => {
  test.use({ ircLines: BAD_LINES });
  test('ネガティブ寄りの人を、確かめてから BAN し、取り消せる', async ({ context }) => {
    await context.route('https://www.twitch.tv/**', (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: PAGE_HTML }));
    await context.route('https://gql.twitch.tv/**', (route) => {
      const body = String(route.request().postData() || '');
      const json = body.includes('ChannelLeaderboards') || body.includes('users(logins')
        ? { data: {} }
        : { data: { user: { id: '99', login: LOGIN, displayName: 'テストちゃん', profileImageURL: '', broadcastSettings: { title: 'テスト配信' }, stream: { id: STREAM_ID, createdAt: '2026-11-07T10:00:00Z', viewersCount: 12 } } } };
      return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(json) });
    });
    await context.route('https://static-cdn.jtvnw.net/**', (route) => route.fulfill({ status: 404, body: '' }));
    const sw = await extWorker(context);
    const page = await context.newPage();
    await page.goto(`https://www.twitch.tv/${LOGIN}`);
    const sent = () => page.evaluate(() => /** @type {any} */ (window).__sent);

    // 中継(background)は正本の形のコマンドしか打たない。別のサービスの相手・名前に混ぜた別コマンドは断る
    const ext = await context.newPage();
    await ext.goto(`${sw.url().replace(/\/[^/]*$/, '')}/yt-sidepanel.html`);
    const moderate = (/** @type {any} */ target, /** @type {string} */ action) =>
      ext.evaluate(([key, t, a]) => chrome.runtime.sendMessage({ type: 'YT_MODERATE', videoId: key, action: a, target: t }), [KEY, target, action]);
    expect(await moderate({ platform: 'youtube', name: 'bad_guy' }, 'ban')).toMatchObject({ ok: false, reason: 'unsupported' });
    expect(await moderate({ platform: 'twitch', login: 'x /mod me' }, 'ban')).toMatchObject({ ok: false, reason: 'unsupported' });
    expect(await sent()).toEqual([]);

    // 横の欄: 詳細設定で「ネガティブ寄りの人を出す」を ON にすると、名前の横にボタン
    await ext.evaluate(() => chrome.storage.local.set({ nls_mood_show_negative_people_v1: true }));
    await page.bringToFront();
    await ext.reload();
    await page.bringToFront();
    const ban = ext.locator('[data-nl-mod="ban"][data-name="BadGuy"]');
    await expect(ban).toBeVisible({ timeout: 60_000 });
    await ban.scrollIntoViewIfNeeded();
    await ext.locator('.nlsb-atm__people').screenshot({ path: 'test-results/moderation-people.png' });

    // やめる → 何も送らない
    await ext.locator('[data-nl-mod="timeout"][data-name="BadGuy"]').click();
    const dlg = ext.locator('dialog.nl-mod-dialog');
    await expect(dlg).toContainText('BadGuy を 10 分タイムアウトしますか？');
    await dlg.getByRole('button', { name: 'やめる' }).click();
    await expect(dlg).toBeHidden();
    expect(await sent()).toEqual([]);

    // BAN → 確かめ → すばやく2回押しても1回だけ送る → 取り消す
    await ban.click();
    await expect(dlg).toContainText('BadGuy を BAN しますか？');
    await dlg.screenshot({ path: 'test-results/moderation-confirm.png' });
    await dlg.getByRole('button', { name: 'BAN する' }).dblclick();
    await expect(dlg).toContainText('BAN するコマンドを送りました');
    await page.waitForTimeout(1000);
    expect(await sent()).toEqual(['/ban bad_guy']);
    await dlg.getByRole('button', { name: '取り消す' }).click();
    await expect(dlg).toContainText('取り消しのコマンドを送りました');
    await expect.poll(sent).toEqual(['/ban bad_guy', '/unban bad_guy']);
    await dlg.screenshot({ path: 'test-results/moderation-undo.png' });
  });
});

// 2026-12-20: 同じ一文の弾幕は「話題」に混ぜず「弾幕」として1回だけ出す(正本 src/lib/commentTopics.js)。
//   りんくの画面: 会場の下に「みりちゃんはジャングルされても」が何十個も並んでいた。
const DANMAKU_LINES = [
  ...Array.from({ length: 12 }, (_, i) => ['みりちゃんはジャングルされても', `d${i}`]),
  ['本店は年末年始開いてるんだ', 'a1'], ['本店の味が好き', 'a2'], ['本店いくの？', 'a3'],
  ['マントスポップコーンでもいいぞ', 'b1'], ['ポップコーン食べたい', 'b2'], ['ポップコーンは塩派', 'b3'],
].map(([t, u], i) => `@badges=;color=;display-name=${u};id=dm-${i};room-id=99;tmi-sent-ts=${1762480000123 + i * 1000};user-id=${3000 + i} :${u}!${u}@${u}.tmi.twitch.tv PRIVMSG #${LOGIN} :${t}`);

test.describe('話題と弾幕', () => {
  test.use({ ircLines: DANMAKU_LINES });
  test('弾幕は話題に混ざらず、会場の場の空気の1行と POP の箱に1回ずつ出る', async ({ context }) => {
    await context.route('https://www.twitch.tv/**', (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: PAGE_HTML }));
    await context.route('https://gql.twitch.tv/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ data: { user: { id: '99', login: LOGIN, displayName: 'テストちゃん', profileImageURL: '', broadcastSettings: { title: 'テスト配信' }, stream: { id: STREAM_ID, createdAt: '2026-11-07T10:00:00Z', viewersCount: 12 } } } }) }));
    await context.route('https://static-cdn.jtvnw.net/**', (route) => route.fulfill({ status: 404, body: '' }));
    const sw = await extWorker(context);
    const page = await context.newPage();
    await page.goto(`https://www.twitch.tv/${LOGIN}`);
    const ext = await context.newPage();
    await ext.goto(`${sw.url().replace(/\/[^/]*$/, '')}/yt-sidepanel.html`);
    await page.bringToFront();

    // POP の「いまの話題」: 話題は本店・ポップコーン、弾幕は別の行に1回
    const box = ext.locator('[data-atmosphere-host] .nlsb-topics');
    await expect(box.locator('.nlsb-topics__danmaku')).toContainText('「みりちゃんはジャングルされても」12人', { timeout: 60_000 });
    // 弾幕の行は、話題のコメントが届く前の描画でも出る。話題がそろうまで待つ
    const readChips = () => box.locator('.nlsb-topics__chip').allTextContents();
    await expect.poll(readChips, { timeout: 30_000 }).toEqual(expect.arrayContaining(['本店', 'ポップコーン']));
    const chips = await readChips();
    expect(chips.some((w) => /ジャングル/.test(w))).toBe(false);

    // 会場: 場の空気の1行に話題と弾幕。同じ語は画面に1回
    await openInlineVenue(page);
    const line = page.locator('.nlsb-bar > .nlsb-atm .nlsb-atm-slim__voice');
    await expect(line).toContainText('弾幕「みりちゃんはジャングルされても」12人', { timeout: 30_000 });
    const count = await page.evaluate(() => (document.querySelector('.nlsb-seating')?.textContent || '').split('ジャングルされても').length - 1);
    expect(count).toBe(1);
    await page.locator('.nlsb-seating').screenshot({ path: 'test-results/venue-topic-danmaku.png' });
    await ext.locator('[data-atmosphere-host]').screenshot({ path: 'test-results/pop-topic-danmaku.png' });
  });
});

// 配信者が「1と2どっち?」と聞いたあと: 1番が5人(①・全角・「1番」も同じ)、2番が3人。p0 は2回送っても1票。
const POLL_LINES = [
  ['こんばんは', 'x1'], ['今日もきたよ', 'x2'], ['本店いく', 'a1'], ['本店の味', 'a2'],
  ['1', 'p0'], ['1', 'p0'], ['１', 'p1'], ['1番', 'p2'], ['①', 'p3'], ['1', 'p4'],
  ['2', 'q0'], ['②', 'q1'], ['2番', 'q2'],
].map(([t, u], i) => `@badges=;color=;display-name=${u};id=poll-${i};room-id=99;tmi-sent-ts=${1762480000123 + i * 1000};user-id=${u} :${u}!${u}@${u}.tmi.twitch.tv PRIVMSG #${LOGIN} :${t}`);

test.describe('答えの集計', () => {
  test.use({ ircLines: POLL_LINES });
  test('「1」「2」だけのコメントを1人1票で数え、POP の箱と会場の1行の先頭に出す', async ({ context }) => {
    await context.route('https://www.twitch.tv/**', (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: PAGE_HTML }));
    await context.route('https://gql.twitch.tv/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ data: { user: { id: '99', login: LOGIN, displayName: 'テストちゃん', profileImageURL: '', broadcastSettings: { title: 'テスト配信' }, stream: { id: STREAM_ID, createdAt: '2026-11-07T10:00:00Z', viewersCount: 12 } } } }) }));
    await context.route('https://static-cdn.jtvnw.net/**', (route) => route.fulfill({ status: 404, body: '' }));
    const sw = await extWorker(context);
    const page = await context.newPage();
    await page.goto(`https://www.twitch.tv/${LOGIN}`);
    const ext = await context.newPage();
    await ext.goto(`${sw.url().replace(/\/[^/]*$/, '')}/yt-sidepanel.html`);
    await page.bringToFront();

    const box = ext.locator('[data-atmosphere-host] .nlsb-topics');
    await expect(box.locator('.nlsb-topics__answers')).toContainText('1番 5人／2番 3人', { timeout: 60_000 });
    const chips = await box.locator('.nlsb-topics__chip').allTextContents();
    expect(chips.some((w) => /^[12①②１]/.test(w))).toBe(false);

    await openInlineVenue(page);
    const line = page.locator('.nlsb-bar > .nlsb-atm .nlsb-atm-slim__voice');
    await expect(line).toContainText('答え 1番 5人／2番 3人', { timeout: 30_000 });
    expect(((await line.textContent()) || '').startsWith('答え ')).toBe(true);
    await page.locator('.nlsb-seating').screenshot({ path: 'test-results/venue-answer-tally.png' });
    await ext.locator('[data-atmosphere-host]').screenshot({ path: 'test-results/pop-answer-tally.png' });
  });
});

// 流れていく質問: 本店のことを2人が聞き、1人が次の配信を聞いた
const QUESTION_LINES = [
  ['こんばんは', 'x1'], ['今日もきたよ', 'x2'], ['本店いく', 'a1'], ['本店の味', 'a2'],
  ['本店って何時まで開いてますか？', 'q1'], ['wwww', 'x3'], ['本店は年末も開いてる?', 'q2'],
  ['次の配信いつ？', 'q3'], ['かわいい', 'x4'],
].map(([t, u], i) => `@badges=;color=;display-name=${u};id=qs-${i};room-id=99;tmi-sent-ts=${1762480000123 + i * 1000};user-id=${u} :${u}!${u}@${u}.tmi.twitch.tv PRIVMSG #${LOGIN} :${t}`);

test.describe('直近の質問', () => {
  test.use({ ircLines: QUESTION_LINES });
  test('同じ話題の質問をまとめて POP の箱に、2人以上の質問は会場の1行にも出す', async ({ context }) => {
    await context.route('https://www.twitch.tv/**', (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: PAGE_HTML }));
    await context.route('https://gql.twitch.tv/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ data: { user: { id: '99', login: LOGIN, displayName: 'テストちゃん', profileImageURL: '', broadcastSettings: { title: 'テスト配信' }, stream: { id: STREAM_ID, createdAt: '2026-11-07T10:00:00Z', viewersCount: 12 } } } }) }));
    await context.route('https://static-cdn.jtvnw.net/**', (route) => route.fulfill({ status: 404, body: '' }));
    const sw = await extWorker(context);
    const page = await context.newPage();
    await page.goto(`https://www.twitch.tv/${LOGIN}`);
    const ext = await context.newPage();
    await ext.goto(`${sw.url().replace(/\/[^/]*$/, '')}/yt-sidepanel.html`);
    await page.bringToFront();

    const q = ext.locator('[data-atmosphere-host] .nlsb-topics .nlsb-topics__questions');
    await expect(q).toContainText('「本店は年末も開いてる?」2人', { timeout: 60_000 });
    await expect(q).toContainText('「次の配信いつ？」');

    await openInlineVenue(page);
    const line = page.locator('.nlsb-bar > .nlsb-atm .nlsb-atm-slim__voice');
    await expect(line).toContainText('質問「本店は年末も開いてる?」2人', { timeout: 30_000 });
    expect((await line.textContent()) || '').not.toContain('次の配信いつ');
    await page.locator('.nlsb-seating').screenshot({ path: 'test-results/venue-questions.png' });
    await ext.locator('[data-atmosphere-host]').screenshot({ path: 'test-results/pop-questions.png' });
  });
});

// 2026-12-24: 顔の画像が読めない人が、画面ごとに別のゆっくり顔になっていた(横の欄は URL、顔の無い人は利用者 ID で決めていた)。
//   配信中にはじめて書いた人の名前と顔も、横の欄を開き直すまで控えに入らなかった。
const faceFan = (/** @type {number} */ i) =>
  `@badges=;color=;display-name=顔ファン${i};id=face-${i};room-id=99;tmi-sent-ts=${Date.now()};user-id=${3000 + i} :face_${i}!face_${i}@face_${i}.tmi.twitch.tv PRIVMSG #${LOGIN} :コメント${i}です`;

test.describe('同じ人の顔と名前の控え', () => {
  test.use({ ircLines: [0, 1, 2].map(faceFan) });
  test('読めない顔は横の欄・コメビュ・会場で同じ頭文字の丸になり、配信中に来た人の名前も控えに入る', async ({ context, irc }) => {
    await context.route('https://www.twitch.tv/**', (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: PAGE_HTML }));
    await context.route('https://gql.twitch.tv/**', (route) => {
      const body = String(route.request().postData() || '');
      const logins = [...new Set(body.match(/face_\d+/g) || [])];
      const json = body.includes('ChannelLeaderboards')
        ? { data: {} }
        : body.includes('users(logins')
          ? { data: { users: logins.map((login) => ({ login, profileImageURL: `https://static-cdn.jtvnw.net/jtv_user_pictures/${login}-70x70.png` })) } }
          : { data: { user: { id: '99', login: LOGIN, displayName: 'テストちゃん', profileImageURL: '', broadcastSettings: { title: 'テスト配信' }, stream: { id: STREAM_ID, createdAt: '2026-11-07T10:00:00Z', viewersCount: 12 } } } };
      return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(json) });
    });
    await context.route('https://static-cdn.jtvnw.net/**', (route) => route.fulfill({ status: 404, body: '' }));
    const sw = await extWorker(context);
    const base = sw.url().replace(/\/[^/]*$/, '');
    const page = await context.newPage();
    await page.goto(`https://www.twitch.tv/${LOGIN}`);
    const panel = await context.newPage();
    await panel.goto(`${base}/yt-sidepanel.html`);
    await page.bringToFront();

    const known = () => sw.evaluate(async (k) => Object.values((await chrome.storage.local.get(k))[k] || {}).map((p) => p.nickname), 'ytm:nls_user_comment_profile_v1');
    await expect.poll(known, { timeout: 30_000 }).toContain('顔ファン0');
    for (let i = 3; i < 9; i += 1) {
      irc.say([faceFan(i)]);
      await page.waitForTimeout(1000);
    }
    await expect.poll(known, { timeout: 40_000 }).toEqual(expect.arrayContaining(['顔ファン3', '顔ファン8']));

    const fanId = await sw.evaluate(async (k) => Object.entries((await chrome.storage.local.get(k))[k]).find(([, p]) => p.nickname === '顔ファン0')?.[0], 'ytm:nls_user_comment_profile_v1');
    expect(fanId).toBeTruthy();
    noteFaceName(fanId, '顔ファン0');
    const want = anonymousIdenticonDataUrl(fanId, 64);
    expect(decodeURIComponent(want)).toContain('>顔</text>');
    const comeview = await context.newPage();
    await comeview.goto(`${base}/yt-comeview.html`);
    const row = comeview.locator('.nl-tl-row', { hasText: 'コメント0です' });
    await expect(row.locator('.nl-tl-row__avatar')).toHaveAttribute('src', want, { timeout: 30_000 });
    await row.locator('.nl-tl-row__name').click();
    await expect(comeview.locator('img.cv-detail-avatar')).toHaveAttribute('src', want);
    await expect(panel.locator('.nl-story-userlane-cell', { hasText: '顔ファン0' }).locator('img.nl-story-userlane-avatar')).toHaveAttribute('src', want, { timeout: 30_000 });
    await openInlineVenue(page);
    await expect(page.locator('.nlsb-seat', { hasText: '顔ファン0' }).locator('img').first()).toHaveAttribute('src', want, { timeout: 30_000 });
  });
});

test.describe('一度に大勢が書いたとき', () => {
  test.use({ ircLines: Array.from({ length: 150 }, (_, i) => faceFan(i)) });
  test('100人を超えても、全員の顔を聞く', async ({ context }) => {
    await context.route('https://www.twitch.tv/**', (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: PAGE_HTML }));
    /** @type {Set<string>} */
    const asked = new Set();
    await context.route('https://gql.twitch.tv/**', (route) => {
      const body = String(route.request().postData() || '');
      const logins = body.includes('users(logins') ? [...new Set(body.match(/face_\d+/g) || [])] : [];
      for (const l of logins) asked.add(l);
      const json = body.includes('ChannelLeaderboards')
        ? { data: {} }
        : logins.length
          ? { data: { users: logins.map((login) => ({ login, profileImageURL: `https://static-cdn.jtvnw.net/jtv_user_pictures/${login}-70x70.png` })) } }
          : { data: { user: { id: '99', login: LOGIN, displayName: 'テストちゃん', profileImageURL: '', broadcastSettings: { title: 'テスト配信' }, stream: { id: STREAM_ID, createdAt: '2026-11-07T10:00:00Z', viewersCount: 12 } } } };
      return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(json) });
    });
    await context.route('https://static-cdn.jtvnw.net/**', (route) => route.fulfill({ status: 404, body: '' }));
    await extWorker(context);
    const page = await context.newPage();
    await page.goto(`https://www.twitch.tv/${LOGIN}`);
    await expect.poll(() => asked.size, { timeout: 30_000 }).toBe(150);
  });
});

test.describe('顔の問い合わせに失敗したとき', () => {
  test.use({ ircLines: [0, 1, 2].map(faceFan) });
  test('中身の空の応答が返っても、あとで聞き直して顔が入る(本人がもう書かなくても)', async ({ context, irc }) => {
    await context.route('https://www.twitch.tv/**', (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: PAGE_HTML }));
    let empty = true;
    await context.route('https://gql.twitch.tv/**', (route) => {
      const body = String(route.request().postData() || '');
      const logins = body.includes('users(logins') ? [...new Set(body.match(/face_\d+/g) || [])] : [];
      const json = body.includes('ChannelLeaderboards') || (logins.length && empty)
        ? { data: {} }
        : logins.length
          ? { data: { users: logins.map((login) => ({ login, profileImageURL: `https://static-cdn.jtvnw.net/jtv_user_pictures/${login}-70x70.png` })) } }
          : { data: { user: { id: '99', login: LOGIN, displayName: 'テストちゃん', profileImageURL: '', broadcastSettings: { title: 'テスト配信' }, stream: { id: STREAM_ID, createdAt: '2026-11-07T10:00:00Z', viewersCount: 12 } } } };
      return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(json) });
    });
    await context.route('https://static-cdn.jtvnw.net/**', (route) => route.fulfill({ status: 404, body: '' }));
    const sw = await extWorker(context);
    const page = await context.newPage();
    await page.goto(`https://www.twitch.tv/${LOGIN}`);
    const gqlFail = () => sw.evaluate(async () => (await chrome.storage.local.get('yt_diag_tw_chat')).yt_diag_tw_chat?.gqlFail || 0);
    await expect.poll(gqlFail, { timeout: 30_000 }).toBeGreaterThan(0);
    empty = false;
    await page.waitForTimeout(10_500);
    irc.say([faceFan(3)]);
    await expect
      .poll(() => sw.evaluate(async () => Object.keys((await chrome.storage.local.get('yt_tw_icons_late')).yt_tw_icons_late || {}).sort()), { timeout: 20_000 })
      .toEqual(expect.arrayContaining(['face_0', 'face_1', 'face_2']));
  });
});
