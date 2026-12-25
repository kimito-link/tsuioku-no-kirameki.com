/** @vitest-environment happy-dom */
// 同じタブのまま(ページを読み直さずに)ニコ生の別の番組へ移ったとき(「次の放送」・関連番組のリンク・戻る/進む)、
//   移る前の番組(A)の通信がまだ届いている途中だと、その残りのコメントを移った先の番組(B)の記録に書いていた。
//   ・page-intercept が content へ送るコメントの行には番組が付いていない。
//   ・content-entry.js は受け取ったときの番組を行に焼き込む(schedulePersistNdgrChatRows の capturedLid)。
//     番組は page-intercept の NLS_SPA_NAVIGATION を受けた時点で B に替わる(syncLiveIdFromLocation)。
//   → 移ったあとに届いた A の残り(コメントの流れの続き・過去ログの束・80ms ごとのまとめ送りに残っていた分)が
//     B の行として保存され、B の件数・会場・読み上げに A のコメントが混ざる。
//   本物の page-intercept-entry.js を読み込み、プレイヤーが受ける NDGR の通信(protobuf)を
//   届いている途中で止めたまま SPA の移動を挟んで再現する。
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pageInterceptHarness } from '../../tests/helpers/pageInterceptHarness.js';
import { cleanNdgrChatRows } from '../lib/cleanNdgrChatRows.js';
import { mergeNewComments } from '../lib/commentRecord.js';

const LV_A = 'lv345678901';
const LV_B = 'lv345678999';
// プレイヤーがコメントを受ける segment / 過去ログ(backward)の URL の形(src/lib/ndgrDecode.test.js の実測と同じ形)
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
/** segment の応答: 長さ区切りの ChunkedMessage の列。 */
const segmentBytes = (chats) => new Uint8Array(chats.flatMap((c) => frame(chunkedChat(c))));
/** 過去ログ(backward)の応答: 全体で 1 つの PackedSegment{ messages(1) }。 */
const backwardBytes = (chats) => new Uint8Array(chats.flatMap((c) => ld(1, chunkedChat(c))));

const A_BEFORE = { id: 'msgA10', no: 10, userId: 11111111, content: 'Aの枠のコメント', vpos: 1000 };
const A_LATE = { id: 'msgA11', no: 11, userId: 22222222, content: 'Aの枠の遅れて届いたコメント', vpos: 1100 };
const A_PAST = { id: 'msgA3', no: 3, userId: 33333333, content: 'Aの枠の過去ログ', vpos: 300 };
const B_FIRST = { id: 'msgB1', no: 1, userId: 44444444, content: 'Bの枠のコメント', vpos: 200 };

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** @type {Map<string, ReadableStreamDefaultController<Uint8Array>>} */
let streams = new Map();
/**
 * content-entry.js の流れの模型: NLS_SPA_NAVIGATION で番組を替え(syncLiveIdFromLocation・待っている行は捨てる)、
 * NLS_INTERCEPT_CHAT_ROWS は受け取ったときの番組を焼き込んで(capturedLid)その番組の記録へ保存する。
 * @type {{ liveId: string, stored: Map<string, any[]> }}
 */
let content = { liveId: '', stored: new Map() };
/** @param {MessageEvent} e */
const onMessage = (e) => {
  const d = e.data;
  if (d?.type === 'NLS_SPA_NAVIGATION') {
    const m = String(d.url || '').match(/\/watch\/(lv\d+)/);
    if (m) content.liveId = m[1];
    return;
  }
  if (d?.type !== 'NLS_INTERCEPT_CHAT_ROWS') return;
  const lv = content.liveId;
  const stamped = cleanNdgrChatRows(d.rows).map((r) => ({ ...r, capturedLid: lv }));
  const rows = stamped.filter((r) => !r.capturedLid || r.capturedLid === lv); // flushNdgrChatRowsBatch の lv-identity 検証
  content.stored.set(lv, mergeNewComments(lv, content.stored.get(lv) || [], rows).next);
};
const storedTexts = (lv) => (content.stored.get(lv) || []).map((r) => r.text);

// 読み込んだ page-intercept が張るタイマー・包む口・受け手を、試験ごとに片付ける(tests/helpers/pageInterceptHarness.js)。
const intercept = pageInterceptHarness();

