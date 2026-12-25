/** @vitest-environment happy-dom */
// 同じタブのまま別の番組へ移ったとき(URL が替わる「次の放送」・ch のタブの次の枠)、fetch の通信の残りは
//   #2000・#2002・#2030 で落とすようになったが、page-intercept が包んでいるほかの通り道(WebSocket・XMLHttpRequest・
//   EventSource)は、開いたときの番組を覚えていなかった。移ったあとに届いた前の番組(A)の分を、今の番組(B)のものとして
//   content へ送っていた。content-entry.js は受け取ったときの番組(B)に焼き込むので、
//   ・視聴の WebSocket の statistics(来場者数・コメント数・広告/ギフト pt) → B の公式の数が A の数で上書きされる
//   ・旧メッセージサーバーの WebSocket の chat(番号と userId) → B の同じ番号のコメントに A の人が付く
//   ・XHR で読んだコメント(NDGR) → A のコメントが B の記録に入る
//   ・EventSource の JSON → 上と同じく B の数になる
//   本物の page-intercept-entry.js を読み込み、通信の口(WebSocket・XHR・EventSource)だけを模型に替えて再現する。
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pageInterceptHarness } from '../../tests/helpers/pageInterceptHarness.js';
import { cleanNdgrChatRows } from '../lib/cleanNdgrChatRows.js';
import { mergeNewComments } from '../lib/commentRecord.js';
import { chProgramSwitchMessage } from '../lib/ndgrViewBasePick.js';
import { NLS_AUTH_TOKEN_ATTR } from '../lib/nlsInterceptAuth.js';

const CH = 'ch2526361';
const LV_A = 'lv345678901';
const LV_B = 'lv345678999';
// 視聴の WebSocket の URL の形(src/lib/embeddedDataExtract.test.js の実測と同じ形)
const watchWs = (lv) => `wss://a.live2.nicovideo.jp/unama/wsapi/v2/watch/${lv}?audience_token=${lv}_12345_1766500000_abcdef`;
// 旧メッセージサーバーの WebSocket
const LEGACY_MSG_WS = 'wss://msgd.live2.nicovideo.jp/websocket';
// コメントの segment の URL の形(src/lib/ndgrDecode.test.js の実測と同じ形)
const SEG_A = 'https://mpn.live.nicovideo.jp/data/segment/v4/BByZ7HR-QFxOQitHk_LXFubmHl1gw-I70n-50bzaIGgTCZL8a-lBHw-0Hk_DmTe9dcleLFIY8cV_mlQ25rNz';
const SEG_B = 'https://mpn.live.nicovideo.jp/data/segment/v4/BBxXCuX6CNQfVSwiiHiE8c3wjyjF4zSzRW_H0QTUIESpGaRPYGYQ_NEftkZR4K8VL-qKN0lmfKJ3wCQO_bdi';

/** 視聴の WebSocket が流す statistics(src/lib/officialStatsSource.test.js と同じ形)。 */
const statisticsMsg = (viewers, comments, adPoints, giftPoints) =>
  JSON.stringify({ type: 'statistics', data: { viewers, comments, adPoints, giftPoints } });
const A_STATS_BEFORE = { viewers: 4000, comments: 700, adPoints: 1000, giftPoints: 200 };
const A_STATS_LATE = { viewers: 5000, comments: 800, adPoints: 1200, giftPoints: 300 };
const B_STATS = { viewers: 30, comments: 2, adPoints: 0, giftPoints: 0 };
const stats = (s) => statisticsMsg(s.viewers, s.comments, s.adPoints, s.giftPoints);

/** 旧メッセージサーバーの chat(thread・no・vpos・date・mail・user_id・premium・content)。 */
const legacyChat = (no, userId, content) =>
  JSON.stringify({
    chat: { thread: 'M.AbCdEfGhIjKlMnOp', no, vpos: no * 100, date: 1766500000, date_usec: 123456, mail: '184', user_id: String(userId), premium: 1, content }
  });

