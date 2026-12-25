/** @vitest-environment happy-dom */
// 同じタブのまま番組を渡り歩く長い視聴(24 時間の枠の連続・「次の放送」を何度も押す)で、page-intercept の
//   NDGR 重複よけが離れた番組の分(本文入りの印、1 番組最大 16384 件)をタブを閉じるまで抱え続けないこと。
//   以前は番組ごとの bucket を一度も捨てず、50 番組で数十 MB〜百 MB を超えて残っていた(ページの MAIN world)。
//   本物の page-intercept-entry.js を読み込み、プレイヤーが受ける NDGR の通信(protobuf)と SPA の移動を再現する。
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pageInterceptHarness } from '../../tests/helpers/pageInterceptHarness.js';
import { NDGR_DEDUPE_LIVES_MAX } from '../lib/ndgrMessageDedupe.js';

// 公開の型(n-air-app/nicolive-comment-protobuf)どおりの最小の模型(pageInterceptNdgrDedupeLiveSwitch.test.js と同じ形)。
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

/** 匿名(184)の Chat: content(1) vpos(3) account_status(4) hashed_user_id(6) no(8)。 */
function chatFrame({ id, no, hashed, content }) {
  const chat = [...st(1, content), ...vf(3, no * 10), ...vf(4, 0), ...st(6, hashed), ...vf(8, no)];
  const meta = [...st(1, id), ...ld(2, vf(1, 1_766_500_000))];
  return frame([...ld(1, meta), ...ld(2, ld(1, chat))]);
}

const PROGRAMS = 50;
const CHATS_PER_PROGRAM = 20;
const lvOf = (p) => `lv${450000000 + p}`;
const segOf = (p) => `https://mpn.live.nicovideo.jp/data/segment/v4/LONGSESSION${p}`;
/** @param {number} p */
function chatsOf(p) {
  const out = [];
  for (let i = 1; i <= CHATS_PER_PROGRAM; i += 1) {
    out.push({ id: `m${p}_${i}`, no: i, hashed: `a:p${p}viewer${String(i).padStart(8, '0')}`, content: `${i}コメ目 わこつ` });
  }
  return out;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** @type {Map<string, number[]>} */
let segmentBodies = new Map();
/** @type {Array<{ commentNo: string, text: string }>} */
let posted = [];
/** @param {MessageEvent} e */
const onMessage = (e) => {
  if (e.data?.type === 'NLS_INTERCEPT_CHAT_ROWS') posted.push(...e.data.rows);
};
const intercept = pageInterceptHarness();

async function loadInterceptAt(pathname) {
  intercept.begin();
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

/** プレイヤーが segment を受ける(page-intercept が包んだ fetch を通る)。 */
async function playerReceives(p) {
  segmentBodies.set(segOf(p), chatsOf(p).flatMap(chatFrame));
  const res = await window.fetch(segOf(p));
  await res.arrayBuffer();
  await wait(100); // 80ms ごとにまとめて content へ送る(移る前に送り終える)
}

/** <html> の診断 data-nls-ndgr-dedupe の b=(覚えている番組の数)・bc=(作った数)。 */
function dedupeDiag() {
  const raw = String(document.documentElement.getAttribute('data-nls-ndgr-dedupe') || '');
  const num = (k) => Number((raw.match(new RegExp(`(?:^| )${k}=(\\d+)`)) || [])[1]);
  return { buckets: num('b'), created: num('bc') };
}

afterEach(async () => {
  await intercept.end();
  window.removeEventListener('message', onMessage);
  delete window.__NLS_PAGE_INTERCEPT__;
});

describe('page-intercept: 同じタブで番組を渡り歩いても、NDGR 重複よけが覚えておく番組は直近の数つまで', () => {
  it(`${PROGRAMS} 番組を渡り歩くと、覚えている番組は ${NDGR_DEDUPE_LIVES_MAX} つまで(各番組のコメントはそれぞれ 1 回ずつ送る)`, async () => {
    await loadInterceptAt(`/watch/${lvOf(0)}`);
    await playerReceives(0);
    for (let p = 1; p < PROGRAMS; p += 1) {
      history.pushState({}, '', `/watch/${lvOf(p)}`); // 「次の放送」
      await playerReceives(p);
    }
    expect(posted).toHaveLength(PROGRAMS * CHATS_PER_PROGRAM);
    const diag = dedupeDiag();
    expect(diag.created).toBe(PROGRAMS);
    expect(diag.buckets).toBe(NDGR_DEDUPE_LIVES_MAX);
  });

  it('今の番組と、戻る/進むで行き来する直前の番組の再送(つなぎ直し・過去ログの重なり)は今までどおり落とす', async () => {
    await loadInterceptAt(`/watch/${lvOf(0)}`);
    for (let p = 0; p < 10; p += 1) {
      if (p) history.pushState({}, '', `/watch/${lvOf(p)}`);
      await playerReceives(p);
    }
    posted = [];
    await playerReceives(9); // 今の番組の再送
    window.happyDOM.setURL(`https://live.nicovideo.jp/watch/${lvOf(8)}`); // ブラウザの「戻る」
    window.dispatchEvent(new PopStateEvent('popstate'));
    await playerReceives(8); // 直前の番組の再送
    window.happyDOM.setURL(`https://live.nicovideo.jp/watch/${lvOf(9)}`); // 「進む」
    window.dispatchEvent(new PopStateEvent('popstate'));
    await playerReceives(9);
    expect(posted).toEqual([]);
    expect(dedupeDiag().buckets).toBeLessThanOrEqual(NDGR_DEDUPE_LIVES_MAX);
  });
});
