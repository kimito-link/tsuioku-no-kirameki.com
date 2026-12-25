/** @vitest-environment happy-dom */
// チャンネル放送(watch/ch…)のタブを開いたまま次の番組(枠)が始まると、URL は watch/ch… のまま替わらない。
//   content は見回り(content-entry.js の maybeSwitchChProgramOnPatrol・src/lib/chStorageLiveId.js の program_change)で
//   新しい lv… へ記録先を替えるが、page-intercept は番組を URL から取る(extractLiveIdFromHref(location.pathname))ので、
//   URL で移ったとき用の片付け(#1997・#2000・#2002)が働かない:
//   ・前の番組(A)で観測した NDGR view の入口が候補に残る。B の入口が本文ゼロで死亡判定されると(始まったばかりの枠など)、
//     過去ログの取り込み(runNdgrBackfillOnce の pickNdgrViewBase)が次の候補の A を掘り、A のコメントを B の記録に書く。
//     B の入口を観測する前に取り込みが走れば、最初から A を掘る。
//   ・替わる前に始まった A の通信の残り・まとめ送り(80ms)に残っていた A の行が、B の行として保存される。
//   ・重複よけが ch… のまま替わらず、B の枠で同じ人が同じ番号で同じ本文を打つと A の再送として落ちる。
//   本物の page-intercept-entry.js を読み込み、プレイヤーの NDGR の通信(protobuf)と content の知らせを再現する。
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pageInterceptHarness } from '../../tests/helpers/pageInterceptHarness.js';
import { cleanNdgrChatRows } from '../lib/cleanNdgrChatRows.js';
import { mergeNewComments } from '../lib/commentRecord.js';
import { chProgramSwitchMessage, parseNdgrViewBaseCandidates, pickNdgrViewBase } from '../lib/ndgrViewBasePick.js';
import { NLS_AUTH_TOKEN_ATTR } from '../lib/nlsInterceptAuth.js';

const CH = 'ch2526361';
const LV_A = 'lv345678901';
const LV_B = 'lv345678999';
// 実測の view・segment・backward の形(src/lib/ndgrViewBasePick.test.js・src/lib/ndgrDecode.test.js と同じ形)
const VIEW_A = 'https://mpn.live.nicovideo.jp/api/view/v4/BBwT4YFPs06aJyEDRvdCE676NwU7t1pHnpVXSdf3BGluBR8';
const VIEW_B = 'https://mpn.live.nicovideo.jp/api/view/v4/BBwq81I68bqhMZORatZtYidps85ZuZGqWW5Ac1t-EpFaXSMAudi1Rx4VFPuLNiG7tw';
const SEG_A = 'https://mpn.live.nicovideo.jp/data/segment/v4/BByZ7HR-QFxOQitHk_LXFubmHl1gw-I70n-50bzaIGgTCZL8a-lBHw-0Hk_DmTe9dcleLFIY8cV_mlQ25rNz';
const SEG_B = 'https://mpn.live.nicovideo.jp/data/segment/v4/BBxXCuX6CNQfVSwiiHiE8c3wjyjF4zSzRW_H0QTUIESpGaRPYGYQ_NEftkZR4K8VL-qKN0lmfKJ3wCQO_bdi';
const BACKWARD_A = 'https://mpn.live.nicovideo.jp/data/backward/v4/BBzTuxpLFBhTUT0kLQ4AFPJfYqHJmxfn8KmOAXyJsXxEBPCfRpVXwS5sAQ';

// 公開の型(n-air-app/nicolive-comment-protobuf)どおりの最小の模型。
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

/** ChunkedMessage{ meta(1){ id(1) at(2) }, message{ chat(1) }(2) }。Chat: content(1) name(2) vpos(3) account_status(4) raw_user_id(5) no(8)。 */
function chunkedChat({ id, no, userId, content, vpos, name = 'りんく' }) {
  const chat = [...st(1, content), ...st(2, name), ...vf(3, vpos), ...vf(4, 0), ...vf(5, userId), ...vf(8, no)];
  const meta = [...st(1, id), ...ld(2, vf(1, 1_766_500_000))];
  return [...ld(1, meta), ...ld(2, ld(1, chat))];
}
const segmentBytes = (chats) => new Uint8Array(chats.flatMap((c) => frame(chunkedChat(c))));
const backwardBytes = (chats) => new Uint8Array(chats.flatMap((c) => ld(1, chunkedChat(c))));

