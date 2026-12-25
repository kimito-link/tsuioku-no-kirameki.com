/** @vitest-environment happy-dom */
// 同じタブのまま別の番組へ移ったとき、fetch で読んだ NDGR のコメント・ギフト・数(handleNdgrResult を通る分)は
//   #2000・#2002・#2030 で、WebSocket・XHR・EventSource・Blob は #2045 で、移る前の番組(A)の残りを落とすようになった。
//   ところが fetch の中でも、handleNdgrResult を通らない読み手は番組を見ていなかった:
//   ・流れ(ndjson・event-stream)の本文を JSON として読む分 → 来場者数・コメント数・広告/ギフト pt(tryForwardStatistics)、
//     入室(emitViewerJoinFromJsonRoot)、番号と userId(dig)
//   ・本文の文字から番号と userId の組を拾う分(extractFromBinaryText)
//   ・text/plain で届く /v2/watch/member.json の本文(入室・userId と表示名の学習)
//   A で始めた通信の本文が移ったあとに届くと、これらを今の番組(B)のものとして content へ送っていた。
//   content-entry.js は受け取ったときの番組(B)に焼き込むので、B の公式の数が A の数で上書きされ、B の同じ番号の
//   コメントに A の人が付き、B の入室に A の人が並ぶ。
//   本物の page-intercept-entry.js を読み込み、fetch の本文を届いている途中で止めたまま SPA の移動を挟んで再現する。
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pageInterceptHarness } from '../../tests/helpers/pageInterceptHarness.js';
import { chProgramSwitchMessage } from '../lib/ndgrViewBasePick.js';
import { NLS_AUTH_TOKEN_ATTR } from '../lib/nlsInterceptAuth.js';

const CH = 'ch2526361';
const LV_A = 'lv345678901';
const LV_B = 'lv345678999';
// 流れで届く通信(content-type が ndjson)の URL の形
const STREAM_A = `https://mpn.live.nicovideo.jp/ndgr/${LV_A}/stream`;
const STREAM_B = `https://mpn.live.nicovideo.jp/ndgr/${LV_B}/stream`;
const memberJson = (lv) => `https://live.nicovideo.jp/front/api/v2/watch/member.json?__retry=0&liveId=${lv}`;
const JSON_API_A = `https://live.nicovideo.jp/front/api/v1/watch/${LV_A}/comments`;

/** 視聴の statistics(src/lib/officialStatsSource.test.js と同じ形)。 */
const statsLine = (s) => JSON.stringify({ type: 'statistics', data: s });
const A_STATS_LATE = { viewers: 5000, comments: 800, adPoints: 1200, giftPoints: 300 };
const B_STATS = { viewers: 30, comments: 2, adPoints: 0, giftPoints: 0 };
/** 入室(src/lib/interceptViewerJoinSignals.test.js と同じ joinUsers の形)。 */
const joinLine = (userId, nickname) =>
  JSON.stringify({ type: 'join', joinUsers: [{ userId, nickname, iconUrl: `https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/1111/${userId}.jpg` }] });
/** コメント(旧メッセージサーバーの chat と同じ形: thread・no・vpos・date・mail・user_id・premium・content)。 */
const chatLine = (no, userId, content) =>
  JSON.stringify({
    chat: { thread: 'M.AbCdEfGhIjKlMnOp', no, vpos: no * 100, date: 1766500000, date_usec: 123456, mail: '184', user_id: String(userId), premium: 1, content }
  });
/** member.json(text/plain で JSON が届く)。 */
const memberBody = (userId, nickname) =>
  JSON.stringify({ meta: { status: 200 }, data: { members: [{ userId: String(userId), nickname, iconUrl: `https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/2222/${userId}.jpg` }] } });

// コメントの segment(NDGR・protobuf)。公開の型 n-air-app/nicolive-comment-protobuf どおり(pageInterceptNdgrInFlightLiveSwitch.test.js と同じ模型)。
const SEG_A = 'https://mpn.live.nicovideo.jp/data/segment/v4/BByZ7HR-QFxOQitHk_LXFubmHl1gw-I70n-50bzaIGgTCZL8a-lBHw-0Hk_DmTe9dcleLFIY8cV_mlQ25rNz';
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

const enc = (s) => new TextEncoder().encode(s);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** @type {Map<string, ReadableStreamDefaultController<Uint8Array>>} */
let streams = new Map();
/** @type {Record<string, string>} URL の頭 → content-type */
const CONTENT_TYPES = {
  'https://mpn.live.nicovideo.jp/ndgr/': 'application/x-ndjson',
  'https://live.nicovideo.jp/front/api/v2/watch/member.json': 'text/plain;charset=UTF-8',
  'https://live.nicovideo.jp/front/api/v1/watch/': 'application/json; charset=utf-8'
};
const contentTypeOf = (url) => Object.entries(CONTENT_TYPES).find(([k]) => url.startsWith(k))?.[1] || 'text/html';