// NDGR の模型(公開の型 n-air-app/nicolive-comment-protobuf どおり。pageInterceptNdgrInFlightLiveSwitch.test.js と同じ)。
const ev = (v) => {
  const b = [];
  while (v > 0x7f) {
    b.push((v & 0x7f) | 0x80);
    v = Math.floor(v / 128);
  }
  b.push(v);
  return b;
};
const ld = (f, p) => [...ev((f << 3) | 2), ...ev(p.length), ...p];
const vf = (f, v) => [...ev(f << 3), ...ev(v)];
const st = (f, x) => ld(f, [...new TextEncoder().encode(x)]);
const frame = (p) => [...ev(p.length), ...p];
function chunkedChat({ id, no, userId, content, vpos, name = 'りんく' }) {
  const chat = [...st(1, content), ...st(2, name), ...vf(3, vpos), ...vf(4, 0), ...vf(5, userId), ...vf(8, no)];
  const meta = [...st(1, id), ...ld(2, vf(1, 1_766_500_000))];
  return [...ld(1, meta), ...ld(2, ld(1, chat))];
}
const segmentBytes = (chats) => new Uint8Array(chats.flatMap((c) => frame(chunkedChat(c))));

const A_BEFORE = { id: 'msgA10', no: 10, userId: 11111111, content: 'Aの枠のコメント', vpos: 1000 };
const A_LATE = { id: 'msgA11', no: 11, userId: 22222222, content: 'Aの枠の遅れて届いたコメント', vpos: 1100 };
const B_FIRST = { id: 'msgB1', no: 1, userId: 44444444, content: 'Bの枠のコメント', vpos: 200 };

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** WebSocket の模型(ブラウザの WebSocket と同じく message イベントで届く)。 */
class FakeWebSocket extends EventTarget {
  constructor(url) {
    super();
    this.url = String(url);
    this.binaryType = 'blob';
  }
  /** @param {unknown} data */
  receive(data) {
    this.dispatchEvent(new MessageEvent('message', { data }));
  }
  close() {}
}
/** XMLHttpRequest の模型(open → send → loadend)。 */
class FakeXHR extends EventTarget {
  open(method, url) {
    this.method = method;
    this.url = url;
    this.responseType = '';
  }
  send() {}
  /** @param {{ responseType?: string, response?: unknown, responseText?: string }} r */
  respond(r) {
    this.responseType = r.responseType || '';
    this.response = r.response;
    this.responseText = r.responseText || '';
    this.responseURL = this.url;
    this.dispatchEvent(new Event('loadend'));
  }
}
/** EventSource の模型。 */
class FakeEventSource extends EventTarget {
  constructor(url) {
    super();
    this.url = String(url);
  }
  /** @param {string} data */
  receive(data) {
    this.dispatchEvent(new MessageEvent('message', { data }));
  }
  close() {}
}

/**
 * content-entry.js の流れの模型: NLS_SPA_NAVIGATION で番組を替える(syncLiveIdFromLocation)。受け取った
 * 数(NLS_INTERCEPT_STATISTICS)・番号と userId(NLS_INTERCEPT_USERID)・コメントの行(NLS_INTERCEPT_CHAT_ROWS)は、
 * 受け取ったときの番組のものとして扱う。
 */
let content = {
  liveId: '',
  /** @type {Map<string, any[]>} */ stats: new Map(),
  /** @type {Map<string, any[]>} */ userEntries: new Map(),
  /** @type {Map<string, any[]>} */ rows: new Map()
};
const push = (m, lv, xs) => m.set(lv, [...(m.get(lv) || []), ...xs]);
/** @param {MessageEvent} e */
const onMessage = (e) => {
  const d = e.data;
  if (d?.type === 'NLS_SPA_NAVIGATION') {
    const m = String(d.url || '').match(/\/watch\/(lv\d+)/);
    if (m) content.liveId = m[1];
    return;
  }
  const lv = content.liveId;
  if (d?.type === 'NLS_INTERCEPT_STATISTICS') push(content.stats, lv, [d.viewers]);
  if (d?.type === 'NLS_INTERCEPT_USERID') push(content.userEntries, lv, (d.entries || []).map((x) => `${x.no}:${x.uid}`));
  if (d?.type === 'NLS_INTERCEPT_CHAT_ROWS') {
    const rows = cleanNdgrChatRows(d.rows).map((r) => ({ ...r, capturedLid: lv }));
    content.rows.set(lv, mergeNewComments(lv, content.rows.get(lv) || [], rows).next);
  }
};
const viewersOf = (lv) => content.stats.get(lv) || [];
const userEntriesOf = (lv) => content.userEntries.get(lv) || [];
const textsOf = (lv) => (content.rows.get(lv) || []).map((r) => r.text);