const A_BEFORE = { id: 'msgA10', no: 10, userId: 11111111, content: 'Aの枠のコメント', vpos: 1000 };
const A_LATE = { id: 'msgA11', no: 11, userId: 22222222, content: 'Aの枠の遅れて届いたコメント', vpos: 1100 };
const A_PAST = { id: 'msgA3', no: 3, userId: 33333333, content: 'Aの枠の過去ログ', vpos: 300 };
const A_WAKOTSU = { id: 'msgA1', no: 1, userId: 55555555, content: 'わこつ', vpos: 100 };
const B_FIRST = { id: 'msgB1', no: 1, userId: 44444444, content: 'Bの枠のコメント', vpos: 200 };
const B_WAKOTSU = { id: 'msgB1w', no: 1, userId: 55555555, content: 'わこつ', vpos: 120 };

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** @type {Map<string, ReadableStreamDefaultController<Uint8Array>>} */
let streams = new Map();
/**
 * content-entry.js の流れの模型: ch のタブでも記録先は番組(lv…)。NLS_INTERCEPT_CHAT_ROWS は受け取ったときの番組を
 * 焼き込んで(capturedLid)その番組の記録へ保存する。
 * @type {{ liveId: string, stored: Map<string, any[]> }}
 */
let content = { liveId: '', stored: new Map() };
/** @param {MessageEvent} e */
const onMessage = (e) => {
  const d = e.data;
  if (d?.type !== 'NLS_INTERCEPT_CHAT_ROWS') return;
  const lv = content.liveId;
  const rows = cleanNdgrChatRows(d.rows).map((r) => ({ ...r, capturedLid: lv }));
  content.stored.set(lv, mergeNewComments(lv, content.stored.get(lv) || [], rows).next);
};
const storedTexts = (lv) => (content.stored.get(lv) || []).map((r) => r.text);

/** content の見回りが「同じ ch の URL のまま番組が B に替わった」と決めたとき(maybeSwitchChProgramOnPatrol)。 */
async function contentSwitchesProgramTo(lv) {
  const token = document.documentElement.getAttribute(NLS_AUTH_TOKEN_ATTR);
  window.postMessage(chProgramSwitchMessage(CH, lv, token), '*');
  content.liveId = lv; // syncLiveIdFromLocation: 以後に受け取った行は B の記録へ
  await wait(20);
}

function candidatesFromPage() {
  const root = document.documentElement;
  return parseNdgrViewBaseCandidates(
    root.getAttribute('data-nls-ndgr-view-uri-recent'),
    root.getAttribute('data-nls-ndgr-view-uri')
  );
}

// 読み込んだ page-intercept が張るタイマー・包む口・受け手を、試験ごとに片付ける(tests/helpers/pageInterceptHarness.js)。
const intercept = pageInterceptHarness();

async function loadInterceptOnChTab() {
  intercept.begin(); // 本物を読み込む前の口を覚え、読み込みが張るタイマーを数える
  window.happyDOM.setURL(`https://live.nicovideo.jp/watch/${CH}`);
  delete window.__NLS_PAGE_INTERCEPT__;
  for (const a of ['data-nls-ndgr-view-uri', 'data-nls-ndgr-view-uri-recent', 'data-nls-ndgr-view-uri-count']) {
    document.documentElement.removeAttribute(a);
  }
  streams = new Map();
  content = { liveId: LV_A, stored: new Map() }; // 開いたときの番組 A(content は lv… に書く)
  window.fetch = vi.fn(async (input) => {
    const url = String(input);
    if (/\/view\/v\d\//.test(url)) {
      return new Response(new Uint8Array(0), { status: 200, headers: { 'content-type': 'application/x-protobuf' } });
    }
    const body = new ReadableStream({
      start(controller) {
        streams.set(url, controller);
      }
    });
    return new Response(body, { status: 200, headers: { 'content-type': 'application/x-protobuf' } });
  });
  window.addEventListener('message', onMessage);
  vi.resetModules();
  await intercept.load(() => import('./page-intercept-entry.js'));
}

