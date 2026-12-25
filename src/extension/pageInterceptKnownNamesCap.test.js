/** @vitest-environment happy-dom */
// 同じタブのまま番組を渡り歩く長い視聴(24 時間の枠の連続・「次の放送」を何度も押す)で、page-intercept の
//   人 → 名前・アイコンの補助の表(knownNames・knownAvatars)がタブを閉じるまで増え続けないこと。
//   コメントした人・視聴者一覧に出た人を 1 人残らず覚え、捨てる口が無かった(50 番組で約 16 万人・数 MB、ページの MAIN world)。
//   content 側の同じ表(interceptedNicknames・interceptedAvatars)は MAP_LIMITS.interceptMax(5 万人)までなので、
//   page-intercept も同じ数まで。いちばん長く出てこない人から忘れ、今もコメントしている人は名前を忘れない。
//   本物の page-intercept-entry.js を読み込み、プレイヤーが受ける NDGR の通信(protobuf)・視聴者一覧(member.json)と
//   SPA の移動を再現する。名前・アイコンの無いコメント(JSON の chat)が届いたとき、表から名前・アイコンを補えるかで確かめる。
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pageInterceptHarness } from '../../tests/helpers/pageInterceptHarness.js';
import { MAP_LIMITS } from '../lib/timingConstants.js';

// 公開の型(n-air-app/nicolive-comment-protobuf)どおりの最小の模型(pageInterceptFetchJsonLiveSwitch.test.js と同じ形)。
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
/** 名前のある人の Chat: content(1) name(2) vpos(3) account_status(4) raw_user_id(5) no(8)。 */
function chatFrame({ id, no, userId, name }) {
  const chat = [...st(1, `${no}コメ目`), ...st(2, name), ...vf(3, no * 10), ...vf(4, 0), ...vf(5, userId), ...vf(8, no)];
  const meta = [...st(1, id), ...ld(2, vf(1, 1_766_500_000))];
  return frame([...ld(1, meta), ...ld(2, ld(1, chat))]);
}

const CAP = MAP_LIMITS.interceptMax;
const PER_PROGRAM = 4000;
// 最後の番組の途中で初めて 5 万人を超える数だけ渡り歩く(常連の最初の位置が、最後の番組の中で削られる側に入る)
const PROGRAMS = Math.ceil(CAP / PER_PROGRAM);
const EARLY = 900000001; // 最初の番組で 1 回だけ出てきた人
const REGULAR = 900000002; // どの番組でも最初にコメントする常連(最初の番組で 2 番目に覚えた人)
const lvOf = (p) => `lv${450000000 + p}`;
const segOf = (p) => `https://mpn.live.nicovideo.jp/data/segment/v4/KNOWNNAMES${p}`;
const memberOf = (p, k) => `https://live.nicovideo.jp/front/api/v2/watch/member.json?__retry=0&liveId=${lvOf(p)}&page=${k}`;
const streamOf = (p) => `https://mpn.live.nicovideo.jp/ndgr/${lvOf(p)}/stream`;
const uidOf = (p, i) => 100000000 + p * 10000 + i;
const nameOf = (uid) => `人${uid}`;
const iconOf = (uid) => `https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/${Math.floor(uid / 10000)}/${uid}.jpg`;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** @type {Map<string, { body: Uint8Array, type: string }>} */
let bodies = new Map();
/** @type {Map<string, { name?: string, av?: string }>} 番号つきで content へ送られた行(uid ごとの最後) */
let lastEntryByUid = new Map();
/** @param {MessageEvent} e */
const onMessage = (e) => {
  if (e.data?.type !== 'NLS_INTERCEPT_USERID') return;
  for (const x of e.data.entries || []) lastEntryByUid.set(String(x.uid || ''), { name: x.name, av: x.av });
};
const intercept = pageInterceptHarness();

async function loadInterceptAt(pathname) {
  intercept.begin();
  window.happyDOM.setURL(`https://live.nicovideo.jp${pathname}`);
  delete window.__NLS_PAGE_INTERCEPT__;
  lastEntryByUid = new Map();
  bodies = new Map();
  window.fetch = vi.fn(async (input) => {
    const b = bodies.get(String(input));
    return new Response(b?.body || new Uint8Array(0), { status: 200, headers: { 'content-type': b?.type || 'text/html' } });
  });
  window.addEventListener('message', onMessage);
  vi.resetModules();
  await intercept.load(() => import('./page-intercept-entry.js'));
}

/** プレイヤー・ページが通信を受ける(page-intercept が包んだ fetch を通る)。 */
async function pageReceives(url, body, type) {
  bodies.set(url, { body: typeof body === 'string' ? new TextEncoder().encode(body) : body, type });
  const res = await window.fetch(url);
  await res.arrayBuffer();
  await wait(200); // 番号と userId は 150ms ごとにまとめて送る(次の番組の同じ番号で上書きされる前に送り終える)
}

/** p 番目の番組で PER_PROGRAM 人がコメントする(NDGR の segment)。常連はいつも最初にコメントする。 */
async function programComments(p, extra = []) {
  const chats = [];
  for (const userId of [...extra, REGULAR]) chats.push({ id: `x${p}_${userId}`, no: chats.length + 1, userId, name: nameOf(userId) });
  for (let i = 0; i < PER_PROGRAM; i += 1) {
    const userId = uidOf(p, i);
    chats.push({ id: `m${p}_${i}`, no: chats.length + 1, userId, name: nameOf(userId) });
  }
  await pageReceives(segOf(p), new Uint8Array(chats.flatMap(chatFrame)), 'application/x-protobuf');
}