/**
 * content-entry.js の流れの模型: NLS_SPA_NAVIGATION で番組を替える(syncLiveIdFromLocation)。受け取った
 * 数・入室・番号と userId は、受け取ったときの番組のものとして扱う。
 */
let content = {
  liveId: '',
  /** @type {Map<string, number[]>} */ viewers: new Map(),
  /** @type {Map<string, string[]>} */ joins: new Map(),
  /** @type {Map<string, string[]>} */ userEntries: new Map(),
  /** @type {Map<string, string[]>} */ users: new Map()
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
  if (d?.type === 'NLS_INTERCEPT_STATISTICS') push(content.viewers, lv, [d.viewers]);
  if (d?.type === 'NLS_INTERCEPT_VIEWER_JOIN') push(content.joins, lv, (d.viewers || []).map((v) => v.userId));
  if (d?.type === 'NLS_INTERCEPT_USERID') {
    push(content.userEntries, lv, (d.entries || []).map((x) => `${x.no}:${x.uid}`));
    push(content.users, lv, (d.users || []).map((u) => u.uid));
  }
};
const viewersOf = (lv) => content.viewers.get(lv) || [];
const joinsOf = (lv) => content.joins.get(lv) || [];
const userEntriesOf = (lv) => content.userEntries.get(lv) || [];
const usersOf = (lv) => content.users.get(lv) || [];

// 読み込んだ page-intercept が張るタイマー・包む口・受け手を、試験ごとに片付ける(tests/helpers/pageInterceptHarness.js)。
const intercept = pageInterceptHarness();

async function loadInterceptAt(pathname, contentLiveId) {
  intercept.begin(); // 本物を読み込む前の口を覚え、読み込みが張るタイマーを数える
  window.happyDOM.setURL(`https://live.nicovideo.jp${pathname}`);
  delete window.__NLS_PAGE_INTERCEPT__;
  streams = new Map();
  content = { liveId: contentLiveId, viewers: new Map(), joins: new Map(), userEntries: new Map(), users: new Map() };
  window.fetch = vi.fn(async (input) => {
    const url = String(input);
    const body = new ReadableStream({
      start(controller) {
        streams.set(url, controller);
      }
    });
    return new Response(body, { status: 200, headers: { 'content-type': contentTypeOf(url) } });
  });
  window.addEventListener('message', onMessage);
  vi.resetModules();
  await intercept.load(() => import('./page-intercept-entry.js'));
}

/** プレイヤーが通信を始める(本物と同じく page-intercept が包んだ fetch を通る)。本文はまだ届かない。 */
async function playerStartsFetch(url) {
  const res = await window.fetch(url);
  void res.arrayBuffer().catch(() => {}); // プレイヤー側の読み手
  await wait(20);
}
/** 本文の続きが届く(流れの 1 行、またはバイナリ)。 */
async function arrives(url, body) {
  streams.get(url)?.enqueue(typeof body === 'string' ? enc(body) : body);
  await wait(20);
}
async function ends(url) {
  streams.get(url)?.close();
  await wait(20);
}
async function contentSwitchesChProgramTo(lv) {
  const token = document.documentElement.getAttribute(NLS_AUTH_TOKEN_ATTR);
  window.postMessage(chProgramSwitchMessage(CH, lv, token), '*');
  content.liveId = lv;
  await wait(20);
}

afterEach(async () => {
  // 届いている途中で止めた本文を閉じ、読み手の続きを片付けの前に終わらせる。
  for (const c of streams.values()) {
    try {
      c.close();
    } catch {
      /* もう閉じている */
    }
  }
  await intercept.end();
  window.removeEventListener('message', onMessage);
  delete window.__NLS_PAGE_INTERCEPT__;
});