async function playerOpensView(base) {
  await window.fetch(`${base}?at=now`);
  await wait(10);
}
async function playerStartsFetch(url) {
  const res = await window.fetch(url);
  void res.arrayBuffer().catch(() => {});
  await wait(20);
}
async function arrives(url, bytes) {
  streams.get(url)?.enqueue(bytes);
  await wait(20);
}
async function ends(url) {
  streams.get(url)?.close();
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

describe('page-intercept: ch のタブで同じ URL のまま次の番組へ替わったら、前の番組の入口・通信の残りを次の番組に使わない', () => {
  it('A の view の入口は、B に替わった知らせで候補から消える。B の入口が死亡判定されても A へ移らない', async () => {
    await loadInterceptOnChTab();
    await playerOpensView(VIEW_A);
    expect(candidatesFromPage()).toEqual([VIEW_A]);

    await contentSwitchesProgramTo(LV_B);
    // B のプレイヤーが view を開く前に B の過去ログ取り込みが走っても、A の入口を掘らない
    expect(candidatesFromPage()).toEqual([]);
    expect(pickNdgrViewBase(candidatesFromPage(), new Set()).base).toBe('');

    await playerOpensView(VIEW_B);
    expect(candidatesFromPage()).toEqual([VIEW_B]);
    // B の入口が本文ゼロで死亡判定されても、次の候補として A を掘らない
    expect(pickNdgrViewBase(candidatesFromPage(), new Set([VIEW_B])).base).toBe(VIEW_B);
  });

  it('A のコメントの流れが届いている途中で B に替わると、そのあとに届いた A の残りは B の記録に入らない(B のコメントは入る)', async () => {
    await loadInterceptOnChTab();
    await playerStartsFetch(SEG_A);
    await arrives(SEG_A, segmentBytes([A_BEFORE]));
    await wait(150);
    expect(storedTexts(LV_A)).toEqual([A_BEFORE.content]);

    await contentSwitchesProgramTo(LV_B);
    await arrives(SEG_A, segmentBytes([A_LATE]));
    await playerStartsFetch(SEG_B);
    await arrives(SEG_B, segmentBytes([B_FIRST]));
    await wait(150);

    expect(storedTexts(LV_B)).toEqual([B_FIRST.content]);
    expect(storedTexts(LV_A)).toEqual([A_BEFORE.content]);
  });

  it('A の過去ログ(backward)の束が替わったあとに届き終えても、B の記録に入らない', async () => {
    await loadInterceptOnChTab();
    await playerStartsFetch(BACKWARD_A);
    await arrives(BACKWARD_A, backwardBytes([A_PAST]));
    await contentSwitchesProgramTo(LV_B);
    await ends(BACKWARD_A);
    await wait(150);
    expect(storedTexts(LV_B)).toEqual([]);
  });

  it('A のコメントがまとめ送り(80ms)を待っている間に B に替わっても、B の記録に入らない', async () => {
    await loadInterceptOnChTab();
    await playerStartsFetch(SEG_A);
    await arrives(SEG_A, segmentBytes([A_BEFORE]));
    await contentSwitchesProgramTo(LV_B);
    await wait(150);
    expect(storedTexts(LV_B)).toEqual([]);
  });

  it('B の枠で同じ人が同じ番号で同じ本文(わこつ)を打っても、A の再送として落とさない', async () => {
    await loadInterceptOnChTab();
    await playerStartsFetch(SEG_A);
    await arrives(SEG_A, segmentBytes([A_WAKOTSU]));
    await wait(150);
    await ends(SEG_A);
    expect(storedTexts(LV_A)).toEqual(['わこつ']);

    await contentSwitchesProgramTo(LV_B);
    await playerStartsFetch(SEG_B);
    await arrives(SEG_B, segmentBytes([B_WAKOTSU]));
    await wait(150);
    expect(storedTexts(LV_B)).toEqual(['わこつ']);
  });

  it('token の合わない知らせ(ほかのスクリプト)では入口を捨てない', async () => {
    await loadInterceptOnChTab();
    await playerOpensView(VIEW_A);
    window.postMessage(chProgramSwitchMessage(CH, LV_B, 'not-the-token'), '*');
    await wait(20);
    expect(candidatesFromPage()).toEqual([VIEW_A]);
  });

  it('知らせが無い間(同じ番組のまま)は、A の入口も届いている途中のコメントも今までどおり', async () => {
    await loadInterceptOnChTab();
    await playerOpensView(VIEW_A);
    await playerStartsFetch(SEG_A);
    await arrives(SEG_A, segmentBytes([A_BEFORE]));
    await arrives(SEG_A, segmentBytes([A_LATE]));
    await wait(150);
    expect(candidatesFromPage()).toEqual([VIEW_A]);
    expect(storedTexts(LV_A)).toEqual([A_BEFORE.content, A_LATE.content]);
  });
});

describe('content: 見回りで番組が替わったら page-intercept に知らせる(配線)', () => {
  it('maybeSwitchChProgramOnPatrol は program_change のとき、記録先を替える前に今の番組を知らせる', () => {
    const src = readFileSync(join(__dirname, 'content-entry.js'), 'utf8').replace(/\r\n/g, '\n');
    const start = src.indexOf('\nfunction maybeSwitchChProgramOnPatrol(');
    expect(start).toBeGreaterThan(-1);
    const body = src.slice(start, src.indexOf('\n}\n', start));
    const iPost = body.indexOf(
      "if (d.kind === 'program_change') window.postMessage(chProgramSwitchMessage(lid, d.storageId, readNlsPageToken()), '*');"
    );
    expect(iPost).toBeGreaterThan(-1);
    expect(iPost).toBeLessThan(body.indexOf("if (d.kind === 'program_change') syncLiveIdFromLocation();"));
  });
});