// 読み込んだ page-intercept が張るタイマー・包む口・受け手を、試験ごとに片付ける(tests/helpers/pageInterceptHarness.js)。
const intercept = pageInterceptHarness();

async function loadInterceptAt(pathname, contentLiveId) {
  intercept.begin(); // 本物を読み込む前の口を覚え、読み込みが張るタイマーを数える
  window.happyDOM.setURL(`https://live.nicovideo.jp${pathname}`);
  delete window.__NLS_PAGE_INTERCEPT__;
  content = { liveId: contentLiveId, stats: new Map(), userEntries: new Map(), rows: new Map() };
  window.fetch = vi.fn(async () => new Response('', { status: 200 }));
  window.WebSocket = FakeWebSocket;
  window.XMLHttpRequest = class extends FakeXHR {};
  window.EventSource = FakeEventSource;
  window.addEventListener('message', onMessage);
  vi.resetModules();
  await intercept.load(() => import('./page-intercept-entry.js'));
}
/** プレイヤーが通信の口を開く(本物と同じく page-intercept が包んだ口を通る)。 */
const playerOpensWs = (url) => /** @type {FakeWebSocket} */ (/** @type {unknown} */ (new window.WebSocket(url)));
function playerOpensXhr(url, responseType) {
  const x = /** @type {FakeXHR} */ (/** @type {unknown} */ (new window.XMLHttpRequest()));
  x.open('GET', url);
  x.responseType = responseType;
  x.send();
  return x;
}
const playerOpensEs = (url) => /** @type {FakeEventSource} */ (/** @type {unknown} */ (new window.EventSource(url)));
async function contentSwitchesChProgramTo(lv) {
  const token = document.documentElement.getAttribute(NLS_AUTH_TOKEN_ATTR);
  window.postMessage(chProgramSwitchMessage(CH, lv, token), '*');
  content.liveId = lv;
  await wait(20);
}

afterEach(async () => {
  await intercept.end();
  window.removeEventListener('message', onMessage);
  delete window.__NLS_PAGE_INTERCEPT__;
});