describe('page-intercept: fetch の本文を JSON・文字として読む分も、始めたときの番組でなくなっていたら送らない', () => {
  it('流れ(ndjson): A で始めた通信に移ったあと届いた A の数・入室・番号と userId は B のものにならない(B の通信は今までどおり)', async () => {
    await loadInterceptAt(`/watch/${LV_A}`, LV_A);
    await playerStartsFetch(STREAM_A);

    history.pushState({}, '', `/watch/${LV_B}`); // 「次の放送」
    await arrives(STREAM_A, statsLine(A_STATS_LATE)); // まだ閉じていない A の流れ
    await arrives(STREAM_A, joinLine('22222222', 'Aの枠の人'));
    await arrives(STREAM_A, chatLine(11, 33333333, 'Aの枠の遅れて届いたコメント'));
    await playerStartsFetch(STREAM_B);
    await arrives(STREAM_B, statsLine(B_STATS));
    await arrives(STREAM_B, joinLine('44444444', 'Bの枠の人'));
    await arrives(STREAM_B, chatLine(1, 55555555, 'Bの枠のコメント'));
    await wait(200); // 番号と userId は 150ms ごとにまとめて送る

    expect(viewersOf(LV_B)).toEqual([B_STATS.viewers]);
    expect(joinsOf(LV_B)).toEqual(['44444444']);
    expect(userEntriesOf(LV_B)).toEqual(['1:55555555']);
    expect(viewersOf(LV_A)).toEqual([]);
  });

  it('member.json(text/plain): A で始めた読みが移ったあとに届き終えても、A の人を B の入室・学習に送らない', async () => {
    await loadInterceptAt(`/watch/${LV_A}`, LV_A);
    await playerStartsFetch(memberJson(LV_A));
    history.pushState({}, '', `/watch/${LV_B}`);
    await arrives(memberJson(LV_A), memberBody(66666666, 'Aの枠の人'));
    await ends(memberJson(LV_A));
    await wait(200);

    expect(joinsOf(LV_B)).toEqual([]);
    expect(usersOf(LV_B)).toEqual([]);
  });

  it('JSON の応答: A で始めた読みが移ったあとに届き終えても、本文の番号と userId を B の番号として送らない', async () => {
    await loadInterceptAt(`/watch/${LV_A}`, LV_A);
    await playerStartsFetch(JSON_API_A);
    history.pushState({}, '', `/watch/${LV_B}`);
    await arrives(JSON_API_A, chatLine(12, 77777777, 'Aの枠のコメント'));
    await ends(JSON_API_A);
    await wait(200);

    expect(userEntriesOf(LV_B)).toEqual([]);
  });

  it('ch のタブ: 次の枠へ替わった知らせのあとに、前の枠で始めた流れに届いた数は次の枠の数にならない', async () => {
    await loadInterceptAt(`/watch/${CH}`, LV_A);
    await playerStartsFetch(STREAM_A);
    await contentSwitchesChProgramTo(LV_B);
    await arrives(STREAM_A, statsLine(A_STATS_LATE));
    await wait(20);

    expect(viewersOf(LV_B)).toEqual([]);
  });

  it('B に移っている間も A の流れの区切りは崩さず、戻る(popstate)で A へ戻ったあとに届いた A のコメントは A のものとして送る', async () => {
    await loadInterceptAt(`/watch/${LV_A}`, LV_A);
    await playerStartsFetch(SEG_A);
    history.pushState({}, '', `/watch/${LV_B}`);
    const late = segmentBytes([{ id: 'msgA11', no: 11, userId: 22222222, content: 'Aの枠の遅れて届いたコメント', vpos: 1100 }]);
    const back = segmentBytes([{ id: 'msgA12', no: 12, userId: 33333333, content: 'Aへ戻ったあとのコメント', vpos: 1200 }]);
    const half = Math.floor(back.length / 2);
    const whileOnB = new Uint8Array([...late, ...back.slice(0, half)]); // 次の 1 件の前半まで B にいる間に届く
    await arrives(SEG_A, whileOnB);
    await wait(200);
    expect(userEntriesOf(LV_B)).toEqual([]);

    window.happyDOM.setURL(`https://live.nicovideo.jp/watch/${LV_A}`); // ブラウザの「戻る」
    window.dispatchEvent(new PopStateEvent('popstate'));
    await wait(20);
    await arrives(SEG_A, back.slice(half));
    await wait(200);
    expect(userEntriesOf(LV_A)).toEqual(['12:33333333']);
  });

  it('同じ番組の中で URL だけ書き換わっても(?ref=top)、流れの数・入室・番号と userId と member.json は今までどおり送る', async () => {
    await loadInterceptAt(`/watch/${LV_A}`, LV_A);
    await playerStartsFetch(STREAM_A);
    await playerStartsFetch(memberJson(LV_A));
    history.replaceState({}, '', `/watch/${LV_A}?ref=top`);
    await arrives(STREAM_A, statsLine(A_STATS_LATE));
    await arrives(STREAM_A, joinLine('22222222', 'Aの枠の人'));
    await arrives(STREAM_A, chatLine(11, 33333333, 'Aの枠のコメント'));
    await arrives(memberJson(LV_A), memberBody(66666666, 'Aの枠の人'));
    await ends(memberJson(LV_A));
    await wait(200);

    expect(viewersOf(LV_A)).toEqual([A_STATS_LATE.viewers]);
    expect(joinsOf(LV_A)).toEqual(['22222222', '66666666']);
    expect(userEntriesOf(LV_A)).toEqual(['11:33333333']);
    expect(usersOf(LV_A)).toContain('66666666');
  });
});