/** p 番目の番組の視聴者一覧(member.json・text/plain)。1 回の応答は 2000 人まで(dig が見る配列の幅)。 */
async function programMembers(p, extra = []) {
  const all = [...extra, REGULAR];
  for (let i = 0; i < PER_PROGRAM; i += 1) all.push(uidOf(p, i));
  for (let k = 0; k * 2000 < all.length; k += 1) {
    const members = all.slice(k * 2000, (k + 1) * 2000).map((u) => ({ userId: String(u), nickname: nameOf(u), iconUrl: iconOf(u) }));
    await pageReceives(memberOf(p, k), JSON.stringify({ meta: { status: 200 }, data: { members } }), 'text/plain;charset=UTF-8');
  }
}

/** 名前もアイコンも無いコメント(旧メッセージサーバーの chat と同じ形)が今の番組に届く。補えた名前・アイコンを返す。 */
async function namelessCommentsFrom(p, userIds) {
  const lines = userIds.map((u, i) =>
    JSON.stringify({ chat: { thread: 'M.KnownNames', no: 90000 + i, vpos: 100, date: 1766500000, mail: '', user_id: String(u), premium: 1, content: '名前なし' } })
  );
  for (const u of userIds) lastEntryByUid.delete(String(u));
  for (const line of lines) await pageReceives(streamOf(p), line, 'application/x-ndjson');
  return Object.fromEntries(userIds.map((u) => [u, lastEntryByUid.get(String(u)) || null]));
}

afterEach(async () => {
  await intercept.end();
  window.removeEventListener('message', onMessage);
  delete window.__NLS_PAGE_INTERCEPT__;
});

describe(`page-intercept: 人 → 名前・アイコンの表は content 側と同じ ${CAP} 人まで(長く出てこない人から忘れる)`, () => {
  it(`NDGR: ${PROGRAMS} 番組 × ${PER_PROGRAM} 人を渡り歩くと、最初の番組だけの人の名前は忘れ、常連と今の番組の人の名前は補える`, async () => {
    await loadInterceptAt(`/watch/${lvOf(0)}`);
    await programComments(0, [EARLY]);
    for (let p = 1; p < PROGRAMS; p += 1) {
      history.pushState({}, '', `/watch/${lvOf(p)}`); // 「次の放送」
      await programComments(p);
    }
    const last = PROGRAMS - 1;
    const got = await namelessCommentsFrom(last, [EARLY, uidOf(0, 0), REGULAR, uidOf(last, 0), uidOf(last, PER_PROGRAM - 1)]);
    expect(got[REGULAR]?.name).toBe(nameOf(REGULAR));
    expect(got[uidOf(last, 0)]?.name).toBe(nameOf(uidOf(last, 0)));
    expect(got[uidOf(last, PER_PROGRAM - 1)]?.name).toBe(nameOf(uidOf(last, PER_PROGRAM - 1)));
    // 5 万人を超えて覚え続けていない(いちばん長く出てこない人から忘れる)
    expect(got[EARLY]?.name).toBeUndefined();
    expect(got[uidOf(0, 0)]?.name).toBeUndefined();
  }, 120_000);

  it(`視聴者一覧: ${PROGRAMS} 番組分の一覧を受けると、最初の番組だけの人のアイコンは忘れ、常連と今の番組の人の名前・アイコンは補える`, async () => {
    await loadInterceptAt(`/watch/${lvOf(0)}`);
    await programMembers(0, [EARLY]);
    for (let p = 1; p < PROGRAMS; p += 1) {
      history.pushState({}, '', `/watch/${lvOf(p)}`);
      await programMembers(p);
    }
    const last = PROGRAMS - 1;
    const got = await namelessCommentsFrom(last, [EARLY, uidOf(0, 0), REGULAR, uidOf(last, 0)]);
    expect(got[REGULAR]).toEqual({ name: nameOf(REGULAR), av: iconOf(REGULAR) });
    expect(got[uidOf(last, 0)]).toEqual({ name: nameOf(uidOf(last, 0)), av: iconOf(uidOf(last, 0)) });
    expect(got[EARLY]?.name).toBeUndefined();
    expect(got[EARLY]?.av).toBeUndefined();
    expect(got[uidOf(0, 0)]?.av).toBeUndefined();
  }, 120_000);

  it('5 万人に届かない普段の視聴では今までどおり、最初の番組で覚えた人の名前・アイコンも補える', async () => {
    await loadInterceptAt(`/watch/${lvOf(0)}`);
    await programMembers(0, [EARLY]);
    await programComments(0, [EARLY]);
    for (let p = 1; p < 3; p += 1) {
      history.pushState({}, '', `/watch/${lvOf(p)}`);
      await programComments(p);
    }
    const got = await namelessCommentsFrom(2, [EARLY, uidOf(0, 0), REGULAR]);
    expect(got[EARLY]).toEqual({ name: nameOf(EARLY), av: iconOf(EARLY) });
    expect(got[uidOf(0, 0)]).toEqual({ name: nameOf(uidOf(0, 0)), av: iconOf(uidOf(0, 0)) });
    expect(got[REGULAR]).toEqual({ name: nameOf(REGULAR), av: iconOf(REGULAR) });
  }, 60_000);
});