describe('page-intercept: WebSocket・XHR・EventSource も、開いたときの番組を覚えて、移ったあとに届いた前の番組の分は送らない', () => {
  it('視聴の WebSocket: A で開いた口に移ったあと届いた A の数は B の数にならない(B の口の数は今までどおり)', async () => {
    await loadInterceptAt(`/watch/${LV_A}`, LV_A);
    const wsA = playerOpensWs(watchWs(LV_A));
    wsA.receive(stats(A_STATS_BEFORE));
    await wait(20);
    expect(viewersOf(LV_A)).toEqual([A_STATS_BEFORE.viewers]);

    history.pushState({}, '', `/watch/${LV_B}`); // 「次の放送」
    wsA.receive(stats(A_STATS_LATE)); // まだ閉じていない A の口
    const wsB = playerOpensWs(watchWs(LV_B));
    wsB.receive(stats(B_STATS));
    await wait(20);

    expect(viewersOf(LV_B)).toEqual([B_STATS.viewers]);
    expect(viewersOf(LV_A)).toEqual([A_STATS_BEFORE.viewers]);
  });

  it('旧メッセージサーバーの WebSocket: 移ったあと届いた A の chat の番号と userId を、B の番号として送らない', async () => {
    await loadInterceptAt(`/watch/${LV_A}`, LV_A);
    const ws = playerOpensWs(LEGACY_MSG_WS);
    ws.receive(legacyChat(10, 11111111, 'Aの枠のコメント'));
    await wait(200); // 150ms ごとにまとめて送る
    expect(userEntriesOf(LV_A)).toEqual(['10:11111111']);

    history.pushState({}, '', `/watch/${LV_B}`);
    ws.receive(legacyChat(11, 22222222, 'Aの枠の遅れて届いたコメント'));
    await wait(200);
    expect(userEntriesOf(LV_B)).toEqual([]);
  });

  it('WebSocket のバイナリ(Blob): 届いて読み終える前に B へ移っても、A のコメントは B の記録に入らない', async () => {
    await loadInterceptAt(`/watch/${LV_A}`, LV_A);
    const ws = playerOpensWs(watchWs(LV_A));
    ws.receive(new Blob([segmentBytes([A_LATE])])); // Blob は読み終えるのを待ってから読む
    history.pushState({}, '', `/watch/${LV_B}`);
    await wait(150);
    expect(textsOf(LV_B)).toEqual([]);
  });

  it('XHR のコメント(arraybuffer): A で始めた読みが移ったあとに届き終えても、B の記録に入らない(B で始めた読みは入る)', async () => {
    await loadInterceptAt(`/watch/${LV_A}`, LV_A);
    const xA = playerOpensXhr(SEG_A, 'arraybuffer');
    history.pushState({}, '', `/watch/${LV_B}`);
    xA.respond({ responseType: 'arraybuffer', response: segmentBytes([A_LATE]).buffer });
    const xB = playerOpensXhr(SEG_B, 'arraybuffer');
    xB.respond({ responseType: 'arraybuffer', response: segmentBytes([B_FIRST]).buffer });
    await wait(150);
    expect(textsOf(LV_B)).toEqual([B_FIRST.content]);
  });

  it('XHR の JSON(text・json): 移ったあとに届いた A の数は B の数にならない', async () => {
    await loadInterceptAt(`/watch/${LV_A}`, LV_A);
    const xText = playerOpensXhr(`https://live.nicovideo.jp/watch/${LV_A}/statistics`, 'text');
    const xJson = playerOpensXhr(`https://live.nicovideo.jp/watch/${LV_A}/statistics`, 'json');
    history.pushState({}, '', `/watch/${LV_B}`);
    xText.respond({ responseType: 'text', responseText: stats(A_STATS_LATE) });
    xJson.respond({ responseType: 'json', response: JSON.parse(stats(A_STATS_LATE)) });
    await wait(20);
    expect(viewersOf(LV_B)).toEqual([]);
  });

  it('EventSource: A で開いた口に移ったあと届いた A の数は B の数にならない', async () => {
    await loadInterceptAt(`/watch/${LV_A}`, LV_A);
    const es = playerOpensEs(`https://mpn.live.nicovideo.jp/ndgr/${LV_A}/stream`);
    history.pushState({}, '', `/watch/${LV_B}`);
    es.receive(stats(A_STATS_LATE));
    await wait(20);
    expect(viewersOf(LV_B)).toEqual([]);
  });

  it('ch のタブ: 次の枠へ替わった知らせのあとに、前の枠で開いた WebSocket に届いた数は次の枠の数にならない', async () => {
    await loadInterceptAt(`/watch/${CH}`, LV_A);
    const wsA = playerOpensWs(watchWs(CH));
    wsA.receive(stats(A_STATS_BEFORE));
    await wait(20);
    expect(viewersOf(LV_A)).toEqual([A_STATS_BEFORE.viewers]);

    await contentSwitchesChProgramTo(LV_B);
    wsA.receive(stats(A_STATS_LATE));
    const wsB = playerOpensWs(watchWs(CH));
    wsB.receive(stats(B_STATS));
    await wait(20);
    expect(viewersOf(LV_B)).toEqual([B_STATS.viewers]);
  });

  it('同じ番組の中で URL だけ書き換わっても(?ref=top)、WebSocket・XHR・EventSource の分は今までどおり送る', async () => {
    await loadInterceptAt(`/watch/${LV_A}`, LV_A);
    const ws = playerOpensWs(watchWs(LV_A));
    const x = playerOpensXhr(SEG_A, 'arraybuffer');
    const es = playerOpensEs(`https://mpn.live.nicovideo.jp/ndgr/${LV_A}/stream`);
    history.replaceState({}, '', `/watch/${LV_A}?ref=top`);
    ws.receive(stats(A_STATS_LATE));
    es.receive(stats(A_STATS_BEFORE));
    x.respond({ responseType: 'arraybuffer', response: segmentBytes([A_BEFORE]).buffer });
    await wait(150);
    expect(viewersOf(LV_A)).toEqual([A_STATS_LATE.viewers, A_STATS_BEFORE.viewers]);
    expect(textsOf(LV_A)).toEqual([A_BEFORE.content]);
  });
});
