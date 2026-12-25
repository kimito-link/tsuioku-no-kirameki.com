/** @vitest-environment happy-dom */
// 同じタブのまま(ページを読み直さずに)ニコ生の別の番組へ移ったとき(「次の放送」・関連番組のリンク・戻る/進む)、
//   移った先の番組のコメントを、前の番組のコメントの「再送」とみなして捨てない。
//   page-intercept の NDGR 重複よけ(applyNdgrDedupe)は「番組 + 番号 + 人 + 本文」で見分ける。
//   番組は読み込んだときのページのまま替わらなかったので、同じ常連が次の枠でも同じ番号で「わこつ」を打つと、
//   移った先(B)のそのコメントは前の番組(A)の再送として落ち、content へ届かなかった。
//   ・今のニコ生のコメント一覧の行には番号の欄が無い(nicoliveDom.js の「既知のドリフト」)ので、画面から読む経路では拾えない。
//   ・過去ログの取り込みは移った直後に一度掘るだけで、そのあとに来たコメントは掘り直さない。
//   → B の記録からそのコメント(と、通信にしか無い userId・vpos)が抜けたままになる。
//   本物の page-intercept-entry.js を読み込み、プレイヤーが受ける NDGR の通信(protobuf)と SPA の移動を再現する。
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pageInterceptHarness } from '../../tests/helpers/pageInterceptHarness.js';
import { cleanNdgrChatRows } from '../lib/cleanNdgrChatRows.js';
import { mergeNewComments } from '../lib/commentRecord.js';
import { extractCommentsFromNode } from '../lib/nicoliveDom.js';

const LV_A = 'lv345678901';
const LV_B = 'lv345678999';
// プレイヤーがコメントを受ける segment の URL の形(src/lib/ndgrDecode.test.js の実測と同じ形)
const SEG_A = 'https://mpn.live.nicovideo.jp/data/segment/v4/BByZ7HR-QFxOQitHk_LXFubmHl1gw-I70n-50bzaIGgTCZL8a-lBHw-0Hk_DmTe9dcleLFIY8cV_mlQ25rNz';
const SEG_B = 'https://mpn.live.nicovideo.jp/data/segment/v4/BBxXCuX6CNQfVSwiiHiE8c3wjyjF4zSzRW_H0QTUIESpGaRPYGYQ_NEftkZR4K8VL-qKN0lmfKJ3wCQO_bdi';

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

/** Chat: content(1) name(2) vpos(3) account_status(4) raw_user_id(5) no(8) を、ChunkedMessage{ meta(1), message{ chat(1) }(2) } に包む。 */
function chatFrame({ id, no, userId, content, vpos, name = 'りんく' }) {
  const chat = [...st(1, content), ...st(2, name), ...vf(3, vpos), ...vf(4, 0), ...vf(5, userId), ...vf(8, no)];
  const meta = [...st(1, id), ...ld(2, vf(1, 1_766_500_000))];
  return frame([...ld(1, meta), ...ld(2, ld(1, chat))]);
}

/** 同じ常連(raw_user_id 12345678)が、どちらの枠でも 7 番目に「わこつ」。 */
const REGULAR = 12345678;
const WAKOTSU_A = { id: 'msgA7', no: 7, userId: REGULAR, content: 'わこつ', vpos: 1500 };
const WAKOTSU_B = { id: 'msgB7', no: 7, userId: REGULAR, content: 'わこつ', vpos: 2100 };

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** @type {Map<string, number[]>} */
let segmentBodies = new Map();
/** @type {Array<{ commentNo: string, text: string, userId: string|null, vpos?: number|null }>} */
let posted = [];
/** @param {MessageEvent} e */
const onMessage = (e) => {
  if (e.data?.type === 'NLS_INTERCEPT_CHAT_ROWS') posted.push(...e.data.rows);
};

// 読み込んだ page-intercept が張るタイマー・包む口・受け手を、試験ごとに片付ける(tests/helpers/pageInterceptHarness.js)。
const intercept = pageInterceptHarness();