async function loadInterceptAt(pathname) {
  intercept.begin(); // 本物を読み込む前の口を覚え、読み込みが張るタイマーを数える
  window.happyDOM.setURL(`https://live.nicovideo.jp${pathname}`);
  delete window.__NLS_PAGE_INTERCEPT__;
  streams = new Map();
  content = { liveId: pathname.match(/(lv\d+)/)?.[1] || '', stored: new Map() };
  window.fetch = vi.fn(async (input) => {
    const url = String(input);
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

/** プレイヤーが通信を始める(本物と同じく page-intercept が包んだ fetch を通る)。本文はまだ届かない。 */
async function playerStartsFetch(url) {
  const res = await window.fetch(url);
  void res.arrayBuffer().catch(() => {}); // プレイヤー側の読み手
  await wait(20);
}
/** 通信の続きが届く。 */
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

describe('page-intercept: 移る前の番組の通信の残りを、移った先の番組のコメントとして送らない', () => {
  it('A のコメントの流れが届いている途中で B へ移ると、そのあとに届いた A の残りは B の記録に入らない(B のコメントは今までどおり入る)', async () => {
    await loadInterceptAt(`/watch/${LV_A}`);
    await playerStartsFetch(SEG_A);
    await arrives(SEG_A, segmentBytes([A_BEFORE]));
    await wait(150); // 80ms ごとにまとめて content へ送る
    expect(storedTexts(LV_A)).toEqual([A_BEFORE.content]);

    history.pushState({}, '', `/watch/${LV_B}`); // 「次の放送」
    await arrives(SEG_A, segmentBytes([A_LATE])); // A の segment の続き(まだ閉じていない)
    await playerStartsFetch(SEG_B);
    await arrives(SEG_B, segmentBytes([B_FIRST]));
    await wait(150);

    expect(storedTexts(LV_B)).toEqual([B_FIRST.content]);
    expect(storedTexts(LV_B)).not.toContain(A_LATE.content);
    expect(storedTexts(LV_A)).toEqual([A_BEFORE.content]);
  });

  it('A の過去ログ(backward)の束が移ったあとに届き終えても、B の記録に入らない', async () => {
    await loadInterceptAt(`/watch/${LV_A}`);
    await playerStartsFetch(BACKWARD_A);
    await arrives(BACKWARD_A, backwardBytes([A_PAST]));

    history.pushState({}, '', `/watch/${LV_B}`);
    await ends(BACKWARD_A); // 束は届き終えてからまとめて読む
    await wait(150);

    expect(storedTexts(LV_B)).toEqual([]);
  });

  it('A のコメントがまとめ送り(80ms)を待っている間に B へ移っても、B の記録に入らない', async () => {
    await loadInterceptAt(`/watch/${LV_A}`);
    await playerStartsFetch(SEG_A);
    await arrives(SEG_A, segmentBytes([A_BEFORE])); // まだ content へ送っていない
    history.pushState({}, '', `/watch/${LV_B}`);
    await wait(150);

    expect(storedTexts(LV_B)).toEqual([]);
  });

  it('戻る(popstate)で A へ戻ったあとに届いた B の残りも、A の記録に入らない', async () => {
    await loadInterceptAt(`/watch/${LV_A}`);
    history.pushState({}, '', `/watch/${LV_B}`);
    await playerStartsFetch(SEG_B);
    await arrives(SEG_B, segmentBytes([B_FIRST]));
    await wait(150);
    expect(storedTexts(LV_B)).toEqual([B_FIRST.content]);

    window.happyDOM.setURL(`https://live.nicovideo.jp/watch/${LV_A}`); // ブラウザの「戻る」
    window.dispatchEvent(new PopStateEvent('popstate'));
    await arrives(SEG_B, segmentBytes([{ ...B_FIRST, id: 'msgB2', no: 2, content: 'Bの枠の遅れて届いたコメント' }]));
    await wait(150);
    expect(storedTexts(LV_A)).toEqual([]);
  });

  it('同じ番組の中で URL だけ書き換わっても(?ref=top)、届いている途中のコメントは今までどおり送る', async () => {
    await loadInterceptAt(`/watch/${LV_A}`);
    await playerStartsFetch(SEG_A);
    await arrives(SEG_A, segmentBytes([A_BEFORE]));
    history.replaceState({}, '', `/watch/${LV_A}?ref=top`);
    await arrives(SEG_A, segmentBytes([A_LATE]));
    await wait(150);
    expect(storedTexts(LV_A)).toEqual([A_BEFORE.content, A_LATE.content]);
  });
});