async function loadInterceptAt(pathname) {
  intercept.begin(); // 本物を読み込む前の口を覚え、読み込みが張るタイマーを数える
  window.happyDOM.setURL(`https://live.nicovideo.jp${pathname}`);
  delete window.__NLS_PAGE_INTERCEPT__;
  posted = [];
  segmentBodies = new Map();
  window.fetch = vi.fn(async (input) => {
    const body = segmentBodies.get(String(input)) || [];
    return new Response(new Uint8Array(body), { status: 200, headers: { 'content-type': 'application/x-protobuf' } });
  });
  window.addEventListener('message', onMessage);
  vi.resetModules();
  await intercept.load(() => import('./page-intercept-entry.js'));
}

/** プレイヤーが segment を受ける(本物と同じく、page-intercept が包んだ fetch を通る)。 */
async function playerReceives(seg, chats) {
  segmentBodies.set(seg, chats.flatMap(chatFrame));
  const res = await window.fetch(seg);
  await res.arrayBuffer();
  await wait(150); // 80ms ごとにまとめて content へ送る
}

afterEach(async () => {
  await intercept.end();
  window.removeEventListener('message', onMessage);
  delete window.__NLS_PAGE_INTERCEPT__;
});

describe('page-intercept: 同じタブで別の番組へ移ったら、NDGR の重複よけも移った先の番組で見分ける', () => {
  it('A → B へページ内で移ったあと、A と同じ番号・同じ人・同じ本文の B のコメントを content へ送る(userId・vpos つき)', async () => {
    await loadInterceptAt(`/watch/${LV_A}`);
    await playerReceives(SEG_A, [WAKOTSU_A]);
    expect(posted.map((r) => r.text)).toEqual(['わこつ']);

    history.pushState({}, '', `/watch/${LV_B}`); // 「次の放送」
    posted = [];
    await playerReceives(SEG_B, [WAKOTSU_B]);
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({ commentNo: '7', text: 'わこつ', userId: String(REGULAR), vpos: 2100 });

    // content-entry.js の NLS_INTERCEPT_CHAT_ROWS と同じ流れ(cleanNdgrChatRows → 保存)で、B の記録に残る
    const saved = mergeNewComments(LV_B, [], cleanNdgrChatRows(posted)).next;
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ liveId: LV_B, commentNo: '7', userId: String(REGULAR), vpos: 2100 });
  });

  it('画面から読む経路では取り戻せない: 今のニコ生の行(番号の欄が無い)からはコメントを読まない', () => {
    // nicoliveDom.js parseNicoLiveTableRow の「既知のドリフト・2026-06-17 実DOM確証」の行の形
    const grid = document.createElement('div');
    grid.setAttribute('role', 'grid');
    grid.innerHTML =
      '<div class="table-row" role="row" data-comment-type="normal"><span><div class="content-area">' +
      '<span class="comment-text">わこつ</span></div></span></div>';
    expect(extractCommentsFromNode(grid)).toEqual([]);
  });

  it('戻る(popstate)で A へ戻ったあとも、A のコメントは A の番組で見分ける(B のコメントと取り違えない)', async () => {
    await loadInterceptAt(`/watch/${LV_A}`);
    history.pushState({}, '', `/watch/${LV_B}`);
    await playerReceives(SEG_B, [WAKOTSU_B]);
    expect(posted.map((r) => r.vpos)).toEqual([2100]);

    window.happyDOM.setURL(`https://live.nicovideo.jp/watch/${LV_A}`); // ブラウザの「戻る」
    window.dispatchEvent(new PopStateEvent('popstate'));
    posted = [];
    await playerReceives(SEG_A, [WAKOTSU_A]);
    expect(posted.map((r) => r.vpos)).toEqual([1500]);
  });

  it('同じ番組の中の再送(つなぎ直し・過去ログの重なり)は今までどおり 1 回だけ送る', async () => {
    await loadInterceptAt(`/watch/${LV_A}`);
    await playerReceives(SEG_A, [WAKOTSU_A]);
    history.replaceState({}, '', `/watch/${LV_A}?ref=top`); // 同じ番組の URL の書き換え
    await playerReceives(SEG_A, [WAKOTSU_A]);
    expect(posted).toHaveLength(1);

    history.pushState({}, '', `/watch/${LV_B}`);
    posted = [];
    await playerReceives(SEG_B, [WAKOTSU_B]);
    await playerReceives(SEG_B, [WAKOTSU_B]);
    expect(posted).toHaveLength(1);
  });
});
